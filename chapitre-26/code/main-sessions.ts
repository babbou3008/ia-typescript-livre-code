import { rmSync } from "node:fs";
import { Session, analystTools } from "./analyst.ts";
import { chooseEngine, type Engine } from "./engine.ts";
import { FactStore } from "./memory.ts";
import { DEMO_PORTFOLIO, demoRepo } from "./repo.ts";

const FILE = "memory-sessions.json";
rmSync(FILE, { force: true });

const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });

// Shows what the model receives in its system prompt, then replays the script.
const spy = (label: string, script: string[]): Engine => {
  const inner = chooseEngine(script); // ENGINE=simulated (default), api, ollama or subscription
  let first = true;
  return async (system, messages) => {
    if (first) {
      first = false;
      const at = system.indexOf("Préférences enregistrées");
      const known = at < 0 ? "aucune" : system.slice(at).split("\n").slice(1).join(" | ").replaceAll("- ", "");
      console.log(`[${label}] préférences vues par le modèle : ${known}`);
    }
    return inner(system, messages);
  };
};

// The human: here a function that prints what it is shown and says yes.
const approve = async (name: string, args: unknown) => {
  const { fact, quote } = args as { fact: { key: string; value: unknown }; quote: string };
  console.log(`[validation] ${name} : ${fact.key} = ${fact.value}, d'après « ${quote} » -> oui`);
  return true;
};

const repo = demoRepo();
const clock = () => "2026-12-17T09:00:00Z"; // fixed clock, so that this output does not change from one run to the next

// Session 1: the user states a preference; the agent proposes to remember it; the human accepts.
const q1 = "Valorise mon PEA au 20/11/2026, et retiens que je veux les pourcentages avec une seule décimale.";
const store1 = new FactStore(FILE, clock);
const s1 = new Session({
  engine: spy("session 1", [
    call("list_portfolios", {}),
    call("get_valuation", { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" }),
    call("remember_preference", { fact: { key: "percent_decimals", value: 1 }, quote: "les pourcentages avec une seule décimale" }),
    answer("Au 20/11/2026, votre PEA démo vaut 10 747,00 €. J'ai noté votre préférence : pourcentages à une décimale."),
  ]),
  tools: analystTools(repo, store1), store: store1, approve, log: (l: string) => console.log(l.length > 110 ? l.slice(0, 110) + "…" : l),
});
console.log(await s1.ask(q1));

console.log();
// Session 2, later: a new object, a new store read from the same file. Nothing else survives.
console.log("--- session 2 ---");
const store2 = new FactStore(FILE, clock);
const s2 = new Session({
  engine: spy("session 2", [
    call("list_portfolios", {}),
    call("get_performance", { portfolio_id: DEMO_PORTFOLIO, from: "2026-11-16", to: "2026-11-20" }),
    answer("Du 16 au 20 novembre 2026, votre PEA démo gagne 2,5 %, contre 1,0 % pour l'indice de référence. Sa plus forte baisse a été de -2,3 %."),
  ]),
  tools: analystTools(repo, store2), store: store2, approve, log: (l: string) => console.log(l.length > 110 ? l.slice(0, 110) + "…" : l),
});
console.log(await s2.ask("Comment a performé mon PEA du 16 au 20 novembre ?"));
