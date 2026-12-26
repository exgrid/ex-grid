# The Definition of Done signed off for 0.7.0

**X = `afb7564f98606bd9f9ce5d84d365669fe737fad8`**, the commit `v0.7.0-rc.2` is tagged on. Signed off on 2026-12-26 UTC. Steps 0 to 3, 5 and 6 ran on
the same day, from 11:30 to 14:03, which names this directory, at X itself; the release run of `v0.7.0-rc.2`, Step 4,
release run [51956203801](https://github.com/exgrid/ex-grid/actions/runs/51956203801), from 13:44 to 14:20 UTC
(ADR-0205, the Definition of Done's §22 Step 7).

X is `main` as it stood on 2026-12-26, 234 commits after 0.6.0's (`040a625c`, its candidate's code; `2db3c221` adds only
its sign-off's record and notes): every feature that was open when the user chose on 2026-12-25 to have "the new features
too" in 0.7.0, what the user added to it since, and the cut of the candidate on top (#956). What it holds is in three
places: the Release Notes of `0.7.0-rc.1`, those of `0.7.0-rc.2` (430 Change Notes), and the 172 ADRs added since, 0700
to 1010. In short: ExSheet calculates 452 functions, 304 of them new (ADR-0840 to ADR-0846), and has Conditional Formats,
Data Validations, notes and comments (ADR-0770 to ADR-0776), Defined Names, Sheet Tables, Excel's Number Formats and
whole `.xlsx` files (ADR-0830 to ADR-0835), rows of their own height, wrapped text, Merged Cells and fonts per cell
(ADR-0870 to ADR-0879), CSV, workbooks with macros and with a password (ADR-1003, ADR-1005, ADR-1006); ExGrid has undo
(ADR-0790), editors, added and deleted rows, saving together, search and conditions (ADR-0850 to ADR-0859), a tree and
the Group Panel (ADR-0860 to ADR-0862), small charts and colours in cells (ADR-0956, ADR-0957), and exports (ADR-1004);
ExPivot the rest of Show Values As, grouping, Slicers, Timelines, header dropdowns, a PivotTable in a file and a chart of
its own (ADR-0780 to ADR-0784, ADR-0880 to ADR-0889, ADR-0910 to ADR-0913); ExChart forty-one features from bars to maps
and Gantt charts, and its 3D surfaces read, compared and touched (ADR-0750 to ADR-0755, ADR-0810 to ADR-0818, ADR-0900 to
ADR-0909, ADR-0930 to ADR-0969); ExBoard one large figure, a sheet, and a grid grouped and highlighted (ADR-0760 to
ADR-0762, ADR-0800 to ADR-0807, ADR-0890 to ADR-0896); ExGrid.Data Parquet, JSON, compressed Arrow and a faster CSV
(ADR-1000 to ADR-1002, ADR-1007, ADR-1008); a large copy that says how far it has come (ADR-0980); every text at 4.5 to 1
on its ground (ADR-1010); and Safari 26 and Firefox 153 are supported browsers (ADR-0017). The grid's and the Sheet's
views were split into their parts before the candidate was cut (#902, #903, #905; ADR-0350's notes of 2026-12-26). From
0.6.0's candidate's commit the diff holds 4,564 files. 0.6.0's record is
[`../2026-12-21-linux-signoff`](../2026-12-21-linux-signoff/results.md); Step 6 reads its numbers.

**This is the second candidate published, and was cut more than once.** `v0.7.0-rc.1`, `64c6d2f8`, was published on
2026-12-24 from `release/0.7`, which held `main` as it stood that morning. An `0.7.0-rc.2` of that line, with eight fixes
(#779), and a cut of `main` on 2026-12-25 (#873, taken back by #883) were never tagged, because the user chose each time
to have more in 0.7.0; all of it is in X. No sign-off was made at any of them.

## Verdict

- **No MUST fails, and none reads `blocked`.** Of the 1,296 MUST criteria, 1,126 pass; 9, all of them rows this version
  added, pass with one clause no test asserts, named below; 110 pass with a clause no test asserts, accepted as it stands (0.6.0's
  same 110); 9 pass with a clause no test asserts that was new in 0.5.0, accepted by #646's merge; 23 have no test of their own,
  accepted as they stand; 9 are Known limitations carried from 0.2.0; FD-10 and PV-47 are withdrawn, with nothing left to
  judge. RT-2, RT-4, RT-7, RT-8, RT-9, RT-12, RT-15 and RT-18 pass with their real-device part partial, as the user's
  decision of 2026-12-21 and RT-18's own pass/fail column allow.
- **Every SHOULD passes**: UX-10, DIR-4 and CH-14, and FN-20 with a clause no test asserts, accepted as it stands. None is
  accepted failing.
- **Every OBSERVATIONAL number is recorded with its comparison**, or is `not run` with its reason (Step 6): MEM-7, PV-48 and
  LV-23 as 0.6.0's record says. BIG-6, BIG-7, PST-6, PF-6, PF-7 and DOM-5, and MEM-6 at the soak's end, were measured by CI in
  the release run and stay in its records there (Step 4, Step 6).

## What is carried, and what is new

**0.6.0's accepted decisions are carried as they are.** 0.6.0 was signed off against the decisions made for
0.2.0, carried to every version since by the user's choices, the nine rows' clauses accepted with #646's merge, and
the user's decision of 2026-12-21 on touch, all written in [its record](../2026-12-21-linux-signoff/results.md).
Nothing the version changed reaches them, and this record carries each as it stood; the pull request that carries
this record asks the user to say otherwise before the tag:

- **The 110 clauses no test asserts, the nine of 0.5.0, and 23 of the 24 rows with no test of their own**, accepted as
  they stand; the twenty-fourth, ED-8, has one now (`grid-typing-away.test.ts`). They read `pass, accepted as is` and `accepted as is, no test`.
- **PV-50, LV-24 to LV-28, LV-30, LV-31 and LV-34** stay Known limitations, owed with ExPivot.Engine's removal.
- **Touch is a partial delivery named partial**: checked on a real iPhone at 0.6.0's candidate for paste and
  editing, in Chrome's emulation for the rest, and on no Android phone and no iPad. No device was used for 0.7.0.

**What the version adds to the criteria.** From 0.6.0's candidate's commit to X the Definition of Done gained 537
rows, all MUST, and has 1,317: PRE-9; FN-22a and FN-23 to FN-25; UX-23 and UX-24; VZ-27 to VZ-46, VZ-50 to VZ-54 and
VZ-57 to VZ-85; FL-17 to FL-49; ED-21b, ED-44 to ED-48, ED-60 to ED-75 and ED-80 to ED-94; KB-45d and KB-51 to KB-53; CP-37 to
CP-46; DC-21b and DC-69 to DC-80; SH-83 to SH-126, SH-130 to SH-176, SH-210 to SH-245, SH-250 to SH-255, SH-260 to SH-268 and
SH-270 to SH-275; PV-61 to PV-117; DA-19 to DA-27 and DA-30 to DA-33; CH-15 to CH-166; and EP-1 to EP-9. Thirty-two rows
changed their text: PRE-2, PRE-5, FN-7, UX-4, UX-20, UX-21, A11Y-20, HG-13, VZ-15, VZ-22, ED-8, ED-13, KB-2, KB-26, CP-6,
CTX-5, PF-1, WR-6, DC-24, SH-1, SH-7, SH-45, SH-59, SH-66, SH-68, PV-8, PV-40, PV-59, DA-14, LV-14, CH-1 and CH-2; ED-13,
KB-2, KB-26, CTX-5, DC-24 and LV-14 only name the file their code stands in now, and were read again there. The thread that
built a feature named, for each of its rows, the test that asserts each clause, and each was looked up at X by its title.
Of the 537, **528 pass with every clause asserted, and nine with one clause no test asserts**. Each of the nine was read in the
code, and each is put to the user with this record:

- **VZ-79**: that a wheel turned in a Row Panel is its contents'. The browser scrolls the panel's own scroller; the grid listens to no wheel.
- **FL-34**: that Mantine's and MUI's panels offer the periods of a date. Both draw from the same conditions as the built-in one.
- **ED-69**: that a Mark Column's empty box shows the same edge as a checkbox, from the one stylesheet rule the test reads there.
- **ED-71**: that the calendar stands in the touch editor's frame. The list of choices, placed by the same code, is asserted there (ED-64).
- **DC-74**: that a text long enough to reach the corner is painted over a note's triangle.
- **PV-64**: that Copy with Headers and the `.xlsx` file name a collapsed Item's column by the Item. Both read the engine's header, which does.
- **PV-67**: that moving Σ Values asks a source the same question.
- **PV-90**: that Find and both flavours of Copy give the text put in place of an empty or an error cell, and that no total, sort or Show
  Details reads it.
- **UX-24**: that the reading of contrast names what is wrong in a Wrapper's popover under a header of its own colours. CI's reading of every page
  was red on exactly that before the mend (#959); no test puts the defect back to see it said.

SH-7's "asked of Excel" is judged by the user's decision, next; one clause of SH-1, which packages refer to ExSheet, was read in the project files.

**What ExSheet calculates was not compared with Excel**, by the user's decision of 2026-12-25 (ADR-0208's note): no
Windows PC was at hand. 1,345 cases of the new functions, and the behaviours the Known limitations of
`0.7.0-rc.2` name, were written from Microsoft's documentation, and
[`../released-unasked.json`](../released-unasked.json) lists each case. They are asked of Excel when a PC is back.

Every line number of the rows that were there at 0.6.0 was carried from its record to X by the diff between the two commits: of 2,373
references, 1,476 are in files the diff touched; 632 of them hold the same text at the same line and 769 moved with it, and the 75
whose own line or file was rewritten, most by the split of the grid's and the Sheet's views, were found again by their tests' titles or
read again. Every file and line the table names was then looked up at X.

## Toolchain, OS and browsers

- **Local steps** (0 to 3, 5 and 6): a cloud container, 4 vCPUs; Intel Xeon @ 2.10 GHz, 15 GiB; Ubuntu 24.04.5 LTS, Linux 6.18; the
  .NET SDK 11.0.100-rc.1 through nix, which builds both targets (`global.json`), with the .NET 10.0.12 runtime beside
  it for `net10.0` and the 11.0.0-rc.1 runtime for `net11.0`; Node 26.12.1; Playwright 1.66.1; Chrome for Testing
  159.0.8154.112 as `chrome`, headed under xvfb. Every step ran on one start of the machine, up from 11:30:00 UTC
  ([`machine.log`](machine.log), [`measure/machine-measure.log`](measure/machine-measure.log)).
- **CI** (Step 4, the soak, ST-1 at 10⁶ and the rows once checked by hand, on its long run): the release run of
  `v0.7.0-rc.2`; GitHub's `ubuntu-24.04` image 20261129.29.1, .NET SDK 11.0.101 (runtimes 10.0.16 and 11.0.1), Chrome 158.0.8127.88 and Edge 158.0.4370.45 on
  Linux, Chrome 159.0.8154.59 and Edge 159.0.4402.55 on macOS (`macos-26-arm64` 20261215.0569.1), Windows Server 2025's image 20261213.340.1.
- **Real devices** (RT-18): none was used for 0.7.0. 0.6.0's record holds what the user did on an iPhone Duo and an
  iPhone 15 Pro at `0.6.0-rc.2`, and what was shot in Chrome's emulation instead.

## Step 0 — Preconditions

| Row | Result | Record |
|---|---|---|
| PRE-1 | pass: the solution builds, 0 warnings, 0 errors | [`pre-1.log`](pre-1.log) |
| PRE-2 | pass: each of the eighteen packages under `dotnet/src`, the new `ExPivot.Chart` among them, has one `<TargetFrameworks>net10.0;net11.0</TargetFrameworks>` and no `<TargetFramework>`; no `LangVersion` (the one other project there, `ExGrid.Mcp`, is a .NET tool and is `net10.0`) | [`step0-static.log`](step0-static.log) |
| PRE-3 | pass: the NuGet package check, `0.0.0-smoke.1798286378 passed`, the Arrow and Xlsx round trips through the packed packages included, and the npm one, 25 packages taken as a Consumer takes them, the new `@ex-grid/pivot-chart` among them | [`pre-3.log`](pre-3.log), [`pre-3-npm.log`](pre-3-npm.log) |
| PRE-4 | pass: no core project references MudBlazor or Fluxor | [`pre-4.log`](pre-4.log), [`step3-static.log`](step3-static.log) |
| PRE-5 | pass: the Chrome, Edge, WebKit and Firefox projects | [`step0-static.log`](step0-static.log) |
| PRE-6 | pass: `git status --porcelain -- dotnet/src/` empty | [`step0-static.log`](step0-static.log) |
| PRE-7 | pass: both Starters written, published or built, opened in Chrome and standing: `builtin` and `mudblazor` for `dotnet new`, `builtin`, `mantine` and `mui` for `npm create` | [`pre-3.log`](pre-3.log), [`pre-3-npm.log`](pre-3-npm.log) |
| PRE-8 | pass: each target built and each test assembly run on its own runtime (Steps 1 and 2) | [`layers-1-2.log`](layers-1-2.log) |

## Steps 1 and 2 — Layers 1 and 2

**.NET.** One run of `ExGrid.slnx` with `--timeout 5m` per project: [`layers-1-2.log`](layers-1-2.log), and one `.trx`
per project beside it for `net10.0`, and one per project for `net11.0` in [`net11/`](net11/) (PRE-8). The suite ran twice on one start of the machine, among the local
steps and once more alone after Step 6's measurements, with the same counts and none failed; the files are the second run's,
and the first's logs are in [`first-run/`](first-run/). **22,115
tests in 23 projects on each target, 0 failed on either**, the same count in every project of the two. The skips are
exactly the ten explicit measurements Step 2 allows, on each target, read by name from the `.trx` files by
`ExGrid.Release skips` ([`skips.log`](skips.log), [`skips-net11.log`](skips-net11.log): "22115 tests in 23 test projects,
every one passed or allowed" twice), and run in Step 6. No project was stopped by its timeout (ASY-6), and CON-7's
`UnobservedTaskWatch` failed none. That is 8,812 more than 0.6.0's record counts (13,303): 3,629 in ExChart.Engine.Tests
(ADR-0750 to ADR-0754, ADR-0810 to ADR-0818, ADR-0900 to ADR-0909, ADR-0930 to ADR-0969), 2,561 in ExSheet.Engine.Tests
(ADR-0730 to ADR-0735, ADR-0770 to ADR-0776, ADR-0830 to ADR-0846, ADR-0870 to ADR-0877), 850 in ExBoard.Tests, 560 in
ExGrid.Data.Tests, 400 in ExPivot.Engine.Tests, 226 in ExGrid.Data.Xlsx.Tests, 157 in ExSheet.Xlsx.Tests, 149 in
ExGrid.Components, 79 in ExChart.Components, 67 in ExGrid.Data.Arrow.Tests, 53 in the new ExPivot.Chart.Tests, 36 in
ExPivot.Xlsx.Tests, 14 in ExGrid.Tests, 11 in ExPivot.Components, ten in ExSheet.Components, nine in ExGrid.Release.Tests and one
in ExGrid.DemoApi.Tests.

| Project | Passed | Skipped | Total |
|---|---|---|---|
| ExGrid.Tests | 1,949 | 0 | 1,949 |
| ExGrid.Components | 495 | 0 | 495 |
| ExGrid.MudBlazor.Tests | 197 | 0 | 197 |
| ExGrid.Data.Tests | 1,373 | 2 | 1,375 |
| ExGrid.Data.Arrow.Tests | 231 | 1 | 232 |
| ExGrid.Data.Xlsx.Tests | 381 | 0 | 381 |
| ExSheet.Engine.Tests | 8,888 | 3 | 8,891 |
| ExSheet.Components | 51 | 0 | 51 |
| ExSheet.MudBlazor.Tests | 21 | 0 | 21 |
| ExSheet.Xlsx.Tests | 838 | 0 | 838 |
| ExPivot.Engine.Tests | 1,153 | 4 | 1,157 |
| ExPivot.Components | 37 | 0 | 37 |
| ExPivot.MudBlazor.Tests | 11 | 0 | 11 |
| ExPivot.Xlsx.Tests | 67 | 0 | 67 |
| ExPivot.Chart.Tests | 53 | 0 | 53 |
| ExChart.Engine.Tests | 4,229 | 0 | 4,229 |
| ExChart.Components | 132 | 0 | 132 |
| ExBoard.Tests | 1,072 | 0 | 1,072 |
| ExGrid.DemoApi.Tests | 160 | 0 | 160 |
| ExGrid.Docs.Generator.Tests | 432 | 0 | 432 |
| ExGrid.Docs.Markdown.Tests | 40 | 0 | 40 |
| ExGrid.Mcp.Tests | 71 | 0 | 71 |
| ExGrid.Release.Tests | 224 | 0 | 224 |
| **All** | **22,105** | **10** | **22,115** |

**The Script Core.** `npm run typecheck && npm run lint && npm test` at the root:
[`script-core-layers-1-2.log`](script-core-layers-1-2.log), exit 0. **26,053 tests in 406 files, 0 failed**:
26,052 passed, and the one skip is ST-1's 10⁶-row case, which only `EXGRID_ST1_MILLION=1` runs (Step 5). That is
11,127 more than 0.6.0's record counts (14,926). `npm test` is one run of Vitest over every package since #901, so the log
names no package's count of its own. The layer-1 cases under `tests/cases/` ran there and under xUnit. The fourteen tests of
CI's own judging of stacks, which `npm test` runs after it, passed too.

## Step 3 — Static inspection

The greps: [`step3-static.log`](step3-static.log), as the Definition of Done writes them at X. PF-1 (its grep and its
awk), PRE-4, FN-15, KB-16 and CSP-3 print nothing; UX-1 and UX-4's tokens are listed, 193: the 145 that 0.6.0's
record lists and forty-eight new ones, none of the 145 gone. Twenty-four are read by the stylesheet alone, the colours, edges and
paddings a Theme may set: of the Cell Button (`--ex-cell-button-*`, ADR-0734), of the mark a Heading draws where positions
are left out (`--ex-heading-gap-*`, ADR-0731), of the filter's fields, the search box, the Group Panel and its chips, a Row Panel,
the notice of a copy and a calendar's day, of the rule at the held columns' trailing edge and the mark of a generated value. The others
carry a number or a colour the core resolved to the element it stands on, as the tokens of a cell's drawing do: the room, line and
shift of a cell's text, a data bar, an icon, a sparkline and a mark, a row's depth in a tree, a Row Panel's widths (ADR-0027, ADR-0029).
MCP-5's grep matched nothing ([`mcp-static.log`](mcp-static.log)), and the MCP package
check passed: both servers answer alike on the current
revision (4,115 calls, 9 refused) and on 2025-06-18 and 2024-11-05 (113 calls each, 8 refused) ([`mcp-package.log`](mcp-package.log)).

PF-2 was read at X over the code the diff changed in the Script Cores since 0.6.0, by every reading of layout or style
and every listener on a document or a window that the diff adds outside the tests. **Readings.** None is on the path to
a paint and none is made for a cell. `packages/core` adds one, a `ResizeObserver` on one hidden line of text a font and
document (`browser-reports.ts`), by which the browser says that a face arrived which it reports no load of (ADR-0630's
one measurement a font and document, heard and not polled); **row heights, wrapped text and Merged Cells add none**: the core breaks
lines itself by the Cell Metrics (ADR-0872). `packages/chart` reads `user-select` of what is pressed, once a press with
Shift and once a selection begins (`page-text.ts`), a colour as a file is made (`surface-element.ts`), the visual
viewport's scale as a pinch begins (`chart-element.ts`), whether the user asked for less motion as a move of its values
begins (`chart-motion.ts`), and, for a surface of more than 400 faces, which a canvas draws, the colour and the width of each class of line, once a
class and again only when the scheme, the forced colours or a style moves (`surface-pens.ts`, ADR-0967): a style, never a layout, and the
canvas is as large as the drawing already is. `packages/pivot` reads the report's colours and its font, and
measures text on a canvas, as the user asks for a picture (`report-picture.ts`). `packages/sheet-blazor` reads
`display` as a toolbar's list opens (`razor-sheet-slots.ts`). **Listeners.** Each on a document is taken off as what
it waits for ends: a tap elsewhere while a chart holds a reading, the next press or key while a zoomed range is owed,
Escape while a Sketch is drawn or a cell's whole text stands (WCAG 1.4.13, ADR-0583), the pointer's lift while a
Timeline is dragged, the printing of the page while a chart's values move (ADR-0963), the user's next input while the sentence
of an ended copy stands, and the one `copy` event a large copy asks the browser for, taken off in the same turn (ADR-0980).
The cells' toggles, buttons, checkboxes, marks, bars and icons are drawn as the rows' cells are
and heard by the root's own listeners, never one per cell.

## Step 4 — Layer 3

CI ran the whole of layer 3 at X in the release run of `v0.7.0-rc.2`
([51956203801](https://github.com/exgrid/ex-grid/actions/runs/51956203801)), CI's long run: in Chrome and in Edge, the behaviour
specs on the React host and the Blazor specs on the WebAssembly host and the Server host, four tests at once on each runner
(ADR-0920); the rows once checked by hand on the Windows and macOS desktops and with a real IME; and WR-10's runs at the
Wrappers' MudBlazor floor. The user made the tag at X with the "Tag a version" form, which started `release.yml` on it through
`workflow_dispatch` (ADR-0670). Every job, its conclusion and its Playwright summary: [`layer3/jobs.md`](layer3/jobs.md),
with the end of each job's log beside it. The run began at 13:44 UTC on 2026-12-26 and concluded `success` at 14:20.

- **Every job concluded `success`**, and every Playwright summary names only passed and skipped tests:
  **7,166 passed and 535 skipped in the 37 jobs that run Playwright, 0 failed, 0 flaky, 0 did not run**; no
  retry (`retries: 0`, `playwright.config.mjs`) and no `Test timeout of … exceeded` in any log (ASY-6). The
  tests each first shard of a Blazor host counts as expected failures are the harness's self-tests declared
  with `test.fail`, which Playwright counts as passed.
- **One job was run twice, and it had tested nothing the first time**: the first half of WR-10's layer 2 over the range of MudBlazor
  (job 160640132176) asks nuget.org which versions there are, and its connection timed out after ten seconds at 13:52:43. No test had
  begun. "Re-run failed jobs" ran it once more, green, with the check that sums the jobs up and the publishing jobs, which had waited
  for it.
- **The same jobs had run whole at X before the tag**, called by a workflow of a scratch branch: 51944036679, 47 jobs, every one
  `success`.
- **Each log was read whole**, through GitHub's API, and the counts are over every line of every log.
- **Against 0.6.0's run, test by test** ([the comparison](layer3/l3diff.txt)). Each host's tests were set against
  the same host's in the release run of `v0.6.0-rc.2` (50607913476, read whole the same way) by title and
  outcome; the tests at 150%, jobs of their own then, run in Chrome's shards now. **Five titles of that run are not in this one, and what
  each checked still is.** Four tests say more in their title now (KB-28, SH-29, WR-6, and the loss in the palette's colour under
  MudBlazor). A surface's colour bar is layer 2's since #936 (`surface-dom.test.ts`, ADR-0370 section 11). The React host holds 180 tests more on each
  browser, in 77 spec files: ExChart's, a Board's sheets, search, trees, undo, comments, Conditional Formats, row heights, Merged
  Cells and what else 0.7.0 brings. Each Blazor host holds about 50 more on each browser, and each of WR-10's four jobs at the
  MudBlazor floor 17. All of them passed in Chrome and in Edge.
- **The skips** are 535, of the kinds 0.2.0's record lists, against 533: the two more are one test of `row-toggle.spec.mjs`
  that needs a circuit's round trip (VZ-30), on the WebAssembly host in each browser.

## Step 5 — The randomised consistency run

ST-1 at 10⁶ rows, `EXGRID_ST1_MILLION=1`: [`st1.log`](st1.log), 5 of 5 passed. The seeds are **20260901** (200,
1,000 and 1,000,000 rows) and **424242** (200 and 1,000 rows), as `grid-consistency.test.ts` names them. Zero
violations. CI's long run ran the same case at X.

## Step 6 — Observational numbers

Every number below is OBSERVATIONAL: recorded, never gated. A move more than 20% gets its sentence, as Step 6
asks.

**How the comparison is made.** The previous verification directory is 0.6.0's,
[`../2026-12-21-linux-signoff`](../2026-12-21-linux-signoff/results.md), measured five days before X in another
cloud container with the same toolchain and Chrome for Testing 158, where this one has 159 (the method,
[`measure/README.md`](measure/README.md)). A cloud container's machine is not the next one's, so a number here is judged first
against **0.6.0's code measured beside X's, in one container on one start of the machine**
([`v0.6.0-code/`](v0.6.0-code/README.md)): a clone at `040a625c`, built and measured as X was, in pairs, each
measurement for X and then for 0.6.0's code, back to back, PF-8 and the browser's measurements once more in the other
order. Nearly every package differs between the two codes: X holds 0.7.0's features and the refactoring before it, in the grid, the
engines of the sheet, the pivot and the chart, and in `ExGrid.Data`.

**What the comparison says.** X reads level with 0.6.0's code in what a user does in a grid: scrolling runs less late than it did, a touch
pan and a tap read the same, and 1,000 changes a tick are applied as fast or faster. Four readings stand over 0.6.0's code in more than
one run and are listed below: **the first question of a pivot over 1,000,000 records** (about a quarter over), **a row inserted
near the top of a Sheet** (12% and 31%), **the list of functions that opens as a name is typed** (up to 5 ms, for a list almost twice as
long, inside one frame), and LV-15's time from the task's start to the frame, which stands at the upper of the two levels it has
had since 0.5.0 more often than before.

**CoreCLR**: [`measure-coreclr.log`](measure-coreclr.log) (X, in the local steps, from 12:15),
[`measure-coreclr-again.log`](measure-coreclr-again.log) (X, in its pair, from 12:32) and
[`v0.6.0-code/coreclr/measure-coreclr.log`](v0.6.0-code/coreclr/measure-coreclr.log) (0.6.0's code, after it, from
12:36): the ten explicit measurements in a Release build, exit 0. Medians:

| Number | 0.6.0's record | 0.6.0's code, paired | X, paired | X, local steps |
|---|---|---|---|---|
| DA-17, a million rows read from a CSV in memory, keyed / from a file, ms | 463 / 430 | 441 / 442 | 416 / 404 | 415 / 446 |
| DA-17, a million records built from objects, keyed / no key, ms | 299 / 288 | 260 / 335 | 247 / 241 | 264 / 252 |
| ADR-0065, a million trades to Arrow and back: write / read from memory / read from a stream, ms | 144 / 352 / 355 | 126 / 229 / 282 | 119 / 233 / 268 | 134 / 275 / 256 |
| PV-21, a million records asked, three row fields and two Sums / Month in Columns / 270 dates, ms | 19.3 / 43.2 / 109.0 | 20.6 / 37.4 / 84.6 | 21.4 / 38.6 / 92.1 | 20.4 / 39.0 / 88.1 |
| PV-21, the answer laid out, the cube / 270 dates' cube, ms | 2.0 / 103.8 | 2.5 / 89.8 | 3.1 / 96.3 | 2.2 / 97.5 |
| PV-21, 1,000 changes folded, exact Sums / a double's Sum / Max, ms | 6.9 / 14.5 / 12.0 | 6.2 / 14.5 / 12.4 | 6.0 / 15.0 / 12.6 | 7.0 / 15.2 / 12.5 |
| PV-21, the Snapshot built from typed declarations, ms | 145.2 | 132.3 | 157.0 | 133.8 |
| SH-19, a full recalculation / a row inserted near the top / that insertion undone, ms | 1,060.1 / 1,988.7 / 2,541.8 | 999.1 / 1,853.8 / 2,545.6 | 1,032.0 / 2,422.2 / 2,684.4 | 996.2 / 2,083.9 / 2,575.2 |
| SH-19, an edit to A1 / A10000 / O5000, ms | 102.3 / 53.3 / 37.1 | 99.1 / 51.1 / 18.0 | 82.9 / 41.9 / 36.1 | 81.9 / 38.6 / 33.0 |

This machine reads at the level of 0.6.0's record. Between the paired columns two rows part by more than 20% upwards. **A row
inserted near the top of a Sheet** takes 2,422 ms against 1,854 (+31%); X's first run read it at 2,084 (+12%), and undoing it is
level. **The edit to O5000** reads 36.1 against 18.0, where 0.6.0's record read the same code at 37.1: it hangs on the
order of SH-19's three tests, as 0.5.0's and 0.4.0's records explain. The Snapshot built from typed declarations reads 157
against 132 in the pair and 134 in X's first run. The edits to A1 and A10000 read 16% and 18% under 0.6.0's code, a million
records built without a key 28% under, and the pivot's questions level within 9%.

**The browser** ([`measure/`](measure/README.md), merged in [`measure/metrics.json`](measure/metrics.json), the second pair in
[`measure/run2/`](measure/run2/)), on the published WebAssembly DemoHost without AOT, with the demo API holding a
million trades and the page's own export of a million trades as the CSV; on a circuit (SRV-6, SH-19's completion), on the
published Server host. The first pair was X (from 12:21) then 0.6.0's code (from 12:27), the second 0.6.0's code (from 13:46) then
X (from 13:52). **The machine read slower the longer it was used**: X's second run, the last of the four, reads 15% to 40% over its first on the
engines that take a second or more. So a reading is judged by each code's two runs.

**PV-21 and DA-17.** The gestures answer as they did, each under PV-21's 0.1 s: 12.6 to 19.2 ms for X against 12.7 to 20.1 for 0.6.0's
code. The questions that need a new answer read 132.3 to 197.8 ms against 113.9 to 196.4. The questions below and near the
cap, the medians, in ms:

| Combinations | 0.6.0's record | 0.6.0's code, twice | X, twice |
|---|---|---|---|
| 1,350 | 182.8 | 186.8 / 231.2 | 218.1 / 251.9 |
| 13,500 | 298.4 | 307.0 / 485.7 | 347.8 / 430.2 |
| 27,000 | 542.0 | 570.5 / 730.9 | 619.7 / 825.8 |
| 66,150 | 1,102.8 | 1,090.3 / 1,166.6 | 1,188.1 / 1,449.9 |
| 134,730 | 2,008.8 | 2,234.8 / 2,282.0 | 2,245.3 / 2,698.4 |
| 198,450 | 2,743.7 | 2,823.4 / 2,929.7 | 2,826.4 / 3,293.2 |
| 330,750, refused | 390.1 | 390.0 / 370.2 | 388.2 / 437.3 |

In the pair made on the fresh machine X reads 0% to 17% over 0.6.0's code, and in the last run up to 24% over that code's second; X's
two runs both stand over 0.6.0's two at 66,150 combinations alone, by 2% at the least. **The first question at load does**: 441 and 518 ms against 357 and 416, which is 24% and 25% over, as
it read 441 against 383 in the three runs of each code made while the candidate was prepared. It is listed below. A million records from
objects into a Snapshot take 2,539 and 2,982 ms against 2,582 and 2,742; the Arrow file's first read is 8,394 and 10,658 ms
against 9,125 and 8,985 for the page. The longest task near the cap is 223 and 250 ms at 66,150 combinations against 190 and 235,
354 and 485 against 372 and 396 at 134,730, and 658 and 739 against 651 and 729 at 198,450: far over the 50 ms a
task may take, as 0.2.0's record says, and it stays listed below. **The CSV** of 89.7 MiB is read under Blazor WebAssembly in 3,465 and
4,531 ms against 3,500 and 3,975, its first question answered in 334 and 429 against 265 and 394, and its first visual
answer reads 112 and 162 ms against 115 and 117, where 0.6.0's record read 165 for its X. The faster reading of #932 is the Script
Core's: `@ex-grid/data` reads the million rows in 1.2 to 1.6 s where 0.6.0 took 3.7 to 4.8, measured while the
candidate was prepared. All seven tests of `measure-pivot.spec.mjs` passed in all four runs.

**1,000 changes on /pivot-live** are applied in 88 and 113 ms against 137 and 112 for 0.6.0's code, and reach the report's frame in
97 and 123 against 151 and 119.

**LV-15** ([`measure/lv15/`](measure/lv15/)): 1,000 changes to a million rows are applied in 43 and 44 ms against 48 and 51, and
reach the frame that shows the grid 75 and 93 ms after Apply began against 83 and 101; alone, three times each, 83, 74 and
85 against 95, 89 and 82. The time from the task's start to that frame reads 181 and 187, and 197, 196 and 134 alone, for X, and 100 and 121, and 106,
121 and 189 alone, for 0.6.0's code: **X at the upper of its two levels in four runs of five, 0.6.0's code in one of five**, where 0.6.0's
record found one in four for X and 0.5.0's two in four. ExGrid's own part, from Apply to the frame, reads level or lower. It stays listed below.

**SRV-6** ([`measure/measure-server.log`](measure/measure-server.log)): the hover band trails the pointer by 2 to 3 ms at no round
trip, at 50 ms and at 150, for both codes, and no frame crosses the circuit while the pointer moves.

**SH-19** on a circuit ([`measure/measure-sheet.log`](measure/measure-sheet.log)): from the key to the frame with
the completion list, =S takes 11.8 and 16.3 ms at no round trip and 12.2 and 15.8 at 150, against 10.3 and 11.3, and 8.8 and 11.7,
for 0.6.0's code; =SU takes 8.9 and 11.5, and 9.4 and 12.6, against 7.9 and 9.0, and 6.4 and 8.8. **The list holds 39 functions for
=S where it held 21, and ten for =SU where it held six** (ADR-0840 to ADR-0846), and in every median it stands
within a frame, 16.7 ms, of the key. It is listed below.

**RT-19** ([`measure/rt19/`](measure/rt19/), [`v0.6.0-code/measure/rt19/`](v0.6.0-code/measure/rt19/)): X's
`measure-touch.spec.mjs` against each code's published Server host, three times each, in pairs, on /virtual
(100,000 fetched rows) in Chrome's touch emulation at 800×900, at no round trip and at 150 ms. **They read alike**: a
three-second touch pan sends 41 to 51 WebSocket frames a second for X and 35 to 53 for 0.6.0's code (the wheel, 65 to 69 and
65 to 68), the frame gap's median and 95th percentile are 17 ms in every run of both, no long task, 20 rows in the DOM at
the end; a tap sends no frame and paints its Focus 9 to 13 ms after the lift for X and 7 to 10 for 0.6.0's code (a mouse click
3 to 4 ms for both). Chrome's emulation is not a phone: the real-device record is RT-18's.

**PV-48 and LV-23** are `not run`, and **MEM-7**, as in 0.6.0's record (the method).

**CI's layer-3 numbers** (BIG-6, BIG-7, PST-6, PF-6, PF-7, MEM-2, MEM-6, DOM-5): measured in every job of the
release run and written to its `metrics.json`, in the `layer3-records-*` artifacts, which this container cannot
reach; the tests that take them passed (Step 4).

**PF-8**: `spikes/render-bench`'s core comparison (ADR-0350 section 15), Bench.React and a published Bench.Client,
five rounds each, each arm alone, with no console complaint, in two pairs: X then 0.6.0's code (12:41, 12:56), and
0.6.0's code then X (13:16, 13:31) ([`measure/pf8/`](measure/pf8/), [`measure/pf8/again/`](measure/pf8/again/),
[`v0.6.0-code/measure/pf8/run1/`](v0.6.0-code/measure/pf8/run1/), [`run2/`](v0.6.0-code/measure/pf8/run2/);
[`measure/pf8/summary-runs.txt`](measure/pf8/summary-runs.txt), X's two first). Of 196 readings, the runs read apart by
more than 20% and half a millisecond in:

| Runs set against each other | Apart | The later run higher | Lower |
|---|---|---|---|
| X, then 0.6.0's code (12:41, 12:56) | 48 | 45 | 3 |
| 0.6.0's code, then again (12:56, 13:16) | 34 | 18 | 16 |
| 0.6.0's code again, then X again (13:16, 13:31) | 31 | 16 | 15 |
| X, then X again | 39 | 36 | 3 |

X's first run stands under the three after it, which stand together: this machine grew slower as it was used, and 0.6.0's record found
the opposite of its own. Taking each code's two runs as its range, X stands outside 0.6.0's code's range by more than 20% and half a
millisecond in eleven readings, and they are of three kinds. **Scrolling 37 px a frame runs less late**: its lag is 0.4 to
0.8 ms for X against 2.6 to 4.3 in the grid, the template columns and the report, and 1.4 and 2.1 against 8.3 and 11.8 in the
Sheet, where the 95th percentile of the frame is 21 and 22 ms against 26 and 32. **A push of a whole result of 1,000 or 10,000 rows to React shows in the
next frame**: 16.6 to 18.9 ms from the push to the frame, against 13.3 to 13.8, while the DOM is written as fast (3.4 to 7.7 ms
against 4.1 to 7.6): one frame at 60 a second is 16.7 ms, and both are inside it or just past it. **A push of 10,000 rows
under Blazor WebAssembly writes its DOM faster**, 39.3 and 40.9 ms against 55.4 and 55.7.

## §21 and §21.11

§21 states that no open question remains, and no row reads `BLOCKED`. The diff since 0.6.0 settles one reservation and
answers another in part; the rest read as in 0.6.0's record:

| Reserved | Trigger | At X |
|---|---|---|
| The bundled undo stack | — | **settled 2026-12-24, when the user asked for it** (ADR-0790): `GridUndoStack`, and a grid that takes any history; KB-51 to KB-53 and ED-44 to ED-48, which pass |
| The Overlay application | the first scenario-backed Consumer | unfired: no such page or Consumer is in `samples/` or `dotnet/samples/`. The Examples of undo and of saving together keep their own edits |
| The year ▸ month ▸ day tree over a date column's value list | a Consumer declaring a value list on a date column | unfired: no page in either host's samples and no Example declares one. Every column declared with a value list there is of text or Boolean. ExSheet's AutoFilter and a Pivot's date filters are their own panels (ADR-0733, ADR-0882) |
| A range of columns through a Pointing Scope | the engine gaining column ranges | **its watch failed as it was meant to**: the grammar reads `T[[A]:[B]]` since Sheet Tables are read (ADR-0833). ADR-0058's note of 2026-12-24 says what was decided: over a Linked Table it is still not computed (`#NAME?`), pointing at several of its columns stays out, and the watch pins that and passes. **SH-37's row still says that the grammar refuses it, which is no longer so**; its text is put to the user with this record, and changes after 0.7.0 |
| ExGrid reading a Snapshot | a screen showing one live feed in ExGrid and ExPivot, or a measurement | unfired: no page shows one live feed in both |
| Which layer VZ-18's repaint answers | — | the check on that PC is withdrawn (2026-11-02, decided with the user); VZ-18's layer-3 half passes |
| Find All and Replace, dragging a Reference Outline, a column band, the Cell Editor's ARIA semantics | settled | as 0.6.0's record says |

## Found during the sign-off

No step here found a criterion failing, and no reading of a test was corrected. What the steps showed:

- **What making the candidate ready found was fixed before X.** Reading the new rows against their tests, drawing the
  README's pictures again, running layer 3 in WebKit and Firefox, running every test ten times over, and a sweep for text that
  cannot be read found clauses with no test and defects, some never published and some as old as 0.2.0; the tests were written
  and the defects fixed, and the Release Notes of `0.7.0-rc.2` name each a Consumer could have met. The largest: a grid lost its row
  height under React's StrictMode (#957), a command of the column menu could be white on white on a page that styles every button
  (#954), letters under MudBlazor, Mantine and MUI read below 4.5 to 1 in some themes (ADR-1010, #959), a workbook taken in from
  `.xlsx` lost what its Sheet Document records (#924), and a copy over the whole of a large result never ended (ADR-0980, #938).
- **Every test of layer 3 ten times over, two commits before X's product changed last** (the Hunt, run 51926817725 on `3a056be2e`):
  51,040 runs on the three hosts in Chrome and Edge, none red; and 5,103 once more on a machine slowed on purpose, one red, SL-14's
  (`presentation.spec.mjs`), whose reading allowed two steps of the auto-scroll where the slowed machine rightly made three. Its mend, #958, is the
  test's alone and went to `main` after X. #957 and #959 came after the Hunt, and were judged by CI's run of
  each, by the cut's and by the release run.
- **SH-37's text is behind the grammar.** The row pins that `T[[A]:[B]]` is refused by the grammar and says its test fails when
  the refusal goes. It went with Sheet Tables (ADR-0833), the test failed as it was meant to, and ADR-0058's note of
  2026-12-24 says what stands: over a Linked Table the range is still not computed, and pointing at several of its columns
  stays out. The test holds that. The row's own words are put to the user with this record.
- **PRE-2's third column says sixteen project files** where `dotnet/src` has eighteen packages; what it asks holds for every one.
- **PF-1 allows one line more than at 0.6.0**, `wholeInView` in `packages/sheet/src/whole-in-view.ts`, written into the row with Firefox's
  support and not yet put to the user as a change of the row, as the row itself says; it is put to them with this record.
- **Browser engines at X**, run 51945295531: layer 3's tests of React and of WebAssembly, once each in WebKit 27.2 and
  in Firefox 162, 3,780 tests: 3,299 passed, 474 skipped by their own tags and conditions, seven failed, and none of the seven for a
  defect X brought. Four are `text-contrast.spec`'s two tests, whose reading is put into Chrome and Edge alone and which had
  to be skipped elsewhere. One is LV-28's (`pivot-db.spec`) in Firefox, which read the clipboard while the copy was being written, and
  one CH-146's (`chart-motion.spec`), which asks Firefox the size of a path inside a clip path and is answered 0. One is CP-38's
  (`large-copy.spec`) in WebKit: the test began to watch the page 60 to 118 ms after it had pressed the key, and the copy of 200,000
  cells is made in about 0.1 s there; watched from before the key, WebKit paints the share six to eight times on the way. With the tests
  mended (#960, the tests' own, on `main` after X) all five pass in both engines on GitHub over X's product (runs 51950672641 and
  51953722968). What CP-38 led to is a limit of the engine: **WebKit reads a copy's HTML over as it takes it, and the page stands
  still meanwhile**, 3.4 to 4.1 s at 200,000 cells here, against 3.6 to 4.2 s, with nothing said, before copies were made in
  parts (three runs each in WebKit 26.4 on Linux), and 4.1 to 4.7 s in WebKit 27.2 on a runner. In Safari 27.2 itself, on
  GitHub's Mac runner (macOS 26.7.3), it stands still for 0.4 to 0.5 s at 50,000 cells and 1.6 to 2.3 s at 200,000, and the notice was
  painted before it in all nine copies (run 51954070262). It is a Known limitation of 0.7.0. The run gates nothing (`engines.yml`).
- **No advisory stops a restore at X**: Step 0's build and Step 1 restored every project with NuGet's audit as an
  error, the advisory suppressed by its id since 0.4.0 (GHSA-rqwp-67g9-2w53) aside. `npm audit` of the workspace at X names no High advisory and six Moderate ones, all of them `semver`'s
  GHSA-rfgr-cjwv-66j6 through API Extractor, a build tool. None is in a package the family ships.
- **One job of the release run could not reach nuget.org** (WR-10's first half, 13:52:43 UTC, a connection timed out before any
  test ran) and passed when the failed jobs were run again (Step 4). Nothing had been published by then: the jobs that publish wait for every other.
- **No issue is open on GitHub at X.** Three pull requests were, on 2026-12-26 at 14:30 UTC: two of Dependabot's (#921, #923), which wait for
  this release, and one of CI's own (#961).

**For after 0.7.0.** None of these fails a criterion as the user's decisions read it. Those 0.6.0's record listed stand
as they were, but for RT-18's devices, which stay partial:

- **The 110 clauses no test asserts, the nine of 0.5.0 and the 23 rows with no test**, listed in the table: a test for
  each; and the nine clauses of this version's rows that no test asserts, listed above.
- **The LV rows' rewrite** for the Leaf Aggregate boundary, and PV-50's keys typed while the panel opens.
- **A held press whose control was painted again**, **PST-6** at 10⁵ and 10⁶, **MEM-7** over the Script Core,
  **PV-21's longest task near the cap**, **a refused Update under Defer Layout Update**, and the items 0.4.0's
  and 0.5.0's records list for after them, as they list them.
- **Harnesses only a sign-off runs** run on CI, gating nothing.
- **RT-18's Android and iPad records**, and the clauses of RT-2, RT-4, RT-7, RT-8, RT-9, RT-12 and RT-15 that only a real
  device of each kind can show.
- **LV-15's time from the task's start to the frame**, at the upper of its two levels in four runs of X's five (Step 6), as the records since
  0.5.0's list it.
- **The CSV's first visual answer under Blazor WebAssembly**, 112 and 162 ms here, over PV-21's 0.1 s, as 0.6.0's record lists it.

This record adds these:

- **What ExSheet calculates and does as Excel does, asked of Excel**, when a Windows PC is back: the 1,345 cases of
  [`../released-unasked.json`](../released-unasked.json), and the behaviours of ADR-0773 to ADR-0776, ADR-0830 to ADR-0836,
  ADR-0873 to ADR-0877 and ADR-1003 to ADR-1006 whose "Questions to Excel" are open.
- **The words of SH-37 and PRE-2**, as above.
- **A column widened once for a number in a typeface of its own** is not widened again when the typeface arrives later: a
  Known limitation of 0.7.0 (ADR-0875).
- **ADR-0720 to ADR-0723 have no rows of their own** in the Definition of Done: what an AI hands a Board is checked by
  `packages/board`'s tests, and named by no criterion.
- **The first question of a pivot over 1,000,000 records** reads about a quarter slower than 0.6.0's code (Step 6), **a row inserted near
  the top of a Sheet** 12% to 31%, and the list of functions that opens as a name is typed up to 5 ms, with three times the functions to
  choose from.

## Every criterion

`core/`, `react/`, `blazor/`, `pivot/`, `sheet/` and the other short paths name `packages/<name>/test/`;
`browser/` is `tests/browser/`, `cases/` is `tests/cases/`, and a C# test is `<Project>/<File>.cs`. Layer 1
and 2 passed in Steps 1 and 2 (their `.trx` files and logs here); layer 3 in Step 4. A count such as `(+3)`
is further tests of the same row. Every line number is X's. A verdict that reads `known limitation, carried
from 0.2.0` is one of the Known limitations 0.5.0's Release Notes carry from 0.2.0's, as 0.3.0's and 0.4.0's did.

| Row | Level | Verdict | Evidence at X |
|---|---|---|---|
| PRE-1 | MUST | pass | `pre-1.log`: 0 warnings, 0 errors |
| PRE-2 | MUST | pass | `step0-static.log`: the eighteen packages under `dotnet/src` `net10.0;net11.0`, no `LangVersion` |
| PRE-3 | MUST | pass | `pre-3.log` and `pre-3-npm.log`: both package checks, exit 0 |
| PRE-4 | MUST | pass | `pre-4.log` and `step3-static.log`: no core project references MudBlazor or Fluxor |
| PRE-5 | MUST | pass | Inspected: `browser/playwright.config.mjs`, `projects` names chrome, msedge, webkit and firefox |
| PRE-6 | MUST | pass | `step0-static.log`: `git status --porcelain -- dotnet/src/` empty |
| PRE-7 | MUST | pass | `dotnet/tests/ExGrid.PackageSmoke/check.sh`: `builtin: written, published and opened in Chrome`, `mudblazor: written, published and opened in Chrome`, `package check: 0.0.0-smoke.1797122245 passed` (`pre-3.log`); `node tools/npm-package/check.mjs`: `@ex-grid/create` under `builtin`, `mantine` and `mui` installed, built and opened, `npm package check: 23 packages` (`pre-3-npm.log`); the refusals: `starters/create/test/scaffold.test.ts` (Script Core, Step 1) and the template tests |
| PRE-8 | MUST | pass | Step 1 on both targets: `layers-1-2.log`, 13,136 tests in 21 projects on `net10.0` and on `net11.0` (`net11/`), each assembly on its own runtime; CI's `tests` job and its step "Each target ran on its own runtime" in the release run (Step 4) |
| PRE-9 | MUST | pass | `npm run compat` (tools/compat/check.mjs), which holds the shipped code to Safari 26 and Firefox 153, runs in CI's `script-core` job, checks itself against tools/compat/fixtures first, and exits 0 at X |
| FN-1 | MUST | pass, accepted as is | L2: `core/grid-dom.test.ts:468 'a position the Window does not hold is a Placeholder, and its range is asked for once'`, `core/grid-range-request-margin.test.ts:43` (windowed source). Not asserted: nothing retains a Window after it is replaced |
| FN-2 | MUST | accepted as is, no test | No test. Code refuses: `taken-options.ts:295` (TS), `ExGrid.cs:640` (Blazor) |
| FN-3 | MUST | pass, accepted as is | L2: `core/grid-dom.test.ts:468` (asked once), `core/grid-range-request-margin.test.ts:43 'not asked again until the Window moves'`. Not asserted: a synchronous answer does not re-enter |
| FN-3a | MUST | pass, accepted as is | L2: `core/grid-range-request-margin.test.ts:43 'at 10 …'`, `:64 'at 0, the default …'`, `:82 'a total not known yet …'` (+1). Not asserted: the upper edge (scrolling up) and the clamp at the total's end |
| FN-4 | MUST | accepted as is, no test | No test runs one scenario through both `from` and `fetch`. Structurally one path (`taken-options.ts:300`, `rows` → `InMemoryGridSource.from`) |
| FN-5 | MUST | pass | L1: `cases/source/fetch.json:7 'cold start …'`, `:68 'same range … one fetch'`, `:99 'a superseded question is called off …'` (+14); `core/fetch-boundary.test.ts:144` |
| FN-6 | MUST | pass | L2: `core/grid-dom.test.ts:351 'a fling paints Placeholders with the pinned cells alone …'`; L3: `browser/virtualisation.spec.mjs:730 'the Pinned Columns are painted … mid-fling included (FN-6)'` |
| FN-6a | MUST | pass, accepted as is | L1: `cases/columns/geometry.json:353`, `:364`, `:373` (FN-6a); L3: `browser/sizing.spec.mjs:313 'a window narrower than the pinned block suspends pinning …'`. Not asserted: no `OnColumn…`/View State notification raised (only the pinned count after widening) |
| FN-7 | MUST | pass | L1: `cases/paint/cell-classes.json:23 'every state has a class'`, `:74 'cast in from a number is refused'`; L2: `core/grid-cell-paint.test.ts:55 'a Cell State is painted as its class and nothing more'`; what the row gained since 0.6.0: `Generated`, the state added: L1: `cases/paint/cell-classes.json`, the combination with state `:30`; L2: `core/paint-classes.test.ts` `:17`; `core/grid-cell-paint.test.ts` `:55`; L3: `browser/board.spec.mjs` `:329` reads the class on an AI's cells |
| FN-7a | MUST | pass, accepted as is | L2: `core/grid-cell-paint.test.ts:75 '… tone rule paints a gain and a loss … not asked about a null'`; L3: `browser/mud.spec.mjs:CHANGED212 'a loss is painted in the palette's error colour … (FN-7a)'`. Not asserted: a negative in a column with no rule; text/copy/raw forms untouched |
| FN-8 | MUST | pass | L1: `cases/paint/row-classes.json:13`, `core/paint-classes.test.ts:39`; L2: `core/grid-row-kind.test.ts:64 'each row wears the class of the role it was told'` |
| FN-9 | MUST | pass | L2: `core/grid-actions.test.ts:516 'content is mounted once its row stands in the DOM … taken away when it is not'`, `:87`, `react/ex-grid.test.ts:153`; `core/grid-dom.test.ts:176` (listeners on root) |
| FN-10 | MUST | pass | L1: `cases/columns/overflow.json:13`, `:26`, `:32` (+12); L2: `core/grid-dom.test.ts:448 '… a number too wide for a Fixed one is ####'`, `core/grid-cell-paint.test.ts:105` |
| FN-11 | MUST | pass | L1: `cases/columns/auto-width.json:21`, `:28 'do not narrow'`, `:35 'any order'`; `cases/columns/column-width-spec.json:34` (40/400); `cases/view-state/write.json:2236` (width intents); L2: `core/grid-dom.test.ts:448`; the header's part of an Auto width, which alone comes down (ADR-0500, FN-12h): `core/auto-width-header.test.ts:10`, `:23` |
| FN-12 | MUST | pass | L1: `ExGrid.Tests/GridColumnTests.cs:26 (FN-12)`, `ExGrid.Tests/ActionAndTemplateColumnTests.cs:19 Action_and_template_columns_refuse_a_width_below_min_width_by_name`, `cases/columns/column-width-computed.json:7`; L2: `core/grid-column-gestures.test.ts:115`; L3: `browser/gestures.spec.mjs:122 'a drag past MaxWidth … (FN-12)'` |
| FN-12a | MUST | pass | L1: `cases/columns/column-width-computed.json:17 'Size to fit … clamped'`; L2: `core/grid-column-gestures.test.ts:140 'FN-12a …'`; L3: `browser/sizing.spec.mjs:81 '… fits a value the Viewport has not painted (FN-12a)'` |
| FN-12b | MUST | pass | L2: `core/grid-column-gestures.test.ts:86 'a press that barely moves reports nothing …'` (4px) |
| FN-12c | MUST | pass, accepted as is | L1: `cases/selection/whole-ranges.json:113`, `:124`; L2: `core/grid-column-gestures.test.ts:103`, `:128` (FN-12c); L3: `browser/sizing.spec.mjs:271`. Not asserted: a double-click fitting each whole column to its own content |
| FN-12d | MUST | pass | L1: `cases/columns/grid-metrics.json:104 'one em of slack, the menu band and the sort room'`, `:146`, `core/text-geometry.test.ts:49`; L3: `browser/sizing.spec.mjs:51`, `:57` (FN-12d). This is the Standard Header Display's charge (the row's note of 2026-11-10); the Compact one's is FN-12g |
| FN-12e | MUST | pass | L1: `ExGrid.Tests/GlyphWidthCorpusTests.cs:73 (FN-12e)`, `cases/columns/text-metrics.json:73`, `cases/columns/overflow.json:52`; L3: `browser/sizing.spec.mjs:66`, `browser/part-c.spec.mjs:487`, run by `ci.yml` `windows-desktop` (:680) and `macos-desktop` (:836) in Chrome and Edge |
| FN-12f | MUST | pass | L2: `core/grid-header-display.test.ts:115` (no `headerDisplay`, and `standard`, draw the header an earlier version drew), `:283` (an unknown value refused by name), `:296`, `:322`, `:331` (the Header Box: ▾, a Sort, a Filter or both; named through `commandLabel`), `:356` (a click sorts, a press on the box opens the menu and sorts nothing), `:428` (the gestures mean the same), `:444` (Header Groups), `:512` (no width moves); the crossing: `blazor/bridge.test.ts:647`, `ExGrid.Components/ScriptGridWindowTests.cs:62`; L3: `browser/header-display.spec.mjs:71` (FN-12f) @behaviour |
| FN-12g | MUST | pass | L1: `cases/columns/grid-metrics.json:110` (ADR-0500), run by Vitest and by xUnit's `CallCaseTests`; L2: `core/grid-header-display.test.ts:468`, `:489`, `:528` (Size to fit); L3: `browser/header-display.spec.mjs:54` (FN-12g: 28px less where the header decides, no label cut or under its box) @behaviour |
| FN-12h | MUST | pass | L1: `core/auto-width-header.test.ts:10`, `:23`; L2: `core/grid-header-display.test.ts:546`, `:564` (the widths, either way round), `:589` (the Sort, the Filter, the Selection, the scroll and the rows), `:620` (an open edit), `:646` (an open column menu); L3: `browser/header-display.spec.mjs:79` (within FN-12f's test: a width somebody set stands and none is reported) @behaviour, `:201` (FN-12h: the parameter's crossing, and .NET hears no width) @blazor |
| FN-12i | MUST | pass | L2: `core/grid-header-display.test.ts:129`, `:154` (ADR-0501), `:296` (the compact header's box); L3: `browser/header-display.spec.mjs:114` (FN-12i) @behaviour. The row's last sentence is FN-12j's since ADR-0502 |
| FN-12j | MUST | pass | L1: `cases/columns/grid-metrics.json:118` (ADR-0502), both runners; L2: `core/grid-header-display.test.ts:167`, `:194`, `:225`, `:242`, `:267` (the standard header), `:342`, `:497` (the compact one); L3: `browser/header-display.spec.mjs:146` (FN-12j) @behaviour |
| FN-12k | MUST | pass | L1: `core/measured-font.test.ts:42`, `:59`, `:68`, `:101` (what is measured), `:155` (a measured font beats a Wrapper's widths, explicit Cell Metrics beat it), `:168`, `:181`, `:199` (once per Font Key and document); L2: `core/grid-font.test.ts:33`, `:47` (no font reads nothing), `:55` (12px and 16px on one page, ten grids one reading), `:67` (never on scroll, update or the same options), `:77`, `:87`, `:108` (a face loading), `core/browser-reports.test.ts:218`, `mantine/mantine-ex-grid.test.ts:61`, `mui/mui-ex-grid.test.ts:86`, C# ScriptGridWindowTests.cs:89, :139; L3: `browser/fonts.spec.mjs:79` (11, 13 and 18px), `:96` (12px beside 16px), `:105` (a web face that arrives later), `:122` (ExSheet and ExPivot at 18px, #637) @behaviour; row widened by ADR-0630's note of 2026-12-18 (#660, #662): `sheet/create-sheet.test.ts:2802`, `:2836`, `:2858`, `:2889`, `pivot/pivot-view.test.ts:894`, `:918`, `:923` |
| FN-12l | MUST | pass, a clause no test asserts, accepted as is | L1: `core/measured-font.test.ts:130` (a size of 0 or of another kind, a blank family, a family holding `;`, an unknown part), `:145` (a line taller than the row, and than the header); L2: `core/grid-font.test.ts:121` (a failed face told to `onFontProblem`, the reading kept), `:143` (a refused update leaves the grid as it was), `core/browser-reports.test.ts:212` (no `document.fonts`, naming ADR-0630), C# ScriptGridWindowTests.cs:109, :129. Not asserted: a family holding each of `{ } < > \` or a control character (`;` is), and ADR-0630's name in each refusal's message but `document.fonts`' (the messages are `core/src/columns/measured-font.ts:36` to `:56`) |
| FN-13 | MUST | pass | `ExGrid.Tests/QuerySerialisationTests.cs:32 FN13_no_public_signature_mentions_an_expression_type`, `:21 FN13_a_row_range_round_trips…`, `cases/view-state/equality.json:3196 'FN-13 …'` (+70); no `Expression<` in any `PublicAPI.Unshipped.txt` |
| FN-14 | MUST | pass | L1: `cases/query/sort.json:7`, `:17`, `cases/query/text.json:7` (+N, run by `core/query.test.ts:31`); `ExGrid.Tests/SortSemanticsTests.cs:22 Sort_collation_is_ordinal_and_ignores_current_culture` (+N) |
| FN-15 | MUST | pass | Inspection: `grep -n '\.sort(' packages/core/src/dom/*.ts` prints nothing; no `.filter(` there reads a row against a predicate (the one over rows, `edited-row.ts:156`, matches a Row Key) |
| FN-16 | MUST | pass, accepted as is | L2: `core/grid-pager.test.ts:63 'the pager turns pages …'`, `:51`. Not asserted: a page click raises the same Range Request shape as a scroll |
| FN-17 | MUST | pass | L2: `react/chrome.test.ts:124-130` (the slot contracts against plain Chrome), `packages/mantine/test/contracts.test.ts:19`, `packages/mui/test/contracts.test.ts` (same contracts); `ExGrid.MudBlazor.Tests/MudGridChromeTests.cs`; L3: `browser/popovers.spec.mjs` (per Chrome), `browser/mud-app.spec.mjs:430` |
| FN-18 | MUST | pass | L2: `core/grid-filter-slot.test.ts:208 'FN-18: an operator the core did not offer … refused by name'`, `react/menu-slot-contract.ts:94`, `:131`; `ExGrid.MudBlazor.Tests/MudScriptFilterPanelTests.cs:66` |
| FN-19 | MUST | pass | L1: `cases/selection/queries.json:16 'count … needs no data'`, `cases/selection/range.json:19`; L2: `core/grid-off-screen.test.ts:28`, `:44` |
| FN-20 | SHOULD | pass, accepted as is | L2: `core/grid-formula-bar.test.ts:70 'the bar reads the Focus cell's text …'`. Not asserted: a `####` cell's bar shows the value, not `####` |
| FN-21 | MUST | pass, accepted as is | L2: `core/grid-consumer-popover.test.ts:147 'while a popup of the contents' own is open, Escape is the popup's'`; L3: `browser/mud-app.spec.mjs:552`, `:568`, `:582` (each for MudSelect and MudDatePicker, both Blazor hosts). Not asserted: the other grid unaffected; the Inner Popup clauses for a grid inside a MudDialog (`:630` only draws and chooses) |
| FN-22 | MUST | pass | core/grid-dom.test.ts:257; ExGrid.Components/ScriptGridWindowTests.cs:38 (fixed by #539) |
| FN-22a | MUST | pass | L1: `cases/columns/computed-columns.json` `:5`, `:8`, `:7`; `cases/data/row-formula.json` `:7`, `:21` ; run by `core/computed-columns.test.ts` and `data/row-formula-cases.test.ts`, and C#: `ExGrid.Tests/Cases/ComputedColumnCaseTests.cs` `:58` and its cases; `ExGrid.Data.Tests/Cases/RowFormulaCaseTests.cs` `:19`; L2: `core/computed-columns.test.ts` `:110`, `:121`, `:172`; L3: `browser/computed-columns.spec.mjs` `:19` (React and both Blazor hosts) |
| FN-23 | MUST | pass | L2: `core/grid-full-text.test.ts` `:44`, `:118`, `:133`; L3: `browser/full-text.spec.mjs` `:42`, `:46` |
| FN-24 | MUST | pass | L2: `core/grid-full-text.test.ts` `:80`, `:101`, `:133`, `:173` |
| FN-25 | MUST | pass | L2: `core/grid-full-text.test.ts` `:146` |
| UX-1 | MUST | pass | `ExSheet.MudBlazor.Tests/NoColourParameterTests.cs:123 UX1_no_public_component_parameter_is_a_colour`, `:145`; `core/stylesheet-lengths.test.ts:368`, `:398` (UX-1) |
| UX-2 | MUST | pass | L3: `browser/presentation.spec.mjs:21 'geometry tokens are inline and read-only … (UX-2)'` |
| UX-3 | MUST | pass | L3: `browser/presentation.spec.mjs:93 '… at every preset'`, `browser/mud.spec.mjs:24 (UX-3)`, `browser/mantine.spec.mjs:28`, `browser/mui.spec.mjs:28` |
| UX-4 | MUST | pass | L3: `browser/presentation.spec.mjs:777 'every class under the root is one ADR-0029 names (UX-4)'`; what the row gained since 0.6.0: L3: `browser/presentation.spec.mjs` `:777` ; L1: `core/class-names.test.ts` `:40`, `:49` |
| UX-5 | MUST | pass, accepted as is | L3: `browser/presentation.spec.mjs:173 '… recolours the paint (UX-5, the paint half)'`, `browser/mud.spec.mjs:234 'a theme switch re-renders nothing inside the grid: the rows are the same elements'`. Not asserted: the count half on the React host, and a .NET render count |
| UX-6 | MUST | pass | L3: `browser/presentation.spec.mjs:189`, `browser/mud.spec.mjs:45` (UX-6); `ExGrid.MudBlazor.Tests/WrapperStylesheetTests.cs:112` |
| UX-7 | MUST | pass | L3: `browser/presentation.spec.mjs:205 'UX-7 … under forced colors every Cell State and Row Kind stays tellable'` |
| UX-8 | MUST | pass | L3: `browser/presentation.spec.mjs:464 'under a dark scheme … (UX-8)'` (4.5:2); `ex-grid.css` declares no `color-scheme` (two comment lines only) |
| UX-9 | MUST | pass | L3: `browser/gestures.spec.mjs:193 (UX-9)`, `browser/mud.spec.mjs:63 (UX-9)`, `browser/mantine.spec.mjs:57 (UX-9 / ADR-0390, #553)` (+`mui.spec.mjs:57`), each now judging the outline's 3:1 and the action button's colours too (#558) |
| UX-10 | SHOULD | pass | L3: `browser/gestures.spec.mjs:218 'narrowing the scrollbar by token … (UX-10)'`, `browser/stripes.spec.mjs:277` |
| UX-11 | MUST | pass | L2: `core/grid-column-menu.test.ts:64` (inline max-height), `core/grid-context-menu.test.ts:140`; L3: `browser/popovers.spec.mjs:201`, `:223` (UX-11), `browser/mud-app.spec.mjs:363 'WR-7: a grid in a MudDialog opens its popovers whole'` |
| UX-11a | MUST | pass | L2: `core/grid-context-menu.test.ts:243 '… a box shrunk below a row of room closes it'`; L3: `browser/stretch.spec.mjs:116 (UX-11a)` |
| UX-11b | MUST | pass | L3: `browser/sizing.spec.mjs:288 (UX-11b)` |
| UX-12 | MUST | accepted as is, no test | Inherits §4.1: A11Y-8 and A11Y-14 are gaps |
| UX-13 | MUST | pass, accepted as is | L2: `core/grid-bands.test.ts:26 'UX-13 / RR-11 …'`; L3: `browser/mud.spec.mjs:252 '… in the hovered instance only (UX-13)'` (two grids, no row class, gone after leave). Not asserted: the band's fill is `--ex-row-hover-background` |
| UX-14 | MUST | pass | L3: `browser/features.spec.mjs:1487 'the chosen action is outlined, with and without forced colors (UX-14)'` |
| UX-15 | MUST | pass, accepted as is | L2: `core/grid-row-kind.test.ts:25 '… stays with its row on scroll'`, `:45` (Placeholders); L3: `browser/stripes.spec.mjs:87 (UX-15)`, `browser/appearance.spec.mjs:434`. Not asserted: parity under a pager |
| UX-16 | MUST | pass | L3: `browser/stripes.spec.mjs:111`, `:226`, `:258` (UX-16) |
| UX-17 | MUST | pass | L3: `browser/selection-look.spec.mjs:77 'UX-17 (${chrome} Chrome) …'` |
| UX-18 | MUST | pass | L3: `browser/selection-look.spec.mjs:111`, `:132`, `:152` (UX-18); `ExGrid.Components/ShippedStylesheetTests.cs:210` |
| UX-19 | MUST | pass | L1/2: `cases/paint/selection-styles.json`, `ExGrid.MudBlazor.Tests/WrapperStylesheetTests.cs:25`, `ExSheet.MudBlazor.Tests/PaperStylesheetTests.cs:92`; L3: `browser/selection-look.spec.mjs:182`, `:195`, `:227` (+5), `browser/sheet-paper.spec.mjs:209`, `browser/mud.spec.mjs:169`; 150% via `chrome-150` |
| UX-20 | MUST | pass | L3: `browser/presentation.spec.mjs:376 'the Modified mark is a triangle … (UX-20)'`; what the row gained since 0.6.0: The Modified mark: L3: `browser/presentation.spec.mjs` `:376`; the Generated mark: L3: `browser/presentation.spec.mjs` `:428` |
| UX-21 | MUST | pass, accepted as is | L1: `cases/selection/heading-marks.json`, `core/heading-marks-property.test.ts:36`; L2: `core/grid-row-headings.test.ts:156`, `core/grid-selection.test.ts:275`; L3: `browser/heading-mark.spec.mjs:76`, `:321`, `:379` (+8). Not asserted: no row repainted as the Selection moves the Heading Mark (`grid-selection.test.ts:255` holds it for the pinned shade only); what the row gained since 0.6.0: As in 0.6.0's record. Reworded: the marked letters of a Sheet are `#1E6B41` in the light scheme (4.5:1). L3: `browser/heading-mark.spec.mjs` `:165`, `:246`. No test: that no row is repainted as the Selection moves the mark, which 0.6.0 accepted as is |
| UX-22 | MUST | pass, a clause no test asserts, accepted as is | L3 under forced-colours emulation: `browser/forced-colors.spec.mjs:17` (the chosen candidate, and no other) @behaviour, `:34` (the MudBlazor Wrapper's column menu item) @blazor, `:51` (the chart menu's item the arrows reached, a tooltip swatch's colour), `:82` (a Sheet's edited field, a cell's Fill), `:99` (the MUI Wrapper's menu item) @behaviour; L2: `chart/chart-dom.test.ts:1717` (↓, ↑, Home and End), `:483` (Escape dismisses the tooltip). The row's pass condition is met whole. Not asserted, of the criterion's own list: a pressed or selected control, a Reject's mark and where a dragged field lands, under forced colours (the stylesheets' rules, not painted in a test) |
| UX-23 | MUST | pass | L1: `core/stylesheet-grounds.test.ts` `:123`, `:138` |
| UX-24 | MUST | pass, one clause without a test of its own | L3: `browser/text-contrast.spec.mjs` `:17`, `:40`; and `browser/text-contrast.mjs` in every layer-3 test that opens a page in Chrome or Edge, whose findings fail that test (CON-1). No test: that the reading names what is wrong in a Wrapper's popover under a header of its own colours (`browser/search.spec.mjs` `:103` was red on it in CI before the mend, because `/mud` paints its header in the primary) |
| A11Y-1 | MUST | pass | L2: `core/grid-dom.test.ts:54` (`role="grid"` on the Grid Element, none on the root, ADR-0610), `core/grid-actions.test.ts:96` (gridcell), `core/grid-header-groups.test.ts:36` (row/columnheader); L3: `browser/aria-rows.spec.mjs:155` (rows owning headers and cells in the tree) |
| A11Y-2 | MUST | pass | L2: `core/grid-dom.test.ts:54` (1001), `core/grid-header-groups.test.ts:36` (1002 under a band), `core/grid-row-headings.test.ts:284` (hidden header); L3: `browser/aria-rows.spec.mjs:155` (402), `:194` (21), `:254` (1048577) |
| A11Y-3 | MUST | pass | L2: `core/grid-dom.test.ts:113` (indices after a scroll), `core/grid-header-groups.test.ts:150`; L3: `browser/aria-rows.spec.mjs:155`, `:194`, `:254` (far down), `browser/virtualisation.spec.mjs:615` (header `aria-colindex` after panning) |
| A11Y-4 | MUST | pass | L2: `core/grid-edit.test.ts:115`; L3: `browser/features.spec.mjs:1089`, `browser/key-field.spec.mjs:833`, `:864`, `:909` (+1) |
| A11Y-5 | MUST | pass | L2: `core/grid-edit.test.ts:115`, `:136`; L3: `browser/mud-app.spec.mjs:255 'WR-7: the two grids … stay independent'` (own id spaces), `browser/key-field.spec.mjs:899`, `:677` |
| A11Y-6 | MUST | pass | L3: `browser/features.spec.mjs:1649 'A11Y-6 …'` |
| A11Y-7 | MUST | pass | L2: `core/grid-dom.test.ts:448` (`aria-label` the number, text `####`), `core/grid-cell-paint.test.ts:105` |
| A11Y-8 | MUST | accepted as is, no test | No test greps for `aria-selected` after a drag (the bUnit check went with #501). Code writes it only on listbox options (completion, find-all list, filter values), never on a cell |
| A11Y-9 | MUST | pass | L3: `browser/features.spec.mjs:1625 'A11Y-9: a drag across 200 rows writes the live region once …'`; L2: `core/grid-selection.test.ts:119` |
| A11Y-10 | MUST | pass | L3: `browser/features.spec.mjs:1608 'A11Y-10 …'` |
| A11Y-11 | MUST | pass | L2: `core/grid-dom.test.ts:351` (every Placeholder `aria-busy="true"`) |
| A11Y-12 | MUST | pass, accepted as is | L3: `browser/heading-mark.spec.mjs:192` (overlay layer `aria-hidden`), `browser/aria-rows.spec.mjs:155` (tree holds only rows). Not asserted: the Selection layers' `aria-hidden` (`row-bands.ts:45` sets it on each) |
| A11Y-13 | MUST | pass | L2: `core/grid-header-groups.test.ts:36` (`aria-colspan` = member count, 1 and 2) |
| A11Y-14 | MUST | accepted as is, no test | No test counts row paints across a drag with the live region; `core/grid-selection.test.ts:119` checks the announcement, not paints |
| A11Y-15 | MUST | pass, accepted as is | L2: `core/grid-edit.test.ts:350 'ED-15: a Reject … shows and says the Consumer's sentence'` (`aria-invalid`, `.ex-announce` verbatim), `react/editor-slot-contract.ts:185`; L3: `browser/features.spec.mjs:991`. Not asserted: one write per Reject; nothing written on Accept or Flag |
| A11Y-16 | MUST | pass | L2: `core/grid-copy.test.ts:243 'A11Y-16 …'`; L3: `browser/features.spec.mjs:402 '… announced in the root's live region … again when repeated (A11Y-16)'` (DemoHost line has no role) |
| A11Y-17 | MUST | pass | L2: `core/grid-actions.test.ts:87 '… out of the tab sequence …'`; L3: `browser/features.spec.mjs:1465 (A11Y-17)` |
| A11Y-18 | MUST | pass, accepted as is | L2: `core/grid-actions.test.ts:122`, `:159`, `:87` (label); L3: `browser/key-field.spec.mjs:964`. Not asserted: the attribute cleared while the chosen button is not painted |
| A11Y-19 | MUST | pass | L2: `core/grid-column-menu.test.ts:56` (menu named by header), `core/grid-filter-panel.test.ts:87` (dialog named by header), `core/grid-context-menu.test.ts:45`; L3: `browser/popovers.spec.mjs` (roles, per Chrome incl. MudBlazor) |
| A11Y-20 | MUST | pass | L2: `blazor/bridge.test.ts:155 'A11Y-20 …'`, `ExGrid.Components/ScriptGridHandleTests.cs:61`, `ExSheet.Components/ScriptSheetTests.cs:258` (+`ExPivot.Components/ScriptPivotTests.cs:77`); L3: `browser/circuit.spec.mjs:481 '… no grid to press or tab to until its circuit connects (A11Y-20)'`; what the row gained since 0.6.0: L2: `ExBoard.Tests/ScriptBoardTests.cs` `:161`; `board-blazor/bridge.test.ts` `:131`; `ExChart.Components/ScriptChartTests.cs` `:389` (the chart and the surface), `:408`; L3: `browser/board-sheet.spec.mjs` `:164` |
| A11Y-21 | MUST | pass | L3: `browser/key-field.spec.mjs:677`, `:964` (A11Y-21, per Chrome) |
| A11Y-22 | MUST | pass, a clause no test asserts, accepted as is | L2: `core/grid-edit.test.ts:421` (named `Notional, row 5`, described `Enter mode`, then `Edit mode`), `:454` (a Reject's message describes it beside its mode), `:486` (a Consumer's `commandLabel`), `core/grid-editor-slot.test.ts:154` (a Chrome's field); L3 over the DevTools protocol on `/sheet`: `browser/key-field.spec.mjs:690` (per Chrome) @behaviour and @blazor. Not asserted: the description `Point mode` (`editor-mode-point`); Enter's and Edit's are |
| A11Y-23 | MUST | pass, a clause no test asserts, accepted as is | L2: `core/grid-edit.test.ts:437` (once per F2, emptied when the edit ends), `:421` (opening writes nothing), `:454`, `:469` (a Reject and a refusal are not displaced); L3: `browser/key-field.spec.mjs:690` (per Chrome). Not asserted: that a mode Point enters or leaves by typing writes nothing |
| A11Y-24 | MUST | pass | L2: `core/grid-column-menu.test.ts:299` (the dialog's name `Column width, Book`, the field's label), `:313` (39, 4097, 150.5, `wide` and nothing typed: `aria-invalid`, described by the refusal, the keyboard kept, the live region, nothing reported); L3: `browser/popovers.spec.mjs:553` (per Chrome) @behaviour and @blazor |
| A11Y-25 | MUST | pass, a clause no test asserts, accepted as is | L3: `browser/popovers.spec.mjs:541` (the band at least 24 CSS pixels wide; a press at its far edge opens the menu and sorts nothing; per Chrome) @behaviour and @blazor. Not asserted: that the band never reaches over the label |
| A11Y-26 | MUST | pass | L2: `core/grid-name.test.ts:25`, `:32` (two grids), `:40` (Japanese words), `:48` (a readonly field), `:64`, `:71` (renamed in place, no row painted again), `:83` (a blank name refused), `blazor/bridge.test.ts:660`, `pivot/pivot-view.test.ts:377`, `sheet/create-sheet.test.ts:94`, C# ScriptGridWindowTests.cs:76, ExPivot.Components/ScriptPivotTests.cs:569, ExSheet.Components/ScriptSheetTests.cs:78; L3 over the DevTools protocol on `/sheet`: `browser/key-field.spec.mjs:677` (per Chrome) @behaviour and @blazor |
| A11Y-27 | MUST | pass | L2: `core/grid-dom.test.ts:54` (the grid element's attributes and what it owns, the root without a role); L3 over the DevTools protocol: `browser/aria-rows.spec.mjs:229` (`/features`, `/wide`, `/sheet`, `/pinned-rows`), `:239` (a Cell Editor open) @behaviour |
| HG-1 | MUST | pass | L1: `cases/columns/header-group-layout.json:7 'HG-1 …'`; L2: `core/grid-header-groups.test.ts:36` (members declared out of order) |
| HG-2 | MUST | pass | L2: `core/grid-header-groups.test.ts:36` (width spans members), `:69 '… says its rowspan'` |
| HG-3 | MUST | pass | L1: `cases/columns/header-group-layout.json:90 'HG-3 …'`; L2: `core/grid-header-groups.test.ts:69` |
| HG-4 | MUST | pass | L1: `cases/columns/header-group-layout.json:16 'HG-4 …'` |
| HG-5 | MUST | pass | L1: `cases/columns/header-group-layout.json:22 'HG-5 …'`; L2: `core/grid-header-groups.test.ts:98 "'Apart' members are not adjacent"` |
| HG-6 | MUST | pass | L1: `cases/columns/header-group-layout.json:28`, `:34`, `:43` |
| HG-7 | MUST | pass | L1: `cases/columns/header-group-layout.json:49 '… naming the boundary'`, `:55`, `:63`; L2: `core/grid-header-groups.test.ts:98` |
| HG-8 | MUST | pass, accepted as is | L2: `core/grid-header-groups.test.ts:36` (band 2 × 28 at one tier), `:150` (rows' place moves with tiers); L1: `cases/viewport/geometry.json:83`. Not asserted: the first painted row at a scroll offset identical at 0, 1 and 2 tiers |
| HG-9 | MUST | pass | L2: `core/grid-header-groups.test.ts:98` ('must exceed the header band — 2 tiers × 28px …') |
| HG-10 | MUST | accepted as is, no test | No test scrolls a group's first members out of the DOM and reads its `left`/`width` |
| HG-11 | MUST | accepted as is, no test | No test counts member resolution across scroll steps; `core/grid-header-groups.test.ts:113` keeps the rectangle across a re-push and a Sort but scrolls nothing |
| HG-12 | MUST | accepted as is, no test | No test of a long group label over narrow columns (no `####`, ellipsis, member Auto widths kept) |
| HG-13 | MUST | pass | `ExGrid.Components/ShippedStylesheetTests.cs:32 The_shipped_stylesheet_aligns_nothing_vertically`, `ExGrid.Tests/NoVerticalAlignmentTests.cs:21 Nothing_public_offers_a_vertical_alignment`; L3: `browser/presentation.spec.mjs:583 (HG-13)`; the row's grep over `dotnet/src/ExGrid/Assets/` finds nothing; what the row gained since 0.6.0: L2: `ExGrid.Components/ShippedStylesheetTests.cs` `:32`; L2: `core/grid-cell-layout.test.ts` `:69` |
| HG-14 | MUST | pass | L1: `cases/columns/header-reorder.json:20 'HG-14 …'`; L2: `core/grid-column-gestures.test.ts:174`; L3: `browser/gestures.spec.mjs:30`, `:68` |
| HG-15 | MUST | pass | L1: `core/header-groups.test.ts:9 'HG-15 …'`, `cases/columns/header-reorder.json:39`; L3: `browser/gestures.spec.mjs:68 'HG-14/HG-15 …'` |
| HG-16 | MUST | pass, accepted as is | L2: `core/grid-header-groups.test.ts:134 'a click on a rectangle sorts nothing …'`. Not asserted under tiers: Focus never enters the header; no tier row copied (the selection and copy code takes no tiers) |
| HG-17 | MUST | accepted as is, no test | No test counts elements per rectangle or row paints with groups (3 groups over 40 columns) |
| HG-18 | MUST | pass | L1: `cases/columns/header-group-toggle.json:61`; L2: `core/grid-header-group-toggle.test.ts:74`, `:110`; L3: `browser/group-toggle.spec.mjs:34 'HG-18 …'` |
| HG-19 | MUST | pass | L1: `cases/columns/header-group-toggle.json:26`, `:31`, `:46` (+4), `cases/columns/header-group-toggle-layout.json:7`, `:19`; L2: `core/grid-header-group-toggle.test.ts:178`, `:183` |
| HG-20 | MUST | pass | L2: `core/grid-header-group-toggle.test.ts:119 'HG-20 …'` |
| HG-21 | MUST | pass | L1: `cases/columns/header-group-toggle-layout.json:31`, `:45`, `:59`, `cases/keys/header-group-keys.json:7`, `:17`, `:24`; L2: `core/grid-header-group-toggle.test.ts:143`, `:155`, `:168` |
| HG-22 | MUST | pass | L1: `cases/columns/header-group-toggle.json:69`; L2: `core/grid-header-group-toggle.test.ts:130`; L3: `browser/group-toggle.spec.mjs:51 'HG-22 …' @blazor` (Server, answers held) |
| HG-23 | MUST | pass | L1: `cases/columns/header-group-toggle-layout.json:68`, `:76`, `:86`; L2: `core/grid-header-group-toggle.test.ts:194`, `:207`, `:225` (+4); L3: `browser/group-toggle.spec.mjs:64` |
| HG-24 | MUST | pass | L2: `core/grid-header-group-toggle.test.ts:322 'HG-24 … wears its %s mark, the reason its description'` (four states); L3: `browser/group-toggle.spec.mjs:82 'HG-24 …'` (tokens, forced colours) |
| DIR-1 | MUST | pass | L2: `core/grid-dom.test.ts:54` (`dir: 'ltr'` on the root) |
| DIR-2 | MUST | pass | L3: `browser/presentation.spec.mjs:487 'inside an RTL ancestor the grid stays an LTR island (DIR-2)'` |
| DIR-3 | MUST | pass | L3: `browser/presentation.spec.mjs:546 'DIR-3 …'` |
| DIR-4 | SHOULD | pass | `ExGrid.Components/ShippedStylesheetTests.cs:53 DIR4_the_shipped_stylesheet_uses_no_logical_property`; the row's grep over `ex-grid.css` finds nothing |
| VZ-1 | MUST | pass | L3: `browser/virtualisation.spec.mjs:209 'the element count is the same at 10³, 10⁵ and 10⁶ rows (VZ-1 …)'` |
| VZ-2 | MUST | pass | L2: `core/grid-dom.test.ts:54` (20 rows at 1000), `:113 'a row that stays on screen is not painted again …'`; L3: `browser/virtualisation.spec.mjs:209`, `:334` |
| VZ-3 | MUST | pass | L1: `cases/viewport/geometry.json:15`, `:22`, `:37` ('fractional heights are carried') |
| VZ-4 | MUST | pass | L1: `cases/columns/geometry.json:373` (slice), `:139`; L2: `core/grid-dom.test.ts:351` (pinned cells while flung); L3: `browser/virtualisation.spec.mjs:615 (DOM-3)` |
| VZ-5 | MUST | pass, accepted as is | L2: `core/grid-dom.test.ts:351` (Placeholders until 150 ms of stillness, real cells at 150); L1: `cases/viewport/geometry.json:73`, `cases/columns/geometry.json:139`. Not asserted: a horizontal fling's Placeholders at layer 2 |
| VZ-6 | MUST | accepted as is, no test | No test sets `virtualiseColumns: false` (none in `packages/*/test`, `tests/browser`, `dotnet/tests`) |
| VZ-7 | MUST | pass | L2: `core/grid-dom.test.ts:54` (`.ex-spacer` 24 + 1000 × 24), `core/grid-pager.test.ts:63` |
| VZ-8 | MUST | pass | core/grid-dom.test.ts:299; cases viewport/compression.json:8, :16, :23 (fixed by #539: the header band counts) |
| VZ-9 | MUST | pass | L1: `cases/viewport/box.json:7`, `:35`; L2: `core/grid-dom.test.ts:413`; L3: `browser/scrollbar.spec.mjs:230`, `:240` |
| VZ-10 | MUST | pass | L3: `browser/scrollbar.spec.mjs:266 'at every zoom level, after moving again'` (Linux CI, classic scrollbars) |
| VZ-11 | MUST | pass | core/grid-dom.test.ts:275 (fixed by #539: the first row in view is kept) |
| VZ-12 | MUST | pass | L2: `core/grid-dom.test.ts:427` (reported 0 and band-tall heights throw nothing, paint nothing), `core/grid-header-groups.test.ts:98` (declared height too small throws) |
| VZ-12a | MUST | pass | L3: `browser/stretch.spec.mjs:35`, `:47`, `:90` (VZ-12a) |
| VZ-12b | MUST | pass | L2: `core/grid-dom.test.ts:427 'ADR-0028 (VZ-12b) … heard once'`; L3: `browser/stretch.spec.mjs:74 '… names the parent (VZ-12b)' @blazor` |
| VZ-13 | MUST | pass | core/grid-dom.test.ts:286; core/grid-pager.test.ts:51 (fixed by #539: page-local re-anchor) |
| VZ-14 | MUST | pass | L3: `browser/scrollbar.spec.mjs:345 'the Focus stays readable with the OS doing the scaling'`, run by `ci.yml` `windows-desktop` at 125% (:606) and 150% (:615), Chrome and Edge |
| VZ-15 | MUST | pass | L1: `cases/viewport/compression.json:45`, `:58`, `:79`; L3: `browser/virtualisation.spec.mjs:154 (VZ-15)` and the scrollbar/BIG/SH/DC tests in project `chrome-150` (`playwright.config.mjs:246`); the zoom that moves the ceiling: `core/grid-ceiling.test.ts` (8), `browser/virtualisation.spec.mjs`, `:307`; Firefox's ceiling, 8,388,608 px: `core/browser-reports.test.ts` |
| VZ-16 | MUST | pass | L2: `core/grid-dom.test.ts:54` (`--ex-dp`), `core/grid-row-headings.test.ts:85` (2.25), `core/browser-reports.test.ts:130`, `:140` (a window that is not the script's: its Device Pixel read, its change heard, the script's window never asked; +2 `:161`, `:168`, a root no window shows refused, nothing left behind); L3: `browser/device-pixel-225.spec.mjs:37 'VZ-16 …'`, `browser/popout.spec.mjs:18 'VZ-16 / #565: a grid in a window the page opened is told that window's Device Pixel, at its mount and as it changes'`, `browser/windows-desktop.spec.mjs:207 'VZ-16 … a real browser zoom is told …'` (`ci.yml` `windows-desktop` :615) |
| VZ-17 | MUST | pass, accepted as is | L1: core/column-geometry.test.ts:12, :24; cases/columns/geometry.json:455, :444; L2: `core/grid-row-headings.test.ts:85`; L3: `browser/part-c.spec.mjs:455 'VZ-17/DC-59 …'`. Not asserted: Selection, Cell Editor and hit test reading the rounded edges; View State, resize report and `####` keeping declared widths at a fractional ratio |
| VZ-18 | MUST | pass | L2: `core/grid-selection.test.ts:165`, `:196`; L3: `browser/virtualisation.spec.mjs:79`, `:113` (VZ-18). The Citrix check is withdrawn (row's note of 2026-11-02) |
| VZ-19 | MUST | pass | L1/2: core/column-geometry.test.ts:36 (every ratio); L3: `browser/sheet-paper.spec.mjs:714 'SH-41/VZ-19 (${chrome} Chrome) …'` (incl. `chrome-150`); the pixel is `.ex-cell-numeric`'s alone (`ex-grid.css:400`) |
| VZ-20 | MUST | pass, a clause no test asserts, accepted as is | L1: `cases/viewport/pinned-rows.json` (the scrollbar's length, a Pinned Row at every offset, a result shorter than both counts); L2: `core/grid-pinned-rows.test.ts:43`, `:59`; L3: `browser/pinned-rows.spec.mjs:55` (the start, the middle and the end of 2,000 rows) @behaviour, `:103` (both bands at their edges far down) @blazor. Not asserted on the Blazor hosts: the bands at each scroll position (one position is, by `:103`) |
| VZ-21 | MUST | pass | L1: `cases/viewport/pinned-rows.json` (a reveal clear of both bands, a Pinned Row not revealed, PageUp and PageDown by the rows between the bands); L2: `core/grid-pinned-rows.test.ts:110`; L3: `browser/pinned-rows.spec.mjs:66` (Ctrl+Home and Ctrl+End) @behaviour |
| VZ-22 | MUST | pass, a clause no test asserts, accepted as is | L2: `core/grid-pinned-rows.test.ts:65`, `:88` (the press); L3: `browser/pinned-rows.spec.mjs:66` (a press on a band, a Shift press across the scrolling rows, the Selection painted in both bands) @behaviour, `:103` (an edit typed on a Pinned Row's cell) @blazor. `:91` (a press in the Cell Editor places the caret and leaves the edit open) @behaviour. Not asserted: a drag from a band, which the Shift press stands for; that the Cell Editor stands in the band; and, on the Blazor hosts, the press and the range |
| VZ-23 | MUST | pass | L1: `cases/viewport/pinned-rows.json` ('bands that would leave less than one row between them are suspended, and the counts asked for stand') |
| VZ-24 | MUST | pass, a clause no test asserts, accepted as is | L2: `core/grid-pinned-rows.test.ts:123` (a source that cannot hand the rows, a pager, a count that is no whole number), `core/pinned-rows-sources.test.ts:78`; L1: `cases/viewport/pinned-rows.json` (a count). Not asserted: the refusal from C#, over a source that is no `IPinnedRowsSource`, which crosses as `pinsRows` (`dotnet/src/ExGrid/Components/ExGrid.cs:1362`, `blazor/src/dotnet-source.ts:195`) |
| VZ-25 | MUST | pass | L1: `core/pinned-rows-sources.test.ts:33`, `:50`, `:58`, `:73`; C# ExGrid.Tests/PinnedRowsSourceTests.cs:21, :40, :49, :63 |
| VZ-26 | MUST | pass | L1: `core/pinned-rows-sources.test.ts:115`, `:130`, `:140`, `:155`; C# ExGrid.Tests/PinnedRowsSourceTests.cs:72, :103, :118; L3: `browser/pinned-rows.spec.mjs:103` @blazor |
| VZ-27 | MUST | pass | L1: core/row-groups.test.ts:64, :71, :81, :87, :110, :118, :149; C# ExGrid.Tests/RowGroupsTests.cs:58, :71, :114, :162 |
| VZ-28 | MUST | pass | L1: core/row-groups.test.ts:156, :271, :310; C# ExGrid.Tests/RowGroupsTests.cs:174, :267, :296 |
| VZ-29 | MUST | pass | L1: core/row-groups.test.ts:172, :186, :253, :280, :291; C# ExGrid.Tests/RowGroupsTests.cs:174, :254, :283 |
| VZ-30 | MUST | pass | L2: core/grid-row-toggle.test.ts:62, :73, :86, :100, :129, :204; ExGrid.Components/ScriptGridRowToggleTests.cs:40, :116, :133; L3: browser/row-toggle.spec.mjs:28, :61 |
| VZ-31 | MUST | pass | L2: core/grid-row-toggle.test.ts:73, :110; L3: browser/row-toggle.spec.mjs:28 |
| VZ-32 | MUST | pass | L2: core/grid-row-toggle.test.ts:186 |
| VZ-33 | MUST | pass | L1: C# ExGrid.Tests/RowGroupsTests.cs:90; L2: core/grid-held-group-rows.test.ts:105, :205, :218, :253; ExGrid.Components/ScriptGridRowToggleTests.cs:150; L3: browser/row-toggle.spec.mjs:102, :126 (React and both Blazor) |
| VZ-34 | MUST | pass | L2: core/grid-held-group-rows.test.ts:148, :164, :247 |
| VZ-35 | MUST | pass | L2: core/grid-held-group-rows.test.ts:137, :176; L3: browser/row-toggle.spec.mjs:102, :126 |
| VZ-36 | MUST | pass | L2: core/grid-held-group-rows.test.ts:189 |
| VZ-37 | MUST | pass | L2: `core/grid-row-toggle.test.ts` `:220`, `:259`, `:277`, `:231` (the text and a copy); C#: `ExGrid.Components/ScriptGridRowToggleTests.cs` `:55`; L3: `browser/row-toggle.spec.mjs` `:45` |
| VZ-38 | MUST | pass | L2: `core/grid-row-toggle.test.ts` `:220`, `:245` |
| VZ-39 | MUST | pass | L1: `core/row-tree.test.ts` `:59`, `:68`, `:141`, `:270` (totalCount); `:237` (what is open outlives live data); C#: `ExGrid.Tests/RowTreeTests.cs` `:57`, `:67`, `:150`, `:282`, `:245`; the second of each list asserts that what is open outlives a Filter |
| VZ-40 | MUST | pass | L1: `core/row-tree.test.ts` `:278`, `:198`; C#: `ExGrid.Tests/RowTreeTests.cs` `:292`, `:198` |
| VZ-41 | MUST | pass | L1: `core/row-tree.test.ts` `:105`, `:115`, `:122`, `:132`; C#: `ExGrid.Tests/RowTreeTests.cs` `:109`, `:121`, `:130`, `:141` |
| VZ-42 | MUST | pass | L1: `core/row-tree.test.ts` `:150`, `:287`; C#: `ExGrid.Tests/RowTreeTests.cs` `:161`, `:302` |
| VZ-43 | MUST | pass | L1: `core/row-tree.test.ts` `:214`, `:248`; C#: `ExGrid.Tests/RowTreeTests.cs` `:216`, `:258`; L2: `core/grid-row-toggle.test.ts` `:284`; C#: `ExGrid.Components/ScriptGridRowToggleTests.cs` `:164` (the wire, for a toggle that goes; not for one that comes) |
| VZ-44 | MUST | pass | L2: `core/grid-group-panel.test.ts` `:75`, `:85`, `:99`; C#: `ExGrid.Components/ScriptGridRowToggleTests.cs` `:184`; L3: `browser/row-toggle.spec.mjs` `:132` (React host only) |
| VZ-45 | MUST | pass | L2: `core/grid-group-panel.test.ts` `:130`; L3: `browser/row-toggle.spec.mjs` `:132` (React host only) |
| VZ-46 | MUST | pass | L2: `core/grid-group-panel.test.ts` `:149`; `core/grid-chrome-slots.test.ts` `:257` (the menu of a grid that hears none). The first runs with the band shown and without it |
| VZ-50 | MUST | pass | L1: `cases/columns/trailing-geometry.json` `:8`, `:51`; L2: `core/grid-trailing-columns.test.ts` `:21`, `:33`, `:73`; L3: `browser/trailing-columns.spec.mjs` `:74`, `:78` |
| VZ-51 | MUST | pass | L1: `cases/paint/selection-styles.json` `:246`, `:259`; L1: `cases/paint/heading-mark-styles.json` `:55`; L2: `core/grid-trailing-columns.test.ts` `:91`; L3: `browser/trailing-columns.spec.mjs` `:74` (the Focus) |
| VZ-52 | MUST | pass | L1: `cases/columns/trailing-geometry.json` `:28`, `:38`; L3: `browser/trailing-columns.spec.mjs` `:74`, `:78` |
| VZ-53 | MUST | pass | L1: `cases/columns/trailing-geometry.json` `:84`, `:93`; L2: `core/grid-trailing-columns.test.ts` `:41`, `:105`, `:47` |
| VZ-54 | MUST | pass | L1: `cases/view-state/pinned-trailing.json` `:10`, `:50`; L2: `core/grid-trailing-columns.test.ts` `:52`, `:73`; L3: `browser/trailing-columns.spec.mjs` `:82` |
| VZ-57 | MUST | pass | L1: `cases/viewport/row-heights.json` `:8`, `:131`; L1: `core/row-heights.test.ts` `:19`, `:45`; L2: `core/grid-row-heights.test.ts` `:44`; L3: `browser/row-heights.spec.mjs` `:33` |
| VZ-58 | MUST | pass | L2: `core/grid-row-heights.test.ts` `:53`, `:67`, `:77`; L2: `core/grid-cell-layout.test.ts` `:159`; L3: `browser/row-heights.spec.mjs` `:58` |
| VZ-59 | MUST | pass | L1: `cases/viewport/row-heights.json` `:107`; L2: `core/grid-row-heights.test.ts` `:135`; L2: `core/grid-held-group-rows.test.ts` `:267`; L3: `browser/row-toggle.spec.mjs` `:106` |
| VZ-60 | MUST | pass | L1: `cases/viewport/row-heights.json` `:140`, `:151`; L3: `browser/row-heights.spec.mjs` `:33` |
| VZ-61 | MUST | pass | L1: `cases/viewport/row-heights.json` `:58`, `:68`, `:79`; L2: `core/grid-row-heights.test.ts` `:116`, `:86`; L3: `browser/row-heights.spec.mjs` `:73` |
| VZ-62 | MUST | pass | L1: `core/fetch-boundary.test.ts` `:53`; C#: `ExGrid.Tests/RowHeightsTests.cs` `:58`, `:78`, `:100`; L2: `core/grid-row-heights.test.ts` `:149`; L2: `blazor/bridge.test.ts` `:424`; L2: `ExGrid.Components/ScriptGridRowHeightTests.cs` `:35`, `:63` |
| VZ-63 | MUST | pass | L2: `core/grid-row-resize.test.ts` `:72`, `:85`, `:154`, `:187`; L2: `ExGrid.Components/ScriptGridRowHeightTests.cs` `:72`; L3: `browser/sheet-row-heights.spec.mjs` `:43` |
| VZ-64 | MUST | pass | L2: `core/grid-row-resize.test.ts` `:130`, `:145`, `:173`, `:303`, `:317` |
| VZ-65 | MUST | pass | L2: `core/grid-row-resize.test.ts` `:211`, `:225`, `:271` |
| VZ-66 | MUST | pass | L1: `cases/columns/wrapped-text.json` `:15`, `:58`; L1: `cases/columns/painted-lines.json` `:7`; L2: `core/grid-wrapped-text.test.ts` `:43`, `:63`, `:164`; L3: `browser/wrapped-text.spec.mjs` `:39` |
| VZ-67 | MUST | pass | L1: `cases/columns/wrapped-text.json` (every case, both languages); C#: `ExGrid.Tests/WrappedRowsTests.cs` `:50` |
| VZ-68 | MUST | pass | L1: `cases/columns/painted-lines.json` `:28`, `:35`; L2: `core/grid-wrapped-text.test.ts` `:171`, `:63`, `:75`, `:224`, `:264` |
| VZ-69 | MUST | pass | L2: `core/grid-wrapped-text.test.ts` `:142`, `:128`, `:111`, `:75`, `:85`, `:198`; L2: `blazor/bridge.test.ts` `:438`; C#: `ExGrid.Tests/WrappedRowsTests.cs` `:73`, `:100`; L2: `ExGrid.Components/ScriptGridWrappedTextTests.cs` `:66`, `:100` |
| VZ-70 | MUST | pass | L2: `core/grid-wrapped-text.test.ts` `:290`, `:233`; C#: `ExGrid.Tests/WrappedRowsTests.cs` `:23` |
| VZ-71 | MUST | pass | L2: `core/grid-cell-fonts.test.ts` `:62`, `:87`, `:149`, `:160`, `:174`; L2: `ExGrid.Components/ScriptGridSurfaceTests.cs` `:67`; L3: `browser/sheet-fonts.spec.mjs` `:136` |
| VZ-72 | MUST | pass | L2: `core/grid-cell-fonts.test.ts` `:109`, `:225` |
| VZ-73 | MUST | pass | L2: `core/grid-cell-fonts.test.ts` `:124`, `:149`, `:140`, `:132`, `:186`; C#: `ExGrid.Tests/WrappedRowsTests.cs` `:68`; L3: `browser/sheet-fonts.spec.mjs` `:77` |
| VZ-74 | MUST | pass | L1: `core/row-heights.test.ts` `:97`; L2: `core/grid-row-panels.test.ts` `:107`, `:125`, `:408`, `:433`; L3: `browser/row-panels.spec.mjs` `:55` |
| VZ-75 | MUST | pass | L2: `core/grid-row-panels.test.ts` `:125`, `:150`, `:162`, `:188`, `:182`; L3: `browser/row-panels.spec.mjs` `:87`, `:114` |
| VZ-76 | MUST | pass | L1: `core/row-panels.test.ts` `:42`, `:62`, `:99`; L1: `core/fetch-boundary.test.ts` `:77`; C#: `ExGrid.Tests/RowPanelsTests.cs` `:51`, `:105`, `:120`; L2: `core/grid-row-panels.test.ts` `:397`; L2: `ExGrid.Components/ScriptGridRowPanelTests.cs` `:86`; L3: `browser/row-panels.spec.mjs` `:162` |
| VZ-77 | MUST | pass | L2: `core/grid-row-panels.test.ts` `:197`, `:243`, `:259`; L2: `react/row-panel.test.ts` `:31`; L2: `blazor/razor-slots.test.ts` `:506`; L3: `browser/row-panels.spec.mjs` `:129` |
| VZ-78 | MUST | pass | L2: `core/grid-row-panels.test.ts` `:283`, `:310`, `:337`; L3: `browser/row-panels.spec.mjs` `:144`, `:162` |
| VZ-79 | MUST | pass, one clause without a test | L2: `core/grid-row-panels.test.ts` `:107`, `:367`, `:379`; L3: `browser/row-panels.spec.mjs` `:87`, `:144`. No test: that a wheel in a panel is its contents' (the browser scrolls the panel's own scroller; the grid listens to no wheel) |
| VZ-80 | MUST | pass | L1: `cases/selection/merged-cells.json` `:7`, `:17`, `:101`, `:195`, `:247`; L2: `core/grid-merged-cells.test.ts` `:220`, `:299`; L3: `browser/sheet-merged-cells.spec.mjs` `:32` |
| VZ-81 | MUST | pass | L2: `core/grid-merged-cells.test.ts` `:126`, `:136`, `:146`, `:183`, `:194`; L3: `browser/sheet-merged-cells.spec.mjs` `:68` |
| VZ-82 | MUST | pass | L2: `core/grid-merged-cells.test.ts` `:174`, `:230`, `:241`, `:250`, `:280`; L3: `browser/sheet-merged-cells.spec.mjs` `:117` |
| VZ-83 | MUST | pass | L2: `core/grid-repeated-values.test.ts` `:51`, `:59`, `:66`, `:73`, `:94`, `:105`; L2: `blazor/bridge.test.ts` `:466`; C#: `ExGrid.Tests/RepeatedValuesTests.cs` `:13`; L3: `browser/repeated-values.spec.mjs` `:17` |
| VZ-84 | MUST | pass | L2: `core/grid-repeated-values.test.ts` `:114`, `:143`, `:172`, `:133`; L3: `browser/repeated-values.spec.mjs` `:45` |
| VZ-85 | MUST | pass | L2: `core/grid-repeated-values.test.ts` `:189`, `:198`; L2: `ExGrid.Components/ScriptGridSurfaceTests.cs` `:220` |
| FL-1 | MUST | pass | react/filter-slot-contract.ts:93 `filterPanelSlotContract`, which imports only `@ex-grid/core`, run by react/chrome.test.ts:125, mui/test/contracts.test.ts:21, mantine/test/contracts.test.ts; inspected: packages/mui/src and packages/mantine/src import only `'@ex-grid/core'` (the package exports `.` alone); the ExGrid.MudBlazor panel is a separate assembly |
| FL-2 | MUST | pass | cases/source/from.json:339 'another column's Filter narrows a column's value list', :354 'a column's own Filter is left out of its value list' |
| FL-3 | MUST | pass | core/grid-filter-panel.test.ts:156 'TooMany gets the condition form'; core/filter-panel-choices.test.ts:148 'TooMany degrades to Excel's search box: contains'; browser/filter-panel.spec.mjs:91 'TooMany gets the condition form' (both Chromes) |
| FL-4 | MUST | pass, accepted as is | OK applies / Cancel discards: core/grid-filter-panel.test.ts:106, :245 'Cancel sends nothing'; core/grid-filter-slot.test.ts:179. **Not asserted:** one `distinctValues` fetch per opening, and no Consumer notification on a tick before OK (the code fetches once, in the `FilterPanelModel` constructor) |
| FL-5 | MUST | pass | cases/query/filter.json:7 'columns combine with And', :17 'clauses within a column can combine with Or', :39 |
| FL-6 | MUST | pass | core/query.test.ts:48 'FL-6: every operator on every column type is either offered, with its cases, or refused'; cases/query/operators.json (108 cases); cases/query/text.json, numbers.json, dates.json; C# ExGrid.Tests/Cases/QueryCaseTests.cs:46 |
| FL-7 | MUST | pass, accepted as is | cases/query/filter.json:48 'the Opaque Filter's meaning is the Consumer's'; cases/view-state/equality.json:3760 'a Query that differs in an Opaque Filter'; core/source-boundary.test.ts:107. **Not asserted:** the Opaque Filter kept through a panel's OK or Clear filter, and absent from the panel, at layer 2 (`root-painter.ts:253` and `source/filters.ts:152` keep it) |
| FL-8 | MUST | pass | cases/source/from.json:93 'Row Sequence Version moves when a Filter changes the rows'; cases/selection/held.json:12 'dropped when the sort order changes'; core/grid-selection.test.ts:213 'new rows drop the Selection, and the Consumer hears it empty' |
| FL-9 | MUST | pass | core/filter-panel-choices.test.ts:22 'applied list starts chosen, intersected with the domain just fetched', :33 'set membership, never a count', :43 'nothing chosen is never silently no filter' |
| FL-10 | MUST | pass | core/filter-panel-choices.test.ts:77, :84 'a checked value the search hides is not applied'; browser/popovers.spec.mjs:679 'S sorts, E … Enter applies the search's matches' (both Chromes) |
| FL-11 | MUST | pass | core/filter-panel-choices.test.ts:110, :117; core/grid-filter-panel.test.ts:88 (shows '(Select All Search Results)'), :106; browser/filter-panel.spec.mjs:67 (both Chromes) |
| FL-12 | MUST | pass | core/grid-filter-panel.test.ts:325 'Tab … wraps back to the first command', :357; core/grid-column-menu.test.ts:51; cases/chrome/menu-keys.json:129; browser/popovers.spec.mjs:616, :649 (both Chromes) |
| FL-13 | MUST | pass | core/filter-panel-choices.test.ts:57, :88, :93; core/grid-filter-panel.test.ts:141 'offers to add to the filter in force'; browser/popovers.spec.mjs:778 (both Chromes draw the checkbox) |
| FL-14 | MUST | pass | core/filter-panel-choices.test.ts:173, :179, :184; core/grid-filter-panel.test.ts:245 'two conditions joined by Or apply as one spec' |
| FL-15 | MUST | pass | cases/chrome/menu-keys.json:99, :108, :115 (+4); core/grid-column-menu.test.ts:51 (letters underlined `[S]ort ascending`); browser/popovers.spec.mjs:679, :726, :761 (both Chromes) |
| FL-16 | MUST | pass | core/grid-column-menu.test.ts:51 '[C]lear filter (disabled)', :105 'C clears its filter'; cases/chrome/menu-keys.json:108; browser/popovers.spec.mjs:679 |
| FL-17 | MUST | pass | L2: `core/grid-search.test.ts` `:37`; L3: `browser/search.spec.mjs` `:90` |
| FL-18 | MUST | pass | L2: `core/grid-search.test.ts` `:52`; L3: `browser/search.spec.mjs` `:37` |
| FL-19 | MUST | pass | L2: `core/grid-search.test.ts` `:66`, `:82`, `:139` |
| FL-20 | MUST | pass | L2: `core/grid-search.test.ts` `:98` |
| FL-21 | MUST | pass | L2: `core/grid-search.test.ts` `:116`, `:130` |
| FL-22 | MUST | pass | L1: `cases/query/search.json` `:24`, `:369`; L1: `cases/view-state/search.json` `:10`, `:79`; C#: `ExGrid.Components/ScriptGridHandleTests.cs` `:486`; L3: `browser/search.spec.mjs` `:41` |
| FL-23 | MUST | pass | L1: `core/filter-text.test.ts` `:26`, `:31`, `:33` |
| FL-24 | MUST | pass | L1: `core/filter-text.test.ts` `:38` |
| FL-25 | MUST | pass | L1: `core/filter-text.test.ts` `:51`, `:67`; L2: `core/grid-filter-row.test.ts` `:101` (the read-only field) |
| FL-26 | MUST | pass | L2: `core/grid-filter-row.test.ts` `:46`; L3: `browser/search.spec.mjs` `:77` |
| FL-27 | MUST | pass | L2: `core/grid-filter-row.test.ts` `:65`; L3: `browser/search.spec.mjs` `:69`, `:73` |
| FL-28 | MUST | pass | L2: `core/grid-filter-row.test.ts` `:85`; L3: `browser/search.spec.mjs` `:69` (the mark, and the rows as they were) |
| FL-29 | MUST | pass | L2: `core/grid-filter-row.test.ts` `:101`, `:115` |
| FL-30 | MUST | pass | L2: `core/grid-filter-row.test.ts` `:129`, `:148` (the reveal is asserted there, by the column painted again; the row asks layer 3 for it, and no layer-3 test scrolls to a field) |
| FL-31 | MUST | pass | L1: `cases/query/filter-periods.json` `:6`, `:101`, `:161`; C#: `ExGrid.Tests/Cases/FilterPeriodCaseTests.cs` `:9`, `:14`; L2: `core/grid-period-filter.test.ts` `:110` |
| FL-32 | MUST | pass | L2: `core/grid-period-filter.test.ts` `:41` |
| FL-33 | MUST | pass | L2: `core/grid-period-filter.test.ts` `:54` |
| FL-34 | MUST | pass, one clause without a test | L2: `core/grid-period-filter.test.ts` `:67`; C#: `ExGrid.Components/ScriptGridChromeTests.cs` `:155` (the periods cross to a Chrome); L3: `browser/search.spec.mjs` `:103`. No test: that Mantine's and MUI's panels offer the periods, which both draw from the same conditions as the built-in one |
| FL-35 | MUST | pass | L2: `core/grid-period-filter.test.ts` `:94` |
| FL-36 | MUST | pass | L1: `cases/query/groups.json` `:24`, `:323`, `:691`, `:475`, `:579`, `:635` |
| FL-37 | MUST | pass | L1: `cases/view-state/groups.json` `:10`, `:76`, `:81`, `:89`, `:105` |
| FL-38 | MUST | pass | L2: `core/grid-filter-builder.test.ts` `:65`; L3: `browser/search.spec.mjs` `:145` |
| FL-39 | MUST | pass | L2: `core/grid-filter-builder.test.ts` `:82`, `:111`, `:127`, `:174`; L3: `browser/search.spec.mjs` `:145`, `:152` |
| FL-40 | MUST | pass | L2: `core/grid-filter-builder.test.ts` `:143`, `:184` |
| FL-41 | MUST | pass | L2: `core/grid-filter-builder.test.ts` `:111`, `:159`; L2: `core/grid-period-filter.test.ts` `:117` |
| FL-42 | MUST | pass | L1: `core/column-panel-model.test.ts` `:51` and the cases under `:17`; L2: `core/grid-column-panel.test.ts` `:43`, `:136`, `:62` (its Cancel); L3: `browser/search.spec.mjs` `:171`, `:193` |
| FL-43 | MUST | pass | L1: `core/column-panel-model.test.ts` `:33`; L2: `core/grid-column-panel.test.ts` `:62`; L3: `browser/search.spec.mjs` `:171` (the drag) |
| FL-44 | MUST | pass | L2: `core/grid-column-panel.test.ts` `:83`, `:150` |
| FL-45 | MUST | pass | L2: `core/grid-column-panel.test.ts` `:97` |
| FL-46 | MUST | pass | L2: `core/grid-column-panel.test.ts` `:112` |
| FL-47 | MUST | pass | L2: `core/grid-empty.test.ts` `:28`, `:40` |
| FL-48 | MUST | pass | L2: `core/grid-empty.test.ts` `:62`; C#: `ExGrid.Components/ScriptGridHandleTests.cs` `:535` |
| FL-49 | MUST | pass | L2: `core/grid-empty.test.ts` `:40`; L3: `browser/full-text.spec.mjs` `:42`, `:46` |
| SR-1 | MUST | pass | browser/features.spec.mjs:1145 'a header click sorts and the selection is untouched by it (SR-1)'; browser/sizing.spec.mjs:114; core/grid-selection.test.ts:317 |
| SR-2 | MUST | pass | cases/selection/keyboard.json:80 'Ctrl+Shift+Down from the first row is a whole-column selection', :88 'Ctrl+Space'; core/grid-row-headings.test.ts:231 'a click on the corner selects all' |
| SR-2a | MUST | pass | cases/selection/whole-ranges.json:63, :79, :87; browser/sizing.spec.mjs:97 'Shift+click on a header selects whole columns and does not sort'; core/grid-selection.test.ts:334 |
| SR-2b | MUST | pass | cases/selection/whole-ranges.json:7 'Ctrl+Space then Shift+Right gives two whole columns', :16, :27 (+2) |
| SR-2c | MUST | pass, accepted as is | browser/sizing.spec.mjs:238, :252; browser/headings.spec.mjs:48, :71, :92; core/grid-selection.test.ts:98; core/grid-pager.test.ts:82 (Ctrl+Shift+↓ from the first row turns no page). **Not asserted:** under a pager, Shift+→ over whole columns turns no page |
| SR-2d | MUST | pass | browser/sizing.spec.mjs:114, :126, :150, :165; core/grid-selection.test.ts:357, :382 |
| SR-2e | MUST | pass | L1: cases/selection/heading-toggles.json:7, :16, :25, :35, :46, :59, :66; L3: browser/sizing.spec.mjs:178, :195, :214 (Meta only where Meta is Command); browser/headings.spec.mjs:369 |
| SR-3 | MUST | pass | inspected: `grep -n '\.sort(' packages/core/src/dom/*.ts` prints nothing; core/grid-dom.test.ts:494 (painted first row follows the source's sort), :504 (a reversed array is painted reversed) |
| SR-4 | MUST | pass, accepted as is | drops: core/grid-marks.test.ts:211 'marks survive a sort …; the Selection does not'; cases/selection/held.json:12. Keeps: cases/selection/held.json:7 'the same order keeps the selection', cases/source/from.json:123, :251 (version unmoved). **Not asserted:** at layer 2, a sort that leaves the sequence identical keeps the Selection |
| SR-5 | MUST | pass | cases/query/sort.json:7, :17, :27, :37 (+11: null ordering, stability, ordinal collation, mixed number types); C# ExGrid.Tests/SortSemanticsTests.cs |
| SR-6 | MUST | pass | core/grid-dom.test.ts:494 'a header says the Sort in force' (`none` / `descending`) |
| ED-1 | MUST | pass, accepted as is | `cell-editor.ts:142` makes one `input.ex-editor` per edit, and `EditorPlace.paint` (`editor-place.ts:69`) floats it outside the rows; core/grid-edit.test.ts:176. **Not asserted:** at most one input under the root while editing, and row writes unchanged by editing |
| ED-2 | MUST | pass | core/grid-edit.test.ts:176, :222 'F2 opens Caret … F2 again is Overwrite', :296; cases/keys/editing-keys.json:7; browser/features.spec.mjs:77, :723, :761 (+9, incl. f4-enter-mode, declarations; :874/:935 @blazor) |
| ED-3 | MUST | pass | core/grid-edit.test.ts:309; cases/keys/editing-keys.json:7 'every mode claims commit, cancel, Tab'; browser/features.spec.mjs:94 'Escape cancels the editor and never blurs the grid mid-edit' |
| ED-4 | MUST | pass | core/grid-edit.test.ts:176; browser/features.spec.mjs:32 (React); browser/mud.spec.mjs:280 'the Wrapper's editor opens … with the typed character' @blazor |
| ED-5 | MUST | pass | core/grid-edit.test.ts:176 (the cell still reads 'Book-0' after the commit; 'the grid writes nothing'); core/grid-paste.test.ts:81 |
| ED-6 | MUST | pass | core/grid-edit.test.ts:866 'an edit with typing in it stays when the Window leaves its row' (the text unchanged); :760 |
| ED-7 | MUST | accepted as is, no test | no test changes the density while an edit is open. `#paintEditor` re-derives the box from `#metrics` on each pass, so the code appears to do it |
| ED-8 | MUST | pass | L2: `core/grid-typing-away.test.ts` `:234` |
| ED-9 | MUST | pass | browser/presentation.spec.mjs:604 "the editor's box is exactly the cell's (ED-9)" |
| ED-10 | MUST | pass | core/grid-paste.test.ts:81 'a block … raises one intent with every cell'; core/grid-edit.test.ts:393 'Ctrl+Enter fills the Selection with one paste intent' |
| ED-11 | MUST | pass | browser/gestures.spec.mjs:262 'a composing IME keydown is never taken (ED-11)' |
| ED-12 | MUST | pass, accepted as is | core/grid-edit.test.ts:328 'a press on another cell commits and selects it'; core/grid-actions.test.ts:241; core/grid-pending-commit.test.ts:244 (a press made while pending is taken after the answer); core/grid-summary.test.ts:376. **Not asserted:** a header press commits; the editor's input stops propagation; presses on the rows, a header and a column menu during a slow `onEdit` (in order and reversed) raise one Edit Intent, and a Source replaced afterwards still discards the next editor |
| ED-13 | MUST | pass | core/grid-edit.test.ts:203 'ED-13: Control and Alt together type a character'; browser/features.spec.mjs:59; the key gate asks `opensAnEdit` (`cell-editing.ts:28`), which wants both held or neither |
| ED-14 | MUST | pass | core/grid-edit.test.ts:176 (no validate → Accept → intent), :350, :377 (a Flag raises it unchanged); core/grid-cell-message.test.ts:655 |
| ED-15 | MUST | pass | core/grid-edit.test.ts:350 'a Reject holds every commit gesture'; core/grid-pending-commit.test.ts:244; browser/features.spec.mjs:983, :999; browser/script-grid.spec.mjs:112 @blazor |
| ED-16 | MUST | pass | core/grid-edit.test.ts:350 (a Flag raises the intent with '-5' unchanged); core/grid-cell-paint.test.ts:55 (a Cell State is painted only from the function); blazor/bridge.test.ts:1114 |
| ED-17 | MUST | pass | core/grid-cell-message.test.ts:83 'asked once the Focus has stood still for 300 ms, never while painting', :145 'a run of arrows faster than the delay asks nothing', :476 |
| ED-18 | MUST | pass, accepted as is | shape refusals: core/grid-paste.test.ts:211, :248, :281. **Not asserted:** that no validate function runs during a clipboard paste (grid-paste.ts never names `validate`) |
| ED-17b | MUST | pass | core/grid-cell-message.test.ts:158, :181, :198 (the open editor's message outranks it), :217; browser/features.spec.mjs:1021 |
| ED-17c | MUST | pass | core/grid-bands.test.ts:26 'a move within that row paints nothing', :45 'off unless asked'; core/grid-cell-message.test.ts:489 'not heard for a rest while nobody asks why'; inspected: packages/blazor/src has no pointer listener |
| ED-17d | MUST | pass | core/grid-cell-message.test.ts:510 'the message of a cell in the %s state describes it, and is not drawn as an error's' (Normal, Stale, Missing, Modified), :523 'a grid that answers no Cell State draws a message as a description', :532 'the message of a cell in Error is drawn as an error's … by the Focus and by a rest alike', :555 'a Reject is drawn as an error's whatever its cell wears, and the description that follows it is not', :575 'a new Cell State lookup under a message that stands redraws its box'; core/grid-shown-slots.test.ts:134 'the contents are handed the cell's state'; browser/presentation.spec.mjs:251 'an Error cell's message is painted in the error colour, and a Stale, a Missing or a Modified cell's as a description in the header's, on /cells' `@behaviour` |
| ED-17e | MUST | pass | core/grid-cell-message.test.ts:254 'ED-17e: rows read again under the Focus leave the message of the row now at its cell (issue #587)', :282 'ED-17e: the message is the same whichever side of the delay the read lands on', :286 'ED-17e: a cell with nothing to say when the Focus settled is asked again with its row, and a message that went comes back', :305 'ED-17e: rows replaced under a message the pointer opened leave the message of the row now there, never the old sentence', :323 'ED-17e: a read while the answer is out asks about the row now there, and the answer for the row that went is never shown', :355 'ED-17e: a column put where the message's stood is asked about in its place', :368 'ED-17e: a Focus that settled before its row was in hand is asked about it once the row is', :397 'ED-17e: an answer that throws as a row is read again leaves the rows painted, and is asked for that row once', :423 'ED-17e: a row read again mid-drag is asked about once the drag has ended, and no message opens under the drag', :444 'ED-17e: an answer that comes mid-drag opens nothing, and the cell is asked again once the drag has ended'; core/grid-shown-slots.test.ts:91 'ED-17e: a row read again under a message the Chrome draws leaves its contents mounted while they say the same, and a message closed is asked about no more (issue #587)' |
| ED-19 | MUST | pass | browser/features.spec.mjs:384 'ED-19: after a refused fill the editor stands, and Enter then raises exactly one Edit Intent'; core/grid-edit.test.ts:393 |
| ED-20 | MUST | pass, accepted as is | core/grid-pending-commit.test.ts:362 'Ctrl+Enter waits for the verdict, a Reject holds the editor, and an Accept raises one fill'; browser/script-grid.spec.mjs:172 @blazor; C# ExGrid.Components/ScriptGridAnswerTests.cs:75. **Not asserted:** exactly one validate call per fill, and no validate call under the Editable refusal |
| ED-21 | MUST | pass, accepted as is | core/grid-edit.test.ts:821 (`columnsChanged`, `sourceChanged`), :843 (`columnNoLongerEditable`), :517/:636 (`orderMoved`), :956 (a handler hands over other columns, accepted, and no discard follows). **Not asserted:** `rowLeftTheWindow`; a commit whose handler replaces the Source (accepted or refused); a refused commit whose handler changes the columns (the refused intent, then one discard) |
| ED-21b | MUST | pass | L2: `core/grid-held-position.test.ts` `:160`, `:168`, `:179`, `:188`; `sheet/sheet-active-cell-away.test.ts` `:139`, `:150`, `:161`; `ExGrid.Components/ScriptGridSurfaceTests.cs` `:442` ; L3: `browser/page-follow.spec.mjs` `:492`; `browser/script-grid-chrome.spec.mjs` `:231` |
| ED-22 | MUST | pass | browser/circuit.spec.mjs:38 (describe), :595; browser/edit-stands.spec.mjs:543 (describe), :733 (describe); browser/declarations.spec.mjs:873, :2074 (+many); core/grid-pending-commit.test.ts:692 |
| ED-23 | MUST | pass | core/grid-edit.test.ts:309 'Backspace opens an empty Overwrite'; browser/excel-keys.spec.mjs:96 |
| ED-24 | MUST | pass, accepted as is | core/grid-edit.test.ts:1026 (one Clear Intent whose targets are the selection; refused whole as `targetNotEditable`); browser/excel-keys.spec.mjs:78. **Not asserted:** zero validate calls; the intent carries the Row Sequence Version |
| ED-25 | MUST | pass | cases/keys/grid-keys.json:186; browser/excel-keys.spec.mjs:51 (inside the editor), :136 (display-only) |
| ED-26 | MUST | pass | browser/edit-stands.spec.mjs:64, :156 (both Chromes), :183, :353 @blazor, :290, :326; browser/pointing-scope.spec.mjs:216 |
| ED-27 | MUST | pass | browser/edit-stands.spec.mjs:383 (both Chromes), :441; C# ExGrid.Components/ShippedStylesheetTests.cs:294 An_edit_whose_keyboard_is_elsewhere_is_drawn_with_a_1px_outline; core/stylesheet-lengths.test.ts:92 |
| ED-28 | MUST | pass, accepted as is | browser/edit-stands.spec.mjs:474 (describe, 40 ms, both Chromes): :485 thirty times, :511 '=1'; core/grid-chrome-slots.test.ts:192. **Not asserted:** on /sheet at 150 ms, a character typed onto a cell and the Formula Bar pressed in the task that paints the Cell Editor, after which the bar keeps the keyboard (declarations.spec.mjs:873 is the nearest case) |
| ED-29 | MUST | pass | browser/declarations.spec.mjs:835, :873 @blazor, :902 (case 7k), :1217 |
| ED-30 | MUST | accepted as is, no test | composition held: core/grid-edit.test.ts:570, :589; browser/key-field.spec.mjs:214, :252, :276 (+9, incl. k6 :364, k15 :502, 150 ms @blazor); browser/windows-ime.spec.mjs:85 … :374 (CI `windows-ime`). **Missing:** a composition finished while a popover opens (Ctrl+F, Ctrl+1, Format Cells…). The 2026-10-30 note removed its tests and put nothing in their place, but the Statement and Pass columns still name the clause |
| ED-31 | MUST | pass, accepted as is | browser/circuit.spec.mjs:630 'a press made behind a page move lands on the row painted under it at the press' @blazor; core/grid-selection.test.ts:459 (a press before the grid heard a scroll); core/grid-actions.test.ts:271. **Not asserted:** at layers 1/2, a press told an earlier slice or layout, another row order, reordered columns, or a layout no longer kept |
| ED-32 | MUST | pass | core/grid-pending-commit.test.ts:152, :171, :419 |
| ED-33 | MUST | pass | core/grid-pending-commit.test.ts:184 (aria-busy, nothing applied), :209, :244; browser/script-grid.spec.mjs:86 @blazor |
| ED-34 | MUST | pass | closed by #624 (ADR-0240's and ADR-0380's notes of 2026-12-14): core/grid-pending-commit.test.ts:468, :497, :572 (the cancel), :628, :641, :651, :659, :669 (a handler that answers the cancel: cancelled, already made, refused); core/grid-fill-handle.test.ts:171; blazor/bridge.test.ts:1015, :1097, :1103, :1109 (what .NET answers is what is said); C# ScriptGridAnswerTests.cs:101, :215, ScriptGridFillTests.cs:85 |
| ED-35 | MUST | pass | blazor/bridge.test.ts:996, :1075, :1114; C# ExGrid.Components/ScriptGridAnswerTests.cs:75, :146, :268; browser/script-grid.spec.mjs:112, :133, :172 @blazor |
| ED-36 | MUST | pass, accepted as is | layer 1: core/grid-breach.test.ts:60, :83, :92 (a set rule without a Row Key throws); C# ExGrid.Tests/GridRulesetTests.cs:170 ED36_a_set_rule_marks_every_cell_its_breach_names_by_row_key, :200. **Not asserted (layer 2):** `Error` painted on every named cell, one outside the Window once scrolled to, with the editor closed on the commit |
| ED-37 | MUST | pass | core/grid-breach.test.ts:74; C# GridRulesetTests.cs:187 ED37_every_involved_cell_carries_the_breach_message |
| ED-38 | MUST | pass | core/grid-breach.test.ts:119, :184 'F8 … brings it to an error far below the Window', :206 (no findError: F8 is the browser's); C# GridRulesetTests.cs:259; blazor/bridge.test.ts:1305; browser/script-grid.spec.mjs:145 @blazor |
| ED-39 | MUST | pass, accepted as is | core/grid-breach.test.ts:269, :286 (a Filter says hidden; the press steps as F8), :304 (asked again; a late answer dropped), :328; C# GridRulesetTests.cs:289, ScriptGridAnswerTests.cs:383. **Not asserted:** asked again on another source or another set of visible columns |
| ED-40 | MUST | pass | core/cell-editable.test.ts:65 (an answer that is no boolean throws naming the column); core/grid-editable-by-row.test.ts:140 (a key, F2, Backspace, a double click; the double click heard; the Keyboard Field read-only), :164 (a yes edits); browser/editable-rows.spec.mjs:62 (real typing lands nowhere) @behaviour |
| ED-41 | MUST | pass | core/grid-editable-by-row.test.ts:206 |
| ED-42 | MUST | pass | C# ScriptWireTests.cs:128, :144 (a row named by its id), :159, :174 (`EditableWhen` on a column not Editable throws); blazor/bridge.test.ts:1998 (no editor on the cell, and no call to .NET for either key), :2017; browser/editable-rows.spec.mjs:90 (the row an edit replaced answers anew) @blazor |
| ED-43 | MUST | pass | `grid-editable-by-row.test.ts`, `ScriptGridChromeTests` (Steps 1 and the Script Core's run) |
| ED-44 | MUST | pass | L1: `cases/source/undo.json` `:51`, `:73`, `:103`, `:203`, `:7` ; L2: `core/grid-history.test.ts` `:145`, `:129`, `:171` ; C#: `ExGrid.Tests/Cases/UndoCaseTests.cs` `:17`, `:32` ; C#: `ExGrid.Tests/GridUndoStackTests.cs` `:140`, `:97` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:176` |
| ED-45 | MUST | pass | L1: `cases/source/undo.json` `:283`, `:301`, `:63`, `:177`, `:333`, `:319` ; L1: `core/undo-stack.test.ts` `:236` ; L2: `core/grid-history.test.ts` `:399` ; C#: `ExGrid.Tests/Cases/UndoCaseTests.cs` `:17`, `:32` ; C#: `ExGrid.Tests/GridUndoStackTests.cs` `:59`, `:215` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:150` ; L3: `browser/undo.spec.mjs` `:71`, `:78` |
| ED-46 | MUST | pass | L1: `cases/source/undo.json` `:377`, `:392`, `:421` ; L1: `core/undo-stack.test.ts` `:338` ; C#: `ExGrid.Tests/Cases/UndoCaseTests.cs` `:17`, `:32` |
| ED-47 | MUST | pass | L1: `cases/source/fetch.json` `:426`, `:447`, `:465`, `:483`, `:496`, `:529`, `:548`, `:593`, `:609` ; L1: `core/fetch-live.test.ts` `:398`, `:417` ; C#: `ExGrid.Tests/Cases/FetchCaseTests.cs` `:13`, `:23` ; C#: `ExGrid.Tests/LiveFetchTests.cs` `:633`, `:657` |
| ED-48 | MUST | pass | L1: `cases/source/undo-rows.json` `:7`, `:23`, `:218`, `:258`, `:474`, `:380`, `:427`, `:451` ; L1: `core/row-tree.test.ts` `:303`, `:318`, `:328` ; L1: `core/undo-stack.test.ts` `:248` ; L2: `core/grid-history.test.ts` `:518`, `:537`, `:675` ; L2: `blazor/bridge.test.ts` `:1235` ; C#: `ExGrid.Tests/Cases/UndoCaseTests.cs` `:17`, `:32` ; C#: `ExGrid.Tests/RowTreeTests.cs` `:343`, `:357`, `:368` ; C#: `ExGrid.Tests/GridUndoStackTests.cs` `:243`, `:272` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:197` ; L3: `browser/undo.spec.mjs` `:146`, `:152` |
| ED-60 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:99`, `:242`; L3: `browser/column-editors.spec.mjs` `:117`, `:129` |
| ED-61 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:113`, `:126` |
| ED-62 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:137`, `:150`, `:242` |
| ED-63 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:168` |
| ED-64 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:186`, `:355`; L3: `browser/column-editors.spec.mjs` `:117`, `:129` |
| ED-65 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:196`, `:214`; C#: `ExGrid.Components/ScriptGridColumnEditorTests.cs` `:69`; L3: `browser/column-editors.spec.mjs` `:117`, `:117`, `:123` |
| ED-66 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:257` |
| ED-67 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:268`, `:279`; C#: `ExGrid.Components/ScriptGridColumnEditorTests.cs` `:100`; L3: `browser/column-editors.spec.mjs` `:117`, `:117`, `:123` |
| ED-68 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:289`, `:311` |
| ED-69 | MUST | pass, one clause without a test | L2: `core/grid-column-editor.test.ts` `:323`, `:329`, `:387`; L3: `browser/column-editors.spec.mjs` `:117`, `:117`, `:123`. No test: that a Mark Column's empty box shows the same edge; both take it from the one stylesheet rule, and the test reads the edge on a Checkbox column |
| ED-70 | MUST | pass | L2: `core/grid-column-editor.test.ts` `:340`, `:372` |
| ED-71 | MUST | pass, one clause without a test | L2: `core/grid-date-editor.test.ts` `:79`, `:88`; L3: `browser/column-editors.spec.mjs` `:107`, `:112`. No test: that the calendar stands in the touch editor's frame; the choices' list, which is placed by the same code, is asserted there (ED-64) |
| ED-72 | MUST | pass | L1: `core/day-calendar.test.ts` `:38`; L2: `core/grid-date-editor.test.ts` `:100` |
| ED-73 | MUST | pass | L1: `core/day-calendar.test.ts` `:26`; L2: `core/grid-date-editor.test.ts` `:109`, `:123`, `:132`, `:143`; L3: `browser/column-editors.spec.mjs` `:107` |
| ED-74 | MUST | pass | L1: `core/day-calendar.test.ts` `:30`; L2: `core/grid-date-editor.test.ts` `:151` |
| ED-75 | MUST | pass | L2: `core/grid-date-editor.test.ts` `:79`, `:88`; C#: `ExGrid.Components/ScriptGridColumnEditorTests.cs` `:100` (its DateOnly and DateTime); L3: `browser/column-editors.spec.mjs` `:112` |
| ED-80 | MUST | pass | L1: `core/row-intents.test.ts` `:22`; L2: `core/grid-row-edits.test.ts` `:78`, `:91`, `:100`, `:107`; L3: `browser/row-edits.spec.mjs` `:49` |
| ED-81 | MUST | pass | L1: `core/row-intents.test.ts` `:27`; L2: `core/grid-row-edits.test.ts` `:115`, `:127`, `:155`, `:170`; C#: `ExGrid.Components/ScriptGridRowEditTests.cs` `:61`, `:81`; L3: `browser/row-edits.spec.mjs` `:49`, `:53` |
| ED-82 | MUST | pass | L1: `core/row-intents.test.ts` `:9`, `:14`; L2: `core/grid-row-edits.test.ts` `:207`, `:218`, `:232`, `:241`; C#: `ExGrid.Components/ScriptGridRowEditTests.cs` `:89`; L3: `browser/row-edits.spec.mjs` `:49`, `:53` |
| ED-83 | MUST | pass | L2: `core/grid-row-edits.test.ts` `:264`, `:276` |
| ED-84 | MUST | pass | L1: `cases/source/user-rows.json` `:7`, `:53`, `:67`, `:91`, `:104`; L2: `core/grid-row-edits.test.ts` `:198` |
| ED-85 | MUST | pass | L1: `core/unsaved-changes.test.ts` `:47`, `:61`, `:126`, `:241`; C#: `ExGrid.Tests/UnsavedChangesTests.cs` `:53`, `:129`, `:201` |
| ED-86 | MUST | pass | L1: `core/unsaved-changes.test.ts` `:80`; C#: `ExGrid.Tests/UnsavedChangesTests.cs` `:73` |
| ED-87 | MUST | pass | L1: `core/unsaved-changes.test.ts` `:91`; C#: `ExGrid.Tests/UnsavedChangesTests.cs` `:87` |
| ED-88 | MUST | pass | L1: `core/unsaved-changes.test.ts` `:109`; C#: `ExGrid.Tests/UnsavedChangesTests.cs` `:108` |
| ED-89 | MUST | pass | L1: `core/unsaved-changes.test.ts` `:126`, `:137`, `:149`, `:158`, `:169`, `:180`; C#: `ExGrid.Tests/UnsavedChangesTests.cs` `:145`, `:161`, `:174`, `:187` |
| ED-90 | MUST | pass | L2: `core/grid-pending-commit.test.ts` `:884`, `:902`; C#: `ExGrid.Components/ScriptGridHandleTests.cs` `:497` |
| ED-91 | MUST | pass | L2: `core/grid-editor-lines.test.ts` `:158`; L3: `browser/wrapped-text.spec.mjs` `:109` |
| ED-92 | MUST | pass | L2: `core/grid-editor-lines.test.ts` `:208`, `:241`; L2: `ExGrid.Components/ScriptGridChromeTests.cs` `:220` |
| ED-93 | MUST | pass | L2: `core/grid-editor-lines.test.ts` `:188` |
| ED-94 | MUST | pass | L2: `core/grid-editor-lines.test.ts` `:81`, `:94`, `:126`, `:171`; L3: `browser/wrapped-text.spec.mjs` `:72` |
| SL-1 | MUST | pass | L1: cases/selection/keyboard.json:242 (one range in the answer, which is the whole Selection) |
| SL-2 | MUST | pass | L1: cases/selection/keyboard.json:251, :260, :269; core/selection-boundary.test.ts:46; C# ExGrid.Tests/SelectionQueryTests.cs:54 |
| SL-3 | MUST | pass, accepted as is | version: cases/selection/held.json:7, :12, :17; core/grid-selection.test.ts:213; core/grid-marks.test.ts:211. Negative case: cases/source/from.json:251 (an edit that moves nothing keeps the version). **Not asserted (layer 2):** the Selection dropped when the visible-column set changes (core/grid-copy.test.ts:471 checks only the outline), and kept when values change and the order does not (`#reconcileSelection` does both) |
| SL-4 | MUST | pass, accepted as is | core/grid-dom.test.ts:342 (a fresh array of the same columns is no change). **Not asserted:** the Selection survives it. `#reconcileSelection` compares names in order (`sameItems`) |
| SL-5 | MUST | pass | cases/selection/range.json:21, :26, :31; cases/selection/gestures.json:73, :113, :129 (the only cell cannot be taken out); cases/selection/active-cell-third-run.json:62 … :162 |
| SL-6 | MUST | pass, accepted as is | core/grid-selection.test.ts:119 (one `ex-range` element for the range, beside its tint and the Focus); browser/virtualisation.spec.mjs:356. **Not asserted:** no cell class changes when the selection moves |
| SL-7 | MUST | pass | core/grid-off-screen.test.ts:28 (scrolled out, said, and brought back); core/grid-edit.test.ts:866 (editor text survives its row leaving) |
| SL-8 | MUST | pass | cases/selection/queries.json:16, :24 'overlapping ranges count twice'; cases/selection/range.json:19 |
| SL-9 | MUST | pass | core/grid-pager.test.ts:103 'Ctrl+A selects the page, and the status line … offers the whole result'; cases/selection/keyboard.json:219 |
| SL-10 | MUST | pass | core/grid-off-screen.test.ts:28 (scrolling); core/grid-pager.test.ts:103 (paging: 'outside the visible range') |
| SL-11 | MUST | pass | browser/features.spec.mjs:1696 'SL-11: a drag held against either boundary of a page does not turn it' |
| SL-12 | MUST | pass | cases/selection/edge-band.json:27 … (the rate rises with depth); core/grid-selection.test.ts:412 'a drag held in the bottom edge band scrolls a step a tick and extends with it' |
| SL-13 | MUST | pass | cases/selection/edge-band.json:321 'the ceiling stays one row short of the fling threshold', :328 |
| SL-14 | MUST | pass | browser/presentation.spec.mjs:624 @behaviour, :663 @blazor |
| SL-15 | MUST | pass, accepted as is | released: browser/presentation.spec.mjs:624; core/grid-selection.test.ts:473, :498. **Not asserted:** coming back with the button held resumes the drag (layer 3) |
| SL-16 | MUST | pass | cases/selection/keyboard.json:219 'Ctrl+A under a pager names the page, and the Focus stays'; core/grid-pager.test.ts:103 |
| KB-1 | MUST | pass | inspected: `grid-view.ts:410` (heard on the root in the capture phase); browser/edit-stands.spec.mjs:64 (both Chromes); browser/mud-app.spec.mjs:255 @blazor; browser/features.spec.mjs:1126 |
| KB-2 | MUST | pass | inspection: the tables are in packages/core/src/keys/ (grid-keys.ts, editing-keys.ts). The only key sets in the parts of the grid that hear keys are `modifierKeys` (`root-keys.ts:32`, the gate's release mechanics) and `appleCaretKeys` (`editor-keys.ts:18`, Home and End on Apple, which the restatement names), with the PageUp/PageDown drop at `editor-keys.ts:126`; the other keys compared there are single ones the gate turns on; C# ExGrid.Docs.Generator.Tests/KeyboardCompletenessTests.cs |
| KB-3 | MUST | pass | cases/keys/grid-keys.json:16, :24; browser/features.spec.mjs:1721 (off Apple, Meta+Enter fills nothing); `macos-desktop` in ci.yml:836 runs features.spec.mjs, sheet-vs-excel, sizing, part-c and write-lands with grep `$KB3` ('ED-19: after a refused fill', 'on an Apple platform': features.spec.mjs:384, :916, :935) |
| KB-4 | MUST | pass, accepted as is | cases/keys/grid-keys.json:16, :24 (keyboard); browser/sizing.spec.mjs:214 (pointer: 'Meta counts as Ctrl … only where Meta is Command'). **Not asserted:** one layer-2 test that Ctrl+click and Ctrl+A agree for each platform value. Both read `metaIsPrimary` (`root-keys.ts:56`, `pointer-place.ts:22`) |
| KB-5 | MUST | pass | cases/keys/grid-keys.json:9 … :59 (Home/End with Ctrl and Shift), :109; cases/selection/keyboard.json:7, :42, :54, :72; cases/selection/active-cell.json:119 |
| KB-6 | MUST | pass | cases/selection/cycling.json:7, :15, :23, :31, :39 |
| KB-7 | MUST | pass | cases/selection/cycling.json:92, :101 'no wrap target is invented' |
| KB-8 | MUST | pass | browser/features.spec.mjs:124, :166, :183, :235 (+:196 @blazor); browser/key-field.spec.mjs:601, :625, :927; browser/sheet.spec.mjs:833, :861 (both Chromes) |
| KB-9 | MUST | pass | core/grid-selection.test.ts:151 'the first key with nothing selected places the Focus on the first cell on screen, without its step' |
| KB-10 | MUST | pass | browser/features.spec.mjs:1747 'KB-10: Home and Ctrl+Home … pinned and unpinned alike' |
| KB-11 | MUST | pass | browser/features.spec.mjs:1186 'KB-11: arrows typed in a Template Column's input move its caret' |
| KB-12 | MUST | pass | browser/key-field.spec.mjs:643 (both Chromes), :944; browser/features.spec.mjs:1089; core/grid-edit.test.ts:176 |
| KB-13 | MUST | accepted as is, no test | only the key table: cases/keys/grid-keys.json:109 (`moveByViewport`); cases/selection/keyboard.json:149 (the Focus moves by the rows passed). **Missing:** Focus and Viewport moving by the same N, and the Focus's offset unchanged after presses 2 and 3 |
| KB-14 | MUST | accepted as is, no test | parts at layer 1: cases/selection/keyboard.json:160, :168 (the Focus clamps); cases/viewport/geometry.json:91, :105 (reveal). **Missing:** PageDown to the end at layer 2, with the Focus fully visible at every step |
| KB-14a | MUST | accepted as is, no test | no test reports a shrinking box (or a scrollbar appearing over the Focus) and checks scroll and reveal. core/grid-selection.test.ts:572 covers only a box that grows back |
| KB-15 | MUST | pass | browser/features.spec.mjs:1051 'Ctrl+PageDown is neither handled nor prevented (KB-15)'; cases/keys/grid-keys.json (the Control forms of PageUp/PageDown are the browser's) |
| KB-16 | MUST | pass | ran §22 Step 3's command (dod.md:1078) on packages/core/src/keys/: it printed nothing |
| KB-17 | MUST | pass | core/grid-context-menu.test.ts:198; core/grid-column-menu.test.ts:51, :70; core/grid-filter-panel.test.ts:245 (Cancel sends nothing); browser/popovers.spec.mjs:864 (both Chromes) |
| KB-18 | MUST | pass | core/grid-actions.test.ts:595 (Escape from the control: the root is focused); browser/features.spec.mjs:1420 on /cells |
| KB-19 | MUST | pass | browser/features.spec.mjs:1159 'a display-only grid does not take printable keys away from the page' |
| KB-20 | MUST | pass | core/grid-actions.test.ts:122; browser/features.spec.mjs:1369 |
| KB-21 | MUST | pass | core/grid-actions.test.ts:122 'the arrows choose, clamped; Space fires the chosen one and leaves'; browser/features.spec.mjs:1369 |
| KB-22 | MUST | pass | core/grid-actions.test.ts:159; browser/features.spec.mjs:1397, :1409 |
| KB-23 | MUST | pass | core/grid-actions.test.ts:595 (one request; no later mount handed it), :562; browser/page-follow.spec.mjs:248 @blazor |
| KB-24 | MUST | pass | browser/features.spec.mjs:1420 'Space puts the caret in a Template cell's field, and Escape brings the keyboard back' |
| KB-25 | MUST | pass | core/grid-edit.test.ts:498 'Space opens Overwrite …; with nothing selected Space opens nothing' |
| KB-26 | MUST | pass | core/grid-actions.test.ts:99 'a held Space fires once'; browser/features.spec.mjs:1437, :1451 |
| KB-27 | MUST | pass | browser/features.spec.mjs:1503 'a press dragged off an action leaves no button holding the keyboard' |
| KB-36 | MUST | pass | core/grid-actions.test.ts:180 'a click fires … and moves no Focus'; browser/inspectors.spec.mjs:91 (RI-4), :108 (RI-26), :119 (RI-5), :127 (RI-6), :139 (RI-7) @blazor |
| KB-46 | MUST | pass | core/grid-actions.test.ts:341; browser/features.spec.mjs:1533 (the place kept to the pixel, the accessibility tree, a real press on the place) @behaviour |
| KB-47 | MUST | pass | core/grid-actions.test.ts:367, :391, :426 |
| KB-48 | MUST | pass | core/grid-actions.test.ts:452 (the row replaced between the press and its click), :472 |
| KB-49 | MUST | pass | blazor/bridge.test.ts:249; C# ScriptGridSurfaceTests.cs:181, :210, :230; browser/features.spec.mjs:1566 @blazor |
| KB-50 | MUST | pass, a clause no test asserts, accepted as is | L2: `core/grid-column-menu.test.ts:241` (the order, and disabled where it cannot go), `:255` (the Focus on the moved column, a Focus placed meanwhile wins), `:280` (never into or out of a Header Group), `:299`, `:313`, `:334` (every whole column the Selection covers; Cancel); L3, keys alone: `browser/popovers.spec.mjs:553` (per Chrome) @behaviour and @blazor. Not asserted: a column's MaxWidth above 4,096 as the upper bound |
| KB-28 | MUST | pass | cases/keys/grid-keys.json:100; core/grid-column-menu.test.ts:80 (taken where the menu is hidden too); browser/popovers.spec.mjs:904 (0.6.0 left the key to the browser there, #692) |
| KB-29 | MUST | pass | core/grid-context-menu.test.ts:131; core/grid-filter-slot.test.ts:215; browser/popovers.spec.mjs:241 (both Chromes) |
| KB-30 | MUST | pass | cases/chrome/menu-keys.json:7 … :153; core/grid-context-menu.test.ts:157, :173; browser/popovers.spec.mjs:514, :600, :634 (both Chromes) (+mui/mantine specs) |
| KB-31 | MUST | pass | core/grid-filter-slot.test.ts:290; react/filter-slot-contract.ts:111; browser/popovers.spec.mjs:649, :812 (both Chromes); browser/circuit.spec.mjs:438 @blazor |
| KB-32 | MUST | pass | browser/popovers.spec.mjs:283 (both Chromes), :332, :438 (+3 @blazor, keys typed at once with the answers held); browser/mud-app.spec.mjs:552 (from inside an Inner Popup) |
| KB-33 | MUST | pass | browser/circuit.spec.mjs:297 'keys typed straight after a key that opens a menu reach the menu (KB-33)' @blazor |
| KB-34 | MUST | pass, accepted as is | cases/chrome/menu-keys.json:7 (the key resolved against the place); browser/circuit.spec.mjs:275 '↓ Enter … Copy with headers ran' @blazor, built-in Chrome. **Not asserted:** under the mud Chrome |
| KB-35 | MUST | pass | browser/mud-app.spec.mjs:617 (MudSelect: the list closes, the popover stands; MudDatePicker: the popover stands) @blazor, 150 ms |
| KB-40 | MUST | pass, accepted as is | browser/features.spec.mjs:1781; browser/page-follow.spec.mjs:104; cases/selection/keyboard.json:176 (Shift+PageDown moves the Extent). **Not asserted:** Shift+PageDown moves the view a page with the Extent (grid or browser) |
| KB-41 | MUST | pass | cases/selection/cycling.json:133, :146, :157; browser/sheet-vs-excel.spec.mjs:284 |
| KB-42 | MUST | pass | cases/selection/active-cell.json:67, :76, :103; browser/sheet-vs-excel.spec.mjs:323; browser/features.spec.mjs:960 |
| KB-43 | MUST | pass | cases/selection/active-cell-third-run.json:30, :41, :142 (+2) |
| KB-44 | MUST | pass, accepted as is | core/grid-leave.test.ts:63, :74, :89; core/grid-pending-commit.test.ts:497; browser/pivot.spec.mjs:503; browser/features.spec.mjs:248. **Not asserted:** a held Escape that closes a Formula Entry's list leaves the edit standing |
| KB-45 | MUST | pass, accepted as is | browser/page-follow.spec.mjs:81 (arrows, both kinds), :104, :154 (resize not followed), :170 (editor) @behaviour; :196, :222 (scripted focus) @blazor; core/grid-edit.test.ts:161. **Not asserted:** that Ctrl+arrows, Home/End, PageUp/PageDown, Enter/Tab cycling and Ctrl+Backspace each follow; no follow once the keyboard has left or the Focus has moved on; the follow on the Blazor hosts |
| KB-45b | MUST | pass | core/grid-scroll-clearance.test.ts:79, :96, :104, :115, :122, :136 (no layout owed, ADR-0220); browser/page-follow.spec.mjs:296 (clear of the band and column A, to the pixel), :321 (typing over a Pinned Column scrolls no column) @behaviour |
| KB-45c | MUST | pass | core/grid-scroll-clearance.test.ts:178 (a character), :192 (F2 and Backspace), :207 (a cell in view moves nothing), :219 (a key typed in an editor the wheel took under them), :230 (a Pinned Column: only the rows move), :240 (an editor away is not chased, ADR-0011), :251 (a composition); browser/page-follow.spec.mjs:361 (to the pixel at the key that opens it and at a key typed after the wheel again) @behaviour |
| KB-45d | MUST | pass | L2: `core/grid-typing-away.test.ts` `:137`, `:147`, `:156`, `:166`, `:173`, `:186`, `:195`, `:212`, `:234`, `:250`, `:260`, `:275`, `:301` ; L3: `browser/page-follow.spec.mjs` `:402`, `:435`, `:481`, `:485` |
| KB-39 | MUST | pass | cases/keys/grid-keys.json:144; core/grid-edit.test.ts:1048; browser/excel-keys.spec.mjs:28, :136 |
| KB-51 | MUST | pass | L2: `core/grid-history.test.ts` `:93`, `:109`, `:119`, `:193`, `:456` ; L2: `blazor/bridge.test.ts` `:1209`, `:1247`, `:1280` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:78`, `:248`, `:266` ; L3: `browser/undo.spec.mjs` `:71`, `:78`, `:85` |
| KB-52 | MUST | pass | L1: `cases/source/undo.json` `:215`, `:230`, `:244`, `:259`, `:272` ; L2: `core/grid-history.test.ts` `:227`, `:266`, `:281`, `:292`, `:313`, `:339` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:94`, `:137` ; C#: `ExGrid.Tests/Cases/UndoCaseTests.cs` `:17`, `:32` ; L3: `browser/undo.spec.mjs` `:71`, `:78`, `:190` |
| KB-53 | MUST | pass | L2: `core/grid-history.test.ts` `:649`, `:700`, `:728`, `:738` ; C#: `ExGrid.Components/ScriptGridHistoryTests.cs` `:117` ; L3: `browser/undo.spec.mjs` `:190`, `:194` |
| CP-1 | MUST | pass, accepted as is | L1 `cases/clipboard/copy.json:15 'past the cap it does not copy at all'`; L2 `core/grid-copy.test.ts:110 'no Selection, and one past the cap, are refused'`; L3 `browser/features.spec.mjs:320 'a misaligned selection refuses and the clipboard stays untouched (CP-1/CP-3)'`. Not asserted: in a real browser, the clipboard untouched by a copy refused **for the cap** (layer 3 refuses only a misaligned one) |
| CP-2 | MUST | pass, accepted as is | `cases/clipboard/copy.json:22 'a whole column of a million cells copies'`, `:30`, `:39 'the cap is the Consumer's to raise'`; `core/grid-copy.test.ts:110` (cap 2: 2 copy, 3 refuse). Not asserted: 1,000,001 cells refused at the default cap (the +1 boundary is held at cap 2 only) |
| CP-3 | MUST | pass | `cases/clipboard/copy.json:108 'nothing selected…'`, `:78 'ranges lining up on neither axis…'`, `:114 'a misaligned selection over the cap reports the misalignment'`; `core/grid-copy.test.ts:94` |
| CP-4 | MUST | pass | `browser/features.spec.mjs:271 'the clipboard carries both formats, and #### never reaches it'` @behaviour; `core/grid-copy.test.ts:73` |
| CP-5 | MUST | pass | `browser/features.spec.mjs:271` (narrowed column paints `#`, clipboard holds 1000000); `core/grid-copy.test.ts:73` |
| CP-6 | MUST | pass, accepted as is | React: `browser/features.spec.mjs:502 'CP-6 / ADR-0005: a Ctrl+C inside the Window writes with no permission granted and no prompt, by the copy event'`; Blazor: `browser/declarations.spec.mjs:1997 'CP-6/CP-10/CP-14 … (mud Chrome)'`, `browser/key-field.spec.mjs:553` (both with permissions granted). Not asserted: event route / no prompt on the Blazor hosts; what the row gained since 0.6.0: L2: `core/grid-large-copy.test.ts` `:87` ; L3: `browser/features.spec.mjs` `:502` |
| CP-7 | MUST | pass | L1 `cases/source/fetch.json:384 'rows for a copy are one fetch … and kept nowhere'`; L2 `core/grid-copy.test.ts:141`, `:501`; L3 `browser/features.spec.mjs:1806 'CP-7: a copy of rows beyond the Window takes the asynchronous route'` |
| CP-8 | MUST | pass, accepted as is | No test copies after a column reorder or with a column hidden. Code: copy reads the resolved columns, which are the display order the Consumer hands, a hidden column being one left out (`packages/core/src/dom/grid-copy.ts:26`, `view-state.ts:58`) |
| CP-9 | MUST | pass | `cases/clipboard/assemble.json:75 'vertically aligned ranges stack in position order'`, `cases/clipboard/copy.json:98 'segments come back in position order'`, `:88 'overlapping row spans … refused as misaligned'` |
| CP-10 | MUST | pass | L3 `browser/features.spec.mjs:562 'CP-10 / ADR-0005: text selected with the mouse, then …'` (3 ways) @behaviour, `browser/declarations.spec.mjs:1997` (mud, @blazor); L2 `core/grid-copy.test.ts:273` |
| CP-11 | MUST | pass | `cases/clipboard/paste.json:7`, `:86`, `:94`, `:102`, `:110 'range to one cell is refused'`, `:117 'a ragged shape is refused'` |
| CP-12 | MUST | pass | `cases/clipboard/paste.json:138 'a block into disjoint ranges is refused'`, `:148` |
| CP-13 | MUST | pass | `cases/clipboard/paste.json:178 'a cell outside every target range is a caller's defect'`, `:156`; `core/grid-paste.test.ts:81` |
| CP-14 | MUST | pass, accepted as is | React: `browser/features.spec.mjs:599 'an Excel-shaped paste arrives typed and at full precision'`, `:645`; L1 `cases/clipboard/parse.json:73`, `:117`. Not asserted: an Excel-shaped paste on the Blazor hosts arriving typed in .NET (Blazor pastes are text only: `browser/circuit.spec.mjs:151`, `declarations.spec.mjs:1997`) |
| CP-15 | MUST | pass | `cases/clipboard/copy.json:108`, `cases/clipboard/paste.json:172 'nowhere to paste is refused with its own reason'` |
| CP-16 | MUST | pass | `cases/clipboard/paste.json:202`, `:235 'the declaration outranks every shape rule'`; `core/grid-paste.test.ts:211`; Ctrl+Enter: `core/grid-edit.test.ts:393` |
| CP-17 | MUST | pass | L1 `cases/clipboard/assemble.json:15`, `:23` (raw form), `:47`, `:57`; L3 `browser/features.spec.mjs:522` (header row), `browser/pivot-csv.spec.mjs:373` (raw form in HTML) |
| CP-18 | MUST | pass | `cases/clipboard/copy.json:122 'a selection exactly on it copies plainly and refuses with headers'`, `:131`; `core/grid-context-menu.test.ts:263` |
| CP-19 | MUST | pass | `browser/features.spec.mjs:522 'CP-19 / ADR-0005/0036: a menu copy writes with no permission granted and no prompt, by the asynchronous route'` (chrome + edge projects) |
| CP-20 | MUST | pass | `cases/clipboard/parse.json:13`, `:21`, `:27` |
| CP-21 | MUST | pass | `browser/circuit.spec.mjs:151 'a paste past a Server hub's message limit arrives whole (CP-21)'` @blazor, `browser/script-grid.spec.mjs:191`; console via `browser/fixtures.mjs:574-589` |
| CP-22 | MUST | pass | `core/grid-paste.test.ts:281 'a paste past the byte cap is refused whole, counted in UTF-8 across both flavours'` (exactly on cap parsed, one past refused, no intent; judged in the browser before .NET reads anything); default `packages/core/src/dom/grid-paste.ts:6` |
| CP-23 | MUST | pass | L2 `core/grid-copy.test.ts:168`, `:522`; L3 `browser/circuit.spec.mjs:254 'a clipboard write the browser rejects is refused by name (CP-23)'` @blazor |
| CP-24 | MUST | pass | L1 `cases/clipboard/fill.json:7`, `:15`, `:23`, `:31`; L2 `core/grid-edit.test.ts:1076`; L3 `browser/excel-keys.spec.mjs:115` |
| CP-25 | MUST | pass | `cases/clipboard/fill.json:39`, `:53`, `:68`, `:76`, `:84`, `:93` (+3); `core/grid-edit.test.ts:1076`, `:1101` (sourceUnavailable) |
| CP-26 | MUST | pass | `core/grid-copy.test.ts:309`, `:334`, `:591`; `browser/copied-range.spec.mjs:48` |
| CP-27 | MUST | pass | `core/grid-copy.test.ts:334`, `:357`, `:382` (+1); `browser/copied-range.spec.mjs:88` |
| CP-28 | MUST | pass, accepted as is | `core/grid-copy.test.ts:309 'CP-26/CP-28 … only the next Escape leaves'`, `core/grid-leave.test.ts:119` (Interactive before outline); `browser/copied-range.spec.mjs:105`. Not asserted: the popover and the control layers peeled before the outline |
| CP-29 | MUST | pass, accepted as is | `core/grid-copy.test.ts:471 'the order moving or the columns changing drops the outline'`. Not asserted: an edit opening (F2) removing it; `cell-editor.ts:99` (an edit that opens drops the outline) does |
| CP-30 | MUST | pass, accepted as is | `core/grid-copy.test.ts:450`; `browser/copied-range.spec.mjs:126` (`?upstream=1`, F9). Not asserted: the same for a copy gathered beyond the Window |
| CP-31 | MUST | pass | `browser/copied-range.spec.mjs:105 '… a paste leaves it (CP-28, CP-31)'` (no layer-2 test found) |
| CP-33 | MUST | pass | `cases/keys/copy-with-headers-keys.json`; `core/grid-context-menu.test.ts:293`, `:312`, `:330` |
| CP-34 | MUST | pass | core/grid-editable-by-row.test.ts:228 (a paste), :244 (a Consumer's words), :255 (Delete), :269 (Ctrl+D), :288 (Ctrl+Enter), :303 (the Fill Handle); browser/editable-rows.spec.mjs:62 @behaviour, :90 (the reason reaches .NET) @blazor |
| CP-35 | MUST | pass | core/cell-editable.test.ts:19, :23, :41; core/grid-editable-by-row.test.ts:373, :381, :395, :409 (inputs wait), :428 (Escape), :442 (short), :454 (a read that fails), :475 (`orderMoved`), :490 (columns moved), :504 (`tooLarge`), :516 (`sourceChanged`), :529 |
| CP-36 | MUST | pass | core/grid-editable-by-row.test.ts:325 |
| CP-37 | MUST | pass | L1: `cases/clipboard/parse.json` `:175`, `:182`, `:189` |
| CP-32 | MUST | pass | `browser/copied-range.spec.mjs:151 'draws no outline, and the copy still lands'`, `:48` (dashed/none/0s, top edge pixels); `core/grid-copy.test.ts:553` |
| CP-38 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:87`, `:101` ; L2: `core/browser-reports.test.ts` `:373`, `:391`, `:397`, `:406` ; L3: `browser/large-copy.spec.mjs` `:54` |
| CP-39 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:114`, `:87`, `:196` ; L3: `browser/large-copy.spec.mjs` `:54`, `:96` |
| CP-40 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:149`, `:179` ; L2: `blazor/rows-in-parts.test.ts` `:103` ; C#: `ExGrid.Components/ScriptGridRowsInPartsTests.cs` `:124` ; L3: `browser/large-copy.spec.mjs` `:82`, `:96` |
| CP-41 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:196`, `:220` |
| CP-42 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:243` |
| CP-43 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:275` |
| CP-44 | MUST | pass | L2: `core/grid-large-copy.test.ts` `:308` |
| CP-45 | MUST | pass | L2: `blazor/rows-in-parts.test.ts` `:43`, `:63`, `:122` ; C#: `ExGrid.Components/ScriptGridRowsInPartsTests.cs` `:71`, `:81`, `:96` ; L3: `browser/large-copy.spec.mjs` `:96` |
| CP-46 | MUST | pass | L1: `sheet-engine/copying.test.ts` `:21` ; L2: `sheet/sheet-large-copy.test.ts` `:94`, `:108`, `:117`, `:128` |
| CTX-1 | MUST | pass | `core/grid-context-menu.test.ts:76`, `:93`; `browser/popovers.spec.mjs:178` (builtin @behaviour, mud @blazor) |
| CTX-2 | MUST | pass | `core/grid-context-menu.test.ts:106 'the core's commands, then the Consumer's'`; `browser/popovers.spec.mjs:152` |
| CTX-3 | MUST | pass | `core/grid-context-menu.test.ts:106 '… handed the row, the column and the Selection as rectangles in their version'` |
| CTX-4 | MUST | pass, accepted as is | L1 `cases/keys/grid-keys.json:135`; L2 `core/grid-context-menu.test.ts:131`; L3 `browser/popovers.spec.mjs:190 'the ContextMenu key opens it on the Focus'`. Not asserted in layer 3: Shift+F10, and the browser's menu staying away under either key (`defaultPrevented` is checked for the mouse only, `:152`) |
| CTX-5 | MUST | pass | inspection: `grid-view.ts:421` (the Viewport's `contextmenu`), `status-line.ts:83` (the summary's box), `menu-popover.ts:287-289` (its container); `summary-menu.ts` listens on its own element only; a column handle suppresses the menu on its own element (`column-drag.ts:274`) |
| BIG-1 | MUST | pass | `browser/virtualisation.spec.mjs:39 'the far corner is reachable and painted at 10⁶ rows (BIG-1)'` |
| BIG-2 | MUST | pass | `browser/virtualisation.spec.mjs:209 'the element count is the same at 10³, 10⁵ and 10⁶ rows'` |
| BIG-3 | MUST | pass | `browser/virtualisation.spec.mjs:356 'Ctrl+A over 10⁶ × 100 is one rectangle, counted as 10⁸'` |
| BIG-4 | MUST | pass | `cases/viewport/compression.json:8`, `:16`, `:23 'a true height past the ceiling is refused'`; `cases/viewport/geometry.json:119` |
| BIG-5 | MUST | pass | `browser/virtualisation.spec.mjs:224`, `:257` |
| BIG-6 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/observational.spec.mjs:149 '… (DOM-5, PF-6, BIG-6)'` → metrics.json `BIG-6` |
| BIG-7 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/observational.spec.mjs:136 'mount to first painted row at 10⁶ rows (BIG-7)'` |
| PST-1 | MUST | pass | `cases/clipboard/paste.json:156 'one value into a whole column of a million rows is one range'`; `core/grid-paste.test.ts:81` |
| PST-2 | MUST | pass | `cases/clipboard/paste.json:156 '… rows not fetched included'`, `:164` |
| PST-3 | MUST | pass | `browser/gestures.spec.mjs:139`; `core/grid-off-screen.test.ts:28` |
| PST-4 | MUST | pass | `cases/clipboard/paste.json:128 'a payload far larger than the target is refused by shape, with no plan to raise an intent from'` |
| PST-5 | MUST | pass | `browser/gestures.spec.mjs:160 'a ~10MB paste parses without freezing the grid'` (next key ≤ 500 ms) |
| PST-6 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/gestures.spec.mjs:160` → metrics.json `PST-6` (see notes: 400 source cells, not 10⁵/10⁶) |
| PST-7 | MUST | pass | `cases/clipboard/parse.json:111 '&nbsp; is value, not markup'` |
| ERR-1 | MUST | pass, accepted as is | copy cap/misalignment/empty `cases/clipboard/copy.json:15`, `:78`, `:108`; paste shape/editability `paste.json:117`, `:202`; oversized `viewport/compression.json:23`; width `columns/column-width-spec.json:12`; gutter `viewport/box.json:137`, `:143`. Not asserted: both-or-neither rows/Source (`taken-options.ts:296`, `ExGrid.cs:641` throw; no test) |
| ERR-2 | MUST | pass | L1 `ExGrid.Tests/RefusalWordsTests.cs:39`, `:76`, `:89` (+3), `core/grid-words.test.ts:34`; L2 `core/grid-copy.test.ts:129`, `:243`, `core/grid-paste.test.ts:162`; L3 `browser/features.spec.mjs:402` |
| ERR-3 | MUST | pass | `core/fetch-boundary.test.ts:42 'a page whose rows run past its own total is refused as a failed fetch'`, `:95` |
| ERR-4 | MUST | pass | core/grid-distinct-rows.test.ts:53, :59; cases source/from.json:305 (fixed by #539) |
| ERR-5 | MUST | pass | `cases/source/fetch.json:313 'a failure is heard, kept, and leaves the rows on screen standing'`, `:330`, `:343` |
| ERR-6 | MUST | pass | as ERR-10: ExGrid.Components/ScriptGridHandleTests.cs; browser/shipped-files.spec.mjs (row restated by #540) |
| ERR-7 | MUST | pass | L3 `browser/features.spec.mjs:1836 'ERR-7: disposing a grid while its interop calls are in flight …'` @blazor; L2 `ExGrid.Components/ScriptGridSurfaceTests.cs:301` |
| ERR-8 | MUST | pass | `cases/viewport/box.json:137 'a vertical scrollbar that swallows the width is refused by name'`; `core/grid-copy.test.ts:110` (names `copyCellCap`) |
| ERR-9 | MUST | pass | `ExGrid.Components/ShippedAssetTests.cs:78`, `:93`; `ShippedFilesTests.cs:21`, `:31` (+Wrappers'); L3 `browser/freshness.spec.mjs:195`, `browser/shipped-files.spec.mjs:112`, `:147` |
| ERR-10 | MUST | pass, accepted as is | L2 `ExGrid.Components/ScriptGridHandleTests.cs:61` (another stamp); L3 `browser/shipped-files.spec.mjs:186` (another version, older than the stamp), `:197`, `:213` (integrity-pinned). Not asserted for ExGrid in layer 2: no stamp, and no module |
| ERR-11 | MUST | pass | L2 `core/grid-dom.test.ts:37`, `pivot/test/pivot-view.test.ts:964`, `sheet/test/create-sheet.test.ts:2905`, `ExGrid.Components/ShippedAssetTests.cs:102` (+2); L3 `browser/shipped-files.spec.mjs:262`, `:276`, `:289` per product |
| CON-1 | MUST | pass | `browser/fixtures.mjs:574` (every test's fixture, written to console.json); `browser/harness.spec.mjs:207` |
| CON-2 | MUST | pass | `browser/fixtures.mjs:575` |
| CON-3 | MUST | pass | `browser/fixtures.mjs:582` (third-party warnings left for results.md) |
| CON-4 | MUST | pass | `browser/presentation.spec.mjs:145 'CON-4 / ADR-0013: no ResizeObserver loop error from attach through density changes and window resizes'` |
| CON-5 | MUST | pass | `browser/presentation.spec.mjs:691 'the Blazor error UI never appears (CON-5)'` @blazor |
| CON-6 | MUST | pass | `browser/fixtures.mjs:583` (Server host log per test, `:433`; WebAssembly's in the console) |
| CON-7 | MUST | pass | `dotnet/tests/UnobservedTaskWatch.cs:22` (assembly fixture, `GC.Collect`/`WaitForPendingFinalizers` at the end), compiled into every bUnit suite (`Directory.Build.targets:52`) |
| CON-8 | MUST | pass | `.oxlintrc.json:50` (`no-console`); `browser/fixtures.mjs:589`; `browser/features.spec.mjs:678 'CON-8 … a copy whose payload fails to build says so'` @blazor; `browser/harness.spec.mjs:237`, `:243`, `:249` |
| PF-1 | MUST | pass | Grep of `packages/*/src` and `dotnet/src`: only `reveals.ts:325` (ADR-0204's follow) `sheet-blazor/src/razor-sheet-slots.ts:343,346` (toolbar list placement) and `core/src/dom/browser-reports.ts:478` (ADR-0630's reading of a font's glyphs, allowed by the row since 0.5.0-rc.2's cut, #646), all three allowed; `browser/virtualisation.spec.mjs:533 'a scroll frame makes at most one interop call (PF-1)'` @blazor; what the row gained since 0.6.0: the row allows one line more since 0.7.0: `wholeInView` in `packages/sheet/src/whole-in-view.ts` |
| PF-2 | MUST | pass | pivot/pivot-view.test.ts:630 (fixed by #539: the toggles are heard on the report grid's root) |
| PF-3 | MUST | pass, accepted as is | Inspection `paint/cell-classes.ts` (one string per combination, composed once); `core/grid-cell-paint.test.ts:177`, `core/grid-header-groups.test.ts:113`, `core/grid-dom.test.ts:113`. Not asserted: the allocation slope (no Script Core measurement, as the row says) |
| PF-4 | MUST | pass, accepted as is | No test counts offset reads (`OffsetReads` went with the C# core). Code: `viewport-scroll.ts:127` (`ViewportScroll.read`) reads `scrollTop` and `scrollLeft` once each per scroll event |
| PF-5 | MUST | pass, accepted as is | Element count: `browser/virtualisation.spec.mjs:356` (10⁸ cells, Pinned Columns: +6 elements), `core/grid-selection.test.ts:119`, `:255`. Not asserted: rows painted independent of selection area (no layer-2 count) |
| PF-6 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/observational.spec.mjs:149` → `PF-6` |
| PF-7 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/observational.spec.mjs:193 'a selection drag, one row a step, costs this much per step (PF-7)'` |
| PF-8 | OBSERVATIONAL | recorded | `spikes/render-bench` harness; latest entry `spikes/render-bench/results/20261030-script-core` |
| MEM-1 | MUST | accepted as is, no test | No measurement: the C# `GC.GetAllocatedBytesForCurrentThread` scroll test went with the core (#501) and nothing in `packages/*/test` measures allocation at 10³ vs 10⁶ rows |
| MEM-2 | MUST | pass | `browser/memory.spec.mjs:82 'mounting and disposing the grid fifty times returns nodes and listeners to baseline (MEM-2)'` @behaviour (asserts ±2; also records) |
| MEM-3 | MUST | pass, accepted as is | `ExGrid.Tests/GridSourceFetchTests.cs:83 'ASY-2 / MEM-3: each fetch's token source is disposed once'`. Not asserted: the Blazor adapter's DotNetObjectReference, IJSObjectReferences and CTSs counted against disposals; by reading each is disposed once (`ExGrid.cs:2150`, `:2203` `using`; `:3162-3200`) |
| MEM-4 | MUST | pass | L2 `core/grid-dom.test.ts:176 'MEM-4: destroying the grid removes every listener …'`; L3 `browser/memory.spec.mjs:124` @blazor |
| MEM-5 | MUST | pass | `browser/memory.spec.mjs:191 'a ten-minute scripted scroll does not grow the JS heap (MEM-5, MEM-6)'` @blazor, run with `EXGRID_SOAK=1` on CI's long run (`ci.yml:57`, `:655`); asserts ≤ 20% |
| MEM-6 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/memory.spec.mjs:191` → `MEM-6` |
| MEM-7 | OBSERVATIONAL | not run | Nothing measures it (§22 Step 6: `not run` until the Script Core has a measurement) |
| DOM-1 | MUST | pass | `browser/virtualisation.spec.mjs:209` |
| DOM-2 | MUST | pass | `browser/virtualisation.spec.mjs:356` (+6: tints, boxes, shade layer, Heading Marks); `browser/heading-mark.spec.mjs:165` (state markers = Row Headings) |
| DOM-3 | MUST | pass | `browser/virtualisation.spec.mjs:615 'the cells in the DOM are the painted rows × (pinned + scrollable columns on screen), exactly'` |
| DOM-4 | MUST | pass | `browser/features.spec.mjs:1126 'two instances stay independent: no --ex-* on :root, no window global'` @behaviour; `browser/mud-app.spec.mjs:255` @blazor |
| DOM-6 | MUST | pass | core/any-window.test.ts:30 'an element of another window is the interfaces it has there', :41 'an event of another window …, a pointer's press a mouse's too', :49 'an element and an event of this window are what instanceof said they were', :69 'what is no object of the browser's is none of its interfaces'; the lint `ex-grid/no-window-bound-instanceof` (`.oxlintrc.json:77`), which `npm run lint` ran over the grid's packages in the Script Core's run (`script-core-layers-1-2.log`); browser/popout.spec.mjs:58 'a grid in a window the page opened takes typing into a cell and a press on a column menu', under the built-in Chrome and Mantine's `@behaviour` |
| DOM-5 | OBSERVATIONAL | recorded by CI, not copied (Step 4) | `browser/observational.spec.mjs:149` → `DOM-5` |
| RR-1 | MUST | pass | L2 `ExGrid.MudBlazor.Tests/MudExGridPaperTests.cs:128`; L3 `browser/mud.spec.mjs:234 'a theme switch re-renders nothing inside the grid'`, `browser/mud-app.spec.mjs:CHANGED450` |
| RR-2 | MUST | pass | core/grid-dom.test.ts:309 (test added by #539) |
| RR-3 | MUST | pass, accepted as is | No test. By reading, a metrics change resolves the columns anew and every painted row is painted again in that pass (same path as RR-2) |
| RR-4 | MUST | pass | `core/grid-dom.test.ts:113 'a row that stays on screen is not painted again when the Viewport moves one row'` |
| RR-5 | MUST | pass | `core/grid-dom.test.ts:236 'ADR-0003 RR-5 …'` |
| RR-6 | MUST | pass | `core/grid-bands.test.ts:26 '… a move within that row paints nothing'` |
| RR-7 | MUST | pass, accepted as is | No test presses a key that moves nothing and counts writes; `core/grid-dom.test.ts:332` shows a pass with nothing changed writes nothing but the Settled Mark |
| RR-8 | MUST | pass, accepted as is | No test hands an unchanged Scrollbar Gutter report; the report only invalidates a pass (`grid-view.ts:450`), which writes nothing unchanged (`core/grid-dom.test.ts:332`) |
| RR-9 | MUST | pass | Inspection: `ExGrid.Popover.cs:165-167` (`_drawPopover ??=`, `_popoverContentsStanding ??=`) |
| RR-10 | MUST | pass | Inspection: `ExGrid.cs:821`, `ExSheet.cs:493`, `ExPivot.cs:396`, `ExChart.cs:460`, `ExBoard.cs:308` (`ShouldRender() => _renderOwed`) |
| RR-11 | MUST | pass | `core/grid-bands.test.ts:26 'ADR-0029 UX-13 / RR-11 …'` |
| RR-12 | MUST | pass, accepted as is | `core/grid-actions.test.ts:122`, `:562`, `:595` (behaviour). Not asserted: per-row paint counts across entering, choosing, leaving, and a focus request; by reading only the row whose `chosen` moved is painted again (`grid-view.ts` `PaintedRow.chosen`) |
| RR-13 | MUST | pass | `core/grid-dom.test.ts:125 'ADR-0038 RR-13 …'` |
| RR-14 | MUST | pass | `core/grid-dom.test.ts:332 'a pass with nothing changed writes nothing'` |
| ASY-1 | MUST | pass | `cases/source/fetch.json:99 'a superseded question is called off, and its answer never reaches the screen'`, `:116`; `core/fetch-boundary.test.ts:124` |
| ASY-2 | MUST | pass | `cases/source/fetch.json:353`; `ExGrid.Tests/GridSourceFetchTests.cs:83`; `ExGrid.Components/ScriptGridHandleTests.cs:302`; `core/grid-work-in-order.test.ts:331` |
| ASY-3 | MUST | pass, accepted as is | No burst test; each scroll event reads the offsets then and paints from them (`viewport-scroll.ts:127`) |
| ASY-4 | MUST | pass, accepted as is | `core/grid-dom.test.ts:468 '… its range is asked for once'`; `cases/source/fetch.json:68`. Not asserted: a synchronous source cannot re-enter (no test answers inside `needRange`) |
| ASY-5 | MUST | pass, accepted as is | No test fires the settle timer after destroy; `destroy()` cancels it (`viewport-scroll.ts:210`) |
| ASY-6 | MUST | pass | Judged from Step 1/4 logs: `tests/browser/playwright.config.mjs:182` (300 s), MTP `--timeout 5m` (§22 Step 1); all suites green |
| ASY-7 | MUST | pass | L2 `core/grid-dom.test.ts:370`, `:388`, `core/grid-selection.test.ts:509` (+cell-message, filter-panel, chrome-slots); L3 `browser/settled-mark.spec.mjs:30`–`:153` (@behaviour and @blazor), `browser/input-text-order.spec.mjs:5`–`:144` |
| ASY-8 | MUST | pass | `browser/differential.spec.mjs:31 'ADR-0240 §8: ${product} ends the same typed fast and slow, seed …'` @blazor, ExGrid/ExSheet/ExPivot, seeds `:45` |
| ST-1 | MUST | pass | `core/grid-consistency.test.ts:407` (seeds), `:411` (10⁶, passed locally with `EXGRID_ST1_MILLION=1`); seed to results.md (Step 5) |
| ST-2 | MUST | pass, accepted as is | `core/grid-edit.test.ts:861`, `:866`; `browser/sheet.spec.mjs:700`, `:744`. Not asserted: an empty Window pushed at the end of a sequence paints nothing and throws nothing |
| ST-3 | MUST | pass | `browser/presentation.spec.mjs:93 'UX-3 / ST-3 / ADR-0027 P6 …'` |
| ST-4 | MUST | pass | `cases/view-state/write.json:79`, `:2236`, `read.json`; `ExGrid.Tests/QuerySerialisationTests.cs:92`, `GridViewStateJsonTests.cs` |
| ST-5 | MUST | pass, accepted as is | `browser/circuit.spec.mjs:502 'a store change reaches both, a sort reaches one, and a shared source is refused'` (Server). Not asserted: same-dispatcher sharing and attach after disposal; no layer-2 test of `CircuitBinding` (`dotnet/src/ExGrid/CircuitBinding.cs:27-50` does both) |
| WR-1 | MUST | pass | L2 `ExGrid.MudBlazor.Tests/MudScriptFilterPanelTests.cs:37`; L3 `browser/filter-panel.spec.mjs:67`, `:91`, `:105` (each under both Chromes) |
| WR-2 | MUST | pass | ExGrid.MudBlazor.Tests/MudScriptFilterPanelTests.cs:54, :80 (row restated to ADR-0410 by #540) |
| WR-3 | MUST | accepted as is, no test | No ExGrid.MudBlazor test registers a non-English localizer, or checks the Blank wording is the Chrome's (`MudScriptFilterPanelTests.cs:40` checks the core's "(Blanks)"); only ExSheet's (`ExSheet.MudBlazor.Tests/MudSheetPackageTests.cs:159`, `:185`) |
| WR-4 | MUST | pass, accepted as is | Items/order/roles: `browser/popovers.spec.mjs:152` (mud, @blazor), keys `core/grid-context-menu.test.ts:157`. Not asserted: each item's Enabled state and Material icon, none for a Consumer's command; `MudExGridScriptMenu.razor:19-20` draws `Disabled`/`StartIcon` |
| WR-5 | MUST | pass | `browser/popovers.spec.mjs:144` (`CHROMES = ['builtin','mud']`), `browser/find.spec.mjs:44`–`:135`, `browser/filter-panel.spec.mjs` |
| WR-6 | MUST | pass | L2 `MudExGridPaperTests.cs:97`, `:108`; L3 `browser/mud-app.spec.mjs:CHANGED450`; what the row gained since 0.6.0: L2: `ExGrid.MudBlazor.Tests/MudExGridPaperTests.cs`, the two facts named WR-6. Reworded: the dark stripe is at most 8% of the palette's. L3: `browser/mud-app.spec.mjs` `:457` |
| WR-7 | MUST | pass | `browser/mud-app.spec.mjs:141`, `:198`, `:255`, `:302`, `:363`, `:630` |
| WR-7a | MUST | pass | `browser/stretch.spec.mjs:56` |
| WR-8 | MUST | pass | `ExGrid.MudBlazor.Tests/WrapperScriptTests.cs:60`, `:72`, `:87` |
| WR-9 | MUST | pass | `browser/fixtures.mjs:574-589`; `browser/mud-app.spec.mjs:411`; `UnobservedTaskWatch.cs` in each Wrapper suite |
| WR-10 | MUST | pass, accepted as is | CI `ci.yml:966` `mudblazor-floor` (layer 3, `--grep "$WRAPPED"`, `:983`), `:1034` `mudblazor-range`. Not asserted: "WR-10 tests pin the role and name on every MudSelect a Wrapper draws" — none exist, and no Wrapper draws a MudSelect now |
| SRV-1 | MUST | pass | Inspection: `ExGrid.DemoHost.csproj:19`, `ExGrid.DemoHost.Server.csproj:11` reference only DemoPages; `Program.cs:63`, `App.razor:23,27` `InteractiveServer` (prerender default) |
| SRV-2 | MUST | pass | CI's Server-host layer-3 jobs; skips on Server only `measure-live.spec.mjs:26`, `measure-pivot.spec.mjs:27`, `shipped-files.spec.mjs:187` (named exceptions) |
| SRV-3 | MUST | pass | `browser/circuit.spec.mjs:502` |
| SRV-4 | MUST | pass | `browser/fixtures.mjs:583`, `:433` (Server host log) |
| SRV-5 | MUST | pass, accepted as is | `browser/circuit.spec.mjs:38`, `:275`, `:438` (+6), `page-follow.spec.mjs:196`, `:222`, `format-cells.spec.mjs:220` (300 ms). Not asserted: CP-21 and CP-23 under 150 ms (`circuit.spec.mjs:151`, `:254` run at the proxy's 0 ms) |
| SRV-6 | OBSERVATIONAL | recorded | `browser/measure.spec.mjs:33 'what the pointer reports cost on a circuit, at 0, 50 and 150 ms'` (`EXGRID_MEASURE=pointer`) |
| SRV-7 | MUST | pass | `browser/circuit.spec.mjs:791`, `:804` (both Chromes, @blazor), `script-grid-chrome.spec.mjs:128`, `format-cells.spec.mjs:271` @behaviour; `MudScriptFilterPanelTests.cs:98`, `MudScriptFindPanelTests.cs:63` |
| MK-1 | MUST | pass | `cases/rows/row-mark-rules.json:7`, `cases/source/marks.json:144`, `:159`; `core/grid-marks.test.ts:168`; `browser/marks.spec.mjs:72` |
| MK-2 | MUST | pass | `cases/rows/row-mark-rules.json:36`; `core/grid-marks.test.ts:129`; `core/grid-row-kind.test.ts:100` (Group/Total) |
| MK-3 | MUST | pass | `core/grid-marks.test.ts:108`, `:129`, `:168` (Ctrl+A+Space over 10⁵ rows: one intent); `cases/source/marks.json:174`, `core/fetch-marks.test.ts:204`, `ExGrid.Tests/RowMarkFetchTests.cs:174` |
| MK-4 | MUST | pass | `core/grid-marks.test.ts:108 '… only that row paints again'` |
| MK-5 | MUST | pass | `core/grid-marks.test.ts:211`; `cases/source/marks.json:65` |
| MK-6 | MUST | pass | `browser/marks.spec.mjs:41` @behaviour (chrome+edge); `core/fetch-marks.test.ts:152`; `RowMarkFetchTests.cs:114` |
| MK-7 | MUST | pass | `browser/marks.spec.mjs:56`; `core/fetch-marks.test.ts:177`; `cases/source/marks.json:95` |
| MK-8 | MUST | pass | `core/fetch-marks.test.ts:163`; `cases/source/marks.json:112`; `RowMarkFetchTests.cs:128` |
| MK-9 | MUST | pass, accepted as is | `core/grid-marks.test.ts:228`, `:257`, `:282` (+2). Not asserted: the pager clauses (a header press on a page turned since; a pager added, removed or resized between press and click), and "Mark all N rows" refused under a moved order; `mark-presses.ts:78` does them |
| DC-1 | MUST | pass | core/grid-row-headings.test.ts:51 'none given, no band'; core/grid-fill-handle.test.ts:65 'not without the declaration'; core/grid-formula-bar.test.ts:138 (bar off: no `.ex-formula-bar`); core/grid-completion.test.ts:122 'DC-1: nothing declared, nothing asked' |
| DC-2 | MUST | pass | core/grid-cell-paint.test.ts:296 'where a header click selects, it selects the whole column and sorts nothing'; cases/selection/headings.json 'declared header click selects the whole column', 'Shift+click … the Focus stays'; browser/sheet.spec.mjs:77 'SH-18/DC-2/DC-3' |
| DC-3 | MUST | pass | core/grid-row-headings.test.ts:51, :127 'press selects the row … Shift extends', :231 'corner selects all, Focus top-left on screen'; browser/sheet.spec.mjs:77, :134; browser/headings.spec.mjs:92 'Row Heading click … scrollLeft where it was' |
| DC-4 | MUST | pass, accepted as is | cases/selection/headings.json '(DC-4): a row selected by its heading cycles only through real columns'; not asserted: Ctrl+A then copy yields no heading label |
| DC-5 | MUST | pass | core/grid-row-headings.test.ts:284 'the band goes, the rows start at the Viewport's top'; :51 (no Row Headings unless given) |
| DC-6 | MUST | pass | core/grid-row-headings.test.ts:51 'at the width declared', :74 'undeclared, the width is the wider…'; core/stylesheet-lengths.test.ts:368 'every length in ex-grid.css is a token fallback…'; inspected `dotnet/src/ExGrid/Assets/ex-grid.css:966` (no width) |
| DC-7 | MUST | pass | L1: cases/selection/headings.json:102, :113, :122, :130; core/selection-edge-answer.test.ts:10; L3: browser/sheet.spec.mjs:52 'SH-18/DC-7' |
| DC-8 | MUST | pass, accepted as is | cases/clipboard/spill.json 'DC-8: a block onto one cell … plans the block', 'one plan … one notification'; core/grid-paste.test.ts:248 '…then it becomes the Selection'; browser/declarations.spec.mjs:1972, :2180; not asserted: nothing scrolls to show the block |
| DC-9 | MUST | pass | cases/clipboard/spill.json 'DC-9: without the declaration, range to one cell keeps its refusal'; core/grid-paste.test.ts:248 (`singleCellTarget`) |
| DC-10 | MUST | pass | cases/clipboard/spill.json 'DC-10: past the last row / last column refused by name', 'Editable is judged on the spilled block'; core/grid-paste.test.ts:248 (`spillPastExtent`) |
| DC-11 | MUST | pass | core/grid-placement.test.ts:67 'placed … heard once, Focus scrolled into view', :81 'request under another Row Sequence Version places nothing'; browser/sheet.spec.mjs:174 |
| DC-12 | MUST | pass | cases/selection/fill-rules.json 'bottom-right, top-right of whole columns, bottom-left of whole rows, nowhere on every cell'; core/grid-fill-handle.test.ts:65, :81; browser/selection-look.spec.mjs:477, :498, :519 (both Chromes) (+3 declarations.spec.mjs:1870, :1908, :1948) |
| DC-13 | MUST | pass | core/grid-fill-handle.test.ts:91 'one axis, outline, one intent'; browser/declarations.spec.mjs:1709 'DC-13/DC-27 (both Chromes)', :1735, :1781 |
| DC-14 | MUST | pass | core/grid-fill-handle.test.ts:224 'target over a column that is not Editable is refused whole before anything is raised' |
| DC-15 | MUST | pass | inspection of `packages/core/src/dom/`: no layout read in the header click, Headings, fill drag or edge answer; panel listeners on elements inside the root (see note) |
| DC-16 | MUST | pass, accepted as is | core/grid-cell-paint.test.ts:270 'an edit opens on the Consumer's text'; core/grid-edit.test.ts:222 'F2 opens Caret on the cell's text'; browser/sheet.spec.mjs:41; not asserted: Overwrite over a declared opening text (the test titled 'typing still replaces it' types nothing) |
| DC-17 | MUST | pass | core/grid-completion.test.ts:129, :143 '↑ and ↓ choose, Tab accepts', :180; browser/declarations.spec.mjs:54, :97, :173 (both Chromes) |
| DC-18 | MUST | pass | core/grid-completion.test.ts:213 'an answer for text that has since changed is dropped' |
| DC-19 | MUST | pass | core/grid-point.test.ts:104, :153, :199; browser/declarations.spec.mjs:571, :609, :627 (+2 :671 both Chromes, f4-enter-mode.spec.mjs:139) |
| DC-20 | MUST | pass | browser/declarations.spec.mjs:968 'DC-20: typed quickly on a 150 ms circuit, no arrow points where the text forbids it @blazor' |
| DC-21 | MUST | pass, accepted as is | core/grid-formula-bar.test.ts:70 'bar reads the Focus cell's text and the Name Box names the Focus, band off the Viewport'; not asserted: on a display grid the bar shows the full value behind a `####` |
| DC-21b | MUST | pass | L2: `core/grid-held-position.test.ts` `:107`, `:133`, `:153`; `sheet/sheet-active-cell-away.test.ts` `:101`, `:112`, `:119`, `:126`; `blazor/bridge.test.ts` `:388`; `ExGrid.Components/ScriptGridSurfaceTests.cs` `:442` ; L3: `browser/page-follow.spec.mjs` `:492`; `browser/script-grid-chrome.spec.mjs` `:231` |
| DC-22 | MUST | pass | core/grid-formula-bar.test.ts:87 'Enter commits it once', :109 'shown in the bar … Escape cancels the one edit'; browser/sheet.spec.mjs:397 'SH-18/DC-22' |
| DC-23 | MUST | pass | cases/columns/grid-metrics.json (`formulaBarHeightPx`); core/grid-formula-bar.test.ts:70 (scroller height = 480 − band) |
| DC-24 | MUST | pass | inspection of `cell-editor.ts`, `edit-text.ts`, `bar-editing.ts`, `editor-keys.ts`, `entry-help.ts` and `cell-editing.ts`: the caret is read in place (`edit-text.ts`), the editor's and the bar's are told on their own `keyup`, `mouseup` and `compositionend` (`cell-editor.ts:200`, `grid-view.ts:388`), and it is set after a text the core rewrote (`edit-text.ts:77`); no layout is read in any of the six |
| DC-26 | MUST | pass | L2: core/grid-cell-paint.test.ts:105, :115 |
| DC-27 | MUST | pass | core/grid-fill-handle.test.ts:91, :125, :138; blazor/bridge.test.ts:961; browser/declarations.spec.mjs:1709 |
| DC-28 | MUST | pass | browser/declarations.spec.mjs:759 'keys typed into the Formula Bar before a 150 ms circuit has answered … keep their meaning @blazor', :1000 |
| DC-29 | MUST | pass | L2: core/grid-cell-paint.test.ts:127, :139 |
| DC-30 | MUST | pass | core/grid-edit.test.ts:1048 'Ctrl+Z and Ctrl+Y forwarded … never while an edit is open; unheard they are the browser's'; browser/declarations.spec.mjs:2266, :2305 @blazor, :2345 |
| DC-31 | MUST | pass | browser/declarations.spec.mjs:110 '← and → move the caret and the list stays', :139 '=SS completes the span at the caret', :650 |
| DC-32 | MUST | pass | core/grid-copy.test.ts:564 'the Consumer's two flavours are written … a refusal says the Consumer's sentence', :591, :614 (asynchronous route) |
| DC-33 | MUST | pass | cases/clipboard/parse.json; browser/declarations.spec.mjs:2180 'Excel's column … same flavours', :2209 'SH-14/DC-33 @blazor' |
| DC-34 | MUST | pass | core/grid-point.test.ts:171 'a caret moved into the text is Caret'; browser/declarations.spec.mjs:671 (both Chromes), :722 @blazor |
| DC-35 | MUST | pass | core/grid-cell-paint.test.ts:139 '…painted text fitted to the content width, named by its value' (`aria-label`) |
| DC-36 | MUST | pass | core/grid-column-gestures.test.ts:64 'a grip stands … only while a resize is heard', :140 'double click fits'; browser/declarations.spec.mjs:2369 |
| DC-37 | MUST | pass | core/grid-context-menu.test.ts:123 'may leave Copy with headers off', :312 'hides Copy with headers leaves Ctrl+Shift+C to the page' |
| DC-38 | MUST | pass | core/grid-paste.test.ts:125 'a paste the Consumer refuses leaves the Selection … nor does a spill'; browser/declarations.spec.mjs:2160 |
| DC-39 | MUST | pass | browser/sheet-vs-excel.spec.mjs:254 'while a drag is held the Name Box shows 4R x 3C, D5 after release', :269 'DC-39: a range extended by key shows no size' |
| DC-40 | MUST | pass, accepted as is | core/grid-edit.test.ts:1076 'Ctrl+D and Ctrl+R … naming the source; one deep fills from beyond it'; not asserted: a clipboard paste and Ctrl+Enter carry no `fillSource` |
| DC-41 | MUST | pass, accepted as is | core/grid-edit.test.ts:393 'Ctrl+Enter … one paste intent naming the cell typed in', :1076 (fill key `enteredAt` undefined); not asserted: a clipboard paste names none, and the pair differ only in `EnteredAt` |
| DC-42 | MUST | pass | core/grid-row-headings.test.ts:127, :192; core/grid-selection.test.ts:334, :357; browser/headings.spec.mjs:148, :176, :196 (+3 :369, :387, :405) |
| DC-43 | MUST | pass | core/grid-row-headings.test.ts:211 'scrolls down only'; core/grid-selection.test.ts:436 'scrolls sideways only'; browser/headings.spec.mjs:217, :240 |
| DC-44 | MUST | pass, accepted as is | browser/headings.spec.mjs:261, :298, :320 'redrawn only when the Extent moves to another Heading'; ExGrid.MudBlazor.Tests/WrapperStylesheetTests.cs:63, :75; not asserted: without a size label there is no Size Tip |
| DC-45 | MUST | pass | core/grid-point.test.ts:226; browser/declarations.spec.mjs:1064, :1088 (both Chromes), :1109, :1246 '150 ms … four F4 in a burst @blazor' (+4 :1123, :1165, :1191, :1273) |
| DC-46 | MUST | pass | cases/cells/reference-colouring.json; core/grid-reference-outlines.test.ts:87, :102; browser/declarations.spec.mjs:1457, :1484, :1561 |
| DC-47 | MUST | pass | core/grid-reference-outlines.test.ts:184, :222; browser/reference-text.spec.mjs:139 '150 ms burst', :197, :264 'IME composition' (+3 :166, :232, windows-ime.spec.mjs:319) |
| DC-48 | MUST | pass | browser/reference-text.spec.mjs:544 'longer than the field keeps its colours at either end (both surfaces, both Chromes)', :588 'comparison finds a layer half a pixel out' |
| DC-49 | MUST | pass | core/grid-reference-outlines.test.ts:112 'each key's colour told once per change … empty list as the edit ends', :138, :159; sheet/create-sheet.test.ts:421 |
| DC-50 | MUST | pass | core/grid-reference-outlines.test.ts:125 'columns asked for are outlined over their bodies'; browser/declarations.spec.mjs:1613, :1644 |
| DC-51 | MUST | pass | inspection of `core/src/dom/reference-text.ts`, `reference-outlines.ts`: `createRange` + `CSS.highlights` named per grid, `scrollLeft` write; no layout read, no MutationObserver needed now the core renders |
| DC-52 | MUST | pass | core/grid-pointed-at.test.ts:79, :94, :107 'press on a column header is the column … neither sorts' (+1 :167); browser/pointing-scope.spec.mjs (both tags); ExGrid.Components/ShippedStylesheetTests.cs:251 |
| DC-53 | MUST | pass, accepted as is | core/grid-pointed-at.test.ts:135 'dashes over the named row's cell while painted, or down a column'; browser/pointing-scope.spec.mjs:442 'dashes follow the row through a sort', :876; ShippedStylesheetTests.cs:279; not asserted: no scroll for an unpainted row, and an empty request draws nothing |
| DC-54 | MUST | pass | browser/pointing-scope.spec.mjs:249, :386, :420 '=-( … at 0 and 150 ms', :735 'press and Shift+↓ @blazor'; sheet/pointing-scope.test.ts:385; inspection of `pointed-at.ts`, `point-mode.ts` (no document/window listener, no layout read) |
| DC-55 | MUST | pass | core/grid-pointed-at.test.ts:151 'steps from a cell and from a column'; sheet/pointing-scope.test.ts:590; browser/pointing-scope.spec.mjs:939 'Id's header, → … scrollTop unchanged', :691 |
| DC-56 | MUST | pass, accepted as is | browser/reference-text.spec.mjs:425 'Excel's shade — #0401a2, #630101 — on #c6c6c6 (both Chromes)'; not asserted: places 3 to 7 and the dark-ground mix (the code has them, `ex-grid.css:2270-2276`) |
| DC-57 | MUST | pass | cases/keys/grid-keys.json; core/grid-declared-keys.test.ts:26, :39, :72 'a key the core answers … refused by name' |
| DC-58 | MUST | pass | cases/columns/overflow.json; ExGrid.Tests/BoldWidthTests.cs; core/grid-cell-paint.test.ts:177, :256 (row not repainted); browser/appearance.spec.mjs:279 @blazor, :331 (+3 sheet-paper.spec.mjs:57, :524, :563); the Split Fill (ADR-0490, added after rc.3): core/grid-cell-paint.test.ts:197, :218, :224, :230; browser/appearance.spec.mjs:242, :270 @blazor |
| DC-59 | MUST | pass | core/grid-cell-paint.test.ts:236 'an edge is drawn once'; browser/sheet-borders.spec.mjs:95, :241, :260 (100% and chrome-150); browser/part-c.spec.mjs:253, :332, :435 (ADR-0206, pinned) (+5) |
| DC-60 | MUST | pass | core/grid-consumer-popover.test.ts:46, :94; browser/format-cells.spec.mjs:61, :489 'scrolls … closes as a Cancel below one row', :522 'each Sheet's Format Cells is its own' (+3 :286, :307, :334 @blazor) |
| DC-61 | MUST | pass | core/grid-keyboard-handoff.test.ts:42, :56, :132 (+6); blazor/bridge.test.ts:862, :874; browser/pivot.spec.mjs:1128, :1156, script-grid.spec.mjs:44 @blazor |
| DC-62 | MUST | pass | core/grid-leave.test.ts:52, :63, :74 (+5); browser/features.spec.mjs:1283 |
| DC-63 | MUST | pass | core/grid-edit.test.ts:99 (`onCellDoubleClick` heard); browser/features.spec.mjs:1221, :1263 |
| DC-64 | MUST | pass | core/grid-change-highlight.test.ts:32 'unmarked in one step; only the rows whose marks ended paint', :54 'nothing asked without the declaration; identity is the signal', :79; core/change-highlight.test.ts (7) |
| DC-65 | MUST | pass | browser/grid-live.spec.mjs:126 'DC-65: a mark stays on its cell across a scroll @blazor' |
| DC-66 | MUST | pass | browser/grid-live.spec.mjs:166 'marks paint without animating, forced colours restate them, live region says nothing @blazor'; ExGrid.MudBlazor.Tests/WrapperStylesheetTests.cs |
| DC-67 | MUST | pass | core/grid-reference-drag.test.ts:108, :127, :152 (+13); blazor/bridge.test.ts:1509; browser/declarations.spec.mjs:1505 |
| DC-68 | MUST | pass | cases/selection/placed-ranges.json:7 (the order handed), :16 (not sorted), :24 (overlapping, neither merged nor refused), :31 (the Focus's range the one handed last), :38 (each in its own turn), :47, :56 (refused, nothing changes), :67; core/grid-placement.test.ts:226 (heard once, scrolled into view, read back as placed), :245, :271 (an older Row Sequence Version refused), :283 (throws, changes nothing), :320 (a Reject holds it) (+2 :264, :296); blazor/bridge.test.ts:1790; ExGrid.Components/ScriptGridHandleTests.cs:141 (what Blazor sends) |
| DC-69 | MUST | pass | L2: core/grid-cell-button.test.ts:87, :97, :103, :119, :128, :154, :166, :177, :298; L3: browser/sheet-autofilter.spec.mjs:20 |
| DC-70 | MUST | pass | L2: `core/grid-cell-drawing.test.ts` `:52`, `:66`, `:74`, `:87`; the crossing: `ExGrid.Components/ScriptGridSurfaceTests.cs` `:97`, `:165`; L3: `browser/sheet-conditional-format.spec.mjs` `:136` (solid, the digits over it); `:197` |
| DC-71 | MUST | pass | L2: `core/grid-cell-drawing.test.ts` `:96`, `:107`, `:118`; `:167`, `:177`, `:185`; the crossing: `ExGrid.Components/ScriptGridSurfaceTests.cs` `:97`, `:165`; L3: `browser/sheet-conditional-format.spec.mjs` `:136` |
| DC-72 | MUST | pass | L2: `core/grid-cell-button.test.ts` `:188`, `:208`, `:237`; `:251`; `:263`, `:278`, `:292`; `core/grid-cell-message.test.ts` `:591`, `:607`; L3: `browser/sheet-data-validation.spec.mjs` `:83` |
| DC-73 | MUST | pass | L2: `core/grid-pending-commit.test.ts` `:384`, `:405`; the crossing: `ExGrid.Components/ScriptGridAnswerTests.cs` `:94`; `ExGrid.Tests/GridRulesetTests.cs` `:57` |
| DC-74 | MUST | pass, one clause without a test | L2: `core/grid-cell-drawing.test.ts` `:195`, `:207`, `:219`, `:227`, `:240`; the crossing: `ExGrid.Components/ScriptGridSurfaceTests.cs` `:122`; L3: `browser/sheet-comments.spec.mjs` `:115`, `:156`; `browser/forced-colors.spec.mjs` `:117`. No test: that a text long enough to reach the corner is painted over the triangle |
| DC-75 | MUST | pass | L2: `core/grid-consumer-popover.test.ts` `:67`, `:79`; L3: `browser/sheet-comments.spec.mjs` `:23` |
| DC-76 | MUST | pass | L2: `core/grid-header-button.test.ts` `:51`, `:70`, `:84`, `:95`, `:111`, `:123`; L3: `browser/pivot-header-dropdowns.spec.mjs` `:24` |
| DC-77 | MUST | pass | L2: `core/grid-cell-drawing.test.ts` `:250`, `:263`, `:279`, `:287`, `:301`; `ExGrid.Components/ScriptGridSurfaceTests.cs` `:134`, `:154`; L3: `browser/board-sparkline.spec.mjs` `:20`, `:41` |
| DC-78 | MUST | pass | L1: `cases/cells/cell-sparkline.json` `:19`, `:23`, `:5`, `:11`, `:6`, `:33`, `:31`, `:35`, `:29`, `:9` |
| DC-79 | MUST | pass | L1: `cases/cells/cell-colour-scale.json` `:5`, `:6`, `:7`, `:8`, `:9`, `:10`, `:11`, `:14` |
| DC-80 | MUST | pass | L1: `cases/board/grid-trend.json` `:6`, `:18`, `:36`, `:198`, `:204`, `:192`, `:102`; L2: `board/grid-trend.test.ts` `:48`, `:55`, `:65`, `:70`, `:78`, `:89`; `ExBoard.Tests/BoardSpecWritingTests.cs` `:62`; L3: `browser/board-sparkline.spec.mjs` `:20` |
| DC-25 | MUST | pass | browser/declarations.spec.mjs:2394 'positions grid, declaring nothing, keeps ExGrid's own behaviour', :2345; browser/sheets.spec.mjs:29, :157 |
| SH-1 | MUST | pass, by inspection for one clause | ExSheet.Engine.Tests/PackageBoundaryTests.cs:8 'engine references only the BCL'; HeadlessTests.cs:43; inspection of csproj: ExSheet → ExSheet.Engine, ExGrid; only ExSheet.MudBlazor references ExSheet; what the row gained since 0.6.0: C#: `ExSheet.Engine.Tests/PackageBoundaryTests.cs` `:9`; `ExSheet.Engine.Tests/HeadlessTests.cs` `:44`; `ExGrid.PackageSmoke/check.sh`, which refuses an ExBoard whose dependencies are not exactly its products. By inspection of the csproj files: of the packages, only ExSheet.MudBlazor and ExBoard reference ExSheet |
| SH-2 | MUST | pass | browser/sheet.spec.mjs:797 'SH-2: the Focus reaches XFD1048576 and the DOM does not grow' |
| SH-3 | MUST | pass | cases/viewport/compression.json 'VZ-8: refusal at the scale-one Layout Ceiling', 'exactly at the ceiling accepted', 'past the ceiling refused'; message names rows, height and ceiling (`viewport-geometry.ts:144`) |
| SH-4 | MUST | pass | sheet/create-sheet.test.ts:111 'a row the change did not name is not painted again' |
| SH-5 | MUST | pass | cases/sheet/structure.json (SH-5 cases), cases/sheet/undo.json; browser/sheet-vs-excel.spec.mjs:721 'inserting rows keeps the Selection'; browser/sheet.spec.mjs:440, :476, :547 |
| SH-6 | MUST | pass | cases/sheet/reference-grammar-culture.json; ExSheet.Engine.Tests/ReferenceGrammarCultureTests.cs:92 |
| SH-7 | MUST | pass, "asked of Excel" by the user's decision | ExcelCases/*.json (164 files, every function); ExSheet.Engine.Tests/RefusalTests.cs:60 'corpus #NAME? refused where Excel answers otherwise'; cases/sheet/functions.json; sheet-engine/catalogue.test.ts:64; what the row gained since 0.6.0: L1: `ExSheet.Engine.Tests/ExcelCaseTests.cs` `:265`, `:328`, `:494`, `:497`, `:500`, `:503`, `:506`, `:509`, `:512`, `:515`, `:518`, `:521`, `:524`, `:527`, `:530`, `:533`, `:536`, `:539`, `:542`, `:545`, `:548`, `:551`, `:554`, `:557`, `:560`, `:563`, `:566`, `:569`, `:572`, `:575`, `:578`, `:581`, `:584` (a page's examples are the cases with source `documented`, what it leaves open the `uncertain` ones that expect `#VALUE!`); `sheet-engine/excel-cases.test.ts` `:368` reads the same files; the differential run `packages/sheet-engine/differential/functions.differential.ts`, passed on 2026-12-25 with seed 20261225 (run by hand; not in CI) |
| SH-8 | MUST | pass | cases/sheet/recalculation.json 'only the dependents recompute, counted', 'Values published only from a completed recalculation' |
| SH-9 | MUST | pass | ExcelCases/errors.json 'cycle is #CIRC! in each member and each dependent', 'Breaking the cycle recovers…'; ExcelCaseTests.cs:30 |
| SH-10 | MUST | pass | ExcelCases/dates.json, general-width.json; cases/sheet/number-format.json '15 significant digits', 'what General cannot fit is ####' |
| SH-11 | MUST | pass | cases/sheet/culture.json 'SH-11: a document saved under en-US … de-DE shows the same numbers' |
| SH-12 | MUST | pass | cases/sheet/sheet-document.json 'SH-12, SH-17: a document holds no Values', 'unknown version is refused', round-trips |
| SH-13 | MUST | pass | cases/sheet/undo.json; sheet/create-sheet.test.ts:161 'a document opened empties it', :2173 'a command is one step'; browser/sheets.spec.mjs:51 'each Sheet keeps its own undo stack' |
| SH-14 | MUST | pass | cases/sheet/clipboard.json; browser/declarations.spec.mjs:2209 'SH-14/DC-33 … @blazor' |
| SH-15 | MUST | pass | cases/sheet/fill.json (series, whole axis, refusals, formats); ExcelCases/fill.json |
| SH-16 | MUST | pass | cases/sheet/linked-table.json (SH-16 cases); ExcelCases/linked-tables.json; browser/sheet.spec.mjs:575 |
| SH-17 | MUST | pass, accepted as is | cases/sheet/headless.json 'engine alone … are the Values Excel gives'; ExSheet.Engine.Tests/HeadlessTests.cs:23; cases/sheet/random.json; not asserted: engine-alone Values equal to a rendered Sheet's |
| SH-18 | MUST | pass | browser/sheet.spec.mjs (SH-18 tests, :52, :77, :396 and the insert/delete tests) under the fixture's console check |
| SH-20 | MUST | pass | ExcelCases/general-width.json; cases/sheet/general-width.json; sheet/create-sheet.test.ts:560 |
| SH-21 | MUST | pass | cases/sheet/format-levels.json; cases/sheet/sheet-document.json 'SH-21: formats on whole columns … one entry' |
| SH-22 | MUST | pass | cases/sheet/column-width.json; ExcelCases/column-widths.json; ExSheet.Engine.Tests/ColumnWidthTests.cs |
| SH-23 | MUST | pass | cases/sheet/fill.json 'SH-23: Ctrl+D copies …', 'a fill key copies'; cases/sheet/cell-format-carry.json; core/grid-edit.test.ts:1113 'source past the Window' |
| SH-24 | MUST | pass, accepted as is | sheet/create-sheet.test.ts:150 'Delete clears … as one step, formats stay'; cases/sheet/cell-format-carry.json 'SH-38, SH-24'; not asserted: no step over empty cells, Selection and Focus unchanged |
| SH-25 | MUST | pass | sheet/sheet-find.test.ts:27 'finds the text a cell is shown with', :36 'from the cell after the Focus, wrapping, scope' (match case, whole cell at :32-33), :138 |
| SH-26 | MUST | pass | cases/sheet/column-width.json (CW cases); browser/sheet-vs-excel.spec.mjs:750 |
| SH-27 | MUST | pass | cases/sheet/fill.json 'SH-27' cases; browser/sheet-vs-excel.spec.mjs:364 |
| SH-28 | MUST | pass | cases/sheet/reference-cycle.json (107); browser/declarations.spec.mjs:1191, :1326, :1342 |
| SH-29 | MUST | accepted as is, no test | sheet/create-sheet.test.ts:2259 'every command is refused by name … onEditingChanged', :747; browser/sheet.spec.mjs:595, :616 @blazor, :646; gap: replacing the Sheet Document while an edit is open |
| SH-30 | MUST | pass | cases/sheet/formula-references.json (43); ExSheet.Engine.Tests/FormulaReferencesTests.cs; sheet-engine/surface.test.ts |
| SH-31 | MUST | pass | sheet/create-sheet.test.ts:421; browser/declarations.spec.mjs:1613, :1644; browser/sheets.spec.mjs:157 |
| SH-32 | MUST | pass | cases/sheet/pointed-text.json; sheet/pointing-scope.test.ts:177, :202, :250 (+17); browser/pointing-scope.spec.mjs (14), sheets.spec.mjs:157 |
| SH-33 | MUST | pass | cases/sheet/linked-table.json 'SH-33: a repeated key refuses the snapshot by name…'; ExSheet.Engine.Tests/LinkedTableTests.cs:21 |
| SH-34 | MUST | pass | cases/sheet/pointed-text.json; browser/pointing-scope.spec.mjs:442 'dashes follow the row through a sort' |
| SH-35 | MUST | pass | sheet/pointing-scope.test.ts (15); browser/pointing-scope.spec.mjs:691, :735 @blazor, :939 (+25) |
| SH-36 | MUST | pass | cases/sheet/completion-trigger.json, completion-trigger-sheet.json; ExSheet.Engine.Tests/CompletionTriggerTests.cs; browser/declarations.spec.mjs:223, :249 (+18) |
| SH-37 | MUST | pass, accepted as is | ExSheet.Engine.Tests/PointingScopeWatchTests.cs:105 'ADR0058_a_range_of_columns_is_refused_by_the_grammar' (message names ADR-0058's next step); not asserted: the same watch over `packages/sheet-engine` |
| SH-38 | MUST | pass | cases/sheet/cell-format.json, cell-format-carry.json, cell-format-document.json; ExSheet.Engine.Tests/CellFormatTests.cs |
| SH-39 | MUST | pass | browser/sheet-paper.spec.mjs:57, :121, :158 (both schemes, both Chromes); ExSheet.MudBlazor.Tests/PaperStylesheetTests.cs |
| SH-40 | MUST | pass | cases/sheet/number-format-colour.json (39); browser/sheet-paper.spec.mjs:57 |
| SH-41 | MUST | pass | L1/2: core/column-geometry.test.ts:36; C# ExGrid.Tests/BoldWidthTests.cs:17; L3: browser/sheet-paper.spec.mjs:697, :736, :750 (both Chromes) |
| SH-42 | MUST | pass | sheet/sheet-keys.test.ts; cases/sheet/culture.json (SH-42); browser/format-keys.spec.mjs:44, :73, :115; CI windows-desktop: browser/windows-desktop.spec.mjs:72 'Ctrl+1 to Ctrl+5 through the OS' |
| SH-43 | MUST | pass | sheet/create-sheet.test.ts:1284, :2736 'formatting key while an edit is open changes nothing, says why, heard as a refusal', :2259; browser/format-keys.spec.mjs:141 'Ctrl+U' |
| SH-44 | MUST | pass | cases/sheet/cell-format.json (20), cell-format-carry.json; ExSheet.Engine.Tests/CellFormatTests.cs |
| SH-45 | MUST | pass | sheet/format-cells-draft.test.ts (32), format-cells-panel.test.ts; core/grid-pending-commit.test.ts:752, :801, :827 (ADR-0210); browser/format-cells.spec.mjs:61, :257, :271, format-cells-keys.spec.mjs:95 (80 ms), format-cells-mud.spec.mjs; what the row gained since 0.6.0: L2: `sheet/format-cells-draft.test.ts` `:111`, `:130`; `sheet/format-cells-panel.test.ts` `:106` |
| SH-46 | MUST | pass | browser/sheet-borders.spec.mjs:120, :158, :199, :228 'dashes at the run's scale' (+26; 100% and chrome-150) |
| SH-47 | MUST | pass | ExSheet.MudBlazor.Tests/MudSheetPackageTests.cs:62, :74, :104, :119; `dotnet/tests/ExGrid.PackageSmoke/check.sh` (CI `package` job) |
| SH-48 | MUST | pass, accepted as is | sheet/create-sheet.test.ts:1409 'shown only when asked, above the grid, band off the height'; browser/sheet-toolbar.spec.mjs:113 (both Chromes), :327; not asserted: the Viewport loses exactly rows × the Toolbar Row height |
| SH-49 | MUST | accepted as is, no test | sheet/create-sheet.test.ts:1409 (default row order); ExSheet.Components/ScriptSheetTests.cs:950 'ToolbarContent crosses as the rows it declares, in markup order'; gap: the reference check (no internal member from an item type) was removed in #501 |
| SH-50 | MUST | pass | browser/sheet-toolbar.spec.mjs:136, :157, :334, :526 (both Chromes); browser/format-keys.spec.mjs:94 'pressed straight after Shift+ArrowDown @blazor'; sheet/create-sheet.test.ts:1427, :1931 |
| SH-51 | MUST | pass | sheet/create-sheet.test.ts:1853 'Ctrl+F1 … the browser's where it does not'; browser/sheet-toolbar.spec.mjs:610; CI windows-desktop: browser/windows-desktop.spec.mjs:104 |
| SH-52 | MUST | pass | sheet/create-sheet.test.ts:1628, :1842 'KeyTips taken for one another refused by name', :1907; browser/sheet-toolbar.spec.mjs:354, :641, :739 (80 ms) (+20); CI windows-desktop: browser/windows-desktop.spec.mjs:122, :141 |
| SH-53 | MUST | pass | sheet/sheet-keys.test.ts:81, :88; browser/part-c.spec.mjs:530, :555 |
| SH-54 | MUST | pass | browser/part-c.spec.mjs:85, :116, :134, :194 (both Chromes, pinned); browser/sheet-paper.spec.mjs (SH-54, chrome-150); PaperStylesheetTests.cs |
| SH-55 | MUST | pass | sheet/format-cells-draft.test.ts:499, :511, :524 |
| SH-56 | MUST | pass | cases/sheet/sheet-day.json (11); sheet/create-sheet.test.ts:2316 'browser's zone at once, fixed day first', :2327 |
| SH-57 | MUST | pass, accepted as is | sheet/create-sheet.test.ts:2327 'read again as midnight passes there' (fake timers); cases/sheet/sheet-day.json 'the day the Sheet already has changes nothing'; not asserted: readings at most an hour apart, and no clock read once destroyed |
| SH-58 | MUST | pass | browser/sheet-today.spec.mjs; sheet/src/sheet-moment.ts:20 (row restated by #540) |
| SH-59 | MUST | pass | cases/sheet/indirect.json, now-source.json, volatile.json; what the row gained since 0.6.0: L1, both engines: `cases/sheet/random.json` `:337`; its step that enters a cell RANDARRAY does not read is among them |
| SH-60 | MUST | pass | sheet/create-sheet.test.ts:2340 'NOW moves on as the minute turns'; cases/sheet/volatile.json 'no volatile Formula is not recalculated by the clock'; browser/sheet-today.spec.mjs:81, :97, :120 |
| SH-61 | MUST | pass | cases/sheet/linked-table.json 'two rows hold the same Values in every key column', 'a blank part … has no key'; cases/sheet/sheet-document.json (version 9); sheet/pointing-scope.test.ts:187 |
| SH-62 | MUST | pass | cases/sheet/spill.json (#SPILL!, overlap order, not recorded, #NUM! past 2^24) |
| SH-63 | MUST | pass | cases/sheet/spill.json 'A1# reads the Spill Range…', 'is #REF! when A1 does not spill', '# follows one cell only, @ refused' |
| SH-64 | MUST | pass | ExcelCases/filter.json, unique.json, sort.json, sortby.json, sequence.json, transpose.json, sumproduct.json, index.json, xlookup.json, row.json, column.json |
| SH-65 | MUST | pass | sheet/create-sheet.test.ts:697 'spilled cell shows its Anchor's Formula in the bar, dimmed, read only'; cases/sheet/spill.json (typing, copy without/with Anchor); browser/sheet-spill.spec.mjs:12, :30 |
| SH-66 | MUST | pass | cases/sheet/random.json; ExcelCases/rand.json, randbetween.json; sheet/create-sheet.test.ts:2290, :2306; what the row gained since 0.6.0: L1, both engines: `cases/sheet/random.json` `:337` |
| SH-67 | MUST | pass | cases/sheet/let.json (107, refusals on entry); ExcelCases/let.json; ExSheet.Engine.Tests/LetTests.cs:15; sheet/create-sheet.test.ts:135 (refusal holds the editor) |
| SH-68 | MUST | pass | L1, both engines: cases/sheet/subtotal.json, error-type.json, indirect.json. The tests that waited for a hidden or a filtered row are gone, since ADR-0731 and ADR-0733 decided what the codes do over one: SH-89, SH-101 |
| SH-69 | MUST | pass | sheet-engine/move-reference.test.ts |
| SH-70 | MUST | pass | `tests/cases/sheet/protection.json`, both engines (Step 1, Script Core run) |
| SH-71 | MUST | pass | `protection.json` + `sheet-protection.test.ts` |
| SH-72 | MUST | pass | `protection.json` + `sheet-protection.test.ts` + `sheet-protection.spec.mjs` (Step 4) |
| SH-73 | MUST | pass | `protection.json` |
| SH-74 | MUST | pass | `protection.json` + `sheet-protection.test.ts` |
| SH-75 | MUST | pass | `protection.json` |
| SH-76 | MUST | pass | `protection.json` (whole-column target on 1,048,576 rows) |
| SH-77 | MUST | pass | `protection.json` (Sheet Document version 10) |
| SH-78 | MUST | pass | `sheet-protection.test.ts` + `sheet-protection.spec.mjs` (React host, Step 4) |
| SH-79 | MUST | pass | `sheet-protection.test.ts` + `sheet-protection.spec.mjs` (React host, Step 4) |
| SH-80 | MUST | pass | `sheet-protection.test.ts`, `format-cells-panel.test.ts`, the Wrappers' slot contracts, `ExSheet.MudBlazor.Tests` |
| SH-81 | MUST | pass | `tests/cases/sheet-xlsx/protection.json`, `tests/cases/xlsx/write.json`, both languages |
| SH-82 | MUST | pass | `ScriptSheetTests`, `packages/sheet-blazor/test/bridge.test.ts` |
| SH-83 | MUST | pass | L1, both engines: cases/sheet/frozen-panes.json:7, :17, :28, :37, :88, :100, :114 |
| SH-84 | MUST | pass | L1, both engines: cases/sheet/frozen-panes.json:45, :56, :67, :79 |
| SH-85 | MUST | pass | L2: sheet/sheet-frozen-panes.test.ts:98, :110, :125; ExSheet.Components/ScriptSheetTests.cs:486; L3: browser/sheet-frozen-panes.spec.mjs:57 |
| SH-86 | MUST | pass | L2: sheet/sheet-frozen-panes.test.ts:136, :160, :169, :186, :201, :125; ExSheet.Components/ScriptSheetTests.cs:486; L3: browser/sheet-frozen-panes.spec.mjs:57 |
| SH-87 | MUST | pass | L1, both languages: cases/sheet-xlsx/frozen-panes.json:7, :75, :206, :281, :352, :477 |
| SH-88 | MUST | pass | L1, both engines: cases/sheet/hidden-rows-and-columns.json:7, :20, :31, :40, :51, :62, :101, :115, :129 |
| SH-89 | MUST | pass | L1, both engines: cases/sheet/hidden-rows-and-columns.json:73, :82, :89 |
| SH-90 | MUST | pass | L1, both languages: cases/sheet-xlsx/hidden-rows-and-columns.json:7, :112, :207, :285; cases/xlsx/write.json:3946, :4181, :4282 |
| SH-91 | MUST | pass | L2: sheet/sheet-hiding.test.ts:148, :161, :302, :315, :324, :348, :417, :422, :451, :464, :478, :498, :505, :521, :539, :558, :603, :613; core/grid-row-headings.test.ts:257; L3: browser/sheet-hiding.spec.mjs:24; what the row gained since 0.6.0: L2: `sheet/sheet-hiding.test.ts` `:183`, `:200`, `:210`; L2: `sheet/create-sheet.test.ts` `:2969`; L3: `browser/sheet-hiding.spec.mjs` `:24` |
| SH-92 | MUST | pass | L2: sheet/sheet-hiding.test.ts:221, :241, :263; ExSheet.Components/ScriptSheetTests.cs:505; L3: browser/sheet-hiding.spec.mjs:24 |
| SH-93 | MUST | pass | L2: sheet/sheet-hiding.test.ts:278 |
| SH-94 | MUST | pass | L1, both engines: cases/sheet/sort.json:7, :95, :137, :206, :261, :324, :370, :407 |
| SH-95 | MUST | pass | L1, both engines: cases/sheet/sort.json:444; `waitingForData`: sheet/sheet-sort.test.ts:404 |
| SH-96 | MUST | pass | L2: sheet/sheet-sort.test.ts:179, :192, :201; L3: browser/sheet-sort.spec.mjs:13 |
| SH-97 | MUST | pass | L2: sheet/sheet-sort.test.ts:214, :228 |
| SH-98 | MUST | pass | L2: sheet/sheet-sort.test.ts:242, :253, :274, :288, :315, :331; L3: browser/sheet-sort.spec.mjs:13 |
| SH-99 | MUST | pass | L2: sheet/sheet-sort.test.ts:345, :356, :366, :380, :393 |
| SH-100 | MUST | pass | L1, both engines: cases/sheet/auto-filter.json:7, :18, :27, :44, :64, :80; the document and the refusals: cases/sheet/auto-filter.json:91, :101, :113 |
| SH-101 | MUST | pass | L1, both engines: cases/sheet/auto-filter.json:55 |
| SH-102 | MUST | pass | L1, both languages: cases/sheet-xlsx/auto-filter.json:7, :345, :563, :889 |
| SH-103 | MUST | pass | L2: sheet/sheet-autofilter.test.ts:209, :221, :231, :239, :251, :262, :277, :297, :490; L3: browser/sheet-autofilter.spec.mjs:20 |
| SH-104 | MUST | pass | L1, both engines: cases/sheet/auto-filter.json:124; L2: sheet/sheet-autofilter.test.ts:313, :332, :342, :347, :363, :375, :381, :390, :401, :428, :449, :465, :481; the engine: sheet-engine/rows-left-out.test.ts:34, :95, :106, :144 |
| SH-105 | MUST | pass | L1, both engines: cases/sheet/sheet-tabs.json:7, :22, :31, :43, :54, :63, :75, :85, :95 |
| SH-106 | MUST | pass | L1, both languages: cases/sheet-xlsx/sheet-tabs.json:7, :71, :201, :306, :387, :486, :571 |
| SH-107 | MUST | pass | L2: sheet/sheet-tabs-shown.test.ts:97, :122, :132, :151, :164, :171, :215, :223; ExSheet.Components/ScriptSheetTests.cs:519; L3: browser/sheet-tabs-shown.spec.mjs:19, :47 |
| SH-108 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:7`, `:22`, `:37`, `:49`, `:119`, `:134`; waiting: `sheet-engine/custom-functions.test.ts` `:160`; `ExSheet.Engine.Tests/CustomFunctionTests.cs` `:185` |
| SH-109 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:67`, `:77`, `:89`; `:98` |
| SH-110 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:108`; L2: `sheet/sheet-conditional-format.test.ts` `:115`, `:123`, `:130`, `:151` |
| SH-111 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:146`, `:154`, `:305`, `:316`; the Number Format's text: `sheet-engine/conditional-format-display.test.ts` `:6`; `ExSheet.Engine.Tests/ConditionalFormatDisplayTests.cs` `:13` |
| SH-112 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:164`, `:177` |
| SH-113 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:187`, `:209`, `:218` |
| SH-114 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:241`, `:258`, `:270`, `:285`, `:295` |
| SH-115 | MUST | pass | L1, both languages: `cases/sheet/conditional-format.json` `:324`, `:334`; `:343`. Versions 1, 10, 14 and 15 stand for the fifteen |
| SH-116 | MUST | pass | L2: `sheet/sheet-conditional-format.test.ts` `:164`, `:180`, `:202`, `:232`, `:245`, `:260`, `:344`; L3: `browser/sheet-conditional-format.spec.mjs` `:29` |
| SH-117 | MUST | pass | L2: `sheet/sheet-conditional-format.test.ts` `:276`, `:293`, `:312` (patch: a rule added from the manager); `:329`; L3: `browser/sheet-conditional-format.spec.mjs` `:29`, `:89` (patch: a list longer than the panel, by the keys) |
| SH-118 | MUST | pass | L1, both languages: `cases/sheet-xlsx/conditional-format.json` `:7`, `:935`, `:1130`, `:1265`, `:1558`, `:2060` |
| SH-119 | MUST | pass | L1, both languages: `cases/sheet-xlsx/conditional-format.json` `:1722`, `:1851`; the refused save: `:2181` |
| SH-120 | MUST | pass | L1, both engines: cases/sheet/outline-levels.json:7, :19, :35, :52, :62, :71 |
| SH-121 | MUST | pass | L1, both languages: cases/sheet-xlsx/outline-levels.json:7, :265; cases/xlsx/outline.json:6, :358; cases/xlsx/refusals.json:1013, :1030 |
| SH-122 | MUST | pass | L1, both languages: `cases/sheet/data-bar-icon-set.json` `:7`, `:15`, `:23`, `:30`, `:38`, `:45`, `:53`, `:67`, `:78` |
| SH-123 | MUST | pass | L1, both languages: `cases/sheet/data-bar-icon-set.json` `:86`, `:95`, `:105`; `:131`, `:138` |
| SH-124 | MUST | pass | L1, both languages: `cases/sheet/data-bar-icon-set.json` `:145`, `:153`, `:160`, `:172` (patch: columns and Sheets); `:191` |
| SH-125 | MUST | pass | L2: `sheet/sheet-data-bar-icon-set.test.ts` `:122`, `:130`, `:139`, `:151`, `:166`, `:181`, `:190`, `:218`, `:236`, `:272`; L3: `browser/sheet-conditional-format.spec.mjs` `:136` |
| SH-126 | MUST | pass | L1, both languages: `cases/sheet-xlsx/conditional-format.json` `:2259`, `:2721`, `:2842`; the file layer: `cases/xlsx/read.json` `:2162`, `:2280`, `:2354`, `:2435`, `:2498`, `:2668`; `cases/xlsx/write.json` `:5939`, `:6510`. The round trip is of six of the twenty sets: 3Arrows, 3Flags, 3Stars, 3TrafficLights1, 4Rating and 5Boxes |
| SH-130 | MUST | pass | L1, both engines: `cases/sheet/number-format-codes.json` `:7`, `:14`, `:21` (+7), `:77`, `:84`, `:91`, `:98`, `:105`, `:112`, `:119`, `:126`, `:133`, `:141`, `:148`, `:155`, `:162`, `:162`, `:170`, `:177`, `:177`, `:185`, `:192`, `:199`, `:206`, `:212`, `:218`, `:224`, `:230`, `:236`, `:242`, `:248`, `:254`, `:260`, `:266`, `:272`, `:278`, `:284`, `:290`, `:296`, `:302`, `:308` ; L1, both packages: `cases/sheet-xlsx/number-formats.json` `:9591` |
| SH-131 | MUST | pass | L2: `core/grid-cell-paint.test.ts` `:161` ; L3: `browser/format-cells.spec.mjs` `:100` |
| SH-132 | MUST | pass | L1: `sheet/format-cells-draft.test.ts` `:111`, `:130` ; L2: `sheet/create-sheet.test.ts` `:1520`, `:1566` |
| SH-133 | MUST | pass | L1, both engines: cases/sheet/workbook.json:25, :37 (without quotes, alone, in a 3D Reference, before `#REF!` and in `INDIRECT`); cases/sheet/let.json:490, :496, :502, :508, :514, :520, :526, :532, :538, :544, :550, :556 (`#NAME?`, not refused on entry); both languages: cases/sheet-xlsx/open.json:3794 |
| SH-134 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:7`, `:16`, `:27`, `:34`, `:43`, `:51`, `:65`, `:76`, `:83`, `:291`, `:342` |
| SH-135 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:91`, `:118`, `:131`, `:142`, `:153` |
| SH-136 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:162`, `:176`, `:186`, `:202`, `:218` |
| SH-137 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:234`, `:243`, `:261`, `:272` |
| SH-138 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:279` |
| SH-139 | MUST | pass | L1, both packages: `cases/sheet-xlsx/defined-names.json` `:7`, `:219`, `:317`, `:462`, `:526` ; L1, both packages: `cases/sheet-xlsx/open.json` `:1777`, `:1827`, `:1900` |
| SH-140 | MUST | pass | L1, both packages: `cases/sheet-xlsx/defined-names.json` `:622`, `:820`, `:848` |
| SH-141 | MUST | pass | L1, both engines: `cases/sheet/defined-names.json` `:300`, `:311` |
| SH-142 | MUST | pass | L2: `sheet/create-sheet.test.ts` `:613`, `:631` |
| SH-143 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:7`, `:16`, `:26`, `:38`, `:48`, `:56`, `:67`, `:93`, `:101`, `:109`, `:381` |
| SH-144 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:118`, `:139`, `:147` |
| SH-145 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:155`, `:167` |
| SH-146 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:177`, `:190`, `:203`, `:213`, `:223` |
| SH-147 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:233`, `:246`, `:257`, `:269`, `:278`, `:295`, `:310`, `:322`, `:333` |
| SH-148 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:343`, `:352`, `:364`, `:370` |
| SH-149 | MUST | pass | L1, both engines: `cases/sheet/sheet-tables.json` `:390`, `:398` |
| SH-150 | MUST | pass | L1, both packages: `cases/sheet-xlsx/linked-tables.json` `:378`, `:678` ; L1, both packages: `cases/sheet-xlsx/tables.json` `:7`, `:378`, `:686`, `:1519` |
| SH-151 | MUST | pass | L1, both packages: `cases/sheet-xlsx/open.json` `:2076`, `:2118`, `:2160`, `:2202` ; L1, both packages: `cases/sheet-xlsx/tables.json` `:569`, `:1164`, `:1356` |
| SH-152 | MUST | pass | L1, both packages: `cases/sheet-xlsx/tables.json` `:1853`, `:2125`, `:2226` |
| SH-153 | MUST | pass | L2: `sheet/create-sheet.test.ts` `:649`, `:663`, `:689` |
| SH-154 | MUST | pass | L1, both engines: `cases/sheet/formula-operators.json` `:19`, `:28`, `:35`, `:42`, `:48`, `:54` (+10), `:120` |
| SH-155 | MUST | pass | L1, both engines: `cases/sheet/formula-operators.json` `:126`, `:133`, `:141`, `:150`, `:157` |
| SH-156 | MUST | pass | L1, both engines: `cases/sheet/formula-operators.json` `:163`, `:170`, `:179`, `:186`, `:192`, `:198` |
| SH-157 | MUST | pass | L1, both packages: `cases/sheet-xlsx/formula-syntax.json` `:1600` ; L1, both engines: `cases/sheet/formula-operators.json` `:204`, `:211`, `:218`, `:225` (+3), `:246`, `:260`, `:266`, `:272` |
| SH-158 | MUST | pass | L1, both engines: `cases/sheet/formula-operators.json` `:7`, `:278`, `:287`, `:294` |
| SH-159 | MUST | pass | L1, both packages: `cases/sheet-xlsx/calls.json` `:132`, `:141`, `:150`, `:159`, `:168`, `:177`, `:132`, `:141`, `:150` (+5), `:195` ; L1, both packages: `cases/sheet-xlsx/formula-syntax.json` `:7`, `:585`, `:739`, `:1845` ; L1, both engines: `cases/sheet/implicit-intersection.json` `:6`, `:29`, `:52` (+449), `:10402`, `:10432`, `:10462` (+3), `:10582`, `:10605`, `:10628` (+31), `:11792`, `:11815`, `:11838` (+6), `:11991`, `:12014`, `:12037` (+2) |
| SH-160 | MUST | pass | L1, both languages: `cases/sheet/data-validation.json` `:7`, `:14`, `:26`, `:34`, `:40`, `:48` |
| SH-161 | MUST | pass | L1, both languages: `cases/sheet/data-validation.json` `:57`, `:68` (patch: undo and redo after a judging); `:78`, `:89` |
| SH-162 | MUST | pass | L1, both languages: `cases/sheet/data-validation.json` `:100`, `:111`; L2: `sheet/sheet-data-validation.test.ts` `:169`, `:216`; `:251`; `:407` |
| SH-163 | MUST | pass | L1, both languages: `cases/sheet/data-validation.json` `:123`, `:137`, `:148`, `:163` (patch: that it still judges); L2: `sheet/sheet-data-validation.test.ts` `:262` |
| SH-164 | MUST | pass | L1, both languages: `cases/sheet/data-validation.json` `:174`, `:181` |
| SH-165 | MUST | pass | L2: `sheet/sheet-data-validation.test.ts` `:113`, `:127`, `:154`, `:182`, `:191`; L3: `browser/sheet-data-validation.spec.mjs` `:29` |
| SH-166 | MUST | pass | L2: `sheet/sheet-data-validation.test.ts` `:303`, `:279`; `:323`, `:334`, `:349`, `:359`, `:370`, `:379`; L3: `browser/sheet-data-validation.spec.mjs` `:83` |
| SH-167 | MUST | pass | L2: `sheet/sheet-data-validation.test.ts` `:395`, `:407`, `:424`; `:431`, `:446`; L3: `browser/sheet-data-validation.spec.mjs` `:83` |
| SH-168 | MUST | pass | L2: `sheet/sheet-data-validation.test.ts` `:455`, `:477`, `:489`, `:499`, `:517`, `:539`; L3: `browser/sheet-data-validation.spec.mjs` `:29` |
| SH-169 | MUST | pass | L1, both languages: `cases/sheet-xlsx/data-validation.json` `:7`, `:329`, `:458`, `:559`, `:660`, `:779`; the file layer: `cases/xlsx/read.json` `:2725`, `:2835`, `:2938`, `:2983`; `cases/xlsx/write.json` `:6817`, `:7161`; half a surrogate: `sheet-xlsx/sheet-xlsx.test.ts` `:133`; `ExSheet.Xlsx.Tests/DataValidationSaveTests.cs` `:13` |
| SH-170 | MUST | pass | L1, both languages: `cases/sheet/annotation.json` `:7`, `:25`, `:95`, `:102`; `sheet-engine/annotation.test.ts` `:20`, `:29`, `:39`, `:43`; `ExSheet.Engine.Tests/AnnotationTests.cs` `:16`, `:24`, `:33`, `:44` |
| SH-171 | MUST | pass | L2: `sheet/sheet-annotations.test.ts` `:96`, `:110`, `:122`, `:129`, `:141`; L3 (the pointer): `browser/sheet-comments.spec.mjs` `:115` |
| SH-172 | MUST | pass | L2: `sheet/sheet-annotations.test.ts` `:149`, `:165`, `:181`, `:190`; L3 (Ctrl+Enter): `browser/sheet-comments.spec.mjs` `:23` |
| SH-173 | MUST | pass | L2: `sheet/sheet-annotations.test.ts` `:201`, `:224`, `:245`, `:268`; the author's crossing: `ExSheet.Components/ScriptSheetTests.cs` `:965`; L3: `browser/sheet-comments.spec.mjs` `:23`, `:60`, `:81` |
| SH-174 | MUST | pass | L2: `sheet/sheet-annotations.test.ts` `:284`, `:298`, `:307`, `:320`, `:330`, `:347` |
| SH-175 | MUST | pass | L1, both languages: `cases/sheet-xlsx/annotations.json` `:7`, `:314`, `:438`, `:600`, `:734`; the file layer: `cases/xlsx/read.json` `:3025`, `:3108`, `:3234`, `:3364`, `:3447`, `:3526`, `:3624`; `cases/xlsx/write.json` `:7319`, `:7518`, `:7858`; half a surrogate: `sheet-xlsx/sheet-xlsx.test.ts` `:147`; `ExSheet.Xlsx.Tests/AnnotationSaveTests.cs` `:13` |
| SH-176 | MUST | pass | L1, both languages: `cases/sheet/annotation.json` `:31`, `:43`, `:51`; `:60`, `:70`, `:84`; a Board's sheet: `cases/board/sheet-merge-call.json` `:158`, `:166`, `:174`, `:182`, `:190`; a Sheet Size, in the Script Core alone: `sheet-engine/sheet-size.test.ts` `:137` |
| SH-230 | MUST | pass | L1, both packages: `cases/sheet-xlsx/formula-syntax.json` `:1031`, `:1189`, `:1343` ; L1, both engines: `cases/sheet/implicit-intersection.json` `:11364`, `:11389`, `:11414` (+7), `:11627`, `:11652`, `:11746` (+1), `:11677`, `:11700`, `:11723` |
| SH-231 | MUST | pass | L1, both engines: `cases/sheet/lifted-functions.json` `:12`, `:75`, `:82` (+35), `:524`, `:531`, `:538`, `:555`, `:562`, `:611` ; C#: the thirteen cases recorded from Excel, dotnet/tests/ExSheet.Engine.Tests/ExcelCases, are the expected answers there |
| SH-232 | MUST | pass | L1, both engines: `cases/sheet/lifted-functions.json` `:19`, `:26`, `:33` (+15), `:510`, `:517`, `:618` |
| SH-233 | MUST | pass | L1, both engines: `cases/sheet/lifted-functions.json` `:355`, `:362`, `:369` (+6), `:604` ; L1, both engines: `cases/sheet/spill.json` `:289` |
| SH-234 | MUST | pass | L1, both engines: `cases/sheet/lifted-functions.json` `:285`, `:292`, `:432` (+4), `:569`, `:576`, `:583`, `:590` |
| SH-235 | MUST | pass | L1, both engines: `cases/sheet/lifted-functions.json` `:547` |
| SH-236 | MUST | pass | L1, both packages: `cases/sheet-xlsx/lifted-functions.json` `:7`, `:331`, `:485`, `:681` |
| SH-237 | MUST | pass | L2: `sheet/sheet-unread.test.ts` `:106` ; L1, both packages: `cases/sheet-xlsx/unread-cells.json` `:7`, `:203`, `:489`, `:1252` ; L1, both engines: `cases/sheet/unread-cells.json` `:7`, `:51`, `:126`, `:153` |
| SH-238 | MUST | pass | L1, both engines: `cases/sheet/unread-cells.json` `:190`, `:222` |
| SH-239 | MUST | pass | L1, both packages: `cases/sheet-xlsx/unread-cells.json` `:791`, `:1018` ; L1, both engines: `cases/sheet/unread-cells.json` `:248` |
| SH-240 | MUST | pass | L1, both engines: `cases/sheet/unread-cells.json` `:312`, `:370`, `:407`, `:483` |
| SH-241 | MUST | pass | L1, both packages: `cases/sheet-xlsx/unread-cells.json` `:2817` ; L1, both engines: `cases/sheet/unread-cells.json` `:513` |
| SH-242 | MUST | pass | L1, both engines: `cases/sheet/unread-cells.json` `:578` |
| SH-243 | MUST | pass | L1, both packages: `cases/sheet-xlsx/unread-cells.json` `:1334`, `:1709`, `:1886`, `:2134`, `:2311`, `:2473`, `:2634` |
| SH-244 | MUST | pass | L2: `sheet/sheet-unread.test.ts` `:68`, `:77`, `:88`, `:101` |
| SH-245 | MUST | pass | L1, both packages: `cases/sheet-xlsx/defined-names.json` `:944` ; L1, both packages: `cases/sheet-xlsx/tables.json` `:1675` ; L1, both engines: `cases/sheet/defined-names.json` `:317`, `:329` ; L1, both engines: `cases/sheet/sheet-tables.json` `:78` |
| SH-270 | MUST | pass | L1, both packages: `cases/xlsx/macros.json` `:6`, `:85`, `:151`, `:212`, `:267`, `:328` ; `cases/sheet-xlsx/macros.json` `:7`, `:99`, `:211` ; `cases/xlsx/refusals.json` `:106`, `:146` |
| SH-271 | MUST | pass | L1, both packages: `cases/xlsx/protected.json` `:26`, `:105`, `:142`, `:177`, `:212`, `:247`, `:305`, `:340`, `:629`, `:663`, `:698`, `:788` ; `cases/sheet-xlsx/protected.json` `:55` |
| SH-272 | MUST | pass | L1, both packages: `cases/xlsx/protected.json` `:6`, `:59`, `:82`, `:281`, `:599`, `:846`, `:871`, `:902`, `:962`, `:991`, `:1020`, `:1049`, `:1078`, `:1108`, `:1138`, `:1164`, `:1193`, `:1222`, `:1248`, `:1277`, `:1302`, `:1334`, `:1366`, `:1394`, `:1422`, `:1446`, `:1525`, `:1548` ; `cases/sheet-xlsx/protected.json` `:7` |
| SH-273 | MUST | pass | L1, both packages: `cases/xlsx/protected.json` `:822`, `:846`, `:933`, `:1464`, `:1495` ; `data-xlsx/protected.test.ts` `:56` ; C#: `ExGrid.Data.Xlsx.Tests/ProtectedFileTests.cs` `:64` |
| SH-274 | MUST | pass | L1, both packages: `data-xlsx/protected.test.ts` `:19`, `:37` ; C#: `ExGrid.Data.Xlsx.Tests/ProtectedFileTests.cs` `:24` |
| SH-275 | MUST | pass | L1, both packages: `cases/xlsx/refusals.json` `:1048`, `:1066`, `:1094` |
| SH-210 | MUST | pass | L1: `cases/sheet/row-heights.json` `:7`, `:17`, `:26`, `:33`, `:45`, `:55` |
| SH-211 | MUST | pass | L1: `cases/sheet/row-heights.json` `:64`; L1: `cases/sheet/text-placement.json` `:80` |
| SH-212 | MUST | pass | L1: `cases/sheet/row-heights.json` `:78`; L2: `sheet/sheet-row-heights.test.ts` `:185`, `:298` |
| SH-213 | MUST | pass | L1: `cases/sheet/text-placement.json` `:7`, `:17`, `:27`, `:41`, `:63` |
| SH-214 | MUST | pass | L1: `cases/sheet/text-placement.json` `:94`; L2: `core/grid-cell-layout.test.ts` `:62` |
| SH-215 | MUST | pass | L2: `sheet/sheet-row-heights.test.ts` `:192`, `:213`, `:224`, `:136`, `:146`, `:160`, `:171`, `:248`; L3: `browser/sheet-row-heights.spec.mjs` `:43` |
| SH-216 | MUST | pass | L2: `core/grid-cell-layout.test.ts` `:69`, `:88`, `:108`; L2: `sheet/format-cells-draft.test.ts` `:473`; L2: `sheet/format-cells-panel.test.ts` `:123`; L2: `sheet/create-sheet.test.ts` `:1451`, `:1765`; L2: `sheet-react/sheet-slot-contract.ts` `:219`; L2: `ExSheet.Components/ScriptSheetTests.cs` `:977`; L3: `browser/sheet-row-heights.spec.mjs` `:43`, `:132` |
| SH-217 | MUST | pass | L2: `core/grid-editor-lines.test.ts` `:275`, `:310`, `:355`; L2: `core/grid-reference-outlines.test.ts` `:201`; L2: `sheet/sheet-row-heights.test.ts` `:281`; L3: `browser/sheet-row-heights.spec.mjs` `:84` |
| SH-218 | MUST | pass | L1: `cases/xlsx/read.json` `:3694`, `:3735`; L1: `cases/xlsx/write.json` `:8537`; L1: `cases/sheet-xlsx/row-heights.json` `:7`, `:76`, `:149`, `:248`; L1: `cases/sheet-xlsx/cell-formats.json` `:1202`, `:1480`, `:1619`, `:2187`, `:2331`, `:2475` |
| SH-219 | MUST | pass | L2: `core/grid-overhang.test.ts` `:63`, `:117`, `:111`, `:135`; L2: `sheet/sheet-overhang.test.ts` `:59`, `:70`, `:75`, `:80`, `:96`; L3: `browser/sheet-overhang.spec.mjs` `:47` |
| SH-220 | MUST | pass | L2: `core/grid-overhang.test.ts` `:75`, `:214`, `:229`, `:237`; L3: `browser/sheet-overhang.spec.mjs` `:47`, `:110` |
| SH-221 | MUST | pass | L1: `cases/sheet/text-placement.json` `:103`; L2: `core/grid-overhang.test.ts` `:257`, `:267`; L2: `sheet/sheet-overhang.test.ts` `:107`; L3: `browser/sheet-overhang.spec.mjs` `:89` |
| SH-222 | MUST | pass | L1: `cases/sheet-xlsx/cell-formats.json` `:831`, `:966` |
| SH-223 | MUST | pass | L1: `cases/sheet/cell-fonts.json` `:7`, `:18`, `:27`, `:39`, `:68`, `:87`, `:100`, `:119` |
| SH-224 | MUST | pass | L1: `cases/sheet/cell-fonts.json` `:138`; L2: `sheet/sheet-fonts.test.ts` `:121`, `:139`, `:155`, `:178`, `:215`, `:237`, `:249`, `:269`; L2: `core/grid-font.test.ts` `:306`, `:347`; L3: `browser/sheet-fonts.spec.mjs` `:77`, `:95`, `:136` |
| SH-225 | MUST | pass | L2: `sheet/sheet-fonts.test.ts` `:320`, `:333`, `:384`, `:417`, `:451`; L2: `sheet/create-sheet.test.ts` `:1765`; L2: `sheet-react/sheet-slot-contract.ts` `:280`; L2: `sheet-blazor/bridge.test.ts` `:996`; L2: `ExSheet.Components/ScriptSheetTests.cs` `:986`; L3: `browser/sheet-fonts.spec.mjs` `:136` |
| SH-226 | MUST | pass | L1: `cases/sheet-xlsx/cell-formats.json` `:3212`, `:3340`, `:3722`, `:4106`, `:4373`, `:4770` |
| SH-227 | MUST | pass | L1: `cases/sheet/merged-cells.json` `:7`, `:16`, `:34`, `:45`, `:56`, `:66`, `:86`, `:95`, `:106`, `:141`, `:153`, `:162`, `:327` |
| SH-228 | MUST | pass | L1: `cases/sheet/merged-cells.json` `:179`, `:194`, `:221`, `:233`; L2: `sheet/sheet-merged-cells.test.ts` `:304` |
| SH-229 | MUST | pass | L1: `cases/sheet/merged-cells.json` `:258`, `:282`, `:303`, `:312` |
| SH-250 | MUST | pass | L2: `sheet/sheet-merged-cells.test.ts` `:238`, `:254`, `:265`, `:286`, `:314`, `:326`, `:348`; L2: `sheet-react/sheet-slot-contract.ts` `:251`; L2: `sheet-blazor/bridge.test.ts` `:975`; L3: `browser/sheet-merged-cells.spec.mjs` `:32` |
| SH-251 | MUST | pass | L2: `sheet/sheet-merged-cells.test.ts` `:177`, `:185`, `:200`, `:228`; L2: `core/grid-merged-cells.test.ts` `:157`; L3: `browser/sheet-merged-cells.spec.mjs` `:68` |
| SH-252 | MUST | pass | L2: `sheet/sheet-merged-cells.test.ts` `:403`, `:376`, `:421`, `:440`; L3: `browser/sheet-merged-cells.spec.mjs` `:32` |
| SH-253 | MUST | pass | L2: `sheet/sheet-merged-cells.test.ts` `:484`, `:541`, `:496`, `:516`, `:528` |
| SH-254 | MUST | pass | L2: `sheet/sheet-merged-cells.test.ts` `:562` |
| SH-255 | MUST | pass | L1: `cases/sheet-xlsx/merged-cells.json` `:7`, `:89`, `:211`, `:425`, `:646`; L1: `cases/xlsx/read.json` `:3792`; L1: `cases/xlsx/write.json` `:8891` |
| SH-260 | MUST | pass | L1, both engines: `cases/sheet/cells-written.json` `:6`, `:18`, `:30`; `cases/sheet/clipboard.json` `:148`, `:158`; `cases/sheet/fill.json` `:361`, `:370`, `:379`, `:386` ; L2: `sheet/sheet-too-many-cells.test.ts` `:78`, `:93`, `:104`, `:113` |
| SH-261 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:7`, `:378`, `:871`, `:995` |
| SH-262 | MUST | pass | L1: `cases/sheet/constant-reading.json` `:101`, `:150`, `:217`, `:261`, `:286`, `:369`, `:403`, `:485`, `:605`; `cases/sheet-xlsx/csv.json` `:311` |
| SH-263 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:128`, `:685` |
| SH-264 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:424`, `:506`, `:779`; `cases/data/csv-records.json` `:173`, `:330` |
| SH-265 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:928`; `cases/data/csv-records.json` `:645`, `:632` |
| SH-266 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:1052`, `:1178`, `:1516`, `:1577`, `:1635` |
| SH-267 | MUST | pass | L1: `cases/sheet-xlsx/csv.json` `:1377`, `:568`, `:1178` |
| SH-268 | MUST | pass | L1: `cases/data/csv-records.json` `:6`, `:30`, `:618`; `data/csv-records-cases.test.ts` `:41`; `ExGrid.Data.Tests/Cases/CsvRecordCaseTests.cs` `:71` |
| SH-19 | OBSERVATIONAL | recorded | browser/measure-sheet.spec.mjs:108 'SH-19: completion's keystroke-to-list time … 150 ms'; ExSheet.Engine.Tests/Measurements.cs:39, :47, :55 (Explicit facts: full recalculation, one edit, a row inserted) |
| FD-1 | MUST | pass, accepted as is | cases keys/grid-keys.json:194; core/grid-find.test.ts:133; browser/find.spec.mjs:184, :199, :213 (+5). Not asserted: Ctrl+F inside a Template cell's own control stays the control's |
| FD-2 | MUST | pass | core/grid-find.test.ts:133; browser/find.spec.mjs:472 |
| FD-3 | MUST | pass, accepted as is | browser/find.spec.mjs:44, :251; core/grid-find-slot.test.ts:124. Not asserted: a pointer-down elsewhere closes Find and returns the keyboard |
| FD-4 | MUST | pass, accepted as is | core/grid-find.test.ts:200. Not asserted: visible columns in current order (hidden/moved column); no scope when a single cell is selected (held for Find All only, grid-find-all.test.ts:141) |
| FD-5 | MUST | pass, accepted as is | core/grid-find.test.ts:183; core/grid-find-slot.test.ts:135; browser/find.spec.mjs:135. Not asserted: with a scope the Selection stands |
| FD-6 | MUST | pass | core/grid-find.test.ts:200, :221, :237 (row restated to ADR-0451 section 3 by #540) |
| FD-7 | MUST | pass | cases finding/find.json (12 cases), source/finding.json:7, :29; ExGrid.Tests/Cases/FindCaseTests.cs:25 |
| FD-8 | MUST | pass | core/grid-find.test.ts:154, :183; browser/find.spec.mjs:441, :455 |
| FD-9 | MUST | pass | ExGrid.Tests/GridFindTests.cs:52 The_fetching_source_finds_through_its_delegate, :151 A_source_without_find_says_it_cannot |
| FD-10 | MUST | withdrawn | withdrawn by #540: nothing left to judge |
| FD-11 | MUST | pass, accepted as is | No test; code: `find-and-replace.ts:408` (throws on an answer outside the request), :429 (column left = orderChanged) |
| FD-12 | MUST | pass | core/grid-find-all.test.ts:114; react/find-slot-contract.ts:141 (mui, mantine); ExGrid.MudBlazor.Tests/MudScriptFindPanelTests.cs:41; ExGrid.Tests/GridFindTests.cs:83, :151 |
| FD-13 | MUST | pass | cases finding/find-all.json (14 cases); ExGrid.Tests/Cases/FindCaseTests.cs:46 |
| FD-14 | MUST | pass, accepted as is | core/grid-find-all.test.ts:130, :143, :150 (+2). Not asserted: answer outside the request / too many / too few / out of order throws (code `find-and-replace.ts:1032`) |
| FD-15 | MUST | pass, accepted as is | core/grid-find-all.test.ts:150, :162, :186; browser/find.spec.mjs:524. Not asserted: Enter on a line (find-all-list.ts:137) |
| FD-16 | MUST | pass, accepted as is | core/grid-find-all.test.ts:244, :256, :273. Not asserted: list goes on an option change and after Replace All |
| FD-17 | MUST | pass | sheet/create-sheet.test.ts:1217, :1233; sheet/sheet-find.test.ts:77, :95, :150; pivot/pivot-view.test.ts:4534, :4620 |
| FD-18 | MUST | pass | core/grid-editable-by-row.test.ts:556 |
| FD-19 | MUST | pass | `cases/finding/replace.json` (the six cases named "ADR-0520 §5", Vitest and xUnit `FindCaseTests`); core/grid-editable-by-row.test.ts:583, :606; browser/editable-rows.spec.mjs:109 @blazor |
| PV-1 | MUST | pass | ExGrid.PackageSmoke/check.sh:137, :151, :156, :179 (row restated by #540) |
| PV-2 | MUST | pass | pivot/pivot-view.test.ts:366, :384, :390 (fixed by #540: Row Kinds and the header press). The server report Window clause is the LV rows' known limitation |
| PV-3 | MUST | pass | cases pivot/items.json (55), source-snapshot.json:82, :240; pivot-engine/incremental.test.ts:362; browser/pivot-csv.spec.mjs:261, :294 |
| PV-4 | MUST | pass | cases pivot/aggregation.json (30), source-snapshot.json:282-559 |
| PV-5 | MUST | pass | cases pivot/hidden.json:9, :34, :127; pivot/pivot-view.test.ts:3143 |
| PV-6 | MUST | pass | cases pivot/forms.json (23), columns.json (10), sorting.json (16); ExPivot.Engine.Tests/Cases/PivotReportCaseTests.cs:27 |
| PV-7 | MUST | pass | cases pivot/general.json, general.texts.json, items.json:378-402 (+1); pivot/pivot-view.test.ts:548; browser/pivot-csv.spec.mjs:229, :340, :373 (+1) |
| PV-8 | MUST | pass | cases pivot/layout-edits.json (20); pivot/pivot-view.test.ts:1924, :2031; ExPivot.Engine.Tests PivotLayoutCaseTests.cs:24; what the row gained since 0.6.0: L1: `cases/pivot/layout-edits.json` `:451`, `:564` |
| PV-9 | MUST | pass | pivot-react/pivot-slot-contract.ts:205 (mui, mantine); pivot-blazor/razor-pivot-slots.test.ts; browser/pivot.spec.mjs:143, :154, :167; browser/script-pivot.spec.mjs:78 |
| PV-10 | MUST | pass | browser/pivot.spec.mjs:143, :154, :167 (+5); pivot/pivot-view.test.ts:1475 (row restated by #540) |
| PV-11 | MUST | pass | browser/pivot.spec.mjs:673, :766, :787 (+5); pivot/pivot-view.test.ts:1924, :1981, :2018 (+1) |
| PV-12 | MUST | pass | pivot/pivot-view.test.ts:3789, :3817, :3858; browser/pivot.spec.mjs:953, :973 |
| PV-13 | MUST | pass, accepted as is | pivot/pivot-view.test.ts:583, :647, :663; cases pivot/hidden.json:412, report-source.json:373; browser/pivot.spec.mjs:308, :321; pivot-find.spec.mjs:160. Not asserted: Selection kept across a values-only refresh |
| PV-14 | MUST | pass | pivot/pivot-view.test.ts:4238, :4260, :4272 (+2); cases pivot/hidden.json:106; browser/pivot.spec.mjs:344, :403, :661 (+1) |
| PV-15 | MUST | accepted as is, no test | No count of report-grid updates per Field List interaction, nor of the grid Chrome asked once; Razor render-count tests removed |
| PV-16 | MUST | pass | cases pivot/layout-json.json (23), source-json.json (113); ExPivot.Engine.Tests PivotJsonCaseTests.cs:18 |
| PV-17 | MUST | pass, accepted as is | browser/pivot.spec.mjs:268. Not asserted: a menu open in one pivot is not open in the other |
| PV-18 | MUST | pass, accepted as is | ExPivot.MudBlazor.Tests/WrapperStylesheetTests.cs:43 Every_visual_token..., :58 The_wrapper_sets_no_geometry_token, :62; browser/pivot.spec.mjs:1257, :1290. Not asserted: the expand/collapse glyph is plain markup |
| PV-19 | MUST | pass | browser/pivot-find.spec.mjs:160, pivot-csv.spec.mjs:322; ExPivot.Components/ScriptPivotTests.cs:94; pivot/pivot-view.test.ts:4430 |
| PV-20 | MUST | pass | browser/pivot-db.spec.mjs:109, pivot-risk.spec.mjs:71, grid-live.spec.mjs:293 (+3 spec files: pivot, pivot-csv, pivot-live) |
| PV-21 | OBSERVATIONAL | recorded | browser/measure-pivot.spec.mjs:266, :380, :417, :472, :599; recorded in Step 6 |
| PV-22 | MUST | pass | ExGrid.DemoApi.Tests/PivotSourceTests.cs:85, :98, :129 (+5); ExPivot.Engine.Tests/SnapshotSourceTests.cs |
| PV-23 | MUST | pass | cases pivot/source-questions.json:559, :678, report-source.json:1143; pivot/pivot-view.test.ts:4354 |
| PV-24 | MUST | pass | pivot/pivot-view.test.ts:2392; cases pivot/source-questions.json:939 |
| PV-25 | MUST | pass, accepted as is | pivot/pivot-view.test.ts:1480, :1500. Not asserted: a further change cancels the question in flight (pivot-view.ts:1393) |
| PV-26 | MUST | pass | cases pivot/hidden.json:142, :234; pivot/pivot-view.test.ts:2194, :4456 |
| PV-27 | MUST | pass | pivot-engine/slicing.test.ts:50, :72, :82; ExPivot.Engine.Tests SlicedWorkTests |
| PV-28 | MUST | pass | pivot/pivot-view.test.ts:1466, :3267, :3293 (+1) |
| PV-29 | MUST | pass | cases pivot/source-questions.json:831; pivot/pivot-view.test.ts:1708, :1729, :1738 |
| PV-30 | MUST | pass | pivot/pivot-view.test.ts:1597, :1617, :1873 (+1); browser/pivot.spec.mjs:937, :998, :1051 |
| PV-31 | MUST | pass | cases pivot/orderkeys.json (16); pivot-engine/order-key.test.ts:27, :41; browser/pivot-risk.spec.mjs:71, :87, :109 |
| PV-32 | MUST | pass | cases pivot/dates.json (17); browser/pivot.spec.mjs:1097 |
| PV-33 | MUST | pass | ExPivot.Components/ScriptPivotTests.cs:103; cases pivot/words.tables.json; ExPivot.Engine.Tests/JapaneseWordsTests.cs:16 (fixed by #540: en-GB words under an en-GB UI culture) |
| PV-34 | MUST | pass | pivot-engine/live.test.ts:158 (24 random runs); ExPivot.Engine.Tests LiveDataTests.cs:57 |
| PV-35 | MUST | pass, accepted as is | pivot/pivot-view.test.ts:1122, :1156, :1310; cases pivot/hidden.json:412. Not asserted: the 250 ms default (always passed explicitly); Selection and open menu kept over a values-only redraw; an Item appearing drops the Selection |
| PV-36 | MUST | pass | pivot/pivot-view.test.ts:1273; cases pivot/report-source.json:842; browser/pivot-live.spec.mjs:156, :289 |
| PV-37 | MUST | pass | pivot/pivot-view.test.ts:1199, :1231, :1242; browser/pivot-live.spec.mjs:199 |
| PV-38 | MUST | pass | pivot/pivot-view.test.ts:1120, :1617; pivot-engine/server-live.test.ts:412 |
| PV-39 | MUST | pass | pivot/pivot-view.test.ts:4272, :4299; browser/pivot.spec.mjs:425, :462, :486 (+4) |
| PV-40 | MUST | pass | pivot-engine/slicing.test.ts, sliced-layout.test.ts:102, :230, incremental.test.ts:375 (+1); pivot/pivot-view.test.ts:1480; browser/measure-pivot.spec.mjs:417; a question called off is answered: pivot-blazor/bridge.test.ts:128, :144; ExPivot.Components/ScriptPivotTests.cs:329, :344; browser/pivot.spec.mjs:1243 |
| PV-41 | MUST | pass | browser/pivot.spec.mjs:621, :642, :1128 (+1); pivot/pivot-view.test.ts:4911 |
| PV-42 | MUST | pass, accepted as is | cases pivot/row-keys.json:9, :67; pivot-engine/report-source.test.ts:50; core/grid-actions.test.ts:534, grid-cell-paint.test.ts:256. Not asserted: no pivot-level count of rows painted over a live redraw (holds by composition, report-grid.ts:514) |
| PV-43 | MUST | pass | pivot/pivot-view.test.ts:614; ExPivot.Engine.Tests/RowKeyTests.cs:40 (fixed by #539) |
| PV-45 | MUST | pass, accepted as is | pivot-engine/report-source.test.ts:50; core/grid-cell-paint.test.ts:256. Not asserted: per-redraw paint count over the pivot |
| PV-47 | MUST | withdrawn | withdrawn by #540: nothing left to judge |
| PV-48 | OBSERVATIONAL | not run | its harness measured the report Window path ADR-0370 section 3 ended (the C# report Windows and the Razor ExPivot drawing them); nothing measures the Leaf Aggregate path yet (Step 6) |
| PV-49 | MUST | pass, accepted as is | pivot/pivot-view.test.ts:1199; browser/pivot-live.spec.mjs:199; ExPivot.MudBlazor.Tests/WrapperStylesheetTests.cs:145. Not asserted: Summary answering while stale; refusal's Japanese text and replacement by id; no row painted again |
| PV-50 | MUST | known limitation, carried from 0.2.0 | browser/pivot.spec.mjs:712, :740. Row itself says Escape, Tab and the no-report panel typed while opening are not checked over the Script Core |
| PV-51 | MUST | pass | `tests/cases/pivot/xlsx.json` by `ExPivot.Xlsx.Tests` and `packages/pivot-xlsx`; `check.sh` reads `ExPivot.Xlsx`'s references (PRE-3) |
| PV-52 | MUST | pass | `tests/cases/pivot/xlsx-formats.json`, `xlsx.json`, both runners |
| PV-53 | MUST | pass | `PivotReportXlsxWriterTests`, `packages/pivot-xlsx/test/write-report.test.ts`, the refusals of `xlsx.json` |
| PV-54 | MUST | pass | both runners over `tests/cases/pivot/xlsx*.json` and `tests/cases/xlsx/write.json` |
| PV-55 | MUST | pass | `tests/cases/pivot/label-filters.json`, `layout-json.json`, `layout-edits.json`, `report-source.json`, both runners |
| PV-56 | MUST | pass, accepted as is | The cases of PV-55, `report-source.json` (Show Details). Not asserted: judging again when the source moves between the two answers, and the refusal after three moves (the row's own note of 2026-12-15; the path is `packages/pivot-engine/src/computation/session.ts`). Listed under "For after" |
| PV-57 | MUST | pass | `pivot-view.test.ts` ("ExPivot's Label Filters…"); the Example under Built-in, MudBlazor, Mantine and MUI was looked at in #647's pictures |
| PV-58 | MUST | pass | `tests/cases/pivot/value-filters.json`, `layout-json.json`, `layout-edits.json`, `report-source.json`, both runners |
| PV-59 | MUST | pass | `packages/pivot-engine/test/value-filters.test.ts`, the C# engine's runs of PV-58's cases; Blazor's records handler: ExPivot.Components/ScriptPivotTests.cs:207 |
| PV-60 | MUST | pass | `pivot-view.test.ts` ("ExPivot's Value Filters… and Top 10…"); the Example under the four Chromes was looked at in #647's pictures |
| PV-61 | MUST | pass | L1: `cases/pivot/show-values-as.json` `:160`, `:426`, `:472`, `:702`, `:965`, `:1010`, `:1058`, `:1144`, `:1210`, `:1259`, `:1394`, `:1483` |
| PV-62 | MUST | pass | L1: `cases/pivot/show-values-as.json` `:1697`, `:1718`, `:1762`; L1: `cases/pivot/layout-json.json` `:226`; L1: `pivot-engine/layout.test.ts` `:253`; L1: `pivot-engine/sibling-windows.test.ts` `:96`; C#: `ExPivot.Engine.Tests/HiddenItemAndCubeTests.cs` `:81`, `:93` |
| PV-63 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2403`, `:2444`; L2: `pivot-blazor/razor-pivot-slots.test.ts` `:279`; L3: `browser/pivot-show-values-as.spec.mjs` `:27` |
| PV-64 | MUST | pass, one clause without a test | L2: `pivot/pivot-view.test.ts` `:415`, `:435`, `:484`, `:500`; L1: `cases/pivot/columns.json` `:70`; L3: `browser/pivot-column-items.spec.mjs` `:24`. No test: that Copy with Headers and the `.xlsx` file name a collapsed Item's column by the Item (the engine's column header does, which both read) |
| PV-65 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:511`, `:722`; L3: `browser/pivot-column-items.spec.mjs` `:24` |
| PV-66 | MUST | pass | L1: `cases/pivot/values-position.json` `:9`, `:58`, `:97`, `:172`, `:222`, `:311`, `:350`, `:466`, `:582`, `:646`, `:722` |
| PV-67 | MUST | pass, one clause without a test | L1: `cases/pivot/values-position.json` `:533`, `:562`; L1: `cases/pivot/layout-json.json` `:236`, `:246`, `:251`, `:256`; L1: `pivot-engine/sibling-windows.test.ts` `:111`. No test: that moving Σ Values asks a source the same question |
| PV-68 | MUST | pass | L1: `cases/pivot/layout-edits.json` `:451`, `:564`, `:767`, `:856`; L2: `pivot/pivot-view.test.ts` `:1546`, `:2031`, `:2062`; L3: `browser/pivot-values-position.spec.mjs` `:31` |
| PV-69 | MUST | pass | L1: `cases/pivot/values-position.json` `:431`, `:756`; L2: `pivot/pivot-view.test.ts` `:702`; L3: `browser/pivot-values-position.spec.mjs` `:31` |
| PV-70 | MUST | pass | L1: `cases/pivot/groups.json` `:9`, `:405`; L1: `cases/pivot/layout-json.json` `:260`, `:261`, `:262`, `:269`, `:276`, `:275` |
| PV-71 | MUST | pass | L1: `cases/pivot/groups.json` `:30`, `:84`, `:166`, `:248`, `:481`, `:537`, `:558`, `:567`, `:580`, `:593`, `:629`, `:646`, `:737`, `:776`; L2: `pivot/pivot-view.test.ts` `:2917`, `:2928` |
| PV-72 | MUST | pass | L1: `cases/pivot/group-edits.json` `:9`, `:99`, `:409`; L2: `pivot/pivot-view.test.ts` `:2754`, `:2775`, `:2798`, `:2813`, `:2870`, `:2888`, `:2899`; L2: `pivot-blazor/razor-pivot-slots.test.ts` `:317`; L3: `browser/pivot-group.spec.mjs` `:19` |
| PV-73 | MUST | pass | L1: `cases/pivot/source-groups.json` `:26`, `:362`, `:418`, `:615`; L1: `cases/pivot/source-group-json.json` `:6`; L2: `pivot/pivot-view.test.ts` `:2888`; L2: `pivot-blazor/bridge.test.ts` `:97`; C#: `ExPivot.Components/ScriptPivotTests.cs` `:223` |
| PV-74 | MUST | pass | L1: `cases/board/spec.json` `:253`, `:261`, `:877`; L1: `cases/board/call.json` `:12`; L1: `cases/board/diff.json` `:333`; L1: `board/board-source.test.ts` `:472`; C#: `ExBoard.Tests/BoardSourceTests.cs` `:316` |
| PV-75 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:5361`, `:5379`, `:5400`; L2: `core/grid-pending-commit.test.ts` `:764`; L2: `pivot-mantine/mantine-pivot.test.ts` `:109`; L2: `pivot-mui/mui-pivot.test.ts` `:133`; L3: `browser/pivot-field-list-place.spec.mjs` `:30` |
| PV-76 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:5421`; C#: `ExPivot.Components/ScriptPivotTests.cs` `:589`; L3: `browser/pivot-field-list-place.spec.mjs` `:55` |
| PV-77 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:5444`, `:5456` |
| PV-78 | MUST | pass | L1: `cases/pivot/tallies.json` `:9`, `:16`, `:28`, `:35`, `:74`; L1: `cases/pivot/source-tallies.json` `:9`; C#: `ExPivot.Engine.Tests/LeafAggregateTests.cs` `:54`; C#: `ExPivot.Engine.Tests/SnapshotSourceTests.cs` `:113` |
| PV-79 | MUST | pass | L1: `cases/pivot/source-tally-json.json` `:12`, `:30`, `:78`; L1: `pivot-engine/tally.test.ts` `:80`, `:88`; L1: `pivot-engine/level-answers.test.ts` `:129` |
| PV-80 | MUST | pass | L1: `cases/pivot/source-live-tallies.json` `:9`; L1: `pivot-engine/live.test.ts` `:158`; L1: `pivot-engine/tally.test.ts` `:64`, `:73`; C#: `ExPivot.Engine.Tests/LiveDataTests.cs` `:57` |
| PV-81 | MUST | pass | L1: `cases/pivot/layout-edits.json` `:1314`; L1: `cases/pivot/layout-json.json` `:279`, `:281` |
| PV-82 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:3918`, `:3938`, `:3948`, `:3963` |
| PV-83 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:3909`, `:3990`, `:4010` |
| PV-84 | MUST | pass | L1: `cases/pivot/date-filters.json` `:40`, `:248`, `:146`, `:262`, `:267`, `:292`; L2: `pivot/pivot-view.test.ts` `:3646`, `:3700`, `:3719` |
| PV-85 | MUST | pass | L1: `cases/pivot/date-filters.json` `:277`, `:282`; L1: `cases/pivot/layout-edits.json` `:1624`, `:1625`; L1: `cases/pivot/layout-json.json` `:292`; L2: `pivot/pivot-view.test.ts` `:3737`, `:3771` |
| PV-86 | MUST | pass | L1: `cases/pivot/layout-edits.json` `:1336`; L1: `cases/pivot/group-edits.json` `:618`; L1: `cases/pivot/layout-json.json` `:280`; L1: `cases/pivot/date-filters.json` `:307`; L2: `pivot/pivot-view.test.ts` `:4049`, `:4068`, `:4086` |
| PV-87 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:4103`, `:4190`, `:4198` |
| PV-88 | MUST | pass | L1: `cases/board/spec.json` `:829`, `:861`; L2: `board/bound-board.test.ts` `:260`, `:267`, `:296`, `:311`; L2: `board/board-source.test.ts` `:415`, `:429`; L2: `board/create-board.test.ts` `:526`; C#: `ExBoard.Tests/BoardLinkTests.cs` `:370`, `:430`; C#: `ExBoard.Tests/BoardSourceTests.cs` `:604` |
| PV-89 | MUST | pass | L1: `cases/pivot/source-rows-shown.json` `:20`, `:45`; L2: `board/bound-board.test.ts` `:328`; C#: `ExBoard.Tests/BoardLinkTests.cs` `:448` |
| PV-90 | MUST | pass, one clause without a test | L1: `cases/pivot/layout-json.json` `:293`, `:298`; L1: `cases/pivot/xlsx.json` `:505`; L2: `pivot/pivot-view.test.ts` `:3577`, `:3602`; L2: `pivot-react/pivot-slot-contract.ts` `:230`. No test: that Find and both flavours of Copy give the text (they read the same cell value as the drawn cell does); that no total, sort or Show Details reads it |
| PV-91 | MUST | pass | L1: `cases/pivot/no-data-items.json` `:8`, `:12`, `:13`, `:14`, `:32`, `:31`; L1: `pivot-engine/incremental.test.ts` `:334`; C#: `ExPivot.Engine.Tests/IncrementalOracleTests.cs` `:154`; L2: `pivot/pivot-view.test.ts` `:3617` |
| PV-92 | MUST | pass | L1: `cases/pivot/no-data-items.json` `:21`, `:22`, `:23`, `:26`, `:28` |
| PV-93 | MUST | pass | L1: `cases/pivot/report-files.json` `:10`, `:75`, `:149`, `:820`, `:641` |
| PV-94 | MUST | pass | L1: `cases/pivot/report-files.json` `:363`, `:417`, `:466` |
| PV-95 | MUST | pass | L3: `browser/pivot-export.spec.mjs` `:49`, `:90` |
| PV-96 | MUST | pass | L3: `browser/pivot-export.spec.mjs` `:49`, `:83`, `:90`; C#: `ExPivot.Components/ScriptPivotTests.cs` `:616`, `:632` |
| PV-97 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:3499`, `:3546`, `:3560` |
| PV-98 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:3520`, `:3534`; L2: `pivot-react/pivot-slot-contract.ts` `:281`; L2: `pivot-blazor/razor-pivot-slots.test.ts` `:434` |
| PV-99 | MUST | pass | C#: `ExPivot.Components/ScriptPivotTests.cs` `:673`; L3: `browser/script-pivot.spec.mjs` `:148` |
| PV-100 | MUST | pass | L1: `cases/pivot/custom-aggregations.json` `:8`, `:11`, `:12`, `:15`, `:17` |
| PV-101 | MUST | pass | L1: `cases/pivot/layout-json.json` `:300`, `:306`, `:312` |
| PV-102 | MUST | pass | L1: `pivot-engine/incremental.test.ts` `:308`; L1: `pivot-engine/level-answers.test.ts` `:129`; L1: `pivot-engine/sibling-windows.test.ts` `:107` |
| PV-103 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2300`, `:2323` |
| PV-104 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2337` |
| PV-105 | MUST | pass | C#: `ExPivot.Components/ScriptPivotTests.cs` `:646`; L3: `browser/script-pivot.spec.mjs` `:196` |
| PV-106 | MUST | pass | L1: `cases/pivot/xlsx-pivot-table.json` `:9`, `:172`, `:445`, `:595`; L1: `cases/xlsx/write.json` `:8372` |
| PV-107 | MUST | pass | L1: `cases/pivot/xlsx-pivot-table.json` `:1153`, `:1193`, `:1057`; L1: `pivot-xlsx/write-pivot-table.test.ts` `:51`; C#: `ExPivot.Xlsx.Tests/PivotTableXlsxWriterTests.cs` `:54` |
| PV-108 | MUST | pass | L1: `pivot-xlsx/write-pivot-table.test.ts` `:57`, `:78`; C#: `ExPivot.Xlsx.Tests/PivotTableXlsxWriterTests.cs` `:69`, `:93` |
| PV-109 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:1379`, `:1401`, `:1417`; L2: `pivot-mantine/mantine-pivot.test.ts` `:97`; L2: `pivot-mui/mui-pivot.test.ts` `:121`; C#: `ExPivot.Components/ScriptPivotTests.cs` `:660`; L3: `browser/script-pivot.spec.mjs` `:176` |
| PV-110 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:1429` |
| PV-111 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:1449` |
| PV-112 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2504`, `:2531`; L3: `browser/pivot-header-dropdowns.spec.mjs` `:24`, `:24`, `:78` |
| PV-113 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2549`, `:2569`; L3: `browser/pivot-header-dropdowns.spec.mjs` `:24` |
| PV-114 | MUST | pass | L2: `pivot/pivot-view.test.ts` `:2580`, `:2592` |
| PV-115 | MUST | pass | L1: `cases/pivot/layout-json.json` `:315`, `:325`, `:394` |
| PV-116 | MUST | pass | L1: `cases/pivot/report-source.json` `:2050`, `:2104`, `:2299`; L1: `pivot-engine/sibling-windows.test.ts` `:229` |
| PV-117 | MUST | pass | L2: `pivot/conditional-paint.test.ts` `:69`, `:77`, `:119`; L2: `pivot/pivot-view.test.ts` `:2212`, `:2278`; L2: `pivot-react/pivot-slot-contract.ts` `:247`; L2: `pivot-blazor/razor-pivot-slots.test.ts` `:393`; L3: `browser/pivot-conditional-formats.spec.mjs` `:46`, `:79` |
| DA-1 | MUST | pass | Text widened for `ExPivot.Xlsx` (ADR-0640); PRE-4's `dotnet list reference` and `check.sh`'s `.nuspec` reading (Step 0) show `ExPivot.Xlsx` referencing exactly `ExGrid.Data.Xlsx` and `ExPivot.Engine` |
| DA-2 | MUST | pass | ExGrid.Data.Tests/ImmutabilityTests.cs:14, :45 |
| DA-3 | MUST | pass | ExGrid.Data.Tests/KindTests.cs:12, :51, :92 (+5) |
| DA-4 | MUST | pass | ExGrid.Data.Tests/ObjectTests.cs:13, :58 |
| DA-5 | MUST | pass | ExGrid.Data.Tests/LoadTests.cs:12, :67, CsvLoadTests.cs:67 (+2: DataReaderTests.cs:348, ExGrid.Data.Arrow.Tests/LoadTests.cs:59) |
| DA-6 | MUST | pass | ExGrid.Data.Tests/RefusalTests.cs:12, CsvRefusalTests.cs:19; ExGrid.Data.Arrow.Tests/RefusalTests.cs:15 (+1) |
| DA-7 | MUST | pass | ExGrid.Data.Tests/CsvTests.cs:15, :86, :118 (+3 and the separator/decimal/thousands/culture/date tests) |
| DA-8 | MUST | pass | ExGrid.Data.Tests/CsvEncodingTests.cs:38, :51, :127 (+1) |
| DA-9 | MUST | pass | ExGrid.Data.Tests/CsvSuggestionTests.cs:29, :275 |
| DA-10 | MUST | pass | ExGrid.Data.Tests/DataReaderTests.cs:78, :125, :141 |
| DA-11 | MUST | pass | cases data/change-batch.json (19); ExGrid.Data.Tests/RecordKeyTests.cs:29, ChangeBatchCaseTests.cs:50 |
| DA-12 | MUST | pass | ExGrid.Data.Tests/SharingTests.cs:67 |
| DA-13 | MUST | pass | cases arrow/write.json; ExGrid.Data.Arrow.Tests/RoundTripTests.cs:11, :79, ArrowCaseTests.cs:58 |
| DA-14 | MUST | pass | cases arrow/read-text.json, refusals-types.json |
| DA-15 | MUST | pass | cases arrow/write.json (date32, coarsest timestamp); round trip reads with no codec |
| DA-16 | MUST | pass | ExGrid.PackageSmoke/check.sh:231-236 (ArrowRoundTrip.cs) |
| DA-17 | OBSERVATIONAL | recorded | ExGrid.Data.Tests/MeasureTests.cs:36, :55; ExGrid.Data.Arrow.Tests/MeasureTests.cs:22; browser/measure-pivot.spec.mjs:266, :538, :599 (+1); recorded in Step 6 |
| DA-18 | MUST | pass | closed by #624: C# ExPivot.Components/OneAggregationDefinitionTests.cs:41, :50, :59; the Script Cores: data/one-aggregation-definition.test.ts:36, :42, :51, :57; the shared cases `cases/data/aggregation.json` on both runners (ExGrid.Data.Tests/Cases/AggregationCaseTests.cs:37, data/aggregation-cases.test.ts:43) |
| DA-19 | MUST | pass | L1: `cases/arrow/read-compressed.json` `:6`, `:20`, `:32`, `:44`, `:56`; `data/arrow-compression.test.ts` `:47`; C#: `ExGrid.Data.Arrow.Tests/CompressionTests.cs` `:33`, `:51` |
| DA-20 | MUST | pass | L1: `cases/compression/unpack.json` `:27`, `:48`, `:188`, `:181`, `:104`, `:216`, `:139`, `:97`, `:202`, `:118`, `:237`, `:132`, `:244`; `data/arrow-compression.test.ts` `:28`; C#: `ExGrid.Data.Arrow.Tests/CompressionTests.cs` `:18` |
| DA-21 | MUST | pass | L1: `cases/data/csv-read.json` `:3865`, `:4048`, `:4198`, `:4544`, `:4624`, `:4146`, `:4305`, `:4392`, `:5539`, `:5561`; `cases/data/csv-suggest.json` `:3861`, `:4322` |
| DA-22 | MUST | pass | L1: `cases/data/csv-read.json` `:4721`, `:4824`, `:5113`, `:5164`, `:4949`, `:5308`, `:5431`, `:5485`, `:5512`; `data/csv-file-form.test.ts` `:26`, `:45`; C#: `ExGrid.Data.Tests/CsvFileFormTests.cs` `:40`, `:60` |
| DA-23 | MUST | pass | L1: `cases/data/json-table-read.json` `:6`, `:2031`, `:117`, `:2010`, `:223`, `:419`, `:465`, `:505`, `:932`, `:1101`, `:1134`, `:1232`, `:1422`, `:1486`, `:1561`, `:1612`, `:1750`, `:2997` |
| DA-24 | MUST | pass | L1: `cases/data/json-table-read.json` `:2260`, `:2887`, `:2856`, `:2010`, `:2031`, `:2185`, `:2224`; `data/json-table-load.test.ts` `:80`, `:88`, `:47`; C#: `ExGrid.Data.Tests/JsonTableLoadTests.cs` `:44`, `:66`, `:82`; `ExGrid.Data.Tests/Cases/JsonTableReadCaseTests.cs` `:9`, `:23` |
| DA-25 | MUST | pass | L1: `cases/parquet/parquet-read.json` `:5`, `:7`, `:6`, `:35`, `:38`, `:51`, `:56`, `:32`, `:33`, `:46`, `:47`; `data/parquet-read.test.ts` `:92` |
| DA-26 | MUST | pass | L1: `cases/parquet/parquet-read.json` `:11`, `:18`, `:20`, `:21`, `:28`, `:30`, `:31`, `:88`, `:93`, `:71`, `:68`; `cases/compression/unpack.json` `:265`, `:307`, `:349`; `data/parquet-read.test.ts` `:29`, `:41`, `:61`; C#: `ExGrid.Data.Tests/ParquetLoadTests.cs` `:17`, `:41`, `:67` |
| DA-27 | MUST | pass | L1: `cases/parquet/parquet-read.json` `:97`, `:99`, `:100`, `:70`, `:78`, `:73`; `cases/compression/unpack.json` `:286`, `:328`; `data/parquet-read.test.ts` `:69`; C#: `ExGrid.Data.Tests/ParquetLoadTests.cs` `:83`, `:32` |
| DA-30 | MUST | pass | L1, both packages: `cases/xlsx-snapshot/read.json` `:6`, `:118`, `:181`, `:1056`, `:1273` ; `cases/xlsx-snapshot/refusals.json` `:882`, `:912`, `:951`, `:981`, `:1549`, `:1576` ; `cases/xlsx-snapshot/schemas.json` `:6`, `:23`, `:45`, `:71`, `:98`, `:121`, `:144`, `:172`, `:196`, `:219`, `:242`, `:266`, `:290`, `:314`, `:337` |
| DA-31 | MUST | pass | L1, both packages: `cases/xlsx-snapshot/read.json` `:243`, `:290`, `:338`, `:387`, `:428`, `:492`, `:560`, `:601`, `:658`, `:701`, `:1141`, `:1191`, `:1238` ; `cases/xlsx-snapshot/refusals.json` `:1021`, `:1058`, `:1089`, `:1119`, `:1149`, `:1190`, `:1231`, `:1262`, `:1293`, `:1323`, `:1358`, `:1428`, `:1455`, `:1486`, `:1522` |
| DA-32 | MUST | pass | L1, both packages: `cases/xlsx-snapshot/read.json` `:740`, `:780`, `:829`, `:874`, `:921`, `:960`, `:996`, `:1056`, `:1321` ; `cases/xlsx-snapshot/refusals.json` `:6`, `:36`, `:96`, `:126`, `:160`, `:190`, `:220`, `:250`, `:250`, `:280`, `:310`, `:340`, `:370`, `:400`, `:430`, `:464`, `:498`, `:532`, `:566`, `:600`, `:630`, `:660`, `:690`, `:724`, `:758`, `:792`, `:822` |
| DA-33 | MUST | pass | L1, both packages: `cases/xlsx-snapshot/read.json` `:1366` ; `cases/xlsx-snapshot/refusals.json` `:66`, `:852`, `:1607`, `:1635` ; `data-xlsx/xlsx-snapshot-cases.test.ts` `:33`, `:48` ; C#: `ExGrid.Data.Xlsx.Tests/XlsxSchemaTests.cs` `:11`, `:27`, `:37` |
| SM-1 | MUST | pass | core/grid-summary.test.ts:115 (whole request); cases summary/summary.json:2 (row restated by #540) |
| SM-2 | MUST | pass, accepted as is | core/grid-summary.test.ts:84; browser/selection-summary.spec.mjs:165, :224. Not asserted: an answer under a stale RSV shows nothing |
| SM-3 | MUST | pass | core/grid-summary.test.ts:243, :294; sheet/create-sheet.test.ts:2713 |
| SM-4 | MUST | pass | cases summary.json (million rows); core/grid-summary.test.ts:134; ExGrid.Tests/GridSummaryTests.cs:60; browser/selection-summary.spec.mjs:258 |
| SM-5 | MUST | pass | core/grid-summary.test.ts:236; ExGrid.Tests/GridSummaryTests.cs:91, :114; ExGrid.Components ScriptGridHandleTests.cs:341. `OnSummarize` is refused beside a source that summarises, as the row reads since #557 restated it to the code (the user's decision of 2026-11-07, ADR-0130's note) (`taken-options.ts:607`, ExGrid.Surface.cs:249) |
| SM-6 | MUST | pass | cases summary.json (SM-6); sheet/sheet-summary.test.ts:164; ExGrid.Tests/GridSummaryTests.cs:50, :75 |
| SM-7 | MUST | pass | core/summary.test.ts:72; sheet/sheet-summary.test.ts:52, :58; ExGrid.Tests/GridSummaryTests.cs:124; browser/selection-summary.spec.mjs:100 |
| SM-8 | MUST | pass | ExGrid.DemoApi.Tests/TradeSummaryTests.cs:46 |
| SM-9 | MUST | pass | core/grid-summary.test.ts:67, :147, :332; sheet/sheet-summary.test.ts:70; browser/selection-summary.spec.mjs:44, :64 |
| SM-10 | MUST | pass, accepted as is | No test asserts the absence of a live region; selection-summary.ts sets no aria-live or role |
| SM-11 | MUST | pass | browser/selection-summary.spec.mjs:44, :165, :224 (+1) |
| SM-14 | MUST | pass, accepted as is | core/grid-summary.test.ts:218. Not asserted: switched on again asks; ExSheet/ExPivot carry it to their grid (pivot-view.ts passes showSelectionSummary) |
| SM-12 | MUST | pass, accepted as is | sheet/sheet-summary.test.ts:52, :84, :117 (+3). Not asserted: every cell of a spilled array is summed |
| SM-13 | MUST | pass | cases pivot/report-source.json:730; pivot/pivot-view.test.ts:1024, report-summary.test.ts |
| SM-15 | MUST | pass, accepted as is | core/grid-summary.test.ts:294; sheet/create-sheet.test.ts:2713. Not asserted: with no figure the walk is not made |
| LV-1 | MUST | pass | core/grid-actions.test.ts:534, grid-cell-paint.test.ts:256; react/ex-grid.test.ts:153 |
| LV-2 | MUST | pass | core/grid-distinct-rows.test.ts:65; cases source/live.json:119; core/fetch-live.test.ts:236 (fixed by #539) |
| LV-3 | MUST | pass | cases source/live.json:7-168 |
| LV-4 | MUST | pass | cases source/live.json:239-470, change-highlight.json:196 |
| LV-5 | MUST | pass | core/live-requery-property.test.ts:344, source-boundary.test.ts:262; browser/grid-live-local.spec.mjs:67 |
| LV-6 | MUST | pass | cases source/live.json:486-649; core/source-boundary.test.ts:165, :179, :203 (+1: fetch-live.test.ts:192) |
| LV-7 | MUST | pass | cases source/live.json:674-734; core/source-boundary.test.ts:187; browser/grid-live-local.spec.mjs:67 |
| LV-8 | MUST | pass | core/fetch-live.test.ts:104, :111, :132 (+1); browser/grid-live.spec.mjs:331 |
| LV-9 | MUST | pass | cases change-highlight.json (12); core/fetch-live.test.ts:251-390, source-boundary.test.ts:232 |
| LV-10 | MUST | pass | core/grid-distinct-rows.test.ts:73; core/fetch-live.test.ts:236 (fixed by #539) |
| LV-11 | MUST | pass | core/grid-edit.test.ts:915, :929; browser/write-lands.spec.mjs:92, :119, :141 (+1) |
| LV-12 | MUST | pass | core/grid-actions.test.ts:218, :271, grid-held-row-commands.test.ts:109; browser/write-lands.spec.mjs:157 |
| LV-13 | MUST | pass | core/grid-edit.test.ts:943, grid-actions.test.ts:299; browser/write-lands.spec.mjs:183, :215, :240 (+3) |
| LV-14 | MUST | pass | browser/write-lands.spec.mjs:183; inspection: `pastes.ts` plans a paste onto the Selection as last painted (`kept.held`) and refuses one whose row order moved since, and the key gate in `root-keys.ts` reads a dropped Selection's aim (`aims.dropped`); nothing per cell reaches JavaScript on the way |
| LV-16 | MUST | pass | cases source/live.json:606, :627, :649 |
| LV-17 | MUST | pass | core/grid-edit.test.ts:981; browser/write-lands.spec.mjs:281, :311 |
| LV-18 | MUST | pass | browser/grid-live-local.spec.mjs:37, :67, :96 |
| LV-19 | MUST | pass | core/grid-edit.test.ts:380, grid-pending-commit.test.ts:419 |
| LV-20 | MUST | pass, accepted as is | core/grid-edit.test.ts:743, :760, :777 (+2); browser/write-lands.spec.mjs:429. Not asserted: RowLeftTheWindow commit lands once the key is back; with a Row Key, an order-moved press with its row gone is OrderMoved (`edited-row.ts:73`) |
| LV-21 | MUST | pass | browser/write-lands.spec.mjs:92 |
| LV-22 | MUST | accepted as is, no test | blazor/bridge.test.ts:221 (release protocol only). Weak-reference retention tests removed with Razor; nothing measures retention by the Script Core or the ExPivot report source |
| LV-23 | OBSERVATIONAL | not run | its harness measured the report Window path ADR-0370 section 3 ended (the C# report Windows and the Razor ExPivot drawing them); nothing measures the Leaf Aggregate path yet (Step 6) |
| LV-24 | MUST | known limitation, carried from 0.2.0 | pivot-engine/incremental.test.ts:308; ExPivot.Engine.Tests/IncrementalOracleTests.cs:148. Component and browser clauses not met (DoD note) |
| LV-25 | MUST | known limitation, carried from 0.2.0 | ExPivot.Engine.Tests/ReportProtocolTests.cs:85. Server report Window path removed; rewrite owed |
| LV-26 | MUST | known limitation, carried from 0.2.0 | ExPivot.Engine.Tests/ReportProtocolTests.cs:108, :137; cases pivot/report-source.json:493. Layer 2 not met |
| LV-27 | MUST | known limitation, carried from 0.2.0 | ExPivot.Engine.Tests/WindowChangesDigestTests.cs:42, :132, :160 (+2). Layers 2 and 3 not met |
| LV-28 | MUST | known limitation, carried from 0.2.0 | ExPivot.Engine.Tests/ReportProtocolTests.cs:248, :304; browser/pivot-db.spec.mjs:79 (Leaf Aggregate path). Layer 2 not met |
| LV-29 | MUST | pass | pivot-engine/incremental.test.ts:308, :375; ExPivot.Engine.Tests/IncrementalOracleTests.cs:148 |
| LV-30 | MUST | known limitation, carried from 0.2.0 | pivot-engine/report-source.test.ts:261, :279; ExPivot.Engine.Tests/ReportProtocolTests.cs:171, :384. Layer 2 render counts not met |
| LV-31 | MUST | known limitation, carried from 0.2.0 | Layer 2 and the remote browser scenario not met (DoD note) |
| LV-32 | MUST | pass, accepted as is | core/grid-actions.test.ts:271, grid-marks.test.ts:257, grid-find.test.ts:301 (+4). Not asserted: paste, Delete, Ctrl+D/R, fill handle and fill key refused as SourceChanged (`write-gate.ts:125`, `fill-handle.ts:173`); ExSheet document clause |
| LV-33 | MUST | pass, accepted as is | core/grid-edit.test.ts:517, :636, :1159. Not asserted: replaced-Source variants (typing, composition, nothing selected); a moving key aimed the same way |
| LV-34 | MUST | known limitation, carried from 0.2.0 | ExPivot.Engine.Tests/ReportProtocolTests.cs:504-609 (6). Component and browser clauses not met (DoD note) |
| LV-15 | OBSERVATIONAL | recorded | browser/measure-live.spec.mjs:93; recorded in Step 6 |
| CH-1 | MUST | pass | chart/chart-dom.test.ts:457; what the row gained since 0.6.0: L2: `chart/chart-dom.test.ts` `:457`; `chart/chart-followed.test.ts` `:66` |
| CH-2 | MUST | pass | chart/chart-dom.test.ts:911; browser/chart.spec.mjs:54; what the row gained since 0.6.0: L1: `cases/chart/amounts.json` `:956`; `cases/chart/walks.json` `:1593`; L2: `chart/chart-dom.test.ts` `:911` |
| CH-3 | MUST | pass, accepted as is | chart/chart-dom.test.ts:347. Not asserted: the 10^3 / 10^5 sizes (test compares 10 and 10,000 points) |
| CH-4 | MUST | pass | chart/chart-dom.test.ts:457, :825; browser/chart.spec.mjs:31 |
| CH-5 | MUST | pass | cases chart/scene.json:937, :958; chart/chart-dom.test.ts:1017; browser/chart.spec.mjs:111 |
| CH-6 | MUST | pass | cases chart/appearance.json:370, :778 |
| CH-7 | MUST | pass | cases chart/surface.json:135, :171, surface-mesh.json:135; chart/surface-dom.test.ts:117; browser/surface.spec.mjs:30 |
| CH-8 | MUST | pass | cases chart/summary.json:174, csv.json:634; browser/chart.spec.mjs:132 |
| CH-9 | MUST | pass | browser/chart-showcases.spec.mjs:79, :107, :166 (+4) |
| CH-10 | MUST | accepted as is, no test | browser/chart-files.spec.mjs:58, :88 (chrome-150: PNG and 3D surface). Scale 1.25 never run; no check that 2D plot lines lie on Device Pixels |
| CH-11 | MUST | accepted as is, no test | cases chart/appearance.json:1184 (line-style keys only). No forced-colors test for ExChart |
| CH-12 | MUST | pass | chart/chart-dom.test.ts:1870, :1953; browser/chart-files.spec.mjs:27, :35, :58 |
| CH-13 | MUST | pass | ExGrid.PackageSmoke/check.sh:162, :166 |
| CH-14 | SHOULD | pass | spikes/render-bench/results/20261019-chart (3 JSON + summary.txt); predates the TS move |
| CH-15 | MUST | pass | L1: `cases/chart/amounts.json` `:670`, `:819`, `:869`, `:893`, `:1000`, `:1103`, `:220`, `:187`, `:260`, `:326`, `:372` |
| CH-16 | MUST | pass | L1: `cases/chart/amounts.json` `:2412`, `:2893`, `:1054`, `:2542`; L2: `chart/chart-dom.test.ts` `:735` |
| CH-17 | MUST | pass | L1: `cases/chart/amounts.json` `:1602`, `:1679`, `:1756`, `:1867`, `:1941`, `:2008`; `cases/chart/names.json` `:83`, `:160`, `:296`; L3: `browser/chart-amounts.spec.mjs` `:38` |
| CH-18 | MUST | pass | L1: `cases/chart/down.json` `:531`, `:730`, `:882`, `:1961`, `:380`, `:440`, `:13200`, `:13407`, `:13425`, `:13138`; L2: `chart/chart-dom.test.ts` `:1339` |
| CH-19 | MUST | pass | L1: `cases/chart/down.json` `:915`, `:982`, `:1039`, `:1098`, `:1669`, `:1727`; L3: `browser/chart-lying.spec.mjs` `:37`, `:55` |
| CH-20 | MUST | pass | L2: `chart/chart-dom.test.ts` `:1422`, `:1444`, `:1468`; L3: `browser/chart-lying.spec.mjs` `:97` |
| CH-21 | MUST | pass | L1: `cases/chart/walks.json` `:198`, `:320`, `:407`, `:441`, `:2568`, `:2831`, `:639`, `:687`, `:720`; L2: `chart/chart-dom.test.ts` `:766` |
| CH-22 | MUST | pass | L2: `chart/chart-dom.test.ts` `:766`; L3: `browser/chart-walk.spec.mjs` `:32`, `:83` |
| CH-23 | MUST | pass | L1: `cases/chart/walks.json` `:1015`, `:1080`, `:1143`, `:1202` |
| CH-24 | MUST | pass | L1: `cases/pivot/chart.json` `:9`, `:47`, `:79`, `:115`, `:151`, `:224`, `:258`, `:340`, `:579` |
| CH-25 | MUST | pass | L1: `cases/pivot/chart.json` `:9`, `:699`, `:1093`, `:618`, `:646` |
| CH-26 | MUST | pass | L1: `cases/pivot/chart.json` `:831`, `:888`, `:1465` |
| CH-27 | MUST | pass | L1: `pivot-chart/follow-chart.test.ts` `:83`, `:94`, `:133`; C#: `ExPivot.Chart.Tests/PivotChartFollowerTests.cs` `:138`, `:151`, `:195`; L3: `browser/pivot-chart.spec.mjs` `:51` |
| CH-28 | MUST | pass | L1: `pivot-chart/read-chart.test.ts` `:63`, `:75`; C#: `ExPivot.Chart.Tests/PivotChartTests.cs` `:69`, `:84`; L3: `browser/pivot-chart.spec.mjs` `:37` |
| CH-29 | MUST | pass | L1: `cases/chart/walks.json` `:1618`, `:1695`, `:1763`; L2: `chart/chart-dom.test.ts` `:804`; L3: `browser/chart-walk.spec.mjs` `:32` |
| CH-30 | MUST | pass | L1: `cases/chart/groups.json` `:270`, `:404`, `:1971`, `:2644`, `:2688`, `:2705`, `:2737`; L2: `chart/chart-dom.test.ts` `:1364` |
| CH-31 | MUST | pass | L1: `cases/chart/groups.json` `:639`, `:765`, `:1769`, `:2044`, `:2123`; L3: `browser/chart-groups.spec.mjs` `:25` |
| CH-32 | MUST | pass | L1: `cases/chart/tick-writing.json` `:6`, `:95`, `:141`, `:189`, `:384`, `:526`, `:1550`, `:333`, `:803`, `:928` |
| CH-33 | MUST | pass | L1: `cases/chart/spec-split.json` `:6`, `:601`, `:2265`, `:2452`, `:1919`, `:2012`, `:2106` |
| CH-34 | MUST | pass | L1: `cases/chart/forecast.json` `:332`, `:819`, `:863`, `:1047`, `:1117`, `:1154`, `:1172`; `cases/chart/bar-forecast.json` `:6`, `:1045`, `:1272` ; L2: `chart/chart-dom.test.ts` `:351`, `:363` |
| CH-35 | MUST | pass | L1: `cases/chart/point-labels.json` `:523`, `:280`, `:424`, `:536`, `:546` |
| CH-36 | MUST | pass | L1: `cases/chart/reference-lines.json` `:33`, `:60`, `:74`, `:439`, `:536`, `:764`; `cases/chart/spec-reference-lines.json` `:56`, `:263` |
| CH-37 | MUST | pass | L1: `cases/chart/event-marks.json` `:80`, `:117`, `:378`, `:717`, `:1830`, `:1777`, `:1497` |
| CH-38 | MUST | pass | L1: `cases/chart/times.json` `:6`, `:299`, `:319`, `:1309`, `:1463`, `:1875` ; L2: `chart/chart-dom.test.ts` `:1531`, `:1550` |
| CH-39 | MUST | pass | L1: `cases/chart/times.json` `:565`, `:659`, `:816`, `:998` |
| CH-40 | MUST | pass | L1: `cases/chart/bar-labels.json` `:133`, `:258`, `:279`, `:347`, `:487`, `:471` ; L2: `chart/chart-dom.test.ts` `:398` |
| CH-41 | MUST | pass | L2: `chart/chart-dom.test.ts` `:1907`; `chart/surface-dom.test.ts` `:390` ; L3: `browser/chart-files.spec.mjs` `:70` |
| CH-42 | MUST | pass | L1: `cases/chart/intraday-candles.json` `:6`, `:750`, `:1107`, `:1154`, `:1256` |
| CH-43 | MUST | pass | L1: `cases/chart/intraday-candles.json` `:1546`; `cases/chart/price-ranges.json` `:660` |
| CH-44 | MUST | pass | L1: `cases/chart/lone-points.json` `:6`, `:32`, `:84` |
| CH-45 | MUST | pass | L1: `cases/chart/amounts-a-year.json` `:69`, `:6` |
| CH-46 | MUST | pass | L2: `chart/surface-dom.test.ts` `:423` |
| CH-47 | MUST | pass | L1: `cases/chart/spec-groups.json` `:45`, `:135`, `:72`, `:198` |
| CH-48 | MUST | pass | L1: `cases/chart/stacked-areas.json` `:6`, `:156`, `:408`, `:68`, `:85` ; L2: `chart/chart-dom.test.ts` `:1078` |
| CH-49 | MUST | pass | L1: `cases/chart/stacked-areas.json` `:785`, `:818`, `:438` ; L2: `chart/chart-dom.test.ts` `:1103` |
| CH-50 | MUST | pass | L1: `cases/chart/shares.json` `:111`, `:132`, `:164`, `:203`, `:848`, `:905`, `:961` |
| CH-51 | MUST | pass | L1: `cases/chart/round.json` `:6`, `:84`, `:155`, `:194`, `:253`, `:2113`, `:2041`; `cases/chart/spec-round.json` `:17`, `:194` ; L2: `chart/chart-dom.test.ts` `:1123`, `:1136` |
| CH-52 | MUST | pass | L1: `cases/chart/bins.json` `:166`, `:183`, `:221`, `:598`, `:552`, `:20`, `:709`, `:83`, `:96`; `cases/chart/spec-bins.json` `:21`, `:37` ; L2: `chart/chart-dom.test.ts` `:1386` |
| CH-53 | MUST | pass | L1: `cases/chart/ranking.json` `:6`, `:28`, `:33`, `:92`, `:38`, `:112`, `:121`, `:139`, `:152`; `cases/chart/spec-order.json` `:72`, `:444`, `:466`, `:227`, `:245`, `:262` |
| CH-54 | MUST | pass | L1: `cases/chart/spec-no-row.json` `:31`, `:60`, `:112`, `:276`, `:333` |
| CH-55 | MUST | pass | L1: `cases/chart/heat-map.json` `:6`, `:161`, `:180`, `:198`, `:970`, `:994`, `:1661`; `cases/chart/spec-heat-map.json` `:25` ; L2: `chart/chart-dom.test.ts` `:1286` |
| CH-56 | MUST | pass | L1: `cases/chart/distributions.json` `:6`, `:67`, `:778`, `:1722`, `:1822`, `:2259`, `:2275`, `:1172`; `cases/chart/spec-distribution.json` `:31` ; L2: `chart/chart-dom.test.ts` `:1244`, `:1256` |
| CH-57 | MUST | pass | L1: `cases/chart/spans.json` `:6`, `:3209`, `:48`, `:66`, `:3015`, `:2997`, `:307`; `cases/chart/spec-span.json` `:403` ; L2: `chart/chart-dom.test.ts` `:1218` |
| CH-58 | MUST | pass | L1: `cases/chart/targets.json` `:6`, `:35`, `:69`, `:1512`, `:1450`, `:1459`, `:1581`, `:1622`, `:363`; `cases/chart/spec-target.json` `:394`, `:440` ; L2: `chart/chart-dom.test.ts` `:1178` |
| CH-59 | MUST | pass | L2: `chart/chart-dom.test.ts` `:505`, `:540`, `:567`, `:610`, `:619`, `:628`, `:646` ; L3: `browser/chart-reading.spec.mjs` `:12` |
| CH-60 | MUST | pass | L2: `chart/chart-dom.test.ts` `:688`, `:713` ; L3: `browser/chart-reading.spec.mjs` `:65`, `:85` |
| CH-61 | MUST | pass | L1: `chart/selected-points.test.ts` `:118`, `:91` ; L2: `chart/chart-dom.test.ts` `:2142`, `:2178`, `:2267`, `:2279`, `:2301`, `:2328`, `:2340`; `chart-blazor/bridge.test.ts` `:883`, `:1077` ; C#: `ExChart.Components/ScriptChartTests.cs` `:264`, `:354`; `ExChart.Components/ScriptChartChromeTests.cs` `:247` ; L3: `browser/chart-select.spec.mjs` `:21`, `:52` |
| CH-62 | MUST | pass | L2: `chart/chart-dom.test.ts` `:2199`, `:2245`, `:2216`, `:2301`, `:2225` ; L3: `browser/chart-select.spec.mjs` `:21` |
| CH-63 | MUST | pass | L1: `cases/chart/spec-rows.json` `:170`, `:434`, `:511`, `:854`, `:786`; `cases/chart/appearance.json` `:1275`; `cases/board/spec.json` `:774`, `:805` ; L2: `board/bound-board.test.ts` `:445`, `:473`, `:484`, `:498`; `board/board-source.test.ts` `:532`; `board/create-board.test.ts` `:549` ; C#: `ExBoard.Tests/BoardLinkTests.cs` `:538` ; L3: `browser/board-click.spec.mjs` `:22` |
| CH-64 | MUST | pass | L2: `chart/chart-dom.test.ts` `:2467`, `:2485`, `:2521`, `:2536`, `:2590`, `:2548`, `:2610`, `:2503`, `:2655`; `chart-blazor/bridge.test.ts` `:1026` ; C#: `ExChart.Components/ScriptChartTests.cs` `:201` ; L3: `browser/chart-open.spec.mjs` `:20`, `:51` |
| CH-65 | MUST | pass | L1: `cases/chart/spec-drill.json` `:112`, `:799`, `:898`, `:1155`, `:1222`, `:513`; `cases/board/diff.json` `:398`, `:417`; `cases/board/call.json` `:146`, `:154` ; L2: `board/bound-board.test.ts` `:375`, `:423`; `board/create-board.test.ts` `:654` ; C#: `ExBoard.Tests/BoardLinkTests.cs` `:474`, `:514` ; L3: `browser/chart-open.spec.mjs` `:70` |
| CH-66 | MUST | pass | L2: `chart/chart-sync.test.ts` `:85`, `:99`, `:138`, `:162`, `:178`, `:111`, `:204`; `chart-blazor/bridge.test.ts` `:1041` ; C#: `ExChart.Components/ScriptChartTests.cs` `:248` ; L3: `browser/chart-sync.spec.mjs` `:26` |
| CH-67 | MUST | pass | L1: `cases/board/spec.json` `:1221`, `:1265`; `cases/board/call.json` `:170` ; L2: `chart/chart-sync.test.ts` `:234`, `:270`, `:308`; `board/create-board.test.ts` `:639` ; L3: `browser/chart-sync.spec.mjs` `:26` |
| CH-68 | MUST | pass | L1: `chart/zoom.test.ts` `:35`, `:43`, `:53`, `:98`, `:116`, `:126`, `:142` ; L2: `chart/chart-zoom.test.ts` `:112`, `:160`, `:183`, `:261`, `:274`, `:330`, `:390`, `:428`, `:515`; `chart-blazor/bridge.test.ts` `:973` ; C#: `ExChart.Components/ScriptChartTests.cs` `:179` ; L3: `browser/chart-zoom.spec.mjs` `:27`, `:61`; L2: `chart/chart-zoom.test.ts` `:460`, `:473` |
| CH-69 | MUST | pass | L2: `chart/chart-zoom.test.ts` `:148`, `:203`, `:226`, `:235`, `:378`, `:489` ; L3: `browser/chart-zoom.spec.mjs` `:114` |
| CH-70 | MUST | pass | L1: `cases/chart/periods.json` `:6`, `:36`, `:141`, `:234`, `:249` ; L2: `chart/chart-periods.test.ts` `:79`, `:95`, `:111`, `:118`, `:155`, `:166`, `:180`, `:198`; `chart-react/chart-slot-contract.ts` `:132`; `chart-blazor/bridge.test.ts` `:926` ; L3: `browser/chart-periods.spec.mjs` `:11` |
| CH-71 | MUST | pass | L1: `cases/chart/spec-periods.json` `:80`, `:196`, `:420`, `:472`; `cases/board/spec.json` `:1409`; `cases/board/diff.json` `:434`, `:448`, `:455`; `cases/board/call.json` `:182` ; L2: `board/board-source.test.ts` `:607` ; C#: `ExBoard.Tests/BoardSourceTests.cs` `:465`; `ExChart.Components/ScriptChartTests.cs` `:1316` ; L3: `browser/chart-periods.spec.mjs` `:48` |
| CH-72 | MUST | pass | L1: `cases/chart/navigator.json` `:171`, `:197`; `chart/zoom.test.ts` `:209` ; L2: `chart/chart-navigator.test.ts` `:102`, `:135`, `:147`, `:157`, `:189`, `:207`, `:241`, `:253`, `:283`, `:315` ; L3: `browser/chart-navigator.spec.mjs` `:22`, `:102` |
| CH-73 | MUST | pass | L1: `cases/chart/navigator.json` `:54`, `:146`, `:225` ; L2: `chart/chart-navigator.test.ts` `:328`, `:383`; `chart-blazor/bridge.test.ts` `:946` ; C#: `ExChart.Components/ScriptChartTests.cs` `:1290` ; L3: `browser/chart-navigator.spec.mjs` `:61`, `:79`; L2: `chart/chart-navigator.test.ts` `:348`; L3: `browser/chart-navigator.spec.mjs` `:61` |
| CH-74 | MUST | pass | L2: `chart/chart-followed.test.ts` `:66`, `:80`, `:103`, `:132`, `:145`, `:161`, `:183`, `:229`; `chart-blazor/bridge.test.ts` `:1011` ; C#: `ExChart.Components/ScriptChartTests.cs` `:228` ; L3: `browser/chart-followed.spec.mjs` `:29`, `:89` |
| CH-75 | MUST | pass | L1: `chart/crosshair.test.ts` `:36`, `:46`, `:84`, `:111`; `cases/chart/crosshair.json` `:54`, `:163`, `:191` ; L2: `chart/chart-crosshair.test.ts` `:53`, `:72`, `:105`; `chart-blazor/bridge.test.ts` `:962` ; L3: `browser/chart-crosshair.spec.mjs` `:47` |
| CH-76 | MUST | pass | L1: `cases/chart/updates.json` `:6`, `:97`, `:294`, `:522`, `:779`, `:1409`; `chart/updates.test.ts` `:54` ; L2: `chart/chart-updates.test.ts` `:78`, `:95`, `:112`, `:121` ; L3: `browser/chart-updates.spec.mjs` `:82` |
| CH-77 | MUST | pass | L2: `chart/chart-updates.test.ts` `:186`, `:202`, `:213`, `:225`, `:263`, `:302`; `chart/zoom.test.ts` `:280` ; L3: `browser/chart-updates.spec.mjs` `:28`, `:47` |
| CH-78 | MUST | pass | L2: `chart-blazor/bridge.test.ts` `:1194`, `:1214`, `:1229` ; C#: `ExChart.Components/ScriptChartUpdateTests.cs` `:56`, `:82`, `:152`, `:173`, `:195`, `:207` ; L3: `browser/chart-updates.spec.mjs` `:117` |
| CH-79 | MUST | pass | L1: `cases/chart/indicators.json` `:7`, `:22`, `:181`, `:257`, `:263`, `:223`; `cases/chart/spec-indicators.json` `:13`, `:26`, `:153` |
| CH-80 | MUST | pass | L1: `cases/chart/panel-heights.json` `:7`, `:73`, `:212`, `:419`, `:535`, `:353`, `:720`, `:841`, `:802` |
| CH-81 | MUST | pass | L1: `chart/sketches.test.ts` `:102`, `:116`, `:158`, `:240`, `:290`, `:301` |
| CH-82 | MUST | pass | L1: `chart/sketches.test.ts` `:173`, `:181`, `:210` |
| CH-83 | MUST | pass | L1: `chart/sketches.test.ts` `:72` ; L2: `chart/chart-sketches.test.ts` `:370`, `:397`, `:407`; `chart-blazor/bridge.test.ts` `:902` ; C#: `ExChart.Components/ScriptChartTests.cs` `:307`, `:326`, `:330` |
| CH-84 | MUST | pass | L2: `chart/chart-sketches.test.ts` `:128`, `:143`, `:174`, `:189`, `:202`, `:214`, `:229` ; L3: `browser/chart-sketches.spec.mjs` `:31`, `:75` |
| CH-85 | MUST | pass | L2: `chart/chart-sketches.test.ts` `:258`, `:281`, `:300`, `:316`, `:357` ; L3: `browser/chart-sketches.spec.mjs` `:31`, `:75` |
| CH-86 | MUST | pass | L1: `cases/chart/price-forms.json` `:7`, `:33`, `:38`, `:48`, `:134`, `:63`, `:73`, `:27`; `cases/chart/spec-forms.json` `:15`, `:144` |
| CH-87 | MUST | pass | L1: `cases/chart/price-forms.json` `:171`, `:177`, `:183`, `:207`, `:231`, `:237`, `:243`, `:249`, `:267` ; L2: `chart/chart-dom.test.ts` `:2045`; `chart-blazor/bridge.test.ts` `:286` |
| CH-88 | MUST | pass | L1: `cases/chart/held-levels.json` `:7`, `:49`, `:55`, `:127`, `:157`, `:103`, `:163`, `:145`, `:37`, `:175`; `chart/selected-points.test.ts` `:63` |
| CH-89 | MUST | pass | L1: `cases/chart/market-depth.json` `:7`, `:12`, `:17`, `:37`, `:62`; `cases/chart/spec-held.json` `:42`, `:68`, `:168` |
| CH-90 | MUST | pass | L1: `cases/chart/axis-breaks.json` `:6`, `:131`, `:389`, `:639`, `:843`, `:1125`, `:2753`, `:1971`, `:2849`, `:2975`, `:3270`; `cases/chart/spec-axis-breaks.json` `:38` |
| CH-91 | MUST | pass | L1: `chart/crosshair.test.ts` `:61` ; L2: `chart/chart-dom.test.ts` `:2690`, `:2707`; `chart-blazor/bridge.test.ts` `:127` ; L3: `browser/chart-breaks.spec.mjs` `:7` |
| CH-92 | MUST | pass | L1: `cases/chart/grouped-dates.json` `:6`, `:229`, `:497`, `:803`, `:5848`, `:6235`, `:6267`, `:6295`; `cases/chart/spec-grouped-dates.json` `:54`, `:107` ; L2: `chart/chart-navigator.test.ts` `:152` |
| CH-93 | MUST | pass | L1: `cases/chart/grouped-dates.json` `:4530`, `:4366`, `:5742`, `:5163`, `:6047`, `:5848` |
| CH-94 | MUST | pass | L1: `cases/chart/outlines.json` `:6`, `:74`, `:153`, `:5624`, `:5692`, `:6064`, `:6312`, `:5850`; `cases/chart/spec-outlines.json` `:55` ; L2: `chart/chart-dom.test.ts` `:1265` |
| CH-95 | MUST | pass | L1: `cases/chart/outlines.json` `:735`, `:832`, `:1167`, `:1091`, `:968`, `:4020` ; L2: `chart/chart-dom.test.ts` `:1265`; `chart/chart-navigator.test.ts` `:89` |
| CH-96 | MUST | pass | L1: `cases/chart/contours.json` `:6`, `:481`, `:1003`, `:1350`, `:1953`; `cases/chart/spec-surface.json` `:1373`; `chart/contours.test.ts` `:29`, `:57`, `:65` ; L2: `chart/surface-dom.test.ts` `:541` |
| CH-97 | MUST | pass | L2: `chart/surface-dom.test.ts` `:452`, `:481`, `:492`, `:510`, `:541`; `chart-blazor/bridge.test.ts` `:474` ; L3: `browser/surface.spec.mjs` `:255` |
| CH-98 | MUST | pass | L1: `cases/chart/profiles.json` `:6`, `:30`, `:48`, `:66`, `:243`, `:194`, `:260`, `:708`, `:842`, `:679`, `:97`, `:275` ; L2: `chart/chart-profiles.test.ts` `:114` |
| CH-99 | MUST | pass | L2: `chart/chart-profiles.test.ts` `:125`, `:142`, `:82`, `:160`, `:189`, `:203`, `:218`, `:229`, `:102`; `chart-blazor/bridge.test.ts` `:274` ; C#: `ExChart.Components/ScriptChartTests.cs` `:892` ; L3: `browser/chart-profiles.spec.mjs` `:31` |
| CH-100 | MUST | pass | L1: `cases/chart/spec-profiles.json` `:29`, `:46`, `:61`, `:88`, `:111`, `:264`, `:269`, `:312`, `:145`, `:179`; `cases/board/call.json` `:176` |
| CH-101 | MUST | pass | L1: `cases/chart/parts.json` `:204`, `:2305`, `:1883`, `:1546`, `:4308`, `:1681`, `:1370`, `:1151`, `:3435`, `:3673`, `:6144`, `:5805` ; L2: `chart/chart-parts.test.ts` `:109`, `:123`, `:231` ; L3: `browser/chart-parts.spec.mjs` `:34` |
| CH-102 | MUST | pass | L1: `cases/chart/parts.json` `:3937`, `:4068`, `:4401`; `cases/board/spec.json` `:1329` ; L2: `chart/chart-parts.test.ts` `:142`, `:193`, `:169`, `:207`, `:176`; `chart/selected-points.test.ts` `:103`; `chart/chart-sketches.test.ts` `:380`; `chart-blazor/bridge.test.ts` `:265` ; C#: `ExChart.Components/ScriptChartTests.cs` `:1015` |
| CH-103 | MUST | pass | L1: `cases/chart/spec-parts.json` `:86`, `:212`, `:315`, `:345`, `:480`, `:679`, `:1347`, `:1704`, `:1634`, `:1235`, `:879`; `cases/board/sight-call.json` `:80` |
| CH-104 | MUST | pass | L1: `cases/chart/flows.json` `:6`, `:174`, `:864`, `:583`, `:1650`, `:1372`, `:1508`, `:1222`, `:2027`, `:2192`, `:4341`, `:4313`, `:4393`, `:4212` ; L2: `chart/chart-flows.test.ts` `:127`, `:141`, `:160` ; L3: `browser/chart-flows.spec.mjs` `:31` |
| CH-105 | MUST | pass | L1: `cases/chart/flows.json` `:2556`, `:2689`; `cases/board/spec.json` `:1337` ; L2: `chart/chart-flows.test.ts` `:188`, `:221`, `:235`, `:203`; `chart/chart-sketches.test.ts` `:380`; `chart-blazor/bridge.test.ts` `:183` ; C#: `ExChart.Components/ScriptChartTests.cs` `:910` |
| CH-106 | MUST | pass | L1: `cases/chart/spec-flows.json` `:124`, `:384`, `:524`, `:225`, `:621`, `:1907`, `:1445`, `:1367`, `:1473`, `:1001`, `:797`, `:875`; `cases/board/sight-call.json` `:87` |
| CH-107 | MUST | pass | L1: `cases/chart/stages.json` `:6`, `:117`, `:401`, `:658`, `:981`, `:1229`, `:1641`, `:1341`, `:1565`, `:1738`, `:4637`, `:4351` ; L2: `chart/chart-stages.test.ts` `:127`, `:230` |
| CH-108 | MUST | pass | L1: `cases/chart/stages.json` `:227`, `:2042`, `:2166`, `:2230`, `:2349` ; L2: `chart/chart-stages.test.ts` `:143` ; L3: `browser/chart-stages.spec.mjs` `:32` |
| CH-109 | MUST | pass | L1: `cases/chart/stages.json` `:2727`, `:2830`; `cases/board/spec.json` `:1345` ; L2: `chart/chart-stages.test.ts` `:161`, `:192`, `:209`, `:179`; `chart/chart-sketches.test.ts` `:380`; `chart-blazor/bridge.test.ts` `:257` ; C#: `ExChart.Components/ScriptChartTests.cs` `:953` |
| CH-110 | MUST | pass | L1: `cases/chart/spec-stages.json` `:106`, `:186`, `:212`, `:736`, `:830`, `:1023`, `:487`; `cases/board/sight-call.json` `:94` |
| CH-111 | MUST | pass | L1: `cases/chart/back-to-back.json` `:347`, `:440`, `:495`, `:584`, `:696`, `:829`, `:867`, `:981`, `:1037`, `:1172`, `:1301`, `:1332`, `:1412`, `:4672`, `:4776`, `:4794`, `:4815`, `:4832`, `:4852` ; L3: `browser/chart-lying.spec.mjs` `:112` |
| CH-112 | MUST | pass | L1: `cases/chart/back-to-back.json` `:942`, `:4727`, `:4870`, `:4933`, `:5023`, `:5099`, `:5176`, `:5260`, `:5341`, `:5419`, `:5500`, `:5576` ; L2: `chart/crosshair.test.ts` `:53`; `chart/sketches.test.ts` `:195` |
| CH-113 | MUST | pass | L1: `cases/chart/spec-back-to-back.json` `:6`, `:98`, `:166`, `:230`, `:299`, `:368`, `:424`, `:479`, `:534`, `:592`, `:646`, `:704`, `:767`; `chart-blazor/bridge.test.ts` `:146`; the text of `draw_board` is compared whole with `packages/board/src/tools/draw-board.json` on both engines: `board/board-tool.test.ts` `:62`; `ExBoard.Tests/BoardToolTests.cs` `:65` |
| CH-114 | MUST | pass | L1: `cases/chart/chord.json` `:6`, `:182`, `:457`, `:643`, `:733`, `:875`, `:1039`, `:1121`, `:1254`, `:1318`, `:1375`, `:1424`, `:1472`, `:1577`, `:1711`, `:1887`, `:1962`, `:3243`, `:3324`, `:3363`, `:3395`, `:3425`, `:3461` ; L2: `chart/chart-flows.test.ts` `:288`, `:323`, `:388` ; L3: `browser/chart-flows.spec.mjs` `:82` |
| CH-115 | MUST | pass | L1: `cases/chart/chord.json` `:2493`, `:2636`, `:2755` ; L2: `chart/chart-flows.test.ts` `:308`, `:347`, `:365`, `:376`; the outline, the paling that does not happen and the click beside everything are the Sankey diagram's code: `:188`, `:203` ; Blazor: `ExChart.Components/ScriptChartTests.cs` `:911`; `chart-blazor/bridge.test.ts` `:183` ; L3: `browser/chart-flows.spec.mjs` `:82` |
| CH-116 | MUST | pass | L1: `cases/chart/spec-chord.json` `:45`, `:122`, `:187`, `:216`, `:269`, `:296`, `:336`; `cases/chart/chord.json` `:2849`, `:2946`, `:3047`, `:3100`, `:3207`; the text of `draw_board` is compared whole with `packages/board/src/tools/draw-board.json` on both engines: `board/board-tool.test.ts` `:62`; `ExBoard.Tests/BoardToolTests.cs` `:65` |
| CH-117 | MUST | pass | L1: `cases/chart/nodes.json` `:11247`, `:11280`, `:11305`, `:11332`, `:11356`, `:11379`, `:11403`, `:11432`, `:11462`, `:11492`, `:11527`, `:11567`, `:11602`, `:11646`, `:11671`, `:11697`, `:11721`, `:11742`, `:11765`, `:11793`, `:11816`, `:11838`, `:11860`, `:11886`, `:11916` ; Blazor: `ExChart.Components/ScriptChartTests.cs` `:995`; `chart-blazor/bridge.test.ts` `:212` |
| CH-118 | MUST | pass | L1: `cases/chart/nodes.json` `:6`, `:599`, `:1164`, `:1496`, `:1910`, `:2141`, `:2318`, `:2905`, `:3053`, `:3346`, `:3509`, `:4430`, `:4806`, `:4961`, `:5029`, `:5272`, `:5349` ; L2: `chart/chart-nodes.test.ts` `:172`, `:190` ; L3: `browser/chart-nodes.spec.mjs` `:51` |
| CH-119 | MUST | pass | L1: `cases/chart/nodes.json` `:5401`, `:6465`, `:7927`, `:5029` ; L2: `chart/chart-nodes.test.ts` `:236` |
| CH-120 | MUST | pass | L1: `cases/chart/nodes.json` `:5681`, `:5970`, `:6121`, `:6311`, `:6465`, `:6634`, `:7517`, `:7636`, `:7927`, `:8165`, `:8281`, `:8397` ; L2: `chart/chart-nodes.test.ts` `:219`, `:257` ; L3: `browser/chart-nodes.spec.mjs` `:70` |
| CH-121 | MUST | pass | L1: `cases/chart/nodes.json` `:8458`, `:8641`, `:8824`, `:8940`, `:9051`, `:9158`, `:9274`, `:9400`, `:9495`, `:9600`, `:9787`, `:9931`, `:10008`, `:10081`, `:10161`, `:10204`, `:10300`, `:10331`, `:10374`, `:10595`, `:10719`, `:10799`, `:10959`, `:11052` ; L2: `chart/chart-nodes.test.ts` `:264`, `:278`, `:293`, `:312`, `:328` ; L3: `browser/chart-nodes.spec.mjs` `:51`, `:70` |
| CH-122 | MUST | pass | L1: `cases/chart/spec-nodes.json` `:1017`, `:1121`, `:1210`, `:1301`, `:1401`, `:1507`, `:1602`, `:1700`, `:1730`, `:1757`, `:1782`, `:1837`, `:1890`, `:1921`, `:1952`, `:1975`, `:1999`, `:2023`, `:2047`, `:2071`, `:2095`, `:2119`, `:2144`, `:2166`, `:2190`, `:2214`, `:2238`, `:2261`, `:2285`, `:2308`, `:2331`, `:2354`, `:2377`, `:2400`, `:2428`, `:2455`, `:2482`, `:2507`, `:2530`, `:2553`; `cases/board/spec.json` `:1377`; `cases/board/sight-call.json` `:129`; the text of `draw_board` is compared whole with `packages/board/src/tools/draw-board.json` on both engines: `board/board-tool.test.ts` `:62`; `ExBoard.Tests/BoardToolTests.cs` `:65` |
| CH-123 | MUST | pass | L1: `cases/chart/gauges.json` `:288`, `:776`, `:870`, `:1243`, `:521`, `:1681`, `:5875`, `:5931`, `:5964`, `:5992`, `:6106`, `:6242`, `:6314`, `:6461`, `:6694`; L2: `chart/chart-gauge.test.ts` `:124` |
| CH-124 | MUST | pass | L1: `cases/chart/gauges.json` `:1068`, `:1319`, `:1147`, `:521`, `:474`, `:3117`, `:627`, `:4518`, `:4616` |
| CH-125 | MUST | pass | L1: `cases/chart/gauges.json` `:401`, `:474`, `:1681`, `:2589`, `:3786`, `:3841`, `:3549`, `:1388`, `:1599`, `:1516`, `:2134`; L2: `chart/chart-gauge.test.ts` `:150`; L3: `browser/chart-gauge.spec.mjs` `:36` |
| CH-126 | MUST | pass | L1: `cases/chart/gauges.json` `:4926`, `:4982`, `:5262`; `cases/board/spec.json` `:1353`; L2: `chart/chart-gauge.test.ts` `:168`, `:195`, `:207` |
| CH-127 | MUST | pass | L1: `cases/chart/spec-gauges.json` `:55`, `:114`, `:140`, `:172`, `:215`, `:606`, `:663`, `:407`, `:431`, `:583`, `:533`, `:557`, `:347`, `:379`; `cases/chart/gauges.json` `:5568`, `:5736`; `cases/board/sight-call.json` `:101`; L2: `ExChart.Components/ScriptChartTests.cs` `:943`; `chart-blazor/bridge.test.ts` `:248` |
| CH-128 | MUST | pass | L1: `cases/chart/polars.json` `:334`, `:543`, `:1545`, `:1828`, `:810`, `:927`, `:1027`, `:4760`, `:4799`, `:4873`, `:5025`, `:5389`, `:5742`, `:5849`, `:5948`; L2: `chart/chart-polar.test.ts` `:129`, `:166` |
| CH-129 | MUST | pass | L1: `cases/chart/polars.json` `:1258`, `:1378`, `:1158`, `:1678`, `:731`, `:3599`, `:1759`; L2: `chart/chart-polar.test.ts` `:149`, `:129` |
| CH-130 | MUST | pass | L1: `cases/chart/polars.json` `:2013`, `:2150`, `:2493`, `:3297`, `:3424`; `cases/board/sight-call.json` `:108`; L2: `chart/chart-polar.test.ts` `:176`; L3: `browser/chart-polar.spec.mjs` `:27` |
| CH-131 | MUST | pass | L1: `cases/chart/polars.json` `:3757`, `:3817`, `:3957`; `cases/board/spec.json` `:1361`; L2: `chart/chart-polar.test.ts` `:190`, `:236`, `:250` |
| CH-132 | MUST | pass | L1: `cases/chart/spec-polars.json` `:90`, `:144`, `:214`, `:262`, `:438`, `:462`, `:486`, `:590`, `:616`, `:650`, `:676`, `:786`, `:299`, `:329`; `cases/chart/polars.json` `:4446`, `:4534`; `cases/board/sight-call.json` `:108`; L2: `ExChart.Components/ScriptChartTests.cs` `:932`; `chart-blazor/bridge.test.ts` `:224` |
| CH-133 | MUST | pass | L1: `cases/chart/maps.json` `:419`, `:523`, `:3361`, `:2257`, `:2668`, `:1618`, `:7436`, `:7566`, `:7715`, `:7864`, `:8256`, `:9978`, `:9189`, `:10927`, `:11251`; L2: `chart/chart-map.test.ts` `:160`, `:175` |
| CH-134 | MUST | pass | L1: `cases/chart/maps.json` `:3173`, `:665`, `:1005`, `:3670`, `:3859`, `:3950`, `:4336`, `:696`, `:856`, `:1156` |
| CH-135 | MUST | pass | L1: `cases/chart/maps.json` `:585`, `:1895`, `:4473`, `:4624`, `:4754`; `cases/board/sight-call.json` `:115`; L2: `chart/chart-map.test.ts` `:195`; L3: `browser/chart-map.spec.mjs` `:35` |
| CH-136 | MUST | pass | L1: `cases/chart/maps.json` `:5491`, `:5550`; `cases/board/spec.json` `:1369`; L2: `chart/chart-map.test.ts` `:226`, `:252`, `:267`, `:302`, `:277`, `:289`; L3: `browser/chart-map.spec.mjs` `:57` |
| CH-137 | MUST | pass | L1: `cases/chart/spec-maps.json` `:175`, `:280`, `:328`, `:386`, `:592`, `:753`, `:784`, `:845`, `:965`, `:995`, `:1025`, `:1179`, `:1636`, `:1600`, `:518`, `:550`; `cases/chart/maps.json` `:5609`; `cases/board/sight-call.json` `:115` |
| CH-138 | MUST | pass | L2: `ExChart.Components/ScriptChartMapTests.cs` `:43`, `:55`; `chart-blazor/bridge.test.ts` `:232`, `:716`, `:732` |
| CH-139 | MUST | pass | L1: `cases/chart/tasks.json` `:200`, `:341`, `:713`, `:2169`, `:947`, `:1242`, `:1772`, `:2006`, `:10773`, `:10926`, `:11027`, `:11196`, `:11401`, `:11477`, `:11553`, `:11710`, `:11767`; L2: `chart/chart-tasks.test.ts` `:137`, `:161` |
| CH-140 | MUST | pass | L1: `cases/chart/tasks.json` `:407`, `:460`, `:5027`, `:5951`, `:6005`, `:6073`, `:6149`, `:6352`, `:6600`; `cases/board/sight-call.json` `:122`; L2: `chart/chart-tasks.test.ts` `:161`; L3: `browser/chart-tasks.spec.mjs` `:35` |
| CH-141 | MUST | pass | L1: `cases/chart/tasks.json` `:7003`, `:7203`, `:7406`, `:7526`, `:8039`, `:9651`, `:9809`, `:8237`, `:8313`, `:9905`; L2: `chart/chart-tasks.test.ts` `:177` |
| CH-142 | MUST | pass | L1: `cases/chart/tasks.json` `:9025`, `:9255`, `:9308`; `cases/board/spec.json` `:1231`; `cases/board/call.json` `:268`; L2: `chart/chart-tasks.test.ts` `:212`, `:229`, `:277`, `:242`, `:259`; L3: `browser/chart-tasks.spec.mjs` `:50` |
| CH-143 | MUST | pass | L1: `cases/chart/spec-tasks.json` `:414`, `:635`, `:773`, `:1226`, `:1276`, `:1387`, `:1412`, `:1606`, `:1630`, `:1727`, `:1959`, `:2013`, `:2038`, `:2190`; `cases/chart/tasks.json` `:10012`, `:10078`, `:10237`; `cases/board/call.json` `:262`, `:276`; L2: `ExChart.Components/ScriptChartTests.cs` `:972`; `chart-blazor/bridge.test.ts` `:195` |
| CH-144 | MUST | pass | L2: `chart/chart-motion.test.ts` `:106`, `:133`, `:168`, `:175`, `:188`, `:195`, `:204`, `:211`, `:308`, `:330`, `:378`, `:401`; L3: `browser/chart-motion.spec.mjs` `:55` |
| CH-145 | MUST | pass | L1: `cases/chart/spec.json` `:1187`; L2: `chart/chart-motion.test.ts` `:302`, `:416`, `:428`, `:211`, `:466`; `board/create-board.test.ts` `:237`; `ExChart.Components/ScriptChartUpdateTests.cs` `:228`, `:239`; `chart-blazor/bridge.test.ts` `:1242`; L3: `browser/chart-motion.spec.mjs` `:75` |
| CH-146 | MUST | pass | L2: `chart/chart-motion.test.ts` `:225`, `:444`; L3: `browser/chart-motion.spec.mjs` `:90` |
| CH-147 | MUST | pass | L1: `cases/chart/spec-heights.json` `:7`, `:8`, `:9`, `:25`, `:26`, `:27`, `:28`, `:29`, `:30`, `:31`, `:32`, `:33`, `:34`, `:35`; L2: `ExChart.Components/ScriptChartTests.cs` `:793`; `chart-blazor/bridge.test.ts` `:116` |
| CH-148 | MUST | pass | L1: `cases/chart/spec-heights.json` `:6`, `:10`, `:11`, `:12`, `:36`, `:13`, `:14`, `:15`, `:16`, `:17`, `:18`, `:19`, `:20`, `:21`, `:22`, `:23`, `:24`, `:37`, `:38`, `:39`, `:40` |
| CH-149 | MUST | pass | L1: `cases/board/spec.json` `:413`, `:421`, `:429`, `:437`, `:445`, `:453`, `:461`, `:469`, `:477`, `:2088`; `cases/board/call.json` `:282`, `:288`, `:294`, `:324`; `chart/spec.test.ts` `:80`, `:92`; `ExChart.Engine.Tests/ChartSpecSurfaceTests.cs` `:48`, `:60`; `ExBoard.Tests/BoardSourceTests.cs` `:361`; `board/board-source.test.ts` `:517`; L2: `board/create-board.test.ts` `:573`, `:583` |
| CH-150 | MUST | pass | L1: `cases/board/call.json` `:282`, `:300`, `:306`, `:312`, `:318`; `cases/chart/spec-surface.json` `:360`; `ExBoard.Tests/BoardLinkTests.cs` `:172`; L2: `board/create-board.test.ts` `:621` |
| CH-151 | MUST | pass | L1: `cases/chart/spec-sketches.json` `:6`, `:7`, `:8`, `:9`, `:10`, `:11`, `:12`, `:13`, `:14`, `:15`, `:16`, `:17`, `:18`, `:19`, `:20`, `:21`, `:22`, `:23`, `:24`, `:25`, `:26`, `:27`, `:28`, `:29`, `:30`, `:31`, `:32`, `:33`, `:34`, `:35`, `:36`, `:37`, `:38`, `:39`, `:40`, `:41`, `:42`, `:43`, `:44` |
| CH-152 | MUST | pass | L1: `cases/board/diff.json` `:731`, `:736`, `:744`, `:752`, `:760`, `:768`, `:776`, `:784`, `:792`, `:800`, `:808`, `:815`, `:824`; `cases/board/call.json` `:332`, `:338`, `:346`, `:354`, `:362`, `:370`, `:378`; `ExBoard.Tests/BoardDiffTests.cs` `:272`, `:279`, `:301`; `board/bound-diff.test.ts` `:213`, `:224`; L2: `board/create-board.test.ts` `:683` |
| CH-153 | MUST | pass | L1: `cases/chart/surface-mesh.json` `:309`, `:377`, `:424`, `:488` / L1: `chart/surface-shape.test.ts` `:17`, `:22`, `:40`, `:73` / L2: `chart/surface-dom.test.ts` `:240` / L3: `browser/surface.spec.mjs` `:216` |
| CH-154 | MUST | pass | L1: `cases/chart/surface.json` `:1389`, `:1465`, `:1541`, `:1616`, `:1685`, `:1760`, `:1836` / L1: `cases/chart/surface-mesh.json` `:704`, `:821`, `:910`, `:1904`, `:1981` / L1: `cases/chart/spec-surface.json` `:1612`, `:1656`, `:1682`, `:1741`, `:1758`, `:1777`, `:1797`, `:1817` / L1: `chart/surface-shape.test.ts` `:47`, `:56` / L2: `chart/surface-dom.test.ts` `:147` / L2: `chart-blazor/bridge.test.ts` `:481` / L2: `ExChart.Components/ScriptChartTests.cs` `:482` |
| CH-155 | MUST | pass | L1: `cases/chart/spec-surface.json` `:1717` / L1: `chart/surface-shape.test.ts` `:62`, `:67` / L2: `chart/surface-dom.test.ts` `:161`, `:168`, `:173` / L2: `chart-blazor/bridge.test.ts` `:481` / L2: `ExChart.Components/ScriptChartTests.cs` `:482` |
| CH-156 | MUST | pass | L1: `cases/chart/surface.json` `:1912`, `:1965` / L1: `cases/chart/surface-mesh.json` `:1226`, `:1303`, `:1372`, `:1422` / L2: `chart/surface-dom.test.ts` `:409` / L2: `chart-blazor/bridge.test.ts` `:481`, `:499` / L2: `ExChart.Components/ScriptChartTests.cs` `:482` |
| CH-157 | MUST | pass | L3: `browser/surface.spec.mjs` `:279` |
| CH-158 | MUST | pass | L1: `cases/chart/surface.json` `:2717`, `:2841`, `:2852`, `:2930`, `:3009`, `:3250`, `:3324`, `:3393`, `:3468`, `:3814` / L1: `cases/chart/surface-mesh.json` `:2154`, `:2241` / L1: `cases/chart/spec-surface.json` `:1837`, `:1875`, `:1924`, `:2109`, `:2126`, `:2146` / L2: `chart/surface-dom.test.ts` `:183`, `:196` / L2: `chart-blazor/bridge.test.ts` `:507` / L2: `ExChart.Components/ScriptChartTests.cs` `:513` |
| CH-159 | MUST | pass | L1: `cases/chart/surface.json` `:3192` / L1: `cases/chart/surface-mesh.json` `:2154`, `:2318`, `:2377` / L1: `cases/chart/spec-surface.json` `:1967`, `:2016`, `:2163`, `:2180` / L2: `chart/surface-dom.test.ts` `:214` / L2: `chart-blazor/bridge.test.ts` `:507` / L2: `ExChart.Components/ScriptChartTests.cs` `:513` |
| CH-160 | MUST | pass | L1: `cases/chart/surface.json` `:3126`, `:3520`, `:3578`, `:3639` / L1: `cases/chart/surface-mesh.json` `:2425` / L1: `cases/chart/spec-surface.json` `:2051`, `:2202`, `:2221`, `:2242`, `:2696` / L2: `chart/surface-dom.test.ts` `:229` / L2: `chart-blazor/bridge.test.ts` `:507` / L2: `ExChart.Components/ScriptChartTests.cs` `:513` |
| CH-161 | MUST | pass | L2: `chart/surface-reads.test.ts` `:78`, `:93`, `:117`, `:132` / L3: `browser/surface.spec.mjs` `:360` |
| CH-162 | MUST | pass | L1: `cases/chart/surface.json` `:3983`, `:4076`, `:4134`, `:4192` / L1: `cases/chart/spec-surface.json` `:2265`, `:2540` / L2: `chart/surface-reads.test.ts` `:146`, `:157`, `:231`, `:243`, `:256` / L2: `ExChart.Components/ScriptChartTests.cs` `:605` |
| CH-163 | MUST | pass | L1: `cases/chart/surface.json` `:3689`, `:3744`, `:3767`, `:3794`, `:3931`, `:3964`, `:4210` / L1: `cases/chart/spec-surface.json` `:2265`, `:2308`, `:2350`, `:2395`, `:2456`, `:2475`, `:2497`, `:2517` / L2: `chart/surface-reads.test.ts` `:165`, `:180`, `:189`, `:201`, `:211`, `:223` / L2: `chart-blazor/bridge.test.ts` `:590` / L2: `chart-react/ex-surface.test.ts` `:34` / L2: `ExChart.Components/ScriptChartTests.cs` `:563`, `:595` / L3: `browser/surface.spec.mjs` `:318` / L3: `browser/script-chart.spec.mjs` `:62` |
| CH-164 | MUST | pass | L2: `chart/surface-reads.test.ts` `:263`, `:293`, `:307`, `:315`, `:326` / L3: `browser/surface.spec.mjs` `:338` |
| CH-165 | MUST | pass | L2: `chart/surface-reads.test.ts` `:338` / L2: `chart-blazor/bridge.test.ts` `:865` / L2: `chart-react/chart-slot-contract.ts` `:169` / L2: `board/create-board.test.ts` `:602` / L2: `board-blazor/slots.test.ts` `:163` / L2: `ExChart.Components/ScriptChartChromeTests.cs` `:91` |
| CH-166 | MUST | pass | L2: `board/create-board.test.ts` `:602` |
| RT-1 | MUST | pass | browser/responsive.spec.mjs:3, responsive-family.spec.mjs:51 (grid, sheet, pivot under Built-in and MudBlazor, both Blazor hosts); real phone: the Docs Site's pages in use on both iPhones (G5, G6) |
| RT-2 | MUST | pass, real devices partial | core/grid-touch.test.ts:139, :156; browser/touch.spec.mjs:15 (tap, no software keyboard, double tap edits) @behaviour; real phone: a double tap opened the edit and Safari's keyboard on an iPhone (G6); a single tap without the keyboard was not recorded on a device |
| RT-3 | MUST | pass | core/grid-touch.test.ts:92, :109 (a candidate that becomes a scroll opens nothing); core/grid-selection-handle.test.ts:232, :255, :271, :283; browser/touch.spec.mjs:38, :94 @behaviour; Server latency: browser/touch-blazor.spec.mjs:22 (150 ms round trip) |
| RT-4 | MUST | pass, real mixed-input device not checked | core/grid-selection-handle.test.ts:87, :105 (touch switches, mouse press restores, first touch on the fill handle only switches). Not checked: a real device with both touch and mouse |
| RT-5 | MUST | pass | core/grid-selection-handle.test.ts:125, :150 (whole columns stay whole); browser/touch.spec.mjs:62 @behaviour |
| RT-6 | MUST | pass | core/grid-touch-fill.test.ts:124, :195 (rows moved before Apply refuse); browser/touch.spec.mjs:271 (Sheet, one Undo step) @behaviour; browser/touch-blazor.spec.mjs:73 (Blazor Sheet, 150 ms) @blazor |
| RT-7 | MUST | pass, real devices partial | core/grid-touch.test.ts:255, :273, :335 (keyboard shrinks the visual viewport, text kept); browser/touch.spec.mjs:142, :162 @behaviour; browser/touch-blazor.spec.mjs:51 (MudBlazor frame) @blazor; real phone, Japanese IME and rotation: the edit dialog stood clear of Safari's keyboard on an iPhone (G6); a Japanese IME and rotation not checked on a device (rotation with an edit open kept the dialog and its text in Chrome's emulation, D2) |
| RT-8 | MUST | pass, real devices partial | browser/touch-blazor.spec.mjs:22 (text typed the moment a double tap lands goes into that edit once, 150 ms round trip; a double tap on a read-only cell opens nothing) @blazor; real Safari keyboard: a double tap opened the edit with Safari's keyboard (G6); text typed the moment it lands not checked on a device; Android's not checked |
| RT-9 | MUST | pass, real devices partial | core/grid-touch-point.test.ts:129, :143, :154, :210; browser/touch.spec.mjs:323, :388 (another grid of the Pointing Scope) @behaviour; real keyboard return and IME: not checked on a device |
| RT-10 | MUST | pass | browser/touch.spec.mjs:424 @behaviour; browser/touch-blazor.spec.mjs:122 (Built-in and MudBlazor Field Lists, both Blazor hosts) @blazor; real phone: not checked on a device (a field dragged by its grip into Rows at 375 px in Chrome's emulation, P2) |
| RT-11 | MUST | pass | core/grid-column-touch.test.ts:89, :150; browser/touch.spec.mjs:214, :235 (a header swipe pans without sorting) @behaviour |
| RT-12 | MUST | pass, real pinch not checked | core/grid-column-touch.test.ts:122; core/grid-touch-fill.test.ts:161; core/grid-selection-handle.test.ts:165, :283; real pinch over content and handles: not checked on a device (a two-finger pinch zoomed the page and kept the Selection in Chrome's emulation, G3) |
| RT-13 | MUST | pass | browser/touch-blazor.spec.mjs:51 (MudBlazor's dialog infrastructure, .NET commits) @blazor; browser/touch.spec.mjs:142, :162 (Built-in frame inside the screen) @behaviour; the frames' place is the grid's own (ADR-0700 section 9, Akira's choice of 2026-12-18) |
| RT-14 | MUST | pass | core/grid-touch.test.ts:290, :304 (Escape closes the completion list first, then cancels writing nothing); core/grid-touch-point.test.ts:154 (stage Cancel) |
| RT-15 | MUST | pass, real devices partial | core/grid-touch.test.ts:228 (a grid destroyed while a frame stands stops hearing the visual viewport), :273 (closing unsubscribes), :335; real keyboard, zoom and rotation: not checked on a device (rotation with an edit open, D2, in Chrome's emulation) |
| RT-16 | MUST | pass | the pointer bridge is the grid root's own listeners (browser/memory.spec.mjs MEM-4's exact list, Step 4); Step 3's PF-1 grep (no cell measured); core/grid-touch.test.ts:92, :139 (a lift's compatibility events stopped); ExPivot's grip drag resolves only registered slots (ADR-0263; browser/touch-blazor.spec.mjs:122) |
| RT-17 | MUST | pass | every other section of this table at X, run with touch in the code (Steps 1 to 5); RT-19's readings below |
| RT-18 | MUST | pass, as a partial delivery named partial | 0.6.0 does not claim mobile support (Akira's choice of 2026-12-21). The real-device record is G5 on an iPhone Duo (iOS 27.3) and on an iPhone 15 Pro (iOS 26.6.2), in Safari: a long press opened the Context Menu, and its Paste, through iOS's Paste callout, wrote another app's text into Quantity on /exgrid/clipboard; and G6 on one of the two (the user did not say which): a double tap on /exgrid/editing opened the edit dialog with Safari's keyboard, the dialog clear of it. The rest of the user's check sheet was not done on a device: by the user's choice of 2026-12-22, G1 to G4, P2 and D2 were run instead in Chrome's emulation of a 375 × 629 iPhone, Built-in and MudBlazor, against the Docs Site published from X, and every one did as the sheet expects; Android Chrome and iPadOS Safari are not checked, and the Release Notes' Known limitations say so. The Docs Site's touch sections and the Change Notes describe the delivery as built |
| RT-19 | OBSERVATIONAL | recorded | verification/2026-12-19-linux/ (measure-touch.spec.mjs:68: a touch pan and a tap beside the wheel and a click, at 0 and 150 ms, on /virtual, Chrome's emulation, Server host); Step 6 below |
| MCP-1 | MUST | pass | `node tools/mcp-package/check.mjs`, `mcp-package.log`: every tool over every group, page, section and a search for every page's title, 2,393 calls in the current revision (9 refused), "the same from both"; the same name, title, version, instructions and tools |
| MCP-2 | MUST | pass | C# ExGrid.Mcp.Tests/CallsTests.cs:26 (each shared call, character for character), ServerTests.cs:68 (the tools as `tools.json` writes them); mcp/calls.test.ts:40, mcp/server.test.ts:36 |
| MCP-3 | MUST | pass | the shared calls `cases/mcp/calls.json` (pages whole, a page over the bound as its lead and outline, sections); C# ExGrid.Docs.Markdown.Tests/DocsBundleTests.cs:50 (every page and every section of the site through the server: none refused, none cut); `mcp-package.log` (every page of the packed text) |
| MCP-4 | MUST | pass | the shared calls (a page, a section, a group that names nothing; a query with no term; an argument not taken, of the wrong kind, missing; a search that matches nothing); C# ExGrid.Mcp.Tests/CallsTests.cs:65, :72; mcp/calls.test.ts:66; mcp/server.test.ts:50; C# ServerTests.cs:91, :107 |
| MCP-5 | MUST | pass | C# ExGrid.Mcp.Tests/ServerTests.cs:118; mcp/server.test.ts:61 (the same call after other calls); `mcp-static.log`: the grep matches nothing |
| MCP-6 | MUST | pass | `mcp-package.log`: the files each package holds, the version each says, that neither declares a dependency, `@ex-grid/mcp`'s imports of Node's own modules only, `ExGrid.Mcp` a tool of package type `McpServer` for `net10.0` whose `.mcp/server.json` names the version |
| MCP-7 | MUST | pass | C# ExGrid.Docs.Markdown.Tests/DocsBundleTests.cs:18 (the cases' bundle is what the tool writes), :30 (the same bytes twice), :36 (every page written is in the bundle whole); the package check under `EXGRID_DOCS_REF`, which the release run sets (Step 4) |
| MCP-8 | MUST | pass | `mcp-package.log`: revision 2026-07-28 (2,393 calls, 9 refused, the same from both) and the handshakes of 2025-06-18 and 2024-11-05 (70 calls each, 8 refused, the same from both) |
| CSP-1 | MUST | pass | L3: `browser/content-security-policy.spec.mjs:125` @behaviour (the policy with `require-trusted-types-for 'script'`; no `securitypolicyviolation`) |
| CSP-2 | MUST | pass | L3: `browser/content-security-policy.spec.mjs:150` @blazor (both Blazor hosts) |
| CSP-3 | MUST | pass | `step3-static.log`: the grep matches nothing |
| EP-1 | MUST | pass | L1: `core/grid-table.test.ts` `:46`, `:54`, `:65`, `:71`, `:79`; C#: `ExGrid.Tests/GridTableTests.cs` `:57`, `:67`, `:76`, `:89` |
| EP-2 | MUST | pass | L1: `core/grid-table.test.ts` `:87`, `:95`, `:108`, `:116`, `:127`; C#: `ExGrid.Tests/GridTableTests.cs` `:97`, `:107`, `:119`, `:128`, `:140` |
| EP-3 | MUST | pass | L1: `data/export-csv-cases.test.ts` `:4`, `:21`, `:29`; `data-xlsx/export-xlsx-cases.test.ts` `:7`, `:28`, `:35`; C#: `ExGrid.Data.Tests/Cases/ExportCsvCaseTests.cs` `:19`; `ExGrid.Data.Xlsx.Tests/Cases/ExportXlsxCaseTests.cs` `:20` |
| EP-4 | MUST | pass | L1: `cases/export/csv.json` `:543`, `:608`, `:6`; `data/export-csv.test.ts` `:22`, `:29`, `:34`; C#: `ExGrid.Data.Tests/ExportCsvTests.cs` `:33`, `:41`, `:48` |
| EP-5 | MUST | pass | L1: `cases/export/csv.json` `:271`, `:184`, `:213`, `:242`, `:399`, `:78`, `:302`; `data/export-csv.test.ts` `:55`; C#: `ExGrid.Data.Tests/ExportCsvTests.cs` `:63` |
| EP-6 | MUST | pass | L1: `cases/export/csv.json` `:673`, `:720`, `:774` |
| EP-7 | MUST | pass | L1: `cases/export/xlsx.json` `:6`, `:91`, `:651`, `:573`, `:235`, `:323`, `:829`, `:409`, `:515`; `data-xlsx/export-xlsx.test.ts` `:42`; C#: `ExGrid.Data.Xlsx.Tests/ExportXlsxTests.cs` `:76` |
| EP-8 | MUST | pass | L1: `cases/export/xlsx.json` `:871`, `:897`; `cases/export/csv.json` `:803`, `:836`; `data-xlsx/export-xlsx.test.ts` `:13`; C#: `ExGrid.Data.Xlsx.Tests/ExportXlsxTests.cs` `:34`, `:59` |
| EP-9 | MUST | pass | L1: `data/export-csv.test.ts` `:78`, `:94`; `data-xlsx/export-xlsx.test.ts` `:63`; `core/grid-table.test.ts` `:148`; C#: `ExGrid.Data.Tests/ExportCsvTests.cs` `:99`, `:113`; `ExGrid.Data.Xlsx.Tests/ExportXlsxTests.cs` `:101`; `ExGrid.Tests/GridTableTests.cs` `:161` |
