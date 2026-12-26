<div align="center">

<img src="docs/readme/logo.png" alt="" width="80" height="80" />

# ExGrid

**Excel-like grids, sheets, pivots, charts and boards for React and Blazor.<br>Built for reading money and risk numbers.**

[Documentation](https://ex-grid.com/) &nbsp;·&nbsp;
[Showcases](https://ex-grid.com/showcases) &nbsp;·&nbsp;
[Quick start](#quick-start) &nbsp;·&nbsp;
[Release notes](https://ex-grid.com/release-notes) &nbsp;·&nbsp;
[Roadmap](https://ex-grid.com/roadmap)

[![CI](https://github.com/exgrid/ex-grid/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/exgrid/ex-grid/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@ex-grid/react?label=npm)](https://www.npmjs.com/package/@ex-grid/react)
[![NuGet](https://img.shields.io/nuget/v/ExGrid?label=NuGet)](https://www.nuget.org/packages/ExGrid)
[![License: MIT](https://img.shields.io/badge/license-MIT-1b6ac9)](LICENSE)

<a href="https://ex-grid.com/showcase/blotter"><img src="docs/readme/blotter-builtin.webp" alt="A trade blotter in ExGrid: prices tick and the changed cells flash, a desk is chosen, and a rectangle of P&amp;L is selected with the mouse and extended with the keyboard" /></a>

</div>

A spreadsheet user's selection, keyboard and clipboard, over a million rows or a live feed. And a
grid that refuses rather than guesses: a number that does not fit shows `####`, never a shorter
number, and a copy is never cut short.

ExGrid is the grid. Four more products work together with it:

<table>
<tr>
<td width="50%" valign="top">
<a href="https://ex-grid.com/exsheet"><img src="docs/readme/product-sheet.png" alt="A sheet of branches in ExSheet: data bars in the Sales and On last year columns, traffic lights in the Rating column, the toolbar and the formula bar above" /></a>
<br><b><a href="#exsheet">ExSheet</a></b> · a spreadsheet: 452 of Excel's functions, <code>.xlsx</code> in and out
</td>
<td width="50%" valign="top">
<a href="https://ex-grid.com/expivot"><img src="docs/readme/product-pivot.png" alt="A pivot table of sales by category and year in ExPivot, with slicers for region, channel and year above it" /></a>
<br><b><a href="#expivot">ExPivot</a></b> · Excel's PivotTable, with slicers and timelines
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ex-grid.com/exchart"><img src="docs/readme/product-chart.png" alt="Two years of an equity index as candles in ExChart, with a 25-day average over them and the volume in a panel below" /></a>
<br><b><a href="#exchart">ExChart</a></b> · charts, from a line to a Sankey, a map or a 3D surface
</td>
<td width="50%" valign="top">
<a href="https://ex-grid.com/exboard"><img src="docs/readme/product-board.png" alt="A board in ExBoard: P&amp;L, margin and cost as large figures with their comparisons and trends, and a pivot table by desk under them" /></a>
<br><b><a href="#exboard-and-ai">ExBoard</a></b> · whole screens described as JSON, by you or by an AI
</td>
</tr>
</table>

## Quick start

A new application, with a grid on its first page:

```sh
npm create @ex-grid@latest my-app       # React with Vite; add -- --chrome mantine or mui
```

```sh
dotnet new install ExGrid.Templates     # Blazor; add --chrome mudblazor to the next line
dotnet new exgrid -o MyApp
```

<details open>
<summary><b>Add it to a React application</b></summary>

```sh
npm install @ex-grid/core @ex-grid/react
```

```tsx
import '@ex-grid/core/styles.css'; // once, where the application starts
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';

interface Trade { readonly book: string; readonly instrument: string; readonly notional: number }

// Made once, outside the component: new ones on every render would render every row again.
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

The other products, Mantine and MUI are in [Installation for React](https://ex-grid.com/getting-started/react).

</details>

<details>
<summary><b>Add it to a Blazor application</b></summary>

```sh
dotnet add package ExGrid
```

Put `<ExGridStylesheet />` in the `<head>` of `App.razor`. A standalone WebAssembly application adds it in
`Program.cs` instead: `builder.RootComponents.Add<ExGrid.Components.ExGridStylesheet>("head::after");`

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

The other products and MudBlazor are in [Installation for Blazor](https://ex-grid.com/getting-started). No Node is
needed.

</details>

## Why ExGrid

- **It feels like Excel.** Ctrl+arrows, Shift to extend, Enter and Tab around a selection, typing into
  a cell, Ctrl+D, the average and sum of what is selected: what a spreadsheet user's hands already do.
- **It is never quietly wrong.** A copy is whole or refused. A paste never spills outside the
  selection. A chart with a missing value has a gap, not a zero. A function ExSheet does not have is
  `#NAME?`, not an approximation.
- **It stays fast.** A million rows and a hundred columns render the same DOM, and a live update
  renders only the rows it changed.
- **Your data stays yours.** The rows, the sorting, the filtering and the edits belong to your
  application or your server. For a list in memory, one line does it all: `GridSource.from(rows)`.
- **It takes your design system.** Menus, filters, editors and dialogs become Mantine's, MUI's or
  MudBlazor's own controls, and nothing about how the grid behaves changes.
- **One core, two frameworks.** Each product is written once, in TypeScript. React and Blazor only
  mount it, so they cannot drift apart.

## ExGrid

<table>
<tr>
<td width="50%" valign="top"><a href="https://ex-grid.com/exgrid/appearance"><img src="docs/readme/grid-charts.png" alt="A grid of desks, each row with a small line chart of December, its figure, and small bars of the year with the losses in red" /></a><br>Small charts in the cells</td>
<td width="50%" valign="top"><a href="https://ex-grid.com/exgrid/appearance"><img src="docs/readme/grid-limits.png" alt="A grid of positions whose Limit used column draws a bar per cell: blue, amber from 80%, and red with a warning sign above 100%" /></a><br>Cells that show what they mean</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="https://ex-grid.com/exgrid/data"><img src="docs/readme/grid-tree.png" alt="A budget as a tree: Running costs opened into People, Places and Technology, each with its own rows and figures" /></a><br>Trees, groups and subtotals</td>
<td width="50%" valign="top"><a href="https://ex-grid.com/exgrid/editing"><img src="docs/readme/grid-calendar.png" alt="A trade date being edited in the grid, with a calendar open under its cell" /></a><br>Editors that fit the column</td>
</tr>
</table>

- **Columns** pinned at both edges, under shared headers, resized, moved and hidden by the user
- **Sorting, filtering and search:** filter panels, a row of filters under the headers, conditions
  joined by And and Or, one search over every column, and find with Ctrl+F over every row
- **Editing:** a list, a number, a checkbox or a calendar per column, validation, rows added and
  deleted, edits kept to be saved together, undo and redo
- **Rows** in groups with subtotals, as a tree, at heights of their own, with wrapped text or a
  panel under a row
- **Live data:** the changed cells flash while the user goes on working
- **Copy and paste** with Excel, and export to CSV and `.xlsx`

[Everything ExGrid does →](https://ex-grid.com/exgrid)

## ExSheet

<a href="https://ex-grid.com/showcase/budget"><img src="docs/readme/budget-builtin.webp" alt="A budget sheet in ExSheet: a month's figure is typed and every total follows, a variance shows its formula, a block is made bold and undone" /></a>

- **452 of Excel's functions,** dynamic arrays, `LAMBDA`, `XLOOKUP` and `GROUPBY` among them, and functions of
  your own. The [Release notes](https://ex-grid.com/release-notes) say which were not compared with Excel itself yet
- **`.xlsx` files opened and saved,** in the browser or on a server. What a file holds that the sheet
  has no place for is listed, never dropped in silence
- **The tools around the cells:** conditional formats, data validation, comments, merged cells, frozen
  panes, filters, the fill handle and a toolbar
- **Excel's size,** 1,048,576 rows by 16,384 columns, and only what a change reaches is calculated again

[Everything ExSheet does →](https://ex-grid.com/exsheet)

## ExPivot

<a href="https://ex-grid.com/showcase/sales"><img src="docs/readme/sales-builtin.webp" alt="A sales analysis in ExPivot: a region is collapsed and opened, and a field is added to the rows from the Fields pane and taken off again" /></a>

- **Excel's PivotTable:** the Fields pane with drag and drop, subtotals, three layouts, the whole of
  Show Values As, and a double-click to the rows behind a figure
- **Filters:** slicers, timelines, Top 10, and by label, value or date
- **Money summed exactly,** never through floating point
- **Any source:** rows in the browser, CSV, a database, a server that aggregates, or live data
- **Out** as a chart, as CSV, on paper, or as a real PivotTable in an `.xlsx` file

[Everything ExPivot does →](https://ex-grid.com/expivot)

## ExChart

<a href="https://ex-grid.com/exchart"><img src="docs/readme/chart-kinds.png" alt="Sixteen kinds of chart drawn by ExChart in a grid of four by four, from candles, bars and a waterfall to a treemap, a Sankey diagram, a map, gauges, a gantt chart and a 3D surface" /></a>

- **Read with the pointer:** every series at one position, a drag to zoom, a click on the legend to hide
  a series, limits, targets and events drawn beside the values
- **Made from the grid:** select cells, choose Chart from the menu, and the chart follows its rows
- **Honest:** no curve is smoothed, a missing value is a gap, an axis that does not start at zero
  says so, and a series thinned to fit the pixels is named in a note
- **For everyone:** a summary for a screen reader, every chart as a table, and CSV, SVG and PNG on one click

<details>
<summary><b>See charts at work:</b> from the grid's menu, a volatility surface, ten years of candles, a scatter</summary>

<br>

Select cells in the grid, choose Chart, and it opens beside the first (here in MudBlazor):

<a href="https://ex-grid.com/showcase/exposure?chrome=mud"><img src="docs/readme/exposure-mud.webp" alt="An exposure profile under MudBlazor: columns are selected by their headers, Chart is chosen from the grid's context menu, and the new chart opens in a second tab below the grid" /></a>

A volatility surface, turned with a drag and cut into two smiles, one laid over the other:

<a href="https://ex-grid.com/showcase/fx-volatility"><img src="docs/readme/surface-builtin.webp" alt="An FX volatility surface is turned with the mouse and the arrow keys, a click on a tenor's line draws its smile beside it, and a click on another's with Ctrl held lays that smile over the first" /></a>

Ten years of an index as months, and as days again when the range is narrowed:

<a href="https://ex-grid.com/showcase/equity-index"><img src="docs/readme/candles-builtin.webp" alt="A merged candle's tooltip names its month and rows, a drag across a few months narrows the range and the candles are days again, and Whole range merges them back into months" /></a>

200 names' credit spread against leverage, where a click on a mark goes to its row:

<a href="https://ex-grid.com/showcase/cds-spread"><img src="docs/readme/scatter-builtin.webp" alt="A rectangle across the crowded lower left of a scatter narrows both axes, the whole range comes back, and a click on one name's mark moves the grid to its row" /></a>

</details>

[Everything ExChart does →](https://ex-grid.com/exchart)

## ExBoard and AI

A board is a screen described as JSON: grids, pivots, charts, sheets and large figures over inputs the
user can change. An AI in your application's chat writes one from a request, as data and never as
code, and the board runs again tomorrow without it.

<a href="https://ex-grid.com/exboard"><img src="docs/readme/chat-builtin.webp" alt="A chat beside a board: asked four questions, the model answers with a figure and a chart, a pivot by desk, both together, and the trades with losses in red; a click on Credit in the pivot narrows the trades to that desk" /></a>

*A recorded conversation, replayed: no model is asked, and every answer is drawn afresh.*

- **One tool for the model:** `draw_board` takes the board and answers with what was drawn, or with what
  was refused and where, so the model corrects itself
- **Checked before it is drawn:** a source that answers with other columns than declared is refused by name
- **Linked:** a click in one view narrows the others
- **The user's changes are kept apart** and laid over the board the next time

**For your coding agent,** the documentation is published as Markdown with an
[`llms.txt`](https://ex-grid.com/llms.txt), and there are skills and an MCP server. No key is asked for:

```sh
npx skills add exgrid/ex-grid --skill exgrid exgrid-upgrade
```

[ExBoard →](https://ex-grid.com/exboard) &nbsp;·&nbsp; [ExGrid with AI tools →](https://ex-grid.com/ai)

## In your design system

<a href="https://ex-grid.com/getting-started/packages"><img src="docs/readme/design-systems.png" alt="A pivot table drawn four times: in the built-in look, in Mantine's, in MUI's and in MudBlazor's controls" /></a>

React applications take Mantine or MUI, Blazor applications MudBlazor, each from a package per product. Colours,
fonts, corners and dark mode follow your theme. Without a design system, ExGrid brings menus and editors of its own.

## Packages

Take only the products you use. Each brings the packages it needs.

<details>
<summary><b>Every package,</b> on npm and NuGet</summary>

<br>

| | React (npm) | Blazor (NuGet) |
|---|---|---|
| **ExGrid** | `@ex-grid/react`<br>`@ex-grid/mantine`, `@ex-grid/mui` | [`ExGrid`](dotnet/src/ExGrid/README.md)<br>[`ExGrid.MudBlazor`](dotnet/src/ExGrid.MudBlazor/README.md) |
| **ExSheet** | `@ex-grid/sheet-react`<br>`@ex-grid/sheet-mantine`, `@ex-grid/sheet-mui`<br>`@ex-grid/sheet-xlsx` opens and saves `.xlsx` and CSV<br>`@ex-grid/sheet-engine` calculates without a page | [`ExSheet`](dotnet/src/ExSheet/README.md)<br>[`ExSheet.MudBlazor`](dotnet/src/ExSheet.MudBlazor/README.md)<br>[`ExSheet.Xlsx`](dotnet/src/ExSheet.Xlsx/README.md)<br>[`ExSheet.Engine`](dotnet/src/ExSheet.Engine/README.md) |
| **ExPivot** | `@ex-grid/pivot-react`<br>`@ex-grid/pivot-mantine`, `@ex-grid/pivot-mui`<br>`@ex-grid/pivot-xlsx` writes `.xlsx`<br>`@ex-grid/pivot-chart` charts the pivot<br>`@ex-grid/pivot-engine` aggregates without a page | [`ExPivot`](dotnet/src/ExPivot/README.md)<br>[`ExPivot.MudBlazor`](dotnet/src/ExPivot.MudBlazor/README.md)<br>[`ExPivot.Xlsx`](dotnet/src/ExPivot.Xlsx/README.md)<br>[`ExPivot.Chart`](dotnet/src/ExPivot.Chart/README.md)<br>[`ExPivot.Engine`](dotnet/src/ExPivot.Engine/README.md) |
| **ExChart** | `@ex-grid/chart-react`<br>`@ex-grid/chart-mantine`, `@ex-grid/chart-mui` | [`ExChart`](dotnet/src/ExChart/README.md)<br>[`ExChart.MudBlazor`](dotnet/src/ExChart.MudBlazor/README.md)<br>[`ExChart.Engine`](dotnet/src/ExChart.Engine/README.md) |
| **ExBoard** | `@ex-grid/board-react` | [`ExBoard`](dotnet/src/ExBoard/README.md) |
| **Data** | `@ex-grid/data`<br>`@ex-grid/data-xlsx` | [`ExGrid.Data`](dotnet/src/ExGrid.Data/README.md)<br>[`ExGrid.Data.Xlsx`](dotnet/src/ExGrid.Data.Xlsx/README.md)<br>[`ExGrid.Data.Arrow`](dotnet/src/ExGrid.Data.Arrow/README.md) |
| **Tools** | `npm create @ex-grid` starts an application<br>`@ex-grid/mcp` is the MCP server | `ExGrid.Templates` starts an application<br>`ExGrid.Mcp` is the MCP server |

The npm packages are described in [`packages/`](packages/README.md).

</details>

Every package of a version carries the same number and is made to be used with the others of that number, so upgrade
them together. The next version ships first as a release candidate: `npm install @ex-grid/react@next`, or
`dotnet add package ExGrid --prerelease`.

### Requirements

- **Browsers:** Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac
- **React:** React 19 (19.2 with a design system) and a bundler that imports a package's stylesheet, as Vite does.
  Mantine 9.7 or a later 9.x, or MUI 9.5 or a later 9.x
- **Blazor:** .NET 10 or .NET 11 with an interactive render mode, WebAssembly or Server

## See it running

Every page of the [documentation](https://ex-grid.com/) has examples you can use with the mouse and the keyboard, with
the code each one runs. Switches at the top choose React or Blazor and the design system. The
[Showcases](https://ex-grid.com/showcases) are whole screens.

To run the site from a clone, with the .NET 11 SDK, the .NET 10 runtime and Node:

```sh
cd dotnet
dotnet run --project samples/ExGrid.Docs --urls http://localhost:5310
```

## Status

ExGrid is 0.x. Every stable version is signed off against a written
[Definition of Done](docs/definition-of-done.md), and the API may still change from one version to the next. Each
change that asks something of you is in the [Release notes](https://ex-grid.com/release-notes), and what comes next is on the
[Roadmap](https://ex-grid.com/roadmap).

## Questions, bugs and contributing

- A question goes to [Discussions](https://github.com/exgrid/ex-grid/discussions), a bug or a request to
  [an issue](https://github.com/exgrid/ex-grid/issues/new/choose).
- A vulnerability is reported privately, as [SECURITY.md](SECURITY.md) says.
- [CONTRIBUTING.md](CONTRIBUTING.md) says how to build and test the repository. Every decision is recorded with its
  reasons in [`docs/adr/`](docs/adr/).

[![TypeScript coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fexgrid%2Fex-grid%2Fbadges%2Fcoverage-ts.json)](https://github.com/exgrid/ex-grid/blob/badges/coverage.md)
[![.NET coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fexgrid%2Fex-grid%2Fbadges%2Fcoverage-dotnet.json)](https://github.com/exgrid/ex-grid/blob/badges/coverage.md)

[MIT licensed](LICENSE).
