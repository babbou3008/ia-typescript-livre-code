import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { agent } from "./agent.ts";
import { mcpTools } from "./bridge.ts";
import { chooseEngine } from "./engine.ts";
import { createPriceServer } from "./server.ts";

// Client and server joined in memory: same protocol, no process to start.
const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
await createPriceServer().connect(serverSide);
const client = new Client({ name: "bridge", version: "1.0.0" });
await client.connect(clientSide);

// A simulated model: first it mistypes the ISIN, then it corrects itself after reading the error.
const engine = chooseEngine([
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000000000"}}',
  '{"type":"tool","name":"get_price","args":{"isin":"FR0000120271"}}',
  '{"type":"answer","text":"TotalEnergies cote 61,42 € au 20 novembre 2026."}',
]);

const answer = await agent("Quel est le cours de TotalEnergies ?", engine, await mcpTools(client), { log: console.log });
console.log("réponse :", answer);
await client.close();
