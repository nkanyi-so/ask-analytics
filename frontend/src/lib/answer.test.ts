import { describe, expect, it } from "vitest";

import { heroOf, numbersOf, segmentsOf } from "./answer";

describe("reading an answer for display", () => {
  it("makes a single stated number the hero and keeps the text whole", () => {
    const answer = "In the last 7 days, 10 invoices were issued.";
    const segments = segmentsOf(answer);

    expect(heroOf(segments)).toBe("10");
    expect(segments.map((segment) => segment.text).join("")).toBe(answer);
  });

  it("does not treat dates, windows or ids as numbers", () => {
    const segments = segmentsOf(
      "Over the last 30 days (2026-10-01 to 2026-10-30) compared with the previous 30, " +
        "u014 was last seen on 25 September 2026 and October 22, and logged in 6 times.",
    );

    expect([...numbersOf(segments)]).toEqual([6]);
    expect(heroOf(segments)).toBe("6");
  });

  it("finds every number in a comparison, in the order written", () => {
    const segments = segmentsOf("91 emails in the last 7 days, up from 86, a rise of 5.");

    expect([...numbersOf(segments)]).toEqual([91, 86, 5]);
  });

  it("has no hero on a comparison that states three numbers", () => {
    // Seen on the hosted demo: the hero read 143, the week before. The answer is 21.
    const live =
      "Alder & Finch lost the most outputs in the last 7 days: 122 outputs against 143 in the previous 7 days, a drop of 21.";
    const segments = segmentsOf(live);

    expect([...numbersOf(segments)]).toEqual([122, 143, 21]);
    expect(heroOf(segments)).toBeNull();
    // The live model's own wording, with the figure now first (docs/EVALS.md, hc05).
    expect(
      heroOf(
        segmentsOf(
          "Fewer people were active in Meeting notes today than yesterday: 15 active today against 17 yesterday, so 2 fewer.",
        ),
      ),
    ).toBeNull();
  });

  it("has no hero on an answer that declines but quotes figures", () => {
    // Not marked as refused by the backend, so it is drawn as an answer. The hero read 40.
    const declined =
      "I can't give a percentage, because I can't calculate. The roster shows 40 people invited and 35 who logged in during the last 7 days.";
    const segments = segmentsOf(declined);

    expect([...numbersOf(segments)]).toEqual([40, 35]);
    expect(heroOf(segments)).toBeNull();
  });

  it("has no hero when the same number is stated twice", () => {
    expect(heroOf(segmentsOf("10 invoices were issued. That is 10 in total."))).toBeNull();
  });

  it("reads 1,234 as one number", () => {
    expect([...numbersOf(segmentsOf("There were 1,234 events."))]).toEqual([1234]);
  });

  it("does not take a day from a span of dates as the hero", () => {
    // Seen in the explainer video: the hero read 24, the first day of the window.
    const single = "In the last 7 days (24 to 30 October 2026), 10 invoices were issued.";
    const live = "The Invoice generator is in trouble over the last 7 days (24 to 30 October 2026).\n\n- Invoices issued: 10, down from 51.";

    expect(heroOf(segmentsOf(single))).toBe("10");
    expect(heroOf(segmentsOf(live))).toBeNull();
    expect([...numbersOf(segmentsOf(live))]).toEqual([10, 51]);
    expect([...numbersOf(segmentsOf("Against 51 before (October 17-23, 2026), now 10."))]).toEqual([51, 10]);
    expect([...numbersOf(segmentsOf("From 17 \u2013 23 Oct it was 51."))]).toEqual([51]);
  });

  it("has no hero when the answer states no number", () => {
    const segments = segmentsOf("Nobody has used Contact enrichment in the last 7 days.");

    expect(heroOf(segments)).toBeNull();
    expect(numbersOf(segments).size).toBe(0);
  });

  it("keeps a written sign on the hero, and reads the size for matching", () => {
    const segments = segmentsOf("Invoices issued: a change of -41 (from 51 to 10).");

    expect(heroOf(segments)).toBeNull();
    expect(heroOf(segmentsOf("Invoices issued: a change of -41."))).toBe("-41");
    expect([...numbersOf(segments)]).toEqual([41, 51, 10]);
    expect(heroOf(segmentsOf("Logins: +3 on last week."))).toBe("+3");
    expect([...numbersOf(segmentsOf("Between 10-41 either way."))]).toEqual([10, 41]);
  });

  it("still counts a number that follows a window phrase with a noun", () => {
    expect([...numbersOf(segmentsOf("The last 30 invoices failed."))]).toEqual([30]);
  });
});
