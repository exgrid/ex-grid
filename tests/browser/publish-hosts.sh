#!/usr/bin/env bash
# Publishes the hosts layer 3 drives into hosts/ at the repository's root, for EXGRID_HOSTS to name
# (playwright.config.mjs): `react`, `wasm`, `server`, and `api`, the demo API server beside each of them (ADR-0069).
# It takes the npm workspace's dependencies, installed before.
#
# - The .NET ones are what `dotnet publish -c Release` writes, which is how a Consumer deploys, but for the .br and .gz
#   copies beside their files (ADR-0920): static-host.mjs, which serves WebAssembly's here, sends none of them, and to a
#   page the Server host's own compression changes nothing.
# - The React one is the Script Core and its React adapter built from source by Vite, as a Consumer's bundler builds
#   them, into static files (ADR-0350 section 13).
# - The .NET ones share nearly every project, so one run of MSBuild builds and publishes all three, beside the build of
#   the React one. No analyzer runs: none changes what is built, and the jobs that build the solution run them all.
#   Not `--no-build` after a build: the WebAssembly host's page then keeps the placeholders for the names of the scripts
#   it starts, and nothing starts it.
set -euo pipefail
cd "$(dirname "$0")/../.."
rm -rf hosts
mkdir hosts

(cd samples/ExGrid.DemoHost.React && npm run typecheck && npm run build && cp -r dist ../../hosts/react) &
react=$!

# A solution is published into each project's own folder, where a file of an earlier build would stay.
published=(wasm:ExGrid.DemoHost server:ExGrid.DemoHost.Server api:ExGrid.DemoApi)
into() { echo "dotnet/samples/${1#*:}/bin/Release/net10.0/publish"; }
for host in "${published[@]}"; do rm -rf "$(into "${host}")"; done
(cd dotnet && dotnet publish hosts.slnf -c Release -p:CompressionEnabled=false -p:RunAnalyzers=false)
for host in "${published[@]}"; do mv "$(into "${host}")" "hosts/${host%%:*}"; done

wait "${react}"
