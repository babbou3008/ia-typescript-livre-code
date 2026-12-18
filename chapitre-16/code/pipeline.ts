import { z } from "zod";
import type { Engine } from "./engine.ts";
import { generate, ungroundedNumbers, type FailureKind } from "./generate.ts";
import { type Facts, safeComment, sourceText } from "./facts.ts";
import { withFallback, withRetry, withTimeout, type RetryOptions } from "./resilience.ts";
import type { Metrics } from "./metrics.ts";

export const Comment = z.object({ comment: z.string().min(20).max(400) });

const SYSTEM = `Tu rédiges un commentaire de deux phrases sur la performance d'un portefeuille, à partir des données placées entre <donnees>.
Réponds par un seul objet JSON : {"comment":"..."}, sans texte autour.
N'utilise que les chiffres des données : ne calcule rien, n'arrondis rien.`;

export type Setup = {
  primary: Engine;
  backup?: Engine;                    // a second model, or the same one elsewhere
  timeoutMs?: number;
  retry?: RetryOptions;
  metrics?: Metrics;
  now?: () => number;                 // clock, replaced in tests
  log?: (line: string) => void;
};

// Timeout inside, retries around it, then the backup model: the order matters (see the text).
export function buildEngine({ primary, backup, timeoutMs = 20_000, retry = {}, metrics, log }: Setup): Engine {
  const guarded = withRetry(withTimeout(primary, timeoutMs), {
    ...retry,
    onRetry: (attempt, error, waitMs) => {
      if (metrics) metrics.retries++;
      log?.(`  service : ${error.message} ; nouvel essai ${attempt} dans ${waitMs} ms`);
    },
  });
  return backup
    ? withFallback(guarded, backup, (error) => {
        if (metrics) metrics.backups++;
        log?.(`  service : ${error.message} ; bascule sur le modèle de secours`);
      })
    : guarded;
}

export type Commentary = { text: string; origin: "model" | "code"; attempts: number; why?: string };

export async function comment(facts: Facts, setup: Setup, maxAttempts = 3): Promise<Commentary> {
  const { metrics, now = Date.now } = setup;
  const started = now();
  const retriesBefore = metrics?.retries ?? 0;
  const source = sourceText(facts);
  const failures: FailureKind[] = [];
  let result: Commentary;
  try {
    const r = await generate({
      engine: buildEngine(setup),
      system: SYSTEM,
      input: `<donnees>\n${source}\n</donnees>`,
      schema: Comment,
      check: (v) => {
        const bad = ungroundedNumbers(v.comment, source);
        return bad.length ? [`chiffres absents des données : ${bad.map((n) => String(n).replace(".", ",")).join(", ")}`] : [];
      },
      maxAttempts,
      onFailure: (kind, detail, attempt) => {
        failures.push(kind);
        if (metrics) metrics.failures[kind]++;
        setup.log?.(`  essai ${attempt} refusé (${kind}) : ${detail}`);
      },
    });
    result = r.ok
      ? { text: r.value.comment, origin: "model", attempts: r.attempts }
      : { text: safeComment(facts), origin: "code", attempts: r.attempts, why: r.reason };
  } catch (error) {
    // the service itself is unreachable (retries and backup exhausted)
    result = { text: safeComment(facts), origin: "code", attempts: failures.length, why: `service indisponible : ${(error as Error).message}` };
  }
  metrics?.record(result.origin, result.attempts, now() - started, (metrics?.retries ?? 0) - retriesBefore);
  return result;
}
