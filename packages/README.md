# The npm workspace

ExGrid's Script Core and its Framework Adapters, published to npm under the `@ex-grid` scope
([ADR-0350](../docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)).
One directory per package:

| Directory | Package | What it is |
|---|---|---|
| `core/` | `@ex-grid/core` | The Script Core: the grid's state and what each input means, free of any UI framework |
| `chart/` | `@ex-grid/chart` | ExChart's layout: scales, ticks, Thinning, each Series Kind's steps and gaps, the scene a chart is drawn from, what its tooltip, its summary and its files say, the fits and interpolations a Consumer hands in, the 3D surface with its slices and mesh, and the Chart Spec's reader, held to the C# engine by the shared cases of `tests/cases/chart/` ([ADR-0370](../docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md), section 2). What draws a kind whose plot is its own, what the user draws with and what saves a file are dynamic imports in `src/dom/late-parts.ts`: import one of their modules anywhere else that `createChart` reaches, but for its types, and every page loads it ([ADR-1024](../docs/adr/1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md)) |
| `data/` | `@ex-grid/data` | The Snapshot in TypeScript, read from and written to Apache Arrow as `ExGrid.Data.Arrow` does, on the same cases (ADR-0370, section 3), the family's JSON reader, a Board Input's declaration, and an Export Table with its CSV writer, held to `ExGrid.Data`'s by the shared cases of `tests/cases/export/` (ADR-1004) |
| `data-xlsx/` | `@ex-grid/data-xlsx` | `.xlsx` read and written as `ExGrid.Data.Xlsx` reads and writes it, with no dependency but `@ex-grid/data`: the zip through the platform's `DecompressionStream` and `CompressionStream`, the XML pulled a batch of cells at a time, every refusal in the same words, held to it by the shared cases of `tests/cases/xlsx/` (ADR-0330, ADR-0370 section 2), and an Export Table written as a workbook, held by those of `tests/cases/export/` ([ADR-1004](../docs/adr/1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md)) |
| `board/` | `@ex-grid/board` | ExBoard's Script Core: the Board Spec's reader, held to ExBoard's by the shared cases of `tests/cases/board/`, a grid built from an input's shape, a Board bound to Snapshots, its links narrowing the views they reach and its outputs raised by a confirm, its Board Diff, and `createBoard`, which draws it with the family's grids, pivots and charts (ADR-0370, section 3) |
| `board-react/` | `@ex-grid/board-react` | ExBoard's React adapter: `ExBoard`, which mounts `createBoard` in a React tree (ADR-0370, section 1) |
| `sheet-engine/` | `@ex-grid/sheet-engine` | ExSheet's engine in TypeScript: the Workbook and its Sheets, Excel's formulas and functions, number formats, Cell Formats, edits with undo, documents and the typing aids, held to ExSheet.Engine's cases and Excel's recorded answers (ADR-0370, section 2) |
| `sheet-xlsx/` | `@ex-grid/sheet-xlsx` | A Workbook opened from and saved to `.xlsx` as `ExSheet.Xlsx` opens and saves it, over `@ex-grid/data-xlsx`: constants, Formulas, Cell Formats and column widths carried, a cell that cannot be read marked and shown with the Value the file saved, what else the file held listed in the Open Report, and each Linked Table written as an Excel Table, held to it by the shared cases of `tests/cases/sheet-xlsx/` (ADR-0330, ADR-0370 section 2) |
| `pivot-xlsx/` | `@ex-grid/pivot-xlsx` | A Pivot Report written to `.xlsx` as the cells it shows, as `ExPivot.Xlsx` writes it, over `@ex-grid/data-xlsx` and a report source of `@ex-grid/pivot-engine`: report filters, header tiers, labels as text, values as numbers in the Excel format code of each number format, frozen headers (ADR-0640). Held to `ExPivot.Xlsx` by the shared cases of `tests/cases/pivot/` (`xlsx.json`, `xlsx-formats.json`) |
| `pivot-chart/` | `@ex-grid/pivot-chart` | The chart of a Pivot Report as a Chart Definition `@ex-grid/chart` draws, as `ExPivot.Chart` makes it, over a report source of `@ex-grid/pivot-engine`: rows as positions, columns and Value Fields as series, totals left out, figures in their number formats, read once or followed as the layout and the data move (ADR-0752). Held to `ExPivot.Chart` by the shared cases of `tests/cases/pivot/chart.json` |
| `blazor/` | `@ex-grid/blazor` (private) | Blazor's ExGrid in the browser: the bridge between `ExGrid.Components.ExGrid` in .NET and the core, bundled into the `ex-grid-core.min.js` the ExGrid NuGet package ships as ExGrid builds, beside the Shared Script (`ex-grid-base.min.js` and `ex-grid-script.min.js`, from `src/base.ts` and `src/shared.ts`), which holds what every product's Blazor module takes of the core and the data (ADR-0411, ADR-1023); never published to npm (ADR-0350 section 7). Its value text is held to the C# half by the shared cases of `tests/cases/blazor/` |
| `mcp/` | `@ex-grid/mcp` | The documentation for a coding agent: a Model Context Protocol server, a program and not a library, that answers from the text of its version, `docs.json`, which the Docs tool writes beside it before it is packed. It bundles the official SDK and declares no dependency, is held to `ExGrid.Mcp` by the shared cases of `tests/cases/mcp/`, and is packed and compared with it by `tools/mcp-package/check.mjs` (ADR-0540) |

`shared/` beside them is no package: it holds the sources more than one package carries in itself, which each takes by
its relative path (`../../shared/src/…`) and none exports ([ADR-0370](../docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md),
section 9): .NET's custom number format, rounding and text comparison, the checks of `must.ts`, and the definitions of the
Chart Spec that the AI tools of ExBoard and ExChart both say. It is held by the tests of the packages that take it. A function
that two packages would each write goes there: `npm test` refuses a second writing of one
(`tools/scripts/written-twice.test.mjs`), but for those it names with why one writing would not do.

The design-system Wrappers, `@ex-grid/mantine` first and `@ex-grid/mui`, each with a `sheet-`, `pivot-` and
`chart-` counterpart, join it as they are built (ADR-0350 section 11, ADR-0390).

## Commands

Node comes from the flake's `browser` shell, and every command runs at the repository's root, the npm workspace
whose members these packages are:

```sh
nix develop .#browser -c bash -c 'npm ci'
nix develop .#browser -c bash -c 'npm run typecheck'   # the sources and the tests
nix develop .#browser -c bash -c 'npm run lint'        # oxlint, held to its fixtures first
nix develop .#browser -c bash -c 'npm run build'       # tsc, esbuild, API Extractor
nix develop .#browser -c bash -c 'npm test'            # Vitest: layers 1 and 2
nix develop .#browser -c bash -c 'npm run coverage && node tools/coverage/summary.mjs'   # the same, with coverage
```

`npm test` runs every package's tests in one Vitest run (`tools/test/vitest.config.mjs`), and `npm test -w packages/core`
one package's. `npm run coverage` is what CI's coverage job runs, beside the `npm test` that gates: the same run, with V8's
coverage of each package's `src/` written to `coverage/ts/` (an HTML report among it), and `tools/coverage/summary.mjs`
turns it into the table per product that CI puts into the run's summary and the README's badge reads (ADR-0041).

**`npm test` holds a module that a package's source loads as it runs**, a chart's Late Parts among them
([ADR-1024](../docs/adr/1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md)), for a tenth of a second
(`tools/test/held-parts.mjs`). A test that reads what a part draws waits for the part first (`takeAllParts` in
`packages/chart/test/taken-parts.ts`), or it is red.

- **How the code is written, and what the lint refuses, is [CONVENTIONS.md](CONVENTIONS.md).** Above
  all: a missing value or a failure is never replaced by a value nobody chose.
- **A build compiles the declarations with `tsc`, writes each module `src/index.ts` reaches into `dist/` as a
  file of its own with esbuild ([ADR-1020](../docs/adr/1020-an-npm-package-ships-its-modules-as-files-of-their-own.md)), and holds the
  package's public surface to its report**, `<package>/etc/<name>.api.md`, with API Extractor: the
  counterpart of a NuGet package's `PublicAPI.Unshipped.txt` and its XML doc rule
  ([ADR-0201](../docs/adr/0201-the-public-surface-is-what-consumers-chromes-and-the-sibling-products-use.md)).
  An export that is not in the report, one that is in it and gone, and an exported member without a doc
  comment each fail the build. `npm run api` writes the report instead of comparing it: read its diff,
  because a line you did not mean is a member made public by mistake.
- **A module does nothing as it is loaded, and a package names every package it takes.** A Consumer's bundler leaves out a
  module only where leaving it out changes nothing, which `sideEffects` in the manifest promises. The build refuses a
  source of another package's that is not in `dependencies`. CI's `npm-packages` job says in the run's summary what an
  application that draws a grid, a chart or both downloads, beside the newest release's figures: read it when a change
  makes one product import more of another.
- **What is exported from a package's `src/index.ts` is public, and nothing else is.** A module the
  core uses inside itself is not exported there, however public its own `export` looks.
- **Layer 1's cases are shared with the C# core.** They live as JSON under
  [`tests/cases/`](../tests/cases/README.md), run by xUnit against the C# core and by Vitest here.
  A case of behaviour the C# core has is green there before the Script Core takes it; a case of
  behaviour new to the Script Core, which the C# core will not take before it is removed, goes in on
  the Script Core alone, read by a kind no C# runner reads (ADR-0350 section 5's note of 2026-10-27).
- **`dist/` and `temp/` are written by the build and not committed.** A package is built when it is
  published.
- **What npm publishes is checked as a Consumer takes it**: `node tools/npm-package/check.mjs [version]`, after a
  build, packs every package not marked private with its `README.md` and the repository's `LICENSE`, the family's
  dependencies pinned to exactly the version, reads each tarball back and installs them into an application outside
  the workspace that type-checks, bundles and runs them (ADR-0042, ADR-0370 section 5's note of 2026-11-02). A new
  package needs a `README.md`, and imports nothing it does not declare.
- **`@ex-grid/core`, `sheet`, `pivot` and `chart` carry their product's stylesheet**, exported as `./styles.css`: the
  minified file the product's NuGet package serves, copied by the build from `dotnet/src/<Package>/wwwroot/`
  (`tools/scripts/stylesheets.mjs`). It is edited in `dotnet/src/<Package>/Assets/`, never in the package.
