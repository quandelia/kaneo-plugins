#!/usr/bin/env bash
set -euo pipefail

# Pack the build that just passed the tests. Install it outside the workspace.
out=$1
mkdir -p "$out/host"
npm pack --workspaces --ignore-scripts --pack-destination "$out"
cd "$out/host"
npm install --ignore-scripts --no-save --no-audit --no-fund ../*.tgz
KANEO_API_URL=http://127.0.0.1:18185 KANEO_API_KEY=offline \
  node_modules/.bin/kaneo-portfolio mcp </dev/null
cat > kaneo.config.mjs <<'EOF'
import portfolio from "@quandelia/kaneo-portfolio";
import routines from "@quandelia/kaneo-routines";
export default { plugins: [portfolio(), routines()] };
EOF
docker run --rm --network none -v "$PWD:/kaneo:ro" \
  ghcr.io/usekaneo/kaneo:nightly-61cd1b3@sha256:2e0d752d2d657f8632169b50c4d1eede15a584119636efd6981ceabd18328146 kaneo plugin check
