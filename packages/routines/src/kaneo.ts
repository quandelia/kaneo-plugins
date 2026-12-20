import { HTTPException } from "hono/http-exception";
import type { PluginEnv } from "@kaneo/plugin-sdk/server";
import type { Context } from "hono";
import type { IncomingMessage } from "node:http";
import {
  destination,
  fieldName,
  label,
  validPeriod,
  type Checklist,
  type Routine,
} from "./model.js";

/*
 * The SDK supplies access guards but no server-side task client. Use the
 * caller's authentication on Kaneo's own listener. No host header, redirect
 * or request parameter can change the origin.
 */
export function client(c: Context<PluginEnv>) {
  const port = (c.env as { incoming?: IncomingMessage } | undefined)?.incoming
    ?.socket.localPort;
  if (!port) throw new Error("Missing Kaneo listener");
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const name of ["cookie", "authorization", "x-api-key"]) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }
  return async function api<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
      method,
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const { status } = response;
      if (status === 404) throw new HTTPException(404);
      if (status === 401 || status === 403)
        throw new HTTPException(403, { message: "Kaneo denied access." });
      if (status === 409 || status === 400)
        throw new HTTPException(409, {
          message: "Check the task and its workflow in Kaneo.",
        });
      throw new HTTPException(502, {
        message: "Kaneo is unavailable. Refresh before trying again.",
      });
    }
    return response.json();
  };
}
type Api = ReturnType<typeof client>;

type Field = {
  id: string;
  name: string;
  type: string;
  required: boolean;
  defaultValue: string | null;
};
export async function periodField(api: Api, projectId: string) {
  const fields = await api<Field[]>(`custom-field/project/${projectId}`);
  const matches = fields.filter((f) => f.name === fieldName);
  const field = matches[0];
  if (!field) return { state: "missing" } as const;
  if (
    matches.length !== 1 ||
    field.type !== "text" ||
    field.required ||
    field.defaultValue
  )
    return { state: "conflict" } as const;
  return { state: "ready", id: field.id } as const;
}

/*
 * Kaneo paginates cards and related labels separately. Related pages
 * repeat cards, so keep one matching row per task and one column per ID.
 */
type Card = Pick<
  Routine,
  "id" | "projectId" | "number" | "title" | "dueDate"
> & {
  recurrence: unknown;
  labels: { name: string }[];
};
type Board = {
  data: {
    id: string;
    workspaceId: string;
    columns: {
      columnId: string;
      slug: string;
      isFinal: boolean;
      tasks: Card[];
    }[];
    plannedTasks: Card[];
  };
  pagination: { totalPages: number; relatedTotalPages: number };
};
type Value = { fieldId: string; taskId: string; value: string };

export async function checklist(
  api: Api,
  workspaceId: string,
  projectId: string,
): Promise<Checklist> {
  const rows = new Map<string, Routine>();
  const columns = new Map<string, { slug: string; isFinal: boolean }>();
  function collect(tasks: Card[], completed: boolean) {
    for (const task of tasks) {
      if (
        task.projectId !== projectId ||
        !task.labels.some((l) => l.name === label)
      )
        continue;
      const { id, title, number, dueDate } = task;
      rows.set(id, {
        id,
        projectId,
        title,
        number,
        dueDate,
        completed,
        repeating: task.recurrence !== null,
        period: null,
      });
    }
  }
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    let relatedPages = 1;
    for (let related = 1; related <= relatedPages; related++) {
      const { data, pagination } = await api<Board>(
        `task/tasks/${projectId}?sortBy=number&limit=100&page=${page}&relatedPage=${related}`,
      );
      if (data.workspaceId !== workspaceId || data.id !== projectId)
        throw new HTTPException(404);
      pages = pagination.totalPages;
      relatedPages = pagination.relatedTotalPages;
      for (const column of data.columns) {
        columns.set(column.columnId, {
          slug: column.slug,
          isFinal: column.isFinal,
        });
        collect(column.tasks, column.isFinal);
      }
      collect(data.plannedTasks, false);
    }
  }
  const field = rows.size
    ? await periodField(api, projectId)
    : { state: "missing" as const };
  if (field.state === "ready") {
    const values = await api<Value[]>(
      `custom-field/project/${projectId}/values`,
    );
    for (const entry of values) {
      const row = rows.get(entry.taskId);
      if (row && entry.fieldId === field.id && validPeriod(entry.value))
        row.period = entry.value;
    }
  }
  const workflow = [...columns.values()];
  return {
    rows: [...rows.values()],
    field: field.state,
    canComplete: !!destination(workflow),
    canReopen: !!destination(workflow, false),
  };
}
