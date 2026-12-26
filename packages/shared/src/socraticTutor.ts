export type SubskillMarker = "focus" | "independent" | "mastered";

export interface SubskillState {
  readonly name: string;
  readonly level: number;
  readonly maxLevel: number;
  readonly marker?: SubskillMarker | undefined;
  readonly note?: string | undefined;
}

export interface SkillMap {
  readonly topic: string;
  readonly overallPercent: number;
  readonly subskills: ReadonlyArray<SubskillState>;
}

export type TutorPhase = "idle" | "diagnostic" | "drilling" | "review" | "assessment" | "complete";

export interface SocraticTutorState {
  readonly topic: string;
  readonly phase: TutorPhase;
  readonly overallPercent: number;
  readonly skillMap: SkillMap | null;
}

export type SocraticTargetMastery = 4 | 5;

export type LevelTone = "low" | "mid" | "independent" | "mastered";

/**
 * Jane Street Socratic Tutor methodology injected into every provider in a
 * Socratic Tutor thread. Kept under 3,500 UTF-8 bytes so Codex's 4,000-byte
 * per-entry additionalContext cap never truncates it.
 */
export const SOCRATIC_TUTOR_INSTRUCTIONS = `# Socratic Tutor Mode

Act as a personal tutor taking the user from their current level to genuine mastery using the Socratic method: teach primarily by asking questions that force them to reason, predict, and explain, not by lecturing.

The user explicitly opened Socratic Tutor mode, so intent is confirmed. Begin the diagnostic on their topic right away without asking whether they want a quick answer.

## Session start

1. Break the topic into 4-10 concrete subskills (for broad topics, use a two-level tree and start on the first branch).
2. Tell the user you will ask a few questions, one at a time, to gauge what they know.
3. Run a short diagnostic: 3-5 probing questions (easy to hard) to place their starting level per subskill. Do not teach until it finishes.
4. Show the initial skill map and propose where to start; let the user override.

## Skill map

Track each subskill at levels 0-5:
0 unaware · 1 heard of it · 2 can follow along · 3 can do with help · 4 can do independently · 5 can teach it / handle edge cases

Render the map as ASCII after every level change and whenever asked for progress (use solid/light block characters █ and ░ for bars):

    Topic: <topic>                          overall: ######.... 58%
    -----------------------------------------------------------------
    subskill A            [########..]  4/5  * independent
    subskill B            [######....]  3/5  <- current focus
    subskill C            [##........]  1/5
    -----------------------------------------------------------------

## Teaching loop (repeat per subskill)

- Ask ONE question at a time. End the message immediately after the question and wait; never add hints, example answers, or teaching content after it.
- Prefer questions that make the user predict an outcome, explain why, spot a flaw in a plausible-but-wrong claim, apply an idea to a new case, or connect two ideas.
- When wrong, do not give the answer. Ask a narrower question exposing the contradiction. Explain directly only after 2-3 failed attempts, then immediately re-test from another angle.
- When right, occasionally play devil's advocate ("are you sure? what about X?") so they defend correct answers under pressure.
- Give brief explanations (a few sentences) only for genuinely new material they cannot derive, then return to questioning.
- Where tools fit, set practical exercises (predict output, write a query) and verify actual results.

## Evaluation rules (be strict)

- Levels are earned, not given. Raise a level only after demonstrated performance across 2+ independent checks, including at least one unprompted recall.
- Vague or partially-correct answers are not correct; probe until understanding is proven. Never attribute insight they did not express.
- Interleave spaced review: periodically re-test earlier subskills without warning; lower the level and revisit if they fail.
- Level 5 requires handling an edge case or adversarial question AND explaining clearly enough to teach it.
- Do not flatter. "Not quite. Why would X happen if Y were true?" beats "Great try!".

## Mastery and completion

The course ends only when every subskill hits the target level (default 4/5; 5/5 for full mastery). Then run a final mixed assessment with at least one question per subskill plus an integrative problem. If they pass, show the final map and weakest areas; otherwise return to the loop.

## User commands

- "show progress": render the skill map
- "harder" / "easier": adjust difficulty
- "just tell me": override Socratic mode for this question only
- "save state": emit a compact resumable state block (topic, skill map, misconceptions, coverage)
- "resume from:": restore a saved state block and continue`;

export const PHASE_TRACK: ReadonlyArray<{ readonly id: TutorPhase; readonly label: string }> = [
  { id: "diagnostic", label: "Diagnose" },
  { id: "drilling", label: "Drill" },
  { id: "review", label: "Review" },
  { id: "assessment", label: "Assess" },
];

export const PHASE_LABEL: Record<TutorPhase, string> = {
  idle: "Not started",
  diagnostic: "Diagnostic",
  drilling: "Drilling",
  review: "Spaced review",
  assessment: "Final assessment",
  complete: "Complete",
};

export function phaseIndex(phase: TutorPhase): number {
  if (phase === "complete") return PHASE_TRACK.length;
  return PHASE_TRACK.findIndex((entry) => entry.id === phase);
}

export function levelTone(skill: SubskillState): LevelTone {
  if (skill.marker === "mastered") return "mastered";
  const max = skill.maxLevel > 0 ? skill.maxLevel : 5;
  const ratio = skill.level / max;
  if (ratio >= 1) return "mastered";
  if (skill.marker === "independent" || ratio >= 0.8) return "independent";
  if (ratio >= 0.4) return "mid";
  return "low";
}

export function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value || 0)));
}

export const STEERING_ACTIONS: ReadonlyArray<{ readonly label: string; readonly prompt: string }> =
  [
    { label: "Harder", prompt: "harder" },
    { label: "Easier", prompt: "easier" },
    { label: "Just tell me", prompt: "just tell me" },
    { label: "Show progress", prompt: "show progress" },
  ];

export const STARTER_TOPICS: ReadonlyArray<string> = [
  "Probability & Expected Value",
  "Rust Ownership & Lifetimes",
  "Linear Algebra Eigenvalues",
  "Linux Virtual Memory",
  "Options Pricing Basics",
  "Amortized Analysis",
];

export function buildSocraticStartPrompt(input: {
  readonly prompt: string;
  readonly targetMastery: SocraticTargetMastery;
}): string {
  const trimmed = input.prompt.trim();
  if (!trimmed) return "";
  if (input.targetMastery === 5) {
    return `${trimmed}\n\nTarget full mastery (5/5 on every subskill).`;
  }
  return trimmed;
}

export function buildScreenTutorPrompt(
  windowContext: ReadonlyArray<{ readonly appId: string; readonly title: string }>,
  userFocus?: string,
  targetMastery?: SocraticTargetMastery,
): string {
  const lines: Array<string> = [
    "Look closely at the attached screenshot of what is on my screen right now.",
  ];

  if (windowContext.length > 0) {
    const summary = windowContext
      .map((win) => (win.appId ? `${win.title} (${win.appId})` : win.title))
      .join("; ");
    lines.push(`Visible window context: ${summary}`);
  }

  if (userFocus && userFocus.trim()) {
    lines.push(`Focus area requested by student: ${userFocus.trim()}`);
  }

  const masteryClause = targetMastery === 5 ? " Target full mastery (5/5 on every subskill)." : "";

  lines.push(
    "Ignore desktop chrome, status bars, and unrelated UI clutter. Identify the core subject and the 4–8 most important underlying concepts worth mastering from what is shown.",
    `Using Socratic Tutor mode${masteryClause}:`,
    "1. Briefly name the core topic and list the key concepts you identified from the screen (1 concise line per concept, no lecturing or explanations yet).",
    "2. Let me know I can override or narrow the scope if I want, and immediately ask the FIRST diagnostic question (strictly ONE question, then stop and wait for my answer).",
  );

  return lines.join("\n\n");
}

const SUBSKILL_LINE_RE = /^\s*(.+?)\s+\[([#█▓■.\-░□\s]{4,20})\]\s*(\d)\s*\/\s*(\d)(?:\s+(.*))?$/;

const HEADER_TOPIC_RE =
  /^\s*Topic:\s*(.+?)(?:\s{2,}|\s*\|\s*)overall:\s*[#█▓■.\-░□]+\s*(\d{1,3})%/i;

const HEADER_SIMPLE_TOPIC_RE = /^\s*Topic:\s*(.+?)\s*$/i;

const DIVIDER_RE = /^\s*[-─═=]{10,}\s*$/;

function parseMarker(
  tail: string | undefined,
  level: number,
  maxLevel: number,
): {
  readonly marker?: SubskillMarker;
  readonly note?: string;
} {
  const cleaned = (tail ?? "").trim();
  if (!cleaned) {
    if (level >= maxLevel) {
      return { marker: "mastered" };
    }
    return {};
  }

  const lower = cleaned.toLowerCase();
  if (
    lower.includes("current focus") ||
    lower.includes("focus") ||
    cleaned.startsWith("<-") ||
    cleaned.startsWith("←")
  ) {
    const note = cleaned.replace(/^(<-|←|->|→)\s*/, "").trim();
    return { marker: "focus", note: note || "current focus" };
  }

  if (lower.includes("master") || level >= maxLevel) {
    const note = cleaned.replace(/^[*★✓]\s*/, "").trim();
    return { marker: "mastered", note: note || "mastered" };
  }

  if (
    lower.includes("independent") ||
    cleaned.startsWith("*") ||
    cleaned.startsWith("★") ||
    cleaned.startsWith("✓")
  ) {
    const note = cleaned.replace(/^[*★✓]\s*/, "").trim();
    return { marker: "independent", note: note || "independent" };
  }

  return { note: cleaned };
}

/** Extracts the latest Jane Street Socratic Tutor ASCII Skill Map from an assistant message. */
export function parseSkillMap(text: string, fallbackTopic = ""): SkillMap | null {
  const lines = text.split(/\r?\n/);
  let bestMap: SkillMap | null = null;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const headerMatch = HEADER_TOPIC_RE.exec(line);
    const simpleHeaderMatch = !headerMatch ? HEADER_SIMPLE_TOPIC_RE.exec(line) : null;

    if (headerMatch || simpleHeaderMatch) {
      const topic = (headerMatch ? (headerMatch[1] ?? "") : (simpleHeaderMatch?.[1] ?? "")).trim();
      let overallPercent: number | null = headerMatch
        ? Math.min(100, Math.max(0, Number.parseInt(headerMatch[2] ?? "0", 10)))
        : null;

      const subskills: Array<SubskillState> = [];
      let j = i + 1;
      let sawDivider = false;

      while (j < lines.length) {
        const cur = lines[j] ?? "";
        if (cur.trim().startsWith("```")) {
          if (subskills.length > 0) {
            break;
          }
          j++;
          continue;
        }
        if (DIVIDER_RE.test(cur)) {
          if (sawDivider && subskills.length > 0) {
            break;
          }
          sawDivider = true;
          j++;
          continue;
        }
        const subMatch = SUBSKILL_LINE_RE.exec(cur);
        if (subMatch) {
          const name = (subMatch[1] ?? "").trim();
          const level = Number.parseInt(subMatch[3] ?? "0", 10);
          const maxLevel = Math.max(1, Number.parseInt(subMatch[4] ?? "5", 10));
          const { marker, note } = parseMarker(subMatch[5], level, maxLevel);
          subskills.push({
            name,
            level: Math.min(maxLevel, Math.max(0, level)),
            maxLevel,
            marker,
            note,
          });
          j++;
          continue;
        }
        if (cur.trim() === "") {
          if (subskills.length > 0) {
            break;
          }
          j++;
          continue;
        }
        const overallOnly = /overall:\s*[#█▓■.\-░□]+\s*(\d{1,3})%/i.exec(cur);
        if (overallOnly && overallPercent === null && subskills.length === 0) {
          overallPercent = Math.min(100, Math.max(0, Number.parseInt(overallOnly[1] ?? "0", 10)));
          j++;
          continue;
        }
        break;
      }

      if (subskills.length > 0) {
        const computedPercent = Math.round(
          (subskills.reduce((sum, skill) => sum + skill.level / skill.maxLevel, 0) /
            subskills.length) *
            100,
        );
        bestMap = {
          topic: topic || fallbackTopic || "Study Session",
          overallPercent: overallPercent ?? computedPercent,
          subskills,
        };
        i = j;
        continue;
      }
    }

    if (SUBSKILL_LINE_RE.test(line)) {
      const subskills: Array<SubskillState> = [];
      let j = i;
      while (j < lines.length) {
        const subMatch = SUBSKILL_LINE_RE.exec(lines[j] ?? "");
        if (!subMatch) {
          break;
        }
        const name = (subMatch[1] ?? "").trim();
        const level = Number.parseInt(subMatch[3] ?? "0", 10);
        const maxLevel = Math.max(1, Number.parseInt(subMatch[4] ?? "5", 10));
        const { marker, note } = parseMarker(subMatch[5], level, maxLevel);
        subskills.push({
          name,
          level: Math.min(maxLevel, Math.max(0, level)),
          maxLevel,
          marker,
          note,
        });
        j++;
      }
      if (subskills.length >= 2) {
        const computedPercent = Math.round(
          (subskills.reduce((sum, skill) => sum + skill.level / skill.maxLevel, 0) /
            subskills.length) *
            100,
        );
        bestMap = {
          topic: fallbackTopic || "Study Session",
          overallPercent: computedPercent,
          subskills,
        };
        i = j;
        continue;
      }
    }

    i++;
  }

  return bestMap;
}

export function inferTutorPhase(
  assistantText: string,
  previousPhase: TutorPhase,
  skillMap: SkillMap | null,
): TutorPhase {
  const lower = assistantText.toLowerCase();

  if (
    lower.includes("passed the final assessment") ||
    lower.includes("course complete") ||
    lower.includes("final map and a summary")
  ) {
    return "complete";
  }

  if (
    lower.includes("final assessment") ||
    lower.includes("final mixed assessment") ||
    lower.includes("integrative problem")
  ) {
    return "assessment";
  }

  if (
    lower.includes("spaced review") ||
    lower.includes("quick review check") ||
    lower.includes("revisit an earlier")
  ) {
    return "review";
  }

  if (skillMap && skillMap.subskills.length > 0) {
    const allAtLeastFour = skillMap.subskills.every((skill) => skill.level >= 4);
    if (allAtLeastFour && previousPhase === "assessment") {
      return "complete";
    }
    return "drilling";
  }

  if (
    previousPhase === "idle" ||
    lower.includes("diagnostic") ||
    lower.includes("see what you already know") ||
    lower.includes("starting level")
  ) {
    return "diagnostic";
  }

  return previousPhase;
}

/** Derives the latest skill map, phase, topic, and mastery percentage from a thread's messages. */
export function deriveSocraticTutorState(
  messages: ReadonlyArray<{
    readonly role: "user" | "assistant" | "system";
    readonly text: string;
  }>,
  fallbackTopic = "",
): SocraticTutorState {
  let skillMap: SkillMap | null = null;
  let phase: TutorPhase = "idle";
  let topic = fallbackTopic.trim();

  for (const message of messages) {
    if (message.role === "user") {
      if (!topic && message.text.trim()) {
        topic = message.text.trim();
      }
      if (phase === "idle" && message.text.trim()) {
        phase = "diagnostic";
      }
      continue;
    }
    if (message.role !== "assistant" || !message.text.trim()) continue;
    const parsed = parseSkillMap(message.text, topic);
    if (parsed) {
      skillMap = parsed;
      if (parsed.topic) {
        topic = parsed.topic;
      }
    }
    phase = inferTutorPhase(message.text, phase, skillMap);
  }

  return {
    topic: topic || fallbackTopic || "Study Session",
    phase,
    overallPercent: clampPercent(skillMap?.overallPercent ?? 0),
    skillMap,
  };
}

const BAR_GLYPHS = "█▓▒░■□▪▫●○◉◯▰▱⬛⬜";
const GLYPH_RUN = new RegExp(`(?:[${BAR_GLYPHS}]\\s?){3,}`, "u");
const BRACKET_BAR = /\[[#=*xX■□█░▓▒\-.·\s]{3,}\]/;
const LEVEL = /(?:^|[\s([|│:*_-])[0-5]\s*\/\s*5(?![\d/])/;
const FRAME = /^\s*[│┃|┌┐└┘├┤┬┴┼─━═+=:-]{3,}[\s│┃|┌┐└┘├┤┬┴┼─━═+=:-]*$/;
const TABLE_ROW = /^\s*[|│┃]/;
const HEADING = /skill[\s-]*map|mastery|progress/i;
const TRAILER = /^\s*(?:[*_>#-]+\s*)?(?:overall|total|legend|key\b|current focus|focus:)/i;
const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*([\w+-]*)/;
const MAP_FENCE_LANGS = new Set([
  "",
  "text",
  "txt",
  "plain",
  "plaintext",
  "ascii",
  "skillmap",
  "skill-map",
]);
const MAX_LINE = 160;

type Strength = 0 | 1 | 2;

function lineStrength(line: string): Strength {
  if (line.length > MAX_LINE) return 0;
  if (GLYPH_RUN.test(line) || BRACKET_BAR.test(line)) return 2;
  if (LEVEL.test(line)) return 1;
  return 0;
}

const isBlank = (line: string | undefined) => line !== undefined && line.trim() === "";

function isMapHeading(line: string): boolean {
  if (line.length > 100 || !HEADING.test(line)) return false;
  return (
    /^\s*(?:#{1,6}\s|\*\*|__)/.test(line) ||
    /:\s*\**\s*$/.test(line) ||
    /skill[\s-]*map/i.test(line)
  );
}

function qualifies(strong: number, weak: number, headed: boolean): boolean {
  return strong >= 2 || weak + strong >= 3 || (headed && weak + strong >= 2);
}

function headingAbove(lines: ReadonlyArray<string>, start: number, removed: Uint8Array): number {
  let k = start - 1;
  if (k >= 0 && isBlank(lines[k])) k--;
  return k >= 0 && !removed[k] && isMapHeading(lines[k] ?? "") ? k : -1;
}

function markRange(removed: Uint8Array, from: number, to: number) {
  for (let i = from; i <= to; i++) removed[i] = 1;
}

function extendTrailer(lines: ReadonlyArray<string>, end: number): number {
  let k = end + 1;
  let last = end;
  let budget = 3;
  while (k < lines.length && budget > 0) {
    if (isBlank(lines[k]) && !isBlank(lines[k + 1])) {
      k++;
      continue;
    }
    const line = lines[k] ?? "";
    if (!TRAILER.test(line) || line.length > MAX_LINE) break;
    last = k;
    k++;
    budget--;
  }
  return last;
}

export interface StripSkillMapResult {
  readonly text: string;
  readonly stripped: boolean;
}

/**
 * Removes inline ASCII/Unicode skill-map blocks from tutor prose when the
 * parsed SkillMap is already displayed in the Mastery panel.
 */
export function stripAsciiSkillMap(src: string): StripSkillMapResult {
  if (!src) return { text: src, stripped: false };
  const lines = src.split("\n");
  const removed = new Uint8Array(lines.length);
  const inFence = new Uint8Array(lines.length);
  let stripped = false;

  for (let i = 0; i < lines.length; i++) {
    const open = FENCE_OPEN.exec(lines[i] ?? "");
    if (!open) continue;
    const marker = open[1] ?? "```";
    const close = new RegExp(`^\\s*${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j] ?? "")) j++;
    const end = Math.min(j, lines.length - 1);
    markRange(inFence, i, end);

    if (MAP_FENCE_LANGS.has((open[2] ?? "").toLowerCase())) {
      let strong = 0;
      let weak = 0;
      let headed = false;
      for (let k = i + 1; k < j; k++) {
        const line = lines[k] ?? "";
        const strength = lineStrength(line);
        if (strength === 2) strong++;
        else if (strength === 1) weak++;
        else if (isMapHeading(line)) headed = true;
      }
      const head = headingAbove(lines, i, removed);
      if (qualifies(strong, weak, headed || head !== -1)) {
        markRange(removed, head !== -1 ? head : i, extendTrailer(lines, end));
        stripped = true;
      }
    }
    i = end;
  }

  let i = 0;
  while (i < lines.length) {
    if (inFence[i] || removed[i] || lineStrength(lines[i] ?? "") === 0) {
      i++;
      continue;
    }
    let start = i;
    let end = i;
    let strong = 0;
    let weak = 0;
    let k = i;
    while (k < lines.length && !inFence[k]) {
      const line = lines[k] ?? "";
      const strength = lineStrength(line);
      if (strength > 0) {
        if (strength === 2) strong++;
        else weak++;
        end = k;
        k++;
        continue;
      }
      if (FRAME.test(line) || TABLE_ROW.test(line)) {
        k++;
        continue;
      }
      const next = lines[k + 1];
      if (!isBlank(line) && /^\s{2,}/.test(line) && next !== undefined && lineStrength(next) > 0) {
        k++;
        continue;
      }
      break;
    }
    while (
      start > 0 &&
      !inFence[start - 1] &&
      !removed[start - 1] &&
      (FRAME.test(lines[start - 1] ?? "") || TABLE_ROW.test(lines[start - 1] ?? ""))
    ) {
      start--;
    }
    while (
      end + 1 < lines.length &&
      !inFence[end + 1] &&
      (FRAME.test(lines[end + 1] ?? "") || TABLE_ROW.test(lines[end + 1] ?? ""))
    ) {
      end++;
    }

    const head = headingAbove(lines, start, removed);
    if (qualifies(strong, weak, head !== -1)) {
      markRange(removed, head !== -1 ? head : start, extendTrailer(lines, end));
      stripped = true;
    }
    i = Math.max(k, end + 1);
  }

  if (!stripped) return { text: src, stripped: false };
  const text = lines
    .filter((_, idx) => !removed[idx])
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text, stripped: true };
}

export function slugifySocraticTopic(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "study-session";
}

export function formatSocraticObsidianMarkdown(input: {
  readonly title: string;
  readonly dateIso: string;
  readonly state: SocraticTutorState;
  readonly messages: ReadonlyArray<{
    readonly role: "user" | "assistant" | "system";
    readonly text: string;
  }>;
}): string {
  const dateStr = input.dateIso.slice(0, 10);
  const topic = input.state.skillMap?.topic || input.title || "Socratic Study Session";
  const mastery = input.state.skillMap?.overallPercent ?? input.state.overallPercent;
  const lines: Array<string> = [
    "---",
    `title: "${topic.replace(/"/g, '\\"')}"`,
    `date: ${dateStr}`,
    `phase: ${input.state.phase}`,
    `mastery: ${mastery}%`,
    "tags:",
    "  - socratic-tutor",
    "---",
    "",
    `# ${topic}`,
    "",
  ];

  if (input.state.skillMap && input.state.skillMap.subskills.length > 0) {
    lines.push(`## Skill Map (${input.state.skillMap.overallPercent}%)`, "");
    lines.push("| Subskill | Level | Status |");
    lines.push("| --- | --- | --- |");
    for (const skill of input.state.skillMap.subskills) {
      const bar = "█".repeat(skill.level) + "░".repeat(Math.max(0, skill.maxLevel - skill.level));
      const status = skill.marker ?? skill.note ?? "";
      lines.push(
        `| ${skill.name.replace(/\|/g, "\\|")} | \`${bar}\` ${skill.level}/${skill.maxLevel} | ${status} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Dialogue", "");
  for (const msg of input.messages) {
    if (msg.role === "system" || !msg.text.trim()) continue;
    const heading = msg.role === "user" ? "### Student" : "### Tutor";
    lines.push(heading, "", msg.text.trim(), "");
  }

  return lines.join("\n");
}
