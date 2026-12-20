import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Button } from "@kaneo/plugin-sdk/ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
};

export function Dialog({
  title,
  busy,
  onClose,
  children,
  className = "",
}: Props) {
  return (
    <BaseDialog.Root
      open
      disablePointerDismissal
      onOpenChange={(next, details) => {
        if (
          busy ||
          (details.reason === "escape-key" && details.event.defaultPrevented)
        ) {
          details.cancel();
          return;
        }
        if (!next) onClose();
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="kp-backdrop" />
        <BaseDialog.Viewport className="kp-viewport">
          <BaseDialog.Popup
            className={`kp-dialog ${className}`}
            onKeyDown={(event) => {
              // dnd-kit listens on document. Let it handle arrows and Escape during a drag.
              if (!event.currentTarget.querySelector("[data-dragging]")) return;
              event.preventBaseUIHandler();
              if (event.key === "Escape") event.preventDefault();
            }}
          >
            <BaseDialog.Title>{title}</BaseDialog.Title>
            {children}
            <BaseDialog.Close
              render={<Button size="icon" variant="ghost" />}
              className="kp-close"
              aria-label="Close"
              disabled={busy}
            >
              <X size={16} />
            </BaseDialog.Close>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
