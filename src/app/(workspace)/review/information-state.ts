export type InformationAnswerState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; message: string; caseId: string | null };

export const INFORMATION_IDLE: InformationAnswerState = { status: "idle" };
