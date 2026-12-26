using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using ExGrid.Data;
using ExSheet.Engine;
using static ExBoard.SheetCells;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>One entry of a Sheet's <c>highlight</c> (ADR-0896): a look on the cells its Formula holds on, or a paint of every number
/// of its range.</summary>
public sealed class SheetSpecHighlight
{
    internal SheetSpecHighlight(GridLook? look, GridPaint? paint, string? when, ConditionalFormat rule)
    {
        Look = look;
        Paint = paint;
        When = when;
        Rule = rule;
    }

    /// <summary>The look, or null for a paint.</summary>
    public GridLook? Look { get; }

    /// <summary>The paint, or null for a look.</summary>
    public GridPaint? Paint { get; }

    /// <summary>The Formula a look falls by, written for the first cell of its range; null for a paint.</summary>
    public string? When { get; }

    /// <summary>What it is in the Sheet: a Conditional Format over its range.</summary>
    public ConditionalFormat Rule { get; }
}

/// <summary>
/// A Sheet's <c>highlight</c> (ADR-0896 section 3): each entry a Conditional Format, judged by the engine and changed by the user as any
/// other is. The Script Core's <c>sheet-highlight.ts</c>, held to the same words by the shared cases.
/// </summary>
internal static partial class SheetHighlighting
{
    // How many cells of a range that ends are asked for a look on an empty one.
    private const long CellsAsked = 100_000;

    private static readonly string[] Keys = ["range", "when", "look", "paint"];

    /// <summary>The <c>highlight</c> of <paramref name="sheet"/>, the Sheet <paramref name="name"/>, standing at <paramref name="path"/>;
    /// none where it writes none. <paramref name="rangeOf"/> and <paramref name="formulaOf"/> read a range and a Formula as the
    /// Sheet's formats and cells do, refused under the path given.</summary>
    public static IReadOnlyList<SheetSpecHighlight> Read(JsonElement sheet, string name, string path, Func<string, string, CellRange> rangeOf, Func<string, string, Entry> formulaOf)
    {
        if (!sheet.TryGetProperty("highlight", out var list))
            return [];
        if (list.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException(path, "A Sheet lists what it highlights in 'highlight', the first look that holds deciding.");
        return [.. list.EnumerateArray().Select((entry, i) => ReadEntry(entry, name, $"{path}[{i}]", rangeOf, formulaOf))];
    }

    private static SheetSpecHighlight ReadEntry(JsonElement entry, string sheet, string path, Func<string, string, CellRange> rangeOf, Func<string, string, Entry> formulaOf)
    {
        if (entry.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "An entry of 'highlight' is an object.");
        BoardSpec.Members(entry, Keys, path, "An entry of a Sheet's 'highlight'");
        if (!entry.TryGetProperty("range", out var written) || written.ValueKind != JsonValueKind.String)
            throw new BoardRefusedException($"{path}.range", "A highlight names its cells in 'range', such as D2:D9.");
        var range = rangeOf(written.GetString()!, $"{path}.range");
        var painted = entry.TryGetProperty("paint", out var paint);
        if (entry.TryGetProperty("look", out var look) == painted)
        {
            throw new BoardRefusedException(path,
                "An entry of 'highlight' has a 'look', for the cells its 'when' holds on, or a 'paint', of every number of its range.");
        }
        var tested = entry.TryGetProperty("when", out var when);
        if (painted)
        {
            var how = GridHighlighting.PaintNamed(paint, path);
            return tested
                ? throw new BoardRefusedException($"{path}.when", "A paint shows every number against the others, so it takes no 'when'; a 'look' does.")
                : new SheetSpecHighlight(null, how, null, new ConditionalFormat([range], ConditionOf(how)));
        }
        var named = GridHighlighting.LookNamed(look, path, "cell");
        if (!tested || when.ValueKind != JsonValueKind.String || !when.GetString()!.StartsWith('='))
        {
            throw new BoardRefusedException($"{path}.when",
                $"A look says which cells it falls on in 'when', a Formula written for the range's first cell, such as \"={range.First}<0\".");
        }
        var formula = formulaOf(when.GetString()!, $"{path}.when").Formula ?? throw new InvalidOperationException("Internal: a Formula was read as a constant.");
        if (FormulaEntry.References(formula, sheet).Select(reference => reference.LinkedColumn).FirstOrDefault(column => column is not null) is { } read)
        {
            throw new BoardRefusedException($"{path}.when",
                $"The Formula {formula} reads input '{read.Table}', which a highlight cannot; write that in a cell and read the cell.");
        }
        return new SheetSpecHighlight(named, null, formula, new ConditionalFormat([range], new FormulaCondition(formula), LookOf(named)));
    }

    // Excel's three presets, as the Script Core paints a grid's (ADR-0896 section 5).
    private static ConditionalLook LookOf(GridLook look)
    {
        var (font, fill) = look switch
        {
            GridLook.Bad => (0x9C0006, 0xFFC7CE),
            GridLook.Warning => (0x9C5700, 0xFFEB9C),
            GridLook.Good => (0x006100, 0xC6EFCE),
            _ => throw new InvalidOperationException($"Internal: '{look}' is no look."),
        };
        return new ConditionalLook { FontColour = CellColour.FromRgb(font), Fill = CellFill.Solid(CellColour.FromRgb(fill)) };
    }

    private static FormatCondition ConditionOf(GridPaint paint)
    {
        const int red = 0xF8696B, yellow = 0xFFEB84, green = 0x63BE7B, white = 0xFFFFFF, blue = 0x5A8AC6;
        static CellColour Of(int rgb) => CellColour.FromRgb(rgb);
        static ColourScaleCondition OverYellow(int low, int high) =>
            new([ColourScalePoint.Min(Of(low)), ColourScalePoint.Percentile(50, Of(yellow)), ColourScalePoint.Max(Of(high))]);
        return paint switch
        {
            GridPaint.Bar => new DataBarCondition(Of(0x638EC6)) { NegativeColour = Of(red), AxisColour = Of(0x7F7F7F) },
            GridPaint.HighGood => OverYellow(red, green),
            GridPaint.LowGood => OverYellow(green, red),
            GridPaint.Strength => new ColourScaleCondition([ColourScalePoint.Min(Of(white)), ColourScalePoint.Max(Of(blue))]),
            _ => throw new InvalidOperationException($"Internal: '{paint}' is no paint."),
        };
    }

    /// <summary>The Conditional Formats of <paramref name="highlight"/>, in their precedence: the looks first, since a look stands over
    /// the ground a paint gives.</summary>
    public static IEnumerable<ConditionalFormat> Rules(IReadOnlyList<SheetSpecHighlight> highlight) =>
        highlight.Where(entry => entry.Look is not null).Concat(highlight.Where(entry => entry.Look is null)).Select(entry => entry.Rule);

    /// <summary>What the Board's highlights of <paramref name="view"/> do, in words, each look with how many cells it falls on now; one
    /// the user has changed since is theirs, and not told. Empty where there is none.</summary>
    public static string Said(BoundSheetView view)
    {
        var shown = view.Computed;
        var entries = ((BoardSheetView)view.View).Sheet.Sheets
            .SelectMany(spec => shown.Find(spec.Name) is { } sheet
                ? spec.Highlight.Where(entry => sheet.ConditionalFormats.Contains(entry.Rule)).Select(entry => (Sheet: sheet, Entry: entry)) : [])
            .ToList();
        if (entries.Count == 0)
            return "";
        // Each rule is asked alone, of a Workbook of its own.
        var judged = entries.Exists(one => one.Entry.Look is not null) ? view.ToWorkbook() : null;
        return $" Highlighted: {Told(entries, one =>
        {
            var range = NameOf(shown, one.Sheet, one.Entry.Rule.Ranges[0]);
            return one.Entry.Look is { } look
                ? $"{range} marked {GridHighlighting.Written(look)} where {one.Entry.When}{Held(judged!, one.Sheet.Name, one.Entry)}"
                : $"{range} {GridHighlighting.Painted(one.Entry.Paint!.Value)}";
        })}.";
    }

    [GeneratedRegex(@"\b(?:TODAY|NOW)\(", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ReadsTheDay();

    // A look on no cell, one on nearly all and one on empty cells is how a Formula written the wrong way round, or for another cell, is
    // seen.
    private static string Held(Workbook workbook, string name, SheetSpecHighlight entry)
    {
        var sheet = workbook.Find(name)!;
        var range = entry.Rule.Ranges[0];
        var used = UsedIn(sheet, range);
        // What waits for the day is judged on the screen.
        if (ReadsTheDay().IsMatch(entry.When!) || used.Exists(address => Waits(new CellPlace(sheet, address))))
            return "";
        workbook.Do(name, SheetEdit.SetConditionalFormats([entry.Rule]));
        bool Marked(CellAddress address) => !sheet.GetLook(address).IsEmpty;
        var marked = used.Count(Marked);
        var filled = used.ToHashSet();
        var empty = !range.IsWholeColumns && !range.IsWholeRows && range.CellCount <= CellsAsked
            ? range.Cells().Count(address => !filled.Contains(address) && Marked(address)) : 0;
        var cells = marked == 0 ? $"none of {Count(used.Count, "cell")}" : string.Create(CultureInfo.InvariantCulture, $"{marked:N0} of {Count(used.Count, "cell")}");
        return $" ({cells}{(empty == 0 ? "" : $", and {Count(empty, "empty one")}")})";
    }
}
