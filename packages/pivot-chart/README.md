# @ex-grid/pivot-chart

The chart of an ExPivot report, as ExPivot.Chart makes it: the report's rows as positions, its columns and Value Fields as series, its totals left out and its figures in their number formats, as a Chart Definition that @ex-grid/chart-react and its Wrappers draw. `readPivotChart` reads a report once, and `followPivotChart` keeps a chart beside a pivot as the layout and the data move.

It is one of the packages of the ExGrid family: Excel-like grids, sheets, pivot tables and charts for reading
money and risk numbers, published to npm under `@ex-grid` and to NuGet for Blazor, at one shared version.

## Install

```sh
npm install @ex-grid/pivot-chart
```

It depends on exactly the version of `@ex-grid/chart`, `@ex-grid/core`, `@ex-grid/data` and `@ex-grid/pivot-engine` it was built with, so upgrade the family's packages together.

## Documentation

[ExPivot on the documentation site](https://ex-grid.com/expivot/chart), read for React with the switch at the top, and every
version's [Release Notes](https://ex-grid.com/release-notes).

> **The API may still change.** While the version is `0.x`, it may change from one version to the next; each
> version's Release Notes say what changed. A prerelease, a version with a suffix such as `-rc.1`, passed every
> test layer in CI on the commit it was built from. A version without a suffix is published only once the
> project's [Definition of Done](https://github.com/exgrid/ex-grid/blob/main/docs/definition-of-done.md) is
> signed off on it.

## License

MIT
