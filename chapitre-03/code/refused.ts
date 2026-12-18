import { createServer } from "node:net";
import { isTransient } from "./resilient.ts";

// A real network failure: we ask the system for a free port, release it at once, then call it.
// Nothing listens there, exactly as if Ollama had not been started.
const port: number = await new Promise((resolve) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address() as { port: number };
    server.close(() => resolve(port));
  });
});

try {
  await fetch(`http://127.0.0.1:${port}/api/chat`, { method: "POST", signal: AbortSignal.timeout(2000) });
} catch (e) {
  const err = e as Error & { cause?: { code?: string } };
  console.log("Message de l'erreur :", err.message);
  console.log("Nom de l'erreur     :", err.name);
  console.log("Cause (error.cause) :", err.cause?.code);
  console.log("À réessayer ?       :", isTransient(err));
}
