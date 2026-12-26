import { describe, expect, it } from "vite-plus/test";

import { isScratchProject, isSocraticTutorProject } from "./projects.ts";

describe("isScratchProject", () => {
  it.each([null, undefined])(
    "recognises a loaded scratch project when its environment offers no available root (%s)",
    (scratchWorkspaceRoot) => {
      const project = { workspaceRoot: "/remote/scratch", isScratch: true as const };

      expect(isScratchProject(project, scratchWorkspaceRoot)).toBe(true);
    },
  );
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
