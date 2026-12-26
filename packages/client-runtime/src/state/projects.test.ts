import { describe, expect, it } from "vite-plus/test";

import {
  inferProjectTitleFromPath,
  isSocraticTutorProject,
  resolveProjectPathForDispatch,
} from "./projects.ts";

describe("resolveProjectPathForDispatch", () => {
  it("collapses dot segments in a typed absolute path so the project is not named ..", () => {
    const path = resolveProjectPathForDispatch("/home/me/code/app/..", null, "Linux");
    expect(path).toBe("/home/me/code");
    expect(inferProjectTitleFromPath(path)).toBe("code");
    expect(resolveProjectPathForDispatch("/home/me/./code/../app/", "/workspace", "Linux")).toBe(
      "/home/me/app",
    );
    expect(resolveProjectPathForDispatch("C:\\Users\\me\\app\\..", null, "Win32")).toBe(
      "C:\\Users\\me",
    );
    expect(resolveProjectPathForDispatch("//server/share/app/..", null, "win32")).toBe(
      "//server/share",
    );
    expect(inferProjectTitleFromPath("//server/share")).toBe("share");
    expect(resolveProjectPathForDispatch("///home/me/../other", null, "Linux")).toBe("/home/other");
  });
});

describe("isSocraticTutorProject", () => {
  it("recognises a loaded Socratic Tutor project by flag or workspace root", () => {
    expect(
      isSocraticTutorProject(
        { workspaceRoot: "/remote/socratic-tutor", isSocraticTutor: true },
        null,
      ),
    ).toBe(true);
    expect(
      isSocraticTutorProject(
        { workspaceRoot: "/home/user/.t3/socratic-tutor" },
        "/home/user/.t3/socratic-tutor",
      ),
    ).toBe(true);
    expect(
      isSocraticTutorProject({ workspaceRoot: "/home/user/repo" }, "/home/user/.t3/socratic-tutor"),
    ).toBe(false);
  });
});
