import { chooseEngine } from "./engine.ts";
import { commentLine } from "./commentary.ts";

const engine = chooseEngine(["La ligne TotalEnergies pèse 7370,40 € dans le portefeuille fictif."]);
const result = await commentLine({ name: "TotalEnergies", quantity: 120, priceCents: 6142 }, engine);
console.log("Chiffre calculé par le code :", result.figure);
console.log("Commentaire du modèle       :", result.comment);
