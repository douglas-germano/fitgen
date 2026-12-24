#!/bin/bash
# Publishes an over-the-air update (JS and images only) to the installed apps with the same "version" in app.json.
#   scripts/ota.sh "O que mudou"              # Android and iPhone
#   scripts/ota.sh "O que mudou" android      # one platform
# Native changes (new library with native code, plugins, icon, splash) need a new build and a new "version".
set -euo pipefail
message="${1:?diga o que mudou: scripts/ota.sh \"mensagem\" [android|ios|all]}"
exec "$(dirname "$0")/prod-env.sh" npx eas-cli@latest update --channel production --environment production \
  --platform "${2:-all}" --message "$message" --non-interactive
