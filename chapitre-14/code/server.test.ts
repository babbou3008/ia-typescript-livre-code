import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createPriceServer } from "./server.ts";
import { createHttpServer } from "./http-server.ts";

// A client connected to a fresh server, in memory.
async function connected(): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createPriceServer().connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}
const textOf = (r: object) => (r as { content: { text: string }[] }).content[0].text;

test("the server exposes one tool, one resource and one prompt", async () => {
  const client = await connected();
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ["get_price"]);
  assert.deepEqual((await client.listResources()).resources.map((r) => r.uri), ["prices://list"]);
  assert.deepEqual((await client.listPrompts()).prompts.map((p) => p.name), ["price-comment"]);
  await client.close();
});

test("the tool is declared read-only", async () => {
  const client = await connected();
  assert.equal((await client.listTools()).tools[0].annotations?.readOnlyHint, true);
  await client.close();
});

test("get_price returns the price as text, not as a float", async () => {
  const client = await connected();
  const r = await client.callTool({ name: "get_price", arguments: { isin: "FR0000120271" } });
  assert.notEqual(r.isError, true);
  assert.deepEqual(JSON.parse(textOf(r)), { isin: "FR0000120271", name: "TotalEnergies", price: "61.42" });
  await client.close();
});

test("an unknown ISIN is a readable error, not a crash", async () => {
  const client = await connected();
  const r = await client.callTool({ name: "get_price", arguments: { isin: "FR0000000000" } });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /ISIN inconnu : FR0000000000/);
  assert.equal((await client.callTool({ name: "get_price", arguments: { isin: "FR0000131104" } })).isError, undefined); // the server is still alive
  await client.close();
});

test("a malformed argument is refused before the handler runs", async () => {
  const client = await connected();
  const r = await client.callTool({ name: "get_price", arguments: { isin: "xyz" } });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /un ISIN a 12 caractères/);
  await client.close();
});

test("the resource lists the ISINs", async () => {
  const client = await connected();
  const { contents } = await client.readResource({ uri: "prices://list" });
  assert.deepEqual((JSON.parse((contents[0] as { text: string }).text) as { isin: string }[]).map((x) => x.isin), ["FR0000120271", "FR0000131104"]);
  await client.close();
});

test("the prompt receives its argument", async () => {
  const client = await connected();
  const { messages } = await client.getPrompt({ name: "price-comment", arguments: { isin: "FR0000131104" } });
  assert.match((messages[0].content as { text: string }).text, /FR0000131104/);
  await client.close();
});

test("a real child process answers over stdio", async () => {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["stdio-server.ts"], stderr: "ignore" }));
  assert.match(textOf(await client.callTool({ name: "get_price", arguments: { isin: "FR0000131104" } })), /58\.10/);
  await client.close();
});

test("HTTP: no token, no answer; with the token, it works", async () => {
  const http = createHttpServer("secret").listen(0, "127.0.0.1");
  await new Promise((resolve) => http.once("listening", resolve));
  const url = new URL(`http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`);
  try {
    assert.equal((await fetch(url, { method: "POST" })).status, 401);
    assert.equal((await fetch(url, { method: "POST", headers: { authorization: "Bearer secre" } })).status, 401); // same prefix, shorter
    assert.equal((await fetch(new URL("/autre", url), { method: "POST" })).status, 404);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: "Bearer secret" } } }));
    assert.equal((await client.listTools()).tools.length, 1);
    await client.close();
  } finally {
    http.close();
  }
});
