import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import { Markdown } from "../src/Markdown.js";
import { MAX_TOPICS } from "../src/portfolio/model.js";
import { moveProject } from "../src/move-project.js";
import { removeProjectData, retainedProjects } from "../src/retained.js";

test("Markdown formats text without raw HTML, script links or external images", () => {
  const text =
    "**Hello** [docs](https://example.org)\n\n<script>alert(1)</script>\n\n[bad](javascript:alert) ![pic](https://example.org/image)";
  const html = renderToStaticMarkup(createElement(Markdown, { text }));
  assert.match(html, /<strong>Hello<\/strong>/);
  assert.match(html, /href="https:\/\/example.org"/);
  assert.doesNotMatch(html, /<script|javascript:|<img|example.org\/image/);
});

/*
 * Use independent stores to exercise the SDK's copy and delete operations.
 */
function storage(records: Record<string, unknown> = {}): PluginStorage {
  return {
    async get<T>(key: string) {
      return structuredClone(records[key]) as T | undefined;
    },
    async set(key, value) {
      records[key] = structuredClone(value);
    },
    async delete(key) {
      delete records[key];
    },
    async list<T>({ prefix = "", limit = 100 } = {}) {
      return Object.entries(records)
        .filter(([key]) => key.startsWith(prefix))
        .slice(0, limit)
        .map(([key, value]) => ({ key, value: value as T, updatedAt: "" }));
    },
  };
}

const original = {
  columns: [{ id: "domain", name: "Domain", hidden: false }],
  "overview:one": "Original",
  "cell:one:domain": { status: "Done", summary: "Ready", details: "" },
};
const pendingMove = {
  ...original,
  "project:one": { name: "one", slug: "", moved: true },
};

/*
 * Retention and manual cleanup
 */
test("existing notes get the last known name, code and exact project ID", async () => {
  const store = storage({ ...original, "overview:one2": "Keep me" });
  const project = { id: "one", name: "Alpha", slug: "ALP" };
  const live = new Map([[project.id, project]]);
  const other = { id: "one2", name: "one2", slug: "", deleted: true };
  assert.deepEqual(await retainedProjects(store, live), [other]);
  project.name = "Renamed";
  await retainedProjects(store, live);
  assert.deepEqual(await retainedProjects(store, new Map()), [
    { ...project, deleted: true },
    other,
  ]);
  await removeProjectData(store, "one");
  assert.equal(await store.get("cell:one:domain"), undefined);
  assert.equal(await store.get("overview:one"), undefined);
  assert.equal(await store.get("overview:one2"), "Keep me");
  assert.deepEqual(await retainedProjects(store, new Map()), [other]);
});

test("indexing spans the SDK's storage list limit", async () => {
  const records = Object.fromEntries(
    Array.from({ length: 1001 }, (_, i) => [
      "overview:p" + String(i).padStart(4, "0"),
      "Update",
    ]),
  );
  const store = storage(records);
  const projects = await retainedProjects(store, new Map());
  assert.equal(new Set(projects.map((p) => p.id)).size, 1001);
  assert.deepEqual(await retainedProjects(store, new Map()), projects);
});

test("an interrupted cleanup can be retried from the same column", async () => {
  const store = storage({ ...original });
  const saved = await retainedProjects(store, new Map());
  const remove = store.delete;
  store.delete = async (key) => {
    if (key === "overview:one") throw new Error("Write failed");
    await remove(key);
  };
  await assert.rejects(removeProjectData(store, "one"), /Write failed/);
  assert.deepEqual(await retainedProjects(store, new Map()), saved);
  store.delete = remove;
  await removeProjectData(store, "one");
  assert.deepEqual(await retainedProjects(store, new Map()), []);
});

/*
 * Project moves
 */
test("a failed move never puts the original notes up for cleanup", async () => {
  const source = storage({
    ...original,
    "project:one": { name: "Alpha", slug: "ALP" },
  });
  const destination = storage({ "overview:one": "Other" });
  await assert.rejects(moveProject(source, destination, "one"), /conflict/);
  assert.deepEqual(await retainedProjects(source, new Map()), []);
  assert.equal(await source.get("overview:one"), "Original");
  await destination.delete("overview:one");
  await moveProject(source, destination, "one");
  assert.deepEqual(await retainedProjects(source, new Map()), []);
  assert.deepEqual(await retainedProjects(destination, new Map()), [
    { id: "one", name: "Alpha", slug: "ALP", deleted: true },
  ]);
});

test("a move reuses the destination topic and leaves unrelated records alone", async () => {
  const unused = { id: "ads", name: "Ads", hidden: false };
  const source = {
    ...original,
    columns: [...original.columns, unused],
    "cell:two:ads": original["cell:one:domain"],
  };
  const destination = {
    columns: [{ id: "site", name: "DOMAIN", hidden: true, group: "Launch" }],
  };
  const before = structuredClone(destination);
  await moveProject(storage(source), storage(destination), "one");
  assert.deepEqual(destination, {
    ...before,
    "project:one": { name: "one", slug: "" },
    "overview:one": "Original",
    "cell:one:site": original["cell:one:domain"],
  });
  assert.deepEqual(source, {
    columns: [...original.columns, unused],
    "cell:two:ads": original["cell:one:domain"],
  });
});

test("an overview-only move keeps both versions on conflict", async () => {
  const source = storage({ "overview:one": "Original" });
  const destination = storage({ "overview:one": "Destination" });
  await assert.rejects(moveProject(source, destination, "one"), /conflict/);
  assert.equal(await source.get("overview:one"), "Original");
  assert.equal(await destination.get("overview:one"), "Destination");
});

test("a full destination keeps the source records and leaves the destination unchanged", async () => {
  const source = structuredClone(original);
  const target = {
    columns: Array.from({ length: MAX_TOPICS }, (_, i) => ({
      id: String(i),
      name: String(i),
      hidden: false,
    })),
  };
  const before = structuredClone(target);
  await assert.rejects(
    moveProject(storage(source), storage(target), "one"),
    /limit/,
  );
  assert.deepEqual(source, pendingMove);
  assert.deepEqual(target, before);
});

test("a conflicting destination cell stops the move before copying any notes", async () => {
  const source = structuredClone(original);
  const target = {
    columns: [{ id: "other", name: "DOMAIN", hidden: false }],
    "cell:one:other": { ...original["cell:one:domain"], summary: "Pending" },
  };
  const before = structuredClone(target);
  await assert.rejects(
    moveProject(storage(source), storage(target), "one"),
    /conflict/,
  );
  assert.deepEqual(source, pendingMove);
  assert.deepEqual(target, before);
});

test("a failed copy keeps all originals and retry reuses the destination topic", async () => {
  const source = structuredClone(original);
  const destination = storage();
  const write = destination.set;
  destination.set = async (key, value) => {
    if (key.startsWith("cell:")) throw new Error("Write failed");
    await write(key, value);
  };
  await assert.rejects(
    moveProject(storage(source), destination, "one"),
    /Write failed/,
  );
  assert.deepEqual(source, pendingMove);
  const topics = await destination.get<{ id: string }[]>("columns");
  assert.ok(topics?.[0]);
  assert.equal(topics.length, 1);
  destination.set = write;
  await moveProject(storage(source), destination, "one");
  assert.deepEqual(source, { columns: original.columns });
  assert.deepEqual(await destination.get("columns"), topics);
  assert.equal(await destination.get("overview:one"), "Original");
  assert.deepEqual(
    await destination.get("cell:one:" + topics[0].id),
    original["cell:one:domain"],
  );
});
