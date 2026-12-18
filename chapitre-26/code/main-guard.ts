import { Session, analystTools } from "./analyst.ts";
import { simulated } from "./engine.ts";
import { FactStore } from "./memory.ts";
import { DEMO_PORTFOLIO, demoRepo } from "./repo.ts";

const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });

const store = new FactStore("memory-guard.json"); // never written here: no fact is saved
const engine = simulated([
  call("get_performance", { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16", to: "2026-11-20" }),
  answer("Du 16 au 20 novembre 2026, votre PEA gagne 3,2 %, contre 1,0 % pour l'indice de référence."), // 3,2 is invented
  answer("Du 16 au 20 novembre 2026, votre PEA gagne 2,51 %, contre 1,00 % pour l'indice de référence."),
]);
const session = new Session({ engine, tools: analystTools(demoRepo(), store), store, log: (l: string) => console.log(l.length > 110 ? l.slice(0, 110) + "…" : l) });
console.log(await session.ask("Comment a performé mon PEA du 16 au 20 novembre ?"));
