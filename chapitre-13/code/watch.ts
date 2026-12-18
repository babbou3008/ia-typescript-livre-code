import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { watchOptions } from "./options.ts";
import { collect } from "./report.ts";

const zones = { writeDir: path.resolve("out"), readDirs: [path.resolve("publications"), path.resolve("out")] };

const stream = query({
  prompt:
    "Pour chaque fichier de ./publications, délègue la lecture au sous-agent reader, " +
    "puis écris out/synthese.md (une ligne par publication).",
  options: watchOptions(zones),
});

const outcome = await collect(stream);
console.log(outcome.text);
console.log(`coût estimé : ${outcome.costUsd?.toFixed(4)} $, refus : ${outcome.denials.join(", ") || "aucun"}`);
