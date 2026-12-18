import { simulated } from "./engine.ts";
import { makeTeam } from "./roster.ts";
import { runPipeline, runTeam } from "./team.ts";

const done = (result: unknown) => JSON.stringify({ status: "done", result });
const scripts = () => ({
  collector: simulated([done({ performance: "1.8", period: "décembre" })]),
  analyst: simulated([done({ drivers: ["actions européennes"] })]),
  writer: simulated([done({ comment: "Le fonds gagne 1,8 % en décembre, porté par les actions européennes." })]),
});

const supervisor = simulated([
  '{"next":"collector","task":"Récupère la performance de décembre"}',
  '{"next":"analyst","task":"Explique la performance"}',
  '{"next":"writer","task":"Rédige deux phrases"}',
  '{"next":"FINISH","task":""}',
]);
const team = await runTeam("Commentaire de performance de décembre", supervisor, makeTeam(scripts()), "writer", { log: console.log });
console.log(team.stopped, "|", team.answer);
console.log("équipe       :", team.usage);

const pipeline = await runPipeline("Commentaire de performance de décembre", ["collector", "analyst", "writer"], makeTeam(scripts()));
console.log("enchaînement :", pipeline.usage);
