#!/usr/bin/env bash
# Starts each host that publish-hosts.sh left in hosts/, all at once, and holds it to one test (host-starts.mjs).
set -euo pipefail
cd "$(dirname "$0")"
EXGRID_HOSTS=$(realpath ../../hosts)
export EXGRID_HOSTS EXGRID_HEADLESS=1

started=()
for host in react wasm server; do
    # The demo API server beside each clears the folder it starts in, and Playwright the one it writes to.
    EXGRID_HOSTING=${host} EXGRID_DEMO_DATA=$(mktemp -d) npx playwright test --config host-starts.config.mjs \
        --project=chrome --output "test-results/starts-${host}" &
    started+=($!)
done
for each in "${started[@]}"; do wait "${each}"; done
