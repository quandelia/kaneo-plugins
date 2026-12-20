import {
  useCurrentUser,
  useKaneoApi,
  usePlugin,
  usePluginApi,
} from "@kaneo/plugin-sdk/web";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  selectedProject,
  type Project,
  type Checklist,
  type Routine,
} from "./model.js";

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
export function useChecklist() {
  const api = useKaneoApi();
  const plugin = usePluginApi();
  const { id, workspaceId } = usePlugin();
  const user = useCurrentUser();
  const scope = [id, user?.id, workspaceId];
  const workspace = encodeURIComponent(workspaceId);
  const key = scope.join(":") + ":project";
  const [saved, setSaved] = useState(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  });

  function select(projectId: string) {
    setSaved(projectId);
    try {
      localStorage.setItem(key, projectId);
    } catch {
      // The selection still works when browser storage is disabled.
    }
  }

  const metadata = useQuery({
    ...policy,
    queryKey: scope,
    enabled: !!user,
    queryFn: () =>
      Promise.all([
        api.get<Project[]>("/project?workspaceId=" + workspace),
        api.get<Capabilities>(`/workspace/${workspace}/capabilities`),
      ]),
  });
  const [projects, permissions] = metadata.isError
    ? [[], undefined]
    : (metadata.data ?? [[], undefined]);
  const project = selectedProject(projects, saved);
  const path = project
    ? `/workspaces/${workspace}/projects/${encodeURIComponent(project.id)}`
    : "";
  const list = useQuery({
    ...policy,
    queryKey: [...scope, path],
    enabled: !!project?.statistics.totalTasks,
    queryFn: () => plugin.get<Checklist>(path),
  });
  const data = list.data;
  const rows: Row[] =
    project && data && !list.isError
      ? data.rows.map((row) => ({
          ...row,
          project,
          path,
          field: data.field,
          canComplete: data.canComplete,
          canReopen: data.canReopen,
        }))
      : [];
  return {
    projects,
    selected: project?.id ?? "",
    select,
    permissions,
    rows,
    loading: metadata.isPending || list.isLoading,
    error: metadata.isError || list.isError,
    retry: () => {
      void metadata.refetch();
      if (list.isError) void list.refetch();
    },
  };
}
