import type {
  PluginEnv,
  PluginStorage,
  StorageEntry,
} from "@kaneo/plugin-sdk/server";
import type { Context, MiddlewareHandler } from "hono";
import type { IncomingMessage } from "node:http";
import { MAX_TOPICS, type Project } from "./portfolio/model.js";

type RequestContext = Context<PluginEnv>;
export type ProjectLabel = Pick<Project, "name" | "slug"> & { moved?: boolean };

/*
 * The SDK checks permissions but doesn't expose roles or a project lookup.
 * Ask the same Kaneo API as the caller, using only the local listening port.
 * Never use Host, forwarded headers or redirects to choose a destination.
 */
function kaneoGet(c: RequestContext, path: string) {
  const bindings = c.env as { incoming?: IncomingMessage } | undefined;
  const port = bindings?.incoming?.socket.localPort;
  if (!port) throw new Error("Kaneo API unavailable");
  const headers = new Headers();
  for (const key of ["authorization", "x-api-key", "cookie"]) {
    const value = c.req.header(key);
    if (value) headers.set(key, value);
  }
  return fetch(`http://127.0.0.1:${port}/api/${path}`, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
}

// Custom roles can have workspace:delete. Require the actual owner as well.
export const requireOwner: MiddlewareHandler<PluginEnv> = async (c, next) => {
  const id = c.get("workspaceId");
  c.header("Cache-Control", "no-store");
  if (!/^[\w-]+$/.test(id)) return c.notFound();
  if (
    !c.req.header("cookie") ||
    c.req.header("authorization") ||
    c.req.header("x-api-key")
  )
    return c.json({ error: "Sign in as the workspace owner." }, 403);
  const response = await kaneoGet(c, `workspace/${id}`);
  if (!response.ok) return c.json({ error: "Cannot verify ownership." }, 503);
  const workspace = await response.json();
  if (workspace.id !== id || !workspace.role?.split(",").includes("owner"))
    return c.json(
      { error: "Only workspace owners can access deleted projects." },
      403,
    );
  return next();
};

/*
 * Keep a small label per project with saved data. Listing these keys avoids
 * loading every Markdown document and cell when the owner opens Portfolio.
 */
function label(id: string, project?: Project): ProjectLabel {
  return {
    name: project?.name.slice(0, 256).toWellFormed() || id,
    slug: project?.slug.slice(0, 64).toWellFormed() ?? "",
  };
}

export async function rememberProject(
  c: RequestContext,
  store: PluginStorage,
  id: string,
) {
  const key = `project:${id}`;
  if (await store.get(key)) return;
  let saved = label(id);
  try {
    const response = await kaneoGet(c, `project/${encodeURIComponent(id)}`);
    if (response.ok) {
      const project = await response.json();
      if (project.id === id && project.workspaceId === c.get("workspaceId"))
        saved = label(id, project);
    }
  } catch {
    // Saving notes must still work when the display name is unavailable.
  }
  await store.set(key, saved);
}

export async function forgetIfEmpty(store: PluginStorage, id: string) {
  if (await store.get(`overview:${id}`)) return;
  const cells = await store.list({ prefix: `cell:${id}:`, limit: 1 });
  if (!cells.length) await store.delete(`project:${id}`);
}

export async function workspaceProjects(c: RequestContext) {
  const workspace = c.get("workspaceId");
  const response = await kaneoGet(
    c,
    `project?workspaceId=${workspace}&includeArchived=true`,
  );
  if (!response.ok) throw new Error("Cannot verify projects");
  const projects: Project[] = await response.json();
  return new Map(projects.map((p) => [p.id, p]));
}

// The SDK caps a prefix at 1,000 records and has no cursor. Only split
// oversized batches, by the next character of Kaneo's project ID.
async function* entries<T>(
  store: PluginStorage,
  prefix: string,
): AsyncGenerator<StorageEntry<T>> {
  const rows = await store.list<T>({ prefix, limit: 1000 });
  if (rows.length < 1000) {
    yield* rows;
    return;
  }
  for (const char of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")
    yield* entries<T>(store, prefix + char);
}

export async function retainedProjects(
  store: PluginStorage,
  live: Map<string, Project>,
) {
  const known = new Map<string, ProjectLabel>();
  for await (const { key, value } of entries<ProjectLabel>(store, "project:"))
    known.set(key.slice("project:".length), value);
  // Build labels for data already in the workspace once, never on every page load.
  if (!(await store.get("indexed"))) {
    for (const prefix of ["cell:", "overview:"]) {
      for await (const { key } of entries(store, prefix)) {
        const id = key.split(":")[1];
        if (!id || known.has(id)) continue;
        const saved = label(id, live.get(id));
        await store.set(`project:${id}`, saved);
        known.set(id, saved);
      }
    }
    await store.set("indexed", true);
  }
  const deleted: Project[] = [];
  for (const [id, value] of known) {
    const project = live.get(id);
    if (!project) {
      if (!value.moved) deleted.push({ id, ...value, deleted: true });
      continue;
    }
    const current = label(id, project);
    if (
      value.moved ||
      current.name !== value.name ||
      current.slug !== value.slug
    )
      await store.set(`project:${id}`, current);
  }
  return deleted;
}

/*
 * Recheck on each read and at confirmation. A stale browser, an archived
 * project, or a failed API request must never authorize removal.
 */
export async function isRetained(c: RequestContext, store: PluginStorage) {
  const id = c.req.param("projectId");
  if (!id || !/^[\w-]+$/.test(id)) return false;
  const saved = await store.get<ProjectLabel>(`project:${id}`);
  if (!saved || saved.moved) return false;
  const response = await kaneoGet(c, `project/${id}`);
  if (response.status !== 404) return false;
  const body = await response.json();
  return body.message === "Project not found";
}

export async function removeProjectData(store: PluginStorage, id: string) {
  const cells = await store.list({ prefix: `cell:${id}:`, limit: MAX_TOPICS });
  for (const { key } of cells) await store.delete(key);
  await store.delete(`overview:${id}`);
  // Leave the label until last so an interrupted cleanup can be retried.
  await store.delete(`project:${id}`);
}
