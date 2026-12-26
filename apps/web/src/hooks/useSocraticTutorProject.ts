import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { RegistryContext } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { availableSocraticTutorWorkspaceRoot } from "@t3tools/client-runtime/operations/projects";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import type { AtomRegistry } from "effect/reactivity";
import { msg } from "gt-react";
import { useContext } from "react";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { m } from "~/i18n/messages";
import {
  type EnvironmentPresentation,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "~/state/environments";
import { projectEnvironment } from "~/state/projects";
import { type NewThreadHandler, useNewThreadHandler } from "./useHandleNewThread";

function reportSocraticTutorFailure(title: string, error: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: thrownErrorMessage(error, m) ?? m(msg("An error occurred.")),
    }),
  );
}

type SocraticTutorEnvironment = Pick<EnvironmentPresentation, "connection" | "serverConfig"> & {
  readonly environmentId: EnvironmentId;
};

function createSocraticTutorProjectActions(input: {
  readonly environments: () => Iterable<SocraticTutorEnvironment>;
  readonly primaryEnvironmentId: () => EnvironmentId | null;
  readonly registry: AtomRegistry.AtomRegistry;
  readonly handleNewThread: NewThreadHandler;
}) {
  const socraticTutorWorkspaceRootFor = (environmentId: EnvironmentId | null): string | null => {
    let environment: SocraticTutorEnvironment | undefined;
    for (const entry of input.environments()) {
      if (entry.environmentId === environmentId) environment = entry;
    }
    return availableSocraticTutorWorkspaceRoot(
      environment?.connection.phase,
      environment?.serverConfig,
    );
  };

  const socraticTutorEnvironmentId = (fallback: EnvironmentId | null): EnvironmentId | null => {
    const primary = input.primaryEnvironmentId();
    if (primary !== null && socraticTutorWorkspaceRootFor(primary) !== null) return primary;
    if (fallback !== null && socraticTutorWorkspaceRootFor(fallback) !== null) return fallback;
    const offering = [...input.environments()].filter(
      (entry) => socraticTutorWorkspaceRootFor(entry.environmentId) !== null,
    );
    return offering.length === 1 ? (offering[0]?.environmentId ?? null) : null;
  };

  const openSocraticTutorProject = async (
    environmentId: EnvironmentId,
    failureTitle = m(msg("Could not start Socratic Tutor")),
  ): Promise<EnvironmentProject | null> => {
    const command = projectEnvironment.openSocraticTutor;
    const result = await runAtomCommand(
      input.registry,
      command,
      { environmentId, input: {} },
      { label: command.label, reportFailure: false, reportDefect: true },
    );
    if (result._tag === "Success") return result.value;
    if (!isAtomCommandInterrupted(result)) {
      reportSocraticTutorFailure(failureTitle, squashAtomCommandFailure(result));
    }
    return null;
  };

  const startSocraticTutorThread = async (environmentId: EnvironmentId) => {
    const project = await openSocraticTutorProject(environmentId);
    if (project) {
      await input
        .handleNewThread(scopeProjectRef(project.environmentId, project.id))
        .catch((error: unknown) =>
          reportSocraticTutorFailure(m(msg("Could not start Socratic Tutor")), error),
        );
    }
  };

  return {
    socraticTutorWorkspaceRootFor,
    socraticTutorEnvironmentId,
    openSocraticTutorProject,
    startSocraticTutorThread,
  };
}

export function useSocraticTutorProject() {
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const registry = useContext(RegistryContext);
  const handleNewThread = useNewThreadHandler();
  return createSocraticTutorProjectActions({
    environments: () => environments,
    primaryEnvironmentId: () => primaryEnvironmentId,
    registry,
    handleNewThread,
  });
}
