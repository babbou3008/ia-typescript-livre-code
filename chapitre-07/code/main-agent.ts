import { chooseEngine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";

// Simulation by default; ENGINE=ollama (or api, subscription) runs the same question with a real model.
const engine = chooseEngine([
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}',
  '{"type":"tool","name":"multiply","args":{"a":"10","b":"61.42"}}',
  '{"type":"answer","text":"Vos 10 titres valent 614,20 €."}',
]);
console.log(await agent("Combien valent 10 titres FR0000120271 ?", engine, tools, { log: console.log }));
