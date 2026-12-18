import { TransientError } from "./queue.ts";
import type { Engine } from "./engine.ts";

// Real engines do not throw our TransientError. This turns the errors worth retrying into one, and leaves the others alone.
// Same rules as `isTransient` of chapter 16 (copied here so that the chapter stands alone): HTTP status 408, 429 or 5xx,
// and network failures that carry no status. It reads fields, so it does not import any SDK.
const NETWORK_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET"]);
const TRANSIENT_NAMES = new Set(["TimeoutError", "APIConnectionError", "APIConnectionTimeoutError"]);

export function looksTransient(error: unknown): boolean {
  let status: number | undefined;
  let network = false;
  let cur = error;
  for (let depth = 0; typeof cur === "object" && cur !== null && depth < 5; depth++, cur = (cur as { cause?: unknown }).cause) {
    const e = cur as Record<string, unknown>;
    for (const field of ["status", "statusCode"]) if (status === undefined && typeof e[field] === "number") status = e[field] as number;
    if ((typeof e.code === "string" && NETWORK_CODES.has(e.code)) || (typeof e.name === "string" && TRANSIENT_NAMES.has(e.name))) network = true;
  }
  const m = /^Ollama (\d{3})\b/.exec(error instanceof Error ? error.message : ""); // text error of the Ollama engine of chapter 2
  if (status === undefined && m) status = Number(m[1]);
  return status !== undefined ? status === 408 || status === 429 || status >= 500 : network;
}

// Wraps an engine: a retryable failure becomes a TransientError (so the queue retries), anything else passes unchanged.
export const classifyErrors = (engine: Engine): Engine => async (system, messages) => {
  try {
    return await engine(system, messages);
  } catch (error) {
    if (error instanceof TransientError || !looksTransient(error)) throw error;
    throw new TransientError(error instanceof Error ? error.message : String(error), { cause: error });
  }
};
