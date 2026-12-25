# <img src="docs/readme/logo.png" alt="" width="40" height="40" align="top" /> ExGrid

[![CI](https://github.com/exgrid/ex-grid/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/exgrid/ex-grid/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@ex-grid/react/next?label=npm)](https://www.npmjs.com/package/@ex-grid/react)
[![NuGet](https://img.shields.io/nuget/vpre/ExGrid)](https://www.nuget.org/packages/ExGrid)
[![Docs](https://img.shields.io/badge/docs-live%20examples-1b6ac9)](https://ex-grid.com/)
[![TypeScript coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fexgrid%2Fex-grid%2Fbadges%2Fcoverage-ts.json)](https://github.com/exgrid/ex-grid/blob/badges/coverage.md)
[![.NET coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fexgrid%2Fex-grid%2Fbadges%2Fcoverage-dotnet.json)](https://github.com/exgrid/ex-grid/blob/badges/coverage.md)

**Excel-like grids for React and Blazor, built for reading money and risk numbers.**

A spreadsheet user's selection, keyboard and clipboard, virtualised on both axes so a million rows
keep the same DOM, and a grid that refuses rather than guesses: a number that does not fit shows
`####`, never a shorter number, and a copy is never truncated.

**[Documentation and live examples →](https://ex-grid.com/)**

[![A trade blotter in ExGrid: prices tick and the changed cells flash, a desk is chosen, and a rectangle of P&L is selected with the mouse and extended with the keyboard](docs/readme/blotter-builtin.gif)](https://ex-grid.com/showcase/blotter)

One repository, five products, each shipped as packages of its own:

| | |
|---|---|
| **ExGrid** | The grid. Display-oriented: your application holds the rows, ExGrid shows them and tells you what the user asked for |
| **ExSheet** | A general-purpose sheet — cells addressed `A1`, Formulas computed as Excel computes them — drawn by ExGrid |
| **ExPivot** | Excel's PivotTable — Filters, Columns, Rows and Values in a Fields pane — drawn by ExGrid |
| **ExChart** | Charts of the data the grids show, or your application hands over, drawn as SVG — charted from a selection in a click |
| **ExBoard** | A Board: grids, pivots, charts, spreadsheets and single figures laid out over typed inputs, composed once as JSON (by an AI, say) and run again without it |

Every product is written once, in TypeScript, and runs under React or Blazor
([ADR-0370](docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)): each one's
Script Core owns the grid's DOM and decides what every key and gesture means, and a thin Framework Adapter
mounts it. The same keys, the same refusals and the same stylesheet under either framework.

| | React (npm) | Blazor (NuGet) |
|---|---|---|
| The products | `@ex-grid/react`, `@ex-grid/sheet-react`, `@ex-grid/pivot-react`, `@ex-grid/chart-react`, `@ex-grid/board-react` | `ExGrid`, `ExSheet`, `ExPivot`, `ExChart`, `ExBoard` |
| Design-system Wrappers | Mantine: `@ex-grid/mantine`, `@ex-grid/sheet-mantine`, `@ex-grid/pivot-mantine`, `@ex-grid/chart-mantine`<br>MUI: `@ex-grid/mui`, `@ex-grid/sheet-mui`, `@ex-grid/pivot-mui`, `@ex-grid/chart-mui` | MudBlazor: `ExGrid.MudBlazor`, `ExSheet.MudBlazor`, `ExPivot.MudBlazor`, `ExChart.MudBlazor` |
| Without a UI | `@ex-grid/data`, `@ex-grid/sheet-engine`, `@ex-grid/pivot-engine`, `@ex-grid/data-xlsx`, `@ex-grid/sheet-xlsx`, `@ex-grid/pivot-xlsx`, `@ex-grid/pivot-chart` | `ExGrid.Data`, `ExSheet.Engine`, `ExPivot.Engine`, `ExChart.Engine`, `ExGrid.Data.Arrow`, `ExGrid.Data.Xlsx`, `ExSheet.Xlsx`, `ExPivot.Xlsx`, `ExPivot.Chart` |

ExBoard has no Wrapper of its own: it takes the other products' Chromes as they are, a Wrapper's included.

## Features

### ExGrid

- **Virtualised on both axes** — a million rows and a hundred columns render the same DOM
- **Pinned columns** at both edges, **Header Groups**, column resize and reorder
- **Rows as the data has them** — groups with subtotals, a tree, a panel to group by, rows of
  their own height, text that wraps, a panel under a row
- **Rectangular selection** and the keyboard as Excel has them: arrows, Ctrl+arrows, Shift to
  extend, Enter and Tab cycling, typing to enter a cell
- **Copy and paste** as a spreadsheet user expects, with the shape rules written down; Delete,
  Ctrl+D / Ctrl+R
- **Undo and redo** (Ctrl+Z, Ctrl+Y) from the bundled `GridUndoStack`, or from the history your
  state store already keeps
- **Sorting and filtering**, with filter panels, a row of filters under the headers, a search over
  every column, conditions joined by And and Or, and a column menu; the bundled
  `GridSource.From` sorts and filters a list in memory, or your server does it
- **Find (Ctrl+F)** over every row, not only the painted ones
- **Excel's status-bar figures** (Average, Count, Sum…) over the selection, every selected row included
- **Cell editing** and validation, by text, a list, a number, a checkbox or a calendar; rows added
  and deleted; edits kept to be saved together
- A **Context Menu**, Row Stripes, live updates
- **Replaceable Chrome** — menus, filter panel, Cell Editor and loading indicator are seams a
  design system fills; swapping them does not change behaviour


<details>
<summary>The same under MudBlazor</summary>

[![The trade blotter, under MudBlazor's Chrome](docs/readme/blotter-mud.gif)](https://ex-grid.com/showcase/blotter?chrome=mud)

</details>

The parts of a grid, as [the Docs Site](https://ex-grid.com/exgrid) and the API name them:

<!-- figure grid-anatomy -->
[![An ExGrid of positions under Header Groups, panned past its Pinned Columns, with two rows marked and a range selected; each part the list names is ringed and numbered](dotnet/samples/ExGrid.Docs/wwwroot/figures/grid-anatomy.png)](https://ex-grid.com/exgrid)

1. **Pinned Column**: held at the edge while the others pan under it
2. **Header Group**: a label over adjacent columns
3. **Mark Column**: its ticks are Row Marks, which your application holds
4. **Row Stripe**: on every second row of the result
5. **Selection**: rectangles of cells, by position
6. **Focus**: the active cell, which typing enters
7. **Extent**: the end that moves as the range grows
8. **Overflow**: a number too wide shows ####, never a shorter number
9. **Selection Summary**: Excel's status-bar figures over the Selection
<!-- /figure grid-anatomy -->

### ExSheet

- Excel's extent, 1,048,576 rows by 16,384 columns, held sparsely
- Formulas in Excel's syntax with 452 of its functions, dynamic arrays, `LAMBDA` and `GROUPBY` among
  them, and functions of your own — a function outside the set is `#NAME?`, never an approximation,
  and the [Release notes](https://ex-grid.com/release-notes) say which were not compared with Excel itself yet
- Recalculation of only what a change reaches; circular references reported as `#CIRC!`
- Formula Bar, Name Box, Headings, completion of function and table names, pointing at cells
  with the arrows or the mouse while a Formula is typed
- Insert and delete rows and columns, the fill handle, Format Cells (number format, alignment,
  font, fill, borders), an opt-in toolbar
- Conditional Formats, Data Validation, notes and comments, Defined Names, Merged Cells, wrapped text,
  Frozen Panes, the AutoFilter and an outline of rows and columns
- `.xlsx` files opened and saved, in the browser or on a server; what a file holds that a Sheet has no
  place for is listed, never dropped in silence
- The **Sheet Document** is yours to keep: Entries, never Values, so a saved Sheet recomputes the
  same on a server as in the browser

The parts of a sheet, as [the Docs Site](https://ex-grid.com/exsheet) and the API name them:

<!-- figure sheet-anatomy -->
[![An ExSheet expenses claim beside last quarter's, with the total's Formula open in the Cell Editor; each part the list names is ringed and numbered](dotnet/samples/ExGrid.Docs/wwwroot/figures/sheet-anatomy.png)](https://ex-grid.com/exsheet)

1. **Sheet Toolbar**: opt-in buttons that act on the Selection
2. **Name Box**: where the Focus is
3. **Formula Bar**: the Focus cell's Entry, editable here too
4. **Headings**: column letters and row numbers
5. **Cell Editor**: the uncommitted text, over its cell
6. **Reference Outline**: the cells a Reference in the Formula names
7. **Number Format**: turns a Value into the text shown, here 0.0%
8. **Error Value**: an error, carried as data; here a division by nothing
9. **Value**: what a cell's Entry evaluates to
10. **Sheet Tab**: one for each Sheet of the Workbook; a press shows its Sheet
<!-- /figure sheet-anatomy -->


[![A budget sheet in ExSheet: a month's figure is typed and every total follows, a variance shows its Formula, a block is made bold and undone](docs/readme/budget-builtin.gif)](https://ex-grid.com/showcase/budget)

<details>
<summary>The same under MudBlazor</summary>

[![The budget sheet, under MudBlazor's Chrome](docs/readme/budget-mud.gif)](https://ex-grid.com/showcase/budget?chrome=mud)

</details>

### ExPivot

- Excel's PivotTable semantics: Sum to Varp and distinct counts, subtotals and grand totals, the Compact,
  Outline and Tabular forms, expand and collapse, numbers and dates in groups, sorting by label or value,
  the whole of Show Values As, conditional formatting, Show Details
- Filters as Excel has them: Hidden Items, label, value and date filters, Top 10, the headers' dropdowns,
  **Slicers** and **Timelines**
- The **PivotTable Fields** pane with drag and drop, Field Settings and Value Field Settings
- **Find (Ctrl+F)** over the report as shown — row labels, values and totals, every row included,
  collapsed groups left closed
- Money summed exactly — never through a `double`
- In-process data, CSV, a database, or a server answering with leaf aggregates; live data folded
  in as Change Batches
- Out as CSV, on paper, as a chart of the report, or as a PivotTable of Excel's own in an `.xlsx` file

The parts of a pivot, as [the Docs Site](https://ex-grid.com/expivot) and the API name them:

<!-- figure pivot-anatomy -->
[![An ExPivot report of 2025's sales by region and country, with Europe open, beside its PivotTable Fields pane; each part the list names is ringed and numbered](dotnet/samples/ExGrid.Docs/wwwroot/figures/pivot-anatomy.png)](https://ex-grid.com/expivot)

1. **Report filter**: a field in Filters
2. **Value Field**: Revenue, with its Aggregation, Sum
3. **Header Group**: a column Item over its columns
4. **Group row**: an outer Item, heading its Items
5. **Item**: one value of a field in Rows
6. **Subtotal**: of the group, at its foot
7. **Grand total**: of everything the report counts
8. **Cell**: one per combination of Items, computed from its Leaf Aggregate
9. **Areas**: Filters, Columns, Rows and Values
<!-- /figure pivot-anatomy -->

[![A sales analysis in ExPivot: a region is collapsed and opened, and a field is added to the rows from the Fields pane and taken off again](docs/readme/sales-builtin.gif)](https://ex-grid.com/showcase/sales)

<details>
<summary>The same under MudBlazor</summary>

[![The sales analysis, under MudBlazor's Chrome](docs/readme/sales-mud.gif)](https://ex-grid.com/showcase/sales?chrome=mud)

</details>

### ExChart

Line, step, bar, area, pie, point, candle, scatter, heat map, box plot and 3D surface charts of the family's data,
drawn as SVG.
Chart a grid's selection from its context menu, or hand ExChart a definition in your data's terms.
Under React it is `@ex-grid/chart-react`, with the Chart Dock, a toolbar and menus in Mantine's or MUI's controls
from `@ex-grid/chart-mantine` or `@ex-grid/chart-mui`; under Blazor it is `ExChart`, with `ExChart.MudBlazor`'s,
and `ExChart.Engine` holds the definitions on a server.

- **Every series says what it is** — a level is a line, a rate over an interval a step, an amount
  per period is drawn per period, an amount a bar from zero, upright or lying, beside or on top of
  the others, a change a bar from where the last one ended (a waterfall), a price range a candle, an
  observation an unjoined mark; a series without a Series Kind is refused, never drawn with a default
- **Only what it is given** — no spline, no extrapolation; a missing value is a gap, never a zero,
  and a curve between quotes is your analytics', declared as such and named in the Notes
- **Read with the pointer** — the tooltip lists every series at the pointer's position and the
  guide runs down every panel; a drag narrows the range, a legend entry hides its series, and
  both come back to your application as Chart Filters, because the chart holds no View State
- **Read against something** — limits, targets, averages, events and forecasts drawn with the values, and
  the values written beside their points
- **Worked with** — zoomed by the wheel, the keys or two fingers, a bar opened into what is under it, lines
  and notes drawn on the plot, and several charts read together
- **Charted from the grid** — the chart keeps following the rows it was made from, and a click on
  a point goes to its row
- **Too many points for the pixels** is said, not hidden: a series is thinned to each pixel's
  minimum and maximum, and candles merge into the market's own weeks or months
- **A 3D surface** of a vol table, turned with the mouse or the keys, sliced into a smile or a
  term structure with a click, and read from above as a contour map
- **Read aloud, and saved** — a summary for a screen reader, "View as table", and the CSV, SVG and
  PNG on one click

A selection charted into the Chart Dock under MudBlazor, a new tab beside the first:

[![The Exposure profile under MudBlazor: the Date and EPE's three columns are selected by their headers, Chart is chosen from the grid's context menu, and the new chart opens in a second tab of the Chart Dock below the grid](docs/readme/exposure-mud.gif)](https://ex-grid.com/showcase/exposure?chrome=mud)

The parts of a chart, as [the Docs Site](https://ex-grid.com/exchart) and the API name them:

<!-- figure chart-anatomy -->
[![An ExChart of two years of an equity index as weekly candles with a 25-day average and the volume in a panel below, the pointer resting on the plot; each part the list names is ringed and numbered](dotnet/samples/ExGrid.Docs/wwwroot/figures/chart-anatomy.png)](https://ex-grid.com/exchart)

1. **Chart Filters**: the series shown and the range, raised to your application, which holds them
2. **Export**: the CSV, SVG and PNG of what the chart draws, each saved on one click
3. **Legend**: a click on an entry hides its series
4. **Tooltip**: every series of the panel, at the position the pointer is over
5. **Break mark**: the axis does not start at zero, and says so at its foot
6. **Merged candle**: too many sessions for the plot's pixels: each candle is a week, and the tooltip names its rows
7. **Guide**: the pointer's position, drawn down every panel
8. **Panel**: the volume, below its candles on a value axis of its own
9. **Notes**: what the chart did to fit, said in words, with the Consumer's own notes
<!-- /figure chart-anatomy -->

The Chart Dock beside the grid it charts:

<!-- figure chart-dock-anatomy -->
[![A grid of a curve history under MudBlazor with a range selected and its context menu open, beside the Chart Dock holding the chart made from that range; each part the list names is ringed and numbered](dotnet/samples/ExGrid.Docs/wwwroot/figures/chart-dock-anatomy.png)](https://ex-grid.com/exchart)

1. **Selection**: the cells to chart, the Date beside the figures
2. **Chart commands**: in the grid's context menu: a new chart with a series a column or a row, or the series added to a chart already open
3. **Chart Dock**: the MudBlazor Wrapper's place for charts made from the grid: beside it or below it, never over it
4. **Tab**: one a chart, which keeps following the rows it was made from
5. **Toolbar**: Chart Filters, the table and the files, in MudBlazor's own buttons and menus
6. **Legend**: a series a tenor, coloured from the MudBlazor theme's palette
<!-- /figure chart-dock-anatomy -->

Reading a chart: the tooltip and the guide follow the pointer, a legend entry hides a series, and a
drag narrows the range that Chart Filters show:

[![The Exposure profile's chart: the pointer moves along EPE before and after with the tooltip and the guide following it, a legend entry hides and shows a series, a drag narrows the dates and Chart Filters show the range, then Reset range](docs/readme/hover-builtin.gif)](https://ex-grid.com/showcase/exposure)

<details>
<summary>The 3D vol surface, candles that merge, and a scatter</summary>

The EURUSD volatility surface beside its quotes, turned with a drag and the arrow keys, then sliced
into a smile and a term structure:

[![The FX volatility Showcase: the surface is turned with the mouse and the arrow keys, a click on a tenor's line draws its smile beside it, and a click on the ATM line its term structure](docs/readme/surface-builtin.gif)](https://ex-grid.com/showcase/fx-volatility)

Ten years of an index merged into monthly candles, days again when the range is narrowed:

[![The Equity index Showcase: a merged candle's tooltip names its month and rows, a drag across a few months narrows the range and the candles are days again, and Whole range merges them back into months](docs/readme/candles-builtin.gif)](https://ex-grid.com/showcase/equity-index)

200 names' CDS spread against leverage: a rectangle narrows both axes, and a click on a mark goes to its row:

[![The CDS spread vs leverage Showcase: a rectangle across the crowded lower left narrows both axes, the whole range comes back, and a click on the distressed name's mark moves the grid to its row](docs/readme/scatter-builtin.gif)](https://ex-grid.com/showcase/cds-spread)

</details>

The [Chart section of the Docs Site](https://ex-grid.com/exchart) has a page and
an Example for each of these, and six Showcases put them in a desk's screens:
[exposure profile](https://ex-grid.com/showcase/exposure),
[curves](https://ex-grid.com/showcase/curves),
[FX volatility](https://ex-grid.com/showcase/fx-volatility),
[CDS spread vs leverage](https://ex-grid.com/showcase/cds-spread),
[equity index](https://ex-grid.com/showcase/equity-index) and
[binomial lattice](https://ex-grid.com/showcase/binomial-lattice).

### ExBoard

A Board is JSON composed once, by an AI from a request in words or by hand, and run again every day
without it: rows of ExGrid, ExPivot, ExChart and ExSheet views and of single figures over typed Board Inputs.

- **Checked before it is drawn** — each input declares its columns and kinds, and a source that
  answers otherwise is refused by name, before a row is read
- **Linked by value** — a selection in one view narrows the views it links to, on the fields it names
- **Outputs on a confirm** — what the user hands on is a value condition and the version of the
  source it was taken against, never a list of row numbers
- **The user's changes kept apart** — a Board Diff holds what the user changed, laid over the Board
  the next time, and what no longer fits is dropped and said
- **A tool for an AI** — `draw_board` takes a Board and the handles of its data, and answers with
  the Board as read, or the refusal and where

## Quick start

The family is published to npm under `@ex-grid` and to NuGet at one shared version. Each version ships first as
betas, `x.y.z-beta.N`, and release candidates, `x.y.z-rc.N`, and its version without a suffix waits for its
sign-off ([ADR-0042](docs/adr/0042-prereleases-ship-before-sign-off-and-only-a-stable-version-waits-for-it.md)).
NuGet's first stable version is `0.1.0`, Blazor only; npm's packages begin with `0.2.0`'s prereleases. Each package
depends on exactly the versions of the others it was built with, so upgrade them together.

### Start from a Starter

One command writes a first application with a grid on its first page, at the family's version, set up as the rest of
this section says ([ADR-0550](docs/adr/0550-a-starter-writes-a-first-application-and-ships-on-the-train.md)):

```sh
npm create @ex-grid@latest my-app                       # React with Vite; add -- --chrome mantine or mui

dotnet new install ExGrid.Templates
dotnet new exgrid -o MyApp                              # a Blazor Web App; add --chrome mudblazor
```

### React

```sh
npm install @ex-grid/core@next @ex-grid/react@next react react-dom
```

`@next` takes the newest version, which is what this page describes: a beta or a release candidate is published
under npm's `next` tag, and a stable version moves `next` to it when nothing newer is tagged. Without it, `npm install @ex-grid/core @ex-grid/react` takes the latest version without a
suffix, the one that was signed off. React 19 is a peer dependency. Import the grid's stylesheet once, in the module that starts the application, and hand the grid a
source and its columns, made once outside the component:

```tsx
import '@ex-grid/core/styles.css';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';

interface Trade { readonly book: string; readonly instrument: string; readonly notional: number }

// Made once: a new source or column list on every render would render every row again.
const source = GridSource.from<Trade>([
    { book: 'Rates', instrument: 'IRS 5Y', notional: 25_000_000 },
    { book: 'Credit', instrument: 'CDS 5Y', notional: 10_000_000 },
]);

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: t => t.book },
    { name: 'Instrument', type: 'text', value: t => t.instrument },
    { name: 'Notional', type: 'number', value: t => t.notional },
];

export function Trades() {
    return <ExGrid source={source} columns={columns} viewportHeight={320} />;
}
```

A date column's filter makes the dates typed into it with a Temporal you hand the grid as `temporal`: the
browser's own, or a polyfill such as `temporal-polyfill`. The other products and the Wrappers:

```sh
npm install @ex-grid/sheet-react@next   # the sheet; @ex-grid/sheet-engine alone computes, on a server too
npm install @ex-grid/pivot-react@next   # the pivot table; @ex-grid/pivot-engine alone aggregates
npm install @ex-grid/chart-react@next   # charts
npm install @ex-grid/board-react@next   # a Board of grids, pivots, charts, sheets and figures
npm install @ex-grid/sheet-xlsx@next    # a Workbook opened from and saved to .xlsx
npm install @ex-grid/pivot-xlsx@next    # a pivot report written to .xlsx
npm install @ex-grid/pivot-chart@next   # a pivot report's chart, which @ex-grid/chart-react draws

# In a Mantine application (@mantine/core and @mantine/hooks), each product's Wrapper as well
npm install @ex-grid/mantine@next @ex-grid/sheet-mantine@next @ex-grid/pivot-mantine@next @ex-grid/chart-mantine@next

# In a MUI application (@mui/material, @emotion/react and @emotion/styled), each product's Wrapper as well
npm install @ex-grid/mui@next @ex-grid/sheet-mui@next @ex-grid/pivot-mui@next @ex-grid/chart-mui@next
```

Each product that draws carries its stylesheet (`@ex-grid/sheet/styles.css`, `@ex-grid/pivot/styles.css`,
`@ex-grid/chart/styles.css`; a Board reads the pivot's and the chart's), and each Wrapper its own, imported after the
product's. Under Mantine or MUI, set the design system up as usual, under its `MantineProvider` or `ThemeProvider`
(MUI's theme made with `createTheme({ cssVariables: true })`, whose CSS variables the Wrapper reads), and put the
grid in `MantineExGrid` or `MuiExGrid` in place of `ExGrid`: the menus, filter panel, find panel and Cell Editor
become the design system's controls and follow its theme, and the grid's behaviour does not change. [Installation for React](https://ex-grid.com/getting-started/react)
says the rest, and [`packages/`](packages/README.md) lists every npm package.

### Blazor

```sh
dotnet add package ExGrid --prerelease
```

Place the stylesheet component in the head: `<ExGridStylesheet />` in `App.razor`'s `<head>` in a
Blazor Web App, or, in a standalone WebAssembly application's `Program.cs`:

```csharp
builder.RootComponents.Add<ExGrid.Components.ExGridStylesheet>("head::after");
```

```razor
@using ExGrid
@using ExGrid.Components

<ExGrid TRow="Trade" Source="_source" Columns="_columns" />

@code {
    private readonly InMemoryGridSource<Trade> _source = GridSource.From(Trade.Sample());

    private readonly GridColumn<Trade>[] _columns =
    [
        new("Book", ColumnType.Text, t => t.Book),
        new("Notional", ColumnType.Number, t => t.Notional),
        new("TradeDate", ColumnType.Date, t => t.TradeDate),
    ];
}
```

The other products, and each one's Wrapper in a MudBlazor application:

```sh
dotnet add package ExGrid.MudBlazor --prerelease    # for a MudBlazor application
dotnet add package ExSheet --prerelease             # the sheet; ExSheet.Engine alone computes on a server
dotnet add package ExSheet.MudBlazor --prerelease
dotnet add package ExPivot --prerelease             # the pivot table; ExPivot.Engine alone aggregates
dotnet add package ExPivot.MudBlazor --prerelease
dotnet add package ExChart --prerelease             # the charts; ExChart.Engine alone holds the definitions
dotnet add package ExChart.MudBlazor --prerelease
dotnet add package ExBoard --prerelease             # a Board of grids, pivots, charts, sheets and figures over typed inputs
dotnet add package ExGrid.Data.Arrow --prerelease   # a Snapshot as Apache Arrow
dotnet add package ExSheet.Xlsx --prerelease        # ExSheet opens and saves .xlsx; ExGrid.Data.Xlsx alone reads and writes the format
dotnet add package ExPivot.Xlsx --prerelease        # a pivot report written to .xlsx
dotnet add package ExPivot.Chart --prerelease       # a pivot report's chart, which ExChart draws
```

Each product's NuGet package carries the same Script Core the npm packages do, bundled, so a Blazor application
needs no Node. Each package's own readme takes it from there:

| Product | Readmes |
|---|---|
| ExGrid | [`ExGrid`](dotnet/src/ExGrid/README.md), [`ExGrid.MudBlazor`](dotnet/src/ExGrid.MudBlazor/README.md) |
| ExSheet | [`ExSheet`](dotnet/src/ExSheet/README.md), [`ExSheet.Engine`](dotnet/src/ExSheet.Engine/README.md), [`ExSheet.MudBlazor`](dotnet/src/ExSheet.MudBlazor/README.md), [`ExSheet.Xlsx`](dotnet/src/ExSheet.Xlsx/README.md) |
| ExPivot | [`ExPivot`](dotnet/src/ExPivot/README.md), [`ExPivot.Engine`](dotnet/src/ExPivot.Engine/README.md), [`ExPivot.MudBlazor`](dotnet/src/ExPivot.MudBlazor/README.md), [`ExPivot.Xlsx`](dotnet/src/ExPivot.Xlsx/README.md), [`ExPivot.Chart`](dotnet/src/ExPivot.Chart/README.md) |
| ExChart | [`ExChart`](dotnet/src/ExChart/README.md), [`ExChart.Engine`](dotnet/src/ExChart.Engine/README.md), [`ExChart.MudBlazor`](dotnet/src/ExChart.MudBlazor/README.md) |
| ExBoard | [`ExBoard`](dotnet/src/ExBoard/README.md) |
| Data | [`ExGrid.Data`](dotnet/src/ExGrid.Data/README.md), [`ExGrid.Data.Arrow`](dotnet/src/ExGrid.Data.Arrow/README.md), [`ExGrid.Data.Xlsx`](dotnet/src/ExGrid.Data.Xlsx/README.md) |

### Requirements

- **Chrome, Edge, or Safari 26 or later on a Mac**, under either framework. Firefox is out of scope.
- **React:** React 19 (the Wrappers 19.2 or later), and a bundler that imports a package's stylesheet, as Vite
  does. The Wrappers take Mantine 9.7 or a later 9.x, or MUI 9.5 or a later 9.x.
- **Blazor:** .NET 10 or .NET 11, and an interactive render mode. ExGrid is verified under WebAssembly; every browser
  test also runs under Blazor Server.

## See it running

Every component runs live on the **[Docs Site](https://ex-grid.com/)**: each
page has Examples you can drive with the mouse and the keyboard, the code each one runs, and the
API. One switch at the top reads the site for React or for Blazor (read for React, each page says what
it shows for React, and runs the Examples written for it), and another runs every Example under the
built-in Chrome or a design system's: Mantine's or MUI's under React, MudBlazor's under Blazor. The Showcases are whole applications:
[a trade blotter](https://ex-grid.com/showcase/blotter),
[a budget sheet](https://ex-grid.com/showcase/budget),
[a sales analysis](https://ex-grid.com/showcase/sales), and ExChart's six, from
[an exposure profile](https://ex-grid.com/showcase/exposure) to
[a binomial lattice](https://ex-grid.com/showcase/binomial-lattice)
(all of them on [the Showcases page](https://ex-grid.com/showcases)).

To run the site locally, clone the repository (it needs the .NET 11 SDK, the .NET 10 runtime and Node, whose packages the
first build installs with `npm ci`; see [CONTRIBUTING](CONTRIBUTING.md) for Nix) and open <http://localhost:5310>:

```sh
cd dotnet
dotnet run --project samples/ExGrid.Docs --urls http://localhost:5310
```

## Design

- **Rather than be quietly wrong, say it cannot be done.** Copy is never truncated, paste never
  spills outside the selection, the selection is dropped when the order changes, and a number
  that does not fit becomes `####`.
- **The grid neither holds nor executes.** The data, sorting, filtering and edits belong to your
  application. The grid displays what it is given and tells you what the user asked for — or
  you hand it `GridSource.from` (`GridSource.From` in C#) and let the bundled source do it.
- **Chrome renders; the core decides.** A design system replaces how the menus and editors look,
  never what they mean.
- **One core, thin adapters.** Each product's TypeScript Script Core decides what every input means;
  React and Blazor only mount it, so the two frameworks cannot drift apart.
- **The grid never measures.** No layout is read on the way to a paint: the browser tells the grid
  what changed, and nothing per cell is bound to a listener.

Every decision is recorded with its reasons in [`docs/adr/`](docs/adr/), and the vocabulary in
[`CONTEXT.md`](CONTEXT.md).

## Status

**0.x, stable from `0.1.0`.** The specification is settled and every test layer passes in CI. `0.1.0`
was signed off against the [Definition of Done](docs/definition-of-done.md); each version after it
ships first as betas, `x.y.z-beta.N`, and release candidates, `x.y.z-rc.N`, whose API may change from
one to the next, and its stable version waits for its own sign-off. Being 0.x, a stable version
promises the sign-off, not a frozen API. What each version changed is in its
[Release notes](https://ex-grid.com/release-notes), and what is decided next, left for later
or not planned is on the [Roadmap](https://ex-grid.com/roadmap).

## Questions, bugs and security

A question, how to do something or why the family behaves as it does, goes to
[Discussions](https://github.com/exgrid/ex-grid/discussions). A bug or a request goes to
[an issue](https://github.com/exgrid/ex-grid/issues/new/choose), whose form asks for what makes it quick to
answer. A vulnerability is reported privately: [SECURITY.md](SECURITY.md) says how, and
which versions take a fix.

## Contributing

Building the repository, its layout, the ground rules and the test layers are in
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE).
