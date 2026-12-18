import { simulated } from "./engine.ts";
import { agent } from "./boucle.ts";

const engine = simulated([
  '{"type":"tool","name":"get_prix","args":{}}',
  '{"type":"tool","name":"get_price","args":{}}',
  '{"type":"answer","text":"Le cours est 61,42 €."}',
]);
console.log(await agent("Cours ?", engine, { get_price: { run: () => "61.42" } }));
