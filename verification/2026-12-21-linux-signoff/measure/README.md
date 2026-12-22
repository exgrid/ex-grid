# The browser and circuit measurements for the 0.6.0 sign-off

Date: 2026-12-21 (UTC), on the start of the machine of 03:01:28 that day. Made in pairs, each measurement for X and
then for 0.5.0's code, `328bf901` ([`../v0.5.0-code/`](../v0.5.0-code/README.md)), back to back: the browser and
circuit measurements from 03:01 and 03:07, RT-19's first runs at 03:13, the CoreCLR measurements from 03:14, PF-8
from 03:22 and 03:37, LV-15 alone three times from 03:51, RT-19's second and third runs from 03:53, and PF-8 again,
0.5.0's code first, from 03:56 and 04:10. The code measured is X, `040a625c`. Observational: recorded, never gated
(Definition of Done §1, §22 Step 6). What the numbers say is in [`../results.md`](../results.md), Step 6.

## Method

As 0.5.0's record ([`../../2026-12-16-linux-signoff/measure/README.md`](../../2026-12-16-linux-signoff/measure/README.md)),
by the same `measure6.sh` (`prepare`, `run`, `pf8`) and `lv15x.sh`, run in pairs by `chain11.sh` and `chain12.sh`
(the project's files keep them):

- **Machine**: a cloud container, Intel Xeon @ 2.10 GHz, 4 vCPUs, up from 03:01:28 UTC
  ([`machine-measure.log`](machine-measure.log)); Ubuntu 24.04.5 LTS, Linux 6.18; .NET SDK 11.0.100-rc.1 through
  nix, the .NET 10.0.12 runtime for the hosts, which stay `net10.0`; Node 26.12.1; Playwright 1.62.1 driving
  Chrome for Testing 158.0.8127.88 as `chrome`, headed under xvfb at 2560×1600. Each measurement ran alone. The
  environment restarted the container at 02:19, 02:51 and 03:01; X's measurements made before 03:01 are not kept.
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
- **RT-19**: X's `tests/browser/measure-touch.spec.mjs` with `EXGRID_MEASURE=touch`, `EXGRID_HOSTING=server` and
  `EXGRID_HOSTS` naming each code's published hosts, three times for each code (`rt19/run-<n>.log`,
  `metrics-<n>.json`).
- **[`metrics.json`](metrics.json)** is the four runs' records of the first pair in one file, merged by key, none
  overwriting another.
- **PF-8**: `spikes/render-bench/tools/cdp-core.mjs` against Bench.React built by Vite and served by
  `vite preview` on 5496, and against Bench.Client published in Release and served on 5495, in
  `/usr/bin/google-chrome --headless=new` on CDP port 9333, five rounds each, one arm at a time.
  [`pf8/`](pf8/) is X's first run and [`pf8/again/`](pf8/again/) its second.
  [`pf8/summary-runs.txt`](pf8/summary-runs.txt) is `tools/summarize-core.mjs` over the four runs: X, X again,
  0.5.0's code, and that code again, the React arm's file first in each.
- **MEM-7, PV-48 and LV-23** were not run, as in 0.5.0's record.
