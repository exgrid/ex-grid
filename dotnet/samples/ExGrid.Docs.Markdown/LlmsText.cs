namespace ExGrid.Docs.Markdown;

/// <summary>
/// What <c>llms.txt</c> says before its links, written by hand: the one part of the site's text that
/// no page draws. It says what the family is in the words of the site's start page, and what a reader
/// that was only handed this file needs to know to use the rest.
/// </summary>
internal static class LlmsText
{
    /// <summary>What the family is, in a sentence.</summary>
    public const string Summary =
        "ExGrid is a family of Excel-like components for React and Blazor, MIT-licensed: ExGrid (a grid with a spreadsheet's " +
        "selection, keyboard and clipboard, virtualised on both axes), ExSheet (a sheet with Formulas), ExPivot (Excel's " +
        "PivotTable), ExChart (charts drawn as SVG) and ExBoard (grids, pivots, charts, sheets and figures laid out from JSON). It is built for " +
        "reading money and risk numbers, and refuses rather than guesses.";

    /// <summary>What to know before following a link.</summary>
    /// <param name="asOf">What the site is the documentation of.</param>
    public static IEnumerable<string> Notes(string asOf)
    {
        yield return $"This file lists the documentation at {DocsBuild.Site} as Markdown, as of {asOf}. " +
            "The site itself is an application that runs in a browser, so fetching one of its pages returns no text: " +
            "read the files listed here instead. Each is the page as it is drawn, with every Example's code under Blazor and under React.";
        yield return "- The npm packages are `@ex-grid/*` (`@ex-grid/react` first; `@ex-grid/mantine` and `@ex-grid/mui` are its design-system " +
            "Wrappers). The NuGet packages are `ExGrid`, `ExSheet`, `ExPivot`, `ExChart`, `ExBoard` and `ExGrid.Data`, with `*.MudBlazor` " +
            "Wrappers. Every package of the family carries one version; install them all at the same one.\n" +
            "- The documentation describes one version, named above. Check it against the version the project you work in has " +
            "installed before relying on a parameter or a default: the Release notes say what changed in each version.\n" +
            "- A page's address is its route with `.md` added: `exgrid/clipboard.md` for `/exgrid/clipboard`, and `index.md` for the start page. " +
            "The API reference links a page for every public type of the .NET packages. For the TypeScript packages, the types an " +
            "installed package ships (`node_modules/@ex-grid/*/dist/index.d.ts`) are the surface.\n" +
            "- The same text is served to a client of the Model Context Protocol by `@ex-grid/mcp` on npm and `ExGrid.Mcp` on NuGet, " +
            "one server in two packages that carries the text of its own version and opens no connection: " +
            $"{DocsBuild.Site}{PageAsText.FileOf("ai")} says how a client starts it.\n" +
            "- The words the pages use on purpose (Focus, Extent, Consumer, Chrome, Wrapper, Overlay, Window) are defined in the glossary, " +
            $"{DocsBuild.Repository}/blob/main/CONTEXT.md.";
    }
}
