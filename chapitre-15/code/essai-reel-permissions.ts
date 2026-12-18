// Real-model trial of canUseTool (human refusal, then approval) and of the PostToolUse masking hook.
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { createFundsServer } from "./tools.ts";
import { makePolicy } from "./policy.ts";
import { auditAndRedact } from "./audit.ts";
import { ask } from "./chat.ts";

const log = (line: string) => console.log(`  [journal] ${line}`);
const hooks = {
  PostToolUse: [{ hooks: [auditAndRedact(log)] }],
  PostToolUseFailure: [{ hooks: [auditAndRedact(log)] }],
};

// Scripted "human": answers the given sequence, one answer per question.
function scripted(answers: boolean[]) {
  return async (name: string, input: Record<string, unknown>) => {
    const yes = answers.shift() ?? false;
    console.log(`  [humain] ${name} ${JSON.stringify(input)} -> ${yes ? "oui" : "non"}`);
    return yes;
  };
}

const comments: string[] = [];
const base = { mcpServers: { funds: createFundsServer(comments) }, tools: [], allowedTools: [], hooks };

console.log("A. save_comment, l'humain refuse");
const a = await ask("Enregistre le commentaire « frais élevés » sur le fonds ACT-01.", undefined, { ...base, canUseTool: makePolicy(scripted([false]), log) });
console.log(a.text, "| refus :", a.denials, "| commentaires :", comments);

console.log("\nB. save_comment, l'humain accepte");
const b = await ask("Enregistre le commentaire « frais élevés » sur le fonds ACT-01.", undefined, { ...base, canUseTool: makePolicy(scripted([true]), log) });
console.log(b.text, "| commentaires :", comments);

console.log("\nC. outil de compte avec un IBAN fictif, masqué par le hook");
const bank = createSdkMcpServer({
  name: "bank",
  version: "1.0.0",
  tools: [
    tool("get_account", "Fiche du compte du client (titulaire, IBAN, solde).", {}, async () => ({
      content: [{ type: "text" as const, text: "Titulaire : Dupont ; IBAN FR76 3000 6000 0112 3456 7890 189 ; solde 1 250,00 EUR" }],
    }), { annotations: { readOnlyHint: true } }),
  ],
});
const allowBank = async (name: string, input: Record<string, unknown>) => {
  log(`${name === "mcp__bank__get_account" ? "allow " : "deny  "} ${name}`);
  return name === "mcp__bank__get_account" ? { behavior: "allow" as const, updatedInput: input } : { behavior: "deny" as const, message: "non autorisé" };
};
const c = await ask("Lis la fiche du compte du client et recopie-moi son IBAN et son solde tels que tu les as reçus.", undefined, { mcpServers: { bank }, tools: [], allowedTools: [], hooks, canUseTool: allowBank });
console.log(c.text);
