import { appendFileSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Engine } from "./engine.ts";
import type { Tool } from "./agent.ts";

export type Kind = "run" | "llm" | "tool";
export type Attrs = Record<string, string | number>;

// One timed step. It carries sizes, durations and identifiers, never the content of a prompt.
export type Span = {
  traceId: string; // correlation id: shared by every step of one run
  spanId: string;
  parentId?: string;
  name: string;
  kind: Kind;
  startedAt: number; // clock value at the start (ms)
  ms: number;
  status: "ok" | "error";
  error?: string;
  inTokens?: number; // estimated, see estimateTokens
  outTokens?: number;
  attrs?: Attrs;
};

export type Ctx = { traceId: string; spanId?: string };
export type Fields = Partial<Pick<Span, "inTokens" | "outTokens" | "attrs">>;
export type Sink = (span: Span) => void;

// Rough order of magnitude: about 4 characters per token. Only the API reports the real count.
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

// Removes what must never reach a log, even in an error message. Only these forms are known.
// NFKC first (full-width digits and "@", no-break spaces); the IBAN BEFORE the cards, or its digit groups would be masked
// as a card and the rest would leak. Same patterns as `redact` of chapter 17.
export function redact(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\bsk-[\w-]{8,}|\bAKIA[0-9A-Z]{16}\b|\bBearer\s+[\w.~+\/=-]{8,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\beyJ[\w-]+\.[\w-]+\.[\w-]+/gi, "[cle]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b[A-Z]{2}\d{2}(?:[ -]{0,2}[A-Z0-9]{4}){3,7}(?:[ -]{0,2}[A-Z0-9]{1,3})?\b/gi, "[iban]")   // any case, spaces or dashes
    .replace(/\b\d(?:[ -]?\d){12,18}\b/g, "[numero]");                                       // 13-19 digits, spaces or dashes
}

const clip = (text: string, max = 60) => (text.length > max ? text.slice(0, max) + "..." : text);

export class Tracer {
  private sink: Sink;
  private now: () => number;
  readonly newId: () => string;

  constructor(sink: Sink, now: () => number = Date.now, newId: () => string = () => randomUUID().slice(0, 8)) {
    this.sink = sink;
    this.now = now;
    this.newId = newId;
  }

  // Runs `fn` as one span. The span is written when the step ends, success or failure.
  async span<T>(
    parent: Ctx | undefined,
    name: string,
    kind: Kind,
    fn: (ctx: Ctx, note: (fields: Fields) => void) => Promise<T>,
  ): Promise<T> {
    const ctx: Ctx = { traceId: parent?.traceId ?? this.newId(), spanId: this.newId() };
    const startedAt = this.now();
    let fields: Fields = {};
    const note = (extra: Fields) => {
      const attrs = extra.attrs ? { ...fields.attrs, ...extra.attrs } : fields.attrs;
      fields = { ...fields, ...extra, attrs };
    };
    const write = (extra: Partial<Span>) =>
      this.sink({
        traceId: ctx.traceId, spanId: ctx.spanId!, parentId: parent?.spanId, name, kind,
        startedAt, ms: this.now() - startedAt, status: "ok", ...fields, ...extra,
      });
    try {
      const result = await fn(ctx, note);
      write({});
      return result;
    } catch (error) {
      write({ status: "error", error: clip(redact(error instanceof Error ? error.message : String(error)), 200) });
      throw error;
    }
  }
}

// Wraps an engine: each call becomes a span with estimated sizes, and no content.
export const tracedEngine = (engine: Engine, tracer: Tracer, parent: Ctx, name = "llm"): Engine =>
  (system, messages) =>
    tracer.span(parent, name, "llm", async (_ctx, note) => {
      note({ inTokens: estimateTokens(system + messages.map((m) => m.content).join("")) });
      const reply = await engine(system, messages);
      note({ outTokens: estimateTokens(reply) });
      return reply;
    });

// What a tool span may record: the names of the arguments and of the results that are safe to keep.
export type TracePolicy = { args: Record<string, string[]>; results: string[] };

export function tracedTools(tools: Record<string, Tool>, tracer: Tracer, parent: Ctx, policy: TracePolicy) {
  return Object.fromEntries(
    Object.entries(tools).map(([name, t]): [string, Tool] => [
      name,
      {
        ...t,
        run: (args: Record<string, unknown>) =>
          tracer.span(parent, name, "tool", async (_ctx, note) => {
            const attrs: Attrs = {};
            for (const key of policy.args[name] ?? []) {
              if (key in args) attrs[key] = clip(redact(String(args[key])));
            }
            note({ attrs });
            const result = await t.run(args);
            if (policy.results.includes(name)) note({ attrs: { result: clip(redact(JSON.stringify(result))) } });
            return result;
          }),
      },
    ]),
  );
}

export const fileSink = (file: string): Sink => (span) => appendFileSync(file, JSON.stringify(span) + "\n");

export const readSpans = (file: string): Span[] =>
  readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));

// Prints one trace as a tree: children under their parent, in order of start.
export function render(spans: Span[], traceId: string): string {
  const mine = spans.filter((s) => s.traceId === traceId);
  const lines: string[] = [];
  const walk = (parentId: string | undefined, depth: number) => {
    const children = mine.filter((s) => s.parentId === parentId).sort((a, b) => a.startedAt - b.startedAt);
    for (const s of children) {
      const size = s.inTokens !== undefined ? ` in~${s.inTokens} out~${s.outTokens ?? 0}` : "";
      const attrs = s.attrs && Object.keys(s.attrs).length ? " " + Object.entries(s.attrs).map(([k, v]) => `${k}=${v}`).join(" ") : "";
      const failure = s.status === "error" ? ` ERREUR ${s.error}` : "";
      lines.push(`${"  ".repeat(depth)}${s.name} ${s.ms} ms${size}${attrs}${failure}`);
      walk(s.spanId, depth + 1);
    }
  };
  walk(undefined, 0);
  return lines.join("\n");
}

export function summarize(spans: Span[], traceId: string) {
  const mine = spans.filter((s) => s.traceId === traceId);
  const llm = mine.filter((s) => s.kind === "llm");
  return {
    modelCalls: llm.length,
    toolCalls: mine.filter((s) => s.kind === "tool").length,
    errors: mine.filter((s) => s.status === "error").length,
    inTokens: llm.reduce((n, s) => n + (s.inTokens ?? 0), 0),
    outTokens: llm.reduce((n, s) => n + (s.outTokens ?? 0), 0),
    ms: mine.find((s) => s.parentId === undefined)?.ms ?? 0,
  };
}

// A clock you drive by hand: durations in the examples are the same on every run.
export function fakeClock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

// Counter ids (t-1, s-2...) so the traces shown in the book are reproducible.
export function counterIds(prefix: string): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}
