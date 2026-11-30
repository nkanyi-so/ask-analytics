"use client";

import { createContext, useContext } from "react";

import type { Demo } from "@/lib/copy";

/** How a part of the dashboard hands a question to the assistant. */
export interface AskBridge {
  /** Open the assistant and ask this. */
  ask: (question: string) => void;
  /** False in demo mode, where only recorded questions have answers. */
  live: boolean;
  /** What the backend said about its mode: true for demo, null if it could not say. */
  demo: Demo;
  /** Is the assistant on screen now, docked or laid over the page? */
  showing: boolean;
  /** Does the assistant show a question and its answer, not the questions it starts with? */
  answering: boolean;
}

export const AskContext = createContext<AskBridge>({ ask: () => {}, live: false, demo: null, showing: false, answering: false });

export function useAsk(): AskBridge {
  return useContext(AskContext);
}
