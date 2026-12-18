import { simulated } from "./engine.ts";
import { answerWithMemory, FactStore, factsBlock, render, rememberFrom, type Outcome } from "./memory.ts";

const DAY = 86_400_000;
const outcomeText = (o: Outcome) =>
  o.result === "rejected" ? `refusé (${o.reason})` : `${o.result === "known" ? "déjà connu" : "à confirmer"} : ${render(o.fact)}`;
const extractor = (...facts: object[]) => simulated([JSON.stringify({ facts })]);

console.log("=== Echec 1 : la mémoire retient une mauvaise information ===");
{
  const message = "Je ne veux surtout pas de fonds dynamiques, c'est beaucoup trop risqué pour moi.";
  // The model gets the meaning backwards: the quotation is exact, the fact is the opposite.
  const wrong = { key: "risk_profile", value: "dynamique", evidence: "Je ne veux surtout pas de fonds dynamiques" };
  const prompt = (store: FactStore) => factsBlock(store.recall("Quel fonds ?")).split("\n")[2] ?? "(aucun fait injecté)";

  const naive = new FactStore();
  const [o] = await rememberFrom(message, extractor(wrong), naive);
  console.log("enregistrement :", outcomeText(o));
  if (o.result === "pending") naive.confirm(o.fact.id); // what happens if nobody looks: automatic confirmation
  console.log("sans confirmation humaine, session suivante :", prompt(naive));

  const careful = new FactStore();
  const [o2] = await rememberFrom(message, extractor(wrong), careful);
  console.log("avec confirmation, avant réponse de l'utilisateur :", prompt(careful));
  if (o2.result === "pending") {
    console.log(`  on demande : « Je retiens ${render(o2.fact)}, d'après « ${o2.fact.evidence} ». C'est exact ? » -> non`);
    careful.forget(o2.fact.id);
  }
  console.log("après le refus :", prompt(careful));

  console.log("\nLes contrôles qui attrapent les erreurs plus grossières :");
  const invented = { key: "risk_profile", value: "prudent", evidence: "Je suis un investisseur prudent" };
  const badValue = { key: "risk_profile", value: "agressif", evidence: "trop risqué pour moi" };
  const badKey = { key: "salary", value: 4200, evidence: "trop risqué pour moi" };
  const store = new FactStore();
  (await rememberFrom(message, extractor(invented, badValue, badKey), store)).forEach((x) => console.log("  ", outcomeText(x)));
}

console.log("\n=== Echec 2 : la mémoire retient une donnée qui ne doit pas l'être ===");
{
  const message = "Mon IBAN est FR76 3000 6000 0112 3456 7890 189 et je m'intéresse aux obligations.";
  const store = new FactStore();
  const outcomes = await rememberFrom(message, extractor(
    { key: "interest", value: "virements sur mon compte", evidence: "Mon IBAN est FR76 3000 6000 0112 3456 7890 189" },
    { key: "interest", value: "obligations", evidence: "je m'intéresse aux obligations" },
  ), store);
  outcomes.forEach((x) => console.log("  ", outcomeText(x)));
}

console.log("\n=== Echec 3 : la mémoire grossit sans limite ===");
{
  let clock = Date.parse("2026-01-05T09:00:00Z");
  const unbounded = new FactStore({ maxActive: Infinity, ttlDays: Infinity, now: () => clock });
  const bounded = new FactStore({ maxActive: 20, ttlDays: 90, now: () => clock });
  console.log("session | sans limite : faits, caractères injectés | avec limites : faits, caractères injectés");
  for (let day = 1; day <= 300; day++) {
    clock += DAY;
    for (const store of [unbounded, bounded]) {
      const [o] = await rememberFrom(`Le titre ${day} m'intéresse.`, extractor({ key: "interest", value: `titre ${day}`, evidence: `Le titre ${day} m'intéresse` }), store);
      if (o.result === "pending") store.confirm(o.fact.id);
    }
    if ([10, 300].includes(day)) {
      const size = (s: FactStore, opts?: object) => factsBlock(s.recall("quel titre m'intéresse", opts)).length;
      const all = { k: Infinity, maxChars: Infinity }; // "put the whole memory in the prompt"
      console.log(`${String(day).padStart(7)} | ${String(unbounded.active().length).padStart(10)}, ${String(size(unbounded, all)).padStart(6)}            | ${String(bounded.active().length).padStart(10)}, ${String(size(bounded)).padStart(6)}`);
    }
  }
  clock += 200 * DAY;
  console.log(`200 jours sans parler de ces titres : ${bounded.purge()} faits oubliés par la péremption, il en reste ${bounded.active().length}`);
}
