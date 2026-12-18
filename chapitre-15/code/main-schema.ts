import { z } from "zod";
import { outputFormat, readReport } from "./report-schema.ts";

console.log("JSON Schema transmis au SDK :");
console.log(JSON.stringify(outputFormat.schema.properties));

console.log("\nCe que le SDK renvoie dans structured_output, puis notre revérification :");
const candidates: unknown[] = [
  { code: "ACT-01", fee_percent: "1.2", comment: "Frais supérieurs à ceux du fonds obligataire." },
  { code: "ACT-01", fee_percent: 1.2, comment: "nombre au lieu de texte" },
  { code: "ACT-01", fee_percent: "1,2", comment: "virgule décimale" },
  undefined,
];
for (const c of candidates) {
  try {
    console.log("ok     ", JSON.stringify(readReport(c)));
  } catch (e) {
    const why = (e as z.ZodError).issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`).join(" ; ");
    console.log("refusé ", JSON.stringify(c), "->", why);
  }
}
