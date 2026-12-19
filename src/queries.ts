import {
  useCurrentUser,
  useKaneoApi,
  usePlugin,
  usePluginApi,
} from "@kaneo/plugin-sdk/web";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  projectPath,
  type Cells,
  type Project,
  type ProjectUpdates,
} from "./portfolio/model.js";

// Drop data when a view unmounts and leave failed requests to the user to retry.
const queryDefaults = {
  retry: false,
  gcTime: 0,
  networkMode: "always",
} as const;

// The host shares its query cache with plugins and across workspace switches.
export function useScope() {
  const { id, workspaceId } = usePlugin();
  const user = useCurrentUser();
  return [id, user?.id, workspaceId] as const;
}

export function useRecord<T>(path: string) {
  const api = usePluginApi();
  const scope = useScope();
  const queryKey = [...scope, path];
  const query = useQuery({
    queryKey,
    queryFn: () => api.get<T>(path),
    ...queryDefaults,
  });
  return {
    data: query.data,
    error: query.error,
    refetch: query.refetch,
    queryKey,
  };
}

// One guarded request per project supplies every topic row in its column.
export function useProjectUpdates(
  projects: Project[],
  enabled: boolean,
): ProjectUpdates[] {
  const api = usePluginApi();
  const scope = useScope();
  const [, , workspaceId] = scope;
  const columns = projects.map((project) => ({
    project,
    path: `${projectPath(workspaceId, project)}/cells`,
  }));
  const results = useQueries({
    queries: columns.map(({ path }) => ({
      queryKey: [...scope, path],
      queryFn: () => api.get<Cells>(path),
      enabled,
      ...queryDefaults,
    })),
  });
  return columns.map((column, i) => ({
    ...column,
    cells: results[i]?.data,
    error: results[i]?.error ?? null,
    retry: () => void results[i]?.refetch(),
  }));
}

/*
 * Native Kaneo data used by the workspace page
 */
export function useWorkspaceData(workspaceId: string) {
  const api = useKaneoApi();
  const plugin = usePluginApi();
  const scope = useScope();
  const workspace = encodeURIComponent(workspaceId);
  const projects = useQuery({
    queryKey: [...scope, "projects"],
    queryFn: () => api.get<Project[]>(`/project?workspaceId=${workspace}`),
    ...queryDefaults,
  });
  const capabilities = useQuery({
    queryKey: [...scope, "capabilities"],
    queryFn: () =>
      api.get<{
        updateProjects: boolean;
        manageSettings: boolean;
        deleteWorkspace: boolean;
      }>(`/workspace/${workspace}/capabilities`),
    ...queryDefaults,
  });
  const retained = useQuery({
    queryKey: [...scope, "retained"],
    queryFn: () => plugin.get<Project[]>(`/workspaces/${workspace}/retained`),
    enabled: !!capabilities.data?.deleteWorkspace && !capabilities.isError,
    ...queryDefaults,
  });
  return { projects, capabilities, retained };
}
