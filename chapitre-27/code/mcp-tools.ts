import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { z } from "zod";
import type { Tool } from "./agent.ts";

type JsonSchema = Parameters<typeof z.fromJSONSchema>[0];

// "portfolio_id (string, obligatoire), date (string, obligatoire)": what the model needs to write its arguments.
function argumentsLine(schema: { properties?: Record<string, unknown>; required?: string[] }): string {
  const props = Object.entries(schema.properties ?? {}).map(([name, p]) =>
    `${name} (${(p as { type?: string }).type ?? "?"}${schema.required?.includes(name) ? ", obligatoire" : ""})`);
  return props.length ? props.join(", ") : "aucun";
}

// Turns the tools of ANY MCP server into tools of our agent loop (chapter 7).
// The advertised read-only hint is only trusted when you say so: hints from a server you do not control prove nothing.
export async function mcpTools(client: Client, { trustReadOnlyHints = false } = {}): Promise<Record<string, Tool>> {
  const { tools } = await client.listTools();
  return Object.fromEntries(tools.map((t) => [t.name, {
    description: `${t.description ?? t.name} Arguments : ${argumentsLine(t.inputSchema)}.`,
    schema: z.fromJSONSchema(t.inputSchema as JsonSchema), // the same checks as on the server, before the call leaves
    sensitive: !(trustReadOnlyHints && t.annotations?.readOnlyHint === true),
    run: async (args: Record<string, unknown>) => {
      const result = await client.callTool({ name: t.name, arguments: args });
      const text = (result.content as { type: string; text?: string }[]).flatMap((c) => (c.type === "text" ? [c.text ?? ""] : [])).join("\n");
      if (result.isError) throw new Error(text.replace(/^Erreur : /, "")); // the loop sends it back to the model as one readable line
      return JSON.parse(text);
    },
  } satisfies Tool]));
}
