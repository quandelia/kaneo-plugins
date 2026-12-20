import { account } from "../../../tests/instance.mjs";

/*
 * Two private projects, one viewer restricted to the first.
 */
export async function fixture() {
  const owner = await account("routines");
  const { send } = owner;
  const ws = await owner.createWorkspace();
  await ws.enable(true);
  async function project(name, slug) {
    const { id } = await send("/project", "POST", {
      name,
      slug,
      workspaceId: ws.id,
      icon: "Layout",
    });
    return { id, path: ws.base + "/projects/" + id };
  }
  const first = await project("Studio", "STU");
  const second = await project("Private lab", "LAB");
  async function card(project, title, dueDate, recurrence, labeled = true) {
    const task = await send("/task/" + project.id, "POST", {
      title,
      description: "Source note",
      priority: "no-priority",
      status: "to-do",
      dueDate,
      recurrence,
    });
    if (labeled)
      await send("/label", "POST", {
        workspaceId: ws.id,
        name: "Recurring obligation",
        color: "#2563eb",
        taskId: task.id,
      });
    return { ...task, path: project.path + "/tasks/" + task.id };
  }
  const vat = await card(first, "Quarterly filing", "2027-01-25T11:00:00Z");
  const overdue = await card(first, "Annual review", "2026-12-15T11:00:00Z");
  const unassigned = await card(first, "Inspect premises");
  const repeat = await card(first, "Monthly check", "2026-12-24T11:00:00Z", {
    frequency: "monthly",
    interval: 1,
    timeZone: "Europe/Brussels",
  });
  const general = await card(
    first,
    "General work",
    undefined,
    undefined,
    false,
  );
  const secret = await card(
    second,
    "Internal inventory",
    "2026-12-22T11:00:00Z",
  );
  const viewer = await owner.addMember(ws.id, first.id);
  return {
    owner,
    viewer,
    ws,
    first,
    second,
    vat,
    overdue,
    unassigned,
    repeat,
    general,
    secret,
  };
}
