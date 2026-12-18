import { z } from "zod";
import type { Engine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";
import { TransientError } from "./queue.ts";
import { classifyErrors } from "./transient.ts";

const Payload = z.object({ event: z.string(), question: z.string().min(1) });

// The job: read the event, run the agent of chapter 7, return its answer.
// `makeEngine()` gives a fresh model for each attempt (a real one in production).
export function agentWork(makeEngine: () => Engine) {
  return async (payload: string, signal: AbortSignal): Promise<string> => {
    const parsed = Payload.safeParse(JSON.parse(payload));
    // An invalid event is NOT transient (a plain Error): it fails at once, without retry.
    if (!parsed.success) throw new Error(`événement invalide, champs : ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    const event = parsed.data;
    // A real engine throws its own errors (429, 5xx, network): classifyErrors turns the retryable ones into TransientError.
    const engine = classifyErrors(makeEngine());
    // Stop between two model calls when the attempt has been abandoned (timeout).
    const guarded: Engine = async (system, messages) => {
      signal.throwIfAborted();
      return engine(system, messages);
    };
    return agent(event.question, guarded, tools, { maxTurns: 6 });
  };
}

// For the examples: while `outage.left` is above zero, a call fails like an overloaded service would.
// The counter is shared by all attempts, as a real outage would be.
export const flaky = (engine: Engine, outage: { left: number }): Engine =>
  async (system, messages) => {
    if (outage.left-- > 0) throw new TransientError("service surchargé (erreur simulée)");
    return engine(system, messages);
  };
