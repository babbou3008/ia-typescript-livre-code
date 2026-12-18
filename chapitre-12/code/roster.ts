import { z } from "zod";
import type { Engine } from "./engine.ts";
import type { Specialist } from "./team.ts";

const Performance = z.object({ performance: z.string().regex(/^-?\d+(\.\d+)?$/, 'pourcentage en texte, ex. "1.8"'), period: z.string() });
const Analysis = z.object({ drivers: z.array(z.string()).min(1) });
const Commentary = z.object({ comment: z.string().min(1) });

// The comment may only contain the number the collector found. Thousands separators (plain space, U+00A0, U+202F,
// U+2009) are part of the number: "1 800" is 1800, not 1 and 800. Same rule as chapter 10.
const SPACES = "[ \\u00a0\\u202f\\u2009]";
const numberPattern = new RegExp(`\\d+(?:${SPACES}\\d{3})*(?:[.,]\\d+)?`, "g");
export function numbersOutsideFacts(comment: string, done: Record<string, any>): string[] {
  const allowed = Number(done.collector.performance);
  const toNumber = (n: string) => Number(n.replace(new RegExp(SPACES, "g"), "").replace(",", "."));
  return (comment.match(numberPattern) ?? []).filter((n) => toNumber(n) !== allowed);
}

export function makeTeam(engines: { collector: Engine; analyst: Engine; writer: Engine }): Record<string, Specialist> {
  return {
    collector: { description: "Récupère les chiffres de performance du fonds.", engine: engines.collector, result: Performance },
    analyst: { description: "Explique d'où vient la performance.", engine: engines.analyst, result: Analysis, inputs: ["collector"] },
    writer: {
      description: "Rédige le commentaire de performance pour le client, sans conseil d'investissement.",
      engine: engines.writer,
      result: Commentary,
      inputs: ["collector", "analyst"],
      check: (result, done) => {
        const foreign = numbersOutsideFacts(result.comment, done);
        return foreign.length ? [`nombres absents des faits : ${foreign.join(", ")}`] : [];
      },
    },
  };
}
