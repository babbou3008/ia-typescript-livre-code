import { z } from "zod";

// One schema, two uses (as in chapter 4): the JSON Schema we hand to the SDK, and the check of what comes back.
export const FeeReport = z.object({
  code: z.string(),
  fee_percent: z.string().regex(/^\d+(\.\d+)?$/),
  comment: z.string().min(1),
});
export type FeeReport = z.infer<typeof FeeReport>;

export const outputFormat = { type: "json_schema" as const, schema: z.toJSONSchema(FeeReport, { target: "draft-7" }) as Record<string, unknown> };

// The SDK guarantees nothing we should not check: validate again before using the data.
export function readReport(structured: unknown): FeeReport {
  return FeeReport.parse(structured);
}
