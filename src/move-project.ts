import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import { isDeepStrictEqual } from "node:util";
import { type Topic, MAX_TOPICS } from "./portfolio/model.js";
import type { ProjectLabel } from "./retained.js";

/*
 * The SDK has no cross-workspace transaction. Check for conflicts first,
 * copy missing records, then remove originals. A retry skips identical copies.
 */
export async function moveProject(
  from: PluginStorage,
  to: PluginStorage,
  projectId: string,
) {
  const writes = new Map<string, unknown>();
  const originals: string[] = [];

  async function plan(key: string, value: unknown, target = key) {
    const existing = await to.get(target);
    if (existing === undefined) writes.set(target, value);
    else if (!isDeepStrictEqual(value, existing)) {
      throw new Error("Project move conflict. Both copies were kept.");
    }
    originals.push(key);
  }

  const overview = `overview:${projectId}`;
  const markdown = await from.get<string>(overview);
  const prefix = `cell:${projectId}:`;
  const entries = await from.list({ prefix, limit: MAX_TOPICS });
  if (markdown === undefined && !entries.length) return;

  // Protect the source copy even if the transfer fails before the first visit.
  const projectKey = `project:${projectId}`;
  const { name, slug } = (await from.get<ProjectLabel>(projectKey)) ?? {
    name: projectId,
    slug: "",
  };
  await from.set(projectKey, { name, slug, moved: true });
  if (markdown !== undefined) await plan(overview, markdown);
  if (entries.length) {
    const source = (await from.get<Topic[]>("columns")) ?? [];
    const current = (await to.get<Topic[]>("columns")) ?? [];
    const topics = [...current];

    for (const { key, value } of entries) {
      const topic = source.find((t) => t.id === key.slice(prefix.length));
      if (!topic)
        throw new Error("Missing source topic. Original cells retained.");
      let match = topics.find(
        (t) => t.name.toLowerCase() === topic.name.toLowerCase(),
      );
      if (!match) {
        if (topics.length >= MAX_TOPICS) {
          throw new Error(
            "Destination topic limit reached. Original cells retained.",
          );
        }
        // Topic IDs belong to one workspace. Carry only topics used by this project.
        match = { ...topic, id: crypto.randomUUID() };
        topics.push(match);
      }
      await plan(key, value, prefix + match.id);
    }
    if (topics.length !== current.length) await to.set("columns", topics);
  }

  for (const [target, value] of writes) await to.set(target, value);
  await to.set(projectKey, { name, slug });
  for (const key of originals) await from.delete(key);
  await from.delete(projectKey);
}
