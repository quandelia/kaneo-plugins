#!/usr/bin/env bash
set -euo pipefail

# The HTTP and MCP tests only connect to this disposable, loopback-only port.
export PREVIEW_PORT=18185
PREVIEW_PASSWORD=$(openssl rand -hex 32)
PREVIEW_AUTH_SECRET=$(openssl rand -hex 32)
export PREVIEW_PASSWORD PREVIEW_AUTH_SECRET
stack=(docker compose -p "kaneo-plugins-checks-$$" -f compose.preview.yaml)
trap '"${stack[@]}" down -v' EXIT
"${stack[@]}" up -d --wait --wait-timeout 120
npm run test:integration --workspaces
