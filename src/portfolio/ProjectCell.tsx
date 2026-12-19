import { Tooltip } from "@base-ui/react/tooltip";
import {
  Ban,
  CircleCheck,
  CircleDot,
  Plus,
  StickyNote,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { CellEditor } from "./CellEditor.js";
import { emptyCell, type ProjectUpdates, type Topic } from "./model.js";

const icons = {
  "No status": null,
  "On track": CircleDot,
  "At risk": TriangleAlert,
  Blocked: Ban,
  Done: CircleCheck,
};

type Props = {
  updates: ProjectUpdates;
  topic: Topic;
  editable: boolean;
};

export function ProjectCell({ updates, topic, editable }: Props) {
  const [editing, setEditing] = useState(false);
  const { project, path, cells, error } = updates;
  if (error || !cells) {
    return (
      <span className="kp-muted">{error ? "Unavailable" : "Loading…"}</span>
    );
  }

  const cell = cells[topic.id] ?? emptyCell;
  const Icon = icons[cell.status];
  // The label and tooltip include the status even when the summary takes its place.
  const text =
    cell.summary || (Icon ? cell.status : cell.details && "View notes");
  const description = text
    ? [cell.status, cell.summary, cell.details && "Has notes"]
        .filter(Boolean)
        .join(" · ")
    : editable
      ? "Add update"
      : "No update";

  const button = (
    <button
      type="button"
      className="kp-cell"
      disabled={!editable && !text}
      aria-label={`${project.name} · ${topic.name} — ${description}`}
      onClick={() => setEditing(true)}
    >
      {text ? (
        <span className="kp-value">
          {Icon && (
            <Icon
              aria-hidden
              size={15}
              className="kp-status"
              data-status={cell.status}
            />
          )}
          <span className="kp-summary">{text}</span>
          {cell.details && (
            <StickyNote aria-hidden className="kp-note" size={12} />
          )}
        </span>
      ) : (
        <span className="kp-empty" aria-hidden>
          <span>—</span>
          {editable && <Plus size={15} />}
        </span>
      )}
    </button>
  );

  return (
    <>
      {text ? (
        <Tooltip.Root disabled={editing}>
          <Tooltip.Trigger render={button} delay={400} />
          <Tooltip.Portal>
            <Tooltip.Positioner sideOffset={4} className="z-50">
              <Tooltip.Popup role="tooltip" className="kp-tooltip">
                {description}
              </Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ) : (
        button
      )}
      {editing && (
        <CellEditor
          path={path}
          topic={topic}
          title={project.name}
          initial={cell}
          editable={editable}
          close={() => setEditing(false)}
        />
      )}
    </>
  );
}
