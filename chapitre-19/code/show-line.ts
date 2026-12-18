import { readFileSync } from "node:fs";
// Prints one line of the trace file (the second one: a tool span).
console.log(readFileSync("trace.jsonl", "utf8").split("\n")[1]);
