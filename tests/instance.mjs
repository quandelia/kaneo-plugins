import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Use the separate Compose test stack, never the interactive preview.
const origin = "http://127.0.0.1:18185";
export const api = origin + "/api";

/*
 * Each account keeps its own session. The HTTP tests use it directly and
 * the MCP tests use it to issue a key and verify writes independently.
 */
export async function account(name) {
  const plugin = "/plugins/kaneo-" + name;
  const email = `${name}-${randomUUID()}@example.invalid`;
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
    password: randomUUID(),
  });

  async function createWorkspace() {
    const { id } = await send("/auth/organization/create", "POST", {
      name: name + " test",
      slug: "test-" + randomUUID(),
    });
    const enable = (enabled) =>
      send(`${plugin}/workspace/${id}`, "PUT", { enabled });
    return { id, base: `${plugin}/workspaces/${id}`, enable };
  }

  async function addMember(workspaceId, projectId, role = "viewer") {
    const member = await account(name);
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
  return { send, request, email, createWorkspace, addMember };
}
