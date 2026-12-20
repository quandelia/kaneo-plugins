import { Button, Spinner, Textarea } from "@kaneo/plugin-sdk/ui";
import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Failure } from "../Failure.js";
import { Markdown } from "../Markdown.js";
import { useRecord } from "../queries.js";
import { projectPath, type Project } from "../portfolio/model.js";
import { MAX_OVERVIEW } from "./model.js";

type Props = {
  workspaceId: string;
  project: Project;
  editable: boolean;
  onBack: () => void;
};

/*
 * The SDK's Textarea has no ref. Focus it when the user opens the editor.
 */
function focusEditor(form: HTMLFormElement | null) {
  form?.querySelector("textarea")?.focus();
}

/*
 * Project overview and Markdown editor
 */
export function Overview({ workspaceId, project, editable, onBack }: Props) {
  const api = usePluginApi();
  const client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus(), []);
  const path = `${projectPath(workspaceId, project)}/overview`;
  const {
    data: overview,
    queryKey,
    error,
    refetch,
  } = useRecord<{ markdown: string }>(path);
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    networkMode: "always",
    mutationFn: (markdown: string) =>
      api.put<{ markdown: string }>(path, { markdown }),
    onSuccess(saved) {
      client.setQueryData(queryKey, saved);
      setDraft(null);
    },
  });

  return (
    <section className="kp-overview">
      <div className="kp-toolbar">
        <Button
          size="sm"
          variant="ghost"
          onClick={onBack}
          disabled={draft !== null}
        >
          <ArrowLeft size={15} /> Portfolio
        </Button>
        <span className="kp-muted" aria-hidden="true">
          /
        </span>
        <h1 ref={heading} tabIndex={-1}>
          {project.name}
        </h1>
        {project.deleted && (
          <span className="kp-muted">Deleted · Read only</span>
        )}
      </div>
      <div className="kp-toolbar">
        <h2>Overview</h2>
        {draft === null && editable && !error && overview && (
          <Button
            size="sm"
            variant="outline"
            aria-label="Edit overview"
            onClick={() => {
              save.reset();
              setDraft(overview.markdown);
            }}
          >
            Edit
          </Button>
        )}
      </div>
      {draft !== null ? (
        <form
          ref={focusEditor}
          onSubmit={(event) => {
            event.preventDefault();
            if (editable && !save.isPending) save.mutate(draft);
          }}
        >
          <Textarea
            aria-label="Project overview"
            value={draft}
            placeholder="Write the project overview in Markdown…"
            maxLength={MAX_OVERVIEW}
            disabled={save.isPending}
            onChange={(e) => setDraft(e.target.value)}
          />
          {save.error && (
            <Failure
              title="Couldn’t save the overview"
              error={save.error}
              retry={() => save.mutate(draft)}
              onDismiss={save.reset}
            />
          )}
          <footer>
            <span className="kp-muted">
              {draft.length.toLocaleString()} / {MAX_OVERVIEW.toLocaleString()}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={save.isPending || !editable}
            >
              {save.isPending ? "Saving…" : "Save overview"}
            </Button>
          </footer>
        </form>
      ) : error ? (
        <Failure
          title="Couldn’t load the overview"
          error={error}
          retry={() => void refetch()}
        />
      ) : !overview ? (
        <Spinner />
      ) : overview.markdown ? (
        <Markdown text={overview.markdown} />
      ) : (
        <p className="kp-muted">No overview yet.</p>
      )}
    </section>
  );
}
