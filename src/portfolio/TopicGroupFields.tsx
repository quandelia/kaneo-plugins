import { Button, Input } from "@kaneo/plugin-sdk/ui";
import { Plus } from "lucide-react";
import { DragRow } from "./DragRow.js";
import { MAX_GROUP, MAX_TITLE, type Topic } from "./model.js";
import type { DraftGroup } from "./topic-draft.js";

type Props = {
  group: DraftGroup;
  index: number;
  ungrouped: boolean;
  canAdd: boolean;
  savedIds: ReadonlySet<string>;
  onChange: (group: DraftGroup) => void;
  onUngroup: () => void;
};

export function TopicGroupFields({
  group,
  index,
  ungrouped,
  canAdd,
  savedIds,
  onChange,
  onUngroup,
}: Props) {
  const { name, topics } = group;
  const label = ungrouped ? "Ungrouped" : name || "New group";

  function changeTopics(next: Topic[]) {
    onChange({ ...group, topics: next });
  }

  return (
    <div className="kp-draft-group">
      {ungrouped ? (
        index > 0 && <strong>Ungrouped</strong>
      ) : (
        <DragRow id={group.id} label={label} position={{ group: index }}>
          <Input
            required={topics.length > 0}
            pattern={topics.length ? ".*\\S.*" : undefined}
            aria-label={`Group ${index + 1}`}
            placeholder="Group name"
            maxLength={MAX_GROUP}
            value={name}
            onChange={(e) => onChange({ ...group, name: e.target.value })}
          />
          <Button type="button" size="sm" variant="ghost" onClick={onUngroup}>
            {topics.length ? "Ungroup" : "Remove"}
          </Button>
        </DragRow>
      )}
      {topics.map((topic, i) => {
        const saved = savedIds.has(topic.id);
        return (
          <DragRow
            key={topic.id}
            id={topic.id}
            label={topic.name || "New topic"}
            position={{ group: index, topic: i }}
          >
            <Input
              aria-label={`${label} topic ${i + 1}`}
              placeholder="Topic name"
              required
              pattern=".*\S.*"
              maxLength={MAX_TITLE}
              value={topic.name}
              onChange={(e) =>
                changeTopics(topics.with(i, { ...topic, name: e.target.value }))
              }
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                changeTopics(
                  saved
                    ? topics.with(i, { ...topic, hidden: !topic.hidden })
                    : topics.toSpliced(i, 1),
                )
              }
            >
              {saved ? (topic.hidden ? "Show" : "Hide") : "Remove"}
            </Button>
          </DragRow>
        );
      })}
      <DragRow
        id={`end:${group.id}`}
        label={`end of ${label}`}
        position={{ group: index, topic: topics.length }}
        end
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!canAdd}
          onClick={() =>
            changeTopics([
              ...topics,
              { id: crypto.randomUUID(), name: "", hidden: false },
            ])
          }
        >
          <Plus size={14} /> Add topic
        </Button>
      </DragRow>
    </div>
  );
}
