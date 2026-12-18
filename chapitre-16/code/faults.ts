import type { Engine } from "./engine.ts";

// A fake clock: the scripted engine moves it forward instead of waiting.
export class Clock {
  t = 0;
  now = () => this.t;
}

// One step of the script: a reply, or a failure, each with a (virtual) duration in ms.
export type Step = string | { reply: string; ms?: number } | { fail: Error; ms?: number };

// Replays the steps in order and advances the clock. Runs out of steps: the test is wrong, so it throws a plain Error.
export function scripted(steps: Step[], clock = new Clock()): Engine {
  let i = 0;
  return async () => {
    const step = steps[i++];
    if (step === undefined) throw new Error("simulation : plus de réponse prévue");
    if (typeof step === "string") {
      clock.t += 300;
      return step;
    }
    clock.t += step.ms ?? 300;
    if ("fail" in step) throw step.fail;
    return step.reply;
  };
}
