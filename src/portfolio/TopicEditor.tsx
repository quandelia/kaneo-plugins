import { Button } from "@kaneo/plugin-sdk/ui";
import { isPluginApiError, usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { failureMessage } from "../Failure.js";
import { useScope } from "../queries.js";
import { Dialog } from "./Dialog.js";
import { startupTopics } from "./groups.js";
import { type Topic, MAX_TOPICS } from "./model.js";
import { TopicGroupFields } from "./TopicGroupFields.js";
import { TopicDrag } from "./TopicDrag.js";
import { draftGroups, draftTopics, moveRow, ungroup } from "./topic-draft.js";

type Props = { path: string; initial: Topic[]; close: () => void };

/*
 * All edits, including template additions, stay in the dialog until Save topics.
 */
export function TopicEditor({ path, initial, close }: Props) {
  // Keep the original revision for conflict checks even when the table refetches.
  const [previous] = useState(initial);
  const [groups, setGroups] = useState(() => draftGroups(initial));
  const list = useRef<HTMLFieldSetElement>(null);
  const api = usePluginApi();
  const scope = useScope();
  const client = useQueryClient();
  const save = useMutation({
    networkMode: "always",
    mutationFn: () =>
      api.put<Topic[]>(path, { previous, columns: draftTopics(groups) }),
    onSuccess(saved) {
      client.setQueryData([...scope, path], saved);
      close();
    },
  });

  // Refetch only after dismissal so a failed refresh cannot unmount the draft.
  function dismiss() {
    if (isPluginApiError(save.error) && save.error.status === 409) {
      void client.invalidateQueries({ queryKey: [...scope, path] });
    }
    close();
  }

  const savedIds = new Set(previous.map((topic) => topic.id));
  const last = groups.length - 1;
  const topics = groups.flatMap((group) => group.topics);
  const count = topics.length;
  const titles = topics
    .map((topic) => topic.name.trim().toLowerCase())
    .filter(Boolean);
  const populated = groups
    .slice(0, last)
    .filter((group) => group.topics.length);
  const names = new Set(
    populated.map((group) => group.name.trim().toLowerCase()),
  );
  let error = "";
  if (count > MAX_TOPICS) error = `Keep up to ${MAX_TOPICS} topics.`;
  else if (names.size !== populated.length)
    error = "Each group needs a unique name.";
  else if (new Set(titles).size !== titles.length)
    error = "Each topic needs a unique name, including hidden topics.";

  return (
    <Dialog
      title="Manage topics"
      className="kp-manager"
      busy={save.isPending}
      onClose={dismiss}
    >
      <p className="kp-muted">
        {count} / {MAX_TOPICS} topics, including hidden ones. Drag handles to
        move topics or groups.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!error && !save.isPending) save.mutate();
        }}
      >
        <TopicDrag
          list={list}
          move={(from, to) => setGroups(moveRow(groups, from, to))}
        >
          <fieldset
            ref={list}
            className="kp-scroll-list"
            disabled={save.isPending}
          >
            {last === 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const topics = startupTopics(draftTopics(groups));
                  setGroups(draftGroups(topics));
                }}
              >
                Use startup template
              </Button>
            )}
            {groups.map((group, i) => (
              <TopicGroupFields
                key={group.id}
                group={group}
                index={i}
                ungrouped={i === last}
                canAdd={count < MAX_TOPICS}
                savedIds={savedIds}
                onChange={(next) => setGroups(groups.with(i, next))}
                onUngroup={() => setGroups(ungroup(groups, i))}
              />
            ))}
          </fieldset>
        </TopicDrag>
        {populated.length < last && (
          <p className="kp-muted">Empty groups disappear when you save.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {save.error && (
          <p role="alert">
            Couldn’t save.{" "}
            {failureMessage(
              save.error,
              "Topics changed while you were editing. Reopen Manage topics to see the latest list.",
            )}
          </p>
        )}
        <footer>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={save.isPending || last >= MAX_TOPICS}
            onClick={() => {
              list.current?.scrollTo(0, 0);
              setGroups([
                { id: crypto.randomUUID(), name: "", topics: [] },
                ...groups,
              ]);
            }}
          >
            <Plus size={14} /> Add group
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={save.isPending}
            onClick={dismiss}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={save.isPending || !!error}>
            {save.isPending ? "Saving…" : "Save topics"}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
