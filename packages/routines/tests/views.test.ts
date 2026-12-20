import assert from "node:assert/strict";
import test from "node:test";
import {
  destination,
  selectedProject,
  validPeriod,
  type Routine,
} from "../src/model.js";
import { groupRows } from "../src/views.js";

const now = new Date(2026, 11, 20, 19);
const vat: Routine = {
  id: "one",
  projectId: "first",
  number: 1,
  title: "Filing",
  period: "Q4 2026",
  dueDate: "2027-01-25T11:00:00.000Z",
  completed: false,
  repeating: false,
};
const unknown = { ...vat, id: "two", period: null, dueDate: null };
const previous = {
  ...vat,
  id: "three",
  dueDate: "2026-12-19T11:00:00.000Z",
  period: "Annual 2026",
};

test("January due date stays in Q4, undated cards stay available for classification", () => {
  assert.deepEqual(
    groupRows([unknown, vat, previous], { period: "Q4 2026" }, false, now),
    [
      ["Q4 2026", [vat]],
      ["Unassigned", [unknown]],
    ],
  );
  assert.deepEqual(groupRows([vat], { period: "Q1 2027" }, false, now), []);
  assert.deepEqual(
    groupRows([previous], { period: "Annual 2026" }, false, now),
    [["Annual 2026", [previous]]],
  );
  assert.ok(validPeriod("Q4 2026") && validPeriod("Annual 2026"));
  for (const value of ["Q5 2026", "2026", null, "Q1", "Q1 2027?"])
    assert.equal(validPeriod(value), false);
});

test("six calendar weeks end exclusively, with overdue first and no undated cards", () => {
  const end = {
    ...vat,
    id: "end",
    dueDate: new Date(2027, 0, 31).toISOString(),
  };
  const today = {
    ...vat,
    id: "today",
    dueDate: new Date(2026, 11, 20).toISOString(),
  };
  const rows = [vat, end, unknown, previous, today];
  const view = { weeks: 6, group: "Month", weekStart: 1 } as const;
  assert.deepEqual(groupRows(rows, view, false, now), [
    ["Overdue", [previous]],
    ["December 2026", [today]],
    ["January 2027", [vat]],
  ]);
  const weekly = groupRows(
    rows,
    { ...view, group: "Week", weeks: 1 },
    false,
    now,
  );
  assert.deepEqual(
    weekly.map(([, items]) => items),
    [[previous], [today]],
  );
  assert.match(weekly[1]?.[0] ?? "", /14.*20/);
});

test("completed cards never count as overdue", () => {
  const done = { ...previous, completed: true };
  const view = { weeks: 6, group: "Week", weekStart: 0 } as const;
  assert.deepEqual(groupRows([done], view, false, now), []);
  assert.deepEqual(groupRows([done], view, true, now), [
    ["Completed earlier", [done]],
  ]);
});

test("use a unique final destination and reject ambiguous slugs", () => {
  const final = { slug: "shipped", isFinal: true };
  assert.equal(destination([final]), "shipped");
  assert.equal(destination([]), null);
  assert.equal(destination([final, { ...final, slug: "cancelled" }]), null);
  assert.equal(destination([final, { ...final, isFinal: false }]), null);
});

test("reopen prefers to-do, then the first non-final column in board order", () => {
  const review = { slug: "review", isFinal: false };
  const draft = { slug: "draft", isFinal: false };
  const todo = { slug: "to-do", isFinal: false };
  const final = { slug: "shipped", isFinal: true };
  assert.equal(destination([review, final, todo], false), "to-do");
  assert.equal(destination([final, review, draft], false), "review");
  assert.equal(
    destination([{ ...todo, isFinal: true }, draft], false),
    "draft",
  );
  assert.equal(destination([final], false), null);
  assert.equal(destination([review, review], false), null);
});

test("restore only an accessible project, including an explicitly selected empty one", () => {
  const empty = {
    id: "empty",
    name: "New",
    slug: "NEW",
    statistics: { totalTasks: 0 },
  };
  const active = {
    id: "active",
    name: "Studio",
    slug: "STU",
    statistics: { totalTasks: 12 },
  };
  const projects = [empty, active];
  assert.equal(selectedProject(projects, null), active);
  assert.equal(selectedProject(projects, "empty"), empty);
  assert.equal(selectedProject(projects, "removed"), active);
  assert.equal(selectedProject([empty], null), empty);
  assert.equal(selectedProject([], "removed"), undefined);
});
