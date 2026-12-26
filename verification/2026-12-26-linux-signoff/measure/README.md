# The browser and circuit measurements for the 0.7.0 sign-off

Date: 2026-12-26 (UTC), on the start of the machine of 11:30:00 that day, which held throughout. Made in pairs, each
measurement for X and then for 0.6.0's code, `040a625c` ([`../v0.6.0-code/`](../v0.6.0-code/README.md)), back to
back: the browser's and the circuit's
first at 12:21 and 12:27, the .NET ones at 12:32 and 12:36 and once more from 13:58 to 14:03, touch from 12:40 to 13:16, PF-8 at 12:41
and 12:56, LV-15 alone from 13:11 to 13:13; and then with 0.6.0's code first, PF-8 at 13:16 and 13:31 and the browser's at 13:46 and
13:52. The code measured is X, `afb7564f9`. Observational: recorded, never gated (Definition of Done §1, §22
Step 6). What the numbers say is in [`../results.md`](../results.md), Step 6.

## Method

As 0.6.0's record ([`../../2026-12-21-linux-signoff/measure/README.md`](../../2026-12-21-linux-signoff/measure/README.md)),
by the same `measure6.sh` (`prepare`, `run`, `pf8`), `lv15x.sh` and `touch19.sh`, run in pairs by `meas.sh` and
`meas2.sh` (the project's files keep them):

- **Machine**: a cloud container, Intel Xeon @ 2.10 GHz, 4 vCPUs, up from 11:30:00 UTC
  ([`machine-measure.log`](machine-measure.log)); Ubuntu 24.04.5 LTS, Linux 6.18; .NET SDK 11.0.100-rc.1 through
  nix, the .NET 10.0.12 runtime for the hosts, which stay `net10.0`; Node 26.12.1; Playwright 1.66.1, and for
  0.6.0's code its own, 1.65.2, both driving Chrome for Testing 159.0.8154.112 as `chrome`, headed under xvfb at 2560×1600. No two measurements ran at once.
  0.6.0's record was measured in Chrome 158, on a machine of the same kind and clock.
- **The hosts are run as published**, `dotnet <dll>`: the demo API, the Server host and the generator of the CSV
  are published or built in Release; the Server host's runs take them through `EXGRID_HOSTS`.
- **PV-21, DA-17 and LV-15**: the DemoHost published in Release as WebAssembly, trimmed, without AOT
  ([`pv21/publish.log`](pv21/publish.log)), served by `tests/browser/static-host.mjs` on port 5440; the demo API
  on 8440 with `EXGRID_DEMO_TRADES=1000000`. The CSV is the page's own export of a million trades
  ([`pv21/csvgen.log`](pv21/csvgen.log)). `measure-pivot.spec.mjs`, all seven tests passed
  ([`pv21/run.log`](pv21/run.log)); then `measure-live.spec.mjs` ([`lv15/run.log`](lv15/run.log)), and alone three
  more times, its hosts started afresh each time (`lv15/again-<n>.log`, `again-<n>-metrics.json`).
- **SRV-6 and SH-19 on a circuit**: on the Server host, published, port 5498:
  [`measure-server.log`](measure-server.log) and [`measure-sheet.log`](measure-sheet.log).
- **The four above, a second time, 0.6.0's code first** ([`run2/`](run2/), and
  [`../v0.6.0-code/measure/run2/`](../v0.6.0-code/measure/run2/)): so that no code has
  always the second place.
- **RT-19**: X's `tests/browser/measure-touch.spec.mjs` with `EXGRID_MEASURE=touch`, `EXGRID_HOSTING=server` and
  `EXGRID_HOSTS` naming each code's published hosts, three times for each code (`rt19/run-<n>.log`,
  `metrics-<n>.json`).
- **[`metrics.json`](metrics.json)** is the four runs' records of the first pair in one file, merged by key, none
  overwriting another; [`run2/metrics.json`](run2/metrics.json) the second pair's.
- **PF-8**: `spikes/render-bench/tools/cdp-core.mjs` against Bench.React built by Vite and served by
  `vite preview` on 5496, and against Bench.Client published in Release and served on 5495, in
  `/usr/bin/google-chrome --headless=new` on CDP port 9333, five rounds each, one arm at a time.
  [`pf8/`](pf8/) is X's first run and [`pf8/again/`](pf8/again/) its second.
  [`pf8/summary-runs.txt`](pf8/summary-runs.txt) is `tools/summarize-core.mjs` over the four runs: X, X again,
  0.6.0's code, and that code again, the React arm's file first in each.
- **MEM-7, PV-48 and LV-23** were not run, as in 0.5.0's record.
