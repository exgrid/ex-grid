namespace ExGrid.Docs;

/// <summary>
/// The Feature matrix's rows written by hand (ADR-0110): where the family runs, and what a reader calls each
/// seam a Wrapper can draw. Every row cites the record that decides it, and the build reads this class: a row
/// that is not text, cites nothing or cites a record that does not exist, a seam of a Wrapper's Chrome with no
/// title here, and a title for no seam stop it. A row says only what its record says: change the record first,
/// and this row with it (CLAUDE.md, "The Docs Site moves with the change").
/// </summary>
internal static class FeatureMatrixByHand
{
    /// <summary>
    /// Where the family runs. The hosting rows say what the README and the Installation page say, and no more:
    /// a claim about Blazor Server is made by its own decision (Definition of Done §24).
    /// </summary>
    public static IReadOnlyList<MatrixFact> WhereItRuns { get; } =
    [
        new("React", "Every product runs under React 19, from the npm packages under @ex-grid, with Wrappers for Mantine and for MUI. The same Script Core draws the grid under React and under Blazor, so the keys, the refusals and the stylesheet are the same. The tables below this one are read from the Blazor packages.",
            ["ADR-0370", "ADR-0390"]),
        new(".NET", "The NuGet packages target net10.0 and net11.0 and run on .NET 10 and .NET 11, reading numbers and dates the same on both.", ["ADR-0022", "ADR-0560"]),
        new("Browsers", "Chrome, Edge, Firefox 153 or later, and Safari 26 or later on a Mac. Chrome on Android and Safari on the iPhone and the iPad are in the target, and are not yet verified.",
            ["ADR-0017"]),
        new("Devices", "A desktop, with a keyboard and a mouse, on Windows, macOS or Linux. Touch and phones are in the target: ordinary work, editing included, completed by touch alone. Since 0.6.0 the grid follows its box as it narrows, and a tap, a double tap that edits in a dialog, a long press with its Copy and Paste, the Selection Handle that drags a range, resizing and moving a column from its menu, a Fill previewed before Apply, and pointing at cells while a Formula is typed work by touch in ExGrid and ExSheet, and ExPivot's Field List drags by touch. This is checked in Chrome's touch emulation, and on a real iPhone in Safari for paste and editing only; it is not checked on an Android phone or an iPad, so a touch device is not yet a verified platform. A pen is outside the first delivery.",
            ["ADR-0045", "ADR-0700"]),
        new("Direction", "Left to right. Right-to-left text in a cell is shown as Excel shows it on a left-to-right sheet; the columns never flow from the right.",
            ["ADR-0031"]),
        new("WebAssembly", "ExGrid is verified under WebAssembly.", ["ADR-0041"]),
        new("Blazor Server", "Every browser test also runs under Blazor Server.", ["DoD §24"]),
        new("Licence", "MIT, for every package.", ["ADR-0042"]),
        new("Maturity", "0.1.0 is the first stable version, signed off against the Definition of Done. Each version after it is published first as betas, x.y.z-beta.N, and release candidates, x.y.z-rc.N, whose API may change from one to the next, and its stable version waits for its own sign-off. Being 0.x, a stable version promises the sign-off, not a frozen API.",
            ["ADR-0042", "ADR-0200", "ADR-0205", "DoD Step 7"]),
    ];

    /// <summary>
    /// The Wrappers whose Chrome the matrix reads, each for its own interface's seams, with the records that
    /// decide what it draws. ExSheet.MudBlazor's grid seams are ExGrid.MudBlazor's, which its Chrome hands them to.
    /// ExBoard has no Wrapper of its own: its views are the other products', each under the Chrome it is given.
    /// </summary>
    public static IReadOnlyList<MatrixWrapper> Wrappers { get; } =
    [
        new("ExGrid.MudBlazor", "ExGrid.MudBlazor.MudGridChrome", "ExGrid.Chrome.IGridChrome", ["ADR-0030", "DoD §23"]),
        new("ExSheet.MudBlazor", "ExSheet.MudBlazor.MudSheetChrome", "ExSheet.ISheetChrome", ["ADR-0071"]),
        new("ExPivot.MudBlazor", "ExPivot.MudBlazor.MudPivotChrome", "ExPivot.Chrome.IPivotChrome", ["ADR-0062"]),
        new("ExChart.MudBlazor", "ExChart.MudBlazor.MudChartChrome", "ExChart.Chrome.IChartChrome", ["ADR-0281"]),
    ];

    /// <summary>What a reader calls each seam, and the decision that made it.</summary>
    public static IReadOnlyList<MatrixSurface> Surfaces { get; } =
    [
        new("IGridChrome.FilterPanel", "The filter panel", ["ADR-0009", "ADR-0044"]),
        new("IGridChrome.ColumnMenu", "The column menu", ["ADR-0010", "ADR-0044"]),
        new("IGridChrome.ContextMenu", "The Context Menu", ["ADR-0036"]),
        new("IGridChrome.CellEditor", "The Cell Editor", ["ADR-0010", "ADR-0030"]),
        new("IGridChrome.FindPanel", "The find panel", ["ADR-0055"]),
        new("IGridChrome.LoadingIndicator", "The loading indicator", ["ADR-0010"]),
        new("IGridChrome.NameBox", "The Formula Bar's Name Box", ["ADR-0051"]),
        new("IGridChrome.FormulaBarText", "The Formula Bar's text field", ["ADR-0051"]),
        new("IGridChrome.EditorCompletion", "The completion list and argument hint", ["ADR-0051"]),
        new("IGridChrome.Stylesheets", "The notice that the page holds another version of the Wrapper's stylesheet", ["ADR-0123"]),
        new("IGridChrome.Words", "The words a refusal is announced in", ["ADR-0203"]),
        new("IGridChrome.ScriptSlots", "The parts the Wrapper draws when the TypeScript core draws the grid", ["ADR-0410"]),
        new("ISheetChrome.FormatCells", "Format Cells", ["ADR-0071"]),
        new("ISheetChrome.ToolbarItem", "The Sheet Toolbar's items", ["ADR-0100"]),
        new("ISheetChrome.SheetTab", "A Sheet Tab's face", ["ADR-0331"]),
        new("ISheetChrome.SheetTabAdd", "The button that adds a Sheet", ["ADR-0331"]),
        new("ISheetChrome.SheetScriptSlots", "The parts of the Sheet's own the Wrapper draws when the TypeScript core draws the Sheet", ["ADR-0410"]),
        new("IPivotChrome.GridChrome", "The report's grid, dressed by ExGrid.MudBlazor's Chrome", ["ADR-0061", "ADR-0062"]),
        new("IPivotChrome.FieldList", "The PivotTable Fields pane", ["ADR-0061"]),
        new("IPivotChrome.ReportFilters", "The report filter band", ["ADR-0061"]),
        new("IPivotChrome.Toolbar", "The Pivot Toolbar", ["ADR-0061"]),
        new("IPivotChrome.Menu", "A placed field's menu, and the Layout menu", ["ADR-0061"]),
        new("IPivotChrome.ItemFilter", "Filter…, a field's Items to tick", ["ADR-0061"]),
        new("IPivotChrome.FieldSettings", "Field Settings…", ["ADR-0061"]),
        new("IPivotChrome.ValueFieldSettings", "Value Field Settings…", ["ADR-0061"]),
        new("IPivotChrome.LabelFilter", "Label Filters… and Date Filters…", ["ADR-0641", "ADR-0882"]),
        new("IPivotChrome.ValueFilter", "Value Filters… and Top 10…", ["ADR-0641"]),
        new("IPivotChrome.Group", "Group…", ["ADR-0783"]),
        new("IPivotChrome.CalculatedField", "Calculated Field…", ["ADR-0914"]),
        new("IPivotChrome.ConditionalFormats", "Conditional Formatting…", ["ADR-0913"]),
        new("IPivotChrome.EmptyCells", "Empty Cells…", ["ADR-0885"]),
        new("IPivotChrome.SaveReport", "Save Report As…", ["ADR-0887"]),
        new("IPivotChrome.DetailsTabs", "Show Details' tabs at the report's foot", ["ADR-0059"]),
        new("IPivotChrome.DetailsDialog", "Show Details' dialog", ["ADR-0059"]),
        new("IPivotChrome.StaleReport", "The Stale Report's notice", ["ADR-0067"]),
        new("IPivotChrome.Stylesheets", "The notice that the page holds another version of the Wrapper's stylesheet", ["ADR-0123"]),
        new("IPivotChrome.ScriptSlots", "The parts the Wrapper draws when the TypeScript core draws the pivot", ["ADR-0410"]),
        new("IChartChrome.Toolbar", "The chart's toolbar: Chart Filters' range, the axis switch, the reset and the download menu", ["ADR-0281"]),
        new("IChartChrome.Menu", "The chart's context menu", ["ADR-0281"]),
        new("IChartChrome.ScriptSlots", "The parts the Wrapper draws when the TypeScript core draws the chart", ["ADR-0410"]),
    ];
}
