"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { STRIP_HEADING, stripLine, stripPointer } from "@/lib/copy";
import { SUGGESTED_QUESTIONS } from "@/lib/suggested";

import { useAsk } from "./ask-context";
import { AskIcon } from "./AskIcon";

/**
 * The first thing on the Overview: what the assistant is, and a way in. While the
 * assistant is closed it offers the suggested questions as buttons; while it is open
 * the questions are already there, so the strip only points at it: at the questions
 * while they are showing, at the answer once one has taken their place.
 */
export function AskStrip({ asOf, toolsBelow }: { asOf: string; toolsBelow: boolean }): ReactNode {
  const { ask, answering, demo, live, showing } = useAsk();
  return (
    <section className="ask-strip" aria-labelledby="ask-strip-heading">
      <div className="ask-strip-head">
        {demo === true ? <span className="pill brand">Demo</span> : null}
        <h2 id="ask-strip-heading">{STRIP_HEADING}</h2>
        <Link href="/about">How it works</Link>
      </div>
      <p>{stripLine(asOf)}</p>
      {showing ? (
        <p className="ask-strip-pointer">{stripPointer(demo, live && toolsBelow, answering)}</p>
      ) : (
        <ul className="ask-chips">
          {SUGGESTED_QUESTIONS.map((question) => (
            <li key={question}>
              <button type="button" onClick={() => ask(question)}>
                <AskIcon />
                {question}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
