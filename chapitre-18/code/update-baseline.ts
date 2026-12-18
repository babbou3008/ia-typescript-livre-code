import { writeFileSync } from "node:fs";
import { fakeJudge, fakeModel } from "./fakes.ts";
import { toBaseline } from "./gate.ts";
import { TRUTH } from "./golden.ts";
import { runEval } from "./run.ts";

// Run on purpose, by a person, when a new version is accepted: the result is committed with the code.
const report = await runEval("v1", fakeModel, fakeJudge(TRUTH));
writeFileSync(new URL("./baseline.json", import.meta.url), JSON.stringify(toBaseline(report), null, 2) + "\n");
console.log("baseline.json écrit pour", report.version);
