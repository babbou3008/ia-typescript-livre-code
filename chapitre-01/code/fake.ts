import type { Engine } from "./engine.ts";

// A fake engine with the same signature as a real model: instant and free.
const fake: Engine = async () => "Le TWR neutralise les flux d'argent.";

console.log(await fake("Tu es pédagogue.", [{ role: "user", content: "Explique le TWR." }]));
