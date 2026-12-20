# Kaneo Portfolio

Compare Kaneo projects by topic. Each project has a column and a Markdown overview. Track status, summaries and notes in the table or through [MCP](#kaneo-mcp).

![Portfolio comparing five projects across priorities, product, distribution and traction](docs/portfolio.png)

Use the official [Kaneo nightly](https://github.com/usekaneo/kaneo/pkgs/container/kaneo) `ghcr.io/usekaneo/kaneo:nightly-61cd1b3` built from [commit 61cd1b3](https://github.com/usekaneo/kaneo/commit/61cd1b301a78a15abe322bfccdbdbc4931208438). Its plugin loader reports version `2.50.0`, which is why the package declares that exact engine. Stable releases 2.50.0, 2.52.0 and 2.53.0 lack the external plugin loader.

## Try it locally

From the repository root, use Node.js 24+, npm, OpenSSL and Docker Compose v2 with inline config support. Keep the generated `.env` private and reuse it.

```sh
npm ci --ignore-scripts
npm run check
if [ ! -f .env ]; then
  (umask 077 && printf 'PREVIEW_PASSWORD=%s\nPREVIEW_AUTH_SECRET=%s\n' \
    "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
fi
docker compose -f compose.preview.yaml up -d --wait
```

1. Create an account and workspace in [local Kaneo](http://127.0.0.1:18184).
2. Enable **Settings → Workspace → Plugins → Portfolio**.
3. Click **+** beside **Projects** to create a project.
4. Open **Portfolio → Manage topics**. Add a topic or choose **Use startup template**, then **Save topics**.

## Using Portfolio

- Click a cell to edit it or a project name to open its overview. Editing the overview leaves Kaneo’s project description unchanged.
- Filter across all projects by name or code. Portfolio loads 12 columns per page. Collapse a group to see blocked and at-risk counts on that page.
- In **Manage topics**, drag topics between groups. Drop on **Add topic** to append. With a handle focused, use **Space** to pick up or drop, **↑** and **↓** to move, **Esc** to cancel.
- With no groups, the startup template organizes 21 topics. It reuses matching topics and keeps custom ones.

## Install in an existing Kaneo instance

Run the following in your **Kaneo configuration directory** with Node.js 24 or later.

```sh
npm install --save-exact --ignore-scripts @quandelia/kaneo-portfolio@0.1.0
```

Create `kaneo.config.mjs` there. For an existing config, add the import and append `portfolio()` to the plugins list.

```js
import portfolio from "@quandelia/kaneo-portfolio";

export default { plugins: [portfolio()] };
```

Check the configuration from that directory without connecting to a database.

```sh
docker run --rm --network none -v "$PWD:/kaneo:ro" ghcr.io/usekaneo/kaneo:nightly-61cd1b3 kaneo plugin check
```

Mount the directory including `node_modules` read-only at `/kaneo` in the same Kaneo image. Set `KANEO_CONFIG=/kaneo/kaneo.config.mjs`. Restart the API, reload Kaneo and enable Portfolio in **Settings → Workspace → Plugins** for each workspace that needs it.

## Kaneo MCP

The stdio command adds five tools to `@kaneo/mcp@0.1.14` on one connection. Kaneo’s HTTP endpoint at `/api/mcp` stays unchanged.

1. Set `KANEO_API_URL` and `KANEO_API_KEY` in the client’s environment. For the preview, use `http://127.0.0.1:18184` and a key from **Settings → Account → Developer**.
2. Replace the Kaneo launch command with `/absolute/path/to/node_modules/.bin/kaneo-portfolio mcp`. From a built checkout, use `node /absolute/path/to/dist/mcp/index.js mcp`.
3. Restart the client. Verify `whoami` and `list_workspaces`. Each Portfolio tool requires `workspaceId`.

| Tool | Usage |
| --- | --- |
| `get_portfolio` | Read topics (including hidden ones) and 12 projects per page. Start with `page: 1` and follow `pagination.totalPages`, or filter by `projectId`. |
| `update_portfolio_cell` | Pass `projectId`, `topicId` and any of `status`, `summary` or `details`. Omit fields to keep them. Use `""` to clear text. |
| `update_portfolio_topics` | Send the last list as `previous` and the revised list as `topics`. Keep existing IDs. For new topics, supply `name`, `hidden: false` and optional `group`. Hide saved topics instead of deleting them. |
| `get_project_overview` | Read Markdown for `projectId`. |
| `update_project_overview` | Replace the document for `projectId` with `markdown`. |

On a topic conflict (409), refresh the list and reapply your changes.

## Permissions and limits

Project read access lets you view Portfolio. Markdown skips HTML and images. Each request body is limited to 128 KiB.

| Record | Permission to save | Limit |
| --- | --- | --- |
| Topics | Manage workspace settings | 64 including hidden topics. Topic names up to 60 characters, groups up to 36 |
| Cells | Read and update project | 160 characters for summaries, 6,000 for notes |
| Overviews | Update project | 20,000 characters |

Portfolio stores one topic list per workspace and up to 64 cells, one overview and a short project label per project in Kaneo’s plugin store. Clearing the last update and overview removes the label. Hiding a topic or disabling Portfolio keeps the data.

### Deleted projects

After you delete a Kaneo project, its saved updates and overview stay in a read-only **Deleted** column for workspace owners. Open the column menu and confirm **Delete Portfolio data** to remove them permanently, including hidden notes. Shared topics stay intact. Archived projects are excluded. If Portfolio never saw the project name, it shows the ID.

Review and cleanup require an owner’s browser session. The server checks SDK permissions and uses the same local Kaneo API to confirm ownership and project status. No scheduler or database credentials are required. If verification fails, cleanup is blocked.

### Concurrent edits and moves

Cell edits merge by field within one API process. The last save wins for the same field or overview. Separate processes do not share the queue.

Kaneo moves the project first. Portfolio then matches topics by name, ignoring case. Conflicts or topic limits can stop the transfer. Interrupted moves may leave copies in both workspaces. Check Kaneo’s logs if notes are missing.

## Development

`npm run check` runs lint, formatting checks, type checks, unit tests and the build. Use `npm run format` to format code.

<details>
<summary>Preview and integration tests</summary>

Stop the preview with `docker compose -f compose.preview.yaml stop`. Resume with `docker compose -f compose.preview.yaml up -d --wait`. After code changes, rebuild and reload.

```sh
npm run build
docker compose -f compose.preview.yaml up -d --force-recreate --no-deps --wait kaneo
```

With the build and `.env` ready, start a separate Kaneo instance on port 18185. Tests create disposable accounts and API keys. The last command removes the test database.

```sh
PREVIEW_PORT=18185 docker compose -p kaneo-portfolio-checks -f compose.preview.yaml up -d --wait
npm run test:integration
PREVIEW_PORT=18185 docker compose -p kaneo-portfolio-checks -f compose.preview.yaml down -v
```

</details>

<details>
<summary>Rebuild the vendored SDK</summary>

In the pinned Kaneo checkout, run `pnpm install --frozen-lockfile`. In `packages/plugin-sdk`, run `pnpm run build` and `npm pack --ignore-scripts`. The MIT-licensed `@kaneo/plugin-sdk@0.1.0` archive in `vendor/` is for development only.

</details>

## Releases

Update the package version, lockfile and [changelog](CHANGELOG.md) together. Tag a reviewed commit on `production` as `vX.Y.Z`. CI checks the installed archive, stages it on npm and prepares a draft GitHub release. Approve the package on npm with 2FA before publishing the GitHub release.

Report security issues through the [private reporting instructions](SECURITY.md).

## License

Copyright © 2026 Quandelia. [AGPL-3.0-only](LICENSE) · [Third-party notices](NOTICE.md)
