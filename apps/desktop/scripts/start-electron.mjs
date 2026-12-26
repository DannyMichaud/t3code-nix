import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { desktopDir, resolveElectronLaunchCommand } from "./electron-launcher.mjs";

// oxlint-disable-next-line t3code/no-global-process-runtime -- Standalone launcher script has no Effect runtime.
const hostPlatform = process.platform;
// oxlint-disable-next-line t3code/no-global-process-runtime -- Standalone launcher script has no Effect runtime.
const hostArch = process.arch;

function needsNativeHelperBuild(outputPath, sourcePaths) {
  try {
    const outputMtimeMs = NodeFS.statSync(outputPath).mtimeMs;
    return sourcePaths.some((sourcePath) => NodeFS.statSync(sourcePath).mtimeMs > outputMtimeMs);
  } catch {
    return true;
  }
}

if (hostPlatform === "linux") {
  const browserSecretRoot = NodePath.resolve(desktopDir, "../../native/browser-secret");
  const browserSecretOutput = NodePath.resolve(
    browserSecretRoot,
    "build",
    hostArch,
    "t3-browser-secret",
  );
  const browserSecretScript = NodePath.join(desktopDir, "scripts/build-browser-secret.mjs");
  if (
    needsNativeHelperBuild(browserSecretOutput, [
      NodePath.resolve(browserSecretRoot, "main.c"),
      browserSecretScript,
    ])
  ) {
    NodeChildProcess.execFileSync(process.execPath, [browserSecretScript], { stdio: "inherit" });
  }
}

if (hostPlatform === "darwin") {
  const appleSpeechRoot = NodePath.resolve(desktopDir, "../../native/apple-speech");
  const appleSpeechOutput = NodePath.resolve(appleSpeechRoot, "build", hostArch, "t3-apple-speech");
  const appleSpeechScript = NodePath.join(desktopDir, "scripts/build-apple-speech.mjs");
  if (
    needsNativeHelperBuild(appleSpeechOutput, [
      NodePath.resolve(appleSpeechRoot, "AppleSpeech.swift"),
      NodePath.resolve(appleSpeechRoot, "AppleSpeechEngine.swift"),
      appleSpeechScript,
    ])
  ) {
    NodeChildProcess.execFileSync(process.execPath, [appleSpeechScript], { stdio: "inherit" });
  }
}

const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const desktopEntry = NodeFS.existsSync(NodePath.join(desktopDir, "dist-electron/boot.cjs"))
  ? "dist-electron/boot.cjs"
  : "dist-electron/main.cjs";
const electronCommand = resolveElectronLaunchCommand(
  [desktopEntry, ...process.argv.slice(2)],
  childEnv,
);
const child = NodeChildProcess.spawn(electronCommand.electronPath, electronCommand.args, {
  stdio: "inherit",
  cwd: desktopDir,
  env: childEnv,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
