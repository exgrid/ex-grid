using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>The tool an AI calls with a Board, as a host hands it to a model (ADR-0340, in ADR-0320's form).</summary>
/// <param name="Name">The tool's name.</param>
/// <param name="Description">What it does, for the model.</param>
/// <param name="InputSchema">The JSON Schema of its input.</param>
public sealed record BoardSpecTool(string Name, string Description, string InputSchema);

/// <summary>What the tool answers the AI.</summary>
/// <param name="Accepted">Whether the Board can be drawn.</param>
/// <param name="Text">The Board said in words, or the refusal: one sentence naming the path and the reason.</param>
/// <param name="Board">The Board read, when accepted: what a workflow saves and runs again.</param>
/// <param name="Bound">The Board bound to the tables its Data Handles name, when accepted: what the host draws now.</param>
public sealed record BoardSpecAnswer(bool Accepted, string Text, BoardReading? Board, BoundBoard? Bound)
{
    /// <summary>The cells of the sheets drawn before that the Board changes, of what the user had before them (ADR-0890), in
    /// their order: for a host that keeps a record of what an AI did, or asks before it draws. Empty where the call was answered
    /// without the Board drawn before, and where it is refused.</summary>
    public IReadOnlyList<BoardCellRevision> Revisions { get; init; } = [];
}

/// <summary>How <see cref="BoardSpec.Answer(string, Func{string, Snapshot?}, BoardAnswerOptions)"/> answers a call.</summary>
public sealed class BoardAnswerOptions
{
    /// <summary>The culture a grid's text is written in; the invariant culture when null.</summary>
    public CultureInfo? Culture { get; init; }

    /// <summary>
    /// What the user has changed, as the Board last raised it, made on <see cref="Drawn"/>; null for nothing. It is laid over
    /// the Board, less the views the call's <c>reset</c> names (ADR-0722): each part the Board sets anew drops the user's
    /// change to it, and the answer says what of the user's changes it kept and dropped. The host draws the Board bound, with
    /// its <see cref="BoundBoard.Diff"/>.
    /// </summary>
    public BoardDiff? Diff { get; init; }

    /// <summary>The Board <see cref="Diff"/> was made on, the one the host drew last; null for the first.</summary>
    public BoardReading? Drawn { get; init; }

    /// <summary>
    /// Whether the answer ends with the key figures of what was drawn (<see cref="BoardSpec.SayFigures"/>), so that the AI can
    /// say them (ADR-0761); true by default. A host that has promised that no figure of its data reaches the model says false.
    /// </summary>
    public bool Figures { get; init; } = true;

    /// <summary>
    /// The width the Board is drawn at, in CSS pixels, as <c>ExBoard</c>'s own <c>Width</c> (ADR-0892). With it the answer says
    /// which columns of a sheet lie past its right edge and how many of a chart's names are written; null says nothing of them.
    /// </summary>
    public double? Width { get; init; }

    /// <summary>
    /// Whether the Board is drawn with an AI that answers its AI Columns, <c>ExBoard</c>'s own <c>Ai</c> (ADR-0893). Where it is
    /// not, a call that asks for such a column is refused, as nobody would ever fill it in.
    /// </summary>
    public bool Asks { get; init; }
}

public static partial class BoardSpec
{
    /// <summary>
    /// The tool an AI calls to draw a Board: its name, what it does, and the JSON Schema of its input, which
    /// is the Board (<c>board</c>) and the Data Handle each of its inputs is bound to now (<c>data</c>).
    /// </summary>
    public static BoardSpecTool Tool => DrawBoard.Value;

    // A chart view is described by the Chart Spec's own definitions, the ones ChartSpec.Tool says (ADR-0723).
    private static readonly Lazy<BoardSpecTool> DrawBoard = new(() =>
    {
        var tool = ToolDefinition.Read("draw-board.json", "chart-spec-definitions.json");
        return new BoardSpecTool(tool.Name, tool.Description, tool.InputSchema);
    });

    /// <summary>
    /// What the AI is told of a source while it composes (ADR-0340): its shape without its rows, in the form
    /// a Board declares an input, <c>{"columns": [{"name": "desk", "type": "text"}, …]}</c>.
    /// </summary>
    public static string DeclarationOf(DataShape shape)
    {
        ArgumentNullException.ThrowIfNull(shape);
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteStartArray("columns");
            foreach (var column in shape.Columns)
            {
                json.WriteStartObject();
                json.WriteString("name", column.Name);
                json.WriteString("type", BoardInput.NameOf(column.Kind));
                json.WriteEndObject();
            }
            json.WriteEndArray();
            json.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    /// <summary>
    /// Reads the tool's input and answers as the tool answers the AI: the refusal, or the Board said in words,
    /// bound to the tables its Data Handles name, and ended with the key figures of what was drawn (ADR-0761).
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {"trades": "h-7f3a"}}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="culture">The culture a grid's text is written in.</param>
    // Before the overload with options, so that a null written here is still the culture's.
    [OverloadResolutionPriority(1)]
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture = null)
        => Answer(json, tables, new BoardAnswerOptions { Culture = culture });

    /// <summary>
    /// Reads the tool's input and answers as <see cref="Answer(string, Func{string, Snapshot?}, CultureInfo?)"/> does, with
    /// what <paramref name="options"/> says: a Board sent again over one the user has changed (ADR-0722), whether the figures
    /// are said, the width the Board is drawn at, and whether an AI answers its AI Columns.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {…}, "reset": ["table"]}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="options">How the call is answered.</param>
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, BoardAnswerOptions options)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(tables);
        ArgumentNullException.ThrowIfNull(options);
        var (culture, diff, drawn) = (options.Culture, options.Diff, options.Drawn);
        try
        {
            var (board, data, byValue, reset) = ReadCall(json, tables);
            if (!options.Asks)
                CheckNoneAsked(board);
            // The views the call resets lose the user's changes before anything is laid (ADR-0722); a view with none to
            // lose is not said.
            var resetting = diff is null ? [] : reset.Views.Where(id => diff.Has(id) || diff.Inputs.ContainsKey(id)).ToList();
            var laid = diff is null ? null : WithoutCells(diff.Without(reset.Views), reset.Cells, resetting);
            if (laid is not null)
            {
                CheckEnteredKept(board, laid);
                CheckSheetsKept(board, laid);
            }
            BoundBoard bound;
            try
            {
                bound = BoundBoard.Bind(board, data, culture, laid, drawn);
            }
            catch (BoardRefusedException e)
            {
                // A table whose shape is not its input's is said of the binding the AI wrote; anything
                // else the binding refuses, of the Board.
                var input = e.Path.StartsWith("inputs.", StringComparison.Ordinal) ? e.Path["inputs.".Length..] : e.Path;
                throw board.Inputs.Any(i => i.Name == input)
                    ? new BoardRefusedException($"data.{input}", e.Message)
                    : new BoardRefusedException(e.Path.Length == 0 ? "board" : $"board.{e.Path}", e.Message);
            }
            var reverted = resetting.Count == 0 ? "" : $" The user's changes to {And(resetting)} are dropped, as the call asks.";
            var told = options.Figures ? $"\n{SayFigures(bound)}" : "";
            var revisions = drawn is null ? [] : SheetRevision.Of(bound, drawn, diff, culture ?? CultureInfo.InvariantCulture);
            var revised = string.Concat(bound.Views.OfType<BoundSheetView>()
                .Select(view => (View: view, Cells: revisions.Where(cell => cell.View == view.View.Id).ToList()))
                .Where(sheet => sheet.Cells.Count > 0)
                .Select(sheet => $" {SheetRevision.Say(sheet.View.View.Id, sheet.Cells, sheet.View.Document.Sheets.Count > 1)}"));
            return new BoardSpecAnswer(true, SayCall(Say(bound), data, byValue) + reverted + revised + BoardSight.Say(bound, options.Width) + told, board, bound) { Revisions = revisions };
        }
        catch (BoardRefusedException e)
        {
            return new BoardSpecAnswer(false, e.Path.Length == 0 ? e.Message : $"{e.Path}: {e.Message}", null, null);
        }
    }

    // Cells of a sheet view a call's `reset` names (ADR-0804), as `plan!C3:C8`: `Text` as the call wrote it.
    private sealed record ResetCells(string View, string Sheet, CellRange Range, string Text, string Path);

    // What a call's `reset` names: views, inputs the user fills in, and cells of sheet views.
    private sealed record Reset(IReadOnlyList<string> Views, IReadOnlyList<ResetCells> Cells);

    // The Diff without what the user changed in the cells a call resets (ADR-0804), each set of them that held a change named
    // in `resetting`.
    private static BoardDiff WithoutCells(BoardDiff diff, IReadOnlyList<ResetCells> cells, List<string> resetting)
    {
        var sheets = diff.Sheets.ToDictionary(StringComparer.Ordinal);
        foreach (var (view, sheet, range, text, path) in cells)
        {
            if (!sheets.TryGetValue(view, out var change))
                continue;
            if (change.Moved)
            {
                throw new BoardRefusedException(path,
                    $"The user has moved cells of '{view}', so its addresses no longer name the cells the call wrote: name '{view}' to drop all the user changed in it.");
            }
            var workbook = SheetMerge.Revert(change.Written, change.Workbook,
                (name, address) => string.Equals(name, sheet, StringComparison.OrdinalIgnoreCase) && range.Contains(address));
            if (SheetViewWorkbook.Same(workbook, change.Workbook))
                continue;
            resetting.Add(text);
            sheets[view] = new BoardSheetChange(change.Written, workbook);
        }
        return new BoardDiff(diff.Grids, diff.Pivots, diff.Charts, sheets, diff.Inputs);
    }

    // A host with no AI for a column has the call refused (ADR-0893): a column nobody will ever fill in is worse than none.
    private static void CheckNoneAsked(BoardReading board)
    {
        foreach (var input in board.Inputs)
        {
            for (var i = 0; i < input.Entered.Count; i++)
            {
                if (input.Entered[i].Ask is null)
                    continue;
                throw new BoardRefusedException($"board.inputs.{input.Name}.entered[{i}].ask",
                    $"This application has no AI that answers a column row by row, so nobody would fill in '{input.Entered[i].Name}'. "
                    + "Leave 'ask' and 'reads' out for a column the user fills in, or leave the column out and say so.");
            }
        }
    }

    // What the user filled in is data too (ADR-0806): a call that would lose some of it by declaring the input otherwise is
    // refused with what would go. An input it no longer declares goes with the views over it, and the answer says so.
    private static void CheckEnteredKept(BoardReading board, BoardDiff diff)
    {
        foreach (var (name, change) in diff.Inputs)
        {
            if (board.Input(name) is null)
                continue;
            // What an AI answered is asked again for what the call now asks (ADR-0893), and nobody typed it.
            var typed = new BoardEnteredChange(change.Key, change.Kinds, change.Rows);
            var dropped = new BoardDiff(null, null, null, null, new Dictionary<string, BoardEnteredChange> { [name] = typed }).FitTo(board).Dropped;
            if (dropped.Count == 0)
                continue;
            throw new BoardRefusedException($"board.inputs.{name}",
                $"The call would lose what the user has filled in: {string.Join(' ', dropped.Select(said => said[$"inputs.{name}: ".Length..]))} "
                + $"Declare the input's key and entered columns as they were, or name '{name}' in 'reset' to let it go.");
        }
    }

    private const string NotesAreKept =
        "A call writes no notes and no comments: leave the cell of one where it stood, or ask the user before 'reset' drops it. ";

    // How the call has its own way in what a refusal names: by the cell, the first of them as 'reset' names it, or by the view.
    private static string SayReset(BoardSheetView view, IReadOnlyList<SheetConflict> conflicts)
    {
        var whole = $"'{view.Id}' in 'reset' drops all the user changed in the sheet.";
        return conflicts.FirstOrDefault(conflict => conflict.Cell is not null) is { } cell
            ? $"To have the call's in a cell, name it in 'reset', such as '{view.Id}!{(view.Sheet.Sheets.Count == 1 ? cell.Cell : $"{cell.Sheet}!{cell.Cell}")}'; {whole}"
            : whole;
    }

    // What the user typed into a sheet is data, not a way of looking at it: a call that would write over some of it is refused
    // with what it would lose, so that the AI writes it into the new one, says it is to go, or asks (ADR-0800, ADR-0804).
    private static void CheckSheetsKept(BoardReading board, BoardDiff diff)
    {
        for (var i = 0; i < board.Views.Count; i++)
        {
            if (board.Views[i] is not BoardSheetView view || !diff.Sheets.TryGetValue(view.Id, out var change))
                continue;
            if (SheetViewWorkbook.Over(board, view, change) is var (laid, conflicts))
            {
                if (conflicts.Count == 0)
                    continue;
                throw new BoardRefusedException($"board.views[{i}].sheet",
                    $"The user has changed cells of this sheet that the call would write over: {SheetSaid.SayConflicts(laid, change.Workbook, conflicts)}. "
                    + $"Write what the user set where it now belongs. {(conflicts.Any(conflict => conflict is SheetConflict.Note) ? NotesAreKept : "")}{SayReset(view, conflicts)}");
            }
            throw new BoardRefusedException($"board.views[{i}].sheet",
                $"The user has moved cells of this sheet since it was drawn, and the call writes it anew: {SheetSaid.SayChange(change)}. "
                + $"Write what is to stay into the new sheet and name '{view.Id}' in 'reset', or send the sheet as it was drawn, which keeps the user's changes.");
        }
    }

    private static (BoardReading Board, Dictionary<string, Snapshot> Data, List<string> ByValue, Reset Reset) ReadCall(string json, Func<string, Snapshot?> tables)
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
                throw new BoardRefusedException("", "The call is a JSON object of 'board' and 'data'.");
            Members(root, ["board", "data", "reset"], "", "The call");
            if (!root.TryGetProperty("board", out var boardValue))
                throw new BoardRefusedException("board", "The call holds the Board in 'board'.");
            BoardReading board;
            try
            {
                board = Read(boardValue.GetRawText());
            }
            catch (BoardRefusedException e)
            {
                throw new BoardRefusedException(e.Path.Length == 0 ? "board" : $"board.{e.Path}", e.Message);
            }
            if (!root.TryGetProperty("data", out var dataValue) || dataValue.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException("data", "The call binds each input to a Data Handle or to its rows in 'data'.");
            var data = new Dictionary<string, Snapshot>(StringComparer.Ordinal);
            var byValue = new List<string>();
            foreach (var member in dataValue.EnumerateObject())
            {
                if (board.Input(member.Name) is not { } input)
                    throw new BoardRefusedException($"data.{member.Name}", $"The call binds input '{member.Name}', which the Board does not declare.");
                if (member.Value.ValueKind == JsonValueKind.Array)
                {
                    data[member.Name] = RowsOf(input, member.Value);
                    byValue.Add(member.Name);
                    continue;
                }
                if (member.Value.ValueKind != JsonValueKind.String || member.Value.GetString() is not { Length: > 0 } handle)
                    throw new BoardRefusedException($"data.{member.Name}", $"Input '{member.Name}' is bound to a Data Handle, a string, or to its rows, an array.");
                data[member.Name] = tables(handle)
                    ?? throw new BoardRefusedException($"data.{member.Name}", $"\"{handle}\" is not known: name a Data Handle a capability returned.");
            }
            foreach (var input in board.Inputs)
            {
                if (!data.ContainsKey(input.Name))
                    throw new BoardRefusedException("data", $"Input '{input.Name}' is bound to no Data Handle and to no rows.");
            }
            return (board, data, byValue, ResetOf(root, board));
        }
    }

    // The views a call's `reset` names (ADR-0722), and the cells of its sheets (ADR-0804): each of the Board's, named once.
    private static Reset ResetOf(JsonElement root, BoardReading board)
    {
        var ids = new List<string>();
        var cells = new List<ResetCells>();
        if (!root.TryGetProperty("reset", out var reset))
            return new Reset(ids, cells);
        if (reset.ValueKind != JsonValueKind.Array)
            throw new BoardRefusedException("reset", "'reset' is a list of the ids of the views whose changes by the user are dropped.");
        var i = 0;
        foreach (var item in reset.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
                throw new BoardRefusedException($"reset[{i}]", "A view to reset is named by its id, a string.");
            var id = item.GetString()!;
            if (ids.Contains(id))
                throw new BoardRefusedException($"reset[{i}]", $"View '{id}' is named twice.");
            if (board.View(id) is null && board.Input(id) is null)
                cells.Add(CellsOf(id, board, $"reset[{i}]"));
            else
                ids.Add(id);
            i++;
        }
        return new Reset(ids, cells);
    }

    // `plan!C3`, `plan!C3:C8` or `plan!Costs!C3`: cells of a sheet view, whose id may hold a `!` too.
    private static ResetCells CellsOf(string text, BoardReading board, string path)
    {
        var named = board.Views.Where(view => text.StartsWith($"{view.Id}!", StringComparison.Ordinal)).MaxBy(view => view.Id.Length)
            ?? throw new BoardRefusedException(path, $"The Board has no view '{text}'.");
        if (named is not BoardSheetView view)
            throw new BoardRefusedException(path, $"View '{named.Id}' is not a sheet, so it has no cells to name: name '{named.Id}'.");
        var rest = text[(view.Id.Length + 1)..];
        var sheets = view.Sheet.Sheets;
        var at = rest.LastIndexOf('!');
        if (at < 0 && sheets.Count > 1)
            throw new BoardRefusedException(path, $"View '{view.Id}' writes {Count(sheets.Count, "Sheet")}: name the cells' own, as '{view.Id}!{sheets[0].Name}!{rest}'.");
        return CellRange.TryParse(rest[(at + 1)..], out var range)
            ? new ResetCells(view.Id, at < 0 ? sheets[0].Name : rest[..at], range, text, path)
            : throw new BoardRefusedException(path, $"'{rest[(at + 1)..]}' is not a cell or a range of cells.");
    }

    /// <summary>The Board said in words, as the tool answers an accepted one: what the user fills in of its inputs, what they compute and how many of their
    /// rows are Blank for it (ADR-0802), then its views in the layout's
    /// order, each with what it shows, then its links and its outputs.</summary>
    public static string Say(BoundBoard board)
    {
        ArgumentNullException.ThrowIfNull(board);
        var reading = board.Board;
        var cells = reading.Layout.SelectMany(r => r.Cells).ToList();
        var text = new StringBuilder();
        text.Append(CultureInfo.InvariantCulture, $"{(reading.Title is { Length: > 0 } title ? $"Board \"{title}\"" : "The Board")}: ");
        text.Append(CultureInfo.InvariantCulture, $"{Count(cells.Count, "view")} in {Count(reading.Layout.Count, "row")}.");
        foreach (var input in reading.Inputs)
        {
            if (input.Entered.Count > 0)
                text.Append(' ').Append(SayEntered(input, board));
            if (input.Computed.Count > 0)
                text.Append(' ').Append(SayComputed(input, board));
        }
        foreach (var cell in cells)
            text.Append(' ').Append(SayView(board[cell.View]));
        // Going into a chart's bars narrows by its links as a selection does (ADR-0937).
        foreach (var link in reading.Links)
        {
            var narrows = link.By == BoardLinkBy.Filters ? $"The filters of {link.From} narrow"
                : $"A selection in {link.From}{(board[link.From] is BoundChartView { Thinned: false, Whole.OpensInto.Count: > 0 } ? ", or what is opened there," : "")} narrows";
            text.Append(CultureInfo.InvariantCulture, $" {narrows} {And(link.To)} on {And(link.On)}.");
        }
        foreach (var together in reading.Sync)
            text.Append(CultureInfo.InvariantCulture, $" {And(together)} are read at one position and narrowed to one range.");
        foreach (var output in reading.Outputs)
            text.Append(CultureInfo.InvariantCulture, $" \"{output.Confirm}\" hands on {And(output.On)} of {(output.Entered ? "every row filled in" : $"the rows selected in {output.From}")}, as output {output.Name}.");
        if (reading.Links.Count == 0 && reading.Outputs.Count == 0)
            text.Append(" No view narrows another, and nothing is handed on.");
        // What the user changed and the Board keeps, then what it dropped (ADR-0722): the AI describes the Board the
        // user is looking at, not the one it wrote.
        var diff = board.Diff;
        var kept = cells.Select(cell => SayKept(diff, board[cell.View])).OfType<string>().ToList();
        if (kept.Count > 0)
            text.Append(CultureInfo.InvariantCulture, $" Kept of the user's changes: {string.Join("; ", kept)}.");
        if (board.Dropped.Count > 0)
            text.Append(CultureInfo.InvariantCulture, $" Dropped of the user's changes: {string.Join(' ', board.Dropped)}");
        return text.ToString();
    }

    // What the user fills in of `input`, and how far they are (ADR-0806). A column no grid shows is one nobody can fill in, which
    // is said.
    private static string SayEntered(BoardInput input, BoundBoard board)
    {
        var answered = input.Entered.Where(column => column.Ask is not null).Select(column => SayAnswered(input, column, board)).ToList();
        var typed = input.Entered.Where(column => column.Ask is null).ToList();
        if (typed.Count == 0)
            return string.Join(' ', answered);
        var columns = typed.Select(column =>
            $"{OneLine(column.Name)} ({(column.Choices is { } choices ? $"one of {And(choices.Select(OneLine))}" : BoardInput.NameOf(column.Kind))}"
            + $"{(column.StartsAs is { } startsAs ? $", starting as {OneLine(startsAs)}" : "")})");
        var grids = board.Board.Views.OfType<BoardGridView>().Where(view => view.Grid.Data == input.Name).ToList();
        var unshown = typed.Select(column => column.Name).Where(column => !grids.Any(view => view.Grid.Columns.Any(shown => shown.Column == column))).ToList();
        var rows = board.EnteredRows(input.Name).Count;
        return $"The user fills in {And(columns)} of {OneLine(input.Name)}, each row known by {And(input.Key.Select(OneLine))}, and has filled in {(rows == 0 ? "none" : Count(rows, "row"))} so far"
            + $"{(unshown.Count == 0 ? "" : $"; no grid shows {And(unshown.Select(OneLine))}, so nobody can fill {(unshown.Count == 1 ? "it" : "them")} in")}.{string.Concat(answered.Select(said => $" {said}"))}";
    }

    // How far an AI is with an AI Column (ADR-0893). Its values are not told: a view by the column counts them.
    private static string SayAnswered(BoardInput input, EnteredColumn column, BoundBoard board)
    {
        var done = board.AnsweredCount(input.Name, column.Name);
        var shown = board.Board.Views.OfType<BoardGridView>().Any(view => view.Grid.Data == input.Name && view.Grid.Columns.Any(one => one.Column == column.Name));
        return $"Another AI answers {OneLine(column.Name)} ({(column.Choices is { } choices ? $"one of {And(choices.Select(OneLine))}" : BoardInput.NameOf(column.Kind))}) of {OneLine(input.Name)} row by row, from {And(column.Reads.Select(OneLine))}, and has answered "
            + $"{(done == 0 ? "none" : done.ToString("N0", CultureInfo.InvariantCulture))} of {Count(board.Data[input.Name].RowCount, "row")} so far; {(!shown ? "no grid shows it, so nobody can have it answered" : done == board.Data[input.Name].RowCount ? "the user may write over any answer" : "the user has the rest answered from under the grid, and may write over any answer")}.";
    }

    // What `input` computes, and how many of its rows have no answer and why (ADR-0802): an empty cell alone says neither.
    private static string SayComputed(BoardInput input, BoundBoard board)
    {
        var formulas = input.Computed.Select(c => $"{OneLine(c.Name)} as {OneLine(c.Formula[1..].Trim())}");
        var blanks = new List<string>();
        foreach (var column in board.Blanks[input.Name].Where(c => c.Count > 0))
        {
            var reasons = new List<string>();
            if (column.MissingValue > 0)
                reasons.Add("a value is missing");
            if (column.ZeroDivisor > 0)
                reasons.Add("the divisor is 0");
            if (column.NotFinite > 0)
                reasons.Add("the answer is no finite number");
            var count = column.Count.ToString("N0", CultureInfo.InvariantCulture);
            var rows = blanks.Count == 0 ? $"is Blank in {count} of {Count(board.Data[input.Name].RowCount, "row")}" : $"in {count}";
            var why = reasons.Count == 1 ? reasons[0] : $"{string.Join(", ", reasons.SkipLast(1))} or {reasons[^1]}";
            blanks.Add($"{OneLine(column.Column)} {rows}, where {why}");
        }
        var told = blanks.Count switch
        {
            0 => "",
            1 => $"; {blanks[0]}",
            _ => $"; {string.Join(", ", blanks.SkipLast(1))}, and {blanks[^1]}",
        };
        return $"{OneLine(input.Name)} computes {And(formulas)}{told}.";
    }

    // What of the user's change to `view` the Board keeps, in what changes a figure the user reads: a grid's sort,
    // filter and hidden columns, a pivot's layout, a chart's hidden series, range and scale. Null where there is none.
    private static string? SayKept(BoardDiff diff, BoundView view)
    {
        var id = view.View.Id;
        switch (view)
        {
            case BoundGridView grid when diff.Grids.TryGetValue(id, out var change):
            {
                var spec = grid.Spec;
                string Header(string name) => HeaderOf(spec, name);
                var parts = new List<string>();
                var state = change.ViewState;
                if (!state.Sorts.SequenceEqual(spec.ViewState.Sorts))
                {
                    parts.Add(state.Sorts.Count == 0 ? "unsorted"
                        : $"sorted by {string.Join(", then ", state.Sorts.Select(s => $"{Header(s.Column)} {(s.Direction == SortDirection.Ascending ? "ascending" : "descending")}"))}");
                }
                if (new GridViewState([], [], state.Filter) != new GridViewState([], [], spec.ViewState.Filter))
                    parts.Add(state.Filter is null ? "unfiltered" : $"filtered on {And(state.Filter.Columns.Keys.Select(Header))}");
                if (change.Hidden.Count > 0)
                    parts.Add($"hiding {And(change.Hidden.Select(Header))}");
                return parts.Count == 0 ? null : $"{id} {And(parts)}";
            }
            case BoundPivotView when diff.Pivots.ContainsKey(id):
                return $"{id} laid out by the user";
            case BoundChartView or BoundPivotChartView when diff.Charts.TryGetValue(id, out var change):
            {
                var parts = new List<string>();
                if (change.HiddenSeries.Count > 0)
                    parts.Add($"hiding series {And(change.HiddenSeries.Order(StringComparer.Ordinal))}");
                // An empty range is the whole of a chart that opens at a period (ADR-0939).
                if (change.Range is { } range)
                    parts.Add(range.Period is { } period ? $"at the period \"{period}\"" : BoardChartChange.IsWhole(range) ? "returned to the whole" : "narrowed to a range");
                if (change.Scale is { } scale)
                    parts.Add($"on a {scale switch { AxisScale.Proportional => "proportional", AxisScale.Categories => "categories", AxisScale.Logarithmic => "logarithmic", _ => throw new System.Diagnostics.UnreachableException($"Scale {scale} has no name.") }} axis");
                if (change.Opened.Count > 0)
                    parts.Add($"opened to {string.Join(" › ", change.Opened)}");
                parts.AddRange(change.Drawn.Say());
                return parts.Count == 0 ? null : $"{id} {And(parts)}";
            }
            case BoundSheetView when diff.Sheets.TryGetValue(id, out var change):
                return $"{id}, changed by the user: {SheetSaid.SayChange(change)}";
            default:
                return null;
        }
    }

    // How a grid gathers its rows and what its groups and its total show (ADR-0801), of the columns shown: a figure the user
    // hid is on no row.
    private static string Gathered(BoundGridView view)
    {
        var spec = view.Spec;
        ShapedColumn Of(string name) => spec.Columns.First(column => column.Column == name);
        var figures = view.Columns.Select(column => Of(column.Name)).Where(column => column.Aggregation is not null)
            .Select(column => $"the {(column.Aggregation is ShapedAggregation.RatioOfSums ? "ratio of the sums" : GridAggregations.Written(column.Aggregation!.Value))} of {column.Header}").ToList();
        if (spec.GroupBy.Count == 0)
            return spec.GrandTotalRow && figures.Count > 0 ? $"; with a total row showing {And(figures)}" : "";
        var opened = spec.OpenLevels == 0 ? "closed" : spec.OpenLevels == spec.GroupBy.Count ? "open"
            : string.Create(CultureInfo.InvariantCulture, $"{spec.OpenLevels} of {spec.GroupBy.Count} levels open");
        return $"; grouped by {And(spec.GroupBy.Select(name => Of(name).Header))}, {opened}"
            + (figures.Count == 0 ? "" : $", each group {(spec.GrandTotalRow ? "and a total row " : "")}showing {And(figures)}");
    }

    // A column's header in a grid, or its own name where the grid narrows by one it does not show.
    private static string HeaderOf(GridViewSpecReading spec, string name) => spec.Columns.FirstOrDefault(c => c.Column == name)?.Header ?? name;

    // What a grid opens filtered on (ADR-0807); its figures say how many rows that leaves.
    private static string OpenedOn(GridViewSpecReading spec) => spec.ViewState.Filter is { Columns.Count: > 0 } filter
        ? $"; opened filtered on {And(filter.Columns.Keys.Select(name => HeaderOf(spec, name)))}"
        : "";

    // What a Value Field shows, as the answer says it: a Custom Aggregation by its name, of its field where it reads it
    // (ADR-0888).
    private static string Summarized(PivotLayout layout, PivotValueField value) => value.CustomAggregation switch
    {
        null when layout.CalculatedFields.Any(field => field.Name == value.Field) => $"the calculated field {value.Field}",
        null => $"{value.Aggregation} of {value.Field}",
        { Expression.ReadsOwnField: true } custom => $"{custom.Name} of {value.Field}",
        var custom => custom.Name,
    };

    // A field a pivot places, as the answer says it: a Field Group by the field it groups and how (ADR-0783).
    private static string PlacedAs(PivotLayout layout, string name) => BoardDiff.GroupNamed(layout, name) switch
    {
        null => name,
        PivotRangeGroup range => $"{range.Field} in ranges of {JsonSerializer.Serialize(range.Width)}",
        PivotDateGroup { Days: { } days } group => $"{group.Field} by {days} days",
        PivotDateGroup group => $"{group.Field} by {group.Unit.ToString().ToLowerInvariant()}",
        _ => throw new InvalidOperationException("Internal: a Field Group of no kind."),
    };

    private static string SayView(BoundView view)
    {
        var id = view.View.Id;
        var named = view.View.Title is { Length: > 0 } title ? $"{id} (\"{title}\")" : id;
        switch (view)
        {
            case BoundGridView grid:
                // A tone is said, since a host whose theme sets no tone colour shows none (ADR-0721).
                var tones = grid.Spec.Columns.Where(c => c.Tone is not null)
                    .Select(c => $"{c.Header} {Toned(c.Tone == ShapedTone.Sign ? DifferenceTone.Sign : DifferenceTone.Negative)}").ToList();
                var shown0 = (BoardGridView)grid.View;
                var drawn = string.Concat(GridTrends.Said(shown0.Trends, grid.Spec, name => HeaderOf(grid.Spec, name), grid.Grid?.Snapshot)
                    .Concat(GridHighlighting.Said(shown0.Highlight, name => HeaderOf(grid.Spec, name), grid.Grid?.Snapshot)).Select(said => $"; {said}"));
                return $"{named} is a grid of {(grid.Grid is { } held ? Count(held.Snapshot.RowCount, "row") : "rows fetched")} over {grid.View.Data[0]}, showing {And(grid.Columns.Select(c => c.Header))}{(tones.Count == 0 ? "" : $"; {And(tones)}")}{drawn}{OpenedOn(grid.Spec)}{Gathered(grid)}.";
            case BoundPivotView pivot:
                var layout = pivot.Layout;
                var parts = new List<string>();
                if (layout.Rows.Count > 0)
                    parts.Add($"rows {And(layout.Rows.Select(f => PlacedAs(layout, f.Field)))}");
                if (layout.Columns.Count > 0)
                    parts.Add($"columns {And(layout.Columns.Select(f => PlacedAs(layout, f.Field)))}");
                if (layout.Filters.Count > 0)
                    parts.Add($"filtered by {And(layout.Filters.Select(f => PlacedAs(layout, f.Field)))}");
                parts.Add(layout.Values.Count == 0 ? "no values" : $"values {And(layout.Values.Select(value => Summarized(layout, value)))}");
                return $"{named} is a pivot of {(pivot.Source is { } snapshot ? Count(snapshot.Snapshot.RowCount, "row") : "a report")} of {pivot.Input}: {string.Join("; ", parts)}.";
            case BoundChartView { Refusal: not null, Waits: { } waits }:
                return $"{named} is a chart, a 3D surface drawn once a selection narrows its rows, and until then in its place: {waits.Shown} Every row together is refused: {waits.Reason}";
            case BoundChartView { Reading: { Surface: { } surface, Title: var surfaceTitle } }:
                return $"{named} is a chart. {SurfaceMesh.Summary(surface, surfaceTitle, null)}";
            case BoundChartView chart:
                ChartScene scene;
                try
                {
                    scene = ChartScene.Build(chart.Reading.Definition, new ChartMetrics(800, 400));
                }
                catch (ChartRefusedException e)
                {
                    return $"{named} is a chart that cannot be drawn: {e.Message}";
                }
                // What reading its spec found to say is the AI's to act on: a value its forecast names that no row holds (ADR-0812).
                var titled = string.Join(": ", new[] { chart.Reading.Title, string.Join(" › ", chart.Reading.Opened) }.Where(text => text.Length > 0));
                string[] opens = chart.Reading.OpensInto.Count == 0 ? [] : [$"A click on a bar opens it into {string.Join(", then ", chart.Reading.OpensInto)}."];
                return string.Join(" ", [$"{named} is a chart.", ChartSummary.Of(chart.Reading.Definition, scene, ChartView.All, titled), .. chart.Reading.Remarks, .. opens, .. chart.Reading.PeriodsInWords(chart.Thinned), .. chart.Reading.OtherNamesInWords()]);
            case BoundPivotChartView { View: BoardPivotChartView { Chart: var ofPivot } }:
                return $"{named} is the chart of pivot {ofPivot.Pivot}, in {(ofPivot.Lines ? "lines" : ofPivot.Stack ? "stacked bars" : "bars")}{(ofPivot.Down ? ", laid across" : "")}"
                    + $"{(ofPivot.ByValue ? ", placed by value" : "")}, and follows it.";
            case BoundFigureView { Figure: var figure }:
                // What a part took from the figure is said with the rest of it, so that what the AI left out is seen.
                var tone = figure.Tone is { } sign ? $", {Toned(sign == ShapedTone.Sign ? DifferenceTone.Sign : DifferenceTone.Negative)}" : "";
                var said = new List<string> { SayPart(figure) + tone };
                said.AddRange(figure.Compare.Select(one => $"compared with {one.Label}, {SayPart(one)}{(one.Tone is { } rise ? $", the difference {Toned(rise)}" : "")}"));
                if (figure.Trend is { } trend)
                    said.Add($"its trend along {FigureSpec.TrendAxis(trend.By, trend.Every)}, {SayPart(trend)}");
                return $"{named} is a figure: {string.Join("; ", said)}.";
            case BoundSheetView sheet:
                return $"{named} is {SheetSaid.Say(sheet)}";
            default:
                throw new InvalidOperationException($"Internal: a view of the type {view.GetType().Name}.");
        }
    }

    private static string SayPart(FigurePart part)
    {
        if (part.Per is not { } per)
            return SayMeasure(part);
        // Two over the same rows are said once: `Sum of profit / Sum of revenue over trades (quarter: Q4)`.
        return per.Data != part.Data || FigureSpec.WhereText(per.Where) != FigureSpec.WhereText(part.Where)
            ? $"{SayMeasure(part)} / {SayMeasure(per)}"
            : FigureSpec.NameOf(part) + OverRows(part);
    }

    private static string SayMeasure(FigureMeasure measure) => FigureSpec.MeasureName(measure) + OverRows(measure);

    private static string OverRows(FigureMeasure measure) => $" over {measure.Data}{(measure.Where.Count == 0 ? "" : $" ({FigureSpec.WhereText(measure.Where)})")}";

    private static string Toned(DifferenceTone tone) => tone switch
    {
        DifferenceTone.Sign => "toned by its sign",
        DifferenceTone.Negative => "toned below zero",
        DifferenceTone.Reversed => "toned as a loss where it rises",
        _ => throw new InvalidOperationException($"Internal: the tone {tone}."),
    };

    /// <summary>
    /// The rows an AI wrote for <paramref name="input"/> (ADR-0720): each an array of its values in the order the input
    /// declares its columns, read by the column's kind as data that arrives as JSON is read (ADR-0341). A row that is
    /// not an array, or holds another number of values than the input has columns, is refused by its path, as is a
    /// value not of its kind.
    /// </summary>
    private static Snapshot RowsOf(BoardInput input, JsonElement rows)
    {
        var name = input.Name;
        var named = input.Columns.Select(c => c.Name).ToList();
        // The rows made the objects ADR-0341 reads, each value's own text kept as the AI wrote it.
        var objects = new StringBuilder("[");
        var index = 0;
        foreach (var row in rows.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Array)
                throw new BoardRefusedException($"data.{name}[{index}]", string.Create(CultureInfo.InvariantCulture,
                    $"Input '{name}', row {index + 1:N0}: is not an array of its values in the order {And(named)}."));
            var length = row.GetArrayLength();
            if (length != named.Count)
                throw new BoardRefusedException($"data.{name}[{index}]", string.Create(CultureInfo.InvariantCulture,
                    $"Input '{name}', row {index + 1:N0}: holds {Count(length, "value")}, where the input has {Count(named.Count, "column")}, {And(named)}."));
            objects.Append(index == 0 ? "{" : ",{");
            var c = 0;
            foreach (var value in row.EnumerateArray())
                objects.Append(c == 0 ? "" : ",").Append(JsonSerializer.Serialize(named[c++])).Append(':').Append(value.GetRawText());
            objects.Append('}');
            index++;
        }
        try
        {
            return input.FromJson(objects.Append(']').ToString());
        }
        catch (BoardRefusedException e) when (Place(e.Path[name.Length..], named) is { } at)
        {
            // A value refused by its row and column is said at its place in the array the AI wrote (ADR-0720).
            throw new BoardRefusedException($"data.{name}[{at.Row}][{at.Column}]", e.Message);
        }
    }

    private static (string Row, int Column)? Place(string path, List<string> named)
    {
        var close = path.IndexOf("].", StringComparison.Ordinal);
        if (!path.StartsWith('[') || close < 0)
            return null;
        var column = named.IndexOf(path[(close + 2)..]);
        return column < 0 ? null : (path[1..close], column);
    }

    /// <summary>
    /// The answer to an accepted call: the Board said in words, and after its first sentence what the call bound by
    /// value (ADR-0720), each input's rows and the sum of each number column, so that the AI checks what was read
    /// against what it meant to write.
    /// </summary>
    private static string SayCall(string said, Dictionary<string, Snapshot> data, List<string> byValue)
    {
        if (byValue.Count == 0)
            return said;
        var first = said.IndexOf(". ", StringComparison.Ordinal) + 1;
        var read = string.Join(" ", byValue.Select(name => SayRead(name, data[name])));
        return first == 0 ? $"{said} {read}" : $"{said[..first]} {read}{said[first..]}";
    }

    private static string SayRead(string name, Snapshot snapshot)
    {
        var parts = new List<string> { $"{name}, by value: {Count(snapshot.RowCount, "row")}" };
        if (snapshot.RowCount == 0)
            return $"{string.Join("; ", parts)}.";
        var blanks = new List<string>();
        foreach (var column in snapshot.Columns)
        {
            var blank = snapshot.Rows.Count(row => snapshot.IsBlank(row, column));
            if (blank > 0)
                blanks.Add(string.Create(CultureInfo.InvariantCulture, $"{column.Name} {blank:N0}"));
            var values = snapshot.Rows.Select(row => snapshot.ValueAt(row, column)).Where(v => v is not null);
            switch (column)
            {
                case DecimalColumn:
                    try
                    {
                        var sum = values.Aggregate(0m, (total, v) => total + (decimal)v!);
                        parts.Add($"{column.Name} sums to {Canonical(sum)}");
                    }
                    catch (OverflowException)
                    {
                        parts.Add($"{column.Name} sums past a decimal's range");
                    }
                    break;
                case IntegerColumn:
                    var whole = values.Aggregate(System.Numerics.BigInteger.Zero, (total, v) => total + (long)v!);
                    parts.Add($"{column.Name} sums to {whole.ToString(CultureInfo.InvariantCulture)}");
                    break;
                case DoubleColumn:
                    var about = values.Aggregate(0d, (total, v) => total + (double)v!);
                    parts.Add(double.IsFinite(about)
                        ? $"{column.Name} sums to about {about.ToString("R", CultureInfo.InvariantCulture)}"
                        : $"{column.Name} sums to no finite number");
                    break;
            }
        }
        if (blanks.Count > 0)
            parts.Add($"Blanks: {string.Join(", ", blanks)}");
        return $"{string.Join("; ", parts)}.";
    }

    /// <summary>A decimal's digits without trailing zeros, as the Script Core writes a canonical decimal.</summary>
    internal static string Canonical(decimal value)
    {
        var text = value.ToString(CultureInfo.InvariantCulture);
        return text.Contains('.', StringComparison.Ordinal) ? text.TrimEnd('0').TrimEnd('.') : text;
    }
}
