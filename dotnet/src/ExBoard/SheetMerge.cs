using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExSheet.Engine;

namespace ExBoard;

/// <summary>Why something the user changed does not stand in the sheet a Board writes now (ADR-0804).</summary>
/// <param name="Sheet">The Sheet's name.</param>
internal abstract record SheetConflict(string Sheet)
{
    /// <summary>The user and the Board set the cell each to its own.</summary>
    internal sealed record Both(string Sheet, string At) : SheetConflict(Sheet);

    /// <summary>The Board writes the cell as before, <paramref name="Place"/> (<c>beside</c> or <c>under</c>) another label.</summary>
    internal sealed record Label(string Sheet, string At, string Place, string Was, string Now) : SheetConflict(Sheet);

    /// <summary>The user wrote a note or a comment (<paramref name="What"/>) on the cell, and the Board writes it <paramref name="Place"/>
    /// (<c>on</c>, <c>beside</c> or <c>under</c>) another label (ADR-0776).</summary>
    internal sealed record Note(string Sheet, string At, string What, string Place, string Was, string Now) : SheetConflict(Sheet);

    /// <summary>The Board leaves out a Sheet the user changed.</summary>
    internal sealed record Removed(string Sheet) : SheetConflict(Sheet);

    /// <summary>The Board changes a Sheet the user deleted.</summary>
    internal sealed record Deleted(string Sheet) : SheetConflict(Sheet);

    /// <summary>The cell it is of, or null for a Sheet's.</summary>
    internal string? Cell => this switch { Both both => both.At, Label label => label.At, Note note => note.At, _ => null };
}

/// <summary>
/// What a Board changes of its sheet, laid over what the user made of it (ADR-0804): three Workbook Documents merged cell by
/// cell, by their JSON, so that whatever a Workbook Document comes to record is carried. The Script Core's <c>sheet-merge.ts</c>.
/// </summary>
internal static class SheetMerge
{
    // The members that say what a cell holds; a cell has one of them, or none.
    private static readonly string[] ContentKeys = ["formula", "number", "text", "boolean", "error"];
    // The members that say how what a cell holds looks, and so say nothing of an empty one.
    private static readonly string[] UnseenKeys = ["format", "align", "font"];
    private static readonly string[] AxisKeys = ["columns", "rows", "columnWidths"];
    private const string RulesKey = "conditionalFormats";
    private static readonly JsonObject NoParts = [];

    private readonly record struct Run(int First, int Last, JsonObject Parts);

    /// <summary><paramref name="user"/>, with what <paramref name="sent"/> writes otherwise than <paramref name="written"/>
    /// laid over it. Where both changed what a cell holds, or it no longer stands by the same labels, it is
    /// <paramref name="sent"/>'s, and named.</summary>
    public static (WorkbookDocument Document, IReadOnlyList<SheetConflict> Conflicts) Merge(WorkbookDocument written, WorkbookDocument user, WorkbookDocument sent)
    {
        var (was, mine, now) = (Parsed(written), Parsed(user), Parsed(sent));
        var conflicts = new List<SheetConflict>();
        var (wasSheets, mySheets, nowSheets) = (SheetsOf(was), SheetsOf(mine), SheetsOf(now));
        var sheets = new List<JsonObject>();
        foreach (var sheet in nowSheets)
        {
            var (before, held) = (Find(wasSheets, sheet), Find(mySheets, sheet));
            if (held is null && before is not null)
            {
                if (Same(before, sheet))
                    continue;
                conflicts.Add(new SheetConflict.Deleted(NameOf(sheet)));
            }
            sheets.Add(held is null ? sheet : MergedSheet(before ?? [], held, sheet, conflicts));
        }
        foreach (var sheet in mySheets)
        {
            if (Find(nowSheets, sheet) is not null)
                continue;
            if (Find(wasSheets, sheet) is not { } before)
                sheets.Add(sheet);
            else if (!Same(ContentsOf(before), ContentsOf(sheet)) || !Same(before["annotations"], sheet["annotations"]))
                conflicts.Add(new SheetConflict.Removed(NameOf(sheet)));
        }
        // Every Sheet the Board writes is one the user deleted: a Workbook holds one at least.
        if (sheets.Count == 0)
            return (user, conflicts);
        static bool IsHidden(JsonObject sheet) => sheet["sheetHidden"] is not null;
        var shown = sheets.Find(sheet => Same(sheet["name"], mine["shown"]) && !IsHidden(sheet)) ?? sheets.Find(sheet => !IsHidden(sheet));
        if (shown is null)
        {
            shown = sheets[0];
            shown.Remove("sheetHidden");
        }
        var merged = Others(was, mine, now, ["sheets", "shown", "culture"]);
        merged["culture"] = mine["culture"]!.DeepClone();
        merged["shown"] = NameOf(shown);
        merged["sheets"] = ArrayOf(sheets);
        return (WorkbookDocument.FromJson(merged.ToJsonString()), conflicts);
    }

    /// <summary><paramref name="user"/> with the cells <paramref name="chosen"/> names as <paramref name="written"/> has
    /// them: the user's changes to them dropped.</summary>
    public static WorkbookDocument Revert(WorkbookDocument written, WorkbookDocument user, Func<string, CellAddress, bool> chosen)
    {
        var before = SheetsOf(Parsed(written));
        var mine = Parsed(user);
        foreach (var sheet in SheetsOf(mine))
        {
            bool Picked(JsonObject cell) => chosen(NameOf(sheet), PlaceOf(cell));
            JsonArray Reverted(Func<JsonObject, IEnumerable<JsonObject>> of) =>
                InOrder(of(sheet).Where(cell => !Picked(cell)).Concat(Find(before, sheet) is { } was ? of(was).Where(Picked) : []));
            sheet["cells"] = Reverted(CellsOf);
            SetNotes(sheet, Reverted(NotesOf));
        }
        return WorkbookDocument.FromJson(mine.ToJsonString());
    }

    /// <summary>The cells of <paramref name="now"/> that look otherwise than in <paramref name="was"/>, whatever they hold. One
    /// empty in both looks otherwise by its fill or its borders alone: the format or the font of nothing is not seen.</summary>
    public static IEnumerable<(string Sheet, string At)> Restyled(WorkbookDocument was, WorkbookDocument now)
    {
        var before = SheetsOf(Parsed(was));
        foreach (var sheet in SheetsOf(Parsed(now)))
        {
            var (had, has) = (new Cells(Find(before, sheet) ?? NoParts), new Cells(sheet));
            foreach (var at in had.Addresses.Union(has.Addresses, StringComparer.Ordinal))
            {
                var (old, own) = (had[at], has[at]);
                string[] except = ["at", .. ContentKeys, .. Same(ContentOf(old), NoParts) && Same(ContentOf(own), NoParts) ? UnseenKeys : []];
                if (!Same(Others(NoParts, old, NoParts, except), Others(NoParts, own, NoParts, except)))
                    yield return (NameOf(sheet), at);
            }
        }
    }

    private static JsonObject MergedSheet(JsonObject was, JsonObject mine, JsonObject now, List<SheetConflict> conflicts)
    {
        var sheet = NameOf(now);
        var (before, held, sent) = (new Cells(was), new Cells(mine), new Cells(now));
        var cells = new List<JsonObject>();
        foreach (var at in held.Addresses.Concat(sent.Addresses).Distinct(StringComparer.Ordinal))
        {
            var (w, u, n) = (before[at], held[at], sent[at]);
            var cell = Others(w, u, n, ["at", .. ContentKeys]);
            var (wrote, typed, writes) = (ContentOf(w), ContentOf(u), ContentOf(n));
            var content = Same(wrote, writes) ? typed : writes;
            if (!Same(typed, wrote) && !Same(typed, writes))
            {
                if (!Same(wrote, writes))
                    conflicts.Add(new SheetConflict.Both(sheet, at));
                else if (Relabelled(before, sent, at) is var (place, stood, stands))
                {
                    conflicts.Add(new SheetConflict.Label(sheet, at, place, stood, stands));
                    content = writes;
                }
            }
            if (cell.Count == 0 && content.Count == 0)
                continue;
            cell["at"] = at;
            foreach (var (key, value) in content)
                cell[key] = value!.DeepClone();
            cells.Add(cell);
        }
        // What the user emptied and the Board writes under other labels, or otherwise, is met above: the Board holds the cell.
        var merged = Others(was, mine, now, ["name", "cells", RulesKey, .. AxisKeys]);
        merged["name"] = sheet;
        if (MergedRules(was, mine, now) is { Count: > 0 } rules)
            merged[RulesKey] = ArrayOf(rules);
        foreach (var key in AxisKeys)
        {
            var runs = MergedRuns(RunsOf(was, key), RunsOf(mine, key), RunsOf(now, key));
            if (runs.Count == 0)
                continue;
            merged[key] = ArrayOf(runs.Select(run =>
            {
                run.Parts["at"] = key == "rows"
                    ? string.Create(CultureInfo.InvariantCulture, $"{run.First + 1}:{run.Last + 1}")
                    : $"{CellAddress.ColumnName(run.First)}:{CellAddress.ColumnName(run.Last)}";
                return run.Parts;
            }));
        }
        merged["cells"] = InOrder(cells);
        SetNotes(merged, InOrder(NotesOf(merged).Where(note =>
        {
            var at = (string)note["at"]!;
            var (wrote, writes) = (ContentOf(before[at]), ContentOf(sent[at]));
            // What is said of a label is of that one, and what is said of a figure is of the one that stands by its labels.
            var moved = wrote.ContainsKey("text") && !Same(wrote, writes) ? ("on", Said(wrote), Said(writes)) : Relabelled(before, sent, at);
            if (moved is not var (place, stood, stands))
                return true;
            conflicts.Add(new SheetConflict.Note(sheet, at, note.ContainsKey("note") ? "note" : "comment", place, stood, stands));
            return false;
        })));
        return merged;
    }

    // The cells with a note or a comment thread (ADR-0776).
    private static IEnumerable<JsonObject> NotesOf(JsonObject sheet) => Objects(sheet["annotations"]);

    private static void SetNotes(JsonObject sheet, JsonArray notes)
    {
        if (notes.Count == 0)
            sheet.Remove("annotations");
        else
            sheet["annotations"] = notes;
    }

    // The Conditional Formats (ADR-0896): the user's own stand first, as one added in the Rules Manager does, then the Board's but
    // those the user took away. One the user changed is their own, and the Board's it was made from one they took away.
    private static List<JsonObject> MergedRules(JsonObject was, JsonObject mine, JsonObject now)
    {
        List<JsonObject> Rules(JsonObject sheet) => [.. Objects(sheet[RulesKey])];
        static bool Among(List<JsonObject> rules, JsonObject rule) => rules.Exists(one => Same(one, rule));
        var (wrote, held, writes) = (Rules(was), Rules(mine), Rules(now));
        return Same(was[RulesKey], now[RulesKey]) ? held
            : [.. held.Where(rule => !Among(wrote, rule)), .. writes.Where(rule => Among(held, rule) || !Among(wrote, rule))];
    }

    // Each member but `except`: the Board's where it writes it otherwise than before, else the user's.
    private static JsonObject Others(JsonObject was, JsonObject mine, JsonObject now, string[] except)
    {
        var merged = new JsonObject();
        foreach (var key in mine.Select(p => p.Key).Concat(now.Select(p => p.Key)).Distinct(StringComparer.Ordinal))
        {
            if (except.Contains(key))
                continue;
            if ((Same(was[key], now[key]) ? mine[key] : now[key]) is { } value)
                merged[key] = value.DeepClone();
        }
        return merged;
    }

    // The formats or widths of runs of rows or columns, each stretch between two ends of a run merged as one. A width has its
    // kind with it: the two are one part.
    private static List<Run> MergedRuns(List<Run> was, List<Run> mine, List<Run> now)
    {
        var starts = was.Concat(mine).Concat(now).SelectMany(run => new[] { run.First, run.Last + 1 }).Distinct().Order().ToList();
        var merged = new List<Run>();
        for (var i = 0; i + 1 < starts.Count; i++)
        {
            var first = starts[i];
            JsonObject Over(List<Run> runs) => runs.Where(run => run.First <= first && first <= run.Last).Select(run => run.Parts).FirstOrDefault(NoParts);
            var (w, u, n) = (Over(was), Over(mine), Over(now));
            var parts = w.ContainsKey("width") || u.ContainsKey("width") || n.ContainsKey("width")
                ? (JsonObject)(Same(w, n) ? u : n).DeepClone()
                : Others(w, u, n, []);
            if (parts.Count > 0)
                merged.Add(new Run(first, starts[i + 1] - 1, parts));
        }
        return merged;
    }

    // The runs of a Sheet's rows or columns, counted from 0.
    private static List<Run> RunsOf(JsonObject sheet, string key) => [.. Objects(sheet[key]).Select(run =>
    {
        var parts = (JsonObject)run.DeepClone();
        parts.Remove("at");
        var range = CellRange.Parse((string)run["at"]!);
        return key == "rows" ? new Run(range.First.Row, range.Last.Row, parts) : new Run(range.First.Column, range.Last.Column, parts);
    })];

    /// <summary>The cells of one Sheet by address, and what stands before each in its row and its column.</summary>
    private sealed class Cells
    {
        private readonly Dictionary<string, JsonObject> _byAddress = new(StringComparer.Ordinal);
        private readonly Dictionary<int, List<(int At, JsonObject Content)>> _rows = [];
        private readonly Dictionary<int, List<(int At, JsonObject Content)>> _columns = [];

        public Cells(JsonObject sheet)
        {
            foreach (var cell in CellsOf(sheet))
            {
                _byAddress[(string)cell["at"]!] = cell;
                var content = ContentOf(cell);
                if (content.Count == 0)
                    continue;
                var place = PlaceOf(cell);
                Into(_rows, place.Row).Add((place.Column, content));
                Into(_columns, place.Column).Add((place.Row, content));
            }
        }

        public IEnumerable<string> Addresses => _byAddress.Keys;

        public JsonObject this[string address] => _byAddress.GetValueOrDefault(address, NoParts);

        /// <summary>What the cell at <paramref name="address"/> stands beside, or under: the first cell of the filled run
        /// before it, and the nearest text.</summary>
        public (JsonObject Start, JsonObject Text) Labels(CellAddress address, bool beside)
        {
            var end = beside ? address.Column : address.Row;
            if (!(beside ? _rows.TryGetValue(address.Row, out var line) : _columns.TryGetValue(address.Column, out line)))
                return (NoParts, NoParts);
            var before = line.Where(cell => cell.At < end).OrderByDescending(cell => cell.At).ToList();
            if (before.Count == 0)
                return (NoParts, NoParts);
            var start = 0;
            while (start + 1 < before.Count && before[start].At - before[start + 1].At == 1)
                start++;
            return (before[start].Content, before.Where(cell => cell.Content.ContainsKey("text")).Select(cell => cell.Content).FirstOrDefault(NoParts));
        }

        private static List<(int At, JsonObject Content)> Into(Dictionary<int, List<(int At, JsonObject Content)>> lines, int line)
        {
            if (!lines.TryGetValue(line, out var held))
                lines[line] = held = [];
            return held;
        }
    }

    // What a cell the Board writes as before has come to stand beside, or under, or null where that is as it was.
    private static (string Place, string Was, string Now)? Relabelled(Cells was, Cells now, string at)
    {
        var address = CellAddress.Parse(at);
        foreach (var beside in new[] { true, false })
        {
            var (before, after) = (was.Labels(address, beside), now.Labels(address, beside));
            var place = beside ? "beside" : "under";
            if (!Same(before.Start, after.Start))
                return (place, Said(before.Start), Said(after.Start));
            if (!Same(before.Text, after.Text))
                return (place, Said(before.Text), Said(after.Text));
        }
        return null;
    }

    private static string Said(JsonObject content) => content.Count == 0 ? "nothing" : content.First().Value switch
    {
        JsonValue value when value.TryGetValue<string>(out var text) => Words.JsonText(text),
        var value => value!.ToJsonString(),
    };

    private static JsonArray ContentsOf(JsonObject sheet) => ArrayOf(CellsOf(sheet).Select(cell =>
    {
        var content = (JsonObject)ContentOf(cell).DeepClone();
        if (content.Count > 0)
            content["at"] = (string)cell["at"]!;
        return content;
    }).Where(content => content.Count > 0));

    private static JsonObject ContentOf(JsonObject cell) =>
        ContentKeys.FirstOrDefault(cell.ContainsKey) is { } key ? new JsonObject { [key] = cell[key]!.DeepClone() } : NoParts;

    private static JsonArray InOrder(IEnumerable<JsonObject> cells) => ArrayOf(cells.OrderBy(PlaceOf));

    private static CellAddress PlaceOf(JsonObject cell) => CellAddress.Parse((string)cell["at"]!);

    private static List<JsonObject> SheetsOf(JsonObject workbook) => Objects(workbook["sheets"]);

    // A Sheet by name, without regard to case, as a Workbook tells them apart.
    private static JsonObject? Find(List<JsonObject> sheets, JsonObject named) =>
        sheets.Find(sheet => string.Equals(NameOf(sheet), NameOf(named), StringComparison.OrdinalIgnoreCase));

    private static string NameOf(JsonObject sheet) => (string)sheet["name"]!;

    private static List<JsonObject> CellsOf(JsonObject sheet) => Objects(sheet["cells"]);

    private static List<JsonObject> Objects(JsonNode? list) => list is JsonArray items ? [.. items.OfType<JsonObject>()] : [];

    // A node stands in one tree: each is copied into the array.
    private static JsonArray ArrayOf(IEnumerable<JsonObject> items) => new([.. items.Select(item => item.DeepClone())]);

    // Two values of a document say the same where their JSON does: one writer wrote both, its members in one order.
    private static bool Same(JsonNode? a, JsonNode? b) => string.Equals(a?.ToJsonString(), b?.ToJsonString(), StringComparison.Ordinal);

    private static JsonObject Parsed(WorkbookDocument document) => JsonNode.Parse(document.ToJson())!.AsObject();
}
