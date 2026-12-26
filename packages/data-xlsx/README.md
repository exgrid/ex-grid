# @ex-grid/data-xlsx

The cells of an .xlsx workbook read and written as a stream, with no dependency outside the family, as ExGrid.Data.Xlsx reads and writes them: the workbook's sheets, shared strings, cells with their Formulas, the styles a sheet carries and the theme's colours, with every file it cannot read faithfully refused by name. A table, such as an ExGrid grid's whole result, is written as a workbook in one call. A worksheet is read into a Snapshot, for ExPivot and ExBoard, under a declared Schema.

It is one of the packages of the ExGrid family: Excel-like grids, sheets, pivot tables and charts for reading
money and risk numbers, published to npm under `@ex-grid` and to NuGet for Blazor, at one shared version.

## Install

```sh
npm install @ex-grid/data-xlsx
```

It depends on exactly the version of `@ex-grid/data` it was built with, so upgrade the family's packages together.

## Documentation

[The Snapshot on the documentation site](https://ex-grid.com/data), read for React with the switch at the top, and every
version's [Release Notes](https://ex-grid.com/release-notes).

> **The API may still change.** While the version is `0.x`, it may change from one version to the next; each
> version's Release Notes say what changed. A prerelease, a version with a suffix such as `-rc.1`, passed every
> test layer in CI on the commit it was built from. A version without a suffix is published only once the
> project's [Definition of Done](https://github.com/exgrid/ex-grid/blob/main/docs/definition-of-done.md) is
> signed off on it.

## License

MIT
