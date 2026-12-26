#!/usr/bin/env bash
# Runs layer 3 in lanes (ADR-0920): starts <lanes> X displays and runs the command with them named in
# EXGRID_DISPLAYS, so Playwright drives one worker on each, every one with a host, a demo API server
# and a clipboard of its own (hosting.mjs). Linux, as xvfb-run is, which it stands in for.
#
#   lanes.sh <lanes> <command…>
#   lanes.sh 4 npx playwright test --project=chrome
#   lanes.sh 4 ./counted-run.sh 3 features.spec.mjs --project=chrome
#
# Run from tests/browser. The command's exit is this script's, and the displays end with it.
set -euo pipefail

lanes=${1:-}
if ! [[ "${lanes}" =~ ^[1-9][0-9]*$ ]] || [ "$#" -lt 2 ]; then
    echo "usage: lanes.sh <lanes> <command…>, with one lane or more" >&2
    exit 2
fi
shift

scratch=$(mktemp -d)
servers=()
finish() {
    kill "${servers[@]}" 2>/dev/null || true
    wait "${servers[@]}" 2>/dev/null || true
    rm -rf "${scratch}"
}
trap finish EXIT

# Each server picks a display number no other has, and writes it once it takes connections. The screen is
# larger than any window the suite opens, so the chrome-150 project (ADR-0053: Chrome at
# --force-device-scale-factor=1.5, its viewport left to the window) gets its 1280x800 window whole,
# 1920x1200 device pixels.
for ((lane = 1; lane <= lanes; lane++)); do
    Xvfb -displayfd 3 -screen 0 2560x1600x24 -nolisten tcp 3>"${scratch}/${lane}" 2>"${scratch}/${lane}.log" &
    servers+=($!)
done

displays=()
for ((lane = 1; lane <= lanes; lane++)); do
    until [ -s "${scratch}/${lane}" ]; do
        if ! kill -0 "${servers[lane - 1]}" 2>/dev/null; then
            echo "lanes.sh: the X server of lane ${lane} did not start:" >&2
            cat "${scratch}/${lane}.log" >&2
            exit 1
        fi
        sleep 0.05
    done
    displays+=(":$(<"${scratch}/${lane}")")
done

EXGRID_DISPLAYS="${displays[*]}" DISPLAY="${displays[0]}" "$@"
