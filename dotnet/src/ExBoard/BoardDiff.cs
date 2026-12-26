using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExChart;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;
using ExSheet.Engine;

namespace ExBoard;

/// <summary>
/// What the user changed in a running Board (ADR-0340, Q7), one part per view that differs from what
/// the Board writes: a grid's View State, the columns hidden from it and the groups opened or closed in it (ADR-0801), a
/// pivot's layout, a chart's hidden series, range and axis (ADR-0272), and a sheet's Workbook Document (ADR-0800);
/// and what the user filled in of each input's rows (ADR-0806).
/// Running a Board never rewrites it; the host may
/// keep this per user (<see cref="ToJson"/>), read it back (<see cref="Read"/>) and lay it over the
/// Board next time (the <c>ExBoard</c> component's <c>Diff</c>, <see cref="FitTo"/>). Making it the default is writing a
/// new Board.
/// </summary>
public sealed class BoardDiff
{
    /// <summary>The version this writer writes and the only one this reader reads.</summary>
    public const int Version = 1;

    private static readonly string[] RootKeys = ["version", "views", "inputs"];
    private static readonly string[] EnteredKeys = ["key", "kinds", "rows", "answered"];
    private static readonly string[] AnswerKeys = ["key", "value", "of"];
    private static readonly string[] EnteredRowKeys = ["key", "values"];
    private static readonly string[] Kinds = ["grid", "pivot", "chart", "sheet"];
    private static readonly string[] GridKeys = ["viewState", "hidden", "kinds", "groups"];
    private static readonly string[] GroupKeys = ["by", "openLevels", "toggled"];
    private static readonly string[] PivotKeys = ["layout", "kinds"];
    private static readonly string[] ChartKeys = ["hidden", "range", "scale", "opened", "sketches", "sketchesRemoved"];
    private static readonly string[] SheetKeys = ["written", "workbook", "moved"];
    private static readonly string[] RangeKeys = ["period", "from", "to", "yFrom", "yTo"];

    /// <summary>A Diff of nothing: the Board as it is written.</summary>
    public static BoardDiff Empty { get; } = new(null, null, null);

    /// <summary>A Diff of these parts, each keyed by its view's id; a view has one part at most.</summary>
    /// <exception cref="ArgumentException">A view has more than one part.</exception>
    public BoardDiff(IReadOnlyDictionary<string, BoardGridChange>? grids, IReadOnlyDictionary<string, BoardPivotChange>? pivots,
        IReadOnlyDictionary<string, BoardChartChange>? charts)
        : this(grids, pivots, charts, null)
    {
    }

    /// <summary>A Diff of these parts, sheets' among them (ADR-0800), each keyed by its view's id, a view having one part at
    /// most, and of what the user filled in of each input (ADR-0806), by the input's name.</summary>
    /// <exception cref="ArgumentException">A view has more than one part.</exception>
    public BoardDiff(IReadOnlyDictionary<string, BoardGridChange>? grids, IReadOnlyDictionary<string, BoardPivotChange>? pivots,
        IReadOnlyDictionary<string, BoardChartChange>? charts, IReadOnlyDictionary<string, BoardSheetChange>? sheets,
        IReadOnlyDictionary<string, BoardEnteredChange>? inputs = null)
    {
        Inputs = (inputs ?? new Dictionary<string, BoardEnteredChange>()).Where(input => input.Value.Rows.Count > 0 || input.Value.Answered.Count > 0).ToDictionary(StringComparer.Ordinal).AsReadOnly();
        Grids = Copy(grids);
        Pivots = Copy(pivots);
        Charts = Copy(charts);
        Sheets = Copy(sheets);
        var named = new HashSet<string>(StringComparer.Ordinal);
        foreach (var id in Ids)
        {
            if (!named.Add(id))
                throw new ArgumentException($"View '{id}' has more than one part; a view is one of grid, pivot, chart and sheet.");
        }
    }

    /// <summary>The grids' parts, by view id.</summary>
    public IReadOnlyDictionary<string, BoardGridChange> Grids { get; }

    /// <summary>The pivots' parts, by view id.</summary>
    public IReadOnlyDictionary<string, BoardPivotChange> Pivots { get; }

    /// <summary>The charts' parts, by view id.</summary>
    public IReadOnlyDictionary<string, BoardChartChange> Charts { get; }

    /// <summary>The sheets' parts, by view id (ADR-0800).</summary>
    public IReadOnlyDictionary<string, BoardSheetChange> Sheets { get; }

    /// <summary>What the user filled in, by the input's name (ADR-0806).</summary>
    public IReadOnlyDictionary<string, BoardEnteredChange> Inputs { get; }

    /// <summary>Whether the user changed nothing.</summary>
    public bool IsEmpty => Grids.Count == 0 && Pivots.Count == 0 && Charts.Count == 0 && Sheets.Count == 0 && Inputs.Count == 0;

    /// <summary>Whether the user changed view <paramref name="id"/>.</summary>
    public bool Has(string id) => Grids.ContainsKey(id) || Pivots.ContainsKey(id) || Charts.ContainsKey(id) || Sheets.ContainsKey(id);

    private IEnumerable<string> Ids => Grids.Keys.Concat(Pivots.Keys).Concat(Charts.Keys).Concat(Sheets.Keys);

    /// <summary>
    /// The Diff as JSON, its views in the order of their ids:
    /// <c>{"version": 1, "views": {"blotter": {"grid": {"viewState": {…}, "hidden": […], "kinds": {"pnl": "decimal"}}},
    /// "byDesk": {"pivot": {"layout": {…}, "kinds": {…}}}, "pnl": {"chart": {"hidden": […], "range": {"from": …, "to": …},
    /// "scale": "categories"}}}}</c>. A grid's View State is <see cref="GridViewStateJson"/>'s, a pivot's layout
    /// <see cref="PivotLayoutJson"/>'s and a sheet's <c>written</c> and <c>workbook</c> are Workbook Documents, each with
    /// its own version; <c>kinds</c> are the kinds the input declared
    /// the columns a part depends on as, when it was made. A grid whose groups the user opened or closed has
    /// <c>"groups": {"by": ["desk", "trader"], "toggled": [["Rates", "Ann"], ["FX"]]}</c> after them, its values written as an
    /// output's are (<see cref="BoardOutput.ToJson"/>), with <c>openLevels</c> where the Board opens a level. What the user filled
    /// in stands after the views, <c>"inputs": {"breaks": {"key": ["id"], "kinds": {…}, "rows": [{"key": ["B-7"], "values":
    /// {"decision": "Approve"}}]}}</c>, where anything is.
    /// </summary>
    /// <exception cref="NotSupportedException">A grid's View State holds what its JSON cannot write
    /// (<see cref="GridViewStateJson.Write"/>).</exception>
    public string ToJson()
    {
        var views = new JsonObject();
        foreach (var id in Ids.Order(StringComparer.Ordinal))
        {
            views[id] = Grids.TryGetValue(id, out var grid)
                ? new JsonObject { ["grid"] = Grid(grid) }
                : Pivots.TryGetValue(id, out var pivot)
                    ? new JsonObject
                    {
                        ["pivot"] = new JsonObject
                        {
                            ["layout"] = JsonNode.Parse(PivotLayoutJson.Write(pivot.Layout)),
                            ["kinds"] = KindsJson(pivot.Kinds),
                        },
                    }
                    : Charts.TryGetValue(id, out var chart)
                        ? new JsonObject { ["chart"] = Chart(chart) }
                        : new JsonObject { ["sheet"] = Sheet(Sheets[id]) };
        }
        var root = new JsonObject { ["version"] = Version, ["views"] = views };
        if (Inputs.Count > 0)
            root["inputs"] = new JsonObject(Inputs.OrderBy(input => input.Key, StringComparer.Ordinal).Select(input => KeyValuePair.Create(input.Key, (JsonNode?)Entered(input.Value))));
        return root.ToJsonString();
    }

    private static JsonObject Entered(BoardEnteredChange change)
    {
        var part = Written(change);
        if (change.Answered.Count > 0)
        {
            part["answered"] = new JsonObject(change.Answered.OrderBy(column => column.Key, StringComparer.Ordinal).Select(column => KeyValuePair.Create(column.Key,
                (JsonNode?)new JsonArray([.. column.Value.Select(answer => (JsonNode)new JsonObject
                {
                    ["key"] = new JsonArray([.. answer.Key.Select(Value)]),
                    ["value"] = Value(answer.Value),
                    ["of"] = answer.Of,
                })]))));
        }
        return part;
    }

    private static JsonObject Written(BoardEnteredChange change) => new()
    {
        ["key"] = Strings(change.Key),
        ["kinds"] = KindsJson(change.Kinds),
        ["rows"] = new JsonArray([.. change.Rows.Select(row => (JsonNode)new JsonObject
        {
            ["key"] = new JsonArray([.. row.Key.Select(Value)]),
            ["values"] = new JsonObject(row.Values.OrderBy(value => value.Key, StringComparer.Ordinal).Select(value => KeyValuePair.Create(value.Key, Value(value.Value)))),
        })]),
    };

    private static JsonObject Sheet(BoardSheetChange sheet)
    {
        var part = new JsonObject
        {
            ["written"] = JsonNode.Parse(sheet.Written.ToJson()),
            ["workbook"] = JsonNode.Parse(sheet.Workbook.ToJson()),
        };
        if (sheet.Moved)
            part["moved"] = true;
        return part;
    }

    /// <summary>Whether <paramref name="other"/> holds the same parts: what <see cref="ToJson"/> writes is the same.</summary>
    public bool SameAs(BoardDiff? other) => other is not null && (ReferenceEquals(this, other) || ToJson() == other.ToJson());

    /// <summary>
    /// The Diff <paramref name="json"/> holds, as <see cref="ToJson"/> wrote it. It is not yet laid
    /// against a Board: <see cref="BoundBoard.Bind(BoardReading, IReadOnlyDictionary{string, Snapshot}, CultureInfo?, BoardDiff?)"/> and the <c>ExBoard</c> component do that
    /// (<see cref="FitTo"/>), and say what no longer fits.
    /// </summary>
    /// <exception cref="BoardRefusedException">The JSON is not a Diff this reader reads: not JSON, a
    /// version other than <see cref="Version"/>, a member it does not have, a view that is not one of
    /// grid, pivot, chart and sheet, a column both shown and hidden, a group named by no value of its columns' kinds, an end of
    /// a chart's range that is no finite number, or a part its own reader refuses. Naming the path, as a Board's refusal does.</exception>
    public static BoardDiff Read(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonNode? root;
        try
        {
            root = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new BoardRefusedException("", $"A Board Diff is JSON: {e.Message}");
        }
        if (root is not JsonObject document)
            throw new BoardRefusedException("", "A Board Diff is an object.");
        Members(document, RootKeys, "", "A Board Diff");
        if (document["version"] is not JsonValue version || !version.TryGetValue<int>(out var number))
            throw new BoardRefusedException("version", $"A Board Diff names its version; this reader reads version {Version}.");
        if (number != Version)
            throw new BoardRefusedException("version", $"Version {number} is not one this reader reads; it reads version {Version}.");
        if (document["views"] is not JsonObject views)
            throw new BoardRefusedException("views", "A Board Diff holds its views' parts in 'views', an object keyed by view id.");

        var grids = new Dictionary<string, BoardGridChange>(StringComparer.Ordinal);
        var pivots = new Dictionary<string, BoardPivotChange>(StringComparer.Ordinal);
        var charts = new Dictionary<string, BoardChartChange>(StringComparer.Ordinal);
        var sheets = new Dictionary<string, BoardSheetChange>(StringComparer.Ordinal);
        foreach (var (id, value) in views)
        {
            var path = $"views.{id}";
            if (value is not JsonObject part || part.Count != 1 || !Kinds.Contains(part.First().Key))
                throw new BoardRefusedException(path, $"View '{id}''s part is an object holding one of grid, pivot, chart and sheet.");
            var (kind, inner) = part.First();
            path = $"{path}.{kind}";
            switch (kind)
            {
                case "grid":
                    grids[id] = ReadGrid(inner, path);
                    break;
                case "pivot":
                    pivots[id] = ReadPivot(inner, path);
                    break;
                case "chart":
                    charts[id] = ReadChart(inner, path);
                    break;
                default:
                    sheets[id] = ReadSheet(inner, path);
                    break;
            }
        }
        var inputs = new Dictionary<string, BoardEnteredChange>(StringComparer.Ordinal);
        if (document.ContainsKey("inputs"))
        {
            if (document["inputs"] is not JsonObject entered)
                throw new BoardRefusedException("inputs", "What the user filled in stands in 'inputs', an object keyed by input.");
            foreach (var (name, value) in entered)
                inputs[name] = ReadEntered(value, $"inputs.{name}");
        }
        return new BoardDiff(grids, pivots, charts, sheets, inputs);
    }

    private static BoardEnteredChange ReadEntered(JsonNode? node, string path)
    {
        const string KeyList = "An input's part names the columns of its key, in 'key'.";
        if (node is not JsonObject part)
            throw new BoardRefusedException(path, "An input's part is an object holding its 'key', its 'kinds' and the 'rows' filled in.");
        Members(part, EnteredKeys, path, "An input's part");
        var key = Texts(part["key"], $"{path}.key", KeyList);
        if (key.Length == 0)
            throw new BoardRefusedException($"{path}.key", KeyList);
        var kinds = ReadKinds(part["kinds"], $"{path}.kinds") ?? [];
        DataShapeColumn Of(string column, string at) => kinds.TryGetValue(column, out var kind) ? new DataShapeColumn(column, kind)
            : throw new BoardRefusedException(at, $"The kind of column '{column}' is not said in 'kinds'.");
        var keyed = key.Select((column, i) => Of(column, $"{path}.key[{i}]")).ToArray();
        if (part["rows"] is not JsonArray list)
            throw new BoardRefusedException($"{path}.rows", "An input's part lists the rows the user filled in, in 'rows'.");
        var met = new HashSet<object?[]>(LinkCondition.TupleComparer.Instance);
        var rows = new List<BoardEnteredRow>();
        for (var r = 0; r < list.Count; r++)
        {
            var at = $"{path}.rows[{r}]";
            if (list[r] is not JsonObject row)
                throw new BoardRefusedException(at, "A row filled in is an object holding its 'key' and its 'values'.");
            Members(row, EnteredRowKeys, at, "A row filled in");
            if (row["key"] is not JsonArray own || own.Count != key.Length)
                throw new BoardRefusedException($"{at}.key", $"A row's key holds a value for each column of the input's, {key.Length} here.");
            object?[] tuple = [.. own.Select((value, i) => ReadValue(value, keyed[i], $"{at}.key[{i}]"))];
            if (!met.Add(tuple))
                throw new BoardRefusedException($"{at}.key", "Two rows filled in have one key.");
            if (row["values"] is not JsonObject { Count: > 0 } written)
                throw new BoardRefusedException($"{at}.values", "A row filled in holds what was written, by column, in 'values'.");
            var values = new Dictionary<string, object>(StringComparer.Ordinal);
            foreach (var (column, value) in written)
            {
                var where = $"{at}.values.{column}";
                values[column] = ReadValue(value, Of(column, where), where)
                    ?? throw new BoardRefusedException(where, $"Column '{column}' is left out where nothing was written, and never null.");
            }
            rows.Add(new BoardEnteredRow(tuple, values));
        }
        return new BoardEnteredChange(key, kinds, rows, ReadAnswered(part, $"{path}.answered", keyed, Of));
    }

    private static Dictionary<string, IReadOnlyList<BoardAnswer>> ReadAnswered(JsonObject part, string path, DataShapeColumn[] keyed, Func<string, string, DataShapeColumn> of)
    {
        var answered = new Dictionary<string, IReadOnlyList<BoardAnswer>>(StringComparer.Ordinal);
        if (!part.TryGetPropertyValue("answered", out var node))
            return answered;
        if (node is not JsonObject columns)
            throw new BoardRefusedException(path, "What an AI answered stands in 'answered', an object keyed by column.");
        foreach (var (column, value) in columns)
        {
            var declared = of(column, $"{path}.{column}");
            if (value is not JsonArray list)
                throw new BoardRefusedException($"{path}.{column}", $"What an AI answered in column '{column}' is a list of rows.");
            var met = new HashSet<object?[]>(LinkCondition.TupleComparer.Instance);
            var answers = new List<BoardAnswer>();
            foreach (var one in list)
            {
                var at = $"{path}.{column}[{answers.Count}]";
                if (one is not JsonObject answer)
                    throw new BoardRefusedException(at, "An answer is an object holding its row's 'key', its 'value' and what it is 'of'.");
                Members(answer, AnswerKeys, at, "An answer");
                if (answer["key"] is not JsonArray own || own.Count != keyed.Length)
                    throw new BoardRefusedException($"{at}.key", $"A row's key holds a value for each column of the input's, {keyed.Length} here.");
                object?[] key = [.. own.Select((part, k) => ReadValue(part, keyed[k], $"{at}.key[{k}]"))];
                if (!met.Add(key))
                    throw new BoardRefusedException($"{at}.key", "Two answers have one key.");
                if (!answer.TryGetPropertyValue("value", out var said))
                    throw new BoardRefusedException($"{at}.value", "An answer holds its 'value', null where the row does not tell.");
                if (answer["of"] is not JsonValue digest || !digest.TryGetValue<string>(out var text))
                    throw new BoardRefusedException($"{at}.of", "An answer says what it is 'of', by a digest.");
                answers.Add(new BoardAnswer(key, ReadValue(said, declared, $"{at}.value"), text));
            }
            answered[column] = answers;
        }
        return answered;
    }

    /// <summary>
    /// This Diff laid against <paramref name="board"/>: each part kept where it still fits, and what
    /// does not dropped by name, never applied to something else (spine rule 1). A part of a view the
    /// Board no longer has, or no longer has of that kind, is dropped; so is a column, a sort level or
    /// a column's filter on a column the grid no longer shows, and a pivot layout placing a field its
    /// input no longer declares, and a sheet the Board writes otherwise than when the user changed it (ADR-0800), and the groups
    /// opened or closed in a grid the Board groups by other columns, or by them to other levels (ADR-0801); a group the data no
    /// longer has is kept, and matches nothing until it comes back. A column the grid shows that the part neither shows nor hides — one
    /// the Board has added since — is shown, last. What the user filled in of an input the Board no longer declares, or whose
    /// rows it names by another key, is dropped, as is a column no longer filled in, one of another kind, and a text no longer
    /// among its choices (ADR-0806). A part that comes to what the Board writes is left out.
    /// </summary>
    public BoardDiffReading FitTo(BoardReading board)
    {
        ArgumentNullException.ThrowIfNull(board);
        var dropped = new List<string>();
        var grids = new Dictionary<string, BoardGridChange>(StringComparer.Ordinal);
        var pivots = new Dictionary<string, BoardPivotChange>(StringComparer.Ordinal);
        var charts = new Dictionary<string, BoardChartChange>(StringComparer.Ordinal);
        var sheets = new Dictionary<string, BoardSheetChange>(StringComparer.Ordinal);
        foreach (var (id, change) in Grids)
        {
            if (Of<BoardGridView>(board, id, "grid", dropped) is { } view && FitGrid(board, view, change, dropped) is { } fitted)
                grids[id] = fitted;
        }
        foreach (var (id, change) in Pivots)
        {
            if (Of<BoardPivotView>(board, id, "pivot", dropped) is not { } view)
                continue;
            var declared = board.Input(view.Input)!.Shape;
            string? misfit = null;
            foreach (var field in Placed(change.Layout).Distinct(StringComparer.Ordinal))
            {
                if (!declared.TryGetColumn(field, out var column))
                    misfit = $"the layout places field '{field}', which input '{view.Input}' no longer declares.";
                else if (change.Kinds.TryGetValue(field, out var was) && was != column.Kind)
                    misfit = $"the layout places field '{field}' as {BoardInput.NameOf(was)}, which input '{view.Input}' now declares {BoardInput.NameOf(column.Kind)}.";
                if (misfit is not null)
                    break;
            }
            if (misfit is not null)
                dropped.Add($"views.{id}.pivot: {misfit}");
            else if (PivotLayoutJson.Write(change.Layout) != PivotLayoutJson.Write(view.Layout))
                pivots[id] = new BoardPivotChange(change.Layout, KindsOf(declared, Placed(change.Layout)));
        }
        foreach (var (id, change) in Charts)
        {
            if (board.View(id) is BoardPivotChartView)
            {
                // A pivot's chart opens into nothing (ADR-0895), and nothing is drawn on it (ADR-0966).
                if (change.Sketches.Count > 0)
                    dropped.Add($"views.{id}.chart.sketches: the chart is a pivot's now, whose positions move with its layout, so what the user had drawn on it is dropped.");
                var taken = new BoardChartChange(change.HiddenSeries, change.Range, change.Scale, change.Opened);
                if (!taken.IsNone)
                    charts[id] = taken;
                continue;
            }
            if (Of<BoardChartView>(board, id, "chart", dropped) is not { } view)
                continue;
            if (view.IsSurface)
            {
                dropped.Add($"views.{id}.chart: the chart is a 3D surface now, which has none of what the user had changed in it.");
                continue;
            }
            var columns = DrillOf(view.Spec);
            var fits = change.Opened.Count <= columns;
            if (!fits)
                dropped.Add($"views.{id}.chart.opened: the chart opens into {columns} {(columns == 1 ? "column" : "columns")}, and the user had gone into {string.Join(" › ", change.Opened)}.");
            // The range is of the positions that stood there (ADR-0937), so it goes with them.
            var range = fits ? change.Range : null;
            if (range?.Period is { } period && view.Axis != AxisValues.Dates)
            {
                dropped.Add($"views.{id}.chart.range: the chart's axis places no dates, and the user's range, {period}, is counted back over them.");
                range = null;
            }
            var drawn = SketchesFitted(board, view, change.Drawn, dropped);
            var laid = new BoardChartChange(change.HiddenSeries, range is null ? null : BoardChartChange.Said(range, view.Shows), change.Scale, fits ? change.Opened : [], drawn.Sketches, drawn.Removed);
            if (!laid.IsNone)
                charts[id] = laid;
        }
        foreach (var (id, change) in Sheets)
        {
            if (Of<BoardSheetView>(board, id, "sheet", dropped) is not { } view)
                continue;
            if (SheetViewWorkbook.Over(board, view, change) is not var (laid, conflicts))
            {
                dropped.Add($"views.{id}.sheet: the Board writes this sheet anew, and the user had moved cells of it, so what the user changed in it is dropped.");
                continue;
            }
            if (conflicts.Count > 0)
                dropped.Add($"views.{id}.sheet: {SheetSaid.SayConflicts(laid, change.Workbook, conflicts)}; what the Board writes is shown.");
            if (!SheetViewWorkbook.Same(laid.Workbook, laid.Written))
                sheets[id] = laid;
        }
        var inputs = new Dictionary<string, BoardEnteredChange>(StringComparer.Ordinal);
        foreach (var (name, change) in Inputs)
        {
            if (board.Input(name) is not { } input)
            {
                if (change.Rows.Count > 0)
                    dropped.Add($"inputs.{name}: the Board no longer declares input '{name}', which the user filled in {Words.Count(change.Rows.Count, "row")} of.");
                if (change.Answered.Count > 0)
                    dropped.Add($"inputs.{name}: the Board no longer declares input '{name}', of which an AI answered {SayAnswers(change)}.");
            }
            else if (FitEntered(input, change, dropped) is { } fitted)
                inputs[name] = fitted;
        }
        return new BoardDiffReading(new BoardDiff(grids, pivots, charts, sheets, inputs), dropped.AsReadOnly());
    }

    // What the user filled in of `input`, as far as it still takes it; null where nothing of it does.
    private static BoardEnteredChange? FitEntered(BoardInput input, BoardEnteredChange change, List<string> dropped)
    {
        var path = $"inputs.{input.Name}";
        var filled = Words.Count(change.Rows.Count, "row");
        if (!input.Key.SequenceEqual(change.Key, StringComparer.Ordinal)
            || input.Key.Any(name => !input.Shape.TryGetColumn(name, out var column) || column.Kind != change.Kinds[name]))
        {
            if (change.Rows.Count > 0)
            {
                dropped.Add(input.Entered.Count == 0 ? $"{path}: the user fills in no column of input '{input.Name}' now, and had filled in {filled}."
                    : $"{path}: the Board names the rows of input '{input.Name}' by another key, so what the user filled in of {filled} is dropped.");
            }
            if (change.Answered.Count > 0)
                dropped.Add($"{path}: the rows of input '{input.Name}' are named by another key now, or by none, so what an AI answered of {SayAnswers(change)} is dropped.");
            return null;
        }
        var taken = new Dictionary<string, EnteredColumn>(StringComparer.Ordinal);
        foreach (var column in change.Rows.SelectMany(row => row.Values.Keys).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
        {
            var was = change.Kinds[column];
            var held = Words.Count(change.Rows.Count(row => row.Values.ContainsKey(column)), "row");
            if (input.Entered.FirstOrDefault(entered => entered.Name == column) is not { } now)
                dropped.Add($"{path}: the user no longer fills in column '{column}', and had in {held}.");
            else if (now.Kind != was)
                dropped.Add($"{path}: column '{column}', filled in as {BoardInput.NameOf(was)} in {held}, is now {BoardInput.NameOf(now.Kind)}.");
            else
                taken.Add(column, now);
        }
        // A text is held to the choices as they are now, and written as they write it.
        var refused = new List<string>();
        var rows = new List<BoardEnteredRow>();
        foreach (var row in change.Rows)
        {
            var values = new Dictionary<string, object>(StringComparer.Ordinal);
            foreach (var (column, value) in row.Values)
            {
                if (!taken.TryGetValue(column, out var now))
                    continue;
                if (now.Choices is not { } choices)
                    values.Add(column, value);
                else if (choices.FirstOrDefault(choice => string.Equals(choice, (string)value, StringComparison.OrdinalIgnoreCase)) is { } chosen)
                    values.Add(column, chosen);
                else if ($"{path}: '{value}' is no longer a choice of column '{column}'." is var said && !refused.Contains(said))
                    refused.Add(said);
            }
            if (values.Count > 0)
                rows.Add(new BoardEnteredRow(row.Key, values));
        }
        dropped.AddRange(refused);
        // Whether an answer is still to the question the Board asks is known once the data is bound.
        var answered = new Dictionary<string, IReadOnlyList<BoardAnswer>>(StringComparer.Ordinal);
        foreach (var (column, answers) in change.Answered.OrderBy(column => column.Key, StringComparer.Ordinal))
        {
            var now = input.Entered.FirstOrDefault(entered => entered.Name == column);
            if (now?.Ask is not null && now.Kind == change.Kinds[column])
                answered[column] = answers;
            else
                dropped.Add($"{path}: an AI no longer answers column '{column}'{(now?.Ask is null ? "" : $" as {BoardInput.NameOf(change.Kinds[column])}")}, and had in {Words.Count(answers.Count, "row")}.");
        }
        if (rows.Count == 0 && answered.Count == 0)
            return null;
        var named = rows.SelectMany(row => row.Values.Keys).Concat(change.Key).Concat(answered.Keys).ToHashSet(StringComparer.Ordinal);
        return new BoardEnteredChange(change.Key, change.Kinds.Where(kind => named.Contains(kind.Key)).ToDictionary(StringComparer.Ordinal), rows, answered);
    }

    // The columns an AI answered, each with how many rows: `team in 40 rows`.
    private static string SayAnswers(BoardEnteredChange change) => Words.And([.. change.Answered.OrderBy(column => column.Key, StringComparer.Ordinal)
        .Select(column => $"{column.Key} in {Words.Count(column.Value.Count, "row")}")]);

    /// <summary>
    /// This Diff, made on the Board <paramref name="drawn"/>, laid against <paramref name="board"/>, the Board sent
    /// since (ADR-0722): each part <paramref name="board"/> sets differently from <paramref name="drawn"/> is the
    /// Board's newer word and drops the user's change to it — a grid's sorts, its filter, its columns' order, a
    /// column's width or pin, the groups opened or closed; a pivot's layout; a chart's range, scale and what was gone into, when its axis changed — and every other part
    /// is kept. A part dropped where the user had changed it is named; one where the user had not is the Board's own
    /// and goes unsaid. A sheet's part is merged cell by cell by <see cref="FitTo"/>, which needs no Board drawn: the part holds what it was made on (ADR-0804). What no longer fits <paramref name="board"/> at all is <see cref="FitTo"/>'s, laid after this.
    /// </summary>
    /// <param name="drawn">The Board this Diff was made on.</param>
    /// <param name="board">The Board sent since.</param>
    public BoardDiffReading Since(BoardReading drawn, BoardReading board)
    {
        ArgumentNullException.ThrowIfNull(drawn);
        ArgumentNullException.ThrowIfNull(board);
        var dropped = new List<string>();
        var grids = new Dictionary<string, BoardGridChange>(StringComparer.Ordinal);
        var pivots = new Dictionary<string, BoardPivotChange>(StringComparer.Ordinal);
        var charts = new Dictionary<string, BoardChartChange>(StringComparer.Ordinal);
        foreach (var (id, change) in Grids)
        {
            grids[id] = drawn.View(id) is BoardGridView was && board.View(id) is BoardGridView now
                ? GridSince(id, change, was.Grid, now.Grid, dropped)
                : change;
        }
        foreach (var (id, change) in Pivots)
        {
            if (drawn.View(id) is BoardPivotView was && board.View(id) is BoardPivotView now
                && PivotLayoutJson.Write(was.Layout) != PivotLayoutJson.Write(now.Layout))
            {
                if (PivotLayoutJson.Write(change.Layout) != PivotLayoutJson.Write(was.Layout))
                    dropped.Add($"views.{id}.pivot.layout: the Board lays this pivot out anew.");
            }
            else
            {
                pivots[id] = change;
            }
        }
        foreach (var (id, change) in Charts)
        {
            // A chart that is a 3D surface now has none of it, which FitTo says once (ADR-0965).
            if (drawn.View(id) is not (BoardChartView or BoardPivotChartView) || board.View(id) is not (BoardChartView { IsSurface: false } or BoardPivotChartView))
            {
                charts[id] = change;
                continue;
            }
            var marks = drawn.View(id) is BoardChartView from && board.View(id) is BoardChartView to ? SketchesUnder(from, to, change.Drawn, dropped) : change.Drawn;
            var (range, scale, opened) = (change.Range, change.Scale, change.Opened);
            if (!SameAxis(drawn, board, id) && (change.Range is not null || change.Scale is not null || change.Opened.Count > 0))
            {
                dropped.Add($"views.{id}.chart.axis: the Board sets this chart's axis anew, so the range and the scale the user chose{(change.Opened.Count == 0 ? "" : ", and what they had gone into,")} are dropped.");
                (range, scale, opened) = (null, null, []);
            }
            else if (change.Opened.Count > 0 && drawn.View(id) is BoardChartView was && board.View(id) is BoardChartView now
                && !was.Series.Select(s => s.X).Distinct().SequenceEqual(now.Series.Select(s => s.X).Distinct()))
            {
                dropped.Add($"views.{id}.chart.opened: the Board stands this chart's series at other columns, so what the user had gone into is dropped.");
                (range, opened) = (null, []);
            }
            charts[id] = new BoardChartChange(change.HiddenSeries, range, scale, opened, marks.Sketches, marks.Removed);
        }
        return new BoardDiffReading(new BoardDiff(grids, pivots, charts, Sheets, Inputs), dropped.AsReadOnly());
    }

    /// <summary>This Diff without the parts of the views and the inputs <paramref name="ids"/> names: what the user changed or
    /// filled in there is dropped, as a call's <c>reset</c> asks (ADR-0722, ADR-0806).</summary>
    /// <param name="ids">The views and the inputs whose parts are dropped.</param>
    public BoardDiff Without(IEnumerable<string> ids)
    {
        ArgumentNullException.ThrowIfNull(ids);
        var gone = ids.ToHashSet(StringComparer.Ordinal);
        return new BoardDiff(
            Grids.Where(p => !gone.Contains(p.Key)).ToDictionary(StringComparer.Ordinal),
            Pivots.Where(p => !gone.Contains(p.Key)).ToDictionary(StringComparer.Ordinal),
            Charts.Where(p => !gone.Contains(p.Key)).ToDictionary(StringComparer.Ordinal),
            Sheets.Where(p => !gone.Contains(p.Key)).ToDictionary(StringComparer.Ordinal),
            Inputs.Where(p => !gone.Contains(p.Key)).ToDictionary(StringComparer.Ordinal));
    }

    // A grid's part laid against a Board that sets its grid as `now`, where it set it as `was` when the user changed it.
    private static BoardGridChange GridSince(string id, BoardGridChange change, GridViewSpecReading drawn, GridViewSpecReading sent, List<string> dropped)
    {
        var path = $"views.{id}.grid";
        var (was, now) = (drawn.ViewState, sent.ViewState);
        var state = change.ViewState;
        var sorts = state.Sorts;
        if (!was.Sorts.SequenceEqual(now.Sorts))
        {
            if (!state.Sorts.SequenceEqual(was.Sorts))
                dropped.Add($"{path}.sorts: the Board sorts this grid anew.");
            sorts = now.Sorts;
        }
        var filter = state.Filter;
        if (!SameFilter(was.Filter, now.Filter))
        {
            if (!SameFilter(state.Filter, was.Filter))
                dropped.Add($"{path}.filter: the Board filters this grid anew.");
            filter = now.Filter;
        }
        var wasColumn = was.Columns.ToDictionary(c => c.Column, StringComparer.Ordinal);
        var nowColumn = now.Columns.ToDictionary(c => c.Column, StringComparer.Ordinal);
        var columns = state.Columns.Select(column =>
        {
            if (!wasColumn.TryGetValue(column.Column, out var before) || !nowColumn.TryGetValue(column.Column, out var after))
                return column;
            var width = column.Width;
            var pinned = column.Pinned;
            if (before.Width != after.Width)
            {
                if (column.Width != before.Width)
                    dropped.Add($"{path}.columns.{column.Column}.width: the Board sets this column's width anew.");
                width = after.Width;
            }
            if (before.Pinned != after.Pinned)
            {
                if (column.Pinned != before.Pinned)
                    dropped.Add($"{path}.columns.{column.Column}.pinned: the Board pins this column anew.");
                pinned = after.Pinned;
            }
            return new ColumnViewState(column.Column, width, pinned);
        }).ToList();
        // The order of the columns both Boards show: one the Board reorders is laid out in its new order.
        static string Order(IEnumerable<ColumnViewState> list, params IReadOnlyCollection<string>[] among)
            => string.Join('\0', list.Where(c => among.All(names => names.Contains(c.Column))).Select(c => c.Column));
        var wasNames = wasColumn.Keys.ToHashSet(StringComparer.Ordinal);
        var nowNames = nowColumn.Keys.ToHashSet(StringComparer.Ordinal);
        if (Order(was.Columns, nowNames) != Order(now.Columns, wasNames))
        {
            // The user reordered when the columns they show stand otherwise than the Board drawn stood them.
            var userNames = columns.Select(c => c.Column).ToHashSet(StringComparer.Ordinal);
            if (Order(columns, wasNames, nowNames) != Order(was.Columns, nowNames, userNames))
                dropped.Add($"{path}.columns: the Board orders this grid's columns anew.");
            // A column the new Board no longer shows goes last, where FitTo drops it by name.
            var byName = columns.ToDictionary(c => c.Column, StringComparer.Ordinal);
            columns = [
                .. now.Columns.Where(c => byName.ContainsKey(c.Column)).Select(c => byName[c.Column]),
                .. columns.Where(c => !nowColumn.ContainsKey(c.Column)),
            ];
        }
        // The pinned columns are the leading ones (ADR-0004): a pin the new order leaves behind a column not pinned is
        // let go.
        var unpinnedSeen = false;
        for (var i = 0; i < columns.Count; i++)
        {
            var column = columns[i];
            if (!column.Pinned)
            {
                unpinnedSeen = true;
                continue;
            }
            if (!unpinnedSeen)
                continue;
            if (!(nowColumn.TryGetValue(column.Column, out var after) && after.Pinned))
                dropped.Add($"{path}.columns.{column.Column}.pinned: the Board orders the columns anew, and a pinned column stands before every other.");
            columns[i] = new ColumnViewState(column.Column, column.Width, pinned: false);
        }
        var groups = change.Groups;
        if (groups is not null && !(drawn.OpenLevels == sent.OpenLevels && drawn.GroupBy.SequenceEqual(sent.GroupBy, StringComparer.Ordinal)))
        {
            dropped.Add(GroupedAnew(path));
            groups = null;
        }
        var read = (filter?.Columns.Keys ?? []).Concat(groups?.By ?? []).ToHashSet(StringComparer.Ordinal);
        return new BoardGridChange(new GridViewState(columns, sorts, filter), change.Hidden,
            change.Kinds.Where(k => read.Contains(k.Key)).ToDictionary(StringComparer.Ordinal), groups);
    }

    private static string GroupedAnew(string path) => $"{path}.groups: the Board groups this grid anew.";

    // Whether two filters are the same condition, as a View State compares them.
    private static bool SameFilter(GridFilter? a, GridFilter? b) => new GridViewState([], [], a) == new GridViewState([], [], b);

    // Whether a chart's positions are what they were: a Chart Spec's axis, or, for the chart of a pivot (ADR-0895), how that pivot is
    // laid out and what stands across.
    private static bool SameAxis(BoardReading drawn, BoardReading board, string id) => (drawn.View(id), board.View(id)) switch
    {
        (BoardChartView was, BoardChartView now) => JsonNode.DeepEquals(AxisOf(was.Spec), AxisOf(now.Spec)),
        (BoardPivotChartView was, BoardPivotChartView now) => was.Chart.ByValue == now.Chart.ByValue && LaidOut(drawn, was) == LaidOut(board, now),
        _ => false,
    };

    private static string LaidOut(BoardReading board, BoardPivotChartView chart) => PivotLayoutJson.Write(((BoardPivotView)board.View(chart.Chart.Pivot)!).Layout);

    // A Chart Spec's axis, null where it has none.
    private static JsonNode? AxisOf(string spec) => JsonNode.Parse(spec) is JsonObject root ? root["axis"] : null;

    // What a chart's part says is drawn, as far as the view still takes it (ADR-0966).
    private static SketchesChange SketchesFitted(BoardReading board, BoardChartView view, SketchesChange drawn, List<string> dropped)
    {
        if (drawn.IsNone)
            return drawn;
        var path = $"views.{view.Id}.chart.sketches";
        var written = SketchesChange.Written(view.Spec);
        if (written is null && BoardSpec.DrawingRefusal(view.Spec, name => board.Input(name)!.Shape) is { } refusal)
        {
            if (drawn.Sketches.Count > 0)
                dropped.Add($"{path}: what the user had drawn on the chart is dropped, since {refusal}");
            return SketchesChange.None;
        }
        var (within, gone) = drawn.Within(written?.Count ?? 0);
        if (gone > 0)
            dropped.Add($"{path}: {SketchesChange.SayDropped(gone)}");
        return within;
    }

    // What a chart's part says is drawn, made on the view `was`, laid on `now` (ADR-0966).
    private static SketchesChange SketchesUnder(BoardChartView was, BoardChartView now, SketchesChange drawn, List<string> dropped)
    {
        if (drawn.IsNone)
            return drawn;
        var path = $"views.{now.Id}.chart.sketches";
        if (now.Axis is { } axis && was.Axis != axis)
        {
            if (drawn.Sketches.Count > 0)
                dropped.Add($"{path}: the chart's axis is of {Camel(axis.ToString())} now, so what the user had drawn on it is dropped.");
            return SketchesChange.None;
        }
        var (change, gone) = drawn.Since(SketchesChange.Written(was.Spec) ?? [], SketchesChange.Written(now.Spec) ?? []);
        if (gone > 0)
            dropped.Add($"{path}: {SketchesChange.SayDropped(gone)}");
        return change;
    }

    // The input's columns a layout reads: those it places, and the Base Fields its values are calculated in (ADR-0780),
    // which it need not place. A Field Group's is the field it groups (ADR-0783).
    internal static IEnumerable<string> Placed(PivotLayout layout) => layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Select(f => SourceField(layout, f.Field))
        .Concat(layout.Values.Select(v => v.Field))
        .Concat(layout.Values.Where(v => v.ShowValuesAs.TakesBaseField()).Select(v => v.BaseField).OfType<string>().Select(name => SourceField(layout, name)));

    // The input's column a name a pivot's layout places is read from.
    internal static string SourceField(PivotLayout layout, string name) => GroupNamed(layout, name)?.Field ?? name;

    // The Field Group a layout places under a name, null where the name is a column's own (ADR-0783).
    internal static PivotFieldGroup? GroupNamed(PivotLayout layout, string name) => layout.Groups.FirstOrDefault(group => group.Name == name);

    // How many columns a Chart Spec's bars open into (ADR-0937): its reader has read them.
    private static int DrillOf(string spec) => AxisOf(spec) is JsonObject axis && axis["drill"] is JsonArray drill ? drill.Count : 0;

    private static T? Of<T>(BoardReading board, string id, string kind, List<string> dropped) where T : BoardView
    {
        switch (board.View(id))
        {
            case T view:
                return view;
            case null:
                dropped.Add($"views.{id}.{kind}: the Board no longer has view '{id}'.");
                return null;
            case var other:
                dropped.Add($"views.{id}.{kind}: view '{id}' is now a {BoardSpec.KindOf(other)}, not a {kind}.");
                return null;
        }
    }

    // Puts column `name` back among `columns`, after the nearest one before it in the Board's order, as the Board pins and
    // sizes it, but never pinned past one that is not nor left between two that are: the pinned lead.
    private static void ShowAgain(List<ColumnViewState> columns, string name, IReadOnlyList<ColumnViewState> declared)
    {
        var at = declared.TakeWhile(column => column.Column != name).Count();
        var to = declared.Take(at).Select(column => columns.FindIndex(shown => shown.Column == column.Column)).LastOrDefault(position => position >= 0, -1) + 1;
        var pinned = (to < columns.Count && columns[to].Pinned) || (declared[at].Pinned && columns.Take(to).All(column => column.Pinned));
        columns.Insert(to, new ColumnViewState(name, declared[at].Width, pinned));
    }

    private static BoardGridChange? FitGrid(BoardReading board, BoardGridView view, BoardGridChange change, List<string> dropped)
    {
        var path = $"views.{view.Id}.grid";
        var shown = view.Grid.Columns.Select(c => c.Column).ToHashSet(StringComparer.Ordinal);
        var kinds = view.Grid.Columns.ToDictionary(c => c.Column, c => c.Kind, StringComparer.Ordinal);
        var state = change.ViewState;
        var columns = new List<ColumnViewState>();
        foreach (var column in state.Columns)
        {
            if (shown.Contains(column.Column))
                columns.Add(column);
            else
                dropped.Add($"{path}: column '{column.Column}' is no longer shown by view '{view.Id}'.");
        }
        var hidden = new List<string>();
        foreach (var column in change.Hidden)
        {
            if (view.Grid.GroupBy.Contains(column, StringComparer.Ordinal))
            {
                // A group's row would stand with no name (ADR-0801).
                dropped.Add($"{path}.hidden: the Board groups this grid by column '{column}'.");
                ShowAgain(columns, column, view.Grid.ViewState.Columns);
            }
            else if (shown.Contains(column))
                hidden.Add(column);
            else
                dropped.Add($"{path}: column '{column}', hidden, is no longer shown by view '{view.Id}'.");
        }
        var placed = columns.Select(c => c.Column).Concat(hidden).ToHashSet(StringComparer.Ordinal);
        foreach (var added in view.Grid.ViewState.Columns.Where(c => !placed.Contains(c.Column)))
            columns.Add(new ColumnViewState(added.Column, added.Width));
        if (columns.Count == 0)
        {
            dropped.Add($"{path}: none of the columns it shows is shown by view '{view.Id}' now, and a grid shows one at least.");
            return null;
        }
        var sorts = new List<SortSpec>();
        foreach (var sort in state.Sorts)
        {
            if (shown.Contains(sort.Column))
                sorts.Add(sort);
            else
                dropped.Add($"{path}: the sort on column '{sort.Column}', which view '{view.Id}' no longer shows.");
        }
        GridFilter? filter = null;
        if (state.Filter is { } held)
        {
            var kept = new Dictionary<string, FilterSpec>(StringComparer.Ordinal);
            foreach (var (column, spec) in held.Columns)
            {
                // A filter's operands are of its column's kind: one set on a column declared another kind
                // then would be laid over a column it no longer reads (spine rule 1).
                if (!shown.Contains(column))
                    dropped.Add($"{path}: the filter on column '{column}', which view '{view.Id}' no longer shows.");
                else if (change.Kinds.TryGetValue(column, out var was) && was != kinds[column])
                    dropped.Add($"{path}: the filter on column '{column}', set on {BoardInput.NameOf(was)}, which the column now is not; it is {BoardInput.NameOf(kinds[column])}.");
                else
                    kept[column] = spec;
            }
            filter = kept.Count == 0 && held.Opaque is null && held.Search is null ? null : held with { Columns = kept };
        }
        // The groups the user opened or closed, where the grid is grouped as it was then, by columns of the same kinds: opened
        // means closed where the Board opens another number of levels, and a value of another kind names no group (ADR-0801).
        var groups = change.Groups is { Toggled.Count: > 0 } toggled ? toggled : null;
        if (groups is not null && !(groups.OpenLevels == view.Grid.OpenLevels && groups.By.SequenceEqual(view.Grid.GroupBy, StringComparer.Ordinal)
            && groups.By.All(column => change.Kinds[column] == kinds[column])))
        {
            dropped.Add(GroupedAnew(path));
            groups = null;
        }
        var fitted = new BoardGridChange(new GridViewState(columns, sorts, filter), hidden,
            (filter?.Columns.Keys ?? []).Concat(groups?.By ?? []).Distinct(StringComparer.Ordinal).ToDictionary(c => c, c => kinds[c], StringComparer.Ordinal), groups);
        return fitted.ViewState == view.Grid.ViewState && fitted.Hidden.Count == 0 && groups is null ? null : fitted;
    }

    private static BoardGridChange ReadGrid(JsonNode? node, string path)
    {
        if (node is not JsonObject grid)
            throw new BoardRefusedException(path, "A grid's part is an object holding its 'viewState' and its 'hidden' columns.");
        Members(grid, GridKeys, path, "A grid's part");
        if (grid["viewState"] is not JsonObject viewState)
            throw new BoardRefusedException($"{path}.viewState", "A grid's part holds its View State in 'viewState'.");
        // Read against the names it holds itself: whether each is still the grid's is FitTo's, which
        // drops by name what this reader would refuse whole.
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var list in new[] { viewState["columns"], viewState["sorts"] })
        {
            if (list is JsonArray items)
            {
                foreach (var item in items)
                {
                    if (item is JsonObject one && one["column"] is JsonValue name && name.TryGetValue<string>(out var text))
                        names.Add(text);
                }
            }
        }
        if (viewState["filter"] is JsonObject filter && filter["columns"] is JsonObject filtered)
            names.UnionWith(filtered.Select(p => p.Key));
        GridViewState state;
        try
        {
            state = GridViewStateJson.Read(viewState.ToJsonString(), names);
        }
        catch (Exception e) when (e is JsonException or ArgumentException)
        {
            throw new BoardRefusedException($"{path}.viewState", e.Message);
        }
        var hidden = Texts(grid["hidden"], $"{path}.hidden", "A grid's 'hidden' is a list of column names.");
        if (hidden.FirstOrDefault(h => state.Columns.Any(c => c.Column == h)) is { } both)
            throw new BoardRefusedException($"{path}.hidden", $"Column '{both}' is both shown and hidden.");
        var kinds = ReadKinds(grid["kinds"], $"{path}.kinds");
        return new BoardGridChange(state, hidden, kinds, grid["groups"] is { } groups ? ReadGroups(groups, kinds, $"{path}.groups") : null);
    }

    private static BoardGridGroups ReadGroups(JsonNode node, IReadOnlyDictionary<string, SnapshotKind>? kinds, string path)
    {
        const string GroupedByList = "A grid's groups name the columns they are 'by', outermost first.";
        const string ToggledList = "The groups 'toggled' are a list, each the list of its values from the outermost level down.";
        if (node is not JsonObject groups)
            throw new BoardRefusedException(path, "A grid's 'groups' is an object: the columns it is grouped 'by', and the groups 'toggled'.");
        Members(groups, GroupKeys, path, "A grid's 'groups'");
        var by = Texts(groups["by"], $"{path}.by", GroupedByList);
        if (by.Length == 0)
            throw new BoardRefusedException($"{path}.by", GroupedByList);
        var columns = new DataShapeColumn[by.Length];
        for (var i = 0; i < by.Length; i++)
        {
            if (Array.IndexOf(by, by[i]) != i)
                throw new BoardRefusedException($"{path}.by[{i}]", $"The grid groups by column '{by[i]}' twice.");
            if (kinds is null || !kinds.TryGetValue(by[i], out var kind))
                throw new BoardRefusedException($"{path}.by[{i}]", $"The grid groups by column '{by[i]}', whose kind its 'kinds' does not say.");
            columns[i] = new DataShapeColumn(by[i], kind);
        }
        // Left out, as a Board leaves it out, it is none.
        var openLevels = 0;
        if (groups["openLevels"] is { } levels
            && !(levels is JsonValue number && number.GetValueKind() == JsonValueKind.Number && number.TryGetValue(out openLevels) && openLevels >= 0 && openLevels <= by.Length))
        {
            throw new BoardRefusedException($"{path}.openLevels", $"The grid opens a number of its {by.Length} {(by.Length == 1 ? "level" : "levels")}, 0 to {by.Length}.");
        }
        if (groups["toggled"] is not JsonArray toggled)
            throw new BoardRefusedException($"{path}.toggled", ToggledList);
        var paths = new List<IReadOnlyList<object?>>();
        for (var i = 0; i < toggled.Count; i++)
        {
            var at = $"{path}.toggled[{i}]";
            if (toggled[i] is not JsonArray group)
                throw new BoardRefusedException(at, ToggledList);
            if (group.Count == 0 || group.Count > by.Length)
                throw new BoardRefusedException(at, $"A group's path holds a value for each level down to its own, at most {by.Length}, and this one holds {group.Count}.");
            paths.Add([.. group.Select((value, level) => ReadValue(value, columns[level], $"{at}[{level}]"))]);
        }
        return new BoardGridGroups(by, openLevels, paths);
    }

    // A value written as an output's is, read as a Board Input reads one of its column (ADR-0341).
    private static object? ReadValue(JsonNode? value, DataShapeColumn column, string path)
    {
        try
        {
            var read = new BoardInput("groups", [column]).FromJson(new JsonArray(new JsonObject { [column.Name] = value?.DeepClone() }).ToJsonString());
            return read.ValueAt(read.Rows.Single(), read[column.Name]);
        }
        catch (BoardRefusedException)
        {
            throw new BoardRefusedException(path, $"Column '{column.Name}' is {BoardInput.NameOf(column.Kind)}, and this value is not.");
        }
    }

    private static JsonObject Grid(BoardGridChange change)
    {
        var grid = new JsonObject
        {
            ["viewState"] = JsonNode.Parse(GridViewStateJson.Write(change.ViewState)),
            ["hidden"] = Strings(change.Hidden),
            ["kinds"] = KindsJson(change.Kinds),
        };
        if (change.Groups is not { } groups)
            return grid;
        var written = new JsonObject { ["by"] = Strings(groups.By) };
        if (groups.OpenLevels != 0)
            written["openLevels"] = groups.OpenLevels;
        written["toggled"] = new JsonArray([.. groups.Toggled.Select(path => (JsonNode)new JsonArray([.. path.Select(Value)]))]);
        grid["groups"] = written;
        return grid;
    }

    private static JsonNode? Value(object? value)
    {
        using var stream = new MemoryStream();
        using (var json = new Utf8JsonWriter(stream))
            BoardOutput.Write(json, value);
        return JsonNode.Parse(stream.ToArray());
    }

    private static BoardPivotChange ReadPivot(JsonNode? node, string path)
    {
        if (node is not JsonObject pivot)
            throw new BoardRefusedException(path, "A pivot's part is an object holding its 'layout'.");
        Members(pivot, PivotKeys, path, "A pivot's part");
        if (pivot["layout"] is not JsonObject layout)
            throw new BoardRefusedException($"{path}.layout", "A pivot's part holds its Pivot Layout in 'layout'.");
        try
        {
            return new BoardPivotChange(PivotLayoutJson.Read(layout.ToJsonString()), ReadKinds(pivot["kinds"], $"{path}.kinds"));
        }
        catch (Exception e) when (e is FormatException or JsonException or ArgumentException or InvalidOperationException or NotSupportedException)
        {
            throw new BoardRefusedException($"{path}.layout", $"The pivot's layout cannot be read: {e.Message}");
        }
    }

    private static Dictionary<string, SnapshotKind>? ReadKinds(JsonNode? node, string path)
    {
        if (node is null)
            return null;
        if (node is not JsonObject kinds)
            throw new BoardRefusedException(path, "A part's 'kinds' is an object naming each column's kind.");
        var read = new Dictionary<string, SnapshotKind>(StringComparer.Ordinal);
        foreach (var (column, value) in kinds)
        {
            if (value is not JsonValue name || !name.TryGetValue<string>(out var text) || !BoardInput.KindNames.Contains(text))
                throw new BoardRefusedException($"{path}.{column}", $"A column's kind is one of {string.Join(", ", BoardInput.KindNames)}.");
            read[column] = Enum.GetValues<SnapshotKind>().First(k => BoardInput.NameOf(k) == text);
        }
        return read;
    }

    private static JsonObject KindsJson(IReadOnlyDictionary<string, SnapshotKind> kinds)
    {
        var json = new JsonObject();
        foreach (var (column, kind) in kinds.OrderBy(k => k.Key, StringComparer.Ordinal))
            json[column] = BoardInput.NameOf(kind);
        return json;
    }

    internal static Dictionary<string, SnapshotKind> KindsOf(DataShape shape, IEnumerable<string> columns)
    {
        var kinds = new Dictionary<string, SnapshotKind>(StringComparer.Ordinal);
        foreach (var column in columns)
        {
            if (shape.TryGetColumn(column, out var declared))
                kinds[column] = declared.Kind;
        }
        return kinds;
    }

    private static BoardSheetChange ReadSheet(JsonNode? node, string path)
    {
        if (node is not JsonObject sheet)
            throw new BoardRefusedException(path, "A sheet's part is an object holding the Workbook Documents 'written' and 'workbook'.");
        Members(sheet, SheetKeys, path, "A sheet's part");
        WorkbookDocument Document(string name)
        {
            if (sheet[name] is not JsonObject document)
                throw new BoardRefusedException($"{path}.{name}", $"A sheet's part holds a Workbook Document in '{name}'.");
            try
            {
                return WorkbookDocument.FromJson(document.ToJsonString());
            }
            catch (SheetDocumentException e)
            {
                throw new BoardRefusedException($"{path}.{name}", e.Message);
            }
        }
        var moved = sheet.ContainsKey("moved")
            ? sheet["moved"] is JsonValue said && said.TryGetValue<bool>(out var value)
                ? value
                : throw new BoardRefusedException($"{path}.moved", "A sheet's part says whether the user moved cells of it in 'moved', true or false.")
            : false;
        return new BoardSheetChange(Document("written"), Document("workbook"), moved);
    }

    private static BoardChartChange ReadChart(JsonNode? node, string path)
    {
        if (node is not JsonObject chart)
            throw new BoardRefusedException(path, "A chart's part is an object.");
        Members(chart, ChartKeys, path, "A chart's part");
        var hidden = Texts(chart["hidden"], $"{path}.hidden", "A chart's 'hidden' is a list of series keys.");
        ChartRange? range = null;
        if (chart["range"] is { } rangeNode)
        {
            if (rangeNode is not JsonObject value)
                throw new BoardRefusedException($"{path}.range", "A chart's range is an object.");
            Members(value, RangeKeys, $"{path}.range", "A chart's range");
            double? End(string key) => value[key] switch
            {
                null => null,
                JsonValue end when end.TryGetValue<double>(out var number) && double.IsFinite(number) => number,
                _ => throw new BoardRefusedException($"{path}.range.{key}", "An end of a range is a number in the axis' values."),
            };
            range = new ChartRange(End("from"), End("to"), End("yFrom"), End("yTo"));
            if (value["period"] is { } said)
            {
                if (!(said is JsonValue text && text.TryGetValue<string>(out var written) && ChartPeriod.TryParse(written, out var period) && period != ChartPeriod.All))
                    throw new BoardRefusedException($"{path}.range.period", "A range's period is a text such as '3 months' or 'year to date'.");
                if ((range.From is not null ? "from" : range.To is not null ? "to" : null) is { } end)
                    throw new BoardRefusedException($"{path}.range.{end}", "A range that says a period says no 'from' and no 'to': it is counted back from the end of the data.");
                range = range with { Period = period };
            }
        }
        AxisScale? scale = null;
        if (chart["scale"] is { } scaleNode)
        {
            scale = scaleNode is JsonValue name && name.TryGetValue<string>(out var text)
                && Enum.GetNames<AxisScale>().FirstOrDefault(n => Camel(n) == text) is { } known
                ? Enum.Parse<AxisScale>(known)
                : throw new BoardRefusedException($"{path}.scale", $"A chart's scale is one of {string.Join(", ", Enum.GetNames<AxisScale>().Select(Camel))}.");
        }
        var opened = Texts(chart["opened"], $"{path}.opened", "A chart's 'opened' is a list of the names gone into, outermost first.");
        var sketches = SketchesChange.Read(chart["sketches"], $"{path}.sketches");
        var removed = Texts(chart["sketchesRemoved"], $"{path}.sketchesRemoved", "A chart's 'sketchesRemoved' is a list of the Board's drawings the user took off, each by its id.");
        return new BoardChartChange(hidden, range, scale, [.. opened], sketches, removed);
    }

    private static JsonObject Chart(BoardChartChange change)
    {
        var chart = new JsonObject { ["hidden"] = Strings(change.HiddenSeries) };
        if (change.Range is { } range)
        {
            var value = new JsonObject();
            void End(string key, double? end)
            {
                if (end is { } number)
                    value[key] = number;
            }
            if (range.Period is { } period)
                value["period"] = period.ToString();
            End("from", range.From);
            End("to", range.To);
            End("yFrom", range.YFrom);
            End("yTo", range.YTo);
            chart["range"] = value;
        }
        if (change.Scale is { } scale)
            chart["scale"] = Camel(scale.ToString());
        if (change.Opened.Count > 0)
            chart["opened"] = Strings(change.Opened);
        if (change.Sketches.Count > 0)
            chart["sketches"] = JsonNode.Parse(new ChartSketches(change.Sketches.ToEquatableList()).ToJson());
        if (change.SketchesRemoved.Count > 0)
            chart["sketchesRemoved"] = Strings(change.SketchesRemoved);
        return chart;
    }

    private static string Camel(string name) => string.Concat(char.ToLowerInvariant(name[0]).ToString(CultureInfo.InvariantCulture), name[1..]);

    private static JsonArray Strings(IEnumerable<string> values) => [.. values.Select(v => (JsonNode)JsonValue.Create(v))];

    private static string[] Texts(JsonNode? node, string path, string message)
    {
        if (node is null)
            return [];
        if (node is not JsonArray items)
            throw new BoardRefusedException(path, message);
        var texts = new List<string>();
        foreach (var item in items)
        {
            if (item is not JsonValue value || !value.TryGetValue<string>(out var text))
                throw new BoardRefusedException(path, message);
            texts.Add(text);
        }
        return [.. texts];
    }

    private static void Members(JsonObject node, string[] known, string path, string what)
    {
        foreach (var (name, _) in node)
        {
            if (!known.Contains(name))
                throw new BoardRefusedException(path.Length == 0 ? name : $"{path}.{name}", $"{what} has no member '{name}'.");
        }
    }

    private static IReadOnlyDictionary<string, T> Copy<T>(IReadOnlyDictionary<string, T>? parts)
    {
        var copy = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var (id, part) in parts ?? new Dictionary<string, T>())
        {
            ArgumentNullException.ThrowIfNull(id);
            copy[id] = part ?? throw new ArgumentException($"View '{id}''s part is null.");
        }
        return copy.AsReadOnly();
    }
}

/// <summary>A Board Diff read back and laid against a Board (<see cref="BoardDiff.FitTo"/>).</summary>
/// <param name="Diff">The parts that still fit.</param>
/// <param name="Dropped">One sentence per part, or part of one, that no longer fits, naming its path.</param>
public sealed record BoardDiffReading(BoardDiff Diff, IReadOnlyList<string> Dropped);

/// <summary>The groups the user opened or closed in a Board's grid (ADR-0801): those that stand otherwise than the Board's
/// <c>openLevels</c> has them, each named by the values of its path. They are said of a grid grouped by these columns with this
/// many levels open, and mean nothing in another.</summary>
public sealed class BoardGridGroups
{
    /// <summary>Groups of a grid grouped by <paramref name="by"/>, <paramref name="openLevels"/> of its levels open.</summary>
    /// <param name="by">The columns, outermost first.</param>
    /// <param name="openLevels">How many levels the Board opens, from the outermost.</param>
    /// <param name="toggled">Each group opened or closed, by its values from the outermost level down to its own; one named
    /// twice is kept once.</param>
    /// <exception cref="ArgumentException">No column, one named twice, or a path of no value or of more than the
    /// levels.</exception>
    /// <exception cref="ArgumentOutOfRangeException">A count its levels do not have.</exception>
    public BoardGridGroups(IReadOnlyList<string> by, int openLevels, IEnumerable<IReadOnlyList<object?>> toggled)
    {
        ArgumentNullException.ThrowIfNull(by);
        ArgumentNullException.ThrowIfNull(toggled);
        By = Array.AsReadOnly([.. by]);
        if (By.Count == 0)
            throw new ArgumentException("A grid of groups is grouped by one column at least.", nameof(by));
        if (By.Distinct(StringComparer.Ordinal).Count() != By.Count)
            throw new ArgumentException("A grid is grouped by a column once.", nameof(by));
        if (openLevels < 0 || openLevels > By.Count)
            throw new ArgumentOutOfRangeException(nameof(openLevels), openLevels, $"A grid of {By.Count} levels opens 0 to {By.Count} of them.");
        OpenLevels = openLevels;
        var paths = new List<IReadOnlyList<object?>>();
        // Each once, as a link's condition holds its tuples.
        var named = new HashSet<object?[]>(LinkCondition.TupleComparer.Instance);
        foreach (var path in toggled)
        {
            ArgumentNullException.ThrowIfNull(path, nameof(toggled));
            if (path.Count == 0 || path.Count > By.Count)
                throw new ArgumentException($"A group is named by 1 to {By.Count} values, and {path.Count} are given.", nameof(toggled));
            var values = path.ToArray();
            if (named.Add(values))
                paths.Add(Array.AsReadOnly(values));
        }
        Toggled = paths.AsReadOnly();
    }

    /// <summary>The columns the grid was grouped by, outermost first.</summary>
    public IReadOnlyList<string> By { get; }

    /// <summary>How many levels the Board opened, from the outermost.</summary>
    public int OpenLevels { get; }

    /// <summary>Each group opened or closed, by its values from the outermost level down to its own, once, in the order the user
    /// did.</summary>
    public IReadOnlyList<IReadOnlyList<object?>> Toggled { get; }
}

/// <summary>A grid's part of a Board Diff: the View State it is shown under, the columns the user
/// hid, which the View State leaves out — so that a column the Board adds later is shown, not taken
/// for one hidden — and the groups the user opened or closed.</summary>
public sealed class BoardGridChange
{
    /// <summary>A grid's part: <paramref name="viewState"/>, and <paramref name="hidden"/>, the columns it
    /// leaves out; <paramref name="kinds"/> are the kinds of the columns its filter reads, as the input
    /// declared them when it was set, so a filter on a column declared another kind since is dropped,
    /// not laid over it. Null where they are not known, which checks nothing.</summary>
    /// <exception cref="ArgumentException">A column is both shown and hidden, or is pinned at the trailing edge, which a
    /// Board's view does not hold (ADR-0857).</exception>
    public BoardGridChange(GridViewState viewState, IEnumerable<string> hidden, IReadOnlyDictionary<string, SnapshotKind>? kinds = null)
        : this(viewState, hidden, kinds, null)
    {
    }

    /// <summary>A grid's part, the groups the user opened or closed among it (ADR-0801).</summary>
    /// <param name="viewState">The columns shown, and the sort and the filter.</param>
    /// <param name="hidden">The columns the user hid.</param>
    /// <param name="kinds">The kinds of the columns its filter reads and of those <paramref name="groups"/> are by.</param>
    /// <param name="groups">The groups; null where every one stands as the Board has it.</param>
    /// <exception cref="ArgumentException">A column is both shown and hidden, or <paramref name="kinds"/> does not say the kind
    /// of a column the groups are by, by which their values are read.</exception>
    public BoardGridChange(GridViewState viewState, IEnumerable<string> hidden, IReadOnlyDictionary<string, SnapshotKind>? kinds, BoardGridGroups? groups)
    {
        Kinds = new Dictionary<string, SnapshotKind>(kinds ?? new Dictionary<string, SnapshotKind>(), StringComparer.Ordinal).AsReadOnly();
        ArgumentNullException.ThrowIfNull(viewState);
        ArgumentNullException.ThrowIfNull(hidden);
        ViewState = viewState;
        Hidden = Array.AsReadOnly(hidden.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray());
        if (Hidden.FirstOrDefault(h => viewState.Columns.Any(c => c.Column == h)) is { } both)
            throw new ArgumentException($"Column '{both}' is both shown and hidden.", nameof(hidden));
        if (groups?.By.FirstOrDefault(column => !Kinds.ContainsKey(column)) is { } unknown)
            throw new ArgumentException($"The groups are by column '{unknown}', whose kind is not given.", nameof(kinds));
        Groups = groups;
        if (viewState.PinnedTrailingColumnCount > 0)
            throw new ArgumentException("A Board's grid pins no column at the trailing edge (ADR-0857).", nameof(viewState));
    }

    /// <summary>The columns shown, their order, widths and pinning, and the sort and the filter.</summary>
    public GridViewState ViewState { get; }

    /// <summary>The columns the user hid, in the order of their names.</summary>
    public IReadOnlyList<string> Hidden { get; }

    /// <summary>The kinds of the columns its filter reads and of those its groups are by, as declared when they were
    /// set.</summary>
    public IReadOnlyDictionary<string, SnapshotKind> Kinds { get; }

    /// <summary>The groups the user opened or closed; null where every group stands as the Board has it (ADR-0801).</summary>
    public BoardGridGroups? Groups { get; }
}

/// <summary>A pivot's part of a Board Diff: the layout the user made, and the kinds of the fields it
/// places, as the input declared them then.</summary>
public sealed class BoardPivotChange
{
    /// <summary>A pivot's part: <paramref name="layout"/>, its fields of <paramref name="kinds"/>; null
    /// where they are not known, which checks nothing.</summary>
    public BoardPivotChange(PivotLayout layout, IReadOnlyDictionary<string, SnapshotKind>? kinds = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        Layout = layout;
        Kinds = new Dictionary<string, SnapshotKind>(kinds ?? new Dictionary<string, SnapshotKind>(), StringComparer.Ordinal).AsReadOnly();
    }

    /// <summary>The layout.</summary>
    public PivotLayout Layout { get; }

    /// <summary>The kinds of the fields it places, as declared when it was made.</summary>
    public IReadOnlyDictionary<string, SnapshotKind> Kinds { get; }
}

/// <summary>A chart's part of a Board Diff (ADR-0272), in the data's terms.</summary>
public sealed class BoardChartChange
{
    /// <summary>A chart's part: the series hidden, the range narrowed to, and the axis switched to.</summary>
    public BoardChartChange(IEnumerable<string> hiddenSeries, ChartRange? range, AxisScale? scale)
        : this(hiddenSeries, range, scale, [])
    {
    }

    /// <summary>A chart's part: the series hidden, the range narrowed to, the axis switched to and the names gone into (ADR-0937).</summary>
    public BoardChartChange(IEnumerable<string> hiddenSeries, ChartRange? range, AxisScale? scale, IReadOnlyList<string> opened)
        : this(hiddenSeries, range, scale, opened, [], [])
    {
    }

    /// <summary>A chart's part: the series hidden, the range narrowed to, the axis switched to, the names gone into, and what the user drew and took off (ADR-0966).</summary>
    public BoardChartChange(IEnumerable<string> hiddenSeries, ChartRange? range, AxisScale? scale, IReadOnlyList<string> opened, IEnumerable<Sketch> sketches, IEnumerable<string> sketchesRemoved)
    {
        ArgumentNullException.ThrowIfNull(hiddenSeries);
        ArgumentNullException.ThrowIfNull(opened);
        ArgumentNullException.ThrowIfNull(sketches);
        ArgumentNullException.ThrowIfNull(sketchesRemoved);
        Drawn = SketchesChange.Ordered(sketches, sketchesRemoved);
        HiddenSeries = new SortedSet<string>(hiddenSeries, StringComparer.Ordinal);
        Range = range is null ? null : Alone(range);
        Scale = scale;
        Opened = Array.AsReadOnly([.. opened]);
    }

    // A range that says a period, without where that began in the data it was raised over (ADR-0939); any other as it is.
    internal static ChartRange Alone(ChartRange range) => range.Period is null ? range : range with { From = null, To = null };

    internal static bool IsWhole(ChartRange? range) => range is null || range == new ChartRange(null, null);

    // What a chart's part says of the range shown, where the chart opens at `shows`: nothing where it stands there, and an empty one for the whole of a chart that
    // opens at a period (ADR-0939).
    internal static ChartRange? Said(ChartRange? range, ChartPeriod? shows) =>
        IsWhole(range) ? shows is null ? null : new ChartRange(null, null)
            : shows is not null && range == ChartRange.Last(shows) ? null : range;

    // The range a chart that opens at `shows` is drawn at under a part that says `said`; null for the whole.
    internal static ChartRange? Shown(ChartRange? said, ChartPeriod? shows) =>
        said is null ? shows is null ? null : ChartRange.Last(shows) : IsWhole(said) ? null : said;

    /// <summary>The keys of the series hidden, in order.</summary>
    public IReadOnlySet<string> HiddenSeries { get; }

    /// <summary>
    /// The range the user made of the chart's, or null while it stands where the Board opens it: at the whole, or at the period its axis <c>shows</c> (ADR-0939).
    /// One with no ends is the whole, of a chart that opens at a period. One that says a period says no ends beside it: they are counted from the data it is laid over.
    /// </summary>
    public ChartRange? Range { get; }

    /// <summary>The axis the user switched to, or null for the declared one.</summary>
    public AxisScale? Scale { get; }

    /// <summary>The names of the positions gone into, outermost first (ADR-0937); none at the chart's top.</summary>
    public IReadOnlyList<string> Opened { get; }

    /// <summary>What the user drew (ADR-0966): those of the Board's Sketches they changed, each by its identity <c>s1</c>, <c>s2</c>… in the order its spec writes them, then
    /// their own.</summary>
    public IReadOnlyList<Sketch> Sketches => Drawn.Sketches;

    /// <summary>The identities of the Board's Sketches the user took off.</summary>
    public IReadOnlyList<string> SketchesRemoved => Drawn.Removed;

    internal SketchesChange Drawn { get; }

    internal bool IsNone => HiddenSeries.Count == 0 && Range is null && Scale is null && Opened.Count == 0 && Drawn.IsNone;
}

/// <summary>What the user filled in of one row (ADR-0806).</summary>
public sealed class BoardEnteredRow
{
    /// <summary>What was filled in of the row <paramref name="key"/> names.</summary>
    /// <param name="key">The row's values in the key's columns, in its order.</param>
    /// <param name="values">What was written, by the Entered Column, of the types <see cref="Snapshot.ValueAt"/> answers; a column
    /// nothing was written in is left out.</param>
    /// <exception cref="ArgumentException">Nothing was filled in.</exception>
    public BoardEnteredRow(IReadOnlyList<object?> key, IReadOnlyDictionary<string, object> values)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(values);
        if (values.Count == 0)
            throw new ArgumentException("A row filled in holds one value at least.", nameof(values));
        Key = key.ToArray().AsReadOnly();
        Values = values.ToDictionary(StringComparer.Ordinal).AsReadOnly();
    }

    /// <summary>The row's values in the key's columns, in its order.</summary>
    public IReadOnlyList<object?> Key { get; }

    /// <summary>What was written, by the Entered Column; none of them a Blank, which is a column left out.</summary>
    public IReadOnlyDictionary<string, object> Values { get; }
}

/// <summary>What an AI answered of one row, for an AI Column (ADR-0893).</summary>
public sealed class BoardAnswer
{
    /// <summary>What an AI answered of the row <paramref name="key"/> names.</summary>
    /// <param name="key">The row's values in the key's columns, in its order.</param>
    /// <param name="value">The value, of the type <see cref="Snapshot.ValueAt"/> answers for the column's kind; null where the AI said that
    /// the row does not tell.</param>
    /// <param name="of">A digest of the question and of the values the row was read by.</param>
    public BoardAnswer(IReadOnlyList<object?> key, object? value, string of)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(of);
        Key = key.ToArray().AsReadOnly();
        Value = value;
        Of = of;
    }

    /// <summary>The row's values in the key's columns, in its order.</summary>
    public IReadOnlyList<object?> Key { get; }

    /// <summary>The value, of the column's kind; null where the AI said that the row does not tell.</summary>
    public object? Value { get; }

    /// <summary>A digest of the question and of the values the row was read by: the answer is dropped once either has moved.</summary>
    public string Of { get; }
}

/// <summary>An input's part of a Board Diff (ADR-0806): what the user filled in of its rows, each known by its key, and what an AI
/// answered (ADR-0893).</summary>
public sealed class BoardEnteredChange
{
    /// <summary>An input's part.</summary>
    /// <param name="key">The columns of the key, as the input declared them then.</param>
    /// <param name="kinds">The kinds of the key's columns, of those filled in and of those an AI answered, as the input declared them
    /// then.</param>
    /// <param name="rows">The rows filled in.</param>
    /// <param name="answered">What an AI answered (ADR-0893), by its AI Column; null for nothing.</param>
    /// <exception cref="ArgumentException">The key names no column, a row's key holds another number of values, two rows or two answers of
    /// a column have one key, or a column's kind is not given.</exception>
    public BoardEnteredChange(IReadOnlyList<string> key, IReadOnlyDictionary<string, SnapshotKind> kinds, IEnumerable<BoardEnteredRow> rows,
        IReadOnlyDictionary<string, IReadOnlyList<BoardAnswer>>? answered = null)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(kinds);
        ArgumentNullException.ThrowIfNull(rows);
        if (key.Count == 0)
            throw new ArgumentException("A key names one column at least.", nameof(key));
        Key = key.ToArray().AsReadOnly();
        Kinds = kinds.ToDictionary(StringComparer.Ordinal).AsReadOnly();
        Rows = rows.ToArray().AsReadOnly();
        var met = new HashSet<object?[]>(LinkCondition.TupleComparer.Instance);
        foreach (var row in Rows)
        {
            if (row.Key.Count != Key.Count)
                throw new ArgumentException($"A row's key holds {Key.Count} values, and {row.Key.Count} are given.", nameof(rows));
            if (!met.Add([.. row.Key]))
                throw new ArgumentException("Two rows filled in have one key.", nameof(rows));
        }
        Answered = (answered ?? new Dictionary<string, IReadOnlyList<BoardAnswer>>()).Where(column => column.Value.Count > 0)
            .ToDictionary(column => column.Key, column => (IReadOnlyList<BoardAnswer>)column.Value.ToArray().AsReadOnly(), StringComparer.Ordinal).AsReadOnly();
        foreach (var (column, answers) in Answered)
        {
            var of = new HashSet<object?[]>(LinkCondition.TupleComparer.Instance);
            foreach (var answer in answers)
            {
                if (answer.Key.Count != Key.Count)
                    throw new ArgumentException($"A row's key holds {Key.Count} values, and {answer.Key.Count} are given.", nameof(answered));
                if (!of.Add([.. answer.Key]))
                    throw new ArgumentException($"Two answers in column '{column}' have one key.", nameof(answered));
            }
        }
        if (Key.Concat(Rows.SelectMany(row => row.Values.Keys)).Concat(Answered.Keys).FirstOrDefault(column => !Kinds.ContainsKey(column)) is { } unknown)
            throw new ArgumentException($"The kind of column '{unknown}' is not given.", nameof(kinds));
    }

    /// <summary>The columns of the key, as the input declared them then.</summary>
    public IReadOnlyList<string> Key { get; }

    /// <summary>The kinds of the key's columns and of those filled in, as the input declared them then.</summary>
    public IReadOnlyDictionary<string, SnapshotKind> Kinds { get; }

    /// <summary>The rows filled in.</summary>
    public IReadOnlyList<BoardEnteredRow> Rows { get; }

    /// <summary>What an AI answered, by its AI Column (ADR-0893); a column with no answer is left out.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<BoardAnswer>> Answered { get; }
}

/// <summary>A sheet's part of a Board Diff (ADR-0800): the Workbook as the Board wrote it when the user changed it, and as
/// the user left it. Over a Board that writes the sheet otherwise, each cell is merged (ADR-0804).</summary>
public sealed class BoardSheetChange
{
    /// <summary>A sheet's part.</summary>
    /// <param name="written">The Workbook Document the Board wrote.</param>
    /// <param name="workbook">The Workbook Document as the user left it.</param>
    /// <param name="moved">Whether the user moved cells of it.</param>
    public BoardSheetChange(WorkbookDocument written, WorkbookDocument workbook, bool moved = false)
    {
        ArgumentNullException.ThrowIfNull(written);
        ArgumentNullException.ThrowIfNull(workbook);
        Written = written;
        Workbook = workbook;
        Moved = moved;
    }

    /// <summary>Whether the user moved cells, inserting, deleting or sorting rows or columns, or renamed a Sheet: an address
    /// then names other cells in the two documents, so the part is laid only over a Board that writes the same sheet.</summary>
    public bool Moved { get; }

    /// <summary>The Workbook Document the Board wrote.</summary>
    public WorkbookDocument Written { get; }

    /// <summary>The Workbook Document as the user left it.</summary>
    public WorkbookDocument Workbook { get; }
}
