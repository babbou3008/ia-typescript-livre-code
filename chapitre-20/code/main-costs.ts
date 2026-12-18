import type { Engine } from "./engine.ts";
import { cached, metered, routed, totalCost, withEscalation, type Ledger } from "./costs.ts";

const user = (content: string) => [{ role: "user" as const, content }];

// Fake models: the small one answers well easy questions, and badly (too short) the hard ones.
const isHard = (_s: string, m: { content: string }[]) => m[0].content.startsWith("Compare");
const smallModel: Engine = async (_s, m) => (isHard("", m) ? "?" : "Les frais de gestion sont de 0,8 % par an.");
const largeModel: Engine = async () => "Analyse détaillée des trois fonds : performance, frais, risque, et leurs écarts sur la période.";

// Twelve requests: most are repeated questions, a few are hard.
const workload = [
  "Quels frais ?", "Quels frais ?", "Quelle est la devise du fonds ?", "Quels frais ?",
  "Compare la performance et les frais de ces trois fonds.", "Quelle est la devise du fonds ?",
  "Quels frais ?", "Compare la performance et les frais de ces trois fonds.", "Quels frais ?",
  "Quelle est la devise du fonds ?", "Quels frais ?", "Quels frais ?",
];
const SYSTEM = "Tu réponds en une ou deux phrases, à partir du document du fonds. " + "Règlement du fonds. ".repeat(60);

async function measure(label: string, build: (ledger: Ledger) => Engine) {
  const ledger: Ledger = [];
  const engine = build(ledger);
  for (const q of workload) await engine(SYSTEM, user(q));
  const calls = (m: string) => ledger.filter((c) => c.model === m).length;
  console.log(`${label.padEnd(34)} appels : ${String(ledger.length).padStart(2)} (petit ${calls("small")}, grand ${calls("large")})  coût : ${totalCost(ledger).toFixed(5)} u`);
  return ledger;
}

const large = (l: Ledger) => metered(largeModel, "large", l);
const small = (l: Ledger) => metered(smallModel, "small", l);

await measure("1. tout au grand modèle", (l) => large(l));
await measure("2. + cache des réponses", (l) => cached(large(l)));
await measure("3. + routage petit / grand", (l) => cached(routed(small(l), large(l), isHard)));
await measure("4. + escalade (petit d'abord)", (l) => cached(withEscalation(small(l), large(l), (r) => r.length > 5)));
