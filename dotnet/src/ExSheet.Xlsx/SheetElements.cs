using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// What a worksheet's element the file layer does not read holds that the Open Report says (ADR-0330 §4): what changes how
/// the Sheet looks or prints, or what else it held. Every file Excel writes carries elements in a form that holds nothing
/// of the kind — its margins at their defaults, its phonetic settings, the error marks a user dismissed, its dimension —
/// and those are not listed, so a plain file's report is empty and a listed entry means something was left behind.
/// </summary>
internal static class SheetElements
{
    /// <summary>Excel's default margins, in inches: left, right, top, bottom, header, footer.</summary>
    private static readonly (string Name, double Inches)[] DefaultMargins =
        [("left", 0.7), ("right", 0.7), ("top", 0.75), ("bottom", 0.75), ("header", 0.3), ("footer", 0.3)];

    /// <summary>What says a sheet's protection has a password: the legacy 16-bit hash, or the salted one of newer files.</summary>
    private static readonly string[] PasswordAttributes = ["password", "algorithmName", "hashValue", "saltValue", "spinCount"];

    /// <summary>What a protected sheet refuses unless its <c>sheetProtection</c> writes the attribute as false (ECMA-376 Part 1, §18.3.1.85).</summary>
    private static readonly string[] LockedByDefault =
    [
        "formatCells", "formatColumns", "formatRows", "insertColumns", "insertRows", "insertHyperlinks", "deleteColumns", "deleteRows",
        "sort", "autoFilter", "pivotTables",
    ];

    /// <summary>What a protected sheet allows unless its <c>sheetProtection</c> writes the attribute as true: selecting its cells.</summary>
    private static readonly string[] AllowedByDefault = ["selectLockedCells", "selectUnlockedCells"];

    /// <summary>
    /// The colour a worksheet's tab wears (<c>&lt;sheetPr&gt;&lt;tabColor&gt;</c>; ADR-0735 §1), as the file writes it, or
    /// null for none: <c>rgb</c>, <c>theme</c> or <c>indexed</c> with its <c>tint</c>, and automatic for <c>auto</c> or a
    /// colour the file writes in no form it has. The reader resolves it with the file's theme and palette.
    /// </summary>
    public static XlsxColor? TabColourOf(IEnumerable<XlsxElement> elements)
    {
        var tab = elements.FirstOrDefault(e => e.Name == "sheetPr")?.Children.FirstOrDefault(c => c.Name == "tabColor");
        if (tab is null) return null;
        var tint = tab.Attribute("tint") is { } tintText ? Number(tintText) : 0;
        // A tint the file writes as no number leaves the colour unread, said as one it cannot show.
        if (double.IsNaN(tint) || tint < -1 || tint > 1 || True(tab.Attribute("auto"))) return XlsxColor.Automatic;
        if (tab.Attribute("rgb") is { } rgb)
        {
            if (rgb.Length is not (6 or 8) || !uint.TryParse(rgb, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var value))
                return XlsxColor.Automatic;
            return new XlsxColor(XlsxColorKind.Rgb, rgb.Length == 6 ? 0xFF000000 | value : value, tint);
        }
        static uint? Index(string? text) =>
            text is { Length: >= 1 and <= 4 } && text.All(char.IsAsciiDigit) ? uint.Parse(text, CultureInfo.InvariantCulture) : null;
        if (Index(tab.Attribute("theme")) is { } theme) return new XlsxColor(XlsxColorKind.Theme, theme, tint);
        if (Index(tab.Attribute("indexed")) is { } indexed) return new XlsxColor(XlsxColorKind.Indexed, indexed, tint);
        return XlsxColor.Automatic;
    }

    /// <summary>Whether the worksheet's elements say the sheet is protected (<c>&lt;sheetProtection sheet="1"&gt;</c>; ADR-0650).</summary>
    public static bool ProtectsSheet(IEnumerable<XlsxElement> elements) =>
        elements.Any(e => e.Name == "sheetProtection" && True(e.Attribute("sheet")));

    /// <summary>Whether a worksheet's groups have their summary above their rows, and left of their columns (<c>&lt;sheetPr&gt;&lt;outlinePr&gt;</c>; ADR-0820 §2).</summary>
    public static (bool Above, bool Left) SummariesOf(IEnumerable<XlsxElement> elements)
    {
        var outline = elements.FirstOrDefault(e => e.Name == "sheetPr")?.Children.FirstOrDefault(c => c.Name == "outlinePr");
        return (False(outline?.Attribute("summaryBelow")), False(outline?.Attribute("summaryRight")));
    }

    /// <summary>
    /// The panes the worksheet's first <c>&lt;sheetView&gt;</c> freezes (ADR-0730 §5), read from its <c>&lt;pane&gt;</c>: a
    /// <c>frozen</c> or <c>frozenSplit</c> pane freezes the rows above its split, <c>ySplit</c> rows below the view's
    /// top-left cell, and the columns left of it, <c>xSplit</c> columns right of that cell. A view with no pane freezes
    /// nothing. <c>NotCarried</c> is what the Open Report says of the file's panes: <c>split</c> for panes split and not
    /// frozen, which open unsplit; <c>scrolled</c> for frozen panes whose view starts below row 1 or right of column A, whose
    /// rows and columns before it open frozen too; <see langword="null"/> where they are carried as they were.
    /// </summary>
    public static (int Rows, int Columns, string? NotCarried) FrozenPanesOf(IEnumerable<XlsxElement> elements)
    {
        var view = elements.FirstOrDefault(e => e.Name == "sheetViews")?.Children.FirstOrDefault(v => v.Name == "sheetView");
        var pane = view?.Children.FirstOrDefault(p => p.Name == "pane");
        if (view is null || pane is null) return (0, 0, null);
        if (pane.Attribute("state") is not ("frozen" or "frozenSplit")) return (0, 0, "split");
        CellAddress? origin = ExSheet.Engine.CellAddress.TryParse(view.Attribute("topLeftCell"), out var topLeft) ? topLeft : null;
        // A count of rows or columns, as a frozen pane writes it; anything else freezes nothing on that axis.
        int Split(string name) =>
            pane.Attribute(name) is { Length: >= 1 and <= 7 } value && value.All(char.IsAsciiDigit)
                ? int.Parse(value, NumberStyles.None, CultureInfo.InvariantCulture) : 0;
        var ySplit = Split("ySplit");
        var xSplit = Split("xSplit");
        var above = ySplit > 0 && origin is { } a ? a.Row : 0;
        var left = xSplit > 0 && origin is { } l ? l.Column : 0;
        var rows = Math.Min(ySplit == 0 ? 0 : above + ySplit, Sheet.RowCount - 1);
        var columns = Math.Min(xSplit == 0 ? 0 : left + xSplit, Sheet.ColumnCount - 1);
        return (rows, columns, above > 0 || left > 0 ? "scrolled" : null);
    }

    /// <summary>What <paramref name="element"/> holds that is not carried, each kind with a detail; nothing when it holds none.</summary>
    public static IEnumerable<(NotCarriedKind Kind, string? Detail)> NotCarried(XlsxElement element)
    {
        switch (element.Name)
        {
            // Nothing a Sheet shows or prints: the used range, the sheet's default row (judged below), phonetic settings,
            // dismissed error marks, calculation flags.
            case "dimension" or "phoneticPr" or "ignoredErrors" or "sheetCalcPr":
                break;
            case "sheetFormatPr":
                // Rows hidden by default (zeroHeight) are carried as hidden rows, read by the file layer (ADR-0731 §1).
                if (True(element.Attribute("customHeight"))) yield return (NotCarriedKind.RowHeights, null);
                // Excel's own base width is 8 characters, which the default 8.43 is; any other default is the Sheet's own.
                if (element.Attribute("defaultColWidth") is not null || element.Attribute("baseColWidth") is { } b && b != "8")
                    yield return (NotCarriedKind.DefaultColumnWidth, null);
                break;
            case "sheetViews":
                if (element.Children.Any(ViewSetsAnything)) yield return (NotCarriedKind.View, null);
                break;
            case "sheetPr":
                if (element.Children.Any(c => c.Name == "pageSetUpPr" && True(c.Attribute("fitToPage")))) yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "pageMargins":
                if (DefaultMargins.Any(m => element.Attribute(m.Name) is { } v && Number(v) is var inches && inches != m.Inches))
                    yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "printOptions":
                if (new[] { "horizontalCentered", "verticalCentered", "headings", "gridLines" }.Any(a => True(element.Attribute(a))))
                    yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "pageSetup":
                if (PageSetupSetsAnything(element)) yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "headerFooter":
                if (element.Children.Any(c => !string.IsNullOrWhiteSpace(c.Text))) yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "rowBreaks" or "colBreaks":
                if (element.Children.Any(c => c.Name == "brk") || element.ChildrenCut) yield return (NotCarriedKind.PrintSettings, null);
                break;
            case "extLst":
                // Each extension by what it holds: Excel 2010's conditional formatting, validation, sparklines, slicers.
                foreach (var held in element.Children.Where(e => e.Name == "ext").SelectMany(e => e.Children))
                {
                    foreach (var kind in NotCarried(held)) yield return kind;
                }
                break;
            case "mergeCells": yield return (NotCarriedKind.MergedCells, null); break;
            case "conditionalFormatting" or "conditionalFormattings": yield return (NotCarriedKind.ConditionalFormatting, null); break;
            case "dataValidations": yield return (NotCarriedKind.DataValidation, null); break;
            case "legacyDrawing": yield return (NotCarriedKind.NotesAndComments, null); break;
            case "hyperlinks": yield return (NotCarriedKind.Hyperlinks, null); break;
            case "drawing" or "picture" or "oleObjects" or "controls" or "legacyDrawingHF" or "sparklineGroups": yield return (NotCarriedKind.PicturesAndCharts, null); break;
            case "sheetProtection":
                // The protection itself is carried (ADR-0650): the Sheet opens protected. What ExSheet's protection has no
                // place for is said. An element that does not protect the sheet (sheet left out, or false) holds nothing.
                if (!True(element.Attribute("sheet"))) break;
                if (PasswordAttributes.Any(a => element.Attribute(a) is not null)) yield return (NotCarriedKind.Protection, "password");
                if (LockedByDefault.Any(a => False(element.Attribute(a))) || AllowedByDefault.Any(a => True(element.Attribute(a))))
                    yield return (NotCarriedKind.Protection, "allowances");
                break;
            case "protectedRanges": yield return (NotCarriedKind.Protection, "ranges"); break;
            // The AutoFilter is read whole by the file layer and carried (ADR-0733 §1); a sort state beside it is not.
            case "sortState": yield return (NotCarriedKind.AutoFilter, "sortState"); break;
            case "tableParts": yield return (NotCarriedKind.ExcelTable, null); break;
            case "slicerList" or "timelineRefs": yield return (NotCarriedKind.Slicers, null); break;
            default: yield return (NotCarriedKind.Other, element.Name); break;
        }
    }

    /// <summary>
    /// Whether a <c>&lt;sheetView&gt;</c> changes how the Sheet looks beyond what is carried: gridlines, headings, zeros or
    /// outline symbols hidden, Formulas shown, right to left, a zoom, a page layout. The selection and the scroll position change nothing;
    /// panes are carried, and what of them is not is said on its own (<see cref="NotCarriedKind.FrozenPanes"/>; ADR-0730).
    /// </summary>
    private static bool ViewSetsAnything(XlsxElement view) =>
        view.Name == "sheetView"
        && (False(view.Attribute("showGridLines")) || False(view.Attribute("showRowColHeaders")) || False(view.Attribute("showZeros"))
            || False(view.Attribute("showOutlineSymbols"))
            || True(view.Attribute("showFormulas")) || True(view.Attribute("rightToLeft"))
            || view.Attribute("zoomScale") is { } zoom && zoom != "100"
            || view.Attribute("view") is { } layout && layout != "normal");

    /// <summary>
    /// Whether a <c>&lt;pageSetup&gt;</c> sets anything beyond Excel's defaults (ECMA-376 Part 1, §18.3.1.63). Letter (1) and
    /// A4 (9), the paper Excel writes by the machine's locale, are not counted; any other paper, or a size of its own, is.
    /// The printer's resolution and its settings part are the printer's, and are not counted.
    /// </summary>
    private static bool PageSetupSetsAnything(XlsxElement element) => element.Attributes.Any(a => a.Key switch
    {
        "horizontalDpi" or "verticalDpi" or "id" or "usePrinterDefaults" => false,
        "paperSize" => a.Value is not ("1" or "9"),
        "orientation" => a.Value is not ("default" or "portrait"),
        "scale" => a.Value != "100",
        "fitToWidth" or "fitToHeight" or "firstPageNumber" or "copies" => a.Value != "1",
        "pageOrder" => a.Value != "downThenOver",
        "cellComments" => a.Value != "none",
        "errors" => a.Value != "displayed",
        "blackAndWhite" or "draft" or "useFirstPageNumber" => True(a.Value),
        _ => true,
    });

    private static bool True(string? value) => value is "1" or "true";

    private static bool False(string? value) => value is "0" or "false";

    /// <summary>A margin in inches; one that does not read as a number differs from every default.</summary>
    private static double Number(string value) =>
        double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) ? number : double.NaN;
}
