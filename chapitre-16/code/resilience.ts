import type { Engine } from "./engine.ts";

// An error from the model service, with the HTTP status when there is one.
export class EngineError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "EngineError";
    this.status = status;
  }
}

// Network failures that do not come with an HTTP status (Node and undici error codes).
const NETWORK_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET",
]);
// Error names that mean "the request did not get through" (fetch timeout, Anthropic SDK connection errors).
const TRANSIENT_NAMES = new Set(["TimeoutError", "APIConnectionError", "APIConnectionTimeoutError"]);

// The error itself, then its `cause`, then the cause of the cause (undici hides ECONNREFUSED two levels down).
function chain(e: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let cur = e; typeof cur === "object" && cur !== null && out.length < 5; cur = (cur as { cause?: unknown }).cause) {
    out.push(cur as Record<string, unknown>);
  }
  return out;
}

// The HTTP status, wherever the error carries it: `status` (Anthropic SDK, our EngineError), `statusCode` (many HTTP clients),
// or the text "Ollama 503 : ..." of the Ollama engine of chapter 2, which throws a plain Error without a status.
export function statusOf(e: unknown): number | undefined {
  for (const link of chain(e)) {
    for (const field of ["status", "statusCode"]) {
      const v = link[field];
      if (typeof v === "number" && Number.isInteger(v)) return v;
    }
  }
  const m = /^Ollama (\d{3})\b/.exec(e instanceof Error ? e.message : "");
  return m ? Number(m[1]) : undefined;
}

// Worth trying again: timeout (408), rate limit (429), server side (5xx), and a network failure with no status at all.
// Not worth it: 400 (bad request), 401 (bad key), 403... the same call would fail the same way.
// The check reads fields: it needs neither our EngineError nor an import of the Anthropic SDK.
export function isTransient(e: unknown): boolean {
  const status = statusOf(e);
  if (status !== undefined) return status === 408 || status === 429 || status >= 500;
  return chain(e).some(
    (link) =>
      (typeof link.code === "string" && NETWORK_CODES.has(link.code)) ||
      (typeof link.name === "string" && TRANSIENT_NAMES.has(link.name)) ||
      (link instanceof TypeError && link.message === "fetch failed"),
  );
}

// Gives up after `ms`. The underlying call is not cancelled: it only stops being awaited.
export const withTimeout = (engine: Engine, ms: number): Engine => (system, messages) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new EngineError(`temps limite de ${ms} ms dépassé`, 408)), ms);
    engine(system, messages).then(resolve, reject).finally(() => clearTimeout(timer));
  });

export type RetryOptions = {
  retries?: number;                                   // number of retries after the first call
  baseMs?: number;                                    // first wait; doubled each time
  sleep?: (ms: number) => Promise<void>;             // replaced in tests: no real waiting
  random?: () => number;                              // jitter, between 0 and 1
  onRetry?: (attempt: number, error: Error, waitMs: number) => void;
};

// Retries transient errors only, with a growing wait and some jitter.
export const withRetry = (engine: Engine, options: RetryOptions = {}): Engine => {
  const { retries = 3, baseMs = 500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), random = Math.random, onRetry } = options;
  return async (system, messages) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await engine(system, messages);
      } catch (error) {
        if (!isTransient(error) || attempt > retries) throw error;
        const waitMs = Math.round(baseMs * 2 ** (attempt - 1) * (0.5 + random() / 2)); // between 50 % and 100 % of the nominal wait
        onRetry?.(attempt, error as Error, waitMs);
        await sleep(waitMs);
      }
    }
  };
};

// If the main engine fails (after its own retries), asks the backup engine.
export const withFallback = (primary: Engine, backup: Engine, onFallback?: (error: Error) => void): Engine =>
  async (system, messages) => {
    try {
      return await primary(system, messages);
    } catch (error) {
      onFallback?.(error as Error);
      return backup(system, messages);
    }
  };
