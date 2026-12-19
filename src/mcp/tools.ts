import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  type Project,
  MAX_TOPICS,
  PROJECTS_PER_PAGE,
  projectPage,
} from "../portfolio/model.js";
import {
  cellUpdate,
  overviewUpdate,
  topic,
  topicChanges,
} from "../validation.js";

const id = z.string().regex(/^[\w-]+$/);
const project = z.strictObject({ workspaceId: id, projectId: id });
const workspacePath = (workspaceId: string) =>
  `/plugins/kaneo-portfolio/workspaces/${workspaceId}`;
const projectPath = (workspaceId: string, projectId: string) =>
  `${workspacePath(workspaceId)}/projects/${encodeURIComponent(projectId)}`;

function result(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

export function registerPortfolioTools(
  server: McpServer,
  request: <T>(path: string, body?: unknown) => Promise<T>,
) {
  /*
   * Start with the projects Kaneo lists for this caller. The optional
   * project ID only narrows that list, including for restricted viewers.
   */
  server.registerTool(
    "get_portfolio",
    {
      description: `Read topics (including hidden ones) and active projects with cells by topic ID. Filter by projectId or request ${PROJECTS_PER_PAGE} projects per page. Start at page 1 and follow pagination.totalPages.`,
      inputSchema: project
        .partial({ projectId: true })
        .extend({ page: z.int().positive().optional() }),
      annotations: { readOnlyHint: true },
    },
    async ({ workspaceId, projectId, page = 1 }) => {
      const topics = await request(`${workspacePath(workspaceId)}/columns`);
      const projects = await request<Project[]>(
        `/project?workspaceId=${workspaceId}`,
      );
      const selected = projectId
        ? projects.filter((p) => p.id === projectId)
        : projects;
      const projectsWithCells = await Promise.all(
        projectPage(selected, page).map(async ({ id, name, slug }) => ({
          id,
          name,
          slug,
          cells: await request(`${projectPath(workspaceId, id)}/cells`),
        })),
      );
      return result({
        topics,
        projects: projectsWithCells,
        pagination: {
          page,
          totalPages: Math.ceil(selected.length / PROJECTS_PER_PAGE),
          totalProjects: selected.length,
        },
      });
    },
  );

  server.registerTool(
    "update_portfolio_cell",
    {
      description:
        "Set a topic's status, summary or Markdown details. Omitted fields are preserved. Use an empty string to clear text.",
      inputSchema: cellUpdate.safeExtend({
        ...project.shape,
        topicId: z.uuid(),
      }),
    },
    async ({ workspaceId, projectId, topicId, ...changes }) => {
      const path = `${projectPath(workspaceId, projectId)}/cells/${topicId}`;
      return result(await request(path, changes));
    },
  );

  // Assign IDs only to new topics. Existing IDs link every project to its notes.
  server.registerTool(
    "update_portfolio_topics",
    {
      description:
        "Pass the exact topics from get_portfolio as previous and the complete new order as topics. Keep existing IDs, omit id for new topics, set group to move, and hide instead of deleting.",
      inputSchema: z.strictObject({
        workspaceId: id,
        previous: topicChanges.shape.previous,
        topics: z.array(topic.partial({ id: true })).max(MAX_TOPICS),
      }),
    },
    async ({ workspaceId, previous, topics }) => {
      const columns = topics.map((item) => ({
        ...item,
        id: item.id ?? randomUUID(),
      }));
      return result(
        await request(`${workspacePath(workspaceId)}/columns`, {
          previous,
          columns,
        }),
      );
    },
  );

  /*
   * Project overview documents
   */
  server.registerTool(
    "get_project_overview",
    {
      description: "Read a project's Portfolio overview in Markdown.",
      inputSchema: project,
      annotations: { readOnlyHint: true },
    },
    async ({ workspaceId, projectId }) =>
      result(await request(`${projectPath(workspaceId, projectId)}/overview`)),
  );

  server.registerTool(
    "update_project_overview",
    {
      description:
        "Replace the full Portfolio overview with Markdown. The native project description is unchanged.",
      inputSchema: project.extend(overviewUpdate.shape),
    },
    async ({ workspaceId, projectId, markdown }) =>
      result(
        await request(`${projectPath(workspaceId, projectId)}/overview`, {
          markdown,
        }),
      ),
  );
}
