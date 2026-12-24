#!/bin/bash
# Runs a command with the production env of eas.json and without .env.local, so local builds and OTA updates
# carry the same EXPO_PUBLIC_* values:  scripts/prod-env.sh <command…>
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(node -p "Object.entries(require('./eas.json').build.production.env).map(([k,v])=>'export '+k+'='+JSON.stringify(v)).join('\n')")"
export EXPO_NO_DOTENV=1
exec "$@"
