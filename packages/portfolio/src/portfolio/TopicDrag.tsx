import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type Active,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import type { ReactNode, RefObject } from "react";
import { DragPreview } from "./DragPreview.js";
import type { Position } from "./topic-draft.js";

/*
 * Groups move among headers. Topics can also land on Add topic to append
 * to another group, including an empty one.
 */
function accepts(active: Active | null, target: DroppableContainer) {
  const from = active?.data.current;
  const to = target.data.current;
  if (!from || !to || from.isGroup !== to.isGroup) return false;
  return !to.end || from.position.group !== to.position.group;
}

// Registration order can differ from the visible order after a group moves.
const nextRow: KeyboardCoordinateGetter = (
  event,
  { active, context, currentCoordinates },
) => {
  if (event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
  event.preventDefault();
  const direction = event.code === "ArrowDown" ? 1 : -1;
  const rows = context.droppableContainers
    .getEnabled()
    .flatMap((row) => {
      const rect = row.rect.current;
      return rect && accepts(context.active, row) ? [{ id: row.id, rect }] : [];
    })
    .sort((a, b) => a.rect.top - b.rect.top);
  const index = rows.findIndex(
    (row) => row.id === (context.over?.id ?? active),
  );
  const rect = rows[index + direction]?.rect;
  if (index < 0 || !rect) return;
  return {
    x: currentCoordinates.x,
    y: rect.top + (rect.height - (context.collisionRect?.height ?? 0)) / 2,
  };
};

/*
 * Keyboard and pointer moves share the same drop targets. Ignore pointer
 * drops outside the editor so the nearest row cannot accept them.
 */
export function TopicDrag({
  children,
  list,
  move,
}: {
  list: RefObject<HTMLFieldSetElement | null>;
  children: ReactNode;
  move: (from: Position, to: Position) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: nextRow,
      scrollBehavior: "auto",
    }),
  );

  const closestRow: CollisionDetection = (args) => {
    const { active, pointerCoordinates: pointer, droppableContainers } = args;
    if (pointer && list.current) {
      const { top, bottom, left, right } = list.current.getBoundingClientRect();
      if (
        pointer.y < top ||
        pointer.y > bottom ||
        pointer.x < left ||
        pointer.x > right
      )
        return [];
    }
    return closestCenter({
      ...args,
      droppableContainers: droppableContainers.filter((row) =>
        accepts(active, row),
      ),
    });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestRow}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const from = active.data.current?.position;
        const to = over.data.current?.position;
        if (from && to) move(from, to);
      }}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) =>
            `Picked up ${active.data.current?.label}.`,
          onDragOver: ({ over }) =>
            over ? `Over ${over.data.current?.label}.` : "Outside the list.",
          onDragEnd: ({ active, over }) =>
            over
              ? `Dropped ${active.data.current?.label} at ${over.data.current?.label}.`
              : "Move cancelled.",
          onDragCancel: () => "Move cancelled.",
        },
      }}
    >
      {children}
      <DragPreview />
    </DndContext>
  );
}
