import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  PHASE_LABEL,
  PHASE_TRACK,
  clampPercent,
  deriveSocraticTutorState,
  levelTone,
  phaseIndex,
  type SubskillState,
} from "@t3tools/shared/socraticTutor";
import { RegistryContext } from "@effect/atom-react";
import * as DateTime from "effect/DateTime";
import { msg, T, useGT, useMessages } from "gt-react";
import { CheckIcon, CrosshairIcon, FileDownIcon, GraduationCapIcon } from "lucide-react";
import { useContext, useState } from "react";

import { Button } from "~/components/ui/button";
import { ScrollArea } from "~/components/ui/scroll-area";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { cn } from "~/lib/utils";
import { useThreadProjection } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";

const REDUNDANT_NOTES = new Set(["current focus", "independent", "mastered"]);

function segmentColorClass(tone: ReturnType<typeof levelTone>): string {
  switch (tone) {
    case "mastered":
      return "bg-success";
    case "independent":
      return "bg-info";
    case "mid":
      return "bg-warning";
    case "low":
      return "bg-muted-foreground/60";
  }
}

function SkillRow({ skill }: { readonly skill: SubskillState }) {
  const gt = useGT();
  const max = skill.maxLevel > 0 ? skill.maxLevel : 5;
  const level = Math.max(0, Math.min(max, Math.round(skill.level)));
  const tone = levelTone(skill);
  const marker = skill.marker;
  const note = skill.note?.trim();
  const showNote = Boolean(note) && !REDUNDANT_NOTES.has(note!.toLowerCase());
  const fillClass = segmentColorClass(tone);

  return (
    <li
      className={cn(
        "rounded-lg border border-border/60 bg-card/50 px-3 py-2.5",
        marker === "focus" && "border-warning/45 bg-warning-surface",
        marker === "mastered" && "border-success/35 bg-success/5",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs">
        {marker === "focus" ? (
          <CrosshairIcon
            className="size-3.5 shrink-0 text-warning"
            aria-label={gt`Current focus`}
          />
        ) : null}
        {marker === "mastered" ? (
          <CheckIcon className="size-3.5 shrink-0 text-success" aria-label={gt`Mastered`} />
        ) : null}
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{skill.name}</span>
        <span className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
          {level}/{max}
        </span>
      </div>
      <div
        className="mt-2 grid gap-1"
        style={{ gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))` }}
        aria-hidden
      >
        {Array.from({ length: max }, (_, index) => (
          <span
            key={index}
            className={cn("h-1.5 rounded-full", index < level ? fillClass : "bg-muted")}
          />
        ))}
      </div>
      {showNote ? (
        <p className="mt-1.5 text-2xs text-muted-foreground leading-snug">{note}</p>
      ) : null}
    </li>
  );
}

function extractThreadTutorMessages(
  projection: ReturnType<typeof useThreadProjection>,
): Array<{ readonly role: "user" | "assistant" | "system"; readonly text: string }> {
  if (!projection) return [];
  const data = projection.projection;
  const items: Array<{
    readonly role: "user" | "assistant" | "system";
    readonly text: string;
    readonly createdAtMs: number;
  }> = [];
  const assistantTurnItems = data.turnItems.filter(
    (
      item,
    ): item is Extract<(typeof data.turnItems)[number], { readonly type: "assistant_message" }> =>
      item.type === "assistant_message" && item.text.trim().length > 0,
  );
  for (const message of data.messages) {
    if (message.role === "assistant" && assistantTurnItems.length > 0) continue;
    items.push({
      role: message.role,
      text: message.text,
      createdAtMs: DateTime.toEpochMillis(message.createdAt),
    });
  }
  for (const item of assistantTurnItems) {
    items.push({
      role: "assistant",
      text: item.text,
      createdAtMs: DateTime.toEpochMillis(item.startedAt ?? item.updatedAt),
    });
  }
  items.sort((left, right) => left.createdAtMs - right.createdAtMs);
  return items;
}

export function useSocraticTutorThreadState(threadRef: ScopedThreadRef | null, fallbackTitle = "") {
  const thread = useThreadProjection(threadRef);
  const messages = extractThreadTutorMessages(thread);
  const title = thread?.projection.thread.title || fallbackTitle;
  const state = deriveSocraticTutorState(messages, title);
  return {
    state,
    hasMessages: messages.length > 0,
    threadTitle: title,
  };
}

export function SocraticMasteryPanel({
  threadRef,
  threadTitle,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly threadTitle: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const registry = useContext(RegistryContext);
  const [exporting, setExporting] = useState(false);
  const { state, hasMessages } = useSocraticTutorThreadState(threadRef, threadTitle);
  const map = state.skillMap;
  const percent = clampPercent(map?.overallPercent ?? state.overallPercent);
  const currentPhaseIndex = phaseIndex(state.phase);

  const handleExportObsidian = () => {
    if (exporting || !hasMessages) return;
    setExporting(true);
    const command = projectEnvironment.exportSocraticTutorObsidian;
    void runAtomCommand(
      registry,
      command,
      { environmentId: threadRef.environmentId, input: { threadId: threadRef.threadId } },
      { label: command.label, reportFailure: false, reportDefect: true },
    )
      .then((result) => {
        if (result._tag === "Success") {
          toastManager.add(
            stackedThreadToast({
              type: "success",
              title: gt`Exported to Obsidian`,
              description: result.value.path,
            }),
          );
        } else if (!isAtomCommandInterrupted(result)) {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Could not export to Obsidian`,
              description:
                thrownErrorMessage(squashAtomCommandFailure(result), m) ??
                m(msg("An error occurred.")),
            }),
          );
        }
      })
      .finally(() => {
        setExporting(false);
      });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-4">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-muted-foreground text-xs uppercase tracking-wider">
                <GraduationCapIcon className="size-3.5 text-warning" />
                <span>
                  <T>Mastery</T>
                </span>
              </div>
              {map?.topic && map.topic.trim().toLowerCase() !== threadTitle.trim().toLowerCase() ? (
                <p className="mt-1 truncate font-medium text-foreground text-sm">{map.topic}</p>
              ) : null}
            </div>
            <div className="shrink-0 font-mono font-semibold text-2xl text-foreground leading-none tabular-nums">
              {percent}
              <span className="ml-0.5 text-muted-foreground text-xs font-normal">%</span>
            </div>
          </header>

          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-warning transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>

          <ol
            className="grid grid-cols-4 gap-1.5"
            aria-label={gt`Phase: ${{ phase: PHASE_LABEL[state.phase] }}`}
          >
            {PHASE_TRACK.map((entry, index) => {
              const isDone = index < currentPhaseIndex;
              const isCurrent = index === currentPhaseIndex;
              return (
                <li
                  key={entry.id}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-md border px-1.5 py-1.5 text-center text-2xs",
                    isDone && "border-success/35 bg-success/10 text-success-foreground",
                    isCurrent &&
                      "border-warning/50 bg-warning-surface font-medium text-warning-foreground",
                    !isDone && !isCurrent && "border-border/50 bg-muted/30 text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      isDone && "bg-success",
                      isCurrent && "bg-warning",
                      !isDone && !isCurrent && "bg-muted-foreground/35",
                    )}
                  />
                  <span className="truncate">{entry.label}</span>
                </li>
              );
            })}
          </ol>

          {map && map.subskills.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {map.subskills.map((skill) => (
                <SkillRow key={skill.name} skill={skill} />
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed border-border/70 px-3.5 py-6 text-center text-muted-foreground text-xs">
              <T>Skill map appears after the diagnostic.</T>
            </div>
          )}
        </div>
      </ScrollArea>

      <footer className="shrink-0 border-t border-border/70 p-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          disabled={!hasMessages || exporting}
          onClick={() => void handleExportObsidian()}
        >
          <FileDownIcon className="size-3.5" />
          {exporting ? <T>Exporting...</T> : <T>Export to Obsidian</T>}
        </Button>
      </footer>
    </div>
  );
}
