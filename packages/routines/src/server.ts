import { defineServer, type PluginEnv } from "@kaneo/plugin-sdk/server";
import { bodyLimit } from "hono/body-limit";
import type { MiddlewareHandler } from "hono";
import { checklist, client, periodField } from "./kaneo.js";
import {
  destination,
  fieldName,
  label,
  noOpenColumn,
  validPeriod,
} from "./model.js";

/*
 * Project and task guards resolve the real workspace. Match the URL
 * as well, even when the caller belongs to both workspaces.
 */
const scope: MiddlewareHandler<PluginEnv> = async (c, next) => {
  if (
    c.req.param("workspaceId") !== c.get("workspaceId") ||
    !Object.values<string>(c.req.param()).every((id) => /^[\w-]+$/.test(id))
  )
    return c.notFound();
  c.header("Cache-Control", "no-store");
  return next();
};

type Task = {
  id: string;
  workspaceId: string;
  projectId: string;
  recurrence: unknown;
  status: string;
  columnId: string | null;
};
type Column = { id: string; slug: string; isFinal: boolean };
export default defineServer({
  setup({ routes, guard }) {
    const project = "/workspaces/:workspaceId/projects/:projectId";
    const task = `${project}/tasks/:taskId` as const;
    const read = { project: ["read"], task: ["read"] };
    const edit = guard.task(
      "taskId",
      { project: ["read"], task: ["read", "update"], label: ["read"] },
      { projectParam: "projectId" },
    );
    routes.use("*", bodyLimit({ maxSize: 1024 }));
    routes.get(project, guard.project("projectId", read), scope, async (c) => {
      return c.json(
        await checklist(
          client(c),
          c.get("workspaceId"),
          c.req.param("projectId"),
        ),
      );
    });

    const routine: MiddlewareHandler<PluginEnv> = async (c, next) => {
      const labels = await client(c)<{ name: string }[]>(
        "label/task/" + c.req.param("taskId"),
      );
      if (!labels.some((l) => l.name === label)) return c.notFound();
      return next();
    };

    /*
     * Create the optional native field only on an explicit first save.
     * Kaneo enforces project:update for creation and task:update for values.
     */
    let pending = Promise.resolve();
    routes.put(`${task}/period`, edit, scope, routine, async (c) => {
      const body = await c.req.json().catch(() => null);
      const value = body?.period;
      if (value !== "" && !validPeriod(value))
        return c.json(
          { message: "Choose a quarter or Annual and a four-digit year." },
          400,
        );
      const { projectId, taskId } = c.req.param();
      const api = client(c);
      // Serialize first saves so two editors cannot create duplicate fields.
      const resolve = pending.then(async () => {
        const field = await periodField(api, projectId);
        if (field.state !== "missing" || !value) return field;
        await api("custom-field", "POST", {
          projectId,
          name: fieldName,
          type: "text",
          required: false,
        });
        return periodField(api, projectId);
      });
      pending = resolve.then(
        () => {},
        () => {},
      );
      const field = await resolve;
      if (field.state !== "ready")
        return c.json(
          {
            message:
              "Use a single optional Routine period text field without a default.",
          },
          409,
        );
      await api("custom-field/value", "PUT", {
        taskId,
        fieldId: field.id,
        value,
      });
      return c.json({ period: value });
    });

    /*
     * Read Repeat immediately before the single native status change.
     * Explicit actions make retries safe if the card has already moved.
     */
    const transition = `${task}/:action{complete|reopen}` as const;
    routes.put(transition, edit, scope, routine, async (c) => {
      const { projectId, taskId } = c.req.param();
      const api = client(c);
      const columns = await api<Column[]>("column/" + projectId);
      const completed = c.req.param("action") === "complete";
      const status = destination(columns, completed);
      if (!status)
        return c.json(
          {
            message: completed
              ? "Choose the final column in Kaneo."
              : noOpenColumn,
          },
          409,
        );
      const current = await api<Task>("task/" + taskId);
      if (
        current.id !== taskId ||
        current.projectId !== projectId ||
        current.workspaceId !== c.get("workspaceId") ||
        current.status === "archived"
      )
        return c.notFound();
      if (current.recurrence !== null)
        return c.json(
          {
            message:
              "Repeat is on. Open the task to manage the series in Kaneo.",
          },
          409,
        );
      const isFinal = columns.some(
        (col) =>
          col.isFinal &&
          (current.columnId
            ? current.columnId === col.id
            : current.status === col.slug),
      );
      if (isFinal !== completed) {
        await api("task/status/" + taskId, "PUT", { status });
      }
      return c.json({ completed });
    });
  },
});
