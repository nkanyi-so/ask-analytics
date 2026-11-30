// The words that change with the mode, and the definitions behind the info marks.
// Wording only: nothing here counts.
//
// `demo` is what the backend's /health says: true with no model key (recorded answers
// only), false with a live model, null when the backend could not say. Anything that
// is only true of demo mode is worded here, so a live build cannot show it by accident.
import { formatDay } from "./format";

export type Demo = boolean | null;

export const STRIP_HEADING = "Ask this dashboard a question.";

/** The strip's one line. `asOf` is the API's own last day of data. */
export function stripLine(asOf: string): string {
  return `The assistant cannot invent a number. It can only look one up, and every answer shows which lookup ran. The data is made up and runs to ${formatDay(asOf)}.`;
}

/**
 * Shown in the strip while the panel is open, in place of the questions. `toolsBelow`
 * is true when a table of tools is on the page and each row can ask (live mode only).
 * `answering` is true once the panel shows a question and its answer instead of the
 * questions it starts with: there is nothing left to pick, so the line says where to look.
 */
export function stripPointer(demo: Demo, toolsBelow: boolean, answering: boolean): string {
  if (answering) return "The answer is in the panel on the right.";
  if (demo === true) return "Pick a recorded question in the panel on the right.";
  return toolsBelow
    ? "Pick a question in the panel on the right, or press Ask beside any tool below."
    : "Pick a question in the panel on the right.";
}

/** Under the panel's title. */
export function panelMode(demo: Demo): string {
  return demo === true
    ? "Demo mode. The questions below have recorded answers. A question with no recording gets a “no recording” reply."
    : "It can look a number up. It cannot make one up.";
}

/** The heading over the questions offered. */
export function questionsHeading(demo: Demo): string {
  return demo === true ? "Recorded questions · press one" : "Questions to try";
}

/** The way back from the answers to the questions offered. */
export function backToQuestions(demo: Demo): string {
  return demo === true ? "Back to the recorded questions" : "Back to the questions to try";
}

const ALWAYS_HINT = "Each question stands alone. Covers today, the last 7 days or the last 30 days.";

/** Under the field. */
export function fieldHint(demo: Demo): string {
  return demo === true ? `Demo mode: only the recorded questions get an answer here. ${ALWAYS_HINT}` : ALWAYS_HINT;
}

/** The last line of a key number: what pressing it does, or that it has been pressed. */
export function tileHint(selected: boolean): string {
  return selected ? "Shown below" : "Press to see what is behind it";
}

/**
 * What each key number counts, written from backend/app/lookups.py:
 * - active: `roster()` keeps the invited people with at least one `login` event inside the window.
 * - outputs: `_window_totals()` counts events whose name is their tool's headline event.
 * - errors: `_window_totals()` counts events named `error`; every one belongs to a tool (db.py).
 * - missing: `roster()` keeps the people with no `login` on or before the last day of the data.
 */
export const DEFINITIONS = {
  active: "Invited people who logged in at least once in this window.",
  outputs:
    "An output is a tool doing its job once, such as an email sent or an invoice issued. Each tool has one event that counts. Opening a tool does not count.",
  errors: "Errors the tools recorded in this window, across every tool. More is worse, so a rise shows in red.",
  missing:
    "People who were invited and have not logged in once, up to the last day of the data. The count is the same in every window.",
  outputsChart:
    "Each tool has one event that counts as its output: an email sent, a summary saved, an invoice issued. This counts those events. Opening a tool or hitting an error does not count.",
} as const;
