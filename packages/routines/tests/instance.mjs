import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Only run against the disposable Compose instance.
const origin = "http://127.0.0.1:18186";
export const api = origin + "/api";
const plugin = "/plugins/kaneo-routines";

export async function account() {
  const email = `routines-${randomUUID()}@example.invalid`;
  const password = randomUUID();
  const cookies = new Map();
  async function request(path, method, data) {
    const response = await fetch(api + path, {
      method,
      signal: AbortSignal.timeout(10_000),
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: Array.from(cookies, ([k, v]) => k + "=" + v).join("; "),
      },
      body: JSON.stringify(data),
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      cookies.set(pair.split("=")[0], pair.slice(pair.indexOf("=") + 1));
    }
    return response;
  }
  async function send(path, method = "GET", data = undefined, expected = 200) {
    const response = await request(path, method, data);
    assert.equal(
      response.status,
      expected,
      `${method} ${path} expected ${expected}, received ${response.status}`,
    );
    if (expected === 200) return response.json();
  }
  await send("/auth/sign-up/email", "POST", {
    name: "Local test",
    email,
    password,
  });

  async function createWorkspace() {
    const { id } = await send("/auth/organization/create", "POST", {
      name: "Routines test",
      slug: "test-" + randomUUID(),
    });
    const enable = (enabled) =>
      send(`${plugin}/workspace/${id}`, "PUT", { enabled });
    return { id, base: `${plugin}/workspaces/${id}`, enable };
  }

  async function addMember(workspaceId, projectId, role = "viewer") {
    const member = await account();
    const invite = await send("/auth/organization/invite-member", "POST", {
      organizationId: workspaceId,
      role,
      email: member.email,
      projectAccess: "selected",
      projectIds: [projectId],
    });
    await member.send("/auth/organization/accept-invitation", "POST", {
      invitationId: invite.id,
    });
    return member;
  }
  return { send, request, email, password, createWorkspace, addMember };
}

/*
 * Two private projects, one viewer restricted to the first.
 */
export async function fixture() {
  const owner = await account();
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
