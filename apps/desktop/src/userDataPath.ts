// oxlint-disable effecttsgo/node-builtin-import -- Pre-ready Electron userData path probe runs synchronously.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

interface ResolveDesktopUserDataPathInput {
  readonly baseDir?: string | undefined;
  readonly isDevelopment?: boolean;
  readonly platform: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  readonly homeDir?: string;
  readonly pathExists?: (path: string) => boolean;
}

const DEFAULT_BASE_DIR_NAME = ".t3";

function resolveAppDataBase(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  homeDir: string,
): string {
  if (platform === "win32") {
    return env.APPDATA || NodePath.join(homeDir, "AppData", "Roaming");
  }

  if (platform === "darwin") {
    return NodePath.join(homeDir, "Library", "Application Support");
  }

  return env.XDG_CONFIG_HOME || NodePath.join(homeDir, ".config");
}

export function resolveDesktopUserDataPath(input: ResolveDesktopUserDataPathInput): string {
  const baseDir = input.baseDir?.trim();
  const homeDir = input.homeDir ?? NodeOS.homedir();
  const defaultBaseDir = NodePath.join(homeDir, DEFAULT_BASE_DIR_NAME);

  if (baseDir && NodePath.resolve(baseDir) !== NodePath.resolve(defaultBaseDir)) {
    return NodePath.join(baseDir, "userdata");
  }

  const isDevelopment = input.isDevelopment ?? false;
  const platform = input.platform;
  const env = input.env ?? process.env;
  const pathExists = input.pathExists ?? NodeFS.existsSync;
  const appDataBase = resolveAppDataBase(platform, env, homeDir);
  const legacyDirName = isDevelopment ? "T3 Code (Dev)" : "T3 Code (Alpha)";
  const userDataDirName = isDevelopment ? "t3code-dev" : "t3code";
  const legacyPath = NodePath.join(appDataBase, legacyDirName);

  if (pathExists(legacyPath)) {
    return legacyPath;
  }

  return NodePath.join(appDataBase, userDataDirName);
}
