import type { FailureKind } from "./generate.ts";

// What to count to know whether the system is reliable, and not only to feel it.
export class Metrics {
  requests = 0;
  firstTry = 0;          // answered by the model, first attempt, no service retry
  modelAnswers = 0;
  codeAnswers = 0;       // fallback: text built by the code
  retries = 0;           // service retries (timeout, 429, 5xx)
  backups = 0;           // calls handed to the backup model
  attemptsTotal = 0;     // model replies examined
  failures: Record<FailureKind, number> = { truncated: 0, unreadable: 0, schema: 0, ungrounded: 0 };
  durations: number[] = [];

  record(origin: "model" | "code", attempts: number, ms: number, serviceRetries: number) {
    this.requests++;
    if (origin === "model") this.modelAnswers++;
    else this.codeAnswers++;
    if (origin === "model" && attempts === 1 && serviceRetries === 0) this.firstTry++;
    this.attemptsTotal += attempts;
    this.durations.push(ms);
  }

  // Nearest-rank percentile: p95 of 20 values is the 19th.
  percentile(p: number): number {
    const sorted = [...this.durations].sort((a, b) => a - b);
    if (sorted.length === 0) return 0;
    return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
  }

  report(): string {
    const share = (n: number) => `${n} (${Math.round((100 * n) / this.requests)} %)`;
    const rows: [string, string][] = [
      ["requêtes", String(this.requests)],
      ["réussies du premier coup", share(this.firstTry)],
      ["texte écrit par le code", share(this.codeAnswers)],
      ["réessais de service", String(this.retries)],
      ["appels au modèle de secours", String(this.backups)],
      ["réponses refusées", Object.entries(this.failures).map(([k, v]) => `${k} ${v}`).join(", ")],
      ["réponses examinées / requête", (this.attemptsTotal / this.requests).toFixed(2).replace(".", ",")],
      ["durée médiane / p95 / max", `${this.percentile(50)} ms / ${this.percentile(95)} ms / ${this.percentile(100)} ms`],
    ];
    return rows.map(([label, value]) => `${label.padEnd(30)}: ${value}`).join("\n");
  }
}
