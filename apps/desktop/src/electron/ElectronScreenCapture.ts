// oxlint-disable effecttsgo/global-timers -- Compositor frame delay before Niri screen capture.
// oxlint-disable effecttsgo/node-builtin-import -- Runs Niri CLI and reads temporary screenshot in Electron main process.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { type BrowserWindow, nativeImage } from "electron";

const execFileAsync = NodeUtil.promisify(NodeChildProcess.execFile);
const MAX_CAPTURE_WIDTH = 1920;

export const CapturedScreenSchema = Schema.Struct({
  base64: Schema.String,
  mimeType: Schema.Literal("image/jpeg"),
  dataUrl: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
  windowContext: Schema.Array(
    Schema.Struct({
      appId: Schema.String,
      title: Schema.String,
    }),
  ),
});
export type CapturedScreen = typeof CapturedScreenSchema.Type;

export class ScreenCaptureError extends Schema.TaggedError<ScreenCaptureError>()(
  "ScreenCaptureError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryNiriWindowContext(
  niriBin: string,
  ownTitles: ReadonlyArray<string>,
): Promise<Array<{ readonly appId: string; readonly title: string }>> {
  try {
    const [{ stdout: wsOut }, { stdout: winOut }] = await Promise.all([
      execFileAsync(niriBin, ["msg", "--json", "workspaces"], { timeout: 1500 }),
      execFileAsync(niriBin, ["msg", "--json", "windows"], { timeout: 1500 }),
    ]);
    const workspaces = JSON.parse(wsOut) as Array<{
      id: number;
      is_focused?: boolean;
      is_active?: boolean;
    }>;
    const windows = JSON.parse(winOut) as Array<{
      workspace_id?: number;
      app_id?: string;
      title?: string;
    }>;
    const focusedWs = workspaces.find((w) => w.is_focused) ?? workspaces.find((w) => w.is_active);
    if (!focusedWs) return [];
    const excluded = new Set(ownTitles.map((title) => title.toLowerCase()));
    return windows
      .filter((win) => {
        if (win.workspace_id !== focusedWs.id) return false;
        const title = (win.title ?? "").trim();
        return title.length > 0 && !excluded.has(title.toLowerCase());
      })
      .map((win) => ({
        appId: (win.app_id ?? "").trim(),
        title: (win.title ?? "").trim(),
      }))
      .slice(0, 6);
  } catch {
    return [];
  }
}

async function waitForFileReady(filePath: string, timeoutMs: number): Promise<void> {
  const maxAttempts = Math.max(1, Math.ceil(timeoutMs / 50));
  let lastSize = -1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const stat = NodeFS.statSync(filePath);
      if (stat.size > 0 && stat.size === lastSize) return;
      lastSize = stat.size;
    } catch {
      // Not written yet.
    }
    await delay(50);
  }
  if (NodeFS.existsSync(filePath) && NodeFS.statSync(filePath).size > 0) return;
  throw new Error("Timed out waiting for Niri screenshot output.");
}

export const captureBehindWindow = Effect.fn("ElectronScreenCapture.captureBehindWindow")(
  function* (window: BrowserWindow | undefined) {
    if ((yield* HostProcess.Platform) !== "linux") {
      return yield* new ScreenCaptureError({
        message: "Behind-window screen capture is only supported on Linux with Niri.",
      });
    }
    const env = yield* HostProcess.Environment;
    const niriBin = env.NIRI_CMD?.trim() || "niri";
    const ownTitles = [window?.getTitle() ?? "", "D3 Code", "T3 Code"].filter(Boolean);

    return yield* Effect.tryPromise({
      try: async (): Promise<CapturedScreen> => {
        const windowContext = await queryNiriWindowContext(niriBin, ownTitles);
        const tmpPath = NodePath.join(
          NodeOS.tmpdir(),
          `socratic-tutor-capture-${process.pid}-${NodeCrypto.randomBytes(6).toString("hex")}.png`,
        );
        const wasVisible = Boolean(window && !window.isDestroyed() && window.isVisible());
        try {
          if (wasVisible && window && !window.isDestroyed()) {
            window.hide();
            await delay(180);
          }
          await execFileAsync(
            niriBin,
            ["msg", "action", "screenshot-screen", "--show-pointer", "false", "--path", tmpPath],
            { timeout: 5000 },
          );
          await waitForFileReady(tmpPath, 3000);
          const img = nativeImage.createFromPath(tmpPath);
          if (img.isEmpty()) {
            throw new Error("Captured screenshot was empty.");
          }
          const origSize = img.getSize();
          const resized =
            origSize.width > MAX_CAPTURE_WIDTH
              ? img.resize({ width: MAX_CAPTURE_WIDTH, quality: "good" })
              : img;
          const finalSize = resized.getSize();
          const jpegBuf = resized.toJPEG(86);
          const base64 = jpegBuf.toString("base64");
          return {
            base64,
            mimeType: "image/jpeg",
            dataUrl: `data:image/jpeg;base64,${base64}`,
            width: finalSize.width,
            height: finalSize.height,
            windowContext,
          };
        } finally {
          if (wasVisible && window && !window.isDestroyed()) {
            window.show();
            window.focus();
          }
          try {
            NodeFS.unlinkSync(tmpPath);
          } catch {
            // Ignore missing temp file.
          }
        }
      },
      catch: (cause) =>
        new ScreenCaptureError({
          message: cause instanceof Error ? cause.message : "Failed to capture screen with Niri.",
          cause,
        }),
    });
  },
);
