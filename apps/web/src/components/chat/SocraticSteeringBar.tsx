import { STEERING_ACTIONS } from "@t3tools/shared/socraticTutor";
import { T, useGT } from "gt-react";
import { LoaderCircleIcon, ScanEyeIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

export function SocraticSteeringBar(props: {
  readonly disabled: boolean;
  readonly capturingScreen: boolean;
  readonly onSteer: (prompt: string) => void;
  readonly onCaptureScreen?: (() => void) | undefined;
}) {
  const gt = useGT();
  const showScreenCapture =
    props.onCaptureScreen !== undefined &&
    typeof window !== "undefined" &&
    typeof window.desktopBridge?.captureScreenBehindWindow === "function";

  return (
    <div
      className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1"
      aria-label={gt("Socratic Tutor controls")}
    >
      {STEERING_ACTIONS.map((action) => (
        <Button
          key={action.prompt}
          type="button"
          size="xs"
          variant="outline"
          disabled={props.disabled || props.capturingScreen}
          onClick={() => props.onSteer(action.prompt)}
        >
          {action.label}
        </Button>
      ))}
      {showScreenCapture ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={props.disabled || props.capturingScreen}
          onClick={() => props.onCaptureScreen?.()}
          aria-label={gt("Capture what is on your screen for this turn")}
        >
          {props.capturingScreen ? (
            <LoaderCircleIcon className="size-3 animate-spin" />
          ) : (
            <ScanEyeIcon className="size-3" />
          )}
          <span>
            <T>Share screen</T>
          </span>
        </Button>
      ) : null}
    </div>
  );
}
