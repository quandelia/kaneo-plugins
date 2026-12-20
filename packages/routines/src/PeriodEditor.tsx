import { useEffect, useRef } from "react";
import { periods } from "./model.js";
import type { Row } from "./queries.js";

export function PeriodEditor({
  row,
  yearFallback,
  close,
  save,
  busy,
}: {
  row: Row;
  yearFallback: number;
  close: () => void;
  save: (period: string) => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [period, year] = row.period?.split(" ") ?? [];
  return (
    <dialog
      ref={ref}
      className="kr-editor"
      aria-labelledby="kr-title"
      onCancel={close}
    >
      <h2 id="kr-title">Routine period</h2>
      <p>{row.title}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          save(`${data.get("period")} ${data.get("year")}`);
        }}
      >
        <div className="kr-flex">
          <select
            required
            name="period"
            aria-label="Period"
            defaultValue={period ?? ""}
          >
            <option value="" disabled>
              Period
            </option>
            {periods.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <input
            required
            type="number"
            aria-label="Year"
            name="year"
            min={1000}
            max={9999}
            defaultValue={year ?? yearFallback}
          />
        </div>
        {row.field === "missing" && (
          <p>
            Saving adds an optional Routine period field to {row.project.name}.
          </p>
        )}
        <footer className="kr-flex">
          {row.period && (
            <button type="button" disabled={busy} onClick={() => save("")}>
              Clear
            </button>
          )}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Save
          </button>
        </footer>
      </form>
    </dialog>
  );
}
