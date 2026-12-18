import { extractJson, type Engine, type Message } from "./engine.ts";
import { Decision } from "./schemas.ts";

// The skeleton of every agent loop in the book: decide, validate, run, give the result back, bounded.
export type Tool = { run: (args: any) => unknown; sensitive?: boolean };

export async function agent(question: string, engine: Engine, tools: Record<string, Tool>, opts: { maxTurns?: number; approve?: (name: string) => Promise<boolean> } = {}) {
  const messages: Message[] = [{ role: "user", content: question }];
  for (let turn = 1; turn <= (opts.maxTurns ?? 6); turn++) {                  // 4. bounded number of turns (numbering of chapter 7)
    const raw = await engine("Réponds par un objet JSON.", messages);
    messages.push({ role: "assistant", content: raw });
    let feedback: string;
    try {
      const decision = Decision.parse(extractJson(raw));                       // 1. the decision is validated
      if (decision.type === "answer") return decision.text;
      const tool = tools[decision.name];
      if (!tool) throw new Error(`outil inconnu : ${decision.name}`);          // 3. errors become messages, not crashes
      if (tool.sensitive && !(await opts.approve?.(decision.name))) feedback = "Action refusée.";   // +  human approval for sensitive tools (not one of the four protections of chapter 7)
      else feedback = `Résultat : ${JSON.stringify(await tool.run(decision.args))}`;
    } catch (e) {
      feedback = `Erreur : ${e instanceof Error ? e.message : String(e)}`;
    }
    messages.push({ role: "user", content: feedback });
  }
  throw new Error("pas de réponse dans le nombre de tours permis");
}
