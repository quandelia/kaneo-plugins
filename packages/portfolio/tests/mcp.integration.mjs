import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { account, api } from "../../../tests/instance.mjs";

/*
 * Exercise the shipped stdio command with keys issued by the test instance.
 */
async function connect(t, user) {
  const { key, id } = await user.send("/auth/api-key/create", "POST", {
    name: "Portfolio test",
  });
  const client = new Client({ name: "portfolio-test", version: "1" });
  t.after(() => client.close());
  const entry = fileURLToPath(new URL("../dist/mcp/index.js", import.meta.url));
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [entry, "mcp"],
      env: { KANEO_API_URL: api, KANEO_API_KEY: key },
    }),
  );
  async function call(name, args, expectedError) {
    const response = await client.callTool({ name, arguments: args });
    const text = response.content[0].text;
    if (expectedError) {
      assert.equal(response.isError, true, name);
      assert.match(text, expectedError, name);
      return;
    }
    assert.ok(!response.isError, text);
    return JSON.parse(text);
  }
  return { call, id };
}

const cell = { status: "Done", summary: "Preview", details: "**Ready**" };
const doc = { markdown: "# Launch\n\nFirst preview" };

/*
 * Each test gets a fresh connection and key. Use Kaneo's native project
 * tool so the plugin and the host must agree on the caller's project IDs.
 */
async function setup(t) {
  const owner = await account("portfolio");
  const { call, id } = await connect(t, owner);
  const workspace = await owner.createWorkspace();
  const workspaceId = workspace.id;
  const project = (slug) =>
    call("create_project", { name: slug, icon: "Layout", workspaceId, slug });
  const first = await project("ONE");
  const second = await project("TWO");
  const target = { workspaceId, projectId: first.id };
  const path = `${workspace.base}/projects/${first.id}`;
  await workspace.enable(true);
  const topics = await call("update_portfolio_topics", {
    workspaceId,
    previous: [],
    topics: [
      { name: "Milestone", group: "Focus", hidden: false },
      { name: "Launch", hidden: false },
    ],
  });
  return {
    owner,
    call,
    keyId: id,
    workspace,
    first,
    second,
    target,
    path,
    topics,
  };
}

test("native and Portfolio tools share the same identity and workspace", async (t) => {
  const { owner, call, workspace, first, second, topics } = await setup(t);
  const workspaceId = workspace.id;
  assert.equal((await call("whoami", {})).email, owner.email);
  const workspaces = await call("list_workspaces", {});
  assert.ok(workspaces.some((w) => w.id === workspaceId));
  assert.equal((await call("get_project", { id: first.id })).id, first.id);
  const data = await call("get_portfolio", { workspaceId });
  assert.deepEqual(data.topics, topics);
  assert.deepEqual(await owner.send(workspace.base + "/columns"), topics);
  assert.deepEqual(
    data.projects.map((p) => p.id).sort(),
    [first.id, second.id].sort(),
  );
  await workspace.enable(false);
  await call("get_portfolio", { workspaceId }, /Kaneo 404\b/);
  assert.equal((await call("get_project", { id: first.id })).id, first.id);
});

test("native task reads and edits survive Portfolio writes, errors and disablement", async (t) => {
  const { call, workspace, target, topics } = await setup(t);
  const task = await call("create_task", {
    projectId: target.projectId,
    title: "Native task",
    description: "Keep me",
    priority: "low",
    status: "to-do",
  });
  const ref = { taskId: task.id };
  const before = await call("get_task", ref);
  await call("update_project_overview", { ...target, ...doc });
  await call("update_portfolio_cell", {
    ...target,
    topicId: topics[0].id,
    ...cell,
  });
  await call(
    "update_portfolio_topics",
    { workspaceId: workspace.id, previous: [], topics },
    /Kaneo 409\b/,
  );
  assert.deepEqual(await call("get_task", ref), before);
  await workspace.enable(false);
  await call("update_task", { ...ref, status: "in-progress" });
  const after = await call("get_task", ref);
  assert.equal(after.status, "in-progress");
  assert.equal(after.description, "Keep me");
  await workspace.enable(true);
  assert.deepEqual(await call("get_project_overview", target), doc);
});

test("MCP pages include every project exactly once and project filters work across pages", async (t) => {
  const { call, workspace, owner, first, second } = await setup(t);
  const workspaceId = workspace.id;
  const ids = [first.id, second.id];
  for (const slug of [
    "AAA",
    "BBB",
    "CCC",
    "DDD",
    "EEE",
    "FFF",
    "GGG",
    "HHH",
    "III",
    "JJJ",
    "KKK",
  ]) {
    const project = await owner.send("/project", "POST", {
      workspaceId,
      name: slug,
      icon: "Layout",
      slug,
    });
    ids.push(project.id);
  }
  const start = await call("get_portfolio", { workspaceId });
  assert.deepEqual(start.pagination, {
    page: 1,
    totalPages: 2,
    totalProjects: 13,
  });
  assert.equal(start.projects.length, 12);
  const last = await call("get_portfolio", { workspaceId, page: 2 });
  assert.equal(last.projects.length, 1);
  const all = [...start.projects, ...last.projects].map((p) => p.id);
  assert.deepEqual(all.sort(), ids.sort());
  const projectId = last.projects[0].id;
  const filtered = await call("get_portfolio", { workspaceId, projectId });
  assert.deepEqual(filtered.projects, last.projects);
});

/*
 * Cell and document writes
 */
test("concurrent MCP cell edits preserve omitted fields and allow explicit clears", async (t) => {
  const { owner, call, target, path, topics } = await setup(t);
  const topicId = topics[0].id;
  const update = (changes) =>
    call("update_portfolio_cell", { ...target, topicId, ...changes });
  assert.deepEqual(await update({ summary: cell.summary }), {
    summary: cell.summary,
    status: "No status",
    details: "",
  });
  // Both edits start from the same cell. Neither may replace the other's field.
  await Promise.all([
    update({ details: cell.details }),
    update({ status: cell.status }),
  ]);
  assert.deepEqual(await owner.send(path + "/cells"), { [topicId]: cell });
  const data = await call("get_portfolio", target);
  assert.equal(data.projects.length, 1);
  assert.equal(data.projects[0].id, target.projectId);
  assert.deepEqual(data.projects[0].cells, { [topicId]: cell });
  const cleared = { ...cell, details: "" };
  assert.deepEqual(await update({ details: "" }), cleared);
  assert.deepEqual(await owner.send(path + "/cells"), { [topicId]: cleared });
});

test("MCP replaces and clears the overview without editing Kaneo's description", async (t) => {
  const { owner, call, target, path, first } = await setup(t);
  for (const payload of [doc, { markdown: "" }]) {
    await call("update_project_overview", { ...target, ...payload });
    assert.deepEqual(await owner.send(path + "/overview"), payload);
    assert.deepEqual(await call("get_project_overview", target), payload);
    assert.equal(
      (await owner.send("/project/" + first.id)).description,
      first.description,
    );
  }
});

test("MCP topic changes keep cells and reject stale edits", async (t) => {
  const { owner, call, target, path, topics } = await setup(t);
  const { workspaceId } = target;
  const topicId = topics[0].id;
  await owner.send(path + "/cells/" + topicId, "PUT", cell);
  const next = [
    topics[1],
    { ...topics[0], name: "Release", group: "Delivery", hidden: true },
  ];
  const edit = { workspaceId, previous: topics, topics: next };
  assert.deepEqual(await call("update_portfolio_topics", edit), next);
  await call("update_portfolio_topics", edit, /Kaneo 409\b/);
  await call(
    "update_portfolio_cell",
    { ...target, topicId, summary: "Hidden" },
    /Kaneo 409\b/,
  );
  assert.deepEqual((await call("get_portfolio", target)).topics, next);
  await call("update_portfolio_topics", {
    workspaceId,
    previous: next,
    topics,
  });
  assert.deepEqual(await owner.send(path + "/cells"), { [topicId]: cell });
});

/*
 * Access checks apply on every call, including an already-open connection.
 */
test("MCP viewers can only read selected projects and cannot edit", async (t) => {
  const { owner, second, target, path, topics } = await setup(t);
  const { workspaceId, projectId } = target;
  const topicId = topics[0].id;
  await owner.send(path + "/overview", "PUT", doc);
  await owner.send(path + "/cells/" + topicId, "PUT", cell);
  const viewer = await owner.addMember(workspaceId, projectId);
  const { call } = await connect(t, viewer);
  const data = await call("get_portfolio", { workspaceId });
  assert.deepEqual(
    data.projects.map((p) => p.id),
    [projectId],
  );
  assert.deepEqual(data.projects[0].cells, { [topicId]: cell });
  assert.deepEqual(await call("get_project_overview", target), doc);
  await call(
    "get_project_overview",
    { workspaceId, projectId: second.id },
    /Kaneo 403\b/,
  );
  await call(
    "update_portfolio_cell",
    { ...target, topicId, details: "" },
    /Kaneo 403\b/,
  );
  await call(
    "update_project_overview",
    { ...target, markdown: "" },
    /Kaneo 403\b/,
  );
  await call(
    "update_portfolio_topics",
    { workspaceId, previous: topics, topics: [...topics].reverse() },
    /Kaneo 403\b/,
  );
  assert.deepEqual((await call("get_portfolio", target)).topics, topics);
  assert.deepEqual(await owner.send(path + "/overview"), doc);
  assert.deepEqual(await owner.send(path + "/cells"), { [topicId]: cell });
});

test("MCP writes keep a project label but deleted data stays out of MCP", async (t) => {
  const { owner, call, workspace, target, first } = await setup(t);
  await call("update_project_overview", { ...target, ...doc });
  await owner.send("/project/" + first.id, "DELETE");
  assert.deepEqual((await call("get_portfolio", target)).projects, []);
  await call("get_project_overview", target, /Kaneo 404\b/);
  await call("update_project_overview", { ...target, ...doc }, /Kaneo 404\b/);
  const path = workspace.base + "/retained";
  assert.deepEqual(await owner.send(path), [
    { id: first.id, name: first.name, slug: first.slug, deleted: true },
  ]);
  assert.deepEqual(await owner.send(path + "/" + first.id + "/overview"), doc);
});

test("revoking a key blocks reads and writes on the open MCP connection", async (t) => {
  const { owner, call, keyId, target, path } = await setup(t);
  await owner.send(path + "/overview", "PUT", doc);
  assert.deepEqual(await call("get_project_overview", target), doc);
  await owner.send("/auth/api-key/delete", "POST", { keyId });
  await call(
    "get_portfolio",
    { workspaceId: target.workspaceId },
    /Kaneo 401\b/,
  );
  await call(
    "update_project_overview",
    { ...target, markdown: "" },
    /Kaneo 401\b/,
  );
  assert.deepEqual(await owner.send(path + "/overview"), doc);
});
