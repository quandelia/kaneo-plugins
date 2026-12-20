import type { Routine } from "./model.js";

export type View =
  | { period: string }
  | { weeks: number; group: "Week" | "Month"; weekStart: number };
export const formatDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
});
const month = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

function midnight(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function plusDays(date: Date, days: number) {
  const next = midnight(date);
  next.setDate(next.getDate() + days);
  return next;
}

/*
 * Use calendar days in the viewer's time zone across DST transitions.
 * The rolling window includes today and ends before today + 7N.
 */
function upcoming(
  row: Routine,
  view: Exclude<View, { period: string }>,
  today: Date,
) {
  if (!row.dueDate) return null;
  const due = new Date(row.dueDate);
  if (due < today) return row.completed ? "Completed earlier" : "Overdue";
  if (due >= plusDays(today, 7 * view.weeks)) return null;
  if (view.group === "Month") return month.format(due);
  const first = plusDays(due, -((due.getDay() - view.weekStart + 7) % 7));
  return formatDate.formatRange(first, plusDays(first, 6));
}

export function groupRows<T extends Routine>(
  rows: T[],
  view: View,
  showCompleted: boolean,
  now: Date,
) {
  const today = midnight(now);
  const groups = new Map<string, T[]>();
  const sorted = rows
    .filter((row) => showCompleted || !row.completed)
    .sort(
      (a, b) =>
        (a.dueDate ?? "~").localeCompare(b.dueDate ?? "~") ||
        a.title.localeCompare(b.title),
    );
  for (const row of sorted) {
    const heading =
      "period" in view
        ? (row.period ?? "Unassigned")
        : upcoming(row, view, today);
    if (
      !heading ||
      ("period" in view && row.period && row.period !== view.period)
    )
      continue;
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading)?.push(row);
  }
  const rank = (key: string) =>
    key === "Overdue"
      ? -1
      : key === "Unassigned" || key === "Completed earlier"
        ? 1
        : 0;
  return [...groups].sort(([a], [b]) => rank(a) - rank(b));
}
