import { DragOverlay, useDndContext } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";

/*
 * Keep the preview in the dialog and to the right of the destination name.
 */
export function DragPreview() {
  const { active } = useDndContext();
  return (
    <DragOverlay
      dropAnimation={null}
      modifiers={[({ transform }) => ({ ...transform, x: 0 })]}
    >
      {active && (
        <div className="kp-drag-preview" aria-hidden>
          <GripVertical size={14} />
          <span>{active.data.current?.label}</span>
        </div>
      )}
    </DragOverlay>
  );
}
