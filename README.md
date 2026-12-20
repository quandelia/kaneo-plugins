# Kaneo Routines

See existing tasks labeled **Recurring obligation** in one workspace checklist. Use **All projects** or choose a project you can access. Open a row to work on its original Kaneo card.

- **By period** uses a native, optional **Routine period** text field. Use **Set period** or the pencil to assign, change or clear a value such as `Q4 2026` or `Annual 2026`. A Q4 filing due in January stays in Q4. Missing or invalid values appear under **Unassigned** in every period.
- **Upcoming** groups due dates by week or month in your local time. Choose 1–52 weeks starting today, with six weeks selected initially. Overdue tasks appear first. Undated tasks remain in By period. **Show completed** works in both views.
- A checkbox moves one task to its final column. If several columns are final, Routines uses a unique final `done` column. For ambiguous workflows, completed tasks or tasks with **Repeat** enabled, use the native card. Routines rechecks Repeat before updating status. Kaneo has separate read and update calls, so avoid changing Repeat concurrently with completion.
- To hide routines on a regular Tasks board, use **Labels → exclude → Recurring obligation** there. Routines leaves board settings alone.

## Installation

Use Node.js 24+ and the [Kaneo nightly at 61cd1b3](https://github.com/usekaneo/kaneo/commit/61cd1b301a78a15abe322bfccdbdbc4931208438). Its external plugin loader reports version 2.50.0.

In the directory mounted at `/kaneo`, run `npm install --save-exact --ignore-scripts @quandelia/kaneo-routines@0.1.0`. Add the import and append the plugin to the existing list in `kaneo.config.mjs`.

```js
import routines from "@quandelia/kaneo-routines";

export default { plugins: [routines()] };
```

Check the directory with the pinned image and `kaneo plugin check`. Set `KANEO_CONFIG=/kaneo/kaneo.config.mjs`, restart Kaneo and enable Routines in **Settings → Workspace → Plugins**.

Kaneo authorizes every request as the signed-in member. The plugin reads active projects, board and planned tasks, and their native fields. Edits require task update and label read access. The first period save also requires project update permission to add the optional field if absent. Existing fields must be unique, optional text with no default. No separate database, service token or scheduler is used.

## Development

The MIT-licensed development SDK in `vendor` is packed from the pinned Kaneo checkout. Run `npm ci --ignore-scripts` followed by `npm run check`. To test against disposable local data on port 18186, use an unused checkout and Docker Compose.

```sh
if [ ! -f .env ]; then
  (umask 077 && printf 'PREVIEW_PASSWORD=%s\nPREVIEW_AUTH_SECRET=%s\n' \
    "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
fi
docker compose -f compose.preview.yaml up -d --wait
npm run test:integration
docker compose -f compose.preview.yaml down -v
```

Run `npm pack` to check and build a release. The first release uses the tested archive directly. After npm trusted publishing is configured, production tags of the form `vX.Y.Z` stage the checked archive for maintainer approval.

Copyright © 2026 Quandelia. [AGPL-3.0-only](LICENSE). Dependency notices ship in the built package.
