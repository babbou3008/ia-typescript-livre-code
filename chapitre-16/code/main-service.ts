import type { Engine } from "./engine.ts";
import { scripted } from "./faults.ts";
import { GOOD, down, scenario } from "./scenario.ts";

await scenario("5. Service en surcharge : réessais, puis modèle de secours", {
  primary: scripted([down(503), down(529), down(503), down(503)]),
  backup: scripted([GOOD]),
});

await scenario("6. Clé refusée (401) : aucun réessai", {
  primary: scripted([down(401)]),
});

// A real timeout: this engine answers after 200 ms, the limit is 30 ms.
const slow: Engine = async () => {
  await new Promise((resolve) => setTimeout(resolve, 200));
  return GOOD;
};
await scenario("7. Appel trop lent : temps limite de 30 ms, un seul réessai", {
  primary: slow,
  timeoutMs: 30,
  retry: { retries: 1 },
});
