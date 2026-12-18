// Creates the two folders the agent works with: publications/ (input) and out/ (the only place it may write).
import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync("publications", { recursive: true });
mkdirSync("out", { recursive: true });
writeFileSync("publications/a.md", "Règlement X : les gérants déclarent leurs frais avant le 31 mars.\n");
writeFileSync("publications/b.md", "Règlement Y : le rapport annuel est publié avant le 30 juin.\n");
console.log("créé : publications/a.md, publications/b.md, out/");
