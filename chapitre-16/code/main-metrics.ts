import { WEEK } from "./facts.ts";
import { Metrics } from "./metrics.ts";
import { comment } from "./pipeline.ts";
import { Clock, scripted, type Step } from "./faults.ts";
import { EngineError } from "./resilience.ts";

const GOOD = '{"comment":"Au 20/11/2026, le portefeuille vaut 9 747,00 €, en hausse de 2,60 % sur la semaine, soit 1,10 % de mieux que l\'indice."}';
const INVENTED = '{"comment":"Le portefeuille progresse de 3,40 % sur la semaine, bien mieux que l\'indice."}';
const CUT = GOOD.slice(0, 60);
const err = (status: number, ms = 300): Step => ({ fail: new EngineError(`erreur ${status}`, status), ms });
const ok = (ms: number): Step => ({ reply: GOOD, ms });

// Twenty requests, each with the script of what the service does for it.
const requests: { primary: Step[]; backup?: Step[] }[] = [
  ...[260, 280, 300, 310, 320, 330, 340, 350, 360, 380, 400, 420, 450, 470].map((ms) => ({ primary: [ok(ms)] })),
  { primary: [CUT, GOOD] },                         // truncated, then fine
  { primary: [INVENTED, GOOD] },                    // invented figure, then fine
  { primary: [err(503), ok(350)] },                 // one transient error
  { primary: [INVENTED, INVENTED, INVENTED] },      // the model persists: text written by the code
  { primary: [err(503), err(503), err(503), err(503)], backup: [err(503), err(503), err(503), err(503)] }, // everything is down
  { primary: [ok(4200)] },                          // slow, but valid
];

const clock = new Clock();
const metrics = new Metrics();
for (const r of requests) {
  await comment(WEEK, {
    primary: scripted(r.primary, clock),
    backup: scripted(r.backup ?? [GOOD], clock),
    retry: { sleep: async (ms) => { clock.t += ms; }, random: () => 1 },
    metrics,
    now: clock.now,
  });
}
console.log(metrics.report());
