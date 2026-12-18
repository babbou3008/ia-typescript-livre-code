import { readFileSync } from "node:fs";
import { parsePricesCsv } from "./prices-csv.ts";

const { rows, rejected } = parsePricesCsv(readFileSync("data/cours-2026-11.csv", "utf8"));
console.log(`${rows.length} lignes valides, ${rejected.length} rejetées`);
for (const r of rejected) console.log(`  ligne ${r.line} : ${r.content}  ->  ${r.reason}`);
