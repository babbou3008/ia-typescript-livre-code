import { simulated, type Engine } from "./engine.ts";
import { counterIds, fakeClock, render, summarize, Tracer, type Span } from "./trace.ts";
import { tracedAgent } from "./traced-agent.ts";
import { makeTools, policy } from "./tools.ts";

const spans: Span[] = [];
const clock = fakeClock();
const tracer = new Tracer((s) => spans.push(s), clock.now, counterIds("y"));
const slow = (engine: Engine): Engine => async (s, m) => (clock.advance(400), engine(s, m));

// Same question, same wrong first copy of the ISIN, but the tool now checks the check digit.
const script = [
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120721"}}',
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}',
  '{"type":"tool","name":"multiply","args":{"a":"120","b":"61.42"}}',
  '{"type":"answer","text":"120 titres valent 7 370,40 €."}',
];
const { answer, traceId } = await tracedAgent(tracer, "Combien valent 120 titres FR0000120271 ?", slow(simulated(script)), makeTools({ strict: true }), policy);
console.log(answer);
console.log(render(spans, traceId));
console.log("Résumé :", JSON.stringify(summarize(spans, traceId)));
