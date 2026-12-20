#!/usr/bin/env node
import { createMcpServer } from "@kaneo/mcp";
import { normalizeBaseUrl } from "@kaneo/mcp/normalize-base-url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerPortfolioTools } from "./tools.js";

if (process.argv[2] !== "mcp") {
  console.error("Usage: kaneo-portfolio mcp");
  process.exit(1);
}

const baseUrl = normalizeBaseUrl(process.env.KANEO_API_URL ?? "");
const apiKey = process.env.KANEO_API_KEY;
if (!baseUrl || !apiKey?.trim()) {
  console.error("Set KANEO_API_URL and KANEO_API_KEY to run Portfolio MCP.");
  process.exit(1);
}

// Kaneo creates its own private HTTP client. Use the same API key for plugin routes.
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method: body === undefined ? "GET" : "PUT",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      `Kaneo ${response.status}: ${error?.error ?? error?.message ?? response.statusText}`,
    );
  }
  return response.json();
}

const server = createMcpServer();
registerPortfolioTools(server, request);
await server.connect(new StdioServerTransport());
