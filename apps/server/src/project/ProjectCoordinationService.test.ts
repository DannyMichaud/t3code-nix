import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, describe, it } from "@effect/vitest";
import { IsoDateTime, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";

import * as McpToolAccessTestkit from "../mcp/McpToolAccess.testkit.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { runMigrations } from "../persistence/Migrations.ts";
import * as ProjectCoordinationService from "./ProjectCoordinationService.ts";

const projectA = ProjectId.make("project:a");
const projectB = ProjectId.make("project:b");
const thread1 = ThreadId.make("thread:1");
const thread2 = ThreadId.make("thread:2");
const thread3 = ThreadId.make("thread:3");
const threadOtherProject = ThreadId.make("thread:other-project");

function makeShell(
  id: ThreadId,
  overrides: Partial<OrchestrationV2ThreadShell> = {},
): OrchestrationV2ThreadShell {
  const base = McpToolAccessTestkit.liveThreadShell(id);
  return {
    ...base,
    projectId: projectA,
    title: `Title ${id}`,
    status: "running",
    branch: "main",
    worktreePath: null,
    ...overrides,
  };
}

function makeTestHarness(initialShells: ReadonlyArray<OrchestrationV2ThreadShell>) {
  const shells = new Map<ThreadId, OrchestrationV2ThreadShell>(
    initialShells.map((shell) => [shell.id, shell]),
  );

  const dbLayer = NodeSqliteClient.layer({ filename: ":memory:" });
  const projectionLayer = Layer.effect(
    ProjectionStore.ProjectionStoreV2,
    Effect.map(ProjectionStore.ProjectionStoreV2, (real) =>
      ProjectionStore.ProjectionStoreV2.of({
        ...real,
        listActiveShellIndex: () =>
          Effect.succeed(
            [...shells.values()]
              .filter((shell) => shell.deletedAt === null && shell.archivedAt === null)
              .map((shell) => ({
                id: shell.id,
                projectId: shell.projectId,
                lineage: shell.lineage,
                settledOverride: shell.settledOverride,
                settledAt: shell.settledAt,
                pinnedAt: shell.pinnedAt,
                pinOrderKey: shell.pinOrderKey,
                snoozedUntil: shell.snoozedUntil,
                mayBeLive: ProjectCoordinationService.isThreadWorkingForCoordination(shell),
                hasRemoteTasks: false,
              })),
          ),
        readShellSnapshot: (options) =>
          Effect.succeed(
            Effect.succeed({
              schemaVersion: 1,
              snapshotSequence: 1,
              threads: [...shells.values()].filter(
                (shell) =>
                  shell.deletedAt === null &&
                  shell.archivedAt === null &&
                  (options?.threadIds === undefined || options.threadIds.includes(shell.id)),
              ),
              archivedThreads: [],
            }),
          ),
        getThreadShell: (id) => Effect.succeed(shells.get(id) ?? null),
        getThreadTitles: (ids) =>
          Effect.succeed(
            Object.fromEntries(
              ids.flatMap((id) => {
                const shell = shells.get(id);
                return shell === undefined ? [] : [[id, shell.title] as const];
              }),
            ) as Record<ThreadId, string>,
          ),
      }),
    ),
  ).pipe(
    Layer.provide(
      ProjectionStore.layer.pipe(Layer.provide(Layer.merge(dbLayer, NodeCrypto.layer))),
    ),
  );

  const serviceLayer = ProjectCoordinationService.layer.pipe(
    Layer.provide(Layer.mergeAll(dbLayer, projectionLayer, NodeCrypto.layer)),
  );
  const fullLayer = Layer.mergeAll(dbLayer, serviceLayer);

  return { shells, layer: fullLayer };
}

describe("ProjectCoordinationService helpers", () => {
  it("normalizes and deduplicates claimed paths", () => {
    assert.deepEqual(
      ProjectCoordinationService.normalizeClaimedPaths([
        " ./apps\\server\\src\\auth/ ",
        "apps/server/src/auth",
        "",
        ".",
        "packages/contracts/src/rpc.ts",
      ]),
      ["apps/server/src/auth", "packages/contracts/src/rpc.ts"],
    );
  });

  it("detects exact and parent/child path overlap without false sibling prefix matches", () => {
    assert.isTrue(ProjectCoordinationService.pathsOverlap("src/auth", "src/auth"));
    assert.isTrue(ProjectCoordinationService.pathsOverlap("src/auth", "src/auth/SessionStore.ts"));
    assert.isTrue(ProjectCoordinationService.pathsOverlap("src/auth/SessionStore.ts", "src/auth"));
    assert.isFalse(ProjectCoordinationService.pathsOverlap("src/auth", "src/author/index.ts"));
  });

  it("computes same_checkout and overlapping_paths advisory warnings", () => {
    const now = IsoDateTime.make("2026-12-21T00:00:00.000Z");
    const warnings = ProjectCoordinationService.computeCoordinationWarnings(
      {
        threadId: thread1,
        worktreePath: null,
        claimedPaths: ["apps/server/src/auth"],
      },
      [
        {
          threadId: thread2,
          title: "Sibling Root",
          worktreePath: null,
          claimedPaths: ["apps/server/src/auth/SessionStore.ts"],
        },
        {
          threadId: thread3,
          title: "Isolated Worktree",
          worktreePath: "/tmp/wt-3",
          claimedPaths: ["apps/web/src"],
        },
      ],
    );
    assert.deepEqual(warnings, [
      {
        kind: "same_checkout",
        threadId: thread1,
        otherThreadId: thread2,
        otherThreadTitle: "Sibling Root",
        worktreePath: null,
        overlappingPaths: [],
      },
      {
        kind: "overlapping_paths",
        threadId: thread1,
        otherThreadId: thread2,
        otherThreadTitle: "Sibling Root",
        worktreePath: null,
        overlappingPaths: ["apps/server/src/auth/SessionStore.ts"],
      },
    ]);
    assert.isNull(
      ProjectCoordinationService.formatCoordinationProviderContext({
        siblings: [],
        warnings: [],
        unreadMessages: [],
      }),
    );
    const formatted = ProjectCoordinationService.formatCoordinationProviderContext({
      siblings: [
        {
          threadId: thread2,
          projectId: projectA,
          title: "Sibling Root",
          status: "running",
          branch: "main",
          worktreePath: null,
          parentThreadId: null,
          relationshipToParent: null,
          summary: "Editing session store",
          claimedPaths: ["apps/server/src/auth/SessionStore.ts"],
          updatedAt: now,
        },
      ],
      warnings,
      unreadMessages: [],
    });
    assert.isNotNull(formatted);
    assert.include(formatted!, "Sibling Root");
    assert.include(formatted!, "Same checkout (project root)");
    assert.include(formatted!, "Overlapping claimed paths");
  });
});

describe("ProjectCoordinationService", () => {
  it.effect("auto-registers working threads and removes them automatically when done", () => {
    const harness = makeTestHarness([
      makeShell(thread1, { status: "running" }),
      makeShell(thread2, { status: "waiting" }),
      makeShell(thread3, { status: "idle", activeRunId: null }),
      makeShell(threadOtherProject, { projectId: projectB, status: "running" }),
    ]);
    return Effect.gen(function* () {
      yield* runMigrations();
      const coordination = yield* ProjectCoordinationService.ProjectCoordinationService;

      const initial = yield* coordination.listRegistry({ projectId: projectA });
      assert.deepEqual(
        initial.activeThreads.map((entry) => entry.threadId),
        [thread1, thread2],
      );
      assert.equal(initial.warnings.length, 1);
      assert.equal(initial.warnings[0]?.kind, "same_checkout");

      const updated = yield* coordination.updateClaim({
        threadId: thread1,
        summary: "Refactoring auth",
        claimedPaths: ["apps/server/src/auth"],
      });
      assert.equal(updated.entry.summary, "Refactoring auth");
      assert.deepEqual(updated.entry.claimedPaths, ["apps/server/src/auth"]);

      yield* coordination.updateClaim({
        threadId: thread2,
        claimedPaths: ["apps/server/src/auth/SessionStore.ts"],
      });

      const withOverlap = yield* coordination.listRegistry({
        projectId: projectA,
        forThreadId: thread1,
      });
      assert.deepEqual(
        withOverlap.warnings.map((warning) => warning.kind),
        ["same_checkout", "overlapping_paths"],
      );

      // Thread 2 finishes its turn: it disappears from the registry automatically and pruning clears its stale claims.
      harness.shells.set(thread2, makeShell(thread2, { status: "idle", activeRunId: null }));
      yield* coordination.pruneThread(thread2);

      const afterDone = yield* coordination.listRegistry({ projectId: projectA });
      assert.deepEqual(
        afterDone.activeThreads.map((entry) => entry.threadId),
        [thread1],
      );
      assert.deepEqual(afterDone.warnings, []);

      // If thread 2 starts a brand new turn later, its old claims from the finished task are gone.
      harness.shells.set(thread2, makeShell(thread2, { status: "running" }));
      const restarted = yield* coordination.listRegistry({ projectId: projectA });
      const entry2 = restarted.activeThreads.find((entry) => entry.threadId === thread2);
      assert.deepEqual(entry2?.claimedPaths, []);
      assert.isNull(entry2?.summary);
    }).pipe(Effect.provide(harness.layer));
  });

  it.effect(
    "delivers passive direct and broadcast inbox messages and injects provider context",
    () => {
      const harness = makeTestHarness([
        makeShell(thread1, { status: "running", worktreePath: null }),
        makeShell(thread2, { status: "running", worktreePath: "/tmp/wt-2", branch: "feat/two" }),
        makeShell(thread3, { status: "idle", activeRunId: null }),
      ]);
      return Effect.gen(function* () {
        yield* runMigrations();
        const coordination = yield* ProjectCoordinationService.ProjectCoordinationService;

        // Direct passive message to active sibling.
        const sent = yield* coordination.sendMessage({
          fromThreadId: thread1,
          toThreadId: thread2,
          body: "Heads up: updating packages/contracts/src/rpc.ts",
        });
        assert.isFalse(sent.broadcast);
        assert.deepEqual(sent.deliveredTo, [thread2]);
        assert.equal(sent.messageIds.length, 1);

        // Reject sending to self or to an inactive thread.
        const selfExit = yield* Effect.exit(
          coordination.sendMessage({ fromThreadId: thread1, toThreadId: thread1, body: "hi" }),
        );
        assert.isTrue(Exit.isFailure(selfExit));
        const inactiveExit = yield* Effect.exit(
          coordination.sendMessage({ fromThreadId: thread1, toThreadId: thread3, body: "hi" }),
        );
        assert.isTrue(Exit.isFailure(inactiveExit));

        // Broadcast reaches active siblings only (excluding sender and idle threads).
        const broadcast = yield* coordination.sendMessage({
          fromThreadId: thread1,
          body: "Schema migration 120 is reserved",
        });
        assert.isTrue(broadcast.broadcast);
        assert.deepEqual(broadcast.deliveredTo, [thread2]);

        // Provider context includes sibling + unread inbox messages without mutating read state.
        const providerContext = yield* coordination.forProvider(thread2);
        assert.equal(providerContext.length, 1);
        assert.equal(providerContext[0]?.key, "t3_project_coordination");
        assert.include(providerContext[0]!.text, "updating packages/contracts/src/rpc.ts");
        assert.include(providerContext[0]!.text, "Schema migration 120 is reserved");

        // Reading with markRead: false keeps messages unread.
        const peek = yield* coordination.readInbox({ threadId: thread2, markRead: false });
        assert.equal(peek.messages.length, 2);
        assert.equal(peek.unreadRemaining, 2);
        assert.isNull(peek.messages[0]?.readAt);

        // Ack one message, then read the remaining unread message (marking it read).
        const acked = yield* coordination.ackMessages({
          threadId: thread2,
          messageIds: [sent.messageIds[0]!],
        });
        assert.equal(acked.acknowledgedCount, 1);

        const read = yield* coordination.readInbox({ threadId: thread2 });
        assert.equal(read.messages.length, 1);
        assert.equal(read.messages[0]?.body, "Schema migration 120 is reserved");
        assert.isNotNull(read.messages[0]?.readAt);
        assert.equal(read.unreadRemaining, 0);

        // Solo thread with no unread messages gets zero provider context overhead.
        harness.shells.set(thread1, makeShell(thread1, { status: "idle", activeRunId: null }));
        const soloContext = yield* coordination.forProvider(thread2);
        assert.deepEqual(soloContext, []);

        // Archiving a thread prunes its inbox rows too.
        yield* coordination.sendMessage({
          fromThreadId: thread2,
          body: "test",
        });
        harness.shells.set(
          thread2,
          makeShell(thread2, { archivedAt: DateTime.makeUnsafe("2026-12-21T00:00:00.000Z") }),
        );
        yield* coordination.pruneThread(thread2);
        const afterArchive = yield* coordination.readInbox({
          threadId: thread2,
          includeRead: true,
        });
        assert.deepEqual(afterArchive.messages, []);
      }).pipe(Effect.provide(harness.layer));
    },
  );
});
