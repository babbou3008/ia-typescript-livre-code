import { z } from "zod";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Tool } from "./agent.ts";

// Turns the tools of an MCP server into tools for the chapter 7 loop.
// The MCP server validates the arguments itself, so the local schema only checks "an object".
export async function mcpTools(client: Client): Promise<Record<string, Tool>> {
  const { tools } = await client.listTools();
  return Object.fromEntries(
    tools.map((t) => [
      t.name,
      {
        // The loop shows this line to the model: we add the JSON Schema so that it knows the arguments.
        description: `${t.description ?? t.title ?? t.name} Arguments (JSON Schema) : ${JSON.stringify(t.inputSchema.properties)}`,
        schema: z.record(z.string(), z.unknown()),
        // Anything not declared read-only needs a human "yes". CAUTION: annotations are hints; trust them
        // only from a server you control (the MCP specification says never to base decisions on those of an untrusted server).
        sensitive: t.annotations?.readOnlyHint !== true,
        run: async (args: Record<string, unknown>) => {
          const r = await client.callTool({ name: t.name, arguments: args });
          const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
          if (r.isError) throw new Error(text); // the loop sends the message back to the model
          return text;
        },
      } satisfies Tool,
    ]),
  );
}
