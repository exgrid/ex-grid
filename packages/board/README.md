# @ex-grid/board

ExBoard in TypeScript: a Board, JSON an AI composes once and a workflow runs without AI, read, checked against its inputs' shapes, and laid out as rows of ExGrid, ExPivot, ExChart and ExSheet views and of single figures, free of any UI framework.

It is one of the packages of the ExGrid family: Excel-like grids, sheets, pivot tables and charts for reading
money and risk numbers, published to npm under `@ex-grid` and to NuGet for Blazor, at one shared version.

## Install

```sh
npm install @ex-grid/board
```

It depends on exactly the version of `@ex-grid/chart`, `@ex-grid/core`, `@ex-grid/data`, `@ex-grid/pivot`, `@ex-grid/pivot-engine`, `@ex-grid/sheet` and `@ex-grid/sheet-engine` it was built with, so upgrade the family's packages together.

What it draws reads these stylesheets. Import them once in your application:

```ts
import '@ex-grid/core/styles.css';
import '@ex-grid/pivot/styles.css';
import '@ex-grid/chart/styles.css';
import '@ex-grid/sheet/styles.css';
```

## Documentation

[ExBoard on the documentation site](https://ex-grid.com/exboard), read for React with the switch at the top, and every
version's [Release Notes](https://ex-grid.com/release-notes).

> **The API may still change.** While the version is `0.x`, it may change from one version to the next; each
> version's Release Notes say what changed. A prerelease, a version with a suffix such as `-rc.1`, passed every
> test layer in CI on the commit it was built from. A version without a suffix is published only once the
> project's [Definition of Done](https://github.com/exgrid/ex-grid/blob/main/docs/definition-of-done.md) is
> signed off on it.

## Requirements

- **Chrome, Edge, or Safari 26 or later on a Mac.** They are the supported browsers; Firefox is out of scope.

## License

MIT
