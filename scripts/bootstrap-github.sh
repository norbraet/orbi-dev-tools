#!/usr/bin/env bash
set -euo pipefail

# Direct invocations share the CLI's target verification and scope selection.
if [[ -n "${ORBI_DEV_TOOLS_LABELS_FILE:-}${ORBI_DEV_TOOLS_MILESTONES_FILE:-}${ORBI_DEV_TOOLS_PROJECT_FILE:-}${ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS:-}${ORBI_DEV_TOOLS_RELEASE_BRANCH:-}${ORBI_DEV_TOOLS_INTEGRATION_BRANCH:-}" ]]; then
  echo "Move legacy ORBI_DEV_TOOLS_* overrides into .orbi-dev-tools.json before running bootstrap." >&2
  exit 1
fi
script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec node "$script_directory/../bin/orbi-dev-tools.mjs" bootstrap-github "$@"
