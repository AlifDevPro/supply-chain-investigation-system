import { z } from "zod";
import { supplyLineSchema } from "@/lib/investigation/records";

export const decisionSchema = z.strictObject({
  action: z.string().min(1),
  deadline: z.string().nullable(),
  search: z.enum(["not_applicable", "incomplete", "searched", "limited", "unavailable"]),
  options: z.array(supplyLineSchema.extend({
    coverage: z.number().nonnegative().nullable(),
    remaining: z.number().nonnegative().nullable(),
  })).max(3),
  priorityGap: z.string().optional(),
  highlights: z.array(z.string()).max(2),
  summarySource: z.enum(["rules", "disabled", "unavailable", "ollama", "openai"]),
  model: z.string().nullable(),
});
export type Decision = z.infer<typeof decisionSchema>;
