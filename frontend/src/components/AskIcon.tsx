import type { ReactNode } from "react";

/** A speech bubble: the mark for anything that asks the assistant. */
export function AskIcon(): ReactNode {
  return (
    <svg className="ask-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.2 3.6A1.6 1.6 0 0 1 3.8 2h8.4a1.6 1.6 0 0 1 1.6 1.6v6a1.6 1.6 0 0 1-1.6 1.6H7.6L4.6 14v-2.8h-.8a1.6 1.6 0 0 1-1.6-1.6z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
