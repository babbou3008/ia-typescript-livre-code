// Same question as main-incident.ts, but with the real engine (ENGINE=subscription) and the real clock.
// Three runs with the lenient tool, one with the strict tool (check digit).
import { chooseEngine } from "./engine.ts";
import { counterIds, render, summarize, Tracer, type Span } from "./trace.ts";
import { tracedAgent } from "./traced-agent.ts";
import { makeTools, policy } from "./tools.ts";

const engine = chooseEngine();
const question = "Combien valent 120 titres FR0000120271 ?";
for (const [label, strict] of [["tool lenient #1", false], ["tool lenient #2", false], ["tool lenient #3", false], ["tool strict", true]] as const) {
  const spans: Span[] = [];
  const tracer = new Tracer((s) => spans.push(s), Date.now, counterIds("r"));
  console.log(`--- ${label}`);
  try {
    const { answer, traceId } = await tracedAgent(tracer, question, engine, makeTools({ strict }), policy);
    console.log("Réponse :", answer);
    console.log(render(spans, traceId));
    console.log("Résumé :", JSON.stringify(summarize(spans, traceId)));
  } catch (e) {
    console.log("ÉCHEC :", String(e).slice(0, 200));
    console.log(spans.map((s) => `${s.kind} ${s.name} ${s.ms} ms ${s.status}`).join("\n"));
  }
}
