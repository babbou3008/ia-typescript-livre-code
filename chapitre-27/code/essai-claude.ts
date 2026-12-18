import { spawn } from "node:child_process";

// Real client test: asks Claude Code (non-interactive) a question and prints the MCP tool calls it made, then its answer.
// Run it from a THROWAWAY folder where `claude mcp add --scope local portfolio -- node <path>/stdio.ts` was done.
// usage: node essai-claude.ts "<prompt>" [--no-allow]
const prompt = process.argv[2];
const allow = !process.argv.includes("--no-allow");
const args = ["-p", prompt, "--output-format", "stream-json", "--verbose", ...(allow ? ["--allowedTools", "mcp__portfolio"] : [])];
const p = spawn("claude", args, { windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
let buffer = "";
const short = (s: string, n = 160) => (s.length > n ? s.slice(0, n) + "…" : s);
p.stdout.on("data", (d) => {
  buffer += d;
  const lines = buffer.split("\n");
  buffer = lines.pop()!;
  for (const line of lines) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    for (const b of e.message?.content ?? []) {
      if (b.type === "tool_use") console.log(`[appel] ${b.name} ${JSON.stringify(b.input)}`);
      if (b.type === "tool_result") console.log(`[résultat${b.is_error ? " (erreur)" : ""}] ${short(typeof b.content === "string" ? b.content : JSON.stringify(b.content))}`);
    }
    if (e.type === "result") {
      console.log(`[réponse] ${e.result}`);
      console.log(`[résumé] tours=${e.num_turns} refus=${JSON.stringify(e.permission_denials?.map((d: { tool_name: string }) => d.tool_name))} modèles=${Object.keys(e.modelUsage ?? {}).join(",")}`);
    }
  }
});
p.on("close", (code) => process.exit(code ?? 0));
