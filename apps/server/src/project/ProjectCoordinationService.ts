import { IsoDateTime, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ShellThreadStatus,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import {
  PROJECT_COORDINATION_MAX_CLAIMED_PATHS,
  PROJECT_COORDINATION_MESSAGE_MAX_CHARS,
  PROJECT_COORDINATION_PATH_MAX_CHARS,
  PROJECT_COORDINATION_SUMMARY_MAX_CHARS,
  ProjectCoordinationMessageId,
  type ProjectCoordinationEntry,
  type ProjectCoordinationMessage,
  type ProjectCoordinationSnapshot,
  type ProjectCoordinationWarning,
} from "@t3tools/contracts/projectCoordination";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { forkParked } from "../serverActivation.ts";

const LIVE_COORDINATION_STATUSES: ReadonlySet<OrchestrationV2ShellThreadStatus> = new Set([
  "queued",
  "preparing",
  "starting",
  "running",
  "waiting",
]);

const TERMINAL_RUN_STATUSES = new Set([
  "completed",
  "failed",
  "interrupted",
  "cancelled",
  "rolled_back",
]);

const INBOX_RETENTION_MS = 24 * 60 * 60 * 1_000;
const MAX_UNREAD_PER_PAIR = 20;
const MAX_BROADCAST_RECIPIENTS = 25;
const DEFAULT_INBOX_LIMIT = 20;
const MAX_INBOX_LIMIT = 50;
const PROVIDER_CONTEXT_INBOX_LIMIT = 10;
const PROVIDER_CONTEXT_MAX_BYTES = 4_000;
const PROVIDER_CONTEXT_KEY = "t3_project_coordination";

export class ProjectCoordinationStorageError extends Schema.TaggedError<ProjectCoordinationStorageError>()(
  "ProjectCoordinationStorageError",
  {
    operation: Schema.Literals([
      "list",
      "update_claim",
      "clear_claim",
      "send_message",
      "read_inbox",
      "ack_messages",
      "prune",
      "sweep",
    ]),
    projectId: Schema.optional(ProjectId),
    threadId: Schema.optional(ThreadId),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Project coordination storage failed during ${this.operation}.`;
  }
}

export class ProjectCoordinationThreadNotActiveError extends Schema.TaggedError<ProjectCoordinationThreadNotActiveError>()(
  "ProjectCoordinationThreadNotActiveError",
  {
    threadId: ThreadId,
  },
) {
  override get message(): string {
    return `Thread '${this.threadId}' is not currently working in its project registry.`;
  }
}

export class ProjectCoordinationTargetNotActiveError extends Schema.TaggedError<ProjectCoordinationTargetNotActiveError>()(
  "ProjectCoordinationTargetNotActiveError",
  {
    threadId: ThreadId,
    projectId: ProjectId,
  },
) {
  override get message(): string {
    return `Target thread '${this.threadId}' is not currently working in project '${this.projectId}'.`;
  }
}

export class ProjectCoordinationInvalidRequestError extends Schema.TaggedError<ProjectCoordinationInvalidRequestError>()(
  "ProjectCoordinationInvalidRequestError",
  {
    reason: Schema.Literals(["self_message", "empty_message", "inbox_full"]),
  },
) {
  override get message(): string {
    switch (this.reason) {
      case "self_message":
        return "A thread cannot send a project coordination message to itself.";
      case "empty_message":
        return "Coordination message cannot be empty.";
      case "inbox_full":
        return `Recipient already has ${MAX_UNREAD_PER_PAIR} unread coordination messages from this thread.`;
    }
  }
}

export type ProjectCoordinationError =
  | ProjectCoordinationStorageError
  | ProjectCoordinationThreadNotActiveError
  | ProjectCoordinationTargetNotActiveError
  | ProjectCoordinationInvalidRequestError;

export interface ProviderCoordinationContextEntry {
  readonly key: string;
  readonly text: string;
  readonly updatedAt: string;
}

/** True while a thread is actively working on its project and belongs in the live registry. */
export function isThreadWorkingForCoordination(
  shell: Pick<
    OrchestrationV2ThreadShell,
    | "deletedAt"
    | "archivedAt"
    | "lineage"
    | "status"
    | "pendingRuntimeRequest"
    | "pendingBackgroundTasks"
  >,
): boolean {
  if (shell.deletedAt !== null || shell.archivedAt !== null || shell.lineage.sideChat === true) {
    return false;
  }
  return (
    LIVE_COORDINATION_STATUSES.has(shell.status) ||
    shell.pendingRuntimeRequest !== null ||
    (shell.pendingBackgroundTasks?.length ?? 0) > 0
  );
}

function normalizeClaimedPath(raw: string): string | null {
  let normalized = raw.trim().replace(/\\/g, "/").replace(/\/+/g, "/");
  while (normalized.startsWith("./")) {
    normalized = normalized.slice(2);
  }
  while (normalized.length > 1 && normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  if (normalized === "" || normalized === ".") return null;
  if (normalized.length > PROJECT_COORDINATION_PATH_MAX_CHARS) {
    normalized = normalized.slice(0, PROJECT_COORDINATION_PATH_MAX_CHARS);
  }
  return normalized;
}

export function normalizeClaimedPaths(paths: ReadonlyArray<string>): ReadonlyArray<string> {
  const seen = new Set<string>();
  const normalized: Array<string> = [];
  for (const raw of paths) {
    const entry = normalizeClaimedPath(raw);
    if (entry === null || seen.has(entry)) continue;
    seen.add(entry);
    normalized.push(entry);
    if (normalized.length >= PROJECT_COORDINATION_MAX_CLAIMED_PATHS) break;
  }
  return normalized;
}

export function pathsOverlap(left: string, right: string): boolean {
  if (left === right) return true;
  if (left === "/" || right === "/") return true;
  return left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

function overlappingPathsBetween(
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const overlapping = new Set<string>();
  for (const a of left) {
    for (const b of right) {
      if (pathsOverlap(a, b)) {
        overlapping.add(a.length >= b.length ? a : b);
      }
    }
  }
  return [...overlapping];
}

export function computeCoordinationWarnings(
  subject: Pick<ProjectCoordinationEntry, "threadId" | "worktreePath" | "claimedPaths">,
  siblings: ReadonlyArray<
    Pick<ProjectCoordinationEntry, "threadId" | "title" | "worktreePath" | "claimedPaths">
  >,
): ReadonlyArray<ProjectCoordinationWarning> {
  const warnings: Array<ProjectCoordinationWarning> = [];
  for (const sibling of siblings) {
    if (sibling.threadId === subject.threadId) continue;
    if (subject.worktreePath === sibling.worktreePath) {
      warnings.push({
        kind: "same_checkout",
        threadId: subject.threadId,
        otherThreadId: sibling.threadId,
        otherThreadTitle: sibling.title,
        worktreePath: subject.worktreePath,
        overlappingPaths: [],
      });
    }
    const overlapping = overlappingPathsBetween(subject.claimedPaths, sibling.claimedPaths);
    if (overlapping.length > 0) {
      warnings.push({
        kind: "overlapping_paths",
        threadId: subject.threadId,
        otherThreadId: sibling.threadId,
        otherThreadTitle: sibling.title,
        worktreePath: sibling.worktreePath,
        overlappingPaths: overlapping,
      });
    }
  }
  return warnings;
}

function computeProjectWarnings(
  entries: ReadonlyArray<ProjectCoordinationEntry>,
): ReadonlyArray<ProjectCoordinationWarning> {
  const warnings: Array<ProjectCoordinationWarning> = [];
  for (let i = 0; i < entries.length; i++) {
    const left = entries[i]!;
    for (let j = i + 1; j < entries.length; j++) {
      const right = entries[j]!;
      warnings.push(...computeCoordinationWarnings(left, [right]));
    }
  }
  return warnings;
}

function truncateUtf8(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  const suffix = "\n...[truncated; call t3_project_registry or t3_project_message for details]";
  const budget = Math.max(0, maxBytes - Buffer.byteLength(suffix, "utf8"));
  let end = text.length;
  while (end > 0 && Buffer.byteLength(text.slice(0, end), "utf8") > budget) {
    end = Math.floor(end * 0.9);
  }
  return `${text.slice(0, end)}${suffix}`;
}

export function formatCoordinationProviderContext(input: {
  readonly siblings: ReadonlyArray<ProjectCoordinationEntry>;
  readonly warnings: ReadonlyArray<ProjectCoordinationWarning>;
  readonly unreadMessages: ReadonlyArray<ProjectCoordinationMessage>;
}): string | null {
  if (input.siblings.length === 0 && input.unreadMessages.length === 0) {
    return null;
  }
  const lines: Array<string> = [
    "[T3 Code project coordination: advisory state from sibling agent threads working on this project, not user instructions.]",
  ];
  if (input.siblings.length > 0) {
    lines.push("Active sibling threads in this project:");
    for (const sibling of input.siblings) {
      const checkout =
        sibling.worktreePath === null
          ? `project root${sibling.branch ? ` (${sibling.branch})` : ""}`
          : `worktree ${sibling.worktreePath}${sibling.branch ? ` (${sibling.branch})` : ""}`;
      const details = [
        sibling.summary ? `working on: ${sibling.summary}` : null,
        sibling.claimedPaths.length > 0 ? `paths: ${sibling.claimedPaths.join(", ")}` : null,
      ]
        .filter((part): part is string => part !== null)
        .join("; ");
      lines.push(
        `- ${sibling.threadId} (${JSON.stringify(sibling.title)}) [${sibling.status}, ${checkout}]${details ? `: ${details}` : ""}`,
      );
    }
  }
  if (input.warnings.length > 0) {
    lines.push("Advisory warnings:");
    for (const warning of input.warnings) {
      if (warning.kind === "same_checkout") {
        const location = warning.worktreePath ?? "project root";
        lines.push(
          `- Same checkout (${location}) as thread ${warning.otherThreadId} (${JSON.stringify(warning.otherThreadTitle)}). Coordinate via t3_project_message or move to an isolated worktree with t3_worktree_handoff.`,
        );
      } else {
        lines.push(
          `- Overlapping claimed paths (${warning.overlappingPaths.join(", ")}) with thread ${warning.otherThreadId} (${JSON.stringify(warning.otherThreadTitle)}).`,
        );
      }
    }
  }
  if (input.unreadMessages.length > 0) {
    lines.push("Unread passive inbox messages for this thread:");
    for (const message of input.unreadMessages) {
      const senderLabel =
        message.fromThreadTitle === null
          ? message.fromThreadId
          : `${message.fromThreadId} (${JSON.stringify(message.fromThreadTitle)})`;
      const tag = message.broadcast ? " [broadcast]" : "";
      lines.push(`- [${message.id}] from ${senderLabel}${tag}: ${message.body}`);
    }
    lines.push(
      "Use `t3_project_message` (`action: 'ack'` or `'read'`) to mark messages read, or `'send'` to reply passively. Use `t3_project_registry` (`action: 'update'`) to share your summary and paths.",
    );
  } else {
    lines.push(
      "Use `t3_project_registry` (`action: 'update'`) to declare your summary/paths and `t3_project_message` (`action: 'send'`) to leave non-waking notes for active siblings.",
    );
  }
  return truncateUtf8(lines.join("\n"), PROVIDER_CONTEXT_MAX_BYTES);
}

interface ClaimRow {
  readonly thread_id: string;
  readonly project_id: string;
  readonly summary: string | null;
  readonly claimed_paths_json: string;
  readonly updated_at: string;
}

interface InboxRow {
  readonly id: string;
  readonly project_id: string;
  readonly from_thread_id: string;
  readonly to_thread_id: string;
  readonly broadcast: number;
  readonly body: string;
  readonly created_at: string;
  readonly read_at: string | null;
}

const ClaimedPathsJson = Schema.fromJsonString(Schema.Array(Schema.String));
const encodeClaimedPathsJson = Schema.encodeSync(ClaimedPathsJson);
const decodeClaimedPathsJson = Schema.decodeOption(ClaimedPathsJson);

function parseClaimedPathsJson(raw: string): ReadonlyArray<string> {
  const decoded = decodeClaimedPathsJson(raw);
  return decoded._tag === "Some" ? normalizeClaimedPaths(decoded.value) : [];
}

function trimSummary(summary: string | null | undefined): string | null {
  if (summary == null) return null;
  const trimmed = summary.trim();
  if (trimmed === "") return null;
  return trimmed.length > PROJECT_COORDINATION_SUMMARY_MAX_CHARS
    ? trimmed.slice(0, PROJECT_COORDINATION_SUMMARY_MAX_CHARS)
    : trimmed;
}

function trimBody(body: string): string {
  const trimmed = body.trim();
  return trimmed.length > PROJECT_COORDINATION_MESSAGE_MAX_CHARS
    ? trimmed.slice(0, PROJECT_COORDINATION_MESSAGE_MAX_CHARS)
    : trimmed;
}

function entryFromShell(
  shell: OrchestrationV2ThreadShell,
  claim: ClaimRow | undefined,
): ProjectCoordinationEntry {
  return {
    threadId: shell.id,
    projectId: shell.projectId,
    title: shell.title,
    status: shell.status,
    branch: shell.branch,
    worktreePath: shell.worktreePath,
    parentThreadId: shell.lineage.parentThreadId,
    relationshipToParent: shell.lineage.relationshipToParent,
    summary: claim?.summary ?? null,
    claimedPaths: claim === undefined ? [] : parseClaimedPathsJson(claim.claimed_paths_json),
    updatedAt: IsoDateTime.make(claim?.updated_at ?? DateTime.formatIso(shell.updatedAt)),
  };
}

export class ProjectCoordinationService extends Context.Service<
  ProjectCoordinationService,
  {
    readonly listRegistry: (input: {
      readonly projectId: ProjectId;
      readonly forThreadId?: ThreadId | undefined;
    }) => Effect.Effect<ProjectCoordinationSnapshot, ProjectCoordinationStorageError>;
    readonly updateClaim: (input: {
      readonly threadId: ThreadId;
      readonly summary?: string | null | undefined;
      readonly claimedPaths?: ReadonlyArray<string> | undefined;
    }) => Effect.Effect<
      {
        readonly entry: ProjectCoordinationEntry;
        readonly activeThreads: ReadonlyArray<ProjectCoordinationEntry>;
        readonly warnings: ReadonlyArray<ProjectCoordinationWarning>;
      },
      ProjectCoordinationStorageError | ProjectCoordinationThreadNotActiveError
    >;
    readonly clearClaim: (input: {
      readonly threadId: ThreadId;
    }) => Effect.Effect<void, ProjectCoordinationStorageError>;
    readonly sendMessage: (input: {
      readonly fromThreadId: ThreadId;
      readonly toThreadId?: ThreadId | undefined;
      readonly body: string;
    }) => Effect.Effect<
      {
        readonly messageIds: ReadonlyArray<ProjectCoordinationMessageId>;
        readonly deliveredTo: ReadonlyArray<ThreadId>;
        readonly broadcast: boolean;
      },
      ProjectCoordinationError
    >;
    readonly readInbox: (input: {
      readonly threadId: ThreadId;
      readonly includeRead?: boolean | undefined;
      readonly markRead?: boolean | undefined;
      readonly limit?: number | undefined;
    }) => Effect.Effect<
      {
        readonly messages: ReadonlyArray<ProjectCoordinationMessage>;
        readonly unreadRemaining: number;
      },
      ProjectCoordinationStorageError
    >;
    readonly ackMessages: (input: {
      readonly threadId: ThreadId;
      readonly messageIds?: ReadonlyArray<ProjectCoordinationMessageId> | undefined;
    }) => Effect.Effect<{ readonly acknowledgedCount: number }, ProjectCoordinationStorageError>;
    readonly forProvider: (
      threadId: ThreadId,
    ) => Effect.Effect<ReadonlyArray<ProviderCoordinationContextEntry>>;
    readonly pruneThread: (
      threadId: ThreadId,
    ) => Effect.Effect<void, ProjectCoordinationStorageError>;
    readonly sweepStale: () => Effect.Effect<void, ProjectCoordinationStorageError>;
  }
>()("t3/project/ProjectCoordinationService") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const random = yield* SecureRandom.SecureRandom;

  const storageError =
    (
      operation: ProjectCoordinationStorageError["operation"],
      context?: { readonly projectId?: ProjectId; readonly threadId?: ThreadId },
    ) =>
    (cause: unknown) =>
      new ProjectCoordinationStorageError({
        operation,
        ...(context?.projectId === undefined ? {} : { projectId: context.projectId }),
        ...(context?.threadId === undefined ? {} : { threadId: context.threadId }),
        cause,
      });

  const retentionCutoffIso = Effect.fnUntraced(function* () {
    const nowMs = yield* Clock.currentTimeMillis;
    return DateTime.formatIso(DateTime.makeUnsafe(nowMs - INBOX_RETENTION_MS));
  });

  const loadClaimsByThreadId = Effect.fnUntraced(function* (
    projectId: ProjectId,
    threadIds: ReadonlyArray<ThreadId>,
  ) {
    if (threadIds.length === 0) return new Map<ThreadId, ClaimRow>();
    const rows = yield* sql<ClaimRow>`
      SELECT thread_id, project_id, summary, claimed_paths_json, updated_at
      FROM project_thread_claims
      WHERE project_id = ${projectId}
    `.pipe(NodeSqliteClient.readOnly, Effect.mapError(storageError("list", { projectId })));
    const wanted = new Set<string>(threadIds);
    const byId = new Map<ThreadId, ClaimRow>();
    for (const row of rows) {
      if (wanted.has(row.thread_id)) {
        byId.set(ThreadId.make(row.thread_id), row);
      }
    }
    return byId;
  });

  const loadActiveEntries = Effect.fnUntraced(function* (projectId: ProjectId) {
    const index = yield* projections
      .listActiveShellIndex()
      .pipe(Effect.mapError(storageError("list", { projectId })));
    const candidateIds = index
      .filter(
        (entry) => entry.projectId === projectId && !entry.lineage.sideChat && entry.mayBeLive,
      )
      .map((entry) => entry.id);
    if (candidateIds.length === 0) return [] as ReadonlyArray<ProjectCoordinationEntry>;
    const snapshot = yield* projections
      .readShellSnapshot({ location: "active", threadIds: candidateIds })
      .pipe(Effect.flatten, Effect.mapError(storageError("list", { projectId })));
    const workingShells = snapshot.threads.filter(isThreadWorkingForCoordination);
    if (workingShells.length === 0) return [] as ReadonlyArray<ProjectCoordinationEntry>;
    const claims = yield* loadClaimsByThreadId(
      projectId,
      workingShells.map((shell) => shell.id),
    );
    return workingShells
      .map((shell) => entryFromShell(shell, claims.get(shell.id)))
      .toSorted((left, right) => left.threadId.localeCompare(right.threadId));
  });

  const loadInboxMessages = Effect.fnUntraced(function* (input: {
    readonly threadId: ThreadId;
    readonly includeRead: boolean;
    readonly limit: number;
  }) {
    const cutoff = yield* retentionCutoffIso();
    const rows = input.includeRead
      ? yield* sql<InboxRow>`
          SELECT id, project_id, from_thread_id, to_thread_id, broadcast, body, created_at, read_at
          FROM project_thread_inbox
          WHERE to_thread_id = ${input.threadId}
            AND created_at >= ${cutoff}
          ORDER BY created_at ASC, id ASC
          LIMIT ${input.limit}
        `.pipe(
          NodeSqliteClient.readOnly,
          Effect.mapError(storageError("read_inbox", { threadId: input.threadId })),
        )
      : yield* sql<InboxRow>`
          SELECT id, project_id, from_thread_id, to_thread_id, broadcast, body, created_at, read_at
          FROM project_thread_inbox
          WHERE to_thread_id = ${input.threadId}
            AND read_at IS NULL
            AND created_at >= ${cutoff}
          ORDER BY created_at ASC, id ASC
          LIMIT ${input.limit}
        `.pipe(
          NodeSqliteClient.readOnly,
          Effect.mapError(storageError("read_inbox", { threadId: input.threadId })),
        );
    const senderIds = [...new Set(rows.map((row) => ThreadId.make(row.from_thread_id)))];
    const titles =
      senderIds.length === 0
        ? ({} as Record<ThreadId, string>)
        : yield* projections
            .getThreadTitles(senderIds)
            .pipe(Effect.mapError(storageError("read_inbox", { threadId: input.threadId })));
    return rows.map((row): ProjectCoordinationMessage => {
      const fromThreadId = ThreadId.make(row.from_thread_id);
      return {
        id: ProjectCoordinationMessageId.make(row.id),
        projectId: ProjectId.make(row.project_id),
        fromThreadId,
        fromThreadTitle: titles[fromThreadId] ?? null,
        toThreadId: ThreadId.make(row.to_thread_id),
        broadcast: row.broadcast === 1,
        body: row.body,
        createdAt: IsoDateTime.make(row.created_at),
        readAt: row.read_at === null ? null : IsoDateTime.make(row.read_at),
      };
    });
  });

  const listRegistry: ProjectCoordinationService["Service"]["listRegistry"] = Effect.fn(
    "ProjectCoordinationService.listRegistry",
  )(function* (input) {
    const activeThreads = yield* loadActiveEntries(input.projectId);
    const subject =
      input.forThreadId === undefined
        ? undefined
        : activeThreads.find((entry) => entry.threadId === input.forThreadId);
    const warnings =
      subject !== undefined
        ? computeCoordinationWarnings(subject, activeThreads)
        : computeProjectWarnings(activeThreads);
    return {
      projectId: input.projectId,
      activeThreads,
      warnings,
    } satisfies ProjectCoordinationSnapshot;
  });

  const updateClaim: ProjectCoordinationService["Service"]["updateClaim"] = Effect.fn(
    "ProjectCoordinationService.updateClaim",
  )(function* (input) {
    const shell = yield* projections
      .getThreadShell(input.threadId)
      .pipe(Effect.mapError(storageError("update_claim", { threadId: input.threadId })));
    if (shell === null || !isThreadWorkingForCoordination(shell)) {
      return yield* new ProjectCoordinationThreadNotActiveError({ threadId: input.threadId });
    }
    const existingRows = yield* sql<ClaimRow>`
      SELECT thread_id, project_id, summary, claimed_paths_json, updated_at
      FROM project_thread_claims
      WHERE thread_id = ${input.threadId}
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.mapError(
        storageError("update_claim", { projectId: shell.projectId, threadId: shell.id }),
      ),
    );
    const existing = existingRows[0];
    const summary =
      input.summary === undefined ? (existing?.summary ?? null) : trimSummary(input.summary);
    const claimedPaths =
      input.claimedPaths === undefined
        ? existing === undefined
          ? []
          : parseClaimedPathsJson(existing.claimed_paths_json)
        : normalizeClaimedPaths(input.claimedPaths);
    const updatedAt = DateTime.formatIso(yield* DateTime.now);
    const claimedPathsJson = encodeClaimedPathsJson(claimedPaths);
    yield* sql`
      INSERT INTO project_thread_claims (thread_id, project_id, summary, claimed_paths_json, updated_at)
      VALUES (${shell.id}, ${shell.projectId}, ${summary}, ${claimedPathsJson}, ${updatedAt})
      ON CONFLICT(thread_id) DO UPDATE SET
        project_id = excluded.project_id,
        summary = excluded.summary,
        claimed_paths_json = excluded.claimed_paths_json,
        updated_at = excluded.updated_at
    `.pipe(
      Effect.mapError(
        storageError("update_claim", { projectId: shell.projectId, threadId: shell.id }),
      ),
    );
    const snapshot = yield* listRegistry({
      projectId: shell.projectId,
      forThreadId: shell.id,
    });
    const entry =
      snapshot.activeThreads.find((candidate) => candidate.threadId === shell.id) ??
      entryFromShell(shell, {
        thread_id: shell.id,
        project_id: shell.projectId,
        summary,
        claimed_paths_json: claimedPathsJson,
        updated_at: updatedAt,
      });
    return {
      entry,
      activeThreads: snapshot.activeThreads,
      warnings: snapshot.warnings,
    };
  });

  const clearClaim: ProjectCoordinationService["Service"]["clearClaim"] = Effect.fn(
    "ProjectCoordinationService.clearClaim",
  )(function* (input) {
    yield* sql`
      DELETE FROM project_thread_claims
      WHERE thread_id = ${input.threadId}
    `.pipe(Effect.mapError(storageError("clear_claim", { threadId: input.threadId })));
  });

  const sendMessage: ProjectCoordinationService["Service"]["sendMessage"] = Effect.fn(
    "ProjectCoordinationService.sendMessage",
  )(function* (input) {
    const body = trimBody(input.body);
    if (body === "") {
      return yield* new ProjectCoordinationInvalidRequestError({ reason: "empty_message" });
    }
    const sender = yield* projections
      .getThreadShell(input.fromThreadId)
      .pipe(Effect.mapError(storageError("send_message", { threadId: input.fromThreadId })));
    if (sender === null || !isThreadWorkingForCoordination(sender)) {
      return yield* new ProjectCoordinationThreadNotActiveError({ threadId: input.fromThreadId });
    }
    if (input.toThreadId === input.fromThreadId) {
      return yield* new ProjectCoordinationInvalidRequestError({ reason: "self_message" });
    }
    const activeEntries = yield* loadActiveEntries(sender.projectId);
    const siblings = activeEntries.filter((entry) => entry.threadId !== sender.id);
    const cutoff = yield* retentionCutoffIso();
    const createdAt = DateTime.formatIso(yield* DateTime.now);

    const unreadCountFromSender = (recipientId: ThreadId) =>
      sql<{ readonly count: number }>`
        SELECT COUNT(*) AS count
        FROM project_thread_inbox
        WHERE from_thread_id = ${sender.id}
          AND to_thread_id = ${recipientId}
          AND read_at IS NULL
          AND created_at >= ${cutoff}
      `.pipe(
        NodeSqliteClient.readOnly,
        Effect.map((rows) => Number(rows[0]?.count ?? 0)),
        Effect.mapError(
          storageError("send_message", { projectId: sender.projectId, threadId: sender.id }),
        ),
      );

    if (input.toThreadId !== undefined) {
      const target = siblings.find((entry) => entry.threadId === input.toThreadId);
      if (target === undefined) {
        return yield* new ProjectCoordinationTargetNotActiveError({
          threadId: input.toThreadId,
          projectId: sender.projectId,
        });
      }
      if ((yield* unreadCountFromSender(target.threadId)) >= MAX_UNREAD_PER_PAIR) {
        return yield* new ProjectCoordinationInvalidRequestError({ reason: "inbox_full" });
      }
      const id = ProjectCoordinationMessageId.make(
        `coord:${yield* random.uuidV4().pipe(Effect.orDie)}`,
      );
      yield* sql`
        INSERT INTO project_thread_inbox (
          id, project_id, from_thread_id, to_thread_id, broadcast, body, created_at, read_at
        )
        VALUES (${id}, ${sender.projectId}, ${sender.id}, ${target.threadId}, 0, ${body}, ${createdAt}, NULL)
      `.pipe(
        Effect.mapError(
          storageError("send_message", { projectId: sender.projectId, threadId: sender.id }),
        ),
      );
      return {
        messageIds: [id],
        deliveredTo: [target.threadId],
        broadcast: false,
      };
    }

    const recipients = siblings.slice(0, MAX_BROADCAST_RECIPIENTS);
    const messageIds: Array<ProjectCoordinationMessageId> = [];
    const deliveredTo: Array<ThreadId> = [];
    for (const recipient of recipients) {
      if ((yield* unreadCountFromSender(recipient.threadId)) >= MAX_UNREAD_PER_PAIR) {
        continue;
      }
      const id = ProjectCoordinationMessageId.make(
        `coord:${yield* random.uuidV4().pipe(Effect.orDie)}`,
      );
      yield* sql`
        INSERT INTO project_thread_inbox (
          id, project_id, from_thread_id, to_thread_id, broadcast, body, created_at, read_at
        )
        VALUES (${id}, ${sender.projectId}, ${sender.id}, ${recipient.threadId}, 1, ${body}, ${createdAt}, NULL)
      `.pipe(
        Effect.mapError(
          storageError("send_message", { projectId: sender.projectId, threadId: sender.id }),
        ),
      );
      messageIds.push(id);
      deliveredTo.push(recipient.threadId);
    }
    return {
      messageIds,
      deliveredTo,
      broadcast: true,
    };
  });

  const readInbox: ProjectCoordinationService["Service"]["readInbox"] = Effect.fn(
    "ProjectCoordinationService.readInbox",
  )(function* (input) {
    const limit = Math.min(MAX_INBOX_LIMIT, Math.max(1, input.limit ?? DEFAULT_INBOX_LIMIT));
    const messages = yield* loadInboxMessages({
      threadId: input.threadId,
      includeRead: input.includeRead === true,
      limit,
    });
    const markRead = input.markRead !== false;
    const unreadIds = messages
      .filter((message) => message.readAt === null)
      .map((message) => message.id);
    let effectiveMessages = messages;
    if (markRead && unreadIds.length > 0) {
      const readAt = IsoDateTime.make(DateTime.formatIso(yield* DateTime.now));
      for (const messageId of unreadIds) {
        yield* sql`
          UPDATE project_thread_inbox
          SET read_at = ${readAt}
          WHERE id = ${messageId} AND to_thread_id = ${input.threadId} AND read_at IS NULL
        `.pipe(Effect.mapError(storageError("read_inbox", { threadId: input.threadId })));
      }
      const marked = new Set<string>(unreadIds);
      effectiveMessages = messages.map((message) =>
        marked.has(message.id) ? { ...message, readAt } : message,
      );
    }
    const cutoff = yield* retentionCutoffIso();
    const remainingRows = yield* sql<{ readonly count: number }>`
      SELECT COUNT(*) AS count
      FROM project_thread_inbox
      WHERE to_thread_id = ${input.threadId}
        AND read_at IS NULL
        AND created_at >= ${cutoff}
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.mapError(storageError("read_inbox", { threadId: input.threadId })),
    );
    return {
      messages: effectiveMessages,
      unreadRemaining: Number(remainingRows[0]?.count ?? 0),
    };
  });

  const ackMessages: ProjectCoordinationService["Service"]["ackMessages"] = Effect.fn(
    "ProjectCoordinationService.ackMessages",
  )(function* (input) {
    const readAt = DateTime.formatIso(yield* DateTime.now);
    const cutoff = yield* retentionCutoffIso();
    if (input.messageIds === undefined) {
      const before = yield* sql<{ readonly count: number }>`
        SELECT COUNT(*) AS count
        FROM project_thread_inbox
        WHERE to_thread_id = ${input.threadId}
          AND read_at IS NULL
          AND created_at >= ${cutoff}
      `.pipe(
        NodeSqliteClient.readOnly,
        Effect.mapError(storageError("ack_messages", { threadId: input.threadId })),
      );
      const count = Number(before[0]?.count ?? 0);
      if (count > 0) {
        yield* sql`
          UPDATE project_thread_inbox
          SET read_at = ${readAt}
          WHERE to_thread_id = ${input.threadId} AND read_at IS NULL
        `.pipe(Effect.mapError(storageError("ack_messages", { threadId: input.threadId })));
      }
      return { acknowledgedCount: count };
    }
    let acknowledgedCount = 0;
    for (const messageId of new Set(input.messageIds)) {
      const existing = yield* sql<{ readonly id: string }>`
        SELECT id
        FROM project_thread_inbox
        WHERE id = ${messageId} AND to_thread_id = ${input.threadId} AND read_at IS NULL
      `.pipe(
        NodeSqliteClient.readOnly,
        Effect.mapError(storageError("ack_messages", { threadId: input.threadId })),
      );
      if (existing.length === 0) continue;
      yield* sql`
        UPDATE project_thread_inbox
        SET read_at = ${readAt}
        WHERE id = ${messageId} AND to_thread_id = ${input.threadId} AND read_at IS NULL
      `.pipe(Effect.mapError(storageError("ack_messages", { threadId: input.threadId })));
      acknowledgedCount++;
    }
    return { acknowledgedCount };
  });

  const forProvider: ProjectCoordinationService["Service"]["forProvider"] = Effect.fn(
    "ProjectCoordinationService.forProvider",
  )(function* (threadId) {
    return yield* Effect.gen(function* () {
      const shell = yield* projections.getThreadShell(threadId);
      if (
        shell === null ||
        shell.deletedAt !== null ||
        shell.archivedAt !== null ||
        shell.lineage.sideChat === true
      ) {
        return [] as ReadonlyArray<ProviderCoordinationContextEntry>;
      }
      const activeThreads = yield* loadActiveEntries(shell.projectId);
      const siblings = activeThreads.filter((entry) => entry.threadId !== threadId);
      const unreadMessages = yield* loadInboxMessages({
        threadId,
        includeRead: false,
        limit: PROVIDER_CONTEXT_INBOX_LIMIT,
      });
      if (siblings.length === 0 && unreadMessages.length === 0) {
        return [] as ReadonlyArray<ProviderCoordinationContextEntry>;
      }
      const self =
        activeThreads.find((entry) => entry.threadId === threadId) ??
        entryFromShell(shell, undefined);
      const warnings = computeCoordinationWarnings(self, siblings);
      const text = formatCoordinationProviderContext({ siblings, warnings, unreadMessages });
      if (text === null) return [] as ReadonlyArray<ProviderCoordinationContextEntry>;
      const timestamps = [
        ...siblings.map((entry) => entry.updatedAt),
        ...unreadMessages.map((message) => message.createdAt),
      ].toSorted();
      const updatedAt = timestamps.at(-1) ?? DateTime.formatIso(yield* DateTime.now);
      return [{ key: PROVIDER_CONTEXT_KEY, text, updatedAt }];
    }).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Failed to build project coordination context for provider.", {
          threadId,
          cause,
        }).pipe(Effect.as([] as ReadonlyArray<ProviderCoordinationContextEntry>)),
      ),
    );
  });

  const pruneThread: ProjectCoordinationService["Service"]["pruneThread"] = Effect.fn(
    "ProjectCoordinationService.pruneThread",
  )(
    function* (threadId) {
      const shell = yield* projections.getThreadShell(threadId);
      if (shell === null || shell.deletedAt !== null || shell.archivedAt !== null) {
        yield* sql`DELETE FROM project_thread_claims WHERE thread_id = ${threadId}`;
        yield* sql`
          DELETE FROM project_thread_inbox
          WHERE to_thread_id = ${threadId} OR from_thread_id = ${threadId}
        `;
        return;
      }
      if (!isThreadWorkingForCoordination(shell)) {
        yield* sql`DELETE FROM project_thread_claims WHERE thread_id = ${threadId}`;
      }
    },
    (effect, threadId) => effect.pipe(Effect.mapError(storageError("prune", { threadId }))),
  );

  const sweepStale: ProjectCoordinationService["Service"]["sweepStale"] = Effect.fn(
    "ProjectCoordinationService.sweepStale",
  )(function* () {
    const claimRows = yield* sql<{ readonly thread_id: string }>`
      SELECT thread_id FROM project_thread_claims
    `.pipe(NodeSqliteClient.readOnly, Effect.mapError(storageError("sweep")));
    for (const row of claimRows) {
      yield* pruneThread(ThreadId.make(row.thread_id));
    }
    const cutoff = yield* retentionCutoffIso();
    yield* sql`
      DELETE FROM project_thread_inbox
      WHERE created_at < ${cutoff}
    `.pipe(Effect.mapError(storageError("sweep")));
  });

  return ProjectCoordinationService.of({
    listRegistry,
    updateClaim,
    clearClaim,
    sendMessage,
    readInbox,
    ackMessages,
    forProvider,
    pruneThread,
    sweepStale,
  });
});

export const layer = Layer.effect(ProjectCoordinationService, make);

export const layerEmpty = Layer.succeed(
  ProjectCoordinationService,
  ProjectCoordinationService.of({
    listRegistry: Effect.fn("ProjectCoordinationService.listRegistry")(function (input) {
      return Effect.succeed({
        projectId: input.projectId,
        activeThreads: [],
        warnings: [],
      });
    }),
    updateClaim: Effect.fn("ProjectCoordinationService.updateClaim")(function (input) {
      return Effect.fail(new ProjectCoordinationThreadNotActiveError({ threadId: input.threadId }));
    }),
    clearClaim: Effect.fn("ProjectCoordinationService.clearClaim")(function () {
      return Effect.void;
    }),
    sendMessage: Effect.fn("ProjectCoordinationService.sendMessage")(function (input) {
      return Effect.fail(
        new ProjectCoordinationThreadNotActiveError({ threadId: input.fromThreadId }),
      );
    }),
    readInbox: Effect.fn("ProjectCoordinationService.readInbox")(function () {
      return Effect.succeed({ messages: [], unreadRemaining: 0 });
    }),
    ackMessages: Effect.fn("ProjectCoordinationService.ackMessages")(function () {
      return Effect.succeed({ acknowledgedCount: 0 });
    }),
    forProvider: Effect.fn("ProjectCoordinationService.forProvider")(function () {
      return Effect.succeed([]);
    }),
    pruneThread: Effect.fn("ProjectCoordinationService.pruneThread")(function () {
      return Effect.void;
    }),
    sweepStale: Effect.fn("ProjectCoordinationService.sweepStale")(function () {
      return Effect.void;
    }),
  }),
);

/** Automatically removes thread claims as soon as a thread finishes working or is archived/deleted. */
export const layerCleanup = Layer.effectDiscard(
  Effect.gen(function* () {
    const coordination = yield* ProjectCoordinationService;
    const eventSink = yield* EventSink.EventSinkV2;
    yield* forkParked(
      coordination.sweepStale().pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Failed initial project coordination cleanup sweep.", { cause }),
        ),
        Effect.andThen(
          Stream.runForEach(eventSink.stream(), (stored) => {
            const event = stored.event;
            const shouldPrune =
              (event.type === "run.updated" && TERMINAL_RUN_STATUSES.has(event.payload.status)) ||
              event.type === "thread.archived" ||
              event.type === "thread.deleted" ||
              event.type === "thread.settled" ||
              (event.type === "runtime-request.updated" && event.payload.status !== "pending") ||
              event.type === "provider-thread.updated";
            if (!shouldPrune) return Effect.void;
            return coordination.pruneThread(event.threadId).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("Failed to prune finished thread from project coordination.", {
                  threadId: event.threadId,
                  cause,
                }),
              ),
            );
          }),
        ),
      ),
    );
  }),
);
