import { STARTER_TOPICS, type SocraticTargetMastery } from "@t3tools/shared/socraticTutor";
import { T, useGT } from "gt-react";
import { GraduationCapIcon, LoaderCircleIcon, ScanEyeIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useSocraticTutorStore } from "~/socraticTutorStore";

export function SocraticTutorDraftHero(props: {
  readonly projectSelector: ReactNode;
  readonly orStartWithoutProject: ReactNode;
  readonly onPickStarterTopic?: ((topic: string) => void) | undefined;
  readonly onTeachFromScreen?: (() => void) | undefined;
  readonly capturingScreen?: boolean | undefined;
}) {
  const gt = useGT();
  const targetMastery = useSocraticTutorStore((state) => state.targetMastery);
  const setTargetMastery = useSocraticTutorStore((state) => state.setTargetMastery);
  const showScreenCapture =
    props.onTeachFromScreen !== undefined &&
    typeof window !== "undefined" &&
    typeof window.desktopBridge?.captureScreenBehindWindow === "function";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center">
      <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning-surface px-2.5 py-0.5 font-medium text-warning-foreground text-xs">
        <GraduationCapIcon className="size-3.5" />
        <span>
          <T>Socratic Tutor</T>
        </span>
      </div>

      <h1 className="w-full text-center font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
        <T>What do you want to master?</T>
      </h1>

      <div className="pointer-events-auto mt-3 flex flex-wrap items-center justify-center gap-2">
        <div
          role="radiogroup"
          aria-label={gt("Target mastery")}
          className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5 text-xs"
        >
          {([4, 5] as const satisfies ReadonlyArray<SocraticTargetMastery>).map((level) => {
            const active = targetMastery === level;
            return (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTargetMastery(level)}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 transition-colors",
                  active
                    ? "bg-background font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="mr-1 font-mono text-2xs">{level}/5</span>
                {level === 4 ? <T>Independent</T> : <T>Full mastery</T>}
              </button>
            );
          })}
        </div>

        {showScreenCapture ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={props.capturingScreen === true}
            onClick={() => props.onTeachFromScreen?.()}
            aria-label={gt("Capture what is on your screen and start a Socratic diagnostic")}
          >
            {props.capturingScreen ? (
              <LoaderCircleIcon className="size-3.5 animate-spin" />
            ) : (
              <ScanEyeIcon className="size-3.5" />
            )}
            <span>
              <T>Teach from screen</T>
            </span>
          </Button>
        ) : null}
      </div>

      {props.onPickStarterTopic ? (
        <div className="pointer-events-auto mt-3 flex flex-wrap items-center justify-center gap-1.5">
          {STARTER_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => props.onPickStarterTopic?.(topic)}
              className="cursor-pointer rounded-full border border-border/65 bg-background/70 px-2.5 py-1 text-muted-foreground text-xs transition-colors hover:border-warning/45 hover:bg-warning-surface hover:text-foreground"
            >
              {topic}
            </button>
          ))}
        </div>
      ) : null}

      <p className="mt-3 flex h-6 w-full items-center justify-center gap-1.5 text-sm">
        {props.projectSelector}
        {props.orStartWithoutProject ? (
          <>
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
            {props.orStartWithoutProject}
          </>
        ) : null}
      </p>
    </div>
  );
}
