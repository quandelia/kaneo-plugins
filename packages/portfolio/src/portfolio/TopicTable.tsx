import { Button } from "@kaneo/plugin-sdk/ui";
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import type { TopicGroup } from "./groups.js";
import type { Project, ProjectUpdates } from "./model.js";
import { TopicRows } from "./TopicRows.js";
import { DeletedProjectMenu } from "./DeletedProjectMenu.js";

type Props = {
  groups: TopicGroup[];
  columns: ProjectUpdates[];
  editable: boolean;
  onOpen: (project: Project, button: HTMLButtonElement) => void;
};

export function TopicTable({ groups, columns, editable, onOpen }: Props) {
  const [closed, setClosed] = useState<string[]>([]);
  const allClosed = groups.every(({ name }) => closed.includes(name));
  const label = allClosed ? "Expand all groups" : "Collapse all groups";
  const Icon = allClosed ? ChevronsUpDown : ChevronsDownUp;
  const toggleAll = groups.length > 1 && (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      aria-label={label}
      title={label}
      onClick={() => setClosed(allClosed ? [] : groups.map(({ name }) => name))}
    >
      <Icon size={15} />
    </Button>
  );

  return (
    <table aria-label="Project portfolio">
      <thead>
        <tr>
          <th scope="col" aria-label="Topic">
            <div className="kp-row">Topic {toggleAll}</div>
          </th>
          {columns.map(({ project }) => (
            <th
              scope="col"
              key={project.id}
              aria-label={
                project.deleted ? `${project.name} · Deleted` : project.name
              }
            >
              <div className={project.deleted ? "kp-deleted" : undefined}>
                <button
                  className="kp-project"
                  type="button"
                  title={
                    project.deleted
                      ? "Open read-only overview"
                      : "Open overview"
                  }
                  onClick={(event) => onOpen(project, event.currentTarget)}
                >
                  {project.name}
                  {project.deleted && <span>· Deleted</span>}
                </button>
                {project.deleted && <DeletedProjectMenu project={project} />}
              </div>
            </th>
          ))}
        </tr>
      </thead>
      {groups.map((group, index) => {
        const { name } = group;
        const collapsed = closed.includes(name);
        return (
          <TopicRows
            key={name}
            group={group}
            index={index}
            columns={columns}
            editable={editable}
            collapsed={collapsed}
            onToggle={() =>
              setClosed(
                collapsed
                  ? closed.filter((key) => key !== name)
                  : [...closed, name],
              )
            }
          />
        );
      })}
    </table>
  );
}
