# render-bench — a disposable render-cost harness

Built to measure, before the specification was frozen, **how much the shape of the API costs at
render time**. Throw it away once the conclusions are in.

## What it measures

The hypothesis that cost is decided by **the number of cells touched per render**, not by the row
count. The data is already in memory, and **only rendering is measured** (fetching, sorting and
filtering are excluded — [ADR-0001](../../docs/adr/0001-consumer-pushes-the-window-grid-does-not-fetch.md)
puts them on the Consumer side, so the grid never walks every row).

Six modes stack up, isolating **the cost of one design decision each**:

| Mode | What it adds |
|---|---|
| `Direct` | the floor with no abstraction: plain markup, direct field access |
| `Accessor` | a per-column `Func<Row, object>` accessor (boxes every decimal) |
| `AccessorMeta` | a per-cell metadata lookup (a Cell State probe, keyed on (group, metric)) |
| `RowComponent` | the boundary at the row: row is a component, cells stay plain markup |
| `RowComponentTone` | `RowComponent` + a per-cell tone rule: a Consumer delegate on the value answering a closed enum, painted as an interned class ([ADR-0006](../../docs/adr/0006-grid-owns-a-generic-cell-state-vocabulary.md)) |
| `Component` | the boundary at the cell: every cell is a Blazor component |

There is a second benchmark for **painting the selection**: a CSS class per cell versus a single
absolutely positioned overlay, with scrolling held fixed so only the selection moves.

The bar is **16.6 ms** (one frame at 60fps). A median past that is what "sluggish" means.

## Per-cell appearance (`/format`, ticket 44)

A second page, <http://localhost:5199/format>, measures what a Cell Format costs per painted cell
([ADR-0071](../../docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md),
"How it is painted: measured first"). Every mode is built on `RowComponent`: the row is the
memoisation boundary, cells are plain markup, and a row's appearance travels in an immutable object
per row, whose reference is the row's change signal.

| Mode | How the appearance is painted |
|---|---|
| `RowComponent` | nothing: the same row with no Cell Format, the baseline |
| `CellFormatInline` | Font colour, Fill and bold as an inline `style` on each formatted cell, one interned string per format |
| `CellFormatVars` | per-cell custom properties (`--fc`, `--fb`, `--fw`) read by one static rule on every cell |
| `CellFormatClasses` | interned classes, one per distinct format, written into a generated `<style>` |
| `CellFormatSplit` | ADR-0490: `CellFormatClasses` with each format a Split Fill as the product paints one: the Fill as the background colour, and the lower-right half a gradient in a custom property that one static rule puts beneath every cell's ground, read on every cell |
| `BorderLayer` | a layer over the rows: one element per run of the same line along a painted row (bottom edges) or down a painted column (right edges), positioned against the painted slice as the selection overlay is (ADR-0008). Rows know nothing of borders |
| `BorderInCell` | each cell draws its resolved bottom and right edges inside its own box, in place of its gridlines, through interned classes |
| `BorderLayerPerRow` | not one of the ticket's two: `BorderLayer` split into one keyed, memoised strip per painted row, with one segment per right edge. Measured because `BorderLayer` renders every run on every scroll step |
| `BorderInCellExcel` | not one of the ticket's two: each cell paints its own share of Excel's line on its four edges, at the eleventh Windows run's geometry (case 9), as background layers over its Fill. Nothing is painted outside the row, and no cell's box changes size |
| `BorderInCellExcelBox` | the same pixels with no custom property and no per-cell gradient: solid lines are the cell's own borders, the pixel past the gridline (thick, double) and double's inner row are inset shadows, and a dash pattern is a pseudo-element whose rule belongs to the line |
| `BorderInCellHybrid` | ticket 47: `BorderInCellExcel`'s pixels with every solid line on and above the gridline (thin, medium, thick's upper two) as the cell's own bottom or right border, the right padding narrowed by what a wider border takes; background layers only for the dashes, double and the pixel past the gridline. Interned per side, style and colour |
| `BorderInCellExcelFull` | ticket 47: `BorderInCellExcel` with each solid share a gradient over the whole cell whose hard stop falls on the device pixel, in place of a tile one or two device pixels high; the dash patterns stay tiles. What the product draws |
| `BorderInCellExcelFill`, `BorderInCellHybridFill` | ticket 47: the two above with a Fill on every bordered cell, from one interned class per colour, so the background colour and the line layers are painted on the same cells |

Each Font and Fill mode runs over a share of formatted cells (10%, 50%, 100%) and N distinct formats
(1, 16, 256); a formatted cell carries a colour, a background and bold. The border modes run over the
same grid; a formatted cell records the same line on its four sides (Excel's "All Borders"), and an
edge recorded on both sides is resolved to one line before painting, the upper (left) cell's. The
lines cycle through Excel's thirteen styles, so every border mode draws the same edges:

- **The layers** place a line on the gridline's pixel and back a 2- or 3-px line up by one, which is
  Excel's geometry for thin, medium, thick and double (`verification/2026-10-01-windows-excel-11`,
  case 9). The dash patterns are CSS's `dashed` and `dotted`, not Excel's.
- **`BorderInCell`** draws the whole line inside the upper (left) cell, ending on its gridline, with a
  CSS border. Medium is then Excel's; thick and double sit one pixel high; and a 2- or 3-px border
  narrows the cell's content box, which moves its text.
- **`BorderInCellExcelBox`** draws the same pixels from plain declarations, written out in CSS pixels
  per resolution (1 and 1.5): a solid line is the cell's bottom or right border, 1 or 2 px wide, with
  the right padding narrowed so that no text moves; the 1-px part of a thick or double line past the
  gridline, and double's dark row before it, are one inset `box-shadow`, whose combinations are
  classes added to the sheet as they appear; a dash pattern is an absolutely positioned `::after`
  (bottom) or `::before` (right) whose gradient rule is the line's own, and only such a cell is
  positioned. It is the variant built to find out where `BorderInCellExcel`'s cost comes from.
- **`BorderInCellExcel`** has the upper (left) cell paint the gridline's pixel and what lies above
  (left of) it, and the lower (right) cell the pixel below (right of) it, which only thick and double
  have. Each part is a background layer: a solid gradient, two rows for double (the gridline's pixel
  white), or a `repeating-linear-gradient` with Excel's dash lengths (8 on 3 off, and so on). Generated
  classes per side and line (`eb5`, `er5`, `et5`, `el5`) set custom properties, and one static rule
  reads them: four rules per line, never one per combination of four sides. A cell's top edge comes
  from the row above, so a border change can repaint the rows either side of it. The data is random, so at N 16
and above almost no two neighbours share a line: that is the layer's worst case, and N 1 at 100% is
its best (one run per gridline).

Each configuration measures five phases, and **each step records three numbers**:

- **render**: Blazor's render plus the DOM update, as the modes above are measured, stamped in
  `OnAfterRender`;
- **layout**: the style recalculation and layout that render caused, forced synchronously right after
  it (inline styles, custom properties and classes differ mostly here, which the render number cannot
  see);
- **paint**: the next frame's main-thread paint and commit, from its animation frame to the first task
  after it. Rasterisation and compositing run on other threads and are not in it.

*Frame* is their sum. The phases:

| Phase | What changes | What the rows must do |
|---|---|---|
| Fling | scroll by `Rows moved per step` (50) | every painted row is new, so all mount |
| Slow | scroll by one row | exactly the entering row mounts; the rest skip |
| No change | nothing | nothing renders |
| One cell | one cell's format | its row renders; a border also re-resolves the rows either side, and repaints those whose edges changed (at most 2 rows in `BorderInCell`, 3 in the two Excel modes, 0 rows in the layers) |
| Column change | a new format over a whole column (so a generated sheet grows by a rule) | every painted row renders, except in the layers, where no row does |

The *Rows skip* column says whether every expectation held. The model's own work (copying the
format arrays, resolving edges) happens before the clock starts. The modes interleave within each
share and N, so that whatever else the machine is doing lands on every mode alike, and the baseline
runs first and last, so a drift across the run shows. Differences of a millisecond are only worth
reading from a quiet machine: note the load average beside the result.

Run it by hand with **Measure cell format**, or headless:

```sh
nix develop -c dotnet run -c Release --project Bench.Host --urls http://0.0.0.0:5199
"$CHROME" --headless=new --remote-debugging-port=9222 --user-data-dir=/tmp/p about:blank
nix develop .#browser -c node tools/cdp-run.mjs http://127.0.0.1:5199/format 200 3600 50 20 "Measure cell format" save
```

**Measure the hybrid and a Fill with borders (ticket 47)** runs `BorderInCellExcel`,
`BorderInCellHybrid`, `BorderInCellExcelFull` and the two Fill variants beside a `RowComponent` baseline
of their own at six shares and Ns (pass `"Measure the hybrid and a Fill with borders"` as the driver's
button).

**Measure a Split Fill beside a plain one (ADR-0490)** runs `CellFormatSplit` beside `CellFormatClasses`
and a `RowComponent` baseline, interleaved, at 10% N 1, 50% N 16 and 256, and 100% N 1, 16 and 256 (pass
`"Measure a Split Fill beside a plain one (ADR-0490)"` as the driver's button).

*(ADR-0490, 2026-11-08: headless Chromium 153, software rendering, on a 4-core Linux container at a load of about 1;
`results/20261108-013714-623.json`.)* Every configuration's rows skip as they must. The fling's medians, in ms:

| Share, N | Plain frame | Split frame | Plain paint | Split paint |
|---|---|---|---|---|
| 10%, 1 | 26.7 | 26.1 | 6.0 | 5.7 |
| 50%, 16 | 27.8 | 28.4 | 6.6 | 7.2 |
| 50%, 256 | 28.5 | 29.8 | 6.8 | 7.7 |
| 100%, 1 | 27.7 | 28.9 | 6.7 | 7.7 |
| 100%, 16 | 29.0 | 29.2 | 7.5 | 7.7 |
| 100%, 256 | 29.5 | 31.6 | 7.5 | 8.9 |

A Split Fill costs paint and nothing else: render and layout move by 0.4 ms or less, and the column change stays
within the run's noise. The paint grows with the share of cells split, about a millisecond a frame when every cell
is (1.4 ms at N 256, where neighbours rarely share a pair), and does not show at 10%. A first run taken while a build
ran beside it ranked the modes the same. Software rendering inflates paint, so read the ranking, not the figures; a
real browser's are still to be taken.

`CDP_PORT` points the driver at another debugging port. **Measure cell format (quick: 50%, N 16)**
runs one configuration per mode. **Measure borders** runs the border modes only, each share and N
beside a `RowComponent` baseline of its own, to be read as deltas against it (pass `"Measure borders"`
as the driver's button). **Show** puts one configuration on screen, to look at or to scroll by hand
with the frame measurement, and **Show the thirteen line styles** draws one black box of each style
in the chosen border mode, to compare with Excel's pixels.

**The Excel modes at other scales.** Their lengths are device pixels, as Excel's are (`--dp`, set per
resolution in `app.css`; the Box variant writes its lengths out per resolution). At device scale 1
both match the eleventh run's case 9 to the pixel, the dash phase aside (slanted dash-dot is one
pattern on both rows). At 1.5, under headless Chrome's device-scale emulation, neither does:

- `BorderInCellExcel`: the 1-px parts and the dash patterns are crisp and in place, but a 2-px part
  (medium, the upper part of thick and double) comes out about 1.5 device pixels with an antialiased
  row. A background tile of a fractional CSS size does not land on device pixels.
- `BorderInCellExcelBox`: Chrome computes a 0.667px or 1.333px border as `1px`, so every line drawn as
  a border is 1.5 device pixels.

*(Ticket 47, 2026-10-01.)* That was CDP's emulation, which lays the page out in CSS pixels and
scales the result, and the bench's scroller has a 1px border, which puts every cell edge on a half
device pixel at 1.5. Chrome given the scale on its command line (`--force-device-scale-factor=1.5`,
as an OS display scale gives it, and as browser zoom lays out) lays out in device pixels: there
`BorderInCellExcel`, `BorderInCellExcelFull` and `BorderInCellHybrid` all draw case 9's pixels at 1.5,
and the same at 1. Under emulation, on cells whose edges fall on device pixels, a whole-cell gradient
and an inset shadow stay exact, while a tile of a fractional CSS height and a border are blended
over two rows. Windows has not been checked.

## A live tick (`/live`, M1 and M2 of the note on ag-grid's repaint)

Measures what a live update costs when k of 40 painted rows are replaced by new instances, keyed
two ways (the research note `docs/research/ag-grid-rendering-on-data-change.md`, section 8,
candidate 2). Results and the reading of them:
[`verification/2026-10-05-macos-live-update-measure`](https://github.com/exgrid/ex-grid/blob/v0.7.0/verification/2026-10-05-macos-live-update-measure/README.md).

- **`Bench.Live`** holds the components every host below renders: `LiveRow`, ExGrid's row shape in
  miniature (a hand-written `ShouldRender` comparing the row by reference; plain-markup cells with
  ExGridRow's class, style, role, id and aria-colindex), and `LiveGrid`, 40 rows keyed either by
  instance (**A**, ExGrid today) or by the record's Id (**B**). `LiveTicker` makes the ticks: k rows
  replaced, each with 3 (or all, or 0) painted values moved, from a seed, so every host sees the
  same ticks.
- **`/live`** (WebAssembly, this page): A and B on one page, ticked in turn; render, layout and
  paint per tick as `/format` measures them, and a MutationObserver per grid counting what each
  render did to the DOM (an element Blazor builds gets its attributes before it is inserted, so
  those are not seen). The box sets the changed cells per row; `-1` (all) always runs as well.
  ```sh
  nix develop -c dotnet run -c Release --project Bench.Host --urls http://127.0.0.1:5199
  CDP_PORT=9391 nix develop .#browser -c node tools/cdp-run.mjs http://127.0.0.1:5199/live 300 1800 30 3 "Measure live ticks" save
  ```
  (the fourth number is the warm-up ticks, the fifth the changed cells per row).
- **`Bench.BatchCount`** renders `LiveGrid` with a test `Renderer` that captures each
  `RenderBatch` — what Blazor Server serialises — and counts edits, frames and strings, with an
  estimate of the batch's bytes transcribed from `RenderBatchWriter`'s layout; then times the .NET
  render alone, A and B interleaved. `calibrate` renders the real `ExGrid` with the same ticks, and
  `window` times the real grid's pass over a new, large Window instance.
  ```sh
  nix develop -c dotnet run -c Release --project Bench.BatchCount -- out.json 1000 50 1000
  nix develop -c dotnet run -c Release --project Bench.BatchCount -- calibrate out.json 200 20
  nix develop -c dotnet run -c Release --project Bench.BatchCount -- window out.json 45017,451115 30
  ```
- **`Bench.Server`** is the same two grids on Blazor Server, one tick per click, and
  **`tools/cdp-ws.mjs`** reads each tick's `JS.RenderBatch` message off the WebSocket (as Chrome
  reports it, decompressed) and the bytes Kestrel wrote to the circuit's connection during the tick
  (`GET /api/wire`, after per-message compression). A tick is over when one more render batch has
  arrived and one more `OnRenderCompleted` has gone back — no wait on a clock.
  ```sh
  nix develop -c dotnet run -c Release --project Bench.Server            # BENCH_NO_WS_COMPRESSION=1 to turn compression off
  CDP_PORT=9391 nix develop .#browser -c node tools/cdp-ws.mjs http://127.0.0.1:5199/ ws.json 50 5
  ```

## The Settled Mark (`/settled`, ADR-0220)

What the Settled Mark costs, measured before its default was chosen. `Bench.Live/SettledGrid.razor` is
the real ExGrid, 10,000 rows of eight columns with the first editable, on WebAssembly (`Bench.Host`,
`/settled`) and on the circuit (`Bench.Server`, `/settled`). `Bench.Live/wwwroot/settled-bench.js` runs
three phases in the page, reading what the user sees (the Focus the grid names) at animation frames and
never the mark, which only one build has: 40 arrows dispatched in one task; one arrow per frame for 120
frames; and the scroller moved 37 px per frame for 120 frames. On the Server host it also reads the
bytes each burst put on the wire (`/api/wire`). The same files are built twice, here and in a checkout
of `main` without the mark, and `tools/cdp-settled.mjs` drives a browser already listening for CDP:

```sh
nix develop -c dotnet run -c Release --project Bench.Server            # BENCH_PORT=5491
nix develop -c dotnet run -c Release --project Bench.Host --urls http://0.0.0.0:5492
node ../../tests/browser/latency-proxy.mjs 5591 5491 5691       # then POST :5691/?rtt=60
CDP_PORT=9333 node tools/cdp-settled.mjs http://localhost:5491/settled with-server-0ms 7 40 120
```

The results of 2026-10-16 are in `results/20261016-settled/`, with a summary beside each run
(`root-render.txt`, `stamp.txt`); ADR-0220 reads them.

### The Input Order (ADR-0240)

What taking every input to one instance in one order costs, against the same page built from `main`
("What it may cost"). The same `/settled` page, driven by `Bench.Live/wwwroot/input-bench.js`, which
dispatches at machine speed, many inputs in one task, and reads only what the user sees at animation
frames (the Focus, the Cell Editor's text, whether a popover stands), never the Settled Mark: 20
printable keys typed onto the editable column until the editor holds all of them in order, then
Escape; 20 clicks (mousedown, mouseup, click) on cells of different rows and columns until the Focus
names the last; Shift+F10, Escape, ArrowDown ten times in one task until the Focus is ten rows down
with no popover (a key dropped or taken out of order leaves it elsewhere, and the round records the
phase as failed with what it saw); and the Context Menu opened and closed ten times, each waited for.
`tools/cdp-input.mjs` drives it like `cdp-settled.mjs`, and also records every console error and
uncaught exception; `tools/summarize-input.mjs` prints the table:

```sh
CDP_PORT=9333 node tools/cdp-input.mjs http://localhost:5491/settled branch-server-0ms 7   # rounds [chars presses menus]
node tools/summarize-input.mjs results/20261018-input-order/runs
```

The results of 2026-10-18 are in `results/20261018-input-order/` (`summary.txt`).

## ExChart (`/chart`, ADR-0283)

ExChart's measurement (M4) drove the Razor chart, `ExChart.Components.ExChart`, with 1,566 business dates ×
six series in two panels, on WebAssembly and on the circuit: a pointer move until the tooltip named the new
date, a legend entry clicked, a drag across the plot and back, and a redraw of the first series. The Razor
chart was removed with ADR-0370 section 6's step 3, and its page, `chart-bench.js` and `tools/cdp-chart.mjs`
with it; the chart now draws in the browser, through ExChart's Script Core. The results of 2026-10-19 are in
`results/20261019-chart/`, with `summary.txt`. To run the measurement again, check out `2360631` (main before
the removal) and follow this section there.

## The core comparison (`/core`, ADR-0350 section 15)

What ExGrid's move to the Script Core does to speed, measured on the same pages before and after:
ADR-0350 asks for the Script Core's numbers under React and under both Blazor hosts beside today's C#
core, before steps 1 and 2 of its section 7 are called done. The C# core's are taken first, as the
baseline; the Script Core's hosts are added beside them as they come.

Four pages, each a scenario, on WebAssembly (`Bench.Host`) and on the circuit (`Bench.Server`) at
`/core/<scenario>`, components in `Bench.Live`:

| Scenario | What it is | What it asks of a core (ADR-0350's three risks in bold) |
|---|---|---|
| `grid` | the real ExGrid, a Book column and twenty measures (`N2`), read-only, rows 22 px, Viewport 1200×600, over a Window of up to 100,000 rows the page pushes (`CoreGrid.razor`) | **a large Window and a live source crossing into the browser**: a new Window of 1,000, 10,000 and 100,000 rows, all new or one row new; ticks replacing 1, 5 and 25 painted rows, once and once per frame; mount; keys; scroll |
| `template` | the same grid with the last four measures Template Columns, two of markup and two of a component (`CoreTemplateCell.razor`) | **template cells**: the same phases; the cost is the difference from `grid` |
| `sheet` | the real ExSheet, A1 read by 2,000 rows × 10 columns of formulas (`CoreSheet.razor`) | **ExSheet's recalculation crossing over**: A1 typed and entered, until every painted B cell reads it; L1, which nothing reads; scroll |
| `pivot` | the real ExPivot over 20,000 trades, P&L by book and date (about 2,700 rows) across currencies (`CorePivot.razor`) | **ExPivot's redraw crossing over**: one trade amended in a Change Batch, until the first book's P&L reads it; the columns swapped; scroll |

`Bench.Live/wwwroot/core-bench.js` drives them in the page. It reads only what every core writes, the
DOM contract (`role`, `aria-rowindex`, `aria-colindex`, the Focus named by `aria-activedescendant`, the
scroller, `--ex-row-height`), and presses only the page's own controls, so the same script measures any
core. Each input is made at machine speed and timed to what the user sees: a MutationObserver sees
the change land (*dom*) and the animation frame after it is when it is on screen (*frame*). Sustained
phases record the frames' lengths and the lag from the last input until it is painted; a scroll stops
short of the end, so every frame it times moved. The driver exits non-zero when any phase failed. On the Server
host each operation's bytes on the circuit's connection are read too (`/api/wire`).
`tools/cdp-core.mjs` opens each page in a browser already listening for CDP and writes one JSON per
label; `tools/summarize-core.mjs` puts labels side by side:

```sh
nix develop -c dotnet run -c Release --project Bench.Server            # BENCH_PORT=5491
nix develop -c dotnet run -c Release --project Bench.Host --urls http://127.0.0.1:5492
mkdir -p results/core-run
RESULTS_DIR=results/core-run CDP_PORT=9333 node tools/cdp-core.mjs http://127.0.0.1:5491 csharp-server    # [scenarios] [rounds]
RESULTS_DIR=results/core-run CDP_PORT=9333 node tools/cdp-core.mjs http://127.0.0.1:5492 csharp-wasm
node tools/summarize-core.mjs results/core-run/*-csharp-server.json results/core-run/*-csharp-wasm.json
```

`CORE_OPTS` takes JSON for the run's options (`frames`, `tickRepeats`, `edits`, `burst`, `sizes`,
`ticks`). Measure on one machine: the Script Core's numbers are read against a baseline taken where
they are taken, so the baseline is run again there.

**Bench.Host under `dotnet run` serves the build output, whose .NET runtime is configured for
debugging** (`debugLevel: -1` in `_framework/dotnet.*.js`), and the interpreter runs C# about two to
five times slower there than in a publish (`debugLevel: 0`; 2.1 times for `/core/grid`'s push of 1,000
rows, 4.5 times for ExSheet's `Workbook.Do` of A1). It is not what a user downloads. The
WebAssembly figure a decision is read from is a published client's, served as a static host serves
it (found 2026-10-25, `spikes/engine-host/README.md`):

```sh
nix develop -c dotnet publish -c Release Bench.Client -o /tmp/bench-client
node tools/serve-published.mjs /tmp/bench-client/wwwroot 5495     # Brotli, and index.html for the routes
RESULTS_DIR=results/core-run CDP_PORT=9333 node tools/cdp-core.mjs http://127.0.0.1:5495 csharp-wasm-published
```

`tools/cdp-boot.mjs` records the start of a page beside its speed: when it first painted a cell with
text, and every byte the network carried to paint it, a Worker's included, with the cache off
(`node tools/cdp-boot.mjs <base> <label> [scenarios] [rounds]`).

### Where the Script Core plugs in

A host of the Script Core serves the same pages, and nothing in the driver changes:

- **The routes.** `/core/grid` and `/core/template` on the React host; all four on Blazor's adapter
  over the Script Core, on both Blazor hosts. A host without a scenario leaves it out of the driver's
  list (`node tools/cdp-core.mjs <url> script-react grid,template`).
- **The data.** `CoreData` in `Bench.Live/CoreModel.cs` is the formula: row `id` at generation `gen`
  reads `G{gen}-{id}` in its Book column, and measure `c` is
  `((id × 7919 + c × 104729 + gen × 15485863) mod 2,000,000 − 1,000,000) ÷ 100`, painted as `N2` in the
  invariant culture. A TypeScript host writes the formula again; the driver reads the Book column only,
  so a host whose numbers differ still runs, and is wrong.
- **The geometry.** The columns (Book and twenty measures, each 120 px; in `template`, the last four as
  CoreGrid makes them), rows 22 px, a Viewport of 1200×600, the first Window 100,000 rows at generation
  0, inside `<div id="core-bench" style="width: 1200px">`.
- **The controls.** The buttons and `#core-state` that `CoreGrid.razor` and `CorePivot.razor` list in
  their header comments, with the same ids and the same meaning; the sheet has none. On the React host
  a template cell is a React component in the slot the core gives it (ADR-0350 section 3).
- **The label.** `script-react`, `script-blazor-wasm`, `script-blazor-server`, beside `csharp-wasm` and
  `csharp-server`, each run on the same machine and browser as the baseline it is read against.

The React host is `Bench.React`, a Vite page that builds the Script Core from `packages/` as the React
DemoHost does and serves `/core/grid` and `/core/template`:

```sh
cd Bench.React && npm ci && npx vite build && npx vite preview --port 5496 --strictPort
RESULTS_DIR=results/core-run CDP_PORT=9333 node tools/cdp-core.mjs http://127.0.0.1:5496 script-react grid,template
```

The Blazor pages draw the components over the Script Core since the C# core was removed (ADR-0370 section 6,
step 3): `CoreGrid` hands its Window as `Rows`, so a pushed Window is a new list and a new source, as a Consumer
of `Rows` hands one. The C# core's arm is measured from a commit before the removal (`f593e47f`), checked out in
a worktree of its own and published there. The driver types a digit as the browser does, a keydown and then
`beforeinput` and `input` on the field holding the keyboard, since the Script Core takes typed text from those
(ADR-0080); the C# core typed from the keydown, so its runs use the driver of that commit.

The Script Core's numbers of 2026-10-30, beside the C# core's run again on the same machine, are in
`results/20261030-script-core/`, with `summary.txt`, which names each case that is slower and why. The C#
core's numbers of 2026-10-25 are in `results/20261025-core/`, with `summary.txt`. Its
`csharp-wasm` column is the build output's (see above); a published client's, with the Engine Host
Worker's and a TypeScript engine's beside it, are in `spikes/engine-host/results/20261025-engine-host/`.

### Many ranges (`/core/ranges`, ADR-0050 item 4's note of 2026-11-12)

What a Consumer's placement of many ranges costs: no gesture makes ranges by the ten thousand, and a
condition over a large source does. The React host's `/core/ranges` draws a Book column and one measure
over 400,000 rows, the Selection Summary on as it is by default, and `rangesBench.run` in the page places
one-row ranges on every other row, the most a condition can find among so many rows. For each count it
times the call (`placeMs`), the call to the second animation frame after it (`firstPaintMs`), and five
scrolls of forty rows each to their second frame (`scrollPaintMs`). The first count is one range: two
frames of the browser's, the floor every other count is read against. `tools/cdp-ranges.mjs` drives it:

```sh
cd Bench.React && npm ci && npx vite build && npx vite preview --port 5496 --strictPort
RESULTS_DIR=results/ranges-run CDP_PORT=9333 node tools/cdp-ranges.mjs http://127.0.0.1:5496 sweep    # [counts]
```

The numbers of 2026-11-12 are in `results/20261112-ranges/` (headless Chrome on Linux, so a trend and
never a gate): `sweep` is the Selection Summary's bands swept by edge, and `before-sweep` the same page
built with `packages/core/src/summary/grid-summary.ts` as it was, when every band walked every range.

| One-row ranges | First paint, before | First paint, swept | A scrolled paint, swept (median) |
|---:|---:|---:|---:|
| 1 | 33 ms | 33 ms | 33 ms |
| 1,000 | 68 ms | 33 ms | 33 ms |
| 10,000 | 2,099 ms | 71 ms | 33 ms |
| 20,000 | 8,148 ms | not run | not run |
| 50,000 | not run | 231 ms | 33 ms |
| 200,000 | not run | 973 ms | 56 ms |

## Running it

```sh
nix develop -c dotnet run -c Release --project Bench.Host --urls http://0.0.0.0:5199
```

Open <http://localhost:5199>. Under WSL2, if `localhost` does not reach it from the Windows
browser, use the address from `hostname -I`.

1. Pick a preset (`Fling (40×20, 50 rows)` is the harshest realistic case)
2. **Measure all modes**
3. **Save results to the server** → lands in `spikes/render-bench/results/{timestamp}.json`

For the felt experience of manual scrolling: `Start frame measurement` → drag the grid → `Stop and
summarise`.

A headless run is possible with `nix develop .#browser`, driven over the Chrome DevTools Protocol.

## Caveats on the measurement conditions

- **Measure in Release.** Debug is a different kind of slow.
- The programmatic measurement covers **Blazor's render plus the DOM update**. `StateHasChanged()`
  can complete a render synchronously, so the browser's layout and paint are left outside the
  timed region, with 1 ms yielded after each iteration. **End-to-end frame time is what the manual
  scrolling measurement is for.**
- Headless Chromium works but renders in software, so **its absolute numbers diverge from real
  hardware**. Use headless to reproduce exceptions; take numbers on a real browser. (The same
  measurement gave a 11.7 ms maximum headless and 19.7 ms on real hardware.)
- **No AOT** (it needs the `wasm-tools` workload). These are Release IL numbers; AOT may leave more
  headroom.
- 5,000 rows are generated and cycled with a modulus. To confirm that render cost does not depend
  on the row count, change `TotalRows` and re-run.

## This code is deliberately a bad example

Two things here **must not be carried into product code**
([ADR-0018](../../docs/adr/0018-multiple-instances-must-be-independent.md)):

- CSS class names `.r` `.c` `.sel` `.window` `.scroller` — no prefix; they would collide with a
  host application
- `window.bench` — a single global; a second instance would break the first

They are acceptable only because this is disposable.
