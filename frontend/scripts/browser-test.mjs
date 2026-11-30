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
  // With an answer showing there is nothing to pick: the strip says where the answer is.
  const pick = strip.getByText("Pick a recorded question in the panel on the right.");
  const pointsAtAnswer = strip.getByText("The answer is in the panel on the right.", { exact: true });
  await pointsAtAnswer.waitFor();
  check((await pick.count()) === 0, "the strip still says to pick a question while an answer is showing");
  console.log("pass  a question in the strip opens the panel and is answered, with its lookup shown");

  // The strip follows the panel: back at the questions it says to pick one, and not before.
  await page.getByRole("button", { name: "Back to the recorded questions" }).click();
  await page.getByRole("heading", { name: "Recorded questions · press one" }).waitFor();
  await pick.waitFor();
  check((await pointsAtAnswer.count()) === 0, "the strip points at an answer while the questions are showing");
  await page.getByRole("button", { name: "Back to the answers" }).click();
  await answer.getByText("How this was worked out").waitFor();
  await pointsAtAnswer.waitFor();
  check((await pick.count()) === 0, "the strip says to pick a question after going back to the answers");
  console.log("pass  the recorded questions can be reached again without losing the answer");

  await page.getByLabel("Ask about usage, people, clients or errors").fill(OUT_OF_SCOPE);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const refusal = page.locator(".entry").last();
  await refusal.getByText(REFUSAL, { exact: false }).waitFor();
  await refusal.getByText("No lookup ran. The assistant refuses rather than guesses.").waitFor();
  await pointsAtAnswer.waitFor();
  console.log("pass  an out-of-scope question gets the fixed refusal");

  // Side by side, the two tables behind Outputs each keep to their own half.
  for (const width of [1440, 1366, 1100]) {
    const wide = await browser.newPage({ viewport: { width, height: 1000 } });
    wide.setDefaultTimeout(30_000);
    await wide.goto(`${BASE}/?window=7d`, { waitUntil: "networkidle" });
    const tables = await wide.locator("#kpi-detail .pair table").evaluateAll((all) =>
      all.map((table) => {
        const box = table.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top };
      }),
    );
    check(tables.length === 2, "the Outputs card does not hold two tables");
    const [tools, clients] = tables;
    const edge = await wide.locator("#kpi-detail .pair").evaluate((pair) => pair.getBoundingClientRect().right);
    // Stacked, the second starts under the first, and there is nothing to run into.
    check(clients.top > tools.top || tools.right <= clients.left + 1, `at ${width} wide the tools table runs ${Math.round(tools.right - clients.left)}px under the clients table`);
    check(clients.right <= edge + 1, `at ${width} wide the clients table runs out of its card`);
    await wide.close();
  }
  console.log("pass  the two tables behind Outputs never overlap");

  // A phone: nothing scrolls sideways, and a definition opened low on the screen stays on it.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.setDefaultTimeout(30_000);
  for (const path of ["/?window=7d", "/reliability?window=7d", "/about"]) {
    await phone.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const spill = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(spill <= 0, `${path} scrolls sideways by ${spill}px at 390 wide`);
  }
  await phone.goto(`${BASE}/?window=7d`, { waitUntil: "networkidle" });
  const low = phone.getByRole("button", { name: "What Errors counts" });
  // Put the mark just above the bottom edge, where a definition opening downwards would be cut off.
  await low.evaluate((mark) => scrollBy(0, mark.getBoundingClientRect().bottom - innerHeight + 24));
  await low.focus();
  const opened = phone.getByRole("tooltip").filter({ hasText: "across every tool" });
  await opened.waitFor({ state: "visible" });
  const box = await opened.boundingBox();
  check(
    box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844,
    `a definition opened off the screen: ${JSON.stringify(box)}`,
  );
  console.log("pass  at 390 wide nothing scrolls sideways and a definition stays on screen");
} finally {
  await browser.close();
}
