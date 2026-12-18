import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

export type Job = {
  id: string;
  key: string; // idempotency key: the event id, read from the signed body
  payload: string;
  status: "queued" | "running" | "done" | "failed";
  attempts: number;
  notBefore: number; // do not start before this time (retry delay)
  result?: string;
  error?: string;
};

// Only a TransientError is retried: a network failure, an overloaded service, a timeout.
// Anything else (invalid payload, bug) would fail the same way again: it fails at once.
export class TransientError extends Error {}

export type QueueOptions = {
  maxAttempts?: number;
  baseDelayMs?: number; // delay before attempt 2; doubled each time
  timeoutMs?: number; // maximum duration of ONE attempt
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  newId?: () => string;
  file?: string; // if given, the jobs survive a restart
};

export class JobQueue {
  private jobs = new Map<string, Job>();
  private byKey = new Map<string, string>();
  private pumping: Promise<void> | undefined;
  private opts: Required<Omit<QueueOptions, "file">> & { file?: string };
  private work: (payload: string, signal: AbortSignal) => Promise<string>;

  constructor(work: (payload: string, signal: AbortSignal) => Promise<string>, options: QueueOptions = {}) {
    this.work = work;
    this.opts = {
      maxAttempts: 3, baseDelayMs: 1000, timeoutMs: 30_000, now: Date.now,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)), newId: () => randomUUID(), ...options,
    };
    if (this.opts.file && existsSync(this.opts.file)) {
      for (const job of JSON.parse(readFileSync(this.opts.file, "utf8")) as Job[]) {
        // A job that was running when the process stopped is not finished: it starts again.
        if (job.status === "running") job.status = "queued";
        this.jobs.set(job.id, job);
        this.byKey.set(job.key, job.id);
      }
      this.pump();
    }
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  findByKey(key: string): Job | undefined {
    const id = this.byKey.get(key);
    return id ? this.jobs.get(id) : undefined;
  }

  // Same key = same job: a replayed webhook does not start the work a second time.
  submit(key: string, payload: string): { job: Job; created: boolean } {
    const known = this.findByKey(key);
    if (known) return { job: known, created: false };
    const job: Job = { id: this.opts.newId(), key, payload, status: "queued", attempts: 0, notBefore: 0 };
    this.jobs.set(job.id, job);
    this.byKey.set(key, job.id);
    this.save();
    this.pump();
    return { job, created: true };
  }

  // Resolves when nothing is left to do (used by the tests and by a clean shutdown).
  async idle(): Promise<void> {
    while (this.pumping) await this.pumping;
  }

  private save() {
    if (!this.opts.file) return;
    const temp = this.opts.file + ".tmp";
    writeFileSync(temp, JSON.stringify([...this.jobs.values()]));
    renameSync(temp, this.opts.file); // the file is either the old version or the new one, never half written
  }

  private pump() {
    this.pumping ??= this.loop().finally(() => {
      this.pumping = undefined;
      if ([...this.jobs.values()].some((j) => j.status === "queued")) this.pump(); // a job arrived at the last moment
    });
  }

  private async loop() {
    for (;;) {
      const waiting = [...this.jobs.values()].filter((j) => j.status === "queued");
      if (waiting.length === 0) return;
      const ready = waiting.find((j) => j.notBefore <= this.opts.now());
      if (!ready) {
        await this.opts.sleep(Math.max(1, Math.min(...waiting.map((j) => j.notBefore)) - this.opts.now()));
        continue;
      }
      await this.attempt(ready);
    }
  }

  private async attempt(job: Job) {
    job.status = "running";
    job.attempts++;
    this.save();
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Reject BEFORE aborting: aborting makes the work fail at once, and the first failure wins the race.
        reject(new TransientError(`délai de ${this.opts.timeoutMs} ms dépassé`));
        controller.abort();
      }, this.opts.timeoutMs);
    });
    try {
      job.result = await Promise.race([this.work(job.payload, controller.signal), timeout]);
      job.status = "done";
      job.error = undefined;
    } catch (error) {
      job.error = error instanceof Error ? error.message : String(error);
      const retry = error instanceof TransientError && job.attempts < this.opts.maxAttempts;
      job.status = retry ? "queued" : "failed";
      if (retry) job.notBefore = this.opts.now() + this.opts.baseDelayMs * 2 ** (job.attempts - 1);
    } finally {
      clearTimeout(timer);
    }
    this.save();
  }
}
