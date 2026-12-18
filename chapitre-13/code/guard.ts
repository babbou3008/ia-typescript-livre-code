import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import type { HookCallback, HookCallbackMatcher } from "@anthropic-ai/claude-agent-sdk";

// Tools that write to a file, and the name of the input field holding the path.
const WRITE_TOOLS: Record<string, string> = {
  Write: "file_path",
  Edit: "file_path",
  NotebookEdit: "notebook_path",
};
// Tools that read. Read has a file; Glob and Grep have an optional folder, which we REQUIRE (their default is the cwd).
const READ_TOOLS: Record<string, string> = { Read: "file_path", Glob: "path", Grep: "path" };

// The path with every symbolic link resolved. The last part may not exist yet (a file about to be written):
// the nearest existing parent is resolved, the rest is appended. A dangling link throws: the caller denies.
export function realPathOf(target: string): string {
  let current = path.resolve(target);
  const rest: string[] = [];
  for (;;) {
    try {
      lstatSync(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      rest.unshift(path.basename(current));
      current = parent;
      continue;
    }
    return path.join(realpathSync(current), ...rest);
  }
}

// True when `target` is strictly inside `dir`. Both are resolved first: ".." segments and symbolic links.
export function isInside(dir: string, target: string): boolean {
  const rel = path.relative(realPathOf(dir), realPathOf(target));
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

const deny = (reason: string) => ({
  hookSpecificOutput: { hookEventName: "PreToolUse" as const, permissionDecision: "deny" as const, permissionDecisionReason: reason },
});

export type Zones = { writeDir: string; readDirs: string[] };

// PreToolUse hook: refuses, before execution, a write outside `writeDir` and a read outside `readDirs`.
// It returns {} (no opinion) for every other tool, so the normal permission rules still apply.
// Any error while checking (unreadable path, dangling link) is a refusal: the guard fails closed.
export function fileGuard(zones: Zones): HookCallback {
  const only = (dirs: string[]) =>
    dirs.length === 1 ? `seul le dossier ${path.basename(dirs[0])}/ est autorisé` : `seuls les dossiers ${dirs.map((d) => path.basename(d) + "/").join(", ")} sont autorisés`;
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const writeField = WRITE_TOOLS[input.tool_name];
    const readField = READ_TOOLS[input.tool_name];
    if (writeField === undefined && readField === undefined) return {};
    const args = (input.tool_input ?? {}) as Record<string, unknown>;
    const raw = args[(writeField ?? readField)!];
    // A relative path is understood from the agent's working directory. No path: refused.
    if (typeof raw !== "string" || raw === "") {
      // Glob and Grep: the model must name the folder itself, so tell it (the refusal is the only thing it reads).
      const hint = readField && !("file_path" in args) ? " Indiquez le paramètre path (un dossier autorisé)." : "";
      return deny(`${writeField ? "Écriture" : "Lecture"} refusée : aucun chemin lisible.${hint}`);
    }
    const dirs = writeField ? [zones.writeDir] : zones.readDirs;
    try {
      // A pattern that climbs or is absolute would leave the folder given in `path`.
      for (const pattern of [args.pattern, args.glob]) {
        if (readField && typeof pattern === "string" && (/(^|[\\/])\.\.([\\/]|$)/.test(pattern) || path.isAbsolute(pattern))) {
          return deny("Lecture refusée : un motif ne peut ni remonter (..) ni être absolu.");
        }
      }
      const target = path.resolve(input.cwd, raw);
      if (dirs.some((dir) => isInside(dir, target) || (readField !== undefined && realPathOf(dir) === realPathOf(target)))) return {};
    } catch {
      return deny(`${writeField ? "Écriture" : "Lecture"} refusée : chemin impossible à vérifier.`);
    }
    return deny(`${writeField ? "Écriture" : "Lecture"} refusée : ${only(dirs)}.`);
  };
}

// What watch.ts registers. `onFailure: "block"`: if the guard itself fails (it throws, or returns an invalid
// answer), the tool call is blocked instead of going ahead. The SDK types document this option and its default,
// "continue"; a real run confirmed both (chapter 13, section 13.9).
export const guardMatcher = (zones: Zones): HookCallbackMatcher => ({ hooks: [fileGuard(zones)], onFailure: "block" });
