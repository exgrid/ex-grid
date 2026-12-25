using System.Globalization;
using System.Text;
using System.Text.Json;
using ExGrid.Data;
using ExSheet.Engine;
using static ExBoard.SheetCells;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>What read_sheet answers the AI (ADR-0805).</summary>
/// <param name="Accepted">Whether the cells were read.</param>
/// <param name="Text">The cells said in words; or the refusal, one sentence naming the path and the reason.</param>
public sealed record SheetReadingAnswer(bool Accepted, string Text);

public static partial class BoardSpec
{
    /// <summary>The tool an AI calls to read the cells of a sheet the user is looking at (ADR-0805): what they hold, and
    /// what they come from.</summary>
    public static DescribeDataTool ReadSheetTool { get; } = new("read_sheet",
        "Reads cells of a sheet a Board shows, as they stand now with what the user has typed and what a selection narrows. One cell is told with "
        + "where it comes from: its formula, the cells and inputs that reads, and what those read in turn; several, or a whole sheet, cell by cell. The answer names what the user "
        + "changed, and what looks wrong, such as a total that leaves out a row or a number typed over a formula. Call it before you say why a cell shows what it shows, or "
        + "whether a sheet is right: never answer from the call you drew it with. It changes nothing; to correct a cell, send the Board again with draw_board.",
        """
        {
          "type": "object",
          "required": ["cells"],
          "additionalProperties": false,
          "properties": {
            "cells": { "type": "string", "description": "The view's id and the cells: 'plan!D3', 'plan!A1:E8', 'plan!Costs!D3' where it holds several Sheets, or 'plan' for all of it." }
          }
        }
        """);

    /// <summary>
    /// Reads the tool's input and answers with those cells of <paramref name="bound"/>, or refuses with the path and the
    /// reason.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"cells": "plan!D3"}</c>.</param>
    /// <param name="bound">The Board the user is looking at, bound with the Diff they have made since, so that what they typed
    /// is in it.</param>
    public static SheetReadingAnswer ReadSheet(string json, BoundBoard bound)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(bound);
        try
        {
            JsonDocument document;
            try
            {
                document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
            }
            catch (JsonException e)
            {
                throw new BoardRefusedException("", $"The call is not JSON: {e.Message}");
            }
            using (document)
            {
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                    throw new BoardRefusedException("", "The call is a JSON object of 'cells'.");
                Members(root, ["cells"], "", "The call");
                if (!root.TryGetProperty("cells", out var named) || named.ValueKind != JsonValueKind.String || named.GetString() is not { Length: > 0 } cells)
                    throw new BoardRefusedException("cells", "The call names a sheet's cells, a string, in 'cells', such as 'plan!D3'.");
                return new SheetReadingAnswer(true, SheetReading.Read(cells, bound));
            }
        }
        catch (BoardRefusedException e)
        {
            return new SheetReadingAnswer(false, e.Path.Length == 0 ? e.Message : $"{e.Path}: {e.Message}");
        }
    }
}

/// <summary>The cells read_sheet tells: the Script Core's <c>sheet-reading.ts</c>, held to the same words by the shared
/// cases.</summary>
internal static class SheetReading
{
    // How many cells an answer tells, whether asked for or read by the one asked for.
    private const int CellsTold = 120;

    // How many cells a range a Formula reads is told cell by cell up to.
    private const int RangeTold = 12;

    // How many characters of what a cell holds are told, but for the one cell asked for.
    private const int Longest = 200;

    private static readonly ValueKind[] Kinds = [ValueKind.Number, ValueKind.Text, ValueKind.Boolean, ValueKind.Error];

    private sealed record Told(string Head, List<string> Lines, List<CellPlace> Places);

    /// <summary>The cells <paramref name="text"/> names, said in words.</summary>
    public static string Read(string text, BoundBoard bound)
    {
        var (view, sheets, range) = Asked(text, bound);
        var (head, lines, places) = range is { } one && one.First == one.Last ? Traced(text, view, new CellPlace(sheets[0], one.First)) : Listed(text, view, sheets, range);
        var answer = new StringBuilder(head);
        foreach (var line in lines)
            answer.Append("\n- ").Append(line);
        if (view.Change is { Moved: true })
            answer.Append("\nThe user has moved cells of this sheet, so which of them they typed is not told.");
        var told = places.ToHashSet();
        var checks = SheetChecks.Of(view).Where(check => told.Contains(check.Place)).ToList();
        if (checks.Count > 0)
            answer.Append('\n').Append(SheetSaid.SayChecks(checks));
        return answer.ToString();
    }

    // `plan`, `plan!D3`, `plan!A1:E8`, `plan!Costs` or `plan!Costs!D3`, against the Sheets there are now, the user's own among them.
    private static (BoundSheetView View, IReadOnlyList<Sheet> Sheets, CellRange? Range) Asked(string text, BoundBoard bound)
    {
        var views = bound.Board.Views;
        var named = views.Where(one => text == one.Id || text.StartsWith($"{one.Id}!", StringComparison.Ordinal)).MaxBy(one => one.Id.Length);
        if (named is null)
        {
            var ids = views.OfType<BoardSheetView>().Select(one => $"'{one.Id}'").ToList();
            throw new BoardRefusedException("cells", $"The Board has no view '{text}': {(ids.Count == 0 ? "none of its views is a sheet" : $"its sheets are {And(ids)}")}.");
        }
        var id = named.Id;
        if (bound[id] is not BoundSheetView view)
            throw new BoardRefusedException("cells", $"View '{id}' is not a sheet, so it has no cells to read.");
        var sheets = view.Computed.Sheets;
        if (text == id)
            return (view, sheets, null);
        var rest = text[(id.Length + 1)..];
        if (Find(rest) is { } whole)
            return (view, [whole], null);
        var at = rest.LastIndexOf('!');
        var names = And(sheets.Select(one => $"'{one.Name}'"));
        var sheet = at < 0 ? sheets[0]
            : Find(rest[..at]) ?? throw new BoardRefusedException("cells", $"View '{id}' has no Sheet '{rest[..at]}': its Sheets are {names}.");
        if (at < 0 && sheets.Count > 1)
            throw new BoardRefusedException("cells", $"View '{id}' holds the Sheets {names}: name the cells' own, as '{id}!{sheets[0].Name}!{rest}'.");
        return CellRange.TryParse(rest[(at + 1)..], out var range)
            ? (view, [sheet], range)
            : throw new BoardRefusedException("cells", $"'{rest[(at + 1)..]}' is not a cell or a range of cells.");

        Sheet? Find(string name) => sheets.FirstOrDefault(one => string.Equals(one.Name, name, StringComparison.OrdinalIgnoreCase));
    }

    // Several cells: each in use, in the order they are read.
    private static Told Listed(string text, BoundSheetView view, IReadOnlyList<Sheet> sheets, CellRange? range)
    {
        var places = sheets.SelectMany(sheet => UsedIn(sheet, range).Select(address => new CellPlace(sheet, address))).ToList();
        if (places.Count == 0)
            return new Told($"{text} is empty.", [], []);
        var cells = places.Take(CellsTold).ToList();
        var say = Sayer(view);
        var lines = cells.Select(place => say(place, Longest)).ToList();
        if (places.Count > cells.Count)
            lines.Add(string.Create(CultureInfo.InvariantCulture, $"and {places.Count - cells.Count:N0} more: name fewer cells to read them"));
        return new Told($"{text}, {Count(places.Count, "cell")} in use:", lines, cells);
    }

    // One cell, then what its Formula reads, then what that reads, the nearest first.
    private static Told Traced(string text, BoundSheetView view, CellPlace start)
    {
        var workbook = view.Computed;
        var say = Sayer(view);
        var lines = new List<string> { say(start, int.MaxValue) };
        // `places` grows as it is read: each cell is said, then what it reads is put after what is there.
        var places = new List<CellPlace> { start };
        var seen = new HashSet<string>(StringComparer.Ordinal) { NameOf(workbook, start) };
        void Add(CellPlace place)
        {
            if (seen.Add(NameOf(workbook, place)))
                places.Add(place);
        }
        void Once(string key, Func<string> line)
        {
            if (seen.Add(key))
                lines.Add(line());
        }
        if (start.Sheet.SpilledFrom(start.Address) is { } anchor)
            Add(new CellPlace(start.Sheet, anchor));
        var more = false;
        for (var i = 0; i < places.Count; i++)
        {
            if (lines.Count >= CellsTold)
            {
                more = true;
                places.RemoveRange(i, places.Count - i);
                break;
            }
            if (i > 0)
                lines.Add(say(places[i], Longest));
            foreach (var read in ReadsOf(workbook, places[i]))
            {
                switch (read)
                {
                    case FormulaRead.Cells(_, var sheet, var range) when range.CellCount <= RangeTold:
                        foreach (var address in range.Cells())
                            Add(new CellPlace(sheet, address));
                        break;
                    case FormulaRead.Cells(_, var sheet, var range):
                        Once(NameOf(workbook, sheet, range), () => $"{NameOf(workbook, sheet, range)} holds {Contents(sheet, range)}");
                        break;
                    case FormulaRead.Column(var column, var table):
                        Once(column.ToUpperInvariant(), () => $"{column} is {Count(RowsOf(view, table), "row")}{(view.IsNarrowed ? ", those a selection on the Board lets through" : "")}");
                        break;
                    default:
                        Once(read.Text, () => $"{read.Text} is a span of Sheets");
                        break;
                }
            }
        }
        // An error is said with where it began, which may lie past the cells told.
        if (start.Sheet.GetValue(start.Address) is { IsError: true } && !Waits(start) && ErrorSource(workbook, start) is var source && source != start)
            lines.Add($"the error began in {NameOf(workbook, source)}");
        if (more)
            lines.Add("and more cells before these: read one of them for its own");
        return new Told($"{text}{(places.Count == 1 && lines.Count == 1 ? "" : " and what it comes from")}:", lines, places);
    }

    private static int RowsOf(BoundSheetView view, string table) =>
        view.Tables.Where(one => string.Equals(one.Key, table, StringComparison.OrdinalIgnoreCase)).Sum(one => one.Value.Count);

    private static string Contents(Sheet sheet, CellRange range)
    {
        var counts = UsedIn(sheet, range).Select(address => sheet.GetValue(address)).OfType<Value>().GroupBy(value => value.Kind).ToDictionary(kind => kind.Key, kind => kind.Count());
        var parts = Kinds.Where(counts.ContainsKey).Select(kind => Count(counts[kind], kind switch
        {
            ValueKind.Number => "number",
            ValueKind.Text => "text",
            ValueKind.Boolean => "boolean",
            _ => "error",
        })).ToList();
        return parts.Count == 0 ? "nothing" : And(parts);
    }

    private static string Cut(string text, int length) => text.Length > length ? $"{text[..length]}..." : text;

    // How a cell is said: what it holds, what it shows where that differs, and what the Board wrote where the user set it.
    private static Func<CellPlace, int, string> Sayer(BoundSheetView view)
    {
        var workbook = view.Computed;
        var written = view.Change is { Moved: false } change ? Workbook.Open(change.Written) : null;
        return (place, length) =>
        {
            var (sheet, address) = place;
            var entry = sheet.GetEntry(address);
            var text = NameOf(workbook, place);
            if (entry?.Formula is { } formula)
            {
                text += $" {Cut(OneLine(formula), length)}{(Waits(place) ? " " : " is ")}{Shown(place)}";
            }
            else if (entry is not null)
            {
                var (holds, shows) = (SheetViewWorkbook.CellJson(sheet, address), Shown(place));
                text += $" {Cut(holds, length)}{(entry.Constant is { Kind: ValueKind.Number } && shows != holds ? $", shown as {shows}" : "")}";
            }
            else
            {
                text += sheet.SpilledFrom(address) is { } anchor ? $", filled by {NameOf(workbook, new CellPlace(sheet, anchor))}, is {Shown(place)}" : " is empty";
            }
            if (written is null)
                return text;
            var before = written.Find(sheet.Name);
            var was = before?.GetEntry(address);
            if (Equals(entry, was))
                return text;
            return $"{text}, set by the user{(was is null ? "" : $" where the Board wrote {Cut(SheetViewWorkbook.CellJson(before!, address), Longest)}")}";
        };
    }
}
