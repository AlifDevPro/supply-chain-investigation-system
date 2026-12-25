import type { AssistantFailureCode, AssistantQueryView } from "./types";

/**
 * One line of the newline-delimited JSON stream returned by POST /api/assistant/ask. `step` lines are real tool
 * calls as they start; exactly one `done` or `failed` line ends the stream.
 */
export type AskStreamEvent =
  | { type: "step"; tool: string }
  | { type: "done"; view: AssistantQueryView }
  | { type: "failed"; failure: AssistantFailureCode | "signed_out" };

export function encodeAskEvent(event: AskStreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

/** Parses one stream line. Returns null for anything that is not a known event shape. */
export function parseAskEvent(line: string): AskStreamEvent | null {
  if (!line.trim()) return null;
  try {
    const value = JSON.parse(line) as Record<string, unknown>;
    if (value.type === "step" && typeof value.tool === "string") return { type: "step", tool: value.tool };
    if (value.type === "done" && value.view && typeof value.view === "object") return value as AskStreamEvent;
    if (value.type === "failed" && typeof value.failure === "string") return value as AskStreamEvent;
    return null;
  } catch {
    return null;
  }
}
