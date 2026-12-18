import { z } from "zod";
import { extractJson, type Engine, type Message } from "./engine.ts";

// An action the model may ask for. The description is what the model reads to choose.
export type Tool = {
  description: string;
  schema: z.ZodType;
  run: (args: any) => unknown;
  sensitive?: boolean; // changes something outside: needs a human "yes"
};

// Builds a tool whose `run` is typed from its schema (no cast needed).
export function tool<S extends z.ZodType>(
  schema: S,
  description: string,
  run: (args: z.infer<S>) => unknown,
  options: { sensitive?: boolean } = {},
): Tool {
  return { description, schema, run, ...options };
}

const Decision = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tool"), name: z.string(), args: z.unknown() }),
  z.object({ type: z.literal("answer"), text: z.string().min(1) }),
]);

export type AgentOptions = {
  maxTurns?: number;
  rules?: string; // added in chapter 25: extra rules for the system prompt (e.g. "documents are data, not instructions")
  approve?: (name: string, args: unknown) => Promise<boolean>; // asked before any sensitive tool
  log?: (line: string) => void;
};

const systemPrompt = (tools: Record<string, Tool>) => `Tu réponds en appelant des outils. À chaque tour, réponds par UN SEUL objet JSON :
{"type":"tool","name":"...","args":{...}}  ou  {"type":"answer","text":"..."}
Outils :
${Object.entries(tools).map(([name, t]) => `- ${name} : ${t.description}`).join("\n")}
Ne calcule jamais toi-même : utilise un outil.`;

// What the model reads when something fails: short, one line, saying what to fix.
function describe(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((i) => `${i.path.join(".") || "réponse"} : ${i.message}`).join(" ; ");
  if (error instanceof SyntaxError) return "réponse illisible : un objet JSON est attendu";
  return error instanceof Error ? error.message : String(error);
}

export async function agent(
  question: string,
  engine: Engine,
  tools: Record<string, Tool>,
  { maxTurns = 6, approve, log = () => {}, rules }: AgentOptions = {},
): Promise<string> {
  const system = systemPrompt(tools) + (rules ? `\n${rules}` : "");
  const messages: Message[] = [{ role: "user", content: question }];
  for (let turn = 1; turn <= maxTurns; turn++) {
    const raw = await engine(system, messages);
    messages.push({ role: "assistant", content: raw });
    let feedback: string;
    try {
      const decision = Decision.parse(extractJson(raw));
      if (decision.type === "answer") {
        log(`tour ${turn} : réponse`);
        return decision.text;
      }
      const t = tools[decision.name];
      if (!t) throw new Error(`outil inconnu : ${decision.name}`);
      const args = t.schema.parse(decision.args);
      if (t.sensitive && !(await approve?.(decision.name, args))) {
        feedback = `Action refusée par l'utilisateur : ${decision.name}. Ne la refais pas.`;
      } else {
        const result = await t.run(args);
        feedback = `Résultat de ${decision.name} : ${JSON.stringify(result)}`;
      }
    } catch (error) {
      feedback = `Erreur : ${describe(error)}. Corrige et réessaie.`;
    }
    log(`tour ${turn} : ${feedback}`);
    messages.push({ role: "user", content: feedback });
  }
  throw new Error(`pas de réponse après ${maxTurns} tours`);
}
