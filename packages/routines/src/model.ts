export const label = "Recurring obligation";
export const fieldName = "Routine period";
export const periods = ["Q1", "Q2", "Q3", "Q4", "Annual"] as const;

export function validPeriod(value: unknown): value is string {
  return (
    typeof value === "string" && /^(Q[1-4]|Annual) [1-9]\d{3}$/.test(value)
  );
}

export type Project = {
  id: string;
  name: string;
  slug: string;
  statistics: { totalTasks: number };
};

export function selectedProject(projects: Project[], saved: string | null) {
  return (
    projects.find((project) => project.id === saved) ??
    projects.find((project) => project.statistics.totalTasks > 0) ??
    projects[0]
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
  canReopen: boolean;
};

type Column = { slug: string; isFinal: boolean };

export const noOpenColumn = "Reopening requires a non-final column in Kaneo.";

// Kaneo returns columns in board order. Only reopening allows a fallback.
export function destination(columns: Column[], complete = true) {
  const candidates = columns.filter((c) => c.isFinal === complete);
  const preferred = complete ? "done" : "to-do";
  const target =
    candidates.find((c) => c.slug === preferred) ??
    (!complete || candidates.length === 1 ? candidates[0] : undefined);
  if (!target || columns.filter((c) => c.slug === target.slug).length !== 1)
    return null;
  return target.slug;
}
