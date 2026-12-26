import * as Schema from "effect/Schema";
import { IsoDateTime, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { OrchestrationV2ShellThreadStatus } from "./orchestrationV2.ts";

export const PROJECT_COORDINATION_SUMMARY_MAX_CHARS = 240;
export const PROJECT_COORDINATION_PATH_MAX_CHARS = 300;
export const PROJECT_COORDINATION_MAX_CLAIMED_PATHS = 30;
export const PROJECT_COORDINATION_MESSAGE_MAX_CHARS = 4_000;

export const ProjectCoordinationMessageId = TrimmedNonEmptyString.pipe(
  Schema.brand("ProjectCoordinationMessageId"),
);
export type ProjectCoordinationMessageId = typeof ProjectCoordinationMessageId.Type;

export const ProjectCoordinationClaimedPath = TrimmedNonEmptyString.check(
  Schema.isMaxLength(PROJECT_COORDINATION_PATH_MAX_CHARS),
);

export const ProjectCoordinationEntry = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  title: Schema.String,
  link: Schema.optional(Schema.String),
  status: OrchestrationV2ShellThreadStatus,
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  parentThreadId: Schema.NullOr(ThreadId),
  relationshipToParent: Schema.NullOr(Schema.Literals(["fork", "subagent"])),
  summary: Schema.NullOr(Schema.String),
  claimedPaths: Schema.Array(Schema.String),
  updatedAt: IsoDateTime,
});
export type ProjectCoordinationEntry = typeof ProjectCoordinationEntry.Type;

export const ProjectCoordinationWarning = Schema.Struct({
  kind: Schema.Literals(["same_checkout", "overlapping_paths"]),
  threadId: ThreadId,
  otherThreadId: ThreadId,
  otherThreadTitle: Schema.String,
  worktreePath: Schema.NullOr(Schema.String),
  overlappingPaths: Schema.Array(Schema.String),
});
export type ProjectCoordinationWarning = typeof ProjectCoordinationWarning.Type;

export const ProjectCoordinationMessage = Schema.Struct({
  id: ProjectCoordinationMessageId,
  projectId: ProjectId,
  fromThreadId: ThreadId,
  fromThreadTitle: Schema.NullOr(Schema.String),
  toThreadId: ThreadId,
  broadcast: Schema.Boolean,
  body: Schema.String,
  createdAt: IsoDateTime,
  readAt: Schema.NullOr(IsoDateTime),
});
export type ProjectCoordinationMessage = typeof ProjectCoordinationMessage.Type;

export const ProjectCoordinationSnapshotInput = Schema.Struct({
  projectId: ProjectId,
  forThreadId: Schema.optional(ThreadId),
});
export type ProjectCoordinationSnapshotInput = typeof ProjectCoordinationSnapshotInput.Type;

export const ProjectCoordinationSnapshot = Schema.Struct({
  projectId: ProjectId,
  activeThreads: Schema.Array(ProjectCoordinationEntry),
  warnings: Schema.Array(ProjectCoordinationWarning),
});
export type ProjectCoordinationSnapshot = typeof ProjectCoordinationSnapshot.Type;

export class ProjectCoordinationRpcError extends Schema.TaggedError<ProjectCoordinationRpcError>()(
  "ProjectCoordinationRpcError",
  {
    operation: Schema.Literals(["snapshot"]),
    projectId: ProjectId,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Failed to read project coordination ${this.operation} for project ${this.projectId}.`;
  }
}
