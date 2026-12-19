import assert from "node:assert/strict";
import test from "node:test";
import { groupTopics, startupTopics } from "../src/portfolio/groups.js";
import type { Topic } from "../src/portfolio/model.js";
import {
  draftGroups,
  draftTopics,
  moveRow,
  ungroup,
} from "../src/portfolio/topic-draft.js";

const domain: Topic = { id: "domain", name: "DOMAIN", hidden: true };
const custom: Topic = { id: "custom", name: "Partners", hidden: false };

/*
 * Template and display order
 */
test("startup topics keep matching IDs, hidden rows and custom topics", () => {
  const rows = startupTopics([domain, custom]);
  assert.equal(rows.length, 22); // 21 starter topics plus Partners.
  assert.equal(new Set(rows.map(({ id }) => id)).size, rows.length);
  assert.deepEqual(
    rows.find(({ id }) => id === domain.id),
    { ...domain, group: "Product" },
  );
  assert.deepEqual(rows.at(-1), custom);
  assert.deepEqual(startupTopics(rows), rows);
});

test("groups follow first appearance and bring non-adjacent rows together", () => {
  const rows = [
    custom,
    { ...domain, group: "Product" },
    { ...custom, id: "r", group: "Revenue" },
    { ...custom, id: "p", group: "product" },
  ];
  const groups = groupTopics(rows);
  assert.deepEqual(
    groups.map((g) => g.name),
    ["Product", "Revenue", ""],
  );
  assert.deepEqual(
    groups[0]?.topics.map((t) => t.id),
    ["domain", "p"],
  );
  assert.deepEqual(groupTopics([custom]), [{ name: "", topics: [custom] }]);
});

/*
 * Edits must leave the original draft unchanged so Cancel is safe.
 */
test("moving a topic and renaming its group preserves IDs and visibility", () => {
  const rows = [{ ...domain, group: "Product" }, custom];
  const initial = draftGroups(rows);
  const draft = moveRow(
    initial,
    { group: 1, topic: 0 },
    { group: 0, topic: 1 },
  );
  assert.ok(draft[0]);
  const renamed = draft.with(0, { ...draft[0], name: "Launch" });
  assert.deepEqual(
    draftTopics(renamed),
    [domain, custom].map((t) => ({ ...t, group: "Launch" })),
  );
  assert.deepEqual(draftTopics(initial), rows);
});

test("a topic can move down within its group and then into Ungrouped", () => {
  const first = { ...domain, group: "Launch" };
  const second = { ...custom, group: "Launch" };
  const initial = draftGroups([first, second]);
  const reordered = moveRow(
    initial,
    { group: 0, topic: 0 },
    { group: 0, topic: 1 },
  );
  assert.deepEqual(draftTopics(reordered), [second, first]);
  const moved = moveRow(
    reordered,
    { group: 0, topic: 1 },
    { group: 1, topic: 0 },
  );
  assert.deepEqual(draftTopics(moved), [second, domain]);
  assert.deepEqual(draftTopics(initial), [first, second]);
});

test("group drops move all child topics together and keep Ungrouped last", () => {
  const rows = [
    { ...domain, group: "Product" },
    { ...custom, group: "Product" },
    { id: "n", name: "News", hidden: false, group: "Marketing" },
    { id: "f", name: "Feedback", hidden: false },
  ];
  const draft = moveRow(draftGroups(rows), { group: 0 }, { group: 1 });
  assert.deepEqual(draftTopics(draft), [rows[2], rows[0], rows[1], rows[3]]);
  assert.equal(moveRow(draft, { group: 0 }, { group: 2 }), draft);
  assert.equal(moveRow(draft, { group: 2 }, { group: 1 }), draft);
  assert.equal(moveRow(draft, { group: 0 }, { group: 1, topic: 0 }), draft);
  assert.deepEqual(
    draftTopics(moveRow(draft, { group: 1 }, { group: 0 })),
    rows,
  );
});

test("topics can jump over groups and fill an empty group without losing their IDs", () => {
  let groups = draftGroups([{ ...domain, group: "Product" }, custom]);
  groups.unshift({ id: "new", name: "New", topics: [] });
  groups = moveRow(groups, { group: 2, topic: 0 }, { group: 0, topic: 0 });
  groups = moveRow(groups, { group: 1, topic: 0 }, { group: 0, topic: 0 });
  assert.deepEqual(
    draftTopics(groups),
    [domain, custom].map((t) => ({ ...t, group: "New" })),
  );
});

test("ungrouping before applying the template keeps custom topics unassigned", () => {
  const rows = [{ ...custom, group: "Partners" }, domain];
  const initial = draftGroups(rows);
  const edited = ungroup(initial, 0);
  assert.deepEqual(draftTopics(edited), [domain, custom]);
  const result = startupTopics(draftTopics(edited));
  assert.deepEqual(result.at(-1), custom);
  assert.deepEqual(draftTopics(initial), rows);
});

test("a stale drag target cannot remove a topic from its source", () => {
  const groups = draftGroups([domain, custom]);
  const source = { group: 0, topic: 0 };
  assert.equal(moveRow(groups, source, { group: 1, topic: 0 }), groups);
  assert.equal(moveRow(groups, source, { group: 0, topic: 3 }), groups);
  assert.deepEqual(draftTopics(groups), [domain, custom]);
});
