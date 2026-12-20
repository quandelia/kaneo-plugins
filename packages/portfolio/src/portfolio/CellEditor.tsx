import { Button, Input, Textarea } from "@kaneo/plugin-sdk/ui";
import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { failureMessage } from "../Failure.js";
import { Markdown } from "../Markdown.js";
import { useScope } from "../queries.js";
import { Dialog } from "./Dialog.js";
import {
  type Cell,
  type Cells,
  type Topic,
  MAX_DETAILS,
  MAX_SUMMARY,
} from "./model.js";
import { StatusSelect } from "./StatusSelect.js";

type Props = {
  title: string;
  path: string;
  topic: Topic;
  initial: Cell;
  editable: boolean;
  close: () => void;
};

/*
 * Keep edits separate from the displayed cell. Sending the full draft would
 * overwrite notes saved by another editor while the dialog was open.
 */
export function CellEditor({
  title,
  path,
  topic,
  initial,
  editable,
  close,
}: Props) {
  const [changes, setChanges] = useState<Partial<Cell>>({});
  const draft = { ...initial, ...changes };
  const [preview, setPreview] = useState(!editable || !!initial.details);
  const api = usePluginApi();
  const client = useQueryClient();
  const scope = useScope();
  function edit<K extends keyof Cell>(key: K, value: Cell[K]) {
    const next = { ...changes, [key]: value };
    if (value === initial[key]) delete next[key];
    setChanges(next);
  }

  const save = useMutation({
    networkMode: "always",
    mutationFn: () => api.put<Cell>(`${path}/${topic.id}`, changes),
    onSuccess(saved) {
      client.setQueryData<Cells>([...scope, path], (old) => ({
        ...old,
        [topic.id]: saved,
      }));
      close();
    },
  });
  const canSave =
    editable && !save.isPending && Object.keys(changes).length > 0;
  return (
    <Dialog
      title={`${title} · ${topic.name}`}
      busy={save.isPending}
      onClose={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) save.mutate();
        }}
      >
        <fieldset disabled={save.isPending || !editable} className="kp-stack">
          <StatusSelect
            value={draft.status}
            disabled={save.isPending || !editable}
            onChange={(status) => edit("status", status)}
          />
          <label htmlFor="kp-summary">
            <span className="kp-row">
              Summary
              <span className="kp-muted">
                {draft.summary.length} / {MAX_SUMMARY}
              </span>
            </span>
            <Input
              id="kp-summary"
              placeholder="What changed?"
              value={draft.summary}
              maxLength={MAX_SUMMARY}
              onChange={(e) => edit("summary", e.target.value)}
            />
          </label>
          <div className="kp-row">
            <span>
              Details{" "}
              <span className="kp-muted">
                {draft.details.length} / {MAX_DETAILS.toLocaleString()}
              </span>
            </span>
            {editable && (
              <Button
                variant="ghost"
                size="xs"
                type="button"
                onClick={() => setPreview(!preview)}
              >
                {preview ? "Edit Markdown" : "Preview"}
              </Button>
            )}
          </div>
          {preview ? (
            <Markdown text={draft.details || "No details yet."} />
          ) : (
            <Textarea
              aria-label="Details"
              placeholder="Add context in Markdown…"
              value={draft.details}
              maxLength={MAX_DETAILS}
              onChange={(e) => edit("details", e.target.value)}
            />
          )}
        </fieldset>
        {save.error && (
          <p role="alert">
            Couldn’t save.{" "}
            {failureMessage(
              save.error,
              "This topic was hidden or removed. Copy your draft before refreshing Portfolio.",
            )}
          </p>
        )}
        <footer>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={save.isPending}
            onClick={close}
          >
            {editable ? "Cancel" : "Close"}
          </Button>
          {editable && (
            <Button type="submit" size="sm" disabled={!canSave}>
              {save.isPending ? "Saving…" : "Save update"}
            </Button>
          )}
        </footer>
      </form>
    </Dialog>
  );
}
