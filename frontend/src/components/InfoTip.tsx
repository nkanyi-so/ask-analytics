"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

// Keep in step with `.tip-body` in globals.css: its width, and how far it starts left of the mark.
const TIP_WIDTH = 250;
const TIP_LEAD = 12;
const EDGE = 8;

/**
 * A small "i" that opens a short definition on hover and on keyboard focus. A real
 * button with a tooltip it is described by, so a keyboard and a screen reader reach
 * it; Escape closes it, and it never opens off the edge of a narrow screen.
 */
export function InfoTip({ about, children }: { about: string; children: ReactNode }): ReactNode {
  const id = useId();
  const mark = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);

  function show(): void {
    const box = mark.current?.getBoundingClientRect();
    if (box) {
      // Where the definition would start, and how far left it has to move to stay on screen.
      const page = document.documentElement.clientWidth;
      const width = Math.min(TIP_WIDTH, page - 2 * EDGE);
      const start = box.left + box.width / 2 - TIP_LEAD;
      setShift(Math.max(EDGE, Math.min(start, page - width - EDGE)) - start);
    }
    setOpen(true);
  }

  // A tap elsewhere closes it: a phone has no hover to end and may not move focus.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent): void {
      if (!mark.current?.parentElement?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  return (
    <span className="tip" data-open={open} onMouseEnter={show} onMouseLeave={() => setOpen(false)}>
      <button
        ref={mark}
        className="tip-mark"
        type="button"
        aria-label={`What ${about} counts`}
        aria-describedby={id}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onClick={show}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            // Only the definition closes; a dialog around it stays open.
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="7.2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="4.8" r="0.95" fill="currentColor" />
        </svg>
      </button>
      <span className="tip-body" role="tooltip" id={id} style={{ "--tip-shift": `${shift}px` } as CSSProperties}>
        {children}
      </span>
    </span>
  );
}
