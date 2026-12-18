import type { Engine } from "./engine.ts";
import { agent, type Tool } from "./agent.ts";
import { tracedEngine, tracedTools, type TracePolicy, type Tracer } from "./trace.ts";

// Runs the agent of chapter 7 inside one "run" span. The correlation id comes from the caller
// (for example the id of the web request) or is created here, and is returned with the answer.
export async function tracedAgent(
  tracer: Tracer, question: string, engine: Engine, tools: Record<string, Tool>, policy: TracePolicy,
  options: { correlationId?: string; maxTurns?: number } = {},
): Promise<{ answer: string; traceId: string }> {
  const traceId = options.correlationId ?? tracer.newId();
  const answer = await tracer.span({ traceId }, "agent", "run", async (ctx, note) => {
    note({ attrs: { questionChars: question.length } });
    return agent(question, tracedEngine(engine, tracer, ctx), tracedTools(tools, tracer, ctx, policy), { maxTurns: options.maxTurns ?? 6 });
  });
  return { answer, traceId };
}
