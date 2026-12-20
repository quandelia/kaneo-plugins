export const label = "Recurring obligation";
export const fieldName = "Routine period";
export const periods = ["Q1", "Q2", "Q3", "Q4", "Annual"] as const;

export function validPeriod(value: unknown): value is string {
  return (
    typeof value === "string" && /^(Q[1-4]|Annual) [1-9]\d{3}$/.test(value)
  );
}

export type Routine = {
  id: string;
  projectId: string;
  number: number | null;
  title: string;
  dueDate: string | null;
  completed: boolean;
  repeating: boolean;
  period: string | null;
};

export type Checklist = {
  rows: Routine[];
  field: "ready" | "missing" | "conflict";
  canComplete: boolean;
};

type Column = { slug: string; isFinal: boolean };

export function destination(columns: Column[]) {
  const finals = columns.filter((c) => c.isFinal);
  const target =
    finals.length === 1 ? finals[0] : finals.find((c) => c.slug === "done");
  if (!target || columns.filter((c) => c.slug === target.slug).length !== 1)
    return null;
  return target.slug;
}
