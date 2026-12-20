# Kaneo plugins

Two independent packages for the external plugin loader in [Kaneo nightly 61cd1b3](https://github.com/usekaneo/kaneo/commit/61cd1b301a78a15abe322bfccdbdbc4931208438). The loader reports 2.50.0.

| Plugin | Package | Original release | Future tag format |
| --- | --- | --- | --- |
| [Portfolio](packages/portfolio) compares projects and adds MCP tools | [@quandelia/kaneo-portfolio](https://www.npmjs.com/package/@quandelia/kaneo-portfolio) | [0.1.0](https://github.com/quandelia/kaneo-portfolio/tree/v0.1.0) | `portfolio-vX.Y.Z` |
| [Routines](packages/routines) groups labeled tasks by period or due date | [@quandelia/kaneo-routines](https://www.npmjs.com/package/@quandelia/kaneo-routines) | [0.1.0](https://github.com/quandelia/kaneo-routines/tree/v0.1.0) | `routines-vX.Y.Z` |

Both original histories are part of this repository. Their original tags stay in the source repositories. See each package for installation instructions. The root workspace is private.

## Development

Use Node.js 24+, npm, OpenSSL and Docker Compose v2 with inline config support. Run commands at the repository root.

```sh
npm ci --ignore-scripts
npm run check
npm run test:integration
```

The check runs lint, type checks, unit tests and both builds. Integration tests start a disposable Kaneo and PostgreSQL stack on loopback port 18185 and remove the test stack and volume on exit. To check a single plugin, use `npm run check -w packages/routines` or `npm run check -w packages/portfolio`.

Both plugins share the MIT-licensed SDK in `vendor/`. To rebuild it from the pinned Kaneo checkout, run `pnpm install --frozen-lockfile`, then `pnpm run build` and `npm pack --ignore-scripts` in `packages/plugin-sdk`.

### Interactive preview

After building both plugins, create local secrets once and start the preview.

```sh
if [ ! -f .env ]; then
  (umask 077 && printf 'PREVIEW_PASSWORD=%s\nPREVIEW_AUTH_SECRET=%s\n' \
    "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
fi
docker compose -f compose.preview.yaml up -d --wait
```

Create a workspace at [127.0.0.1:18184](http://127.0.0.1:18184) and enable either or both plugins under **Settings → Workspace → Plugins**. After a rebuild, run `docker compose -f compose.preview.yaml up -d --force-recreate --no-deps --wait kaneo`. Stop with `docker compose -f compose.preview.yaml stop`.

## Release one plugin

1. Bump only the selected workspace version and update the root lockfile. Merge the reviewed change into `production`.
2. Push the matching tag from that commit. For example, a Routines version of 0.1.1 uses `routines-v0.1.1`. Never reuse a published version.
3. [CI](.github/workflows/release.yml) checks both packages and saves only the archive matching the tag. Download and unpack that artifact. From its directory, stage the single tested tarball with `npm stage publish ./quandelia-kaneo-routines-0.1.1.tgz --access public --ignore-scripts`, substituting the actual file name.
4. Approve the staged package on npm with 2FA and verify the published integrity before updating any installation. The workflow never changes deployment pins.

Optional automated staging is independent for each package. An npm owner can add a GitHub Actions trusted publisher for `quandelia/kaneo-plugins` with workflow `release.yml` and **stage publish** permission only. Then set the matching GitHub Actions repository variable `STAGE_PORTFOLIO` or `STAGE_ROUTINES` to `true`. Skip manual staging for that package. Maintainer approval is still required.

[Security reporting](SECURITY.md) · [AGPL-3.0-only](LICENSE)
