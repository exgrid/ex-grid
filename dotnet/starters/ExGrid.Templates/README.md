# ExGrid.Templates

The Starter for Blazor: one command writes a Blazor Web App with an
[ExGrid](https://ex-grid.com/) on its first page, set up as
[Installation](https://ex-grid.com/getting-started) says.

```sh
dotnet new install ExGrid.Templates
dotnet new exgrid -o MyApp
cd MyApp
dotnet run
```

For the grid drawn with MudBlazor's own controls, name the Wrapper. The application is then set up with MudBlazor's
services, providers, stylesheet and script too:

```sh
dotnet new exgrid -o MyApp --chrome mudblazor
```

`dotnet new install ExGrid.Templates` takes the latest version without a suffix. A prerelease is taken by its
version: `dotnet new install ExGrid.Templates::<version>`.

## What it writes

- A Blazor Web App for .NET 10, interactive on the server on every page, as `dotnet new blazor --interactivity Server
  --all-interactive --empty` writes it, with the grid's package at exactly this package's version and its stylesheet
  component in the head.
- One page: 1,000 invented trades in an ExGrid, with sorting, filtering, selection and copy as the grid gives them.
- Under `--chrome mudblazor`: `ExGrid.MudBlazor` at the same version, and MudBlazor at the version the family is
  built and tested with.

The application it writes is built, started and opened in a browser from this very package before the package is
published.

## Requirements

The .NET 10 SDK or newer. Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac are the browsers the family supports.

## License

[MIT](https://github.com/exgrid/ex-grid/blob/main/LICENSE).
