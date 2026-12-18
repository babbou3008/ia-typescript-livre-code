import { apiStream, collect, ollamaStream, simulatedStream, type TokenStream } from "./stream.ts";

const streams: Record<string, TokenStream> = {
  simulated: simulatedStream("Le TWR neutralise l'effet des dépôts et des retraits."),
  api: apiStream,
  ollama: ollamaStream,
};
const name = process.env.ENGINE ?? "simulated";
const stream = streams[name];
if (!stream) throw new Error("flux : moteurs simulated, api ou ollama seulement");

const stop = new AbortController(); // stop.abort() would be the "Stop" button
let pieces = 0;
const result = await collect(stream("Réponds en français.", [{ role: "user", content: "Explique le TWR." }], stop.signal), {
  signal: stop.signal,
  onPiece: (piece) => {
    pieces++;
    process.stdout.write(piece); // shown at once, without waiting for the end
  },
});
console.log();
console.log(`[${result.status}] ${pieces} morceaux reçus, ${result.text.length} caractères`);
