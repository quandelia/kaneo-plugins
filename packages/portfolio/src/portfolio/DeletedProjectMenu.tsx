import { Menu } from "@base-ui/react/menu";
import { Button } from "@kaneo/plugin-sdk/ui";
import { usePluginApi } from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Trash2 } from "lucide-react";
import { useState } from "react";
import { failureMessage } from "../Failure.js";
import { useScope } from "../queries.js";
import { Dialog } from "./Dialog.js";
import { projectPath, type Project } from "./model.js";

export function DeletedProjectMenu({ project }: { project: Project }) {
  const [confirm, setConfirm] = useState(false);
  const client = useQueryClient();
  const scope = useScope();
  const api = usePluginApi();
  const remove = useMutation({
    networkMode: "always",
    mutationFn: () => api.delete(projectPath(scope[2], project)),
    onSuccess() {
      client.setQueryData<Project[]>([...scope, "retained"], (previous) =>
        previous?.filter((p) => p.id !== project.id),
      );
    },
  });
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          render={<Button size="icon-xs" variant="ghost" />}
          aria-label={`Actions for ${project.name}`}
        >
          <Ellipsis size={16} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={4} className="z-50">
            <Menu.Popup className="kp-actions">
              <Menu.Item
                onClick={() => {
                  remove.reset();
                  setConfirm(true);
                }}
              >
                <Trash2 size={15} /> Delete Portfolio data
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {confirm && (
        <Dialog
          title="Delete Portfolio data?"
          busy={remove.isPending}
          onClose={() => setConfirm(false)}
        >
          <p className="kp-muted">
            This permanently removes the overview and all updates for{" "}
            <strong>{project.name}</strong>, including notes on hidden topics.
            You can’t undo this.
          </p>
          {remove.error && (
            <p role="alert">
              {failureMessage(
                remove.error,
                "Couldn’t confirm the project was deleted. Refresh Portfolio and try again.",
              )}
            </p>
          )}
          <footer>
            <Button
              size="sm"
              variant="outline"
              disabled={remove.isPending}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Deleting…" : "Delete Portfolio data"}
            </Button>
          </footer>
        </Dialog>
      )}
    </>
  );
}
