import type { Engine } from "./engine.ts";

// Raised by withTimeout when the engine takes too long.
export class EngineTimeoutError extends Error {
  constructor(ms: number) {
    super(`le moteur n'a pas répondu en ${ms} ms`);
    this.name = "EngineTimeoutError";
  }
}

// Is it worth trying again? Yes for temporary problems, no for mistakes that will repeat.
export function isTransient(e: unknown): boolean {
  const err = e as { status?: number; name?: string; message?: string; code?: string; cause?: { code?: string } };
  if (typeof err.status === "number") return [408, 409, 429].includes(err.status) || err.status >= 500;
  if (err.name === "TimeoutError" || err.name === "EngineTimeoutError") return true;
  const code = err.code ?? err.cause?.code;
  if (code === "ECONNREFUSED") return false; // nobody is listening: waiting will not start the server
  if (code && ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(code)) return true;
  const ollama = /^Ollama (\d{3})/.exec(err.message ?? ""); // the message built by the Ollama engine
  if (ollama) return isTransient({ status: Number(ollama[1]) });
  return err.message === "fetch failed";
}

// Gives up waiting after `ms`. The call itself is not cancelled: Engine has no signal to cancel it.
export function withTimeout(engine: Engine, ms: number): Engine {
  return (system, messages) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clock = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new EngineTimeoutError(ms)), ms);
    });
    return Promise.race([engine(system, messages), clock]).finally(() => clearTimeout(timer));
  };
}

export type RetryOptions = {
  attempts?: number; // total number of calls, the first one included
  baseDelayMs?: number; // wait before the 2nd call; doubled before each following call
  maxDelayMs?: number; // the wait never exceeds this
  shouldRetry?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>; // replaceable, so that tests do not wait
  random?: () => number; // between 0 and 1; replaceable, so that tests are exact
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
};

// The wait before call number attempt+1: 500, 1000, 2000... then capped, then reduced by up to half (jitter).
export const delayFor = (attempt: number, baseDelayMs: number, maxDelayMs: number, random: () => number): number =>
  Math.round(Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1)) * (0.5 + random() / 2));

export function withRetry(engine: Engine, options: RetryOptions = {}): Engine {
  const {
    attempts = 3,
    baseDelayMs = 500,
    maxDelayMs = 8000,
    shouldRetry = isTransient,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    random = Math.random,
    onRetry,
  } = options;
  return async (system, messages) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await engine(system, messages);
      } catch (error) {
        if (attempt >= attempts || !shouldRetry(error)) throw error;
        const delayMs = delayFor(attempt, baseDelayMs, maxDelayMs, random);
        onRetry?.({ attempt, delayMs, error });
        await sleep(delayMs);
      }
    }
  };
}

// The usual assembly: each attempt has its own time limit, and a timeout counts as a temporary failure.
export const robust = (engine: Engine, timeoutMs = 30_000, options: RetryOptions = {}): Engine =>
  withRetry(withTimeout(engine, timeoutMs), options);
