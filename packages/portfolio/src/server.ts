import { defineServer, type PluginEnv } from "@kaneo/plugin-sdk/server";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { isDeepStrictEqual } from "node:util";
import { moveProject } from "./move-project.js";
import {
  forgetIfEmpty,
  isRetained,
  rememberProject,
  removeProjectData,
  requireOwner,
  retainedProjects,
  workspaceProjects,
} from "./retained.js";
import {
  type Cell,
  type Topic,
  emptyCell,
  MAX_TOPICS,
} from "./portfolio/model.js";
import { cellUpdate, overviewUpdate, topicChanges } from "./validation.js";

/*
 * The project guard resolves the actual workspace. Match it against the URL
 * before accessing the plugin store, even for members of both workspaces.
 */
const sameWorkspace: MiddlewareHandler<PluginEnv> = async (c, next) => {
  if (c.req.param("workspaceId") !== c.get("workspaceId")) return c.notFound();
  return next();
};

export default defineServer({
  setup(kaneo) {
    const { routes, guard, storage } = kaneo;
    // This middleware runs only on Portfolio routes. Leave space for escaped JSON.
    routes.use(
      "*",
      bodyLimit({
        maxSize: 128 * 1024,
        onError: (c) =>
          c.json({ error: "Portfolio requests cannot exceed 128 KiB." }, 413),
      }),
    );

    /*
     * The SDK stores topics and cells separately. Serialize read-modify-write
     * operations and moves in this API process so they see the latest values.
     */
    let pending: Promise<unknown> = Promise.resolve();
    function inOrder<T>(write: () => Promise<T>) {
      const result = pending.then(write);
      // Report failure to this caller while letting the next write run.
      pending = result.catch(() => undefined);
      return result;
    }

    /*
     * The saved topic list also acts as the revision for stale-edit checks.
     */
    const topics = "/workspaces/:workspaceId/columns";

    routes.get(
      topics,
      guard.workspace("workspaceId", { project: ["read"] }),
      async (c) => {
        const saved = await storage(c.get("workspaceId")).get<Topic[]>(
          "columns",
        );
        return c.json(saved ?? []);
      },
    );

    routes.put(
      topics,
      guard.workspace("workspaceId", { workspace: ["manage_settings"] }),
      async (c) => {
        const body = topicChanges.safeParse(
          await c.req.json().catch(() => null),
        );
        if (!body.success)
          return c.json(
            { error: "Check group names, topic names and limits." },
            400,
          );
        const { previous, columns: next } = body.data;
        const store = storage(c.get("workspaceId"));
        return inOrder(async () => {
          const current = (await store.get<Topic[]>("columns")) ?? [];
          if (!isDeepStrictEqual(current, previous)) {
            return c.json(
              { error: "Topics changed. Reopen the editor before saving." },
              409,
            );
          }
          const ids = new Set(next.map((t) => t.id));
          const names = new Set(next.map((t) => t.name.toLowerCase()));
          if (ids.size !== next.length || names.size !== next.length) {
            return c.json(
              { error: "Each topic needs a unique name and ID." },
              400,
            );
          }
          // Hidden topics keep their cells and can be restored.
          if (current.some((t) => !ids.has(t.id))) {
            return c.json({ error: "Hide topics to keep their notes." }, 400);
          }
          if (!isDeepStrictEqual(current, next))
            await store.set("columns", next);
          return c.json(next);
        });
      },
    );

    /*
     * Project updates. A partial write returns the whole cell, so it
     * requires read access as well as update access.
     */
    const project = "/workspaces/:workspaceId/projects/:projectId";
    const cells = `${project}/cells`;
    const readCells: MiddlewareHandler<PluginEnv> = async (c) => {
      const prefix = `cell:${c.req.param("projectId")}:`;
      const entries = await storage(c.get("workspaceId")).list<Cell>({
        prefix,
        limit: MAX_TOPICS,
      });
      return c.json(
        Object.fromEntries(
          entries.map((e) => [e.key.slice(prefix.length), e.value]),
        ),
      );
    };
    routes.get(
      cells,
      guard.project("projectId", { project: ["read"] }),
      sameWorkspace,
      readCells,
    );

    routes.put(
      `${cells}/:topicId`,
      guard.project("projectId", { project: ["read", "update"] }),
      sameWorkspace,
      async (c) => {
        const body = cellUpdate.safeParse(await c.req.json().catch(() => null));
        if (!body.success)
          return c.json({ error: "Invalid status, summary or details." }, 400);
        const store = storage(c.get("workspaceId"));
        const topicId = c.req.param("topicId");
        const key = `cell:${c.req.param("projectId")}:${topicId}`;
        return inOrder(async () => {
          const topics = await store.get<Topic[]>("columns");
          if (!topics?.some((t) => t.id === topicId && !t.hidden)) {
            return c.json(
              { error: "This topic is unavailable. Refresh the portfolio." },
              409,
            );
          }
          const current = await store.get<Cell>(key);
          const saved = { ...(current ?? emptyCell), ...body.data };
          // A blank cell has no record. Keep status-only and notes-only updates.
          if (
            saved.status === "No status" &&
            !saved.summary &&
            !saved.details.trim()
          ) {
            if (current) {
              await store.delete(key);
              await forgetIfEmpty(store, c.req.param("projectId"));
            }
            return c.json(emptyCell);
          }
          await rememberProject(c, store, c.req.param("projectId"));
          if (!isDeepStrictEqual(current, saved)) await store.set(key, saved);
          return c.json(saved);
        });
      },
    );

    /*
     * Project overview
     */
    const overview = `${project}/overview`;
    const readOverview: MiddlewareHandler<PluginEnv> = async (c) => {
      const markdown = await storage(c.get("workspaceId")).get<string>(
        `overview:${c.req.param("projectId")}`,
      );
      return c.json({ markdown: markdown ?? "" });
    };
    routes.get(
      overview,
      guard.project("projectId", { project: ["read"] }),
      sameWorkspace,
      readOverview,
    );

    routes.put(
      overview,
      guard.project("projectId", { project: ["update"] }),
      sameWorkspace,
      async (c) => {
        const body = overviewUpdate.safeParse(
          await c.req.json().catch(() => null),
        );
        if (!body.success)
          return c.json({ error: "Invalid overview text." }, 400);
        const store = storage(c.get("workspaceId"));
        const key = `overview:${c.req.param("projectId")}`;
        const { markdown } = body.data;
        return inOrder(async () => {
          if (!markdown.trim()) {
            await store.delete(key);
            await forgetIfEmpty(store, c.req.param("projectId"));
            return c.json({ markdown: "" });
          }
          await rememberProject(c, store, c.req.param("projectId"));
          await store.set(key, markdown);
          return c.json(body.data);
        });
      },
    );

    /*
     * Only owners can review and discard retained records. Live writes always
     * go through the normal project guard, including those made through MCP.
     */
    const retained = "/workspaces/:workspaceId/retained";
    const owner = guard.workspace("workspaceId", {
      workspace: ["delete"],
      project: ["read", "delete"],
    });
    routes.get(retained, owner, requireOwner, async (c) => {
      const live = await workspaceProjects(c);
      const store = storage(c.get("workspaceId"));
      return c.json(await inOrder(() => retainedProjects(store, live)));
    });
    const removed = `${retained}/:projectId`;
    const checkRemoved: MiddlewareHandler<PluginEnv> = async (c, next) => {
      if (!(await isRetained(c, storage(c.get("workspaceId")))))
        return c.notFound();
      return next();
    };
    routes.get(
      `${removed}/cells`,
      owner,
      requireOwner,
      checkRemoved,
      readCells,
    );
    routes.get(
      `${removed}/overview`,
      owner,
      requireOwner,
      checkRemoved,
      readOverview,
    );
    routes.delete(removed, owner, requireOwner, async (c) => {
      const store = storage(c.get("workspaceId"));
      return inOrder(async () => {
        if (!(await isRetained(c, store)))
          return c.json({ error: "Cannot confirm project deletion." }, 409);
        await removeProjectData(store, c.req.param("projectId"));
        return c.json({ removed: true });
      });
    });

    /*
     * Project moves
     */
    kaneo.on("project.moved", ({ projectId, fromWorkspaceId, toWorkspaceId }) =>
      inOrder(() =>
        moveProject(
          storage(fromWorkspaceId),
          storage(toWorkspaceId),
          projectId,
        ),
      ),
    );
  },
});
