import { chooseEngine } from "./engine.ts";
import { explain } from "./explain.ts";

const engine = chooseEngine([
  "Le TWR mesure la performance d'un portefeuille en neutralisant l'effet des dépôts et des retraits.",
  "inconnu.",
]);

for (const term of ["le TWR", "le zorglub fiscal"]) {
  console.log(await explain(term, engine));
}
