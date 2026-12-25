using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid.Data;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>A cell the user has changed since the Board wrote its sheet.</summary>
/// <param name="Sheet">Its Sheet's name.</param>
/// <param name="Address">Where it is.</param>
/// <param name="Json">What it now holds, in the JSON a Board writes a cell in: <c>1300000</c>, <c>"=B4-C4"</c>,
/// <c>"2026-12-24"</c>, or <c>null</c> for a cell emptied.</param>
internal sealed record SheetCellChange(string Sheet, CellAddress Address, string Json);

/// <summary>
/// What a Board's sheet view comes to in ExSheet's engine (ADR-0800): the Workbook Document it writes, the rows its
/// Linked Tables take, and what tells one Workbook from another. The Script Core's <c>sheet-workbook.ts</c>.
/// </summary>
internal static class SheetViewWorkbook
{
    // The largest whole number a sheet's numbers hold, fifteen digits (ADR-0800).
    private const long LargestWhole = 999_999_999_999_999;

    /// <summary>What a sheet view writes, as the Workbook Document it is opened from: the constants, then the Formulas as
    /// typing them enters them, so one over dates is shown as a date, then the formats in the order written and what is
    /// highlighted by value.</summary>
    public static WorkbookDocument WrittenBy(SheetViewSpecReading spec, IReadOnlyDictionary<string, BoardInput> inputs, CultureInfo culture)
    {
        var workbook = new Workbook(culture, spec.Sheets.Select(sheet => sheet.Name));
        foreach (var name in spec.Data)
            workbook.DeclareLinkedTable(name, [.. inputs[name].Shape.Columns.Select(column => column.Name)]);
        foreach (var sheet in spec.Sheets)
        {
            var constants = sheet.Cells.Where(cell => !cell.Entry.IsFormula).ToList();
            if (constants.Count > 0)
                workbook.Do(sheet.Name, SheetEdit.SetEntries(constants.Select(cell => KeyValuePair.Create(cell.Address, (Entry?)cell.Entry))));
            foreach (var dated in constants.Where(cell => cell.DateFormat is not null).GroupBy(cell => cell.DateFormat!))
                workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(dated.Select(cell => cell.Address), dated.Key));
        }
        // Every Sheet's constants stand before any Formula is entered, since a Formula may read another Sheet's.
        foreach (var sheet in spec.Sheets)
        {
            var formulas = sheet.Cells.Where(cell => cell.Entry.IsFormula).Select(cell => KeyValuePair.Create(cell.Address, cell.Entry.Formula!)).ToList();
            if (formulas.Count > 0)
                workbook.Do(sheet.Name, SheetEdit.Enter(formulas));
            foreach (var format in sheet.Formats)
                workbook.Do(sheet.Name, SheetEdit.SetCellFormat([format.Range], format.Change));
            if (sheet.Highlight.Count > 0)
                workbook.Do(sheet.Name, SheetEdit.SetConditionalFormats(SheetHighlighting.Rules(sheet.Highlight)));
            foreach (var width in sheet.Widths)
                workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(width.Columns, width.Width));
            if (sheet.FrozenRows > 0 || sheet.FrozenColumns > 0)
                workbook.FreezePanes(sheet.Name, sheet.FrozenRows, sheet.FrozenColumns);
        }
        return workbook.ToDocument();
    }

    /// <summary>The rows of <paramref name="snapshot"/> at <paramref name="positions"/>, or every row given null, as a
    /// Linked Table of <paramref name="input"/>'s name takes them (ADR-0049): each a Value for each column the input
    /// declares and then computes (ADR-0802), in its order, a Blank null.</summary>
    public static IReadOnlyList<IReadOnlyList<Value?>> TableRowsOf(BoardInput input, Snapshot snapshot, IReadOnlyList<int>? positions)
    {
        var columns = input.Shape.Columns.Select(column => snapshot[column.Name]).ToArray();
        var rows = snapshot.Rows;
        var table = new Value?[positions?.Count ?? snapshot.RowCount][];
        for (var i = 0; i < table.Length; i++)
        {
            var at = rows[positions is null ? i : positions[i]];
            table[i] = Array.ConvertAll(columns, column => ValueOf(snapshot.ValueAt(at, column)));
        }
        return table;
    }

    /// <summary>A value of a Snapshot as a sheet holds it: a decimal as its double, a date as its serial, and one no sheet
    /// number is as <c>#NUM!</c>, never another number (ADR-0800); null for a Blank.</summary>
    public static Value? ValueOf(object? value) => value switch
    {
        null => null,
        string text => Value.FromText(text),
        bool flag => Value.FromBoolean(flag),
        decimal number => Value.FromNumber((double)number),
        double number => double.IsFinite(number) ? Value.FromNumber(number) : Value.FromError(ErrorValue.Num),
        long number => number is > LargestWhole or < -LargestWhole ? Value.FromError(ErrorValue.Num) : Value.FromNumber(number),
        DateTime date => DateSerial.FromDate(date.Year, date.Month, date.Day) is { } serial
            ? Value.FromNumber(serial + (double)date.TimeOfDay.Ticks / TimeSpan.TicksPerDay)
            : Value.FromError(ErrorValue.Num),
        _ => throw new InvalidOperationException($"Internal: a Snapshot holds a {value.GetType().Name}."),
    };

    /// <summary>Whether two Workbook Documents say the same: their Sheets, what stands on them, and their Linked Tables.
    /// The culture they were written under, the Sheet shown and a width ExSheet gave a column by itself are not what
    /// anyone wrote.</summary>
    public static bool Same(WorkbookDocument a, WorkbookDocument b) =>
        ReferenceEquals(a, b) || string.Equals(Comparable(a), Comparable(b), StringComparison.Ordinal);

    /// <summary>The user's changes to a sheet laid over what <paramref name="view"/> of <paramref name="board"/> writes now,
    /// whatever culture either was written under (ADR-0804), with what of them it does not hold; null where the user moved
    /// cells, and the Board writes the sheet otherwise, so that no cell can be told.</summary>
    public static (BoardSheetChange Change, IReadOnlyList<SheetConflict> Conflicts)? Over(BoardReading board, BoardSheetView view, BoardSheetChange change)
    {
        var sent = WrittenBy(view.Sheet, board.Inputs.ToDictionary(input => input.Name, StringComparer.Ordinal), CultureInfo.InvariantCulture);
        if (Same(change.Written, sent))
            return (change, []);
        if (change.Moved)
            return null;
        var (document, conflicts) = SheetMerge.Merge(change.Written, change.Workbook, sent);
        return (new BoardSheetChange(sent, document), conflicts);
    }

    // The document's own JSON, without what is not compared.
    private static string Comparable(WorkbookDocument document)
    {
        var root = JsonNode.Parse(document.ToJson())!;
        Strip(root);
        return root.ToJsonString();
    }

    private static void Strip(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject held:
                held.Remove("culture");
                held.Remove("shown");
                if (held["columnWidths"] is JsonArray widths)
                {
                    for (var i = widths.Count - 1; i >= 0; i--)
                    {
                        if (widths[i] is JsonObject width && width["kind"] is JsonValue kind && kind.TryGetValue<string>(out var text) && text == "widenedByEntry")
                            widths.RemoveAt(i);
                    }
                    if (widths.Count == 0)
                        held.Remove("columnWidths");
                }
                foreach (var (_, member) in held)
                    Strip(member);
                break;
            case JsonArray items:
                foreach (var item in items)
                    Strip(item);
                break;
        }
    }

    /// <summary>The cells whose Entry differs between the Workbook the Board wrote and the one the user left, in the order
    /// of the Sheets and of their rows. A Sheet the user added or renamed is every cell it holds.</summary>
    public static IReadOnlyList<SheetCellChange> ChangedCells(WorkbookDocument written, WorkbookDocument workbook)
    {
        var was = Workbook.Open(written);
        var changed = new List<SheetCellChange>();
        foreach (var sheet in Workbook.Open(workbook).Sheets)
        {
            var before = was.Find(sheet.Name);
            foreach (var address in sheet.EntryAddresses.Concat(before?.EntryAddresses ?? []).Distinct().Order())
            {
                if (!Equals(sheet.GetEntry(address), before?.GetEntry(address)))
                    changed.Add(new SheetCellChange(sheet.Name, address, CellJson(sheet, address)));
            }
        }
        return changed;
    }

    /// <summary>What the cell holds, in the JSON a Board writes a cell in, so that an AI told of it writes it back as it
    /// stands.</summary>
    public static string CellJson(Sheet sheet, CellAddress address)
    {
        if (sheet.GetEntry(address) is not { } entry)
            return "null";
        if (entry.Formula is { } formula)
            return JsonText(formula);
        var constant = entry.Constant!.Value;
        return constant.Kind switch
        {
            ValueKind.Number => sheet.GetNumberFormat(address).IsDate && IsoOf(constant.Number) is { } date ? JsonText(date) : JsonSerializer.Serialize(constant.Number),
            ValueKind.Boolean => constant.Boolean ? "true" : "false",
            ValueKind.Text => SheetViewSpec.ReadsAsText(constant.Text) ? JsonText(constant.Text) : $"{{\"text\":{JsonText(constant.Text)}}}",
            // An error typed as one is a constant, which a Board has no other way to write than as a Formula of it.
            ValueKind.Error => JsonText($"={constant}"),
            _ => throw new InvalidOperationException($"Internal: {constant.Kind} is no kind of Value."),
        };
    }

    // A serial as a Board writes a date, or null for one no such text says: a time finer than a second, or a day outside
    // 1900 to 9999.
    private static string? IsoOf(double serial)
    {
        var day = Math.Floor(serial);
        // As JavaScript rounds: a half up.
        var seconds = Math.Floor((serial - day) * 86_400 + 0.5);
        if (seconds == 86_400)
            (day, seconds) = (day + 1, 0);
        if (day < 1 || day > 2_958_465 || Math.Abs(day + seconds / 86_400 - serial) > 1e-9)
            return null;
        var time = seconds == 0 && serial == Math.Floor(serial) ? "" : TimeSpan.FromSeconds(seconds).ToString(@"\Thh\:mm\:ss", CultureInfo.InvariantCulture);
        // Excel's serial 60 is 29 February 1900, a day that never was.
        return (day == 60 ? "1900-02-29" : new DateOnly(1899, 12, day > 60 ? 30 : 31).AddDays((int)day).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)) + time;
    }
}
