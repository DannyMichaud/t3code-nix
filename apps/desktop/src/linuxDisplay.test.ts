// oxlint-disable effecttsgo/node-builtin-import -- Test creates real Unix domain sockets in a temp dir.
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import { resolveLinuxWaylandEnvironment } from "./linuxDisplay.js";

const runtimeDirs = new Set<string>();
const socketServers = new Set<NodeNet.Server>();

async function createUnixSocket(socketPath: string): Promise<void> {
  await NodeFSP.mkdir(NodePath.dirname(socketPath), { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const server = NodeNet.createServer();
    server.once("error", reject);
    server.listen(socketPath, () => {
      socketServers.add(server);
      resolve();
    });
  });
}

async function makeRuntimeDir(): Promise<string> {
  const runtimeDir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3code-wayland-"));
  runtimeDirs.add(runtimeDir);
  return runtimeDir;
}

afterEach(async () => {
  for (const server of socketServers) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }
  socketServers.clear();

  for (const runtimeDir of runtimeDirs) {
    await NodeFSP.rm(runtimeDir, { recursive: true, force: true });
  }
  runtimeDirs.clear();
});

describe("resolveLinuxWaylandEnvironment", () => {
  it("keeps an inherited wayland socket when it is still valid", async () => {
    const runtimeDir = await makeRuntimeDir();
    const socketPath = NodePath.join(runtimeDir, "wayland-4");
    await createUnixSocket(socketPath);

    expect(
      resolveLinuxWaylandEnvironment(
        {
          WAYLAND_DISPLAY: "wayland-4",
          XDG_RUNTIME_DIR: runtimeDir,
        },
        { platform: "linux" },
      ),
    ).toEqual({
      WAYLAND_DISPLAY: "wayland-4",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });

  it("recovers the active wayland socket from the current Hyprland instance lock", async () => {
    const runtimeDir = await makeRuntimeDir();
    const hyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-a");
    await NodeFSP.mkdir(hyprRuntimeDir, { recursive: true });
    await NodeFSP.writeFile(NodePath.join(hyprRuntimeDir, "hyprland.lock"), "2554\nwayland-1\n");
    await createUnixSocket(NodePath.join(hyprRuntimeDir, ".socket.sock"));

    await createUnixSocket(NodePath.join(runtimeDir, "wayland-1"));

    expect(
      resolveLinuxWaylandEnvironment(
        {
          HYPRLAND_INSTANCE_SIGNATURE: "instance-a",
          XDG_RUNTIME_DIR: runtimeDir,
        },
        { platform: "linux" },
      ),
    ).toEqual({
      HYPRLAND_INSTANCE_SIGNATURE: "instance-a",
      WAYLAND_DISPLAY: "wayland-1",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });

  it("falls back to a single Hyprland instance when the signature is missing", async () => {
    const runtimeDir = await makeRuntimeDir();
    const hyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-a");
    await NodeFSP.mkdir(hyprRuntimeDir, { recursive: true });
    await NodeFSP.writeFile(NodePath.join(hyprRuntimeDir, "hyprland.lock"), "2554\nwayland-8\n");
    await createUnixSocket(NodePath.join(hyprRuntimeDir, ".socket.sock"));

    await createUnixSocket(NodePath.join(runtimeDir, "wayland-8"));

    expect(
      resolveLinuxWaylandEnvironment(
        {
          XDG_RUNTIME_DIR: runtimeDir,
        },
        { platform: "linux" },
      ),
    ).toEqual({
      HYPRLAND_INSTANCE_SIGNATURE: "instance-a",
      WAYLAND_DISPLAY: "wayland-8",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });

  it("recovers the matching Hyprland instance signature from an inherited wayland display", async () => {
    const runtimeDir = await makeRuntimeDir();
    const firstHyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-a");
    const secondHyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-b");
    await NodeFSP.mkdir(firstHyprRuntimeDir, { recursive: true });
    await NodeFSP.mkdir(secondHyprRuntimeDir, { recursive: true });
    await NodeFSP.writeFile(
      NodePath.join(firstHyprRuntimeDir, "hyprland.lock"),
      "2554\nwayland-1\n",
    );
    await NodeFSP.writeFile(
      NodePath.join(secondHyprRuntimeDir, "hyprland.lock"),
      "2555\nwayland-2\n",
    );
    await createUnixSocket(NodePath.join(firstHyprRuntimeDir, ".socket.sock"));
    await createUnixSocket(NodePath.join(secondHyprRuntimeDir, ".socket.sock"));

    await createUnixSocket(NodePath.join(runtimeDir, "wayland-1"));
    await createUnixSocket(NodePath.join(runtimeDir, "wayland-2"));

    expect(
      resolveLinuxWaylandEnvironment(
        {
          WAYLAND_DISPLAY: "wayland-2",
          XDG_RUNTIME_DIR: runtimeDir,
        },
        { platform: "linux" },
      ),
    ).toEqual({
      HYPRLAND_INSTANCE_SIGNATURE: "instance-b",
      WAYLAND_DISPLAY: "wayland-2",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });

  it("deduplicates duplicate Hyprland lockfiles that point at the same socket", async () => {
    const runtimeDir = await makeRuntimeDir();
    const firstHyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-a");
    const secondHyprRuntimeDir = NodePath.join(runtimeDir, "hypr", "instance-b");
    await NodeFSP.mkdir(firstHyprRuntimeDir, { recursive: true });
    await NodeFSP.mkdir(secondHyprRuntimeDir, { recursive: true });
    await NodeFSP.writeFile(
      NodePath.join(firstHyprRuntimeDir, "hyprland.lock"),
      "2554\nwayland-1\n",
    );
    await NodeFSP.writeFile(
      NodePath.join(secondHyprRuntimeDir, "hyprland.lock"),
      "859777\nwayland-1\n",
    );

    await createUnixSocket(NodePath.join(runtimeDir, "wayland-1"));

    expect(
      resolveLinuxWaylandEnvironment(
        {
          XDG_RUNTIME_DIR: runtimeDir,
        },
        { platform: "linux" },
      ),
    ).toEqual({
      WAYLAND_DISPLAY: "wayland-1",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });

  it("uses the single available wayland socket when the session is wayland", async () => {
    const runtimeDir = await makeRuntimeDir();
    await createUnixSocket(NodePath.join(runtimeDir, "wayland-2"));

    expect(
      resolveLinuxWaylandEnvironment(
        {
          XDG_RUNTIME_DIR: runtimeDir,
          XDG_SESSION_TYPE: "wayland",
        },
        { platform: "linux" },
      ),
    ).toEqual({
      WAYLAND_DISPLAY: "wayland-2",
      XDG_RUNTIME_DIR: runtimeDir,
      XDG_SESSION_TYPE: "wayland",
    });
  });
});
