import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fixture } from "./fixture.mjs";
import { api } from "../../../tests/instance.mjs";

test("only permitted original cards can be classified and completed", async () => {
  const { ws, owner, viewer, first, second, vat, repeat, general, secret } =
    await fixture();
  const { send } = owner;
  const set = vat.path + "/period";
  const done = vat.path + "/complete";
  const period = { period: "Q4 2026" };

  // Auth, project grants, task ownership, label and workspace membership.
  assert.equal((await fetch(api + first.path)).status, 401);
  const other = await owner.createWorkspace();
  await other.enable(true);
  await send(first.path.replace(ws.id, other.id), "GET", undefined, 404);
  await send(set.replace(ws.id, other.id), "PUT", period, 404);
  await send(first.path + "/tasks/" + secret.id + "/complete", "PUT", {}, 404);
  await send(general.path + "/complete", "PUT", {}, 404);
  await send(general.path + "/period", "PUT", period, 404);
  await viewer.send(second.path, "GET", undefined, 403);
  await viewer.send(secret.path + "/complete", "PUT", {}, 403);
  await viewer.send(set, "PUT", period, 403);
  await viewer.send(done, "PUT", {}, 403);
  const list = await viewer.send(first.path);
  assert.equal(list.rows.length, 4);
  assert.ok(
    list.rows.every((r) => r.period === null && r.projectId === first.id),
  );
  assert.equal(list.rows.find((r) => r.id === repeat.id).repeating, true);

  // The native field and the label are independent of due dates.
  const original = await send("/task/" + vat.id);
  await send(set, "PUT", { period: "Q9 2027" }, 400);
  await send(set, "PUT", period);
  const values = await send("/custom-field/task/" + vat.id);
  assert.equal(values[0].value, period.period);
  assert.deepEqual(await send("/task/" + vat.id), original);
  assert.equal(
    (await viewer.send(first.path)).rows.find((r) => r.id === vat.id).period,
    period.period,
  );
  await send(set, "PUT", { period: "Annual 2026" });
  await send(set, "PUT", { period: "" });
  assert.equal(
    (await send(first.path)).rows.find((r) => r.id === vat.id).period,
    null,
  );

  // Repeat is checked again on write. A completed occurrence stays put.
  const board = async () =>
    (await send("/task/tasks/" + first.id)).data.columns
      .flatMap((c) => c.tasks)
      .map((t) => [t.id, t.status, t.recurrence])
      .sort();
  const before = await board();
  await send(repeat.path + "/complete", "PUT", {}, 409);
  await send(done, "PUT", {});
  await send(done, "PUT", {});
  await wait(300);
  assert.deepEqual(
    await board(),
    before.map(([id, status, rule]) => [
      id,
      id === vat.id ? "done" : status,
      rule,
    ]),
  );
  assert.equal(
    (await send(first.path)).rows.find((r) => r.id === vat.id).completed,
    true,
  );
});
