using global::MudBlazor;

namespace ExSheet.MudBlazor;

/// <summary>The Material picture a Toolbar Item shows under the MudBlazor Chrome (ADR-0100), over either core.</summary>
internal static class MudToolbarIcons
{
    /// <summary>The picture for <paramref name="icon"/>, or null for one Material has none for.</summary>
    internal static string? IconOf(ToolbarIcon icon) => icon switch
    {
        ToolbarIcon.Bold => Icons.Material.Filled.FormatBold,
        ToolbarIcon.Italic => Icons.Material.Filled.FormatItalic,
        ToolbarIcon.Underline => Icons.Material.Filled.FormatUnderlined,
        ToolbarIcon.Strikethrough => Icons.Material.Filled.StrikethroughS,
        ToolbarIcon.FontColour => Icons.Material.Filled.FormatColorText,
        ToolbarIcon.Fill => Icons.Material.Filled.FormatColorFill,
        ToolbarIcon.Borders => Icons.Material.Filled.BorderBottom,
        ToolbarIcon.AlignLeft => Icons.Material.Filled.FormatAlignLeft,
        ToolbarIcon.AlignCenter => Icons.Material.Filled.FormatAlignCenter,
        ToolbarIcon.AlignRight => Icons.Material.Filled.FormatAlignRight,
        ToolbarIcon.AlignTop => Icons.Material.Filled.VerticalAlignTop,
        ToolbarIcon.AlignMiddle => Icons.Material.Filled.VerticalAlignCenter,
        ToolbarIcon.AlignBottom => Icons.Material.Filled.VerticalAlignBottom,
        ToolbarIcon.DecreaseIndent => Icons.Material.Filled.FormatIndentDecrease,
        ToolbarIcon.IncreaseIndent => Icons.Material.Filled.FormatIndentIncrease,
        ToolbarIcon.WrapText => Icons.Material.Filled.WrapText,
        ToolbarIcon.MergeCells => MergeCells,
        ToolbarIcon.IncreaseFontSize => Icons.Material.Filled.TextIncrease,
        ToolbarIcon.DecreaseFontSize => Icons.Material.Filled.TextDecrease,
        ToolbarIcon.Percent => Icons.Material.Filled.Percent,
        ToolbarIcon.FormatCells => Icons.Material.Outlined.TableChart,
        _ => null,
    };

    // Material's icons have no merged cells, so they are drawn here at its 24 by 24: a table's rows of two cells, and between
    // them one cell across with an arrow in from each side.
    private const string MergeCells =
        "<path d=\"M3 4v16h18V4H3zm2 2h6v2H5V6zm8 0h6v2h-6V6zM5 10h14v4H5v-4zm0 6h6v2H5v-2zm8 0h6v2h-6v-2z"
        + "M7 11.25v1.5h2.25v1L11 12l-1.75-1.75v1zM17 11.25v1.5h-2.25v1L13 12l1.75-1.75v1z\"/>";

    /// <summary>The text shown in place of a picture: Material has none for the comma style, which shows Excel's.</summary>
    internal static string? TextOf(ToolbarIcon icon) => icon == ToolbarIcon.Comma ? "," : null;
}
