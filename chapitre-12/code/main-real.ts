import { chooseEngine } from "./engine.ts";
import { makeTeam } from "./roster.ts";
import { runTeam } from "./team.ts";

// Same team and same checks as main-team.ts, but the supervisor and the three specialists are the engine chosen by ENGINE
// (a real model with ENGINE=subscription). Each role is a separate call: no shared memory, only what runTeam passes.
const team = makeTeam({ collector: chooseEngine(), analyst: chooseEngine(), writer: chooseEngine() });
// The goal is given as an argument: by default no figure is provided (the collector has no data source in this chapter).
const goal = process.argv[2] ?? "Commentaire de performance de décembre";
console.log("objectif :", goal);
const r = await runTeam(goal, chooseEngine(), team, "writer", { log: console.log });
console.log("arrêt :", r.stopped, "|", r.usage);
console.log("carnet :");
r.notebook.forEach((n, i) => console.log(`  ${i + 1}. ${n.agent} [${n.status}] ${n.note}${n.summary ? " ; " + n.summary : ""}`));
console.log("réponse :", r.answer);
