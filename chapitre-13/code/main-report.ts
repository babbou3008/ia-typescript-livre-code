import { collect } from "./report.ts";
import { fakeStream } from "./fake-stream.ts";

const scenarios = {
  "succès": fakeStream("s-1", { subtype: "success", result: "2 publications résumées dans out/synthese.md" }),
  "budget dépassé": fakeStream("s-2", { subtype: "error_max_budget_usd" }, ["Write"]),
  "trop de tours": fakeStream("s-3", { subtype: "error_max_turns" }),
};

for (const [name, stream] of Object.entries(scenarios)) {
  console.log(`${name.padEnd(15)} ${JSON.stringify(await collect(stream))}`);
}
