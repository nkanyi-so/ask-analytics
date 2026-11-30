import { describe, expect, it } from "vitest";

import {
  backToQuestions,
  DEFINITIONS,
  fieldHint,
  panelMode,
  questionsHeading,
  stripLine,
  stripPointer,
  tileHint,
  type Demo,
} from "./copy";

const NOT_DEMO: Demo[] = [false, null];

describe("the strip", () => {
  it("names the last day of the data as the API gave it", () => {
    expect(stripLine("2026-10-30")).toBe(
      "The assistant cannot invent a number. It can only look one up, and every answer shows which lookup ran. The data is made up and runs to 30 Oct 2026.",
    );
  });

  it("points at the recorded questions in demo mode, where a tool row cannot ask", () => {
    expect(stripPointer(true, false, false)).toBe("Pick a recorded question in the panel on the right.");
    expect(stripPointer(true, true, false)).toBe("Pick a recorded question in the panel on the right.");
  });

  it("mentions the tool rows only when they are on the page", () => {
    expect(stripPointer(false, true, false)).toBe(
      "Pick a question in the panel on the right, or press Ask beside any tool below.",
    );
    expect(stripPointer(false, false, false)).toBe("Pick a question in the panel on the right.");
  });

  it.each([true, false, null] as Demo[])(
    "points at the answer, not at the questions, once one is showing (demo: %s)",
    (demo) => {
      for (const toolsBelow of [true, false]) {
        expect(stripPointer(demo, toolsBelow, true)).toBe("The answer is in the panel on the right.");
      }
    },
  );

  it("only says to pick a question while the questions are showing", () => {
    for (const demo of [true, false, null] as Demo[]) {
      for (const toolsBelow of [true, false]) {
        expect(stripPointer(demo, toolsBelow, false)).toMatch(/^Pick a /);
        expect(stripPointer(demo, toolsBelow, true)).not.toMatch(/Pick|Ask beside/);
      }
    }
  });
});

describe("the panel", () => {
  it("says what demo mode can answer, where the visitor types", () => {
    expect(panelMode(true)).toBe(
      "Demo mode. The questions below have recorded answers. A question with no recording gets a “no recording” reply.",
    );
    expect(questionsHeading(true)).toBe("Recorded questions · press one");
    expect(fieldHint(true).startsWith("Demo mode: only the recorded questions get an answer here.")).toBe(true);
    expect(backToQuestions(true)).toBe("Back to the recorded questions");
  });

  it("keeps the wording it had when a live model is connected", () => {
    expect(panelMode(false)).toBe("It can look a number up. It cannot make one up.");
    expect(questionsHeading(false)).toBe("Questions to try");
    expect(fieldHint(false)).toBe("Each question stands alone. Covers today, the last 7 days or the last 30 days.");
  });
});

describe("words that are only true of demo mode", () => {
  it.each(NOT_DEMO)("never show when the backend says %s", (demo) => {
    const shown = [
      stripLine("2026-10-30"),
      stripPointer(demo, true, false),
      stripPointer(demo, false, false),
      stripPointer(demo, true, true),
      panelMode(demo),
      questionsHeading(demo),
      backToQuestions(demo),
      fieldHint(demo),
    ].join(" ");
    expect(shown).not.toMatch(/demo|recorded|recording/i);
  });
});

describe("the key numbers", () => {
  it("say what pressing does, or that it has been done", () => {
    expect(tileHint(false)).toBe("Press to see what is behind it");
    expect(tileHint(true)).toBe("Shown below");
  });

  it("each have a definition in plain sentences", () => {
    for (const text of Object.values(DEFINITIONS)) {
      expect(text.endsWith(".")).toBe(true);
      expect(text).not.toContain("—");
      expect(text.length).toBeLessThan(200);
    }
    expect(Object.keys(DEFINITIONS)).toEqual(["active", "outputs", "errors", "missing", "outputsChart"]);
  });
});
