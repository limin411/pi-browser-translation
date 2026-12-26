#!/usr/bin/env bash
set -euo pipefail

# Offline mock pi CLI fixture skeleton for W01-W04 tests.
if [[ "${1:-}" == "--version" ]]; then
  echo "pi 0.0.0-mock"
  exit 0
fi

echo "Not implemented: tests/fixtures/mock-pi.sh" >&2
exit 1
