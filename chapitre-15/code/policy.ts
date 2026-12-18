import type { CanUseTool } from "@anthropic-ai/claude-agent-sdk";

export const READ_ONLY = ["mcp__funds__get_fee", "mcp__funds__compute_fee"];
export const NEEDS_APPROVAL = ["mcp__funds__save_comment"];

export type Approve = (toolName: string, input: Record<string, unknown>) => Promise<boolean>;

// One place where every tool call is decided. The rule: deny by default, allow explicitly.
export function makePolicy(approve: Approve, log: (line: string) => void = () => {}): CanUseTool {
  return async (toolName, input) => {
    if (READ_ONLY.includes(toolName)) {
      log(`allow  ${toolName}`);
      return { behavior: "allow", updatedInput: input };
    }
    if (NEEDS_APPROVAL.includes(toolName)) {
      const yes = await approve(toolName, input);
      log(`${yes ? "allow " : "deny  "} ${toolName} (décision humaine)`);
      return yes
        ? { behavior: "allow", updatedInput: input }
        : { behavior: "deny", message: "Action refusée par l'utilisateur. Ne la refais pas." };
    }
    log(`deny   ${toolName} (hors liste)`);
    return { behavior: "deny", message: `L'outil ${toolName} n'est pas autorisé ici.` };
  };
}
