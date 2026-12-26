# An ExGrid application

Written by `npm create @ex-grid`: a Vite application for React and TypeScript with an
[ExGrid](https://ex-grid.com/) on its first page.

```sh
npm install
npm run dev       # the page, reloading as you edit
npm run build     # type-check, then build into dist/
npm run preview   # serve dist/
```

## What is where

- `src/App.tsx` is the page: the grid, its source and its columns. The source and the columns are made once, outside the
  component, because a new one on every render would render every row again.
- `src/trades.ts` is the invented rows. Replace `Trade` with your own type and `sampleTrades()` with your own rows.
- `src/main.tsx` starts the application and imports the stylesheets, once. Each product you add brings a stylesheet
  that is imported here too.
- `vite.config.ts` keeps the grid's stylesheet as written when it builds (`build.cssTarget`): leave that line in.

## Next

The `@ex-grid` packages in `package.json` are one family at one version, and each depends on exactly that version of
the others: upgrade them together. The rest of the family, a sheet with formulas, pivot tables, charts and boards, is
added a package at a time, as [Installation for React](https://ex-grid.com/getting-started/react)
says.

Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac are the supported browsers.
