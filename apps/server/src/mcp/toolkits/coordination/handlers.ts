import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { ProjectCoordinationEntry } from "@t3tools/contracts/projectCoordination";
import * as Effect from "effect/Effect";

import * as ProjectCoordinationService from "../../../project/ProjectCoordinationService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller, resolveProjectId, unavailable } from "../../threadAccess.ts";
import { CoordinationToolkit } from "./tools.ts";

const withThreadLinks = (
  scope: McpInvocationContext.McpInvocationScope,
  entries: ReadonlyArray<ProjectCoordinationEntry>,
) =>
  entries.map((entry) => ({
    ...entry,
    link: McpInvocationContext.threadLinkFor(scope, entry.threadId, entry.title),
  }));

const coordinationFailure = (error: ProjectCoordinationService.ProjectCoordinationError) => {
  switch (error._tag) {
    case "ProjectCoordinationThreadNotActiveError":
      return new OrchestratorMcpFailure({
        code: "parent_not_active",
        message: error.message,
      });
    case "ProjectCoordinationTargetNotActiveError":
      return new OrchestratorMcpFailure({
        code: "invalid_request",
        message: error.message,
      });
    case "ProjectCoordinationInvalidRequestError":
      return new OrchestratorMcpFailure({
        code: "invalid_request",
        message: error.message,
      });
    case "ProjectCoordinationStorageError":
      return unavailable();
  }
};

export const layer = McpToolAccess.toLayer(CoordinationToolkit, {
  t3_project_registry: McpToolAccess.either(
    (input) => input.action === "list",
    McpToolAccess.reads((input) =>
      Effect.gen(function* () {
        const caller = yield* loadCaller();
        const projectId = yield* resolveProjectId(caller, input.projectId);
        const coordination = yield* ProjectCoordinationService.ProjectCoordinationService;
        const snapshot = yield* coordination
          .listRegistry({
            projectId,
            ...(caller.caller === undefined ? {} : { forThreadId: caller.caller.id }),
          })
          .pipe(Effect.mapError(coordinationFailure));
        return {
          projectId: snapshot.projectId,
          currentThreadId: caller.caller?.id ?? null,
          activeThreads: withThreadLinks(caller.scope, snapshot.activeThreads),
          warnings: snapshot.warnings,
        };
      }),
    ),
    McpToolAccess.actsAsCaller((input) =>
      Effect.gen(function* () {
        const { scope } = yield* loadCaller();
        if (scope.thread === undefined) return yield* unavailable();
        const coordination = yield* ProjectCoordinationService.ProjectCoordinationService;
        if (input.action === "clear") {
          yield* coordination
            .clearClaim({ threadId: scope.thread.threadId })
            .pipe(Effect.mapError(coordinationFailure));
          return { cleared: true as const };
        }
        const updated = yield* coordination
          .updateClaim({
            threadId: scope.thread.threadId,
            ...(input.summary === undefined ? {} : { summary: input.summary }),
            ...(input.claimedPaths === undefined ? {} : { claimedPaths: input.claimedPaths }),
          })
          .pipe(Effect.mapError(coordinationFailure));
        return {
          entry: {
            ...updated.entry,
            link: McpInvocationContext.threadLinkFor(
              scope,
              updated.entry.threadId,
              updated.entry.title,
            ),
          },
          activeThreads: withThreadLinks(scope, updated.activeThreads),
          warnings: updated.warnings,
        };
      }),
    ),
  ),
  t3_project_message: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { scope } = yield* loadCaller();
      if (scope.thread === undefined) return yield* unavailable();
      const coordination = yield* ProjectCoordinationService.ProjectCoordinationService;
      switch (input.action) {
        case "send": {
          if (input.message === undefined) {
            return yield* new OrchestratorMcpFailure({
              code: "invalid_request",
              message: "This action needs `message`.",
            });
          }
          return yield* coordination
            .sendMessage({
              fromThreadId: scope.thread.threadId,
              ...(input.toThreadId === undefined ? {} : { toThreadId: input.toThreadId }),
              body: input.message,
            })
            .pipe(Effect.mapError(coordinationFailure));
        }
        case "read":
          return yield* coordination
            .readInbox({
              threadId: scope.thread.threadId,
              ...(input.includeRead === undefined ? {} : { includeRead: input.includeRead }),
              ...(input.markRead === undefined ? {} : { markRead: input.markRead }),
              ...(input.limit === undefined ? {} : { limit: input.limit }),
            })
            .pipe(Effect.mapError(coordinationFailure));
        case "ack":
          return yield* coordination
            .ackMessages({
              threadId: scope.thread.threadId,
              ...(input.messageIds === undefined ? {} : { messageIds: input.messageIds }),
            })
            .pipe(Effect.mapError(coordinationFailure));
      }
    }),
  ),
});
