import type { PluginProject } from "@kaneo/plugin-sdk/web";

export const MAX_TOPICS = 64;
export const MAX_TITLE = 60;
export const MAX_GROUP = 36;
export const MAX_SUMMARY = 160;
export const MAX_DETAILS = 6_000;
export const PROJECTS_PER_PAGE = 12;

export const statuses = [
  "No status",
  "On track",
  "At risk",
  "Blocked",
  "Done",
] as const;

export type Topic = {
  id: string;
  name: string;
  hidden: boolean;
  group?: string;
};
export type Cell = {
  status: (typeof statuses)[number];
  summary: string;
  details: string;
};
export type Cells = Record<string, Cell>;
export type Project = Pick<PluginProject, "id" | "name" | "slug"> & {
  deleted?: boolean;
};

export function projectPath(workspaceId: string, project: Project) {
  const section = project.deleted ? "retained" : "projects";
  return `/workspaces/${encodeURIComponent(workspaceId)}/${section}/${encodeURIComponent(project.id)}`;
}

// Each column makes its own permission-checked request, including in MCP.
export function projectPage(projects: Project[], page: number) {
  const start = (page - 1) * PROJECTS_PER_PAGE;
  return projects.slice(start, start + PROJECTS_PER_PAGE);
}

export type ProjectUpdates = {
  project: Project;
  path: string;
  cells: Cells | undefined;
  error: Error | null;
  retry: () => void;
};

export const emptyCell: Cell = {
  status: "No status",
  summary: "",
  details: "",
};
