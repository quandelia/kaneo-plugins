import { ChevronDown } from "lucide-react";
import type { TopicGroup } from "./groups.js";
import type { ProjectUpdates } from "./model.js";
import { ProjectCell } from "./ProjectCell.js";

type Props = {
  group: TopicGroup;
  columns: ProjectUpdates[];
  index: number;
  editable: boolean;
  collapsed: boolean;
  onToggle: () => void;
};

// Keep exceptions visible even when the rows are folded away.
function exceptions(group: TopicGroup, projects: ProjectUpdates[]) {
  let blocked = 0;
  let atRisk = 0;
  for (const { cells } of projects) {
    for (const { id } of group.topics) {
      const status = cells?.[id]?.status;
      if (status === "Blocked") blocked++;
      if (status === "At risk") atRisk++;
    }
  }
  return (
    <>
      {blocked > 0 && <span className="kp-blocked">{blocked} blocked</span>}
      {atRisk > 0 && <span className="kp-risk">{atRisk} at risk</span>}
    </>
  );
}

/*
 * One table body per group. An ungrouped list needs no header.
 */
export function TopicRows({
  group,
  columns,
  index,
  editable,
  collapsed,
  onToggle,
}: Props) {
  const { name, topics } = group;
  const grouped = !!name || index > 0;
  const label = name || "Ungrouped";
  return (
    <tbody>
      {grouped && (
        <tr>
          <th scope="rowgroup" aria-label={label} colSpan={columns.length + 1}>
            <button
              type="button"
              className="kp-group"
              data-tone={name ? index % 6 : undefined}
              aria-expanded={!collapsed}
              onClick={onToggle}
            >
              <span className="kp-group-label">
                <ChevronDown size={15} aria-hidden />
                {label}
                <span className="kp-group-count">{topics.length}</span>
                {collapsed && exceptions(group, columns)}
              </span>
            </button>
          </th>
        </tr>
      )}
      {(!grouped || !collapsed) &&
        topics.map((topic) => (
          <tr key={topic.id}>
            <th scope="row">{topic.name}</th>
            {columns.map((updates) => (
              <td key={updates.project.id}>
                <ProjectCell
                  updates={updates}
                  topic={topic}
                  editable={editable && !updates.project.deleted}
                />
              </td>
            ))}
          </tr>
        ))}
    </tbody>
  );
}
