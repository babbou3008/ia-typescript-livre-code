import { chooseEngine } from "./engine.ts";
import { agent } from "./agent.ts";
import { tools } from "./tools.ts";

// The model makes three mistakes in a row, then asks for an order that nobody approves.
const engine = chooseEngine([
  '{"type":"tool","name":"get_prix","args":{"isin":"FR0000120271"}}',        // unknown tool
  '{"type":"tool","name":"multiply","args":{"a":"dix","b":"61.42"}}',        // arguments of the wrong kind
  'Je vais chercher le cours.',                                              // not even JSON
  '{"type":"tool","name":"send_order","args":{"isin":"FR0000120271","quantity":10}}',
  '{"type":"answer","text":"Je n\'ai pas passé l\'ordre : il n\'a pas été validé."}',
]);
const approve = async (name: string, args: unknown) => {
  console.log(`  validation demandée : ${name} ${JSON.stringify(args)} -> refusée`);
  return false;
};
console.log(await agent("Achète 10 titres FR0000120271.", engine, tools, { approve, log: console.log, maxTurns: 6 }));
