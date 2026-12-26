# An ExGrid application

Written by `dotnet new exgrid`: a Blazor Web App, interactive on the server, with an
[ExGrid](https://ex-grid.com/) on its first page.

```sh
dotnet run
```

## What is where

- `Components/Pages/Home.razor` is the page: the grid, its source and its columns. The source and the columns are kept
  in fields, because a new one on every render would render every row again.
- `Data/Trade.cs` is the invented rows. Replace `Trade` with your own type and `Trade.Sample()` with your own rows.
- `Components/App.razor` places the grid's stylesheet component in the `<head>`. Each product you add brings one more,
  placed there too. Never link a `_content/` path yourself: the component asks for the file at an address that
  changes whenever the file does.
- `Program.cs` serves the packages' files with `MapStaticAssets()`.

## Next

The family's packages in the project file are at one version, and each depends on exactly that version of the
others: upgrade them together. The rest of the family, a sheet with formulas, pivot tables, charts and boards, is
added a package at a time, as [Installation](https://ex-grid.com/getting-started) says.

Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac are the supported browsers.
