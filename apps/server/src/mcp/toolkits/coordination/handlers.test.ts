import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, describe, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ProjectionStore from "../../../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import { runMigrations } from "../../../persistence/Migrations.ts";
import * as ProjectCoordinationService from "../../../project/ProjectCoordinationService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import * as McpToolAccessTestkit from "../../McpToolAccess.testkit.ts";
import * as CoordinationHandlers from "./handlers.ts";
import { CoordinationToolkit } from "./tools.ts";

const projectId = ProjectId.make("project:coord");
const threadA = ThreadId.make("thread:coord-a");
const threadB = ThreadId.make("thread:coord-b");

const makeScope = (threadId: ThreadId): McpInvocationContext.McpInvocationScope => ({
  environmentId: EnvironmentId.make("env:coord"),
  requestNamespace: `session:${threadId}`,
  thread: {
    threadId,
    providerSessionId: `session:${threadId}`,
    providerInstanceId: ProviderInstanceId.make("codex"),
  },
  client: undefined,
  capabilities: new Set(["orchestration", "worktree", "pull-requests", "issues"]),
  issuedAt: 0,
});

function makeLayer(shells: Map<ThreadId, OrchestrationV2ThreadShell>) {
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
  const threadManagementLayer = Layer.succeed(ThreadManagementService.ThreadManagementService, {
    getThreadShell: (id: ThreadId) => Effect.succeed(shells.get(id) ?? null),
  } as unknown as ThreadManagementService.ThreadManagementService["Service"]);
  const coordinationLayer = ProjectCoordinationService.layer.pipe(
    Layer.provide(Layer.mergeAll(dbLayer, projectionLayer, NodeCrypto.layer)),
  );
  const handlersLayer = McpToolAccess.HandlersLayer.layer(CoordinationHandlers.layer);
  return Layer.mergeAll(dbLayer, threadManagementLayer, coordinationLayer, handlersLayer);
}

describe("Coordination MCP toolkit", () => {
  it.effect(
    "lists active siblings with links, updates claims with warnings, and exchanges passive messages",
    () => {
      const shells = new Map<ThreadId, OrchestrationV2ThreadShell>([
        [
          threadA,
          {
            ...McpToolAccessTestkit.liveThreadShell(threadA),
            projectId,
            title: "Auth refactor",
            status: "running",
            branch: "main",
            worktreePath: null,
          },
        ],
        [
          threadB,
          {
            ...McpToolAccessTestkit.liveThreadShell(threadB),
            projectId,
            title: "Login tests",
            status: "running",
            branch: "main",
            worktreePath: null,
          },
        ],
      ]);
      return Effect.gen(function* () {
        yield* runMigrations();
        const toolkit = yield* CoordinationToolkit;
        const callTool = <Name extends "t3_project_registry" | "t3_project_message">(
          threadId: ThreadId,
          name: Name,
          params: Parameters<typeof toolkit.handle<Name>>[1],
        ) =>
          toolkit.handle(name, params).pipe(
            Stream.unwrap,
            Stream.runCollect,
            Effect.map((results) => results.at(-1)!),
            Effect.provideService(McpInvocationContext.McpInvocationContext, makeScope(threadId)),
          );

        const updatedA = yield* callTool(threadA, "t3_project_registry", {
          action: "update",
          summary: "Refactoring session auth",
          claimedPaths: ["apps/server/src/auth/"],
        });
        assert.isFalse(updatedA.isFailure);
        assert.isTrue("warnings" in updatedA.result);
        if ("warnings" in updatedA.result) {
          assert.equal(updatedA.result.warnings.length, 1);
          assert.equal(updatedA.result.warnings[0]?.kind, "same_checkout");
        }

        const sent = yield* callTool(threadA, "t3_project_message", {
          action: "send",
          toThreadId: threadB,
          message: "Please avoid editing apps/server/src/auth/ until I commit.",
        });
        assert.isFalse(sent.isFailure);
        if ("deliveredTo" in sent.result) {
          assert.deepEqual(sent.result.deliveredTo, [threadB]);
        }

        const inboxB = yield* callTool(threadB, "t3_project_message", { action: "read" });
        assert.isFalse(inboxB.isFailure);
        if ("messages" in inboxB.result) {
          assert.equal(inboxB.result.messages.length, 1);
          assert.equal(inboxB.result.messages[0]?.fromThreadId, threadA);
          assert.equal(inboxB.result.messages[0]?.fromThreadTitle, "Auth refactor");
          assert.equal(inboxB.result.unreadRemaining, 0);
        }

        const listed = yield* callTool(threadB, "t3_project_registry", { action: "list" });
        assert.isFalse(listed.isFailure);
        if ("activeThreads" in listed.result) {
          assert.equal(listed.result.activeThreads.length, 2);
          assert.isDefined(listed.result.activeThreads[0]?.link);
        }

        const cleared = yield* callTool(threadA, "t3_project_registry", { action: "clear" });
        assert.isFalse(cleared.isFailure);
        assert.deepEqual(cleared.result, { cleared: true });
      }).pipe(Effect.provide(makeLayer(shells)));
    },
  );
});
