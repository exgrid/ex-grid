# 0.7.0's code, measured beside X

`v0.7.0-rc.2`'s commit, `afb7564f`, whose code is `v0.7.0`'s, cloned into this container and built and measured
as X was, on the same start of the machine (up from 13:23:49 UTC on 2026-12-27), each measurement straight after
X's and never at the same time: the browser and circuit measurements ([`measure/`](measure/), merged in
[`measure/metrics.json`](measure/metrics.json)) and once more before X's ([`measure/run2/`](measure/run2/)), RT-19
three times with X's `measure-touch.spec.mjs` ([`measure/rt19/`](measure/rt19/)), the CoreCLR measurements
([`coreclr/measure-coreclr.log`](coreclr/measure-coreclr.log)), PF-8
([`measure/pf8/run1/`](measure/pf8/run1/)) and again before X's ([`measure/pf8/run2/`](measure/pf8/run2/)), and
LV-15 alone three times ([`measure/lv15/`](measure/lv15/)). Its other measurement specs and render bench are
0.7.0's own, and so is its toolchain: the flake of that commit gives the SDK 11.0.100-rc.1 with the runtimes 10.0.12 and 11.0.0-rc.1, and Node 26.12.1.
The code was cloned and not made a git worktree, because `nix develop` cannot read a worktree's
objects here. The method is X's, with the times of day ([`../measure/README.md`](../measure/README.md)). What the
comparison says is in [`../results.md`](../results.md), Step 6.
