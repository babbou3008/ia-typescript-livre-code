import { z } from "zod";

// Patterns that come back throughout the book.
export const Isin = z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/, "ISIN attendu, ex. FR0000120271");
export const IsoDate = z.iso.date(); // "2026-11-20"
export const DecimalText = z.string().regex(/^-?\d+(\.\d+)?$/, 'nombre décimal avec un point, ex. "61.42"'); // numbers travel as text

// The decision of an agent, one JSON object per turn (chapter 7): a discriminated union
export const Decision = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tool"), name: z.string(), args: z.unknown() }),
  z.object({ type: z.literal("answer"), text: z.string().min(1) }),
]);

// An extraction with its own check (chapter 4): the model returns lines, the code checks the sum
export const Extraction = z.object({
  lines: z.array(z.object({ isin: Isin, quantity: z.number().int().positive() })).min(1),
});

// A closed list of facts, for a memory that cannot carry sentences (chapter 26)
export const Fact = z.discriminatedUnion("key", [
  z.object({ key: z.literal("percent_decimals"), value: z.number().int().min(0).max(3) }),
  z.object({ key: z.literal("tone"), value: z.enum(["concise", "detailed"]) }),
]);
