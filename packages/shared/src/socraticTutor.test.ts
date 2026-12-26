import { describe, expect, it } from "vite-plus/test";
import {
  SOCRATIC_TUTOR_INSTRUCTIONS,
  buildScreenTutorPrompt,
  buildSocraticStartPrompt,
  deriveSocraticTutorState,
  formatSocraticObsidianMarkdown,
  inferTutorPhase,
  parseSkillMap,
  stripAsciiSkillMap,
} from "./socraticTutor.ts";

describe("socraticTutor", () => {
  it("keeps instructions under Codex's 4,000-byte per-entry cap", () => {
    const bytes = new TextEncoder().encode(SOCRATIC_TUTOR_INSTRUCTIONS).length;
    expect(bytes).toBeLessThan(3_800);
  });

  it("parses an ASCII skill map with block bars and markers", () => {
    const text = [
      "Here is your starting skill map:",
      "",
      "```",
      "Topic: Probability & EV                 overall: ██████░░░░ 58%",
      "-----------------------------------------------------------------",
      "linearity of expectation [████████░░]  4/5  * independent",
      "conditional probability  [██████░░░░]  3/5  <- current focus",
      "indicator variables      [██░░░░░░░░]  1/5",
      "-----------------------------------------------------------------",
      "```",
      "",
      "Ready to dive into conditional probability?",
    ].join("\n");

    const map = parseSkillMap(text);
    expect(map).not.toBeNull();
    expect(map?.topic).toBe("Probability & EV");
    expect(map?.overallPercent).toBe(58);
    expect(map?.subskills).toEqual([
      {
        name: "linearity of expectation",
        level: 4,
        maxLevel: 5,
        marker: "independent",
        note: "independent",
      },
      {
        name: "conditional probability",
        level: 3,
        maxLevel: 5,
        marker: "focus",
        note: "current focus",
      },
      {
        name: "indicator variables",
        level: 1,
        maxLevel: 5,
        marker: undefined,
        note: undefined,
      },
    ]);
  });

  it("derives phase progression and latest skill map across messages", () => {
    const state = deriveSocraticTutorState([
      { role: "user", text: "Teach me Rust ownership" },
      { role: "assistant", text: "Let's run a short diagnostic to see what you already know." },
      { role: "user", text: "Values have one owner." },
      {
        role: "assistant",
        text: [
          "Topic: Rust Ownership    overall: ████░░░░░░ 40%",
          "-------------------------------------------------",
          "Move semantics   [██████░░░░] 3/5 <- current focus",
          "Borrowing        [██░░░░░░░░] 1/5",
          "-------------------------------------------------",
          "",
          "What happens if you use a String after passing it by value?",
        ].join("\n"),
      },
    ]);

    expect(state.topic).toBe("Rust Ownership");
    expect(state.phase).toBe("drilling");
    expect(state.overallPercent).toBe(40);
    expect(state.skillMap?.subskills).toHaveLength(2);
    expect(
      inferTutorPhase("Time for the final mixed assessment.", "drilling", state.skillMap),
    ).toBe("assessment");
  });

  it("strips fenced and unfenced ASCII skill maps while keeping prose", () => {
    const src = [
      "Nice catch.",
      "",
      "### Skill Map",
      "```",
      "Topic: Eigenvalues    overall: ██████░░░░ 60%",
      "--------------------------------------------",
      "Characteristic poly [████████░░] 4/5 * independent",
      "Diagonalization     [████░░░░░░] 2/5 <- current focus",
      "--------------------------------------------",
      "```",
      "",
      "Why must eigenvectors of distinct eigenvalues be linearly independent?",
    ].join("\n");

    const result = stripAsciiSkillMap(src);
    expect(result.stripped).toBe(true);
    expect(result.text).toBe(
      "Nice catch.\n\nWhy must eigenvectors of distinct eigenvalues be linearly independent?",
    );
  });

  it("builds target mastery start prompt and screen tutor prompt", () => {
    expect(buildSocraticStartPrompt({ prompt: "Linear algebra", targetMastery: 4 })).toBe(
      "Linear algebra",
    );
    expect(buildSocraticStartPrompt({ prompt: "Linear algebra", targetMastery: 5 })).toContain(
      "Target full mastery (5/5 on every subskill).",
    );
    const screenPrompt = buildScreenTutorPrompt(
      [{ appId: "firefox", title: "MIT 6.824 Raft Paper" }],
      "leader election",
      5,
    );
    expect(screenPrompt).toContain("MIT 6.824 Raft Paper (firefox)");
    expect(screenPrompt).toContain("leader election");
    expect(screenPrompt).toContain("5/5");
  });

  it("formats Obsidian markdown export with frontmatter, skill map table, and dialogue", () => {
    const state = deriveSocraticTutorState([
      { role: "user", text: "Teach me amortized analysis" },
      {
        role: "assistant",
        text: [
          "Topic: Amortized Analysis   overall: ████████░░ 80%",
          "----------------------------------------------------",
          "Aggregate method [████████░░] 4/5 * independent",
          "Potential method [████████░░] 4/5 * independent",
          "----------------------------------------------------",
        ].join("\n"),
      },
    ]);

    const markdown = formatSocraticObsidianMarkdown({
      title: "Amortized Analysis",
      dateIso: "2026-12-25T12:00:00.000Z",
      state,
      messages: [
        { role: "user", text: "Teach me amortized analysis" },
        { role: "assistant", text: "What is the worst-case cost of pushing onto a dynamic array?" },
      ],
    });

    expect(markdown).toContain('title: "Amortized Analysis"');
    expect(markdown).toContain("mastery: 80%");
    expect(markdown).toContain("| Aggregate method | `████░` 4/5 | independent |");
    expect(markdown).toContain("### Student");
    expect(markdown).toContain("### Tutor");
  });
});
