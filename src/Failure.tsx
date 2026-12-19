import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@kaneo/plugin-sdk/ui";
import { isPluginApiError } from "@kaneo/plugin-sdk/web";
import { useState } from "react";

// A proxy can return HTML or internal details. Only show messages we control.
export function failureMessage(error: Error, conflict?: string) {
  const status = isPluginApiError(error) ? error.status : undefined;
  switch (status) {
    case 400:
      return "Check the names, values and length limits before saving.";
    case 401:
      return "Your session has expired. Sign in again to continue.";
    case 403:
      return "You don’t have permission to do this. Ask a workspace admin for access.";
    case 404:
      return "The project or Portfolio is no longer available in this workspace.";
    case 409:
      return (
        conflict ??
        "The saved data changed. Refresh Portfolio before trying again."
      );
    case 413:
      return "This update is too large. Shorten it and save again.";
    case 429:
      return "Too many requests. Wait a moment and try again.";
    default:
      return status
        ? "The server returned an error. Try again in a moment."
        : "Couldn’t reach Kaneo. Check your connection and try again.";
  }
}

/*
 * Use a single alert dialog for a blocked page or overview. Editors that
 * already have a dialog show their error beside the save action instead.
 */
export function Failure({
  title,
  error,
  retry,
  onDismiss,
}: {
  title: string;
  error: Error;
  retry: () => void;
  onDismiss?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const message = failureMessage(error);
  const canRetry =
    !isPluginApiError(error) || error.status >= 500 || error.status === 429;
  const dismiss = () => {
    setOpen(false);
    onDismiss?.();
  };
  if (!open)
    return (
      <div className="kp-message" role="alert">
        {title}. {message}{" "}
        <Button size="sm" variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  return (
    <AlertDialog.Root
      open
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="kp-backdrop" />
        <AlertDialog.Viewport className="kp-viewport">
          <AlertDialog.Popup className="kp-dialog">
            <AlertDialog.Title>{title}</AlertDialog.Title>
            <AlertDialog.Description className="kp-muted">
              {message} {onDismiss && "Your draft is still open."}
            </AlertDialog.Description>
            <footer>
              <Button
                size="sm"
                variant={canRetry ? "outline" : "default"}
                onClick={dismiss}
              >
                {onDismiss ? "Keep editing" : "Close"}
              </Button>
              {canRetry && (
                <Button size="sm" onClick={retry}>
                  Try again
                </Button>
              )}
            </footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
