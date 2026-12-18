import type { AddressInfo } from "node:net";
import { chooseEngine } from "./engine.ts";
import { JobQueue } from "./queue.ts";
import { createWebhookServer } from "./server.ts";
import { signatureHeader } from "./signature.ts";
import { agentWork } from "./work.ts";

// Same service as main-webhook.ts, but the model is chosen by ENGINE (no simulated outage: a real one cannot be scripted).
const SECRET = "secret-de-demonstration";
let ids = 0;
let calls = 0;
const engineOfTheRun = chooseEngine();
const work = agentWork(() => async (system, messages) => {
  calls++;
  return engineOfTheRun(system, messages);
});
const queue = new JobQueue(work, { maxAttempts: 2, baseDelayMs: 500, timeoutMs: 180_000, newId: () => `job${++ids}` });
const server = createWebhookServer(queue, { secret: SECRET, nowSeconds: () => Math.floor(Date.now() / 1000), log: (l) => console.log("  [journal du serveur]", l) });
await new Promise<void>((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const started = Date.now();
for (const id of ["evt-reel-1", "evt-reel-2"]) {
  const body = JSON.stringify({ id, event: "question", question: "Combien valent 120 titres FR0000120271 ?" });
  const r = await fetch(`${base}/webhooks`, { method: "POST", body, headers: { "x-signature": signatureHeader(SECRET, Math.floor(Date.now() / 1000), body) } });
  console.log(`POST ${id} -> ${r.status} ${await r.text()}`);
  await queue.idle();
}
for (const id of ["job1", "job2"]) console.log(id, await (await fetch(`${base}/jobs/${id}`)).text());
console.log(`appels au modèle : ${calls} ; durée totale : ${((Date.now() - started) / 1000).toFixed(1)} s`);
server.close();
