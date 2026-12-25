import { z } from "zod";
import { unitSchema } from "@/lib/domain/common";
import { ANSWER_FIELDS, GAP_KEYS } from "@/lib/information/gaps";

export type InformationRequestStatus = "open" | "answered" | "closed";
/** `dismissed`: a team member marked the held message as not supply-related. */
export type InformationClosedReason = "no_longer_needed" | "superseded" | "dismissed";

export const storedQuestionSchema = z.strictObject({
  key: z.enum(GAP_KEYS),
  field: z.enum(ANSWER_FIELDS),
  subject: z.string().max(64).nullable(),
  text: z.string().min(1).max(240),
  why: z.string().min(1).max(240),
});
export type StoredQuestion = z.infer<typeof storedQuestionSchema>;

const referenceValue = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/);

/** A team member's answer. Every field is optional, but at least one value must be given. */
export const informationAnswerSchema = z
  .strictObject({
    purchaseOrder: referenceValue.optional(),
    supplier: z.string().trim().min(1).max(120).optional(),
    material: referenceValue.optional(),
    quantity: z.strictObject({ value: z.number().finite().positive().max(1e9), unit: unitSchema }).optional(),
    confirmation: z.enum(["confirmed", "not_confirmed", "unknown"]).optional(),
    note: z.string().trim().min(1).max(400).optional(),
  })
  .refine((a) => Object.values(a).some((v) => v !== undefined), { message: "empty_answer" });
export type InformationAnswer = z.infer<typeof informationAnswerSchema>;

export interface InformationRequestRow {
  tenantId: string;
  id: string;
  /** Exactly one target: an open case, or a held signal that has no case. */
  caseId: string | null;
  signalId: string | null;
  status: InformationRequestStatus;
  questions: StoredQuestion[];
  ruleVersion: string;
  phrasedBy: "rules" | "ollama" | "openai";
  model: string | null;
  answer: InformationAnswer | null;
  answeredBy: string | null;
  answeredByName: string | null;
  answeredAt: string | null;
  /** The signal created from the answer, and the case it was linked to. */
  answerSignalId: string | null;
  resultCaseId: string | null;
  closedReason: InformationClosedReason | null;
  createdAt: string;
  updatedAt: string;
}

export type InformationTarget = { caseId: string } | { signalId: string };

export interface InformationRequestRepository {
  /** Throws UniqueViolationError when the target already has an open request. */
  insert(row: InformationRequestRow): Promise<void>;
  get(tenantId: string, id: string): Promise<InformationRequestRow | null>;
  findOpen(tenantId: string, target: InformationTarget): Promise<InformationRequestRow | null>;
  /** Newest first. */
  list(tenantId: string, options: { status?: InformationRequestStatus; limit: number }): Promise<InformationRequestRow[]>;
  countOpen(tenantId: string): Promise<number>;
  /** Moves an open request to answered. False when it was no longer open (answered or closed concurrently). */
  markAnswered(
    tenantId: string,
    id: string,
    answer: { answer: InformationAnswer; answeredBy: string; answeredByName: string; at: string },
  ): Promise<boolean>;
  /** Records the signal and case produced by an answer. Only for answered requests. */
  recordResult(tenantId: string, id: string, result: { answerSignalId: string | null; resultCaseId: string | null; at: string }): Promise<void>;
  /** Closes an open request. False when it was no longer open. */
  close(tenantId: string, id: string, reason: InformationClosedReason, at: string): Promise<boolean>;
}
