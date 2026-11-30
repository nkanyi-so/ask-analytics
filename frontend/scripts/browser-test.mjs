// `make browser-test`: one short journey in a real Chromium against the app in demo mode.
// No key and no model call: every answer shown is a recorded one.
//
// Started by scripts/browser-test.sh, which runs the backend and the frontend first.
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3000";
const SUGGESTED = "How many invoices were issued in the last 7 days?";
const OUT_OF_SCOPE = "What will usage look like next month?";
// The start of the backend's fixed refusal (REFUSAL_TEXT in backend/app/assistant.py).
const REFUSAL = "I can't answer that from this dashboard.";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(30_000);
  const keyNumbers = () => page.getByRole("group", { name: /^Key numbers/ }).innerText();

  await page.goto(`${BASE}/?window=7d`, { waitUntil: "networkidle" });
  // The mode comes from the backend, so its words are waited for, never read at once.
  await page.getByText("Demo mode. The questions below have recorded answers.", { exact: false }).waitFor();
  await page.getByRole("heading", { name: "Recorded questions · press one" }).waitFor();
  await page.getByText("Demo mode: only the recorded questions get an answer here.", { exact: false }).waitFor();
  const week = await keyNumbers();
  check(/\d/.test(week), "the dashboard shows no numbers");
  console.log("pass  the dashboard loads in demo mode");

  // The Ask strip. With the panel docked open it points at the panel and repeats no question.
  const strip = page.getByRole("region", { name: "Ask this dashboard a question." });
  await strip.getByText("Demo", { exact: true }).waitFor();
  await strip.getByText(/The data is made up and runs to \d{1,2} \w{3} \d{4}\./).waitFor();
  await strip.getByText("Pick a recorded question in the panel on the right.").waitFor();
  check((await page.getByRole("button", { name: SUGGESTED }).count()) === 1, "a question is offered twice");
  console.log("pass  the Ask strip points at the open panel");

  // An info mark opens its definition on keyboard focus, and Escape closes it.
  const mark = page.getByRole("button", { name: "What Active people counts" });
  const definition = page.getByRole("tooltip").filter({ hasText: "logged in at least once" });
  check(!(await definition.isVisible()), "a definition is open before its mark has focus");
  await mark.focus();
  await definition.waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await definition.waitFor({ state: "hidden" });
  check((await page.getByRole("button", { name: /^What .+ counts$/ }).count()) === 5, "not five info marks");
  await page.getByRole("button", { name: /^Outputs/ }).getByText("Shown below").waitFor();
  await page.getByRole("button", { name: /^Errors/ }).getByText("Press to see what is behind it").waitFor();
  console.log("pass  an info mark opens its definition on focus");

  await page.getByRole("navigation", { name: "Time window" }).getByRole("link").last().click();
  await page.waitForURL(/window=30d/);
  await page.waitForFunction(
    (before) => document.querySelector('[aria-label^="Key numbers"]')?.innerText !== before,
    week,
  );
  check((await keyNumbers()) !== week, "the numbers did not change with the window");
  console.log("pass  switching to 30 days changes the numbers");

  // With the panel closed the strip offers the questions, and one press opens the panel and asks.
  await page.getByRole("button", { name: "Close the Ask panel" }).click();
  await strip.getByRole("button", { name: SUGGESTED }).click();
  const answer = page.locator(".entry .answer").last();
  await answer.getByText("How this was worked out").waitFor();
  check(/\d/.test(await answer.locator(".answer-top").innerText()), "the answer holds no number");
  await answer.getByText(/^Looked up /).waitFor();
  await answer.getByText("Recorded answer. No model was called.").waitFor();
  await answer.getByText(/^Request [0-9a-f]{12}$/).waitFor();
  await strip.getByText("Pick a recorded question in the panel on the right.").waitFor();
  console.log("pass  a question in the strip opens the panel and is answered, with its lookup shown");

  await page.getByRole("button", { name: "Back to the recorded questions" }).click();
  await page.getByRole("heading", { name: "Recorded questions · press one" }).waitFor();
  await page.getByRole("button", { name: "Back to the answers" }).click();
  await answer.getByText("How this was worked out").waitFor();
  console.log("pass  the recorded questions can be reached again without losing the answer");

  await page.getByLabel("Ask about usage, people, clients or errors").fill(OUT_OF_SCOPE);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const refusal = page.locator(".entry").last();
  await refusal.getByText(REFUSAL, { exact: false }).waitFor();
  await refusal.getByText("No lookup ran. The assistant refuses rather than guesses.").waitFor();
  console.log("pass  an out-of-scope question gets the fixed refusal");
} finally {
  await browser.close();
}
