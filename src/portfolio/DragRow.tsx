import { useDraggable, useDroppable } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";
import type { Position } from "./topic-draft.js";

type Props = {
  id: string;
  position: Position;
  label: string;
  end?: boolean;
  children: ReactNode;
};

export function DragRow({ id, position, label, end, children }: Props) {
  const isGroup = position.topic === undefined;
  const data = { position, label, isGroup, end };
  const drop = useDroppable({ id, data });
  const drag = useDraggable({ id, data, disabled: !!end });
  const from: Position | undefined = drop.active?.data.current?.position;
  const after =
    from &&
    (position.topic === undefined
      ? from.group < position.group
      : from.group === position.group &&
        from.topic !== undefined &&
        from.topic < position.topic);
  const mark = drop.isOver && !drag.isDragging;
  return (
    <div
      ref={drop.setNodeRef}
      className={
        end
          ? "kp-add-topic"
          : isGroup
            ? "kp-row kp-draft-heading"
            : "kp-row kp-draft-topic"
      }
      data-tone={isGroup ? position.group % 6 : undefined}
      data-drop={mark ? (after ? "after" : "before") : undefined}
      data-dragging={drag.isDragging || undefined}
    >
      {!end && (
        <button
          type="button"
          className="kp-grip"
          ref={drag.setNodeRef}
          {...drag.attributes}
          {...drag.listeners}
          aria-label={`Drag ${isGroup ? "group" : "topic"} ${label}`}
        >
          <GripVertical size={14} aria-hidden />
        </button>
      )}
      {children}
    </div>
  );
}
