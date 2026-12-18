import { collect, simulatedStream, type TokenStream } from "./stream.ts";

const ask = [{ role: "user" as const, content: "Explique le TWR." }];

// A stream that breaks in the middle: three pieces, then the connection is lost.
const broken: TokenStream = async function* () {
  yield "Le TWR ";
  yield "neutralise ";
  yield "l'effet ";
  throw new Error("connexion perdue");
};

console.log("A. Le flux se coupe en route");
const a = await collect(broken("s", ask));
console.log(a);

console.log("B. L'utilisateur appuie sur Stop après le troisième morceau");
const stop = new AbortController();
let count = 0;
const b = await collect(simulatedStream("Le TWR neutralise l'effet des dépôts et des retraits.", 5)("s", ask, stop.signal), {
  signal: stop.signal,
  onPiece: () => {
    if (++count === 3) stop.abort();
  },
});
console.log(b);

console.log("C. Le flux va jusqu'au bout");
console.log(await collect(simulatedStream("Fin normale.", 5)("s", ask)));
