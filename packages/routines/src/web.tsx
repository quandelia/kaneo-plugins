import {
  defineWeb,
  useCurrentUser,
  useOpenTask,
  usePluginApi,
  usePreferences,
  useToast,
} from "@kaneo/plugin-sdk/web";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Pencil } from "lucide-react";
import { useState, useEffect } from "react";
import { noOpenColumn, periods } from "./model.js";
import { PeriodEditor } from "./PeriodEditor.js";
import { useChecklist, type Row } from "./queries.js";
import { formatDate, groupRows } from "./views.js";
import "./web.css";

function disabledReason(row: Row, writable: boolean, pending: boolean) {
  if (row.repeating) return "Repeat is on. Manage this series in Kaneo.";
  if (!writable) return "Read only";
  if (row.completed && !row.canReopen) return noOpenColumn;
  if (!row.completed && !row.canComplete)
    return "Choose the final column in Kaneo.";
  return pending ? "Saving changes…" : "";
}

/*
 * Both views use the refreshed native task state after each write.
 */
function Checklist() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    const timer = setTimeout(
      () => setNow(new Date()),
      next.getTime() - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [now]);
  const [selected, select] = useState("");
  const [completed, showCompleted] = useState(false);
  const [upcoming, setUpcoming] = useState(false);
  const [year, setYear] = useState(now.getFullYear());
  const [period, setPeriod] = useState(periods[Math.floor(now.getMonth() / 3)]);
  const [weeks, setWeeks] = useState(6);
  const [group, setGroup] = useState<"Week" | "Month">("Week");
  const [editing, edit] = useState<Row | null>(null);
  const { weekStartsOn } = usePreferences();
  const { projects, permissions, rows, loading, error, retry } =
    useChecklist(selected);
  const groups = groupRows(
    rows,
    upcoming
      ? { weeks, group, weekStart: weekStartsOn }
      : { period: period + " " + year },
    completed,
    now,
  );
  const years = new Set([
    year,
    now.getFullYear() - 1,
    now.getFullYear(),
    now.getFullYear() + 1,
  ]);
  for (const row of rows)
    if (row.period) years.add(Number(row.period.slice(-4)));

  const plugin = usePluginApi();
  const open = useOpenTask();
  const toast = useToast();
  const cache = useQueryClient();
  const change = useMutation({
    mutationFn: ({ row, value }: { row: Row; value?: string }) => {
      const path = row.path + "/tasks/" + encodeURIComponent(row.id);
      return value === undefined
        ? plugin.put(path + (row.completed ? "/reopen" : "/complete"))
        : plugin.put(path + "/period", { period: value });
    },
    onSuccess: () => edit(null),
    onError: (err) => toast.error(err.message),
    onSettled: async (_, __, { row }) => {
      await cache.invalidateQueries({
        predicate: (q) =>
          q.queryKey.includes(row.path) ||
          q.queryKey.includes(row.id) ||
          q.queryKey.includes(row.projectId),
      });
    },
  });

  function taskRow(row: Row) {
    const action = row.completed ? "Reopen" : "Complete";
    const reason = disabledReason(
      row,
      !!permissions?.updateTasks,
      change.isPending,
    );
    const fieldIssue =
      row.field === "conflict"
        ? "Check the Routine period field in project settings."
        : row.field === "missing" && !permissions?.updateProjects
          ? "Ask a project editor to add a Routine period text field."
          : "";
    return (
      <li key={row.id} className="kr-row">
        <input
          type="checkbox"
          checked={row.completed}
          title={reason || action + " task"}
          aria-label={action + " " + row.title + (reason ? ". " + reason : "")}
          disabled={!!reason}
          onChange={() => change.mutate({ row })}
        />
        <button className="kr-open" onClick={() => open(row.id)}>
          <span className="kr-name">
            <span className={row.completed ? "kr-done" : undefined}>
              {row.title}
            </span>
            {!selected && <small>{row.project.name}</small>}
            {row.repeating && <small title={reason}>Repeat on</small>}
          </span>
          <span className="kr-date">
            {row.dueDate
              ? formatDate.format(new Date(row.dueDate))
              : "No due date"}
          </span>
          <small className="kr-ticket">
            {row.number !== null && row.project.slug + "-" + row.number}
          </small>
        </button>
        <button
          className="kr-period"
          aria-label={"Edit period for " + row.title}
          title={fieldIssue || row.period || "Assign period"}
          disabled={
            !!fieldIssue || !permissions?.updateTasks || change.isPending
          }
          onClick={() => edit(row)}
        >
          {upcoming || !row.period ? (
            (row.period ?? "Set period")
          ) : (
            <Pencil size={15} />
          )}
        </button>
      </li>
    );
  }

  return (
    <section
      className={upcoming ? "kr-page kr-upcoming" : "kr-page"}
      aria-label="Routines"
    >
      <header>
        <div className="kr-flex">
          <h1>Routines</h1>
          <select
            aria-label="Project"
            value={selected}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="kr-flex">
          <div className="kr-tabs">
            <button aria-pressed={!upcoming} onClick={() => setUpcoming(false)}>
              By period
            </button>
            <button aria-pressed={upcoming} onClick={() => setUpcoming(true)}>
              Upcoming
            </button>
          </div>
          <label>
            <input
              type="checkbox"
              checked={completed}
              onChange={(e) => showCompleted(e.target.checked)}
            />
            Show completed
          </label>
        </div>
        <div className="kr-flex">
          {upcoming ? (
            <>
              <select
                aria-label="Weeks ahead"
                value={weeks}
                onChange={(e) => setWeeks(Number(e.target.value))}
              >
                {Array.from({ length: 52 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    Next {n} {n === 1 ? "week" : "weeks"}
                  </option>
                ))}
              </select>
              <select
                aria-label="Group by"
                value={group}
                onChange={(e) =>
                  setGroup(e.target.value === "Month" ? "Month" : "Week")
                }
              >
                <option value="Week">Group by: Week</option>
                <option value="Month">Group by: Month</option>
              </select>
            </>
          ) : (
            <>
              <select
                aria-label="Year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              >
                {[...years].sort().map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
              {periods.map((p) => (
                <button
                  key={p}
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                >
                  {p}
                </button>
              ))}
            </>
          )}
        </div>
      </header>
      {error && (
        <p role="alert">
          Some projects could not be loaded.{" "}
          <button onClick={retry}>Retry</button>
        </p>
      )}
      {groups.map(([heading, items]) => (
        <section key={heading}>
          <h2 className={heading === "Overdue" ? "kr-overdue" : undefined}>
            {heading}
          </h2>
          <ul>{items.map(taskRow)}</ul>
        </section>
      ))}
      {loading && <output>Loading routines…</output>}
      {!loading && !error && !groups.length && (
        <output>
          {rows.length
            ? "No routines match these filters."
            : "Add the Recurring obligation label to a task to see it here."}
        </output>
      )}
      {editing && (
        <PeriodEditor
          row={editing}
          yearFallback={year}
          close={() => edit(null)}
          busy={change.isPending}
          save={(value) => change.mutate({ row: editing, value })}
        />
      )}
    </section>
  );
}

export default defineWeb({
  pages: [
    {
      id: "routines",
      title: "Routines",
      icon: CalendarDays,
      component: function Routines({ workspaceId }) {
        const user = useCurrentUser();
        return <Checklist key={workspaceId + ":" + user?.id} />;
      },
    },
  ],
});
