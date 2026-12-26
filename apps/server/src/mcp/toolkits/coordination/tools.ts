import {
  NonNegativeInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts/baseSchemas";
import {
  clampedPositiveInt,
  OrchestratorMcpEnvironmentTarget,
  OrchestratorMcpFailure,
} from "@t3tools/contracts/orchestratorMcp";
import {
  PROJECT_COORDINATION_MAX_CLAIMED_PATHS,
  PROJECT_COORDINATION_MESSAGE_MAX_CHARS,
  PROJECT_COORDINATION_SUMMARY_MAX_CHARS,
  ProjectCoordinationClaimedPath,
  ProjectCoordinationEntry,
  ProjectCoordinationMessage,
  ProjectCoordinationMessageId,
  ProjectCoordinationWarning,
} from "@t3tools/contracts/projectCoordination";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectCoordinationService from "../../../project/ProjectCoordinationService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  ProjectCoordinationService.ProjectCoordinationService,
];

const ProjectRegistryTool = Tool.make("t3_project_registry", {
  description:
    "Active threads working on a project (threads join automatically while working and leave when done). list: active siblings and overlap warnings. update: share your summary and claimedPaths. clear: remove your claims.",
  parameters: Schema.Struct({
    environmentId: OrchestratorMcpEnvironmentTarget,
    action: Schema.Literals(["list", "update", "clear"]),
    projectId: Schema.optional(ProjectId),
    summary: Schema.optional(
      Schema.NullOr(
        Schema.String.check(Schema.isMaxLength(PROJECT_COORDINATION_SUMMARY_MAX_CHARS)),
      ),
    ),
    claimedPaths: Schema.optional(
      Schema.Array(ProjectCoordinationClaimedPath).check(
        Schema.isMaxLength(PROJECT_COORDINATION_MAX_CLAIMED_PATHS),
      ),
    ),
  }),
  success: Schema.Union([
    Schema.Struct({
      projectId: ProjectId,
      currentThreadId: Schema.NullOr(ThreadId),
      activeThreads: Schema.Array(ProjectCoordinationEntry),
      warnings: Schema.Array(ProjectCoordinationWarning),
    }),
    Schema.Struct({
      entry: ProjectCoordinationEntry,
      activeThreads: Schema.Array(ProjectCoordinationEntry),
      warnings: Schema.Array(ProjectCoordinationWarning),
    }),
    Schema.Struct({
      cleared: Schema.Literal(true),
    }),
  ]),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies,
})
  .annotate(Tool.Title, "Project thread registry")
  .annotate(Tool.Destructive, false);

const ProjectMessageTool = Tool.make("t3_project_message", {
  description:
    "Passive inbox between active threads working on the same project. Does not wake idle threads. send: message one active sibling via toThreadId, or omit toThreadId to broadcast. read: fetch unread messages (marks read unless markRead is false). ack: mark messages read.",
  parameters: Schema.Struct({
    action: Schema.Literals(["send", "read", "ack"]),
    toThreadId: Schema.optional(ThreadId),
    message: Schema.optional(
      TrimmedNonEmptyString.check(Schema.isMaxLength(PROJECT_COORDINATION_MESSAGE_MAX_CHARS)),
    ),
    includeRead: Schema.optional(Schema.Boolean),
    markRead: Schema.optional(Schema.Boolean),
    limit: Schema.optional(clampedPositiveInt(50)),
    messageIds: Schema.optional(
      Schema.Array(ProjectCoordinationMessageId).check(Schema.isMaxLength(50)),
    ),
  }),
  success: Schema.Union([
    Schema.Struct({
      messageIds: Schema.Array(ProjectCoordinationMessageId),
      deliveredTo: Schema.Array(ThreadId),
      broadcast: Schema.Boolean,
    }),
    Schema.Struct({
      messages: Schema.Array(ProjectCoordinationMessage),
      unreadRemaining: NonNegativeInt,
    }),
    Schema.Struct({
      acknowledgedCount: NonNegativeInt,
    }),
  ]),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies,
})
  .annotate(Tool.Title, "Project thread inbox")
  .annotate(Tool.Destructive, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const CoordinationToolkit = Toolkit.make(ProjectRegistryTool, ProjectMessageTool);
