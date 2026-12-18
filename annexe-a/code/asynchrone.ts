import { setTimeout as sleep } from "node:timers/promises";

const slow = async (name: string, ms: number) => {
  await sleep(ms);
  console.log("terminé :", name);
  return name;
};

// Started together: "b" finishes first because it is shorter, but Promise.all returns the results in the order of its arguments.
console.log(await Promise.all([slow("a", 40), slow("b", 10)]));

// An external call needs a deadline. Here a 1 s wait is cut after 50 ms; what a catch receives is of unknown type.
try {
  await sleep(1000, undefined, { signal: AbortSignal.timeout(50) });
} catch (error) {
  console.log("délai dépassé :", error instanceof Error ? error.name : String(error));
}
