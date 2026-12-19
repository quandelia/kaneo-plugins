import { Button, Input, Spinner } from "@kaneo/plugin-sdk/ui";
import {
  isPluginApiError,
  type WorkspacePageProps,
} from "@kaneo/plugin-sdk/web";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Failure, failureMessage } from "../Failure.js";
import { Overview } from "../overview/Overview.js";
import { useWorkspaceData, useProjectUpdates, useRecord } from "../queries.js";
import { type Topic, PROJECTS_PER_PAGE, projectPage } from "./model.js";
import { groupTopics } from "./groups.js";
import { TopicTable } from "./TopicTable.js";
import { TopicEditor } from "./TopicEditor.js";

/*
 * Workspace data and inline project navigation
 */
export function Portfolio({ workspaceId }: WorkspacePageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!selectedId) opener.current?.focus({ preventScroll: true });
  }, [selectedId]);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const path = `/workspaces/${encodeURIComponent(workspaceId)}/columns`;
  const topics = useRecord<Topic[]>(path);
  const { projects, capabilities, retained } = useWorkspaceData(workspaceId);
  const rights = capabilities.isError ? undefined : capabilities.data;
  const live = projects.data ?? [];
  const activeIds = new Set(live.map((p) => p.id));
  const deleted =
    rights?.deleteWorkspace && retained.isSuccess
      ? retained.data.filter((p) => !activeIds.has(p.id))
      : [];
  const all = [...live, ...deleted];

  const groups = groupTopics(
    topics.data?.filter((topic) => !topic.hidden) ?? [],
  );
  const search = filter.trim().toLowerCase();
  const matches = all.filter((p) =>
    `${p.name} ${p.slug}`.toLowerCase().includes(search),
  );
  const pages = Math.ceil(matches.length / PROJECTS_PER_PAGE);
  const current = Math.min(page, pages || 1);
  const columns = useProjectUpdates(
    projectPage(matches, current),
    groups.length > 0,
  );
  const failed = columns.filter((column) => column.error);
  const loadError = projects.error ?? topics.error;

  if (loadError)
    return (
      <Failure
        title="Couldn’t load Portfolio"
        error={loadError}
        retry={() => {
          if (projects.error) void projects.refetch();
          if (topics.error) void topics.refetch();
        }}
      />
    );
  if (!projects.data || !topics.data)
    return (
      <div className="kp-message">
        <Spinner />
      </div>
    );

  const selected = matches.find((project) => project.id === selectedId);
  const editable = !!rights?.updateProjects;

  // Keep the table mounted so returning restores both scroll axes and the filter.
  const table = (
    <section className="kp-portfolio" hidden={!!selected}>
      <div className="kp-toolbar">
        <h1>
          Portfolio <span className="kp-count">{all.length}</span>
        </h1>
        {pages > 1 && (
          <nav className="kp-row" aria-label="Project pages">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Previous projects"
              disabled={current === 1}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </Button>
            <span className="kp-muted" aria-live="polite">
              {current} / {pages}
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Next projects"
              disabled={current === pages}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </Button>
          </nav>
        )}
        <Input
          className="kp-filter"
          aria-label="Filter projects"
          placeholder="Filter projects…"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}
        />
        {rights?.manageSettings && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Manage topics
          </Button>
        )}
      </div>
      {rights?.deleteWorkspace &&
        retained.error &&
        !(
          isPluginApiError(retained.error) && retained.error.status === 403
        ) && (
          <div role="alert" className="kp-row">
            Couldn’t check for deleted projects.
            <Button
              size="sm"
              variant="outline"
              onClick={() => void retained.refetch()}
            >
              Try again
            </Button>
          </div>
        )}
      {failed[0]?.error && (
        <div role="alert" className="kp-row">
          <span>
            Couldn’t load updates for{" "}
            {failed.map(({ project }) => project.name).join(", ")}.{" "}
            {failureMessage(failed[0].error)}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => failed.forEach((column) => column.retry())}
          >
            Try again
          </Button>
        </div>
      )}
      {editing && (
        <TopicEditor
          path={path}
          initial={topics.data}
          close={() => setEditing(false)}
        />
      )}
      {!groups.length && (
        <p className="kp-muted">
          {rights?.manageSettings
            ? "Add a topic in Manage topics to start tracking updates."
            : "No visible topics."}
        </p>
      )}
      <div className="kp-scroll" key={current}>
        {columns.length ? (
          <TopicTable
            columns={columns}
            groups={groups}
            editable={editable}
            onOpen={(project, button) => {
              opener.current = button;
              setSelectedId(project.id);
            }}
          />
        ) : (
          <p className="kp-message">
            {filter ? "No matching projects." : "No active projects."}
          </p>
        )}
      </div>
    </section>
  );

  return (
    <>
      {capabilities.isError && (
        <div className="kp-message" role="alert">
          Couldn’t load permissions. Showing read-only data.
          <Button
            size="sm"
            variant="outline"
            onClick={() => void capabilities.refetch()}
          >
            Try again
          </Button>
        </div>
      )}
      {table}
      {selected && (
        <Overview
          workspaceId={workspaceId}
          project={selected}
          editable={editable && !selected.deleted}
          onBack={() => setSelectedId(null)}
        />
      )}
    </>
  );
}
