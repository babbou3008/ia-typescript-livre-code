import { claudeStream } from "./claude-stream.ts";
import { collect } from "./stream.ts";

// Hand trial with the subscription: a full stream, then a stream stopped after 150 characters.
for (const stopAt of [Infinity, 150]) {
  const stop = new AbortController();
  const start = Date.now();
  let pieces = 0, chars = 0, first = 0;
  const result = await collect(claudeStream("Réponds en français.", [{ role: "user", content: "Explique le TWR en cinq phrases." }], stop.signal), {
    signal: stop.signal,
    onPiece: (piece) => {
      if (!pieces) first = Date.now() - start;
      pieces++;
      chars += piece.length;
      process.stdout.write(piece);
      if (chars >= stopAt) stop.abort();
    },
  });
  console.log();
  console.log(`[${result.status}] ${pieces} morceaux, ${result.text.length} caractères, premier morceau après ${first} ms, total ${Date.now() - start} ms`);
}
