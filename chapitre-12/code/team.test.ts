import test from "node:test";
import assert from "node:assert/strict";
import { simulated, type Engine, type Message } from "./engine.ts";
import { makeTeam, numbersOutsideFacts } from "./roster.ts";
import { runPipeline, runTeam, TeamError, defaultBudget } from "./team.ts";

const done = (result: unknown) => JSON.stringify({ status: "done", result });
const blocked = (needs: string, reason: string) => JSON.stringify({ status: "blocked", needs, reason });
const go = (next: string, task = "ok") => JSON.stringify({ next, task });
const COLLECT = done({ performance: "1.8", period: "décembre" });
const ANALYSE = done({ drivers: ["actions européennes"] });
const WRITE = done({ comment: "Le fonds gagne 1,8 % en décembre." });

function recorder(script: string[]) {
  const inner = simulated(script);
  const seen: Message[][] = [];
  const engine: Engine = async (system, messages) => (seen.push([...messages]), inner(system, messages));
  return { engine, seen };
}
const engines = (c = [COLLECT], a = [ANALYSE], w = [WRITE]) => ({ collector: simulated(c), analyst: simulated(a), writer: simulated(w) });

test("the team finishes, and costs more calls than the fixed pipeline", async () => {
  const supervisor = simulated([go("collector"), go("analyst"), go("writer"), go("FINISH")]);
  const r = await runTeam("?", supervisor, makeTeam(engines()), "writer");
  assert.equal(r.stopped, "finished");
  assert.deepEqual(r.notebook.map((n) => n.agent), ["collector", "analyst", "writer"]);
  assert.deepEqual(r.answer, { comment: "Le fonds gagne 1,8 % en décembre." });
  assert.equal(r.usage.calls, 7); // 4 supervisor calls and 3 specialist calls
  const p = await runPipeline("?", ["collector", "analyst", "writer"], makeTeam(engines()));
  assert.equal(p.usage.calls, 3);
  assert.deepEqual(p.done.writer, { comment: "Le fonds gagne 1,8 % en décembre." });
  await assert.rejects(runPipeline("?", ["collector", "analyst"], makeTeam(engines([blocked("analyst", "?")]))), TeamError);
});

test("inputs: each specialist gets only what it needs, the supervisor only a short cut, missing inputs cost no call", async () => {
  const analyst = recorder([ANALYSE]);
  const collector = recorder([COLLECT]);
  const supervisor = recorder([go("collector"), go("analyst"), go("writer"), go("FINISH")]);
  const team = makeTeam({ collector: collector.engine, analyst: analyst.engine, writer: simulated([WRITE]) });
  await runTeam("?", supervisor.engine, team, "writer");
  assert.match(collector.seen[0][0].content, /Résultats reçus : \{\}/);
  assert.match(analyst.seen[0][0].content, /"collector":\{"performance":"1.8"/);
  assert.doesNotMatch(analyst.seen[0][0].content, /writer/);
  assert.match(supervisor.seen[1][0].content, /\[collector\] terminé ; résultat : \{"performance":"1.8","period":"décembre"\}/);

  const long = done({ performance: "1.8", period: "x".repeat(500) });
  const second = recorder([go("collector"), go("FINISH")]);
  await runTeam("?", second.engine, makeTeam(engines([long])), "writer");
  assert.match(second.seen[1][0].content, /…/);
  assert.doesNotMatch(second.seen[1][0].content, /x{200}/);

  const idle = recorder([]);
  const lonely = makeTeam({ collector: simulated([]), analyst: idle.engine, writer: simulated([]) });
  const r = await runTeam("?", simulated([go("analyst"), go("FINISH")]), lonely, "writer");
  assert.equal(r.notebook[0].status, "blocked");
  assert.equal(idle.seen.length, 0);
});

test("numbers: thousands separators, a number outside the facts is refused then redone, early FINISH is incomplete", async () => {
  const facts = { collector: { performance: "1800" } };
  for (const space of [" ", "\u00a0", "\u202f", "\u2009"]) {
    assert.deepEqual(numbersOutsideFacts(`Le fonds gagne 1${space}800 points.`, facts), [], `U+${space.charCodeAt(0).toString(16)}`);
  }
  assert.deepEqual(numbersOutsideFacts(`Le fonds gagne ${(1800).toLocaleString("fr-FR")} points.`, facts), []);
  assert.equal(numbersOutsideFacts("Le fonds gagne 1\u202f900 points.", facts).length, 1);

  const invented = done({ comment: "Le fonds gagne 2,5 % en décembre." });
  const supervisor = simulated([go("collector"), go("analyst"), go("writer"), go("writer"), go("FINISH")]);
  const r = await runTeam("?", supervisor, makeTeam(engines([COLLECT], [ANALYSE], [invented, WRITE])), "writer");
  assert.deepEqual(r.notebook.map((n) => n.status), ["done", "done", "rejected", "done"]);
  assert.match(r.notebook[2].note, /2,5/);
  assert.equal(r.stopped, "finished");
  const early = await runTeam("?", simulated([go("collector"), go("FINISH")]), makeTeam(engines()), "writer");
  assert.equal(early.stopped, "incomplete");
});

test("errors name the culprit: unknown specialist, unreadable supervisor, broken contract", async () => {
  await assert.rejects(runTeam("?", simulated([go("juriste")]), makeTeam(engines()), "writer"), (e: unknown) => e instanceof TeamError && /spécialiste inconnu : juriste/.test(e.message));
  await assert.rejects(runTeam("?", simulated(["je réfléchis"]), makeTeam(engines()), "writer"), /superviseur/);
  const bad = done({ performance: "beaucoup", period: "décembre" });
  await assert.rejects(
    runTeam("?", simulated([go("collector")]), makeTeam(engines([bad])), "writer"),
    (e: unknown) => e instanceof TeamError && /^collector : /.test(e.message) && /performance/.test(e.message),
  );
  await assert.rejects(runTeam("?", simulated([go("collector")]), makeTeam(engines(["Voici les chiffres."])), "writer"), /collector : /);
});

// Two agents that send the task back to each other.
function loopingTeam() {
  const team = makeTeam({
    collector: simulated([COLLECT]),
    analyst: simulated(Array(8).fill(blocked("writer", "il me faut un plan"))),
    writer: simulated(Array(8).fill(blocked("analyst", "il me faut l'analyse"))),
  });
  team.writer.inputs = ["collector"];
  const decisions = [go("collector"), ...Array.from({ length: 7 }, (_, i) => go(i % 2 === 0 ? "writer" : "analyst"))];
  return { team, decisions };
}

test("the loop guard stops the ping-pong; without it only the limits do", async () => {
  const { team, decisions } = loopingTeam();
  const r = await runTeam("?", simulated(decisions), team, "writer");
  assert.equal(r.stopped, "loop");
  assert.equal(r.notebook.length, 4); // collector, writer, analyst, writer again
  const bare = loopingTeam();
  const unguarded = await runTeam("?", simulated(bare.decisions), bare.team, "writer", { loopGuard: false });
  assert.equal(unguarded.stopped, "max_steps");
  assert.equal(unguarded.notebook.length, 8);
});

test("the budgets of calls and of characters stop the team", async () => {
  const a = loopingTeam();
  const calls = await runTeam("?", simulated(a.decisions), a.team, "writer", { loopGuard: false, budget: { ...defaultBudget, maxCalls: 6 } });
  assert.equal(calls.stopped, "budget");
  assert.equal(calls.usage.calls, 6);
  const b = loopingTeam();
  const chars = await runTeam("?", simulated(b.decisions), b.team, "writer", { loopGuard: false, budget: { ...defaultBudget, maxChars: 3000 } });
  assert.equal(chars.stopped, "budget");
  assert.ok(chars.usage.chars <= 3000);
});
