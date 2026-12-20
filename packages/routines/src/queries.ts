import {
  useCurrentUser,
  useKaneoApi,
  usePlugin,
  usePluginApi,
} from "@kaneo/plugin-sdk/web";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { Checklist, Routine } from "./model.js";

type Project = { id: string; name: string; slug: string };
type Capabilities = { updateTasks: boolean; updateProjects: boolean };
export type Row = Routine &
  Omit<Checklist, "rows"> & {
    project: Project;
    path: string;
  };
const policy = { retry: false, gcTime: 0 } as const;

/*
 * Ask Kaneo for the current member's projects. Scope every query to the
 * user and workspace and discard stale results on authorization errors.
 */
export function useChecklist(selected: string) {
  const api = useKaneoApi();
  const plugin = usePluginApi();
  const { id, workspaceId } = usePlugin();
  const user = useCurrentUser();
  const scope = [id, user?.id, workspaceId];
  const workspace = encodeURIComponent(workspaceId);
  const metadata = useQuery({
    ...policy,
    queryKey: scope,
    queryFn: () =>
      Promise.all([
        api.get<Project[]>("/project?workspaceId=" + workspace),
        api.get<Capabilities>(`/workspace/${workspace}/capabilities`),
      ]),
  });
  const [projects, permissions] = metadata.isError
    ? [[], undefined]
    : (metadata.data ?? [[], undefined]);
  const active = projects
    .filter((p) => !selected || p.id === selected)
    .map((project) => ({
      project,
      path: `/workspaces/${workspace}/projects/${encodeURIComponent(project.id)}`,
    }));
  const lists = useQueries({
    queries: active.map(({ path }) => ({
      ...policy,
      queryKey: [...scope, path],
      queryFn: () => plugin.get<Checklist>(path),
    })),
  });
  const rows: Row[] = lists.flatMap(({ data, isError }, i) => {
    const source = active[i];
    if (isError || !data || !source) return [];
    return data.rows.map((row) => ({
      ...row,
      ...source,
      field: data.field,
      canComplete: data.canComplete,
      canReopen: data.canReopen,
    }));
  });
  return {
    projects,
    permissions,
    rows,
    loading: metadata.isPending || lists.some((q) => q.isPending),
    error:
      metadata.isError ||
      lists.some((q) => q.isError) ||
      (!!selected && !active.length && !metadata.isPending),
    retry: () => {
      void metadata.refetch();
      for (const list of lists) if (list.isError) void list.refetch();
    },
  };
}
