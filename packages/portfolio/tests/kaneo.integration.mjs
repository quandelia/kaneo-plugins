import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { account, api } from "../../../tests/instance.mjs";

const topic = { id: randomUUID(), name: "Product", hidden: false };
const cell = { status: "On track", summary: "Ready", details: "**Reviewed**" };
const note = { markdown: "x".repeat(20_000) };

/*
 * Each scenario owns its workspace. Changes to topics, permissions or
 * project locations cannot affect another test, even when a write fails.
 */
async function setup() {
  const owner = await account("portfolio");
  const { send } = owner;
  const workspace = await owner.createWorkspace();
  const createProject = (slug) =>
    send("/project", "POST", {
      name: slug,
      icon: "Layout",
      workspaceId: workspace.id,
      slug,
    });
  const { id } = await createProject("ONE");
  const project = await send("/project/" + id);
  const path = `${workspace.base}/projects/${project.id}`;
  const columns = workspace.base + "/columns";
  const cells = path + "/cells";
  const update = cells + "/" + topic.id;
  const overview = path + "/overview";
  await workspace.enable(true);
  await send(columns, "PUT", { previous: [], columns: [topic] });
  await send(update, "PUT", cell);
  await send(overview, "PUT", note);
  return {
    ...owner,
    workspace,
    project,
    createProject,
    columns,
    cells,
    update,
    overview,
  };
}

/*
 * Workspace and project access
 */
test("writes stay within the project and its actual workspace", async () => {
  const owner = await setup();
  const { send, workspace, project, createProject, cells, overview } = owner;
  const other = await owner.createWorkspace();
  await other.enable(true);
  const second = await createProject("TWO");
  const wrong = `${other.base}/projects/${project.id}`;
  await send(wrong + "/overview", "GET", undefined, 404);
  await send(wrong + "/overview", "PUT", { markdown: "" }, 404);
  await send(wrong + "/cells", "GET", undefined, 404);
  await send(wrong + "/cells/" + topic.id, "PUT", { summary: "" }, 404);

  assert.deepEqual(await send(overview), note);
  assert.deepEqual(await send(cells), { [topic.id]: cell });
  assert.deepEqual(await send(other.base + "/columns"), []);
  assert.deepEqual(
    await send(`${workspace.base}/projects/${second.id}/cells`),
    {},
  );
  assert.deepEqual(await send("/project/" + project.id), project);
});

test("HTTP viewers can only read selected projects and cannot edit", async () => {
  const owner = await setup();
  const { workspace, project, columns, cells, update, overview } = owner;
  const second = await owner.createProject("TWO");
  const other = await owner.createWorkspace();
  await other.enable(true);
  const restricted = `${workspace.base}/projects/${second.id}`;
  assert.equal((await fetch(api + overview)).status, 401);
  const viewer = await owner.addMember(workspace.id, project.id);
  assert.deepEqual(await viewer.send(overview), note);
  assert.deepEqual(await viewer.send(cells), { [topic.id]: cell });
  await viewer.send(overview, "PUT", { markdown: "" }, 403);
  await viewer.send(update, "PUT", { summary: "" }, 403);
  await viewer.send(
    columns,
    "PUT",
    { previous: [topic], columns: [{ ...topic, hidden: true }] },
    403,
  );
  await viewer.send(restricted + "/cells", "GET", undefined, 403);
  await viewer.send(restricted + "/overview", "GET", undefined, 403);
  await viewer.send(other.base + "/columns", "GET", undefined, 404);
  assert.deepEqual(await owner.send(columns), [topic]);
  assert.deepEqual(await owner.send(cells), { [topic.id]: cell });
  assert.deepEqual(await owner.send(overview), note);
});

/*
 * Invalid input and conflicting changes
 */
test("valid limits fit, oversized requests leave the saved data intact", async () => {
  const { send, columns, cells, update, overview } = await setup();
  const full = {
    ...cell,
    summary: "x".repeat(160),
    details: "文".repeat(6_000),
  };
  await send(update, "PUT", full);
  const topics = [
    topic,
    ...Array.from({ length: 63 }, (_, i) => ({
      id: randomUUID(),
      name: String(i).padStart(60, "文"),
      group: "文".repeat(36),
      hidden: true,
    })),
  ];
  await send(columns, "PUT", { previous: [topic], columns: topics });
  const extra = { ...topic, id: randomUUID(), name: "Extra" };
  await send(
    columns,
    "PUT",
    { previous: topics, columns: [...topics, extra] },
    400,
  );
  await send(overview, "PUT", { markdown: "x".repeat(128 * 1024) }, 413);
  assert.deepEqual(await send(overview), note);
  assert.deepEqual(await send(cells), { [topic.id]: full });
  assert.deepEqual(await send(columns), topics);
});

test("clearing the last field removes a cell but preserves notes-only and status-only updates", async () => {
  const { send, update, cells, overview } = await setup();
  await send(update, "PUT", { status: "No status", summary: "" });
  assert.equal((await send(cells))[topic.id].details, cell.details);
  await send(update, "PUT", { details: "", status: "Done" });
  assert.equal((await send(cells))[topic.id].status, "Done");
  await send(update, "PUT", { status: "No status" });
  assert.deepEqual(await send(cells), {});
  await send(overview, "PUT", { markdown: "   " });
  assert.deepEqual(await send(overview), { markdown: "" });
});

test("invalid cells and overviews leave saved content intact", async () => {
  const { send, cells, update, overview } = await setup();
  for (const markdown of [note.markdown + "y", "a\0b", "\ud800"]) {
    await send(overview, "PUT", { markdown }, 400);
  }
  for (const changes of [
    {},
    { status: "invalid" },
    { details: "a\0b" },
    { summary: "a\nb" },
    { summary: "x".repeat(161) },
    { details: "x".repeat(6_001) },
    { summary: "Valid", unknown: true },
  ]) {
    await send(update, "PUT", changes, 400);
  }
  await send(cells + "/" + randomUUID(), "PUT", cell, 409);
  assert.deepEqual(await send(overview), note);
  assert.deepEqual(await send(cells), { [topic.id]: cell });
});

test("topic edits reject removals, duplicate names and reused IDs", async () => {
  const { send, columns } = await setup();
  const duplicate = { ...topic, id: randomUUID(), name: " product " };
  const reused = { ...topic, name: "Another topic" };
  for (const next of [[], [topic, duplicate], [topic, reused]]) {
    await send(columns, "PUT", { previous: [topic], columns: next }, 400);
  }
  assert.deepEqual(await send(columns), [topic]);
});

test("only one simultaneous edit can save the same topic revision", async () => {
  const { request, send, columns } = await setup();
  const edits = ["Launch", "Design"].map((group) => ({ ...topic, group }));
  const results = await Promise.all(
    edits.map((edit) =>
      request(columns, "PUT", { previous: [topic], columns: [edit] }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = edits[results.findIndex((r) => r.ok)];
  assert.deepEqual(await send(columns), [winner]);
});

test("group changes keep cells and reject stale or invalid edits", async () => {
  const { send, columns, cells } = await setup();
  const grouped = { ...topic, group: "Priorities" };
  await send(columns, "PUT", { previous: [topic], columns: [grouped] });
  await send(columns, "PUT", { previous: [topic], columns: [topic] }, 409);
  for (const group of ["", "  ", "x".repeat(37), "a\nb", "a\0b"]) {
    await send(
      columns,
      "PUT",
      { previous: [grouped], columns: [{ ...topic, group }] },
      400,
    );
  }
  assert.deepEqual(await send(columns), [grouped]);
  assert.deepEqual(await send(cells), { [topic.id]: cell });
});

test("hiding a topic blocks edits and restoring it keeps its notes", async () => {
  const { send, columns, update, cells } = await setup();
  const hidden = { ...topic, hidden: true };
  await send(columns, "PUT", { previous: [topic], columns: [hidden] });
  await send(update, "PUT", { details: "" }, 409);
  await send(columns, "PUT", { previous: [hidden], columns: [topic] });
  assert.deepEqual(await send(cells), { [topic.id]: cell });
});

/*
 * Manually removing records after a native project deletion
 */
test("the owner can review and purge deleted data without touching other projects or topics", async () => {
  const {
    send,
    workspace,
    project,
    cells,
    update,
    overview,
    columns,
    createProject,
  } = await setup();
  const list = workspace.base + "/retained";
  const deleted = list + "/" + project.id;
  const second = await createProject("TWO");
  const other = workspace.base + "/projects/" + second.id + "/overview";
  await send(other, "PUT", { markdown: "Leave this alone" });
  const hidden = { ...topic, hidden: true };
  await send(columns, "PUT", { previous: [topic], columns: [hidden] });
  await send("/project/" + project.id, "DELETE");
  assert.deepEqual(await send(list), [
    { id: project.id, name: project.name, slug: project.slug, deleted: true },
  ]);
  assert.deepEqual(await send(deleted + "/cells"), { [topic.id]: cell });
  assert.deepEqual(await send(deleted + "/overview"), note);
  await send(update, "PUT", cell, 404);
  await send(overview, "PUT", note, 404);
  await send(cells, "GET", undefined, 404);
  await send(deleted + "/overview", "PUT", note, 404);
  await send(deleted, "DELETE");
  assert.deepEqual(await send(list), []);
  await send(deleted + "/cells", "GET", undefined, 404);
  await send(deleted + "/overview", "GET", undefined, 404);
  await send(deleted, "DELETE", undefined, 409);
  assert.deepEqual(await send(columns), [hidden]);
  assert.deepEqual(await send(other), { markdown: "Leave this alone" });
});

test("active and archived projects cannot be purged through the owner routes", async () => {
  const { send, workspace, project, cells, overview } = await setup();
  const list = workspace.base + "/retained";
  const path = list + "/" + project.id;
  for (const archived of [false, true]) {
    if (archived) await send("/project/" + project.id + "/archive", "PUT");
    assert.deepEqual(await send(list), []);
    await send(path + "/cells", "GET", undefined, 404);
    await send(path + "/overview", "GET", undefined, 404);
    await send(path, "DELETE", undefined, 409);
  }
  await send("/project/" + project.id + "/unarchive", "PUT");
  assert.deepEqual(await send(cells), { [topic.id]: cell });
  assert.deepEqual(await send(overview), note);
});

test("retained records are owner-only even for direct requests", async () => {
  const {
    send,
    workspace,
    project,
    createProject,
    createWorkspace,
    addMember,
  } = await setup();
  const second = await createProject("TWO");
  const viewer = await addMember(workspace.id, second.id);
  const other = await createWorkspace();
  await other.enable(true);
  const list = workspace.base + "/retained";
  const path = list + "/" + project.id;
  await send("/project/" + project.id, "DELETE");
  assert.equal((await fetch(api + list)).status, 401);
  await viewer.send(list, "GET", undefined, 403);
  await viewer.send(path + "/cells", "GET", undefined, 403);
  await viewer.send(path + "/overview", "GET", undefined, 403);
  await viewer.send(path, "DELETE", undefined, 403);
  await send(other.base + "/retained/" + project.id, "DELETE", undefined, 409);
  await workspace.enable(false);
  await send(path, "DELETE", undefined, 404);
  await workspace.enable(true);
  assert.deepEqual(await send(path + "/overview"), note);
});

test("a custom role with workspace deletion permission is still not the owner", async () => {
  const { send, workspace, project, createProject, addMember } = await setup();
  await send("/auth/organization/create-role", "POST", {
    organizationId: workspace.id,
    role: "manager",
    permission: { workspace: ["read", "delete"], project: ["read", "delete"] },
  });
  const other = await createProject("TWO");
  const manager = await addMember(workspace.id, other.id, "manager");
  const rights = await manager.send(`/workspace/${workspace.id}/capabilities`);
  assert.equal(rights.deleteWorkspace, true);
  const list = workspace.base + "/retained";
  const path = list + "/" + project.id;
  await send("/project/" + project.id, "DELETE");
  await manager.send(list, "GET", undefined, 403);
  await manager.send(path + "/cells", "GET", undefined, 403);
  await manager.send(path + "/overview", "GET", undefined, 403);
  await manager.send(path, "DELETE", undefined, 403);
  assert.deepEqual(await send(path + "/overview"), note);
});

test("cleanup requires a signed-in owner even when a key belongs to one", async () => {
  const { send, workspace, project } = await setup();
  const { key } = await send("/auth/api-key/create", "POST", {
    name: "Portfolio test",
  });
  await send("/project/" + project.id, "DELETE");
  const path = workspace.base + "/retained/" + project.id;
  const headers = { Authorization: `Bearer ${key}` };
  assert.equal(
    (await fetch(api + path + "/overview", { headers })).status,
    403,
  );
  assert.equal(
    (await fetch(api + path, { method: "DELETE", headers })).status,
    403,
  );
  assert.deepEqual(await send(path + "/overview"), note);
});

test("cleared records do not leave an empty deleted column", async () => {
  const { send, workspace, project, update, overview } = await setup();
  await send(update, "PUT", { status: "No status", summary: "", details: "" });
  await send(overview, "PUT", { markdown: "" });
  await send("/project/" + project.id, "DELETE");
  assert.deepEqual(await send(workspace.base + "/retained"), []);
});

/*
 * Plugin lifecycle
 */
test("disabling Portfolio blocks access without deleting records", async () => {
  const { send, workspace, cells, overview } = await setup();
  await workspace.enable(false);
  await send(cells, "GET", undefined, 404);
  await send(overview, "PUT", { markdown: "" }, 404);
  await workspace.enable(true);
  assert.deepEqual(await send(cells), { [topic.id]: cell });
  assert.deepEqual(await send(overview), note);
});

test("moving a project carries its grouped cells and overview", async () => {
  const { createWorkspace, send, project, columns, overview, workspace } =
    await setup();
  const destination = await createWorkspace();
  await destination.enable(true);
  const grouped = { ...topic, group: "Product" };
  await send(columns, "PUT", { previous: [topic], columns: [grouped] });
  await send("/project/" + project.id + "/move", "PUT", {
    workspaceId: destination.id,
  });

  // Kaneo returns before the project.moved listener has finished copying cells.
  const moved = `${destination.base}/projects/${project.id}`;
  const deadline = Date.now() + 5_000;
  while (!Object.keys(await send(moved + "/cells")).length) {
    if (Date.now() >= deadline)
      assert.fail("Timed out waiting for the moved project’s cells");
    await wait(100);
  }
  const topics = await send(destination.base + "/columns");
  assert.equal(topics.length, 1);
  const [target] = topics;
  assert.notEqual(target.id, topic.id);
  assert.deepEqual(target, { ...grouped, id: target.id });
  assert.deepEqual(await send(moved + "/cells"), { [target.id]: cell });
  assert.deepEqual(await send(moved + "/overview"), note);
  assert.deepEqual(await send(columns), [grouped]);
  await send(overview, "GET", undefined, 404);
  assert.deepEqual(await send(workspace.base + "/retained"), []);
  await send(
    workspace.base + "/retained/" + project.id,
    "DELETE",
    undefined,
    409,
  );
  assert.deepEqual(await send(destination.base + "/retained"), []);
  await send("/project/" + project.id, "DELETE");
  assert.deepEqual(
    await send(destination.base + "/retained/" + project.id + "/overview"),
    note,
  );
});
