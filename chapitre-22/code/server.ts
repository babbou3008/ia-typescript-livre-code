import { createServer, type IncomingMessage, type Server } from "node:http";
import { verifySignature } from "./signature.ts";
import type { JobQueue } from "./queue.ts";

const MAX_BODY_BYTES = 1_000_000;

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return undefined; // refused: we do not keep reading
    parts.push(chunk);
  }
  return Buffer.concat(parts); // raw bytes: the signature is checked on them
}

export type ServerOptions = { secret: string; nowSeconds?: () => number; log?: (line: string) => void };

export function createWebhookServer(queue: JobQueue, { secret, nowSeconds = () => Math.floor(Date.now() / 1000), log = () => {} }: ServerOptions): Server {
  return createServer(async (req, res) => {
    const send = (code: number, data: unknown, headers: Record<string, string> = {}) =>
      res.writeHead(code, { "content-type": "application/json", ...headers }).end(JSON.stringify(data));

    if (req.method === "POST" && req.url === "/webhooks") {
      const body = await readBody(req);
      if (body === undefined) return send(413, { error: "corps trop gros" });
      // 1. Who is calling? Checked on the raw bytes, before anything is parsed or stored.
      const check = verifySignature(secret, req.headers["x-signature"] as string | undefined, body, nowSeconds());
      if (!check.ok) {
        log(`signature refusée : ${check.reason}`); // the reason stays in OUR log
        return send(401, { error: "signature invalide" }); // the caller learns nothing more
      }
      // 2. Is the content usable? The event id is read from the SIGNED body.
      let eventId: unknown;
      const text = body.toString("utf8");
      try {
        eventId = (JSON.parse(text) as { id?: unknown } | null)?.id;
      } catch {
        return send(400, { error: "JSON invalide" });
      }
      if (typeof eventId !== "string" || eventId.length === 0 || eventId.length > 200) return send(400, { error: "champ id requis dans l'événement" });
      // 3. Have we already seen this event? Same id = same event, whatever the headers of the request.
      const { job, created } = queue.submit(eventId, text);
      if (!created && job.payload !== text) return send(422, { error: "identifiant déjà utilisé avec un autre contenu" });
      // 4. Answer at once: 202 = accepted, work not done. 200 = already known, nothing started.
      // In both cases the caller reads the progress at /jobs/<id>.
      return send(created ? 202 : 200, created ? { id: job.id, status: "queued" } : { id: job.id, duplicate: true }, { location: `/jobs/${job.id}` });
    }

    const match = req.url?.match(/^\/jobs\/([\w-]+)$/);
    if (req.method === "GET" && match) {
      const job = queue.get(match[1]);
      if (!job) return send(404, { error: "tâche inconnue" });
      return send(200, { id: job.id, status: job.status, attempts: job.attempts, result: job.result, error: job.error });
    }
    send(404, { error: "introuvable" });
  });
}
