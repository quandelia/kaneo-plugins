import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { createMcpServer } from "@kaneo/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerPortfolioTools } from "../src/mcp/tools.js";

async function setup(t: TestContext) {
  const server = createMcpServer();
  const client = new Client({ name: "test", version: "1" });
  const [serverTransport, clientTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(() => client.close());
  const original = (await client.listTools()).tools;
  const request = t.mock.fn(async () => {
    throw new Error("Unexpected HTTP request");
  });
  registerPortfolioTools(server, request);
  return { client, original, request };
}

test("Portfolio adds five tools without changing Kaneo's tools or schemas", async (t) => {
  const { client, original, request } = await setup(t);
  const { tools } = await client.listTools();
  const native = new Set(original.map((tool) => tool.name));
  assert.deepEqual(
    tools.filter((tool) => native.has(tool.name)),
    original,
  );
  const added = tools
    .map((tool) => tool.name)
    .filter((name) => !native.has(name));
  assert.deepEqual(added.sort(), [
    "get_portfolio",
    "get_project_overview",
    "update_portfolio_cell",
    "update_portfolio_topics",
    "update_project_overview",
  ]);
  assert.equal(request.mock.callCount(), 0);
});

test("invalid inputs and empty cell edits fail before any HTTP request", async (t) => {
  const { client, request } = await setup(t);
  const project = { workspaceId: "test", projectId: "sample" };
  const cell = { ...project, topicId: randomUUID() };
  for (const [name, args] of [
    ["get_portfolio", { workspaceId: "a/b" }],
    ["get_portfolio", { workspaceId: "test", page: 0 }],
    ["update_portfolio_cell", cell],
    ["update_portfolio_cell", { ...cell, status: "invalid" }],
    ["update_portfolio_cell", { ...cell, summary: "x".repeat(161) }],
    ["update_portfolio_topics", { workspaceId: "test", topics: [] }],
    ["update_project_overview", { ...project, markdown: "x".repeat(20_001) }],
  ] as const) {
    const response = await client.callTool({ name, arguments: args });
    const label = `${name}(${Object.keys(args).join(", ")})`;
    assert.equal(request.mock.callCount(), 0, label);
    assert.equal(response.isError, true, label);
  }
});
