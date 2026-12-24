using System.Text.Json;
using ExGrid.Columns;

namespace ExGrid.Components;

/// <summary>What a grid's wrapped columns are counted by, as the bridge sends it (<c>rowFitOf</c>, ADR-0872): its numbers,
/// and the widths of the font the browser measured, each glyph's regular and bold ones side by side.</summary>
internal static class ScriptRowFit
{
    internal static GridRowFitTerms Read(JsonElement json) => new(
        json.GetProperty("rowHeightPx").GetDouble(), json.GetProperty("linePitchPx").GetDouble(), json.GetProperty("linesInRow").GetInt32(),
        [.. json.GetProperty("columns").EnumerateArray().Select(column => new GridRowFitColumn(
            column.GetProperty("column").GetString() ?? throw new InvalidOperationException("Internal: the bridge sent a wrapped column with no name."),
            column.GetProperty("roomPx").GetDouble(),
            column.TryGetProperty("maxLines", out var maxLines) ? maxLines.GetInt32() : null))],
        Metrics(json.GetProperty("text"), json.GetProperty("boldText"), json.GetProperty("glyphs")));

    private static CellTextMetrics Metrics(JsonElement text, JsonElement bold, JsonElement glyphs)
    {
        static double Of(JsonElement widths, string name) => widths.GetProperty(name).GetDouble();
        var metrics = new CellTextMetrics(
            Of(text, "wideWidthPx"), Of(text, "digitWidthPx"), Of(text, "narrowWidthPx"), Of(text, "fullWidthPx"), Of(text, "cellHorizontalPaddingPx"),
            Of(bold, "wideWidthPx"), Of(bold, "digitWidthPx"), Of(bold, "narrowWidthPx"), Of(text, "otherWidthPx"), Of(bold, "otherWidthPx"));
        // The widths are the ones the text is painted at, so the table is scaled by nothing.
        return glyphs.GetArrayLength() == 0 ? metrics : metrics.WithGlyphWidths(new GlyphWidthTable(1, glyphs.EnumerateArray().Select(glyph =>
            (char.ConvertFromUtf32(glyph[0].GetInt32()), glyph[1].GetDouble(), glyph[2].GetDouble()))), 1);
    }
}
