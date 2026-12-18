import type { AddressInfo } from "node:net";
import { simulated } from "./engine.ts";
import { JobQueue } from "./queue.ts";
import { createWebhookServer } from "./server.ts";
import { signatureHeader } from "./signature.ts";
import { agentWork, flaky } from "./work.ts";

const SECRET = "secret-de-demonstration";
const NOW = 1_800_000_000; // a fixed "current time", so that the output is the same on every run
let ids = 0;
let runs = 0;

// The model answers in three turns. The question decides how unlucky the service is.
const script = () => [
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}',
  '{"type":"tool","name":"multiply","args":{"a":"120","b":"61.42"}}',
  '{"type":"answer","text":"120 titres valent 7 370,40 €."}',
];
const outage = { left: 2 }; // the first two model calls fail, then the service is back
const work = agentWork(() => {
  runs++;
  return flaky(simulated(script()), outage);
});

const queue = new JobQueue(work, { maxAttempts: 3, baseDelayMs: 10, newId: () => `job${++ids}` });
const server = createWebhookServer(queue, { secret: SECRET, nowSeconds: () => NOW, log: (l) => console.log("  [journal du serveur]", l) });
await new Promise<void>((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function post(label: string, body: string, headers: Record<string, string>) {
  const r = await fetch(`${base}/webhooks`, { method: "POST", body, headers });
  console.log(`${label.padEnd(40)} -> ${r.status} ${await r.text()}`);
}
const event = JSON.stringify({ id: "evt-1", event: "question", question: "Combien valent 120 titres FR0000120271 ?" });
const signed = (body: string, t = NOW, secret = SECRET) => ({ "x-signature": signatureHeader(secret, t, body) });

await post("sans signature", event, {});
await post("signature valide mais vieille d'une heure", event, signed(event, NOW - 3600));
await post("corps modifié après signature", event.replace("120", "999"), signed(event));
await post("événement valide (nouveau)", event, signed(event));
await post("même événement rejoué", event, signed(event));
// A copied request replayed with other headers: the id is inside the signed body, so it cannot be changed.
await post("rejeu avec d'autres en-têtes", event, { ...signed(event), "idempotency-key": "autre-cle-1", "x-request-id": "42" });
const other = JSON.stringify({ id: "evt-1", event: "question", question: "Autre chose ?" });
await post("même id, autre contenu (signé)", other, signed(other));

await queue.idle();
console.log("\nÉtat de la tâche après traitement :", await (await fetch(`${base}/jobs/job1`)).text());
console.log("exécutions du travail :", runs);

// A payload that is not what we expect: failing again would change nothing, so no retry.
const broken = JSON.stringify({ id: "evt-2", event: "question" });
console.log();
await post("contenu invalide (signé)", broken, signed(broken));
await queue.idle();
console.log("tâche invalide :", await (await fetch(`${base}/jobs/job2`)).text());
server.close();
