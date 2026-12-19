import { groupTopics, type TopicGroup } from "./groups.js";
import type { Topic } from "./model.js";

export type DraftGroup = TopicGroup & { id: string };

// Group IDs only keep inputs stable while renaming or moving draft sections.
export function draftGroups(topics: Topic[]): DraftGroup[] {
  const groups = groupTopics(topics);
  if (groups.at(-1)?.name !== "") groups.push({ name: "", topics: [] });
  return groups.map((group) => ({ ...group, id: crypto.randomUUID() }));
}

export function draftTopics(groups: DraftGroup[]): Topic[] {
  return groups.flatMap(({ name, topics }) =>
    topics.map(({ id, name: title, hidden }) => ({
      id,
      name: title,
      hidden,
      ...(name.trim() && { group: name.trim() }),
    })),
  );
}

/*
 * The last group holds unassigned topics. Only the draft can have empty groups.
 */
export function ungroup(groups: DraftGroup[], index: number) {
  const group = groups[index];
  const last = groups.at(-1);
  if (!group || !last || group === last) return groups;
  return groups
    .with(-1, { ...last, topics: [...last.topics, ...group.topics] })
    .toSpliced(index, 1);
}

// A group header has no topic index.
export type Position = { group: number; topic?: number };

export function moveRow(groups: DraftGroup[], from: Position, to: Position) {
  const source = groups[from.group];
  const target = groups[to.group];
  if (!source || !target) return groups;

  if (from.topic === undefined && to.topic === undefined) {
    if (source === groups.at(-1) || target === groups.at(-1)) return groups;
    return groups.toSpliced(from.group, 1).toSpliced(to.group, 0, source);
  }

  if (from.topic === undefined || to.topic === undefined) return groups;
  const topic = source.topics[from.topic];
  if (!topic || to.topic < 0 || to.topic > target.topics.length) return groups;

  const remaining = source.topics.toSpliced(from.topic, 1);
  // Within a group, insert into the shortened list to avoid duplicating the row.
  const destination = source === target ? remaining : target.topics;
  return groups
    .with(from.group, { ...source, topics: remaining })
    .with(to.group, {
      ...target,
      topics: destination.toSpliced(to.topic, 0, topic),
    });
}
