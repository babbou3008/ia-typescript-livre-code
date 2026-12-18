import { createInterface } from "node:readline/promises";
import { createFundsServer } from "./tools.ts";
import { makePolicy } from "./policy.ts";
import { auditHooks } from "./audit.ts";
import { ask } from "./chat.ts";
import { outputFormat, readReport } from "./report-schema.ts";

const comments: string[] = [];
const log = (line: string) => console.log(`  [journal] ${line}`);

// A human decides, in the terminal, before any tool that modifies something.
async function approve(toolName: string, input: Record<string, unknown>): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`Autoriser ${toolName} ${JSON.stringify(input)} ? (o/N) `);
  rl.close();
  return answer.trim().toLowerCase() === "o";
}

const options = {
  mcpServers: { funds: createFundsServer(comments) }, // our in-process tools
  tools: [], // no built-in tool at all: the agent only has our three
  allowedTools: [], // nothing pre-approved: every call goes through canUseTool
  canUseTool: makePolicy(approve, log),
  hooks: auditHooks(log), // PostToolUse masking, declared with onFailure "block"
};

// Turn 1, then turn 2 which resumes it: "Et en euros ?" is understood without repeating the fund.
const t1 = await ask("Quels sont les frais annuels du fonds ACT-01 ?", undefined, options);
console.log(t1.text);
console.log(`  [coût] ${t1.costUsd?.toFixed(4)} $`);
const t2 = await ask("Et en euros pour un placement de 10 000 euros ? Utilise l'outil de calcul.", t1.sessionId, options);
console.log(t2.text);
console.log(`  [coût] ${t2.costUsd?.toFixed(4)} $`);

// Turn 3: the answer must follow a schema.
const t3 = await ask("Donne un rapport sur ce fonds : code, frais en pourcentage, un commentaire d'une phrase.", t2.sessionId, {
  ...options,
  outputFormat,
});
console.log(t3.ok ? readReport(t3.structured) : t3.text);
console.log(`coût (total_cost_usd) du tour 3 : ${t3.costUsd?.toFixed(4)} $ ; commentaires enregistrés : ${comments.length}`);
