import { rmSync } from "node:fs";
import { simulated, type Engine } from "./engine.ts";
import { counterIds, fakeClock, fileSink, readSpans, render, summarize, Tracer } from "./trace.ts";
import { tracedAgent } from "./traced-agent.ts";
import { makeTools, policy } from "./tools.ts";

const FILE = "trace.jsonl";
rmSync(FILE, { force: true });
const clock = fakeClock();
const tracer = new Tracer(fileSink(FILE), clock.now, counterIds("x"));

// A model that takes 400 ms per call (the fake clock moves, nothing really waits).
const slow = (engine: Engine): Engine => async (s, m) => (clock.advance(400), engine(s, m));

const question = "Combien valent 120 titres FR0000120271 ?";
// The model copies the ISIN wrongly (two digits swapped), then gives up politely.
const script = [
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120721"}}',
  '{"type":"answer","text":"Je ne trouve pas de cours pour ce titre, je ne peux pas calculer sa valeur."}',
];
const { answer, traceId } = await tracedAgent(tracer, question, slow(simulated(script)), makeTools({ strict: false }), policy, { correlationId: "req-4821" });

console.log("Réponse affichée à l'utilisateur :", answer);
console.log("Référence à communiquer au support :", traceId);
console.log("\nTrace lue dans", FILE, ":");
const spans = readSpans(FILE);
console.log(render(spans, traceId));
console.log("\nRésumé :", JSON.stringify(summarize(spans, traceId)));
