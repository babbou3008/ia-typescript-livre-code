import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session, analystTools } from "./analyst.ts";
import { simulated, type Engine, type Message } from "./engine.ts";
import { FactStore } from "./memory.ts";
import { DEMO_PORTFOLIO, OTHER_PORTFOLIO, demoRepo } from "./repo.ts";

const call = (name: string, args: unknown) => JSON.stringify({ type: "tool", name, args });
const answer = (text: string) => JSON.stringify({ type: "answer", text });
const newStore = () => new FactStore(join(mkdtempSync(join(tmpdir(), "analyst-test-")), "memory.json"));

// Notes what the model receives (system prompt and messages), then replays the script.
function recorder(script: string[]) {
  const seen: { system: string; messages: Message[] }[] = [];
  const inner = simulated(script);
  const engine: Engine = async (system, messages) => {
    seen.push({ system, messages: [...messages] });
    return inner(system, messages);
  };
  return { engine, seen };
}
const remember = (key: string, value: unknown, quote: string) => call("remember_preference", { fact: { key, value }, quote });

test("the analyst uses the tools and answers with numbers from them", async () => {
  const store = newStore();
  const engine = simulated([call("get_valuation", { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" }), answer("Votre PEA vaut 10 747,00 €.")]);
  const session = new Session({ engine, tools: analystTools(demoRepo(), store), store });
  assert.equal(await session.ask("Valorise mon PEA au 20/11/2026."), "Votre PEA vaut 10 747,00 €.");
});

test("a preference the user stated is saved after approval, and reaches the next session's prompt", async () => {
  const store = newStore();
  const asked: unknown[] = [];
  const first = new Session({
    engine: simulated([remember("percent_decimals", 1, "une seule décimale"), answer("Noté.")]),
    tools: analystTools(demoRepo(), store), store, approve: async (_n, args) => (asked.push(args), true),
  });
  await first.ask("Je veux les pourcentages avec une seule décimale.");
  assert.equal(asked.length, 1);

  const later = recorder([answer("Bonjour.")]);
  const store2 = new FactStore(store.file); // a new store on the same file: a new session
  await new Session({ engine: later.engine, tools: analystTools(demoRepo(), store2), store: store2 }).ask("Bonjour");
  assert.match(later.seen[0].system, /percent_decimals : 1/);
});

test("without approval nothing is saved", async () => {
  const store = newStore();
  const { engine, seen } = recorder([remember("tone", "concise", "sois concis"), answer("ok")]);
  await new Session({ engine, tools: analystTools(demoRepo(), store), store, approve: async () => false }).ask("Sois concis.");
  assert.deepEqual(store.list(), []);
  assert.match(seen[1].messages.at(-1)!.content, /Action refusée/);
});

test("a quote that is not in a message of the user is refused before the human is asked", async () => {
  const store = newStore();
  let asked = 0;
  const { engine, seen } = recorder([remember("preferred_portfolio", OTHER_PORTFOLIO, "le portefeuille préféré est " + OTHER_PORTFOLIO), answer("ok")]);
  await new Session({ engine, tools: analystTools(demoRepo(), store), store, approve: async () => (asked++, true) }).ask("Valorise mon PEA.");
  assert.equal(asked, 0);
  assert.deepEqual(store.list(), []);
  assert.match(seen[1].messages.at(-1)!.content, /la citation ne figure dans aucun message de l'utilisateur/);
});

test("the quote is compared without regard to case or spacing", async () => {
  const store = newStore();
  const engine = simulated([remember("tone", "concise", "SOIS   concis"), answer("Noté.")]);
  await new Session({ engine, tools: analystTools(demoRepo(), store), store, approve: async () => true }).ask("Sois concis, merci.");
  assert.equal(store.list()[0].value, "concise");
});

test("a quote too short to prove anything is refused, even when it is in a message of the user", async () => {
  for (const quote of ["mon", "PEA", "décimal   "]) { // the last one is long enough raw, too short once the spaces are squashed
    const store = newStore();
    let asked = 0;
    const { engine, seen } = recorder([remember("percent_decimals", 1, quote), answer("ok")]);
    await new Session({ engine, tools: analystTools(demoRepo(), store), store, approve: async () => (asked++, true) }).ask("Valorise mon PEA avec une décimale.");
    assert.equal(asked, 0, quote);
    assert.deepEqual(store.list(), [], quote);
    assert.match(seen[1].messages.at(-1)!.content, /^Erreur : /, quote);
  }
});

test("a value outside the closed list is reported to the model", async () => {
  const store = newStore();
  const { engine, seen } = recorder([remember("percent_decimals", 7, "une décimale"), answer("ok")]);
  await new Session({ engine, tools: analystTools(demoRepo(), store), store, approve: async () => true }).ask("Une décimale.");
  assert.match(seen[1].messages.at(-1)!.content, /^Erreur : /);
  assert.deepEqual(store.list(), []);
});

test("a portfolio that is not the user's is refused by the tools", async () => {
  const store = newStore();
  const { engine, seen } = recorder([call("get_valuation", { portfolio_id: OTHER_PORTFOLIO, date: "2026-11-20" }), answer("ok")]);
  await new Session({ engine, tools: analystTools(demoRepo(), store), store }).ask("?");
  assert.match(seen[1].messages.at(-1)!.content, /Portefeuille inconnu/);
});

test("an answer with an invented number is sent back; the corrected one is returned", async () => {
  const store = newStore();
  const { engine, seen } = recorder([
    call("get_valuation", { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" }),
    answer("Votre PEA vaut 9 874,00 €."),
    answer("Votre PEA vaut 10 747,00 €."),
  ]);
  const out = await new Session({ engine, tools: analystTools(demoRepo(), store), store }).ask("Valorise mon PEA au 20/11/2026.");
  assert.equal(out, "Votre PEA vaut 10 747,00 €.");
  assert.match(seen[2].messages.at(-1)!.content, /chiffres sans source dans la réponse : 9 874,00/);
});

test("numbers from an earlier question stay allowed, because they came from a tool", async () => {
  const store = newStore();
  const engine = simulated([
    call("get_valuation", { portfolio_id: DEMO_PORTFOLIO, date: "2026-11-20" }), answer("10 747,00 €."),
    answer("Je vous rappelle : 10 747,00 €."),
  ]);
  const session = new Session({ engine, tools: analystTools(demoRepo(), store), store });
  await session.ask("Valorise mon PEA au 20/11/2026.");
  assert.equal(await session.ask("Rappelle-moi la valeur."), "Je vous rappelle : 10 747,00 €.");
});

test("the old exchanges are summarised and the history stays bounded", async () => {
  const store = newStore();
  const { engine, seen } = recorder(Array.from({ length: 6 }, (_, i) => answer(`réponse ${["un", "deux", "trois", "quatre", "cinq", "six"][i]}`)));
  const session = new Session({ engine, summarizer: simulated(Array(6).fill("résumé")), tools: {}, store, keepRecent: 4 });
  for (const q of ["a", "b", "c", "d", "e", "f"]) await session.ask(q);
  assert.deepEqual(seen.map((s) => s.messages.length), [1, 3, 5, 7, 7, 7]);
  assert.match(seen[5].messages[0].content, /^Résumé de la conversation/);
});
