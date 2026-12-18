import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createFundsServer } from "./tools.ts";
import { annualFee } from "./funds.ts";

async function connected(comments: string[] = []) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createFundsServer(comments).instance.connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}
const textOf = (r: object) => (r as { content: { text: string }[] }).content[0].text;

test("annualFee is exact", () => {
  assert.equal(annualFee("10000", "1.2"), "120.00");
  assert.equal(annualFee("0.1", "3"), "0.00"); // 0.003, rounded to the cent
  assert.equal(annualFee("333.33", "0.6"), "2.00");
});

test("the in-process server exposes three tools, two of them read-only", async () => {
  const { tools } = await (await connected()).listTools();
  assert.deepEqual(tools.map((t) => [t.name, t.annotations?.readOnlyHint ?? false]), [["get_fee", true], ["compute_fee", true], ["save_comment", false]]);
});

test("compute_fee returns the exact amount", async () => {
  const client = await connected();
  assert.equal(textOf(await client.callTool({ name: "compute_fee", arguments: { amount: "10000", code: "ACT-01" } })), "120.00");
});

test("an unknown fund is a readable error that lists the valid codes", async () => {
  const r = await (await connected()).callTool({ name: "get_fee", arguments: { code: "XXX" } });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /Codes connus : ACT-01, OBL-02/);
});

test("a malformed amount never reaches the handler", async () => {
  const r = await (await connected()).callTool({ name: "compute_fee", arguments: { amount: "dix mille", code: "ACT-01" } });
  assert.equal(r.isError, true);
});

test("save_comment writes only when it is called", async () => {
  const comments: string[] = [];
  const client = await connected(comments);
  assert.deepEqual(comments, []);
  await client.callTool({ name: "save_comment", arguments: { code: "ACT-01", comment: "frais élevés" } });
  assert.deepEqual(comments, ["ACT-01: frais élevés"]);
});
