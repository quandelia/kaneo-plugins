import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fixture } from "./fixture.mjs";
import { api } from "../../../tests/instance.mjs";

test("only permitted original cards can be classified, completed and reopened", async () => {
  const { ws, owner, viewer, first, second, vat, repeat, general, secret } =
    await fixture();
  const { send } = owner;
  const set = vat.path + "/period";
  const done = vat.path + "/complete";
  const reopen = vat.path + "/reopen";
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
  await viewer.send(reopen, "PUT", {}, 403);
  await send(reopen.replace(ws.id, other.id), "PUT", {}, 404);
  await send(first.path + "/tasks/" + secret.id + "/reopen", "PUT", {}, 404);
  await send(general.path + "/reopen", "PUT", {}, 404);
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

  // Both actions check Repeat and tolerate retries without creating cards.
  await send(set, "PUT", period);
  const labels = await send("/label/task/" + vat.id);
  const board = async () =>
    (await send("/task/tasks/" + first.id)).data.columns
      .flatMap((c) => c.tasks)
      .map((t) => [t.id, t.status, t.recurrence])
      .sort();
  const before = await board();
  await send(repeat.path + "/reopen", "PUT", {}, 409);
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

  const completed = await board();
  await send(reopen, "PUT", {});
  await send(reopen, "PUT", {});
  assert.deepEqual(await board(), before);
  assert.deepEqual(await send("/task/" + vat.id), original);
  assert.deepEqual(await send("/label/task/" + vat.id), labels);
  const row = (await send(first.path)).rows.find((r) => r.id === vat.id);
  assert.equal(row.completed, false);
  assert.equal(row.period, period.period);
  await send(done, "PUT", {});
  await wait(300);
  assert.deepEqual(await board(), completed);

  // Remove empty columns on the second board to exercise fallback and failure.
  await send(secret.path + "/complete", "PUT", {});
  const open = (await send("/column/" + second.id)).filter((c) => !c.isFinal);
  await send("/column/" + open[0].id, "DELETE");
  await send(secret.path + "/reopen", "PUT", {});
  assert.equal((await send("/task/" + secret.id)).columnId, open[1].id);
  await send(secret.path + "/complete", "PUT", {});
  for (const column of open.slice(1))
    await send("/column/" + column.id, "DELETE");
  assert.equal((await send(second.path)).canReopen, false);
  await send(secret.path + "/reopen", "PUT", {}, 409);
  assert.equal((await send("/task/" + secret.id)).status, "done");
});
