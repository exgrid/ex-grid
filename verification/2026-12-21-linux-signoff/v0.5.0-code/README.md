# 0.5.0's code, measured beside X

`v0.5.0`'s commit, `328bf901`, whose code is `v0.5.0-rc.2`'s, cloned into this container and built and measured
as X was, on the same start of the machine (up from 03:01:28 UTC on 2026-12-21), each measurement straight after
X's and never at the same time: the browser and circuit measurements from 03:07 ([`measure/`](measure/), merged in
[`measure/metrics.json`](measure/metrics.json)), RT-19 three times with X's `measure-touch.spec.mjs`
([`measure/rt19/`](measure/rt19/)), the CoreCLR measurements from 03:18
([`coreclr/measure-coreclr.log`](coreclr/measure-coreclr.log)), PF-8 from 03:37
([`measure/pf8/run1/`](measure/pf8/run1/)) and again from 03:56 ([`measure/pf8/run2/`](measure/pf8/run2/)), and
LV-15 alone three times ([`measure/lv15/`](measure/lv15/)). Its other measurement specs and render bench are
0.5.0's own. A git worktree of this checkout could not be used: `nix develop` in it could not read the worktree's
objects, so the code was cloned. The method is X's ([`../measure/README.md`](../measure/README.md)). What the
comparison says is in [`../results.md`](../results.md), Step 6.
