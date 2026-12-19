import type { Topic } from "./model.js";

export type TopicGroup = { name: string; topics: Topic[] };

// Group order comes from the first topic in each group. Unassigned topics come last.
export function groupTopics(topics: Topic[]): TopicGroup[] {
  const groups = new Map<string, TopicGroup>();
  const ungrouped: Topic[] = [];
  for (const topic of topics) {
    if (!topic.group) {
      ungrouped.push(topic);
      continue;
    }
    const key = topic.group.toLowerCase();
    const group = groups.get(key);
    if (group) group.topics.push(topic);
    else groups.set(key, { name: topic.group, topics: [topic] });
  }
  if (ungrouped.length) groups.set("", { name: "", topics: ungrouped });
  return [...groups.values()];
}

// A template is a draft. Reuse matching IDs so existing updates and visibility survive.
const starter = [
  ["Priorities", ["Next milestone", "Next decision"]],
  [
    "Product",
    ["Domain", "Core experience", "Payments", "Analytics", "Public launch"],
  ],
  [
    "Distribution",
    ["Acquisition channel", "Socials", "Content strategy", "Next experiment"],
  ],
  [
    "Traction",
    [
      "Weekly active users",
      "Paying customers",
      "Monthly revenue",
      "Next revenue target",
    ],
  ],
  ["Operations", ["Feedback loop", "Automation", "Mailbox", "Mobile"]],
  ["Long term", ["Next market", "Trademark"]],
] as const;

export function startupTopics(topics: Topic[]): Topic[] {
  const remaining = [...topics];
  const rows = starter.flatMap(([group, names]) =>
    names.map((name) => {
      const index = remaining.findIndex(
        (topic) => topic.name.trim().toLowerCase() === name.toLowerCase(),
      );
      const existing = index === -1 ? undefined : remaining.splice(index, 1)[0];
      return {
        ...(existing ?? { id: crypto.randomUUID(), name, hidden: false }),
        group,
      };
    }),
  );
  return [...rows, ...remaining];
}
