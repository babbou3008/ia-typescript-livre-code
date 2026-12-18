import { scripted } from "./faults.ts";
import { GOOD, scenario } from "./scenario.ts";

await scenario("1. Réponse tronquée", {
  primary: scripted([
    '{"comment":"Au 20/11/2026, le portefeuille vaut 9 747,00 €, en hausse de 2,60 % sur la sem',
    GOOD,
  ]),
});

await scenario("2. Du texte au lieu du JSON, puis un mauvais type", {
  primary: scripted(["Voici le commentaire : le portefeuille a bien progressé.", '{"comment":42}', GOOD]),
});

await scenario("3. Chiffres inventés, corrigés au deuxième essai", {
  primary: scripted([
    '{"comment":"Le portefeuille vaut 9 747,00 € et progresse de 3,40 % sur la semaine, soit 1,90 % de mieux que l\'indice."}',
    GOOD,
  ]),
});

const invented = '{"comment":"Le portefeuille progresse de 3,40 % sur la semaine, bien mieux que l\'indice."}';
await scenario("4. Le modèle s'obstine : repli sur le texte du code", {
  primary: scripted([invented, invented, invented]),
});
