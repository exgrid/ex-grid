using System.Globalization;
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

public static partial class BoardSpec
{
    /// <summary>
    /// The tool an AI calls to draw a Board: its name, what it does, and the JSON Schema of its input, which
    /// is the Board (<c>board</c>) and the Data Handle each of its inputs is bound to now (<c>data</c>).
    /// </summary>
    public static BoardSpecTool Tool { get; } = new("draw_board",
        "Draws a Board: grids, pivots, charts, spreadsheets and single figures laid out in rows over data capabilities already made, with links that "
        + "narrow one view by what is selected in another, and outputs the user hands on with a confirm. Declare each input's "
        + "columns and types as the capability or describe_data said its shape; a column its data does not hold, such as a variance or a margin, is computed by a formula beside them, never by you, and one the user is to fill in, such as a decision or a note, is entered. In 'data', bind each input to the Data Handle the capability "
        + "returned, which costs no tokens whatever the data's size; only a small table you made yourself is written as its "
        + "rows, each an array of its values in the declared order. The Board, not the data, is what is saved and run again "
        + "without you. A Board that cannot be drawn is refused with the path and the reason; an accepted one is answered with the "
        + "Board said in words, to check against what was meant, and with the figures its views show: a figure, a pivot's report, a grid's sums and its groups', what a sheet's formulas come to and a "
        + "chart's first, last, least and greatest values. Answer the user from those figures, and never state one you worked out yourself; a large pivot or grouped grid is told by its first ten items, "
        + "so sort it by its value to be told the greatest. Where it finds cells of a sheet worth checking, correct what is a mistake of yours before you answer. You cannot see the screen: where it says that something is cut or out of sight, make the column, the row or the view larger and send the Board again before you answer. To change a Board you drew, send it again whole: what the user changed since is kept where you set nothing anew, "
        + "and the answer says what was kept and dropped; name views or a sheet's cells in 'reset' to drop the user's changes on them.",
        Schema);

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
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture = null)
        => Answer(json, tables, culture, diff: null, drawn: null);

    /// <summary>
    /// Reads the tool's input and answers as <see cref="Answer(string, Func{string, Snapshot?}, CultureInfo?)"/> does, for a
    /// Board sent again over one the user has changed (ADR-0722): <paramref name="diff"/>, made on
    /// <paramref name="drawn"/>, is laid over the Board, less the views the call's <c>reset</c> names; each part the
    /// Board sets anew drops the user's change to it, and the answer says what of the user's changes it kept and dropped.
    /// The host draws the Board bound, with its <see cref="BoundBoard.Diff"/>.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {…}, "reset": ["table"]}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="culture">The culture a grid's text is written in.</param>
    /// <param name="diff">What the user has changed, as the Board last raised it; null for nothing.</param>
    /// <param name="drawn">The Board <paramref name="diff"/> was made on, the one the host drew last.</param>
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture, BoardDiff? diff, BoardReading? drawn)
        => Answer(json, tables, culture, diff, drawn, figures: true);

    /// <summary>
    /// Reads the tool's input and answers as <see cref="Answer(string, Func{string, Snapshot?}, CultureInfo?, BoardDiff?, BoardReading?)"/>
    /// does, ended with the key figures of what was drawn (<see cref="SayFigures"/>) unless <paramref name="figures"/> is
    /// false (ADR-0761), as a host says that has promised that no figure of its data reaches the model.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {…}, "reset": ["table"]}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="culture">The culture a grid's text is written in.</param>
    /// <param name="diff">What the user has changed, as the Board last raised it; null for nothing.</param>
    /// <param name="drawn">The Board <paramref name="diff"/> was made on, the one the host drew last.</param>
    /// <param name="figures">Whether the answer ends with the key figures of what was drawn, so that the AI can say them.</param>
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture, BoardDiff? diff, BoardReading? drawn, bool figures)
        => Answer(json, tables, culture, diff, drawn, figures, width: null);

    /// <summary>
    /// Reads the tool's input and answers as <see cref="Answer(string, Func{string, Snapshot?}, CultureInfo?, BoardDiff?, BoardReading?, bool)"/>
    /// does, told the width the Board is drawn at (ADR-0892), so that the answer says which columns of a sheet lie past its right edge
    /// and how many of a chart's names are written.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {…}, "reset": ["table"]}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="culture">The culture a grid's text is written in.</param>
    /// <param name="diff">What the user has changed, as the Board last raised it; null for nothing.</param>
    /// <param name="drawn">The Board <paramref name="diff"/> was made on, the one the host drew last.</param>
    /// <param name="figures">Whether the answer ends with the key figures of what was drawn, so that the AI can say them.</param>
    /// <param name="width">The width the Board is drawn at, in CSS pixels, as <c>ExBoard</c>'s own <c>Width</c>; null to say nothing of
    /// what depends on it.</param>
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture, BoardDiff? diff, BoardReading? drawn, bool figures, double? width)
        => Answer(json, tables, culture, diff, drawn, figures, width, asks: false);

    /// <summary>
    /// Reads the tool's input and answers as <see cref="Answer(string, Func{string, Snapshot?}, CultureInfo?, BoardDiff?, BoardReading?, bool, double?)"/>
    /// does, for a Board drawn with an AI that answers its AI Columns where <paramref name="asks"/> says so (ADR-0893). Otherwise a call
    /// that asks for such a column is refused, as nobody would ever fill it in.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"board": {…}, "data": {…}, "reset": ["table"]}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="culture">The culture a grid's text is written in.</param>
    /// <param name="diff">What the user has changed, as the Board last raised it; null for nothing.</param>
    /// <param name="drawn">The Board <paramref name="diff"/> was made on, the one the host drew last.</param>
    /// <param name="figures">Whether the answer ends with the key figures of what was drawn, so that the AI can say them.</param>
    /// <param name="width">The width the Board is drawn at, in CSS pixels; null to say nothing of what depends on it.</param>
    /// <param name="asks">Whether <c>ExBoard</c> is given an <c>Ai</c>.</param>
    public static BoardSpecAnswer Answer(string json, Func<string, Snapshot?> tables, CultureInfo? culture, BoardDiff? diff, BoardReading? drawn, bool figures, double? width,
        bool asks)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(tables);
        try
        {
            var (board, data, byValue, reset) = ReadCall(json, tables);
            if (!asks)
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
            var told = figures ? $"\n{SayFigures(bound)}" : "";
            var revisions = drawn is null ? [] : SheetRevision.Of(bound, drawn, diff, culture ?? CultureInfo.InvariantCulture);
            var revised = string.Concat(bound.Views.OfType<BoundSheetView>()
                .Select(view => (View: view, Cells: revisions.Where(cell => cell.View == view.View.Id).ToList()))
                .Where(sheet => sheet.Cells.Count > 0)
                .Select(sheet => $" {SheetRevision.Say(sheet.View.View.Id, sheet.Cells, sheet.View.Document.Sheets.Count > 1)}"));
            return new BoardSpecAnswer(true, SayCall(Say(bound), data, byValue) + reverted + revised + BoardSight.Say(bound, width) + told, board, bound) { Revisions = revisions };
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
    private static string Summarized(PivotValueField value) => value.CustomAggregation switch
    {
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
                var highlighted = string.Concat(GridHighlighting.Said(((BoardGridView)grid.View).Highlight, name => HeaderOf(grid.Spec, name), grid.Grid?.Snapshot).Select(said => $"; {said}"));
                return $"{named} is a grid of {(grid.Grid is { } held ? Count(held.Snapshot.RowCount, "row") : "rows fetched")} over {grid.View.Data[0]}, showing {And(grid.Columns.Select(c => c.Header))}{(tones.Count == 0 ? "" : $"; {And(tones)}")}{highlighted}{OpenedOn(grid.Spec)}{Gathered(grid)}.";
            case BoundPivotView pivot:
                var layout = pivot.Layout;
                var parts = new List<string>();
                if (layout.Rows.Count > 0)
                    parts.Add($"rows {And(layout.Rows.Select(f => PlacedAs(layout, f.Field)))}");
                if (layout.Columns.Count > 0)
                    parts.Add($"columns {And(layout.Columns.Select(f => PlacedAs(layout, f.Field)))}");
                if (layout.Filters.Count > 0)
                    parts.Add($"filtered by {And(layout.Filters.Select(f => PlacedAs(layout, f.Field)))}");
                parts.Add(layout.Values.Count == 0 ? "no values" : $"values {And(layout.Values.Select(Summarized))}");
                return $"{named} is a pivot of {(pivot.Source is { } snapshot ? Count(snapshot.Snapshot.RowCount, "row") : "a report")} of {pivot.Input}: {string.Join("; ", parts)}.";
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
                return string.Join(" ", [$"{named} is a chart.", ChartSummary.Of(chart.Reading.Definition, scene, ChartView.All, titled), .. chart.Reading.Remarks, .. opens, .. chart.Reading.PeriodsInWords(chart.Thinned)]);
            case BoundPivotChartView { View: BoardPivotChartView { Chart: var ofPivot } }:
                return $"{named} is the chart of pivot {ofPivot.Pivot}, in {(ofPivot.Lines ? "lines" : ofPivot.Stack ? "stacked bars" : "bars")}{(ofPivot.Down ? ", laid across" : "")}"
                    + $"{(ofPivot.ByValue ? ", placed by value" : "")}, and follows it.";
            case BoundFigureView { Figure: var figure }:
                // What a part took from the figure is said with the rest of it, so that what the AI left out is seen.
                var tone = figure.Tone is { } sign ? $", {Toned(sign == ShapedTone.Sign ? DifferenceTone.Sign : DifferenceTone.Negative)}" : "";
                var said = new List<string> { SayPart(figure) + tone };
                said.AddRange(figure.Compare.Select(one => $"compared with {one.Label}, {SayPart(one)}{(one.Tone is { } rise ? $", the difference {Toned(rise)}" : "")}"));
                if (figure.Trend is { } trend)
                    said.Add($"its trend along {FigureSpec.TrendAxis(trend)}, {SayPart(trend)}");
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

    private const string Schema = """
        {
          "type": "object",
          "required": ["board", "data"],
          "additionalProperties": false,
          "properties": {
            "board": {
              "type": "object",
              "description": "The Board, as it is saved and run again.",
              "required": ["version", "inputs", "views", "layout"],
              "additionalProperties": false,
              "properties": {
                "version": { "const": 1 },
                "title": { "type": "string" },
                "inputs": {
                  "type": "object",
                  "description": "Each input by name, its columns declared as the capability said its shape; {} for a Board of sheets that read none.",
                  "additionalProperties": {
                    "type": "object",
                    "required": ["columns"],
                    "additionalProperties": false,
                    "properties": {
                      "columns": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                          "type": "object",
                          "required": ["name", "type"],
                          "additionalProperties": false,
                          "properties": {
                            "name": { "type": "string" },
                            "type": { "enum": ["text", "decimal", "double", "integer", "date", "boolean"] }
                          }
                        }
                      },
                      "key": { "type": "array", "items": { "type": "string" }, "description": "With 'entered': the columns whose values together name one row, which what the user types belongs to; no two rows may share them." },
                      "entered": {
                        "type": "array",
                        "description": "Columns the user fills in on any grid that shows them: a decision, a note, another budget to try. Each is a column of the input to every view and to 'computed', which follow as the user types; never written in 'data'. Hand them on by an output with 'entered'.",
                        "items": {
                          "type": "object",
                          "required": ["name", "type"],
                          "additionalProperties": false,
                          "properties": {
                            "name": { "type": "string" },
                            "type": { "enum": ["text", "decimal", "double", "integer", "date", "boolean"] },
                            "choices": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "For text: the only values it takes." },
                            "startsAs": { "type": "string", "description": "A column of 'columns', of the same type, whose value stands in each row until the user types another: how a user tries other values of a column, which is itself never changed. Left out, each row starts empty." },
                            "ask": { "type": "string", "description": "A question about one row, which another AI answers for each: a class, a summary, a sentiment of a text no formula can read, never what a formula computes. You see none of the values: count them with a pivot, a figure or a chart by the column. Say in it what each choice means where that is not plain. Give 'choices' wherever the answer is one of a few." },
                            "reads": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "With 'ask': the columns of 'columns' that AI is shown of a row, no more than the question needs." }
                          }
                        }
                      },
                      "computed": {
                        "type": "array",
                        "description": "Columns the Board computes from these, row by row, each a column of the input to every view and link; never written in 'data'. A column that divides by a column is a ratio, and no view sums it: a figure divides the sums, with 'per'.",
                        "items": {
                          "type": "object",
                          "required": ["name", "formula"],
                          "additionalProperties": false,
                          "properties": {
                            "name": { "type": "string" },
                            "formula": { "type": "string", "description": "As in a column of an Excel table, over numbers: =([@pnl]-[@budget])/[@budget]. Takes + - * /, parentheses and plain numbers, no function; reads the columns above and those computed before it. A row with a value missing, or a divisor of 0, is Blank." }
                          }
                        }
                      }
                    }
                  }
                },
                "views": {
                  "type": "array",
                  "minItems": 1,
                  "items": {
                    "type": "object",
                    "required": ["id"],
                    "additionalProperties": false,
                    "description": "One of grid, pivot, chart, figure and sheet.",
                    "properties": {
                      "id": { "type": "string" },
                      "title": { "type": "string" },
                      "grid": {
                        "type": "object",
                        "required": ["data", "columns"],
                        "additionalProperties": false,
                        "properties": {
                          "data": { "type": "string", "description": "The input it shows." },
                          "columns": {
                            "type": "array",
                            "minItems": 1,
                            "items": {
                              "type": "object",
                              "required": ["column"],
                              "additionalProperties": false,
                              "properties": {
                                "column": { "type": "string" },
                                "header": { "type": "string" },
                                "format": {
                                  "type": "string",
                                  "description": "An Excel format code; a decimal or double column always gives one, as its places are yours to choose."
                                },
                                "tone": {
                                  "enum": ["sign", "negative"],
                                  "description": "A number column toned by its sign: a gain and a loss each, or a loss alone; the colours are the host's theme's."
                                },
                                "aggregation": {
                                  "enum": ["sum", "count", "average", "max", "min", "ratioOfSums"],
                                  "description": "The figure each group and the grand total show in this column; a text, date or boolean column takes count alone. A computed column that divides by a column takes ratioOfSums, the sums divided: a margin's total, never a sum of margins."
                                },
                                "width": { "type": "number" },
                                "pinned": { "type": "boolean" }
                              }
                            }
                          },
                          "sorts": {
                            "type": "array",
                            "items": {
                              "type": "object",
                              "properties": { "column": { "type": "string" }, "direction": { "enum": ["Ascending", "Descending"] } }
                            }
                          },
                          "where": { "$ref": "#/$defs/figureWhere", "description": "The rows it opens with, as a figure's where; the user can lift it. Left out, every row." },
                          "highlight": {
                            "type": "array",
                            "description": "What stands out by value: each entry a look on the rows its 'when' holds on, or a paint of whole number columns. The first look that holds on a cell decides.",
                            "items": {
                              "type": "object",
                              "additionalProperties": false,
                              "properties": {
                                "look": { "enum": ["bad", "warning", "good"], "description": "What the row is, and never a colour." },
                                "when": { "$ref": "#/$defs/figureWhere", "description": "The rows a look falls on, by any column of the input, every one holding; to compare two columns, compute one of their difference." },
                                "paint": { "enum": ["bar", "highGood", "lowGood", "strength"], "description": "In place of a look: a bar as long as the number, or the cell's ground, red up to green, green up to red, or white up to blue; not over an input held on a server." },
                                "columns": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "The columns shown that take it; a look without them takes the whole row, a paint needs them." }
                              }
                            }
                          },
                          "filter": { "type": "object", "description": "In place of 'where', a saved view's filter as it was handed to you; never written by you." },
                          "groupBy": {
                            "type": "array",
                            "minItems": 1,
                            "items": { "type": "string" },
                            "description": "The columns to group by, outermost first, each listed in 'columns' as well: use it when the rows are wanted under each group's figures, and a pivot when the figures alone are."
                          },
                          "openLevels": { "type": "integer", "minimum": 0, "description": "How many levels of groups are open at first; left out, every group is closed." },
                          "grandTotalRow": { "type": "boolean", "description": "A last row of every row's figures, there once a column has an aggregation; false where the groups are not to be added, as currencies are not." }
                        }
                      },
                      "pivot": {
                        "type": "object",
                        "required": ["data", "layout"],
                        "additionalProperties": false,
                        "properties": {
                          "data": { "type": "string", "description": "The input it pivots." },
                          "layout": { "$ref": "#/$defs/pivotLayout" }
                        }
                      },
                      "chart": {
                        "anyOf": [
                          {
                            "type": "object",
                            "additionalProperties": false,
                            "required": ["version", "axis", "series"],
                            "description": "A Chart Spec of an axis across and series on it; where it says Data Handle, name a Board input. Each series says its kind, which decides how its rows are read: level, a quantity at an instant, a point a row joined by a line, never for categories with no order, such as desks; amount, a quantity that belongs whole to one position, such as a desk's P&L or a cash flow on its date, a bar a row from zero, which is how categories are compared, each against its own limit or budget where target names one, or, on an axis with bins, how many of its rows each bin holds, a histogram, and with mirrored two of them back to back; change, what a position adds to the ones before it, such as what each risk factor added to a book's value between two days, a bar a row from where the last one ended to where it takes the running value, a waterfall; observation, one thing measured on two quantities, a marker a row, never joined; priceRange, one period's open, high, low and close a row; distribution, how the values at each position are spread, such as each desk's daily P&L over a year, a box plot, or with outline a violin plot and with dots every value: its rows are the values themselves, one a row and many a position, never quartiles worked out before; span, the two values a position lies between, such as a day's low and high, or what a result comes to at an input's low and at its high, a tornado chart, a bar from the one to the other, or one quantity at two moments, such as each desk's exposure last year and this, two circles and the line between them; profile, one thing measured on several quantities, such as a trade's delta, gamma, vega and rating, which columns names in place of x and y: each row is a line across a scale for each column, or with matrix a dot in the plot of every two of them, for which quantities go together and what some rows have in common; part, a quantity that adds up, with the names of what it is in, such as a market value by asset class, desk and issuer, which levels names in place of x: rectangles within rectangles, a treemap, or rings round a total with parts at sunburst, for which of many parts make up a whole, each with its share; never a quantity that does not add up, such as a VaR or a rate, and never one of both signs, such as a P&L, which is given in colour over a size that has one; flow, a quantity that goes from one name to another and adds up, such as what each business earns, what that is spent on and what is kept, or notional from region through product to desk, which from and to name in place of x, or levels where each row runs through several: a Sankey diagram, bands as wide as their values running left to right between the names, for where a total comes from and where it goes, or with flows chord, where they run both ways, such as who lends to whom, a ring of the names with an arrow each way across it; never of both signs; stage, how much of something got as far as each step it goes through, such as requests asked, quoted, traded and settled, a row a step in their order, what reached one being counted at every step before it too: a funnel, or a pyramid with stages at pyramid, a bar a step as wide as its value with its share of the step before, for how many get through and where they are lost; node, a name that others are joined to, which the chart places: who reports to whom or what owns what, where under names the column of the one above each row, or which counterparties deal with each other, where from and to are the two names a row joins, or edges is a table of what joins them: a tree of boxes, an org chart, or a network of dots, each as large as its y where it has one, for who is under whom and what hangs together; never for a quantity that runs from one name to another and adds up, which is a flow; rateOverInterval, a rate constant over an interval, and amountPerPeriod, a total over an interval drawn as a step of its amount per year, whose rows bound their intervals: with step preceding (the default) a row's y holds from the previous row's x to its own, so the first row only opens the first interval and its y is null; with step following, from its own x to the next row's, so the last row's y is null. An amount has one row a position, or, where the axis' drill names the columns under it, any number, which each bar adds up and a click opens: rows of a longer table are otherwise added up before they are handed in, or drawn as a pivot. For the largest or the smallest few give the axis an order, and for a Pareto chart the amount a cumulative as well. A panel's amounts stand side by side, and those naming one stack on top of one another. Levels naming one stack are drawn as areas on top of one another, for what a total is made of over time, such as balances by desk: never rates or prices, which do not add up; one level alone in a stack is a filled area. Where one series of such a stack has no value the stack is not drawn, and the chart says at how many positions, so give every series a row at every position. A change's totals are the rows its total column marks, or the one bar it names in sum; where the rows between two totals come to another figure than the second, the chart says both.",
                            "properties": {
                              "version": { "const": 1, "description": "The version of the Chart Spec." },
                              "title": { "type": "string", "description": "The chart's title." },
                              "axis": { "$ref": "#/$defs/axis" },
                              "series": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/series" } },
                              "referenceLines": {
                                "type": "array",
                                "items": { "$ref": "#/$defs/referenceLine" },
                                "description": "What the values are read against: a limit, a target, an average, a quarter. Never a series of equal points."
                              },
                              "axisBreaks": {
                                "type": "array",
                                "description": "Leaves out of a vertical axis a stretch no value stands in: [{\"axis\": \"left\"}] where one value is many times the others and they could not be read beside it. The chart finds the stretch, cuts across it and says what is left out. Heights across it do not compare, so not where the point is how much larger the one is.",
                                "items": {
                                  "type": "object",
                                  "additionalProperties": false,
                                  "properties": {
                                    "axis": {
                                      "enum": ["left", "right"],
                                      "description": "By default left. No series may read on the other axis of its panel."
                                    },
                                    "panel": { "type": "string", "description": "The panel of the series it is for, if they name one." },
                                    "from": { "type": "number", "description": "Where it starts, with to where it ends: only where the user says so." },
                                    "to": { "type": "number" }
                                  }
                                }
                              },
                              "eventMarks": {
                                "type": "array",
                                "items": { "$ref": "#/$defs/eventMark" },
                                "description": "What happened along the axis, named above the chart: a rate cut, a limit raised, two trades booked twice."
                              },
                              "stackLabels": {
                                "$ref": "#/$defs/pointLabels",
                                "description": "What each stack comes to, written past its end; its series is the stack's name."
                              },
                              "round": {
                                "enum": ["pie", "donut"],
                                "description": "Draws a stack of shares as circles, for the few parts of a whole: every series gives stack and share, split names the column whose values are the slices, and x the column whose values are a circle each, left out for one circle. Bars compare parts better."
                              },
                              "heatMap": {
                                "type": "object",
                                "additionalProperties": false,
                                "description": "Reads the chart by colour: each series a row, first at the top, and each value a cell at its x, as P&L by desk and month or a correlation matrix. One series of kind amount or level whose split names the column of the rows. {} runs from low to high in one hue; give centre where the values part at one, as 0 for a P&L or a correlation. pointLabels at all writes the values in the cells.",
                                "properties": {
                                  "centre": { "type": "number" },
                                  "title": { "type": "string", "description": "What the colours are; the split series' name where left out." }
                                }
                              },
                              "matrix": {
                                "type": "boolean",
                                "description": "true draws profile series as a scatter plot of every two of their columns, and not as lines: for up to some six columns."
                              },
                              "parts": {
                                "enum": ["treemap", "sunburst"],
                                "description": "How a part series is drawn: a treemap by default, which has room for hundreds of parts, or a sunburst, whose rings show the levels, for some tens."
                              },
                              "flows": {
                                "enum": ["sankey", "chord"],
                                "description": "How a flow series is drawn: a Sankey diagram by default, whose names stand in columns from where the flows begin to where they end, so that none may come back; or a chord diagram, whose names stand around a ring, for flows both ways between some three to twenty names, given by from and to, with the column in from as the split too for a colour each."
                              },
                              "stages": {
                                "enum": ["funnel", "pyramid"],
                                "description": "How stage series are drawn: a funnel by default, the first stage at the top, or a pyramid, the first at its foot."
                              },
                              "nodes": {
                                "enum": ["tree", "network"],
                                "description": "How a node series is drawn: with under a tree by default, boxes under the one above them, else a network, dots placed so that what is joined stands together. Give tree beside from and to where each name has one above it at the most, such as owners and what they own."
                              },
                              "directed": { "type": "boolean", "description": "true where a network's edges run one way, such as from who lends to who borrows: each ends in an arrow." },
                              "across": { "type": "boolean", "description": "true runs a tree across the page, from left to right, and false down it; left out, it takes the one with room for its words." },
                              "notes": {
                                "type": "array",
                                "items": { "type": "string" },
                                "description": "Lines said under the chart, such as the data's source."
                              }
                            }
                          },
                          {
                            "type": "object",
                            "additionalProperties": false,
                            "required": ["pivot"],
                            "description": "The chart of a pivot of this Board, beside it or anywhere on it: its rows across, its columns and values as series, its own figures. It follows the pivot as the user lays it out, filters it or narrows it, so use it whenever a chart shows what a pivot adds up, and write no Chart Spec for it.",
                            "properties": {
                              "pivot": { "type": "string", "description": "The id of the pivot's view." },
                              "kind": { "enum": ["amount", "level"], "description": "amount, bars from zero, when left out; level, lines, only where the rows are in an order, as dates are." },
                              "stack": { "type": "boolean", "description": "The pivot's columns on top of one another, for sums and counts." },
                              "down": { "type": "boolean", "description": "Bars laid across with their names beside them, for long names or many." },
                              "across": { "enum": ["names", "values"], "description": "values places a single row field of dates or numbers in proportion; names when left out." }
                            }
                          }
                        ]
                      },
                      "figure": {
                        "type": "object",
                        "required": ["data", "column"],
                        "additionalProperties": false,
                        "description": "One number shown large: an aggregation of a column over the rows it keeps, with, as wanted, what it is divided by, what it is compared with and a small line of its history. For a question one number answers, and for a row of headline numbers above their detail, each a view of its own.",
                        "properties": {
                          "data": { "type": "string", "description": "The input it reads." },
                          "column": { "type": "string", "description": "The column it summarises; one that is not a number takes count alone." },
                          "aggregation": { "$ref": "#/$defs/figureAggregation" },
                          "format": {
                            "type": "string",
                            "description": "An Excel format code for the figure and what it is compared with; left out only for a count and for the sum, max, min or product of an integer column, none of them divided."
                          },
                          "where": { "$ref": "#/$defs/figureWhere" },
                          "tone": { "enum": ["sign", "negative"], "description": "The figure toned by its sign: a gain and a loss each, or a loss alone." },
                          "per": { "$ref": "#/$defs/figurePer" },
                          "compare": {
                            "anyOf": [
                              { "$ref": "#/$defs/figureComparison" },
                              { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/figureComparison" } }
                            ],
                            "description": "Other figures shown under it, each with the difference and its share: a budget, a period before."
                          },
                          "trend": {
                            "type": "object",
                            "required": ["by"],
                            "additionalProperties": false,
                            "description": "The figure computed for each value of a column, drawn as a small line under it. It has no axis: a question about its points is a chart's.",
                            "properties": {
                              "by": { "type": "string", "description": "The column it runs along: a date, a number or text." },
                              "every": { "enum": ["day", "month", "quarter", "year"], "description": "Groups a date column; day when left out." },
                              "where": { "$ref": "#/$defs/figurePartWhere" }
                            }
                          }
                        }
                      },
                      "sheet": {
                        "type": "object",
                        "required": ["sheets"],
                        "additionalProperties": false,
                        "description": "A spreadsheet the user works in and changes, with Excel's formulas: a budget, a plan, a what-if, a small model. Rows of data to read are a grid's, and a report of them a pivot's. Its title is the view's, not a cell's: a column is as wide as its longest text.",
                        "properties": {
                          "data": {
                            "type": "array",
                            "items": { "type": "string" },
                            "description": "The inputs its formulas read, each a table of the input's name, all of its rows there without being written: =SUMIFS(trades[pnl],trades[desk],$A4)."
                          },
                          "sheets": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/sheet" } }
                        }
                      }
                    }
                  }
                },
                "layout": {
                  "type": "array",
                  "minItems": 1,
                  "description": "Rows of views, each view placed once.",
                  "items": {
                    "type": "object",
                    "required": ["views"],
                    "additionalProperties": false,
                    "properties": {
                      "views": { "type": "array", "items": { "type": "string" } },
                      "widths": { "type": "array", "items": { "type": "integer", "minimum": 1 }, "description": "The views' shares of the row's width, one each; equal by default. Give a view of more columns more." },
                      "height": { "type": "number", "description": "In pixels, by default 320, which shows about eight rows of a sheet or a grid; a view of more scrolls. Allow 30 a row and 80 for its headers to show it whole." }
                    }
                  }
                },
                "links": {
                  "type": "array",
                  "description": "A selection of a grid's rows, a pivot's cells or a chart's points (each bar, slice, cell or dot the user clicks, and what was opened where its axis has a drill) narrows other views to the rows whose values in 'on' it selects. With \"by\": \"filters\", a pivot's own filters, its slicers and timelines among them, do instead, from the start and as the user changes them: put in 'on' the columns those filters are on.",
                  "items": {
                    "type": "object",
                    "required": ["from", "to", "on"],
                    "additionalProperties": false,
                    "properties": {
                      "from": { "type": "string" },
                      "to": { "type": "array", "items": { "type": "string" } },
                      "on": { "type": "array", "items": { "type": "string" } },
                      "by": { "enum": ["selection", "filters"] }
                    }
                  }
                },
                "sync": {
                  "type": "array",
                  "description": "Charts, by their views' ids, read together, a list for each that belong together: what the reader points at in one is shown in the others at the same date, number or name, and a range narrowed in one narrows the others. Say it wherever two charts lie along the same axis, such as a P&L and a volatility by day. Their axes hold the same values and say the same shows, and none is of circles, profiles, parts, flows or stages.",
                  "items": {
                    "type": "array",
                    "minItems": 2,
                    "items": { "type": "string" }
                  }
                },
                "outputs": {
                  "type": "object",
                  "description": "What the user hands on from a grid, only when they press its confirm: its selected rows, by 'on', or every row they filled in, by 'entered'.",
                  "additionalProperties": {
                    "type": "object",
                    "required": ["from", "confirm"],
                    "additionalProperties": false,
                    "properties": {
                      "from": { "type": "string" },
                      "on": { "type": "array", "items": { "type": "string" }, "description": "The columns whose values name the selected rows." },
                      "entered": { "const": true, "description": "Instead of 'on': hands on each row the user filled in, by the input's key, with what they typed." },
                      "confirm": { "type": "string" }
                    }
                  }
                }
              }
            },
            "data": {
              "type": "object",
              "description": "Each input by name: the Data Handle it is bound to now, or its rows.",
              "additionalProperties": { "anyOf": [{ "type": "string" }, { "type": "array", "items": { "type": "array" } }] }
            },
            "reset": {
              "type": "array",
              "items": { "type": "string" },
              "description": "Views, by id, whose changes by the user are dropped as the Board is drawn again: to show again what the user hid, or undo their sort. Cells of a sheet, as plan!C3, plan!C3:C8 or, where it holds several Sheets, plan!Costs!C3: what the user typed there gives way to yours. An input, by name: what the user filled in on it is let go."
            }
          },
          "$defs": {
            "sheet": {
              "type": "object",
              "required": ["name", "cells"],
              "additionalProperties": false,
              "properties": {
                "name": { "type": "string", "description": "On its tab, and in a reference to it from another: Rates!B2, 'My plan'!B2." },
                "cells": {
                  "type": "object",
                  "description": "By address. A cell (B2) or a range (D4:D20) given one value holds it in every cell, a formula's relative references moving from the range's first cell as Excel's fill moves them. A cell given an array of rows is a block to the right and down from it, null leaving a cell empty. No cell is written twice. A figure that follows from others is a formula, never a number you worked out.",
                  "additionalProperties": { "$ref": "#/$defs/sheetCell" }
                },
                "formats": {
                  "type": "array",
                  "description": "Applied in order, each setting what it names and leaving the rest.",
                  "items": { "$ref": "#/$defs/sheetFormat" }
                },
                "highlight": {
                  "type": "array",
                  "description": "What stands out by value and keeps to it as the user types: each entry a look on the cells of its range its 'when' holds on, or a paint of the range's numbers. The first look that holds on a cell decides.",
                  "items": {
                    "type": "object",
                    "required": ["range"],
                    "additionalProperties": false,
                    "properties": {
                      "range": { "type": "string", "description": "D2:D9; A2:D9 for whole rows of a table. Leave its header and its total out." },
                      "look": { "enum": ["bad", "warning", "good"], "description": "What the cell is, and never a colour." },
                      "when": { "type": "string", "description": "For a look: a formula that is true or false, written for the range's first cell and moved for the others as a fill moves it: \"=D2<0\", or \"=$D2<0\" over A2:D9 to mark each row by its column D. It reads cells, never an input." },
                      "paint": { "enum": ["bar", "highGood", "lowGood", "strength"], "description": "In place of a look: a bar as long as the number, or the cell's ground, red up to green, green up to red, or white up to blue." }
                    }
                  }
                },
                "widths": {
                  "type": "object",
                  "description": "In characters, by column (A) or columns (B:D); a column left out is as wide as what it shows.",
                  "additionalProperties": { "type": "number", "exclusiveMinimum": 0, "maximum": 255 }
                },
                "frozen": {
                  "type": "object",
                  "additionalProperties": false,
                  "description": "Leading rows and columns that stay in sight.",
                  "properties": { "rows": { "type": "integer", "minimum": 0, "maximum": 20 }, "columns": { "type": "integer", "minimum": 0, "maximum": 10 } }
                }
              }
            },
            "sheetCell": {
              "description": "A number, true and false are themselves. Text beginning with = is a formula in Excel's English spelling; 2026-12-24 and 2026-12-24T09:30 are dates; {\"text\": \"0042\"} is text whatever it looks like; other text is text. A formula that spills, =SORT(UNIQUE(trades[desk])), needs empty cells below it; beside it, sum row by row: =IF($A4=\"\",\"\",SUMIFS(trades[pnl],trades[desk],$A4)).",
              "anyOf": [
                { "type": ["number", "boolean", "string"] },
                { "$ref": "#/$defs/sheetText" },
                { "type": "array", "minItems": 1, "items": { "type": "array", "items": { "anyOf": [{ "type": ["number", "boolean", "string", "null"] }, { "$ref": "#/$defs/sheetText" }] } } }
              ]
            },
            "sheetText": { "type": "object", "required": ["text"], "additionalProperties": false, "properties": { "text": { "type": "string" } } },
            "sheetFormat": {
              "type": "object",
              "required": ["range"],
              "additionalProperties": false,
              "properties": {
                "range": { "type": "string", "description": "A3:D3, a cell, whole columns (B:D) or whole rows (3:3)." },
                "number": { "type": "string", "description": "An Excel format code, such as #,##0 or 0.0%." },
                "align": { "enum": ["general", "left", "center", "right"] },
                "bold": { "type": "boolean" },
                "italic": { "type": "boolean" },
                "underline": { "type": "boolean" },
                "strikethrough": { "type": "boolean" },
                "colour": { "type": "string", "pattern": "^#[0-9A-Fa-f]{6}$", "description": "The text's." },
                "fill": { "type": "string", "pattern": "^#[0-9A-Fa-f]{6}$" },
                "borders": {
                  "type": "object",
                  "additionalProperties": false,
                  "description": "The range's edges, and the lines inside it.",
                  "properties": {
                    "top": { "$ref": "#/$defs/sheetLine" },
                    "bottom": { "$ref": "#/$defs/sheetLine" },
                    "left": { "$ref": "#/$defs/sheetLine" },
                    "right": { "$ref": "#/$defs/sheetLine" },
                    "insideHorizontal": { "$ref": "#/$defs/sheetLine" },
                    "insideVertical": { "$ref": "#/$defs/sheetLine" }
                  }
                }
              }
            },
            "sheetLine": { "enum": ["thin", "medium", "thick", "double", "dotted", "dashed"] },
            "figureAggregation": {
              "enum": ["sum", "count", "average", "max", "min", "product", "countNumbers", "stdDev", "stdDevp", "var", "varp"],
              "description": "sum when left out."
            },
            "figurePer": {
              "type": "object",
              "additionalProperties": false,
              "description": "What the figure is divided by, each side aggregated first: a margin is the sum of profit per the sum of revenue, never an average of margins. Say what differs from the figure, one member at least; what is left out is the figure's own.",
              "properties": {
                "data": { "type": "string", "description": "Another input; the figure's where is then not its own." },
                "column": { "type": "string" },
                "aggregation": { "$ref": "#/$defs/figureAggregation" },
                "where": { "$ref": "#/$defs/figurePartWhere" }
              }
            },
            "figureComparison": {
              "type": "object",
              "required": ["label"],
              "additionalProperties": false,
              "description": "Say what differs from the figure, one of column, aggregation, per, where and data at least; what is left out is the figure's own. One that names a column or data is divided only by a per of its own. A target the user names is an input of its own, bound by its rows.",
              "properties": {
                "label": { "type": "string", "description": "What it is, shown beside it, such as Budget." },
                "data": { "type": "string", "description": "Another input; the figure's where is then not its own." },
                "column": { "type": "string" },
                "aggregation": { "$ref": "#/$defs/figureAggregation" },
                "per": { "$ref": "#/$defs/figurePer" },
                "where": { "$ref": "#/$defs/figurePartWhere" },
                "tone": { "enum": ["sign", "negative", "reversed"], "description": "The difference toned by its sign, or reversed where a rise is bad, as for a cost; left out, neither a rise nor a fall is said to be good." }
              }
            },
            "figurePartWhere": {
              "description": "As the figure's where, whose conditions it replaces column by column; null lifts the figure's condition on a column.",
              "type": "object",
              "additionalProperties": { "anyOf": [{ "$ref": "#/$defs/figureCondition" }, { "type": "null" }] }
            },
            "figureWhere": {
              "type": "object",
              "description": "The rows kept, by column, all of which must hold.",
              "additionalProperties": { "$ref": "#/$defs/figureCondition" }
            },
            "figureCondition": {
              "description": "A list of values, null for a Blank; or, for a number or a date, a range whose ends are both kept. A date takes a range alone, and one written without a time is its whole day.",
              "anyOf": [
                { "type": "array", "minItems": 1, "items": { "type": ["string", "number", "boolean", "null"] } },
                {
                  "type": "object",
                  "minProperties": 1,
                  "additionalProperties": false,
                  "properties": { "from": { "type": ["string", "number"] }, "to": { "type": ["string", "number"] } }
                }
              ]
            },
            "axis": {
              "type": "object",
              "additionalProperties": false,
              "required": ["values"],
              "properties": {
                "values": { "enum": ["dates", "numbers", "labels"], "description": "What the positions across are; a date may have its time of day." },
                "title": { "type": "string" },
                "scale": {
                  "enum": ["proportional", "categories", "logarithmic"],
                  "description": "How positions are placed; by default labels are categories and the rest proportional."
                },
                "packed": {
                  "type": "boolean",
                  "description": "A dates axis with a priceRange: one slot a session, the days nobody traded skipped. A form of bricks or columns packs it by itself."
                },
                "down": {
                  "type": "boolean",
                  "description": "Runs the positions down the left side, each name whole beside its row, so that amounts and changes lie as horizontal bars: for long names, or for more than about ten. Takes amount, change, level, distribution and span series. Stages run down unless this is false."
                },
                "format": {
                  "type": "string",
                  "description": "An Excel format code the positions are written by: a date code across dates, such as mmm yyyy or hh:mm, or a number code across numbers."
                },
                "groups": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "type": "string" },
                  "description": "Columns that say which groups the labels stand in, outermost first, such as [\"Region\"] with x \"Country\": each group's positions stand together, its name said once under them; a change's rows keep their own order. Not x itself. Every series' table holds them, and a position is then named whole as \"Europe / Italy\"."
                },
                "bins": {
                  "type": "object",
                  "additionalProperties": false,
                  "maxProperties": 1,
                  "description": "Divides an axis of numbers into bins of one width, for how values spread, a histogram: an amount then names x and no y, and is how many of its rows each bin holds. {} takes the width the values ask for, which the answer says.",
                  "properties": {
                    "width": { "type": "number", "exclusiveMinimum": 0 },
                    "count": { "type": "integer", "minimum": 1, "maximum": 1000, "description": "About how many bins; their width is round." }
                  }
                },
                "order": {
                  "type": "object",
                  "additionalProperties": false,
                  "description": "Stands the names of a labels axis in the order of a value, for the largest or the smallest few, and beside an amount's cumulative a Pareto chart: {} puts the largest first. Name it instead of sorting or cutting the rows yourself.",
                  "properties": {
                    "by": { "type": "string", "description": "The id of the series whose value it is; needed where there are several." },
                    "first": { "enum": ["largest", "smallest"] },
                    "most": {
                      "type": "integer",
                      "minimum": 1,
                      "description": "How many names are kept, from the first; the answer says how many are left out and what they come to."
                    }
                  }
                },
                "drill": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "type": "string" },
                  "description": "Columns a click on a bar goes into, in turn, such as [\"desk\", \"trader\"] with x \"region\": the chart opens on x, a click on a region's bar shows its desks, and names above the plot lead back. Each bar is the sum of the rows under it, so hand in the rows and add nothing up yourself. For amounts alone: a rate or a VaR does not add up. Not beside groups, a target, referenceLines or eventMarks."
                },
                "periods": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "type": "string" },
                  "description": "Buttons over a chart of dates that show its last stretch, counted back from the end of the data: a number and minute, hour, day, week, month, quarter or year, or \"year to date\", or \"all\", such as [\"1 month\", \"3 months\", \"year to date\", \"all\"]. Hand in all the rows, and cut none yourself."
                },
                "shows": {
                  "type": "string",
                  "description": "The period the chart opens at, written as in periods, such as \"3 months\"; the whole without it."
                },
                "navigator": {
                  "type": "boolean",
                  "description": "Draws the whole small under the chart, with a frame round the part shown that the reader drags: for a long series. Hand in all the rows."
                },
                "crosshair": {
                  "type": "boolean",
                  "description": "Writes on the axes the value and the position under the pointer, with a line across at its height: where levels are compared, as of prices, rates and spreads."
                },
                "grouped": {
                  "type": "boolean",
                  "description": "On an axis of dates: each tick says its month or its day alone, and the year or the month it is in stands once under them. For a stretch of months or days whose dates in full would crowd or thin out."
                }
              }
            },
            "series": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "name", "kind", "data"],
              "properties": {
                "id": { "type": "string", "description": "Its identity, unique in the chart." },
                "name": { "type": "string", "description": "Its name in the legend and the tooltip." },
                "kind": { "enum": ["level", "rateOverInterval", "amountPerPeriod", "amount", "change", "observation", "priceRange", "distribution", "span", "profile", "part", "flow", "stage", "node"] },
                "data": { "type": "string", "description": "The Data Handle of the table its values are read from." },
                "x": { "type": "string", "description": "The column of its positions across, or of a node's names; left out only beside round, for one circle, and for a node with from and to." },
                "y": { "type": "string", "description": "The column of its values; every kind but priceRange, profile and a span with from and to, and left out for an amount on an axis with bins and for a node without a quantity. A part's is its size and a flow's how wide it is: name a magnitude, and for a part colour by a value of either sign." },
                "columns": {
                  "type": "array",
                  "minItems": 2,
                  "items": {
                    "anyOf": [
                      { "type": "string" },
                      { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" }, "format": { "type": "string" }, "reversed": { "type": "boolean", "description": "true where less is better: its least value stands at the top." }, "names": { "type": "array", "items": { "type": "string" }, "description": "The order of the names it holds, such as ratings, the first at the foot of its scale." } } }
                    ]
                  },
                  "description": "A profile's columns, in the order their scales stand: each of numbers, or of a few names such as a rating. The axis is then {\"values\": \"labels\"} and says nothing else."
                },
                "levels": {
                  "type": "array",
                  "minItems": 1,
                  "items": {
                    "anyOf": [
                      { "type": "string" },
                      { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" } } }
                    ]
                  },
                  "description": "The columns that hold what a part is in, outermost first and its own name last, such as [\"asset_class\", \"desk\", \"issuer\"]. Rows that have every name in common are added up into one part. A flow's are two or more, the columns each row runs through, first to last, in place of from and to, such as [\"region\", \"product\", \"desk\"]. A chart of parts or of flows has one series, and its axis is {\"values\": \"labels\"} and says nothing else."
                },
                "open": { "type": "string", "description": "A priceRange's open column, optional." },
                "high": { "type": "string", "description": "A priceRange's high column." },
                "low": { "type": "string", "description": "A priceRange's low column." },
                "close": { "type": "string", "description": "A priceRange's close column." },
                "volume": { "type": "string", "description": "A priceRange's volume column, optional." },
                "mergeTo": { "enum": ["minute", "fiveMinutes", "fifteenMinutes", "halfHour", "hour", "fourHours", "day", "week", "month", "quarter", "year"], "description": "A priceRange's candle period; else the finest that fits the width." },
                "label": { "type": "string", "description": "A column naming each point, for its tooltip." },
                "panel": { "type": "string", "description": "The panel it is drawn in; series naming the same panel share it." },
                "stack": { "type": "string", "description": "The stack of an amount or a level, for quantities that add up: a panel's series naming the same one stand on top of one another, amounts as bars and levels as areas, and their total is said under this name." },
                "share": { "type": "boolean", "description": "Whether a series of a stack is drawn as its share of the stack's total, on an axis from 0% to 100%: give it to every series of the stack. Leave it out where the total matters as well." },
                "mirrored": { "anyOf": [{ "type": "boolean" }, { "type": "array", "items": { "type": "string" }, "minItems": 1 }], "description": "On an amount, whether its bars run the other way from zero, so that a panel's two quantities stand back to back and each keeps its shape, as calls and puts by strike, bids and offers by price, or women and men by age, a population pyramid: true, or beside split a list of its values whose bars do, such as [\"Put\"]. Hand its values in as they are, never below zero for the picture's sake: every value is written as it is. Both sides share one axis of lengths, nothing is totalled between them, and that panel holds amounts alone, with no target and no reference line on its values." },
                "total": { "type": "string", "description": "A change's column of true and false, true where the row is a total the running value stands at, such as an opening or a closing value: y holds that total, and its bar is drawn from zero." },
                "sum": { "type": "string", "description": "On a labels axis, the name of a bar the chart adds after a change's last row for what its rows come to: name one instead of adding the rows up yourself." },
                "cumulative": {
                  "type": "string",
                  "description": "On an amount, the name of a line the chart adds on the other vertical axis, the share of the whole reached at each position, such as \"Cumulative share\": with the axis' order a Pareto chart, and as well over bins or months."
                },
                "indicators": {
                  "type": "array",
                  "minItems": 1,
                  "description": "On a level, an amount or a priceRange, what the chart computes along it, names and explains in its notes: ask for one here, never work its values out. The averages, bollingerBands and volumeWeightedPrice are drawn over the series, every other in a panel of its own named as it is, such as \"RSI 14\". None has a value before it has rows enough, so hand in the rows before those to be shown, and open the chart on the last of them with axis.shows.",
                  "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["kind"],
                    "properties": {
                      "kind": {
                        "enum": [
                          "simpleAverage",
                          "exponentialAverage",
                          "weightedAverage",
                          "triangularAverage",
                          "bollingerBands",
                          "rsi",
                          "macd",
                          "momentum",
                          "rateOfChange",
                          "stochastic",
                          "averageTrueRange",
                          "volumeWeightedPrice",
                          "onBalanceVolume",
                          "accumulationDistribution"
                        ],
                        "description": "What is computed. The last five read a priceRange's highs, lows and closes, and the last three its volume."
                      },
                      "periods": {
                        "type": "integer",
                        "minimum": 1,
                        "description": "Over how many rows: an average says it; else 20 for bollingerBands, 14 for rsi, stochastic and averageTrueRange, 10 for momentum and rateOfChange."
                      },
                      "width": {
                        "type": "number",
                        "exclusiveMinimum": 0,
                        "description": "The standard deviations bollingerBands reach on either side, 2 where left out."
                      },
                      "fast": { "type": "integer", "minimum": 2, "description": "macd's faster average, 12 where left out." },
                      "slow": { "type": "integer", "minimum": 2, "description": "macd's slower average, 26 where left out." },
                      "signal": { "type": "integer", "minimum": 1, "description": "The average drawn beside a macd, 9 where left out, or a stochastic, 3." },
                      "smoothed": {
                        "type": "integer",
                        "minimum": 1,
                        "description": "Over how many rows a stochastic is averaged, 3 where left out; 1 for a fast one."
                      },
                      "restarts": {
                        "enum": ["daily", "never"],
                        "description": "When a volumeWeightedPrice begins again: each day where left out, for rows within the day; never for rows of whole days."
                      }
                    }
                  }
                },
                "form": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["kind"],
                  "description": "On a priceRange or a level of prices over dates, another form the chart draws it in, made of its rows and explained in its notes: ask for one here, never make it yourself. Bricks and columns stand on a packed axis, one such series a chart, without indicators.",
                  "properties": {
                    "kind": {
                      "enum": ["heikinAshi", "renko", "pointAndFigure"],
                      "description": "heikinAshi: candles averaged with those before, to show a trend, of a priceRange with opens. renko: a brick for each whole box the closes move. pointAndFigure: columns of X for rises and O for falls."
                    },
                    "box": {
                      "type": "number",
                      "exclusiveMinimum": 0,
                      "description": "How much of the price a brick, an X or an O is; left out, a round number chosen from the data, which the answer says."
                    },
                    "reversal": {
                      "type": "integer",
                      "minimum": 2,
                      "maximum": 20,
                      "description": "How many boxes turn a pointAndFigure into a new column, 3 where left out."
                    },
                    "read": { "enum": ["highLow", "close"], "description": "What a pointAndFigure reads; a priceRange's highs and lows where left out." }
                  }
                },
                "depth": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["of"],
                  "description": "On a level, the side of an order book its rows are, for a chart of market depth: x is the column of prices, on an axis of numbers, and y of the quantities, in any order, several at one price or none. The chart adds them up from the best price outwards, writes the best prices and the spread in its notes and draws the middle. Give one series for the bids and one for the asks.",
                  "properties": {
                    "of": { "enum": ["bids", "asks"] },
                    "within": {
                      "type": "number",
                      "exclusiveMinimum": 0,
                      "exclusiveMaximum": 1,
                      "description": "How far from the best price a price may lie and be drawn, as a share of it: 0.02 for two percent, the same on both sides. The answer counts the prices left out."
                    },
                    "where": { "$ref": "#/$defs/where", "description": "The rows of this side, where one table holds both." }
                  }
                },
                "noRow": {
                  "enum": ["zero"],
                  "description": "\"zero\" where a part of a stack or of a split that has no row at a position had nothing there, as trades or positions held do: otherwise it is missing, and its stack has no total. Never where a value may be unknown."
                },
                "whiskers": {
                  "anyOf": [{ "enum": ["extremes"] }, { "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 }],
                  "description": "What the whiskers of a distribution's boxes reach: \"extremes\" for the lowest and the highest value, or two percentiles, such as [5, 95]. Left out, the last value within 1.5 times the box's length, and each value past it is a circle."
                },
                "outline": {
                  "anyOf": [
                    { "type": "boolean" },
                    {
                      "type": "object",
                      "properties": {
                        "bandwidth": {
                          "type": "number",
                          "exclusiveMinimum": 0,
                          "description": "How far a value counts to either side of itself, in the values' units; left out, each box has its own, by Silverman's rule."
                        },
                        "widths": {
                          "enum": ["each", "shared"],
                          "description": "each, the default: every outline as wide as there is room. shared: one width is one density in all of them."
                        }
                      },
                      "additionalProperties": false
                    }
                  ],
                  "description": "true draws a distribution as violins: about each box of ten values or more the outline of how densely its values lie, which shows two peaks where a box shows none."
                },
                "dots": {
                  "type": "boolean",
                  "description": "true draws every value of a distribution as a dot beside those as high: for up to some hundreds of rows a position. With outline too, the outline stands on one side of the box and the dots on the other."
                },
                "from": { "type": "string", "description": "A span's column of where it begins: the lower value, or the first of two that ends names. A flow's, of the name it comes from. A node's, where a row is an edge, of the one name it joins, or the one above; the axis is then {\"values\": \"labels\"} and says nothing else, as for every node." },
                "to": { "type": "string", "description": "A span's column of where it ends. A flow's, of the name it goes to: where that is another flow's from, the one goes on into the other. A node's, of the other name." },
                "under": { "type": "string", "description": "A node's column of the one above it: its name, or its key where key is given; blank for one at the top." },
                "detail": { "type": "string", "description": "A node's column of a second line under its name, such as a job title." },
                "text": { "type": "string", "description": "The column of what is written beside each edge of a node, such as the share owned, where the rows say the edges in under or in from and to." },
                "ends": {
                  "anyOf": [
                    {
                      "type": "array",
                      "items": { "type": "string" },
                      "minItems": 2,
                      "maxItems": 2
                    },
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["column", "values"],
                      "properties": {
                        "column": { "type": "string" },
                        "values": {
                          "type": "array",
                          "items": { "type": ["string", "boolean"] },
                          "minItems": 2,
                          "maxItems": 2
                        }
                      }
                    }
                  ],
                  "description": "What a span's two values are, for one quantity at two moments, or planned and actual: [\"2025\", \"2026\"] names from and to, which may then go either way. Where one column, y, holds both, a row each: {\"column\": \"year\", \"values\": [\"2025\", \"2026\"]} instead of from and to. Left out, a span is a range from the lower value to the higher."
                },
                "target": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["name"],
                  "description": "What each bar of an amount is read against at its own position, such as each desk's limit or budget: a line across the bar, and the answer says where it is passed. Read from column, or written in values where the user said the numbers and no table holds them. One value for every bar is a line of referenceLines instead.",
                  "properties": {
                    "name": { "type": "string", "description": "What it is, such as Limit or Budget." },
                    "column": { "type": "string", "description": "The column it is read from, of the series' own rows or of the table in data." },
                    "data": {
                      "type": "string",
                      "description": "The Data Handle of another table that holds it, a row a position, such as a table of limits by desk."
                    },
                    "x": { "type": "string", "description": "That table's column of the positions; left out, it is named as the series' x." },
                    "values": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": ["at", "value"],
                        "properties": {
                          "at": { "type": ["string", "number"], "description": "The position: a name on the axis, a date or a number." },
                          "value": { "type": "number" }
                        }
                      },
                      "description": "Its value at each position the user gave one for, which the chart says was written and not read."
                    }
                  }
                },
                "axis": { "enum": ["left", "right"], "description": "The vertical axis it reads on." },
                "fromZero": { "type": "boolean", "description": "Whether its axis reaches zero; false for a rate or a volatility." },
                "step": { "enum": ["preceding", "following"], "description": "Which interval a step's point stands for." },
                "held": {
                  "enum": ["following", "preceding"],
                  "description": "On a level that changes at once and stays as it is in between, such as a policy rate, a limit or an inventory: following where each row's value holds until the next, preceding where it holds since the one before. It is drawn as stairs. Leave it out for one that was only looked at now and then, such as a price."
                },
                "colour": { "$ref": "#/$defs/colour" },
                "size": { "$ref": "#/$defs/size" },
                "key": { "type": "string", "description": "An observation's or a node's column of keys, which its edges name; a node without one is known by its name, which no other may share." },
                "edges": { "$ref": "#/$defs/edges" },
                "tooltip": {
                  "type": "array",
                  "items": { "type": "string" },
                  "description": "An observation's columns its tooltip says beside its values, such as a node's probability; no other column is said."
                },
                "interval": {
                  "$ref": "#/$defs/interval",
                  "description": "A level's or an observation's vertical interval: a lower and an upper bound a row, read from columns, never computed."
                },
                "xInterval": { "$ref": "#/$defs/interval", "description": "An observation's horizontal interval, its bounds in the units across." },
                "format": {
                  "type": "string",
                  "description": "An Excel number format code its values and its vertical axis are written by, such as 0.0% for shares held as 0.85; without one they are plain numbers."
                },
                "split": {
                  "type": "string",
                  "description": "A column whose values each become a series, such as desk in a table of date, desk and pnl: a line or a bar a desk, named and coloured by it, at most 50. Needed wherever rows share an x; not beside edges, colour or size. A flow's gives its bands their colours, such as by the kind of each row; without it they take those of the first of its levels. A node's colours its names, such as by office."
                },
                "line": { "enum": ["solid", "dashed", "dotted", "dashDotted"], "description": "The line's pattern, such as dashed for a plan; by default solid." },
                "marker": { "enum": ["circle", "square", "diamond", "triangle"], "description": "The markers' shape; by default a circle." },
                "colourAs": { "type": "string", "description": "The id of another series, whose colour this one takes, such as a plan dashed in its actual's colour. Never a colour's name." },
                "forecast": { "$ref": "#/$defs/forecast" },
                "pointLabels": { "$ref": "#/$defs/pointLabels" }
              }
            },
            "interval": {
              "type": "object",
              "additionalProperties": false,
              "required": ["lower", "upper", "meaning"],
              "properties": {
                "lower": { "type": "string", "description": "The column of each row's lower bound." },
                "upper": { "type": "string", "description": "The column of each row's upper bound." },
                "meaning": {
                  "type": "string",
                  "description": "What the bounds are, such as 95% CI, ±1σ or Bid–Ask; said in the legend and the tooltip."
                },
                "style": {
                  "enum": ["whiskers", "band"],
                  "description": "Whiskers at each point, or a level's band joining neighbours; by default whiskers."
                }
              }
            },
            "forecast": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "values"],
              "description": "The rows of a level, a rateOverInterval, an amountPerPeriod, an amount or a change that are expected and not measured: its line changes its pattern there, its bars are paler, and the chart says so. One series holds both, never two.",
              "properties": {
                "column": { "type": "string", "description": "The column that says which rows they are, such as scenario." },
                "values": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "type": ["string", "boolean"] },
                  "description": "Its values that mark such a row, such as [\"Forecast\"] or [true]."
                },
                "meaning": { "type": "string", "description": "What those rows are, such as Estimate; by default the column's own text, else Forecast." }
              }
            },
            "pointLabels": {
              "type": "object",
              "additionalProperties": false,
              "required": ["at"],
              "description": "Values written on the chart at a series' points or bars, to be read without a pointer: the last and the highest of a line, or all of a dozen points or bars. One that would lie over another is left out, and the chart says so.",
              "properties": {
                "at": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "enum": ["first", "last", "highest", "lowest", "all"] },
                  "description": "The points that carry one, such as [\"last\", \"highest\"]; all where they are few. An observation has no first or last, a priceRange no all."
                },
                "text": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "enum": ["series", "name", "value"] },
                  "description": "What each says, by default its value; name is the point's label column, or its position."
                }
              }
            },
            "referenceLine": {
              "type": "object",
              "additionalProperties": false,
              "required": ["name"],
              "description": "A line at one value, or a band between two or open on one side. The axis reaches it, and the chart writes the value after its name.",
              "properties": {
                "name": { "type": "string", "description": "What it is, without its value: Limit, Target, Quarter 3." },
                "at": {
                  "anyOf": [
                    { "$ref": "#/$defs/lineValue" },
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "minProperties": 1,
                      "maxProperties": 1,
                      "description": "The mean or the median of the level, the amount or the observation of this id.",
                      "properties": {
                        "mean": { "type": "string" },
                        "median": { "type": "string" }
                      }
                    }
                  ]
                },
                "from": { "$ref": "#/$defs/lineValue", "description": "A band's lower end; left out, it is open there." },
                "to": { "$ref": "#/$defs/lineValue" },
                "axis": { "enum": ["left", "right", "positions"], "description": "By default left; positions for a date, a category or an x." },
                "panel": { "type": "string", "description": "The panel it is drawn in; on positions, every one by default." },
                "tone": { "enum": ["negative", "positive"], "description": "negative for a limit not to pass, positive for a target." },
                "reach": { "type": "boolean", "description": "false to leave the axis where the series put it; a line past its end is said, not drawn." }
              }
            },
            "lineValue": {
              "description": "Read from its column where a table holds it; a number only where none does, such as a limit the user said, which the chart then says was written. On positions a date as \"2026-07-01\" or \"2026-07-01 09:30\", or a category's name.",
              "anyOf": [
                { "type": ["number", "string"] },
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["data", "column"],
                  "properties": {
                    "data": { "type": "string", "description": "The Data Handle of its table." },
                    "column": { "type": "string" },
                    "where": {
                      "$ref": "#/$defs/where",
                      "description": "The rows meant, which hold one value, such as one desk's."
                    }
                  }
                }
              ]
            },
            "eventMark": {
              "description": "The events of a table, one a row, or one the spec writes, which the chart then says was written.",
              "anyOf": [
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["data", "x", "label"],
                  "properties": {
                    "data": { "type": "string", "description": "The Data Handle of the table of events." },
                    "x": { "type": "string", "description": "The column of their dates, categories or positions." },
                    "label": { "type": "string", "description": "The column that says what happened, in a few words." },
                    "text": { "type": "string", "description": "A column with the sentence behind it, read under the pointer." },
                    "where": { "$ref": "#/$defs/where" },
                    "series": { "type": "string", "description": "The id of the series whose points or bars they are about; left out, they are about no figure." },
                    "tone": { "enum": ["negative", "positive"] }
                  }
                },
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["at", "name"],
                  "description": "Only for what no table holds, such as what the user said.",
                  "properties": {
                    "at": { "type": ["number", "string"], "description": "A date as \"2026-07-01\" or \"2026-07-01 09:30\", a category's name, or a number." },
                    "name": { "type": "string", "description": "What happened, in a few words: Rate cut, Limit raised." },
                    "text": { "type": "string", "description": "The sentence behind it, read under the pointer." },
                    "series": { "type": "string", "description": "The id of the series whose point or bar it is about." },
                    "tone": { "enum": ["negative", "positive"] }
                  }
                }
              ]
            },
            "where": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "equals"],
              "description": "The rows meant, by what a column holds; every row by default.",
              "properties": {
                "column": { "type": "string" },
                "equals": { "type": ["string", "boolean"], "description": "A number or a date as its text." }
              }
            },
            "edges": {
              "type": "object",
              "additionalProperties": false,
              "required": ["data", "from", "to"],
              "description": "An observation's edges, from a table of its own: each a line between two nodes, which stand where their points do. Or a node's, which the chart places.",
              "properties": {
                "data": { "type": "string", "description": "The Data Handle of the edges' table." },
                "from": { "type": "string", "description": "Its column of the keys edges start at." },
                "to": { "type": "string", "description": "Its column of the keys edges end at." },
                "text": { "type": "string", "description": "Its column of what is written beside each, for a node's edges alone." }
              }
            },
            "colour": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "scale"],
              "description": "An observation's, a profile's or a part's colour read from a column, in bands; its colour bar is always drawn. Never a colour value.",
              "properties": {
                "column": { "type": "string", "description": "The column of one value a point." },
                "scale": {
                  "enum": ["sequential", "diverging"],
                  "description": "sequential from the lowest to the highest; diverging from a centre."
                },
                "centre": { "type": "number", "description": "A diverging scale's value that means nothing, such as 0 for a P&L or 1 for a ratio." },
                "title": { "type": "string", "description": "What the values are; by default the column's name." },
                "adds": { "type": "boolean", "description": "A part's alone: true where the column's values add up as its size does, such as a P&L, and several rows are one part." }
              }
            },
            "size": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column"],
              "description": "An observation's size read from a column, its area in proportion to the value; its key is always drawn.",
              "properties": {
                "column": { "type": "string", "description": "The column of one value a point, never negative." },
                "title": { "type": "string", "description": "What the values are; by default the column's name." }
              }
            },
            "pivotLayout": {
              "type": "object",
              "additionalProperties": false,
              "required": ["version"],
              "description": "A pivot layout, its fields named by the input's columns. Every member left out takes Excel's default.",
              "properties": {
                "version": { "enum": [1, 2, 3, 4, 5, 6, 7, 8], "description": "8 with conditionalFormats; else 7 with a customAggregation; else 6 with emptyCells or a showItemsWithNoData; else 5 with multipleFilters or a dateFilter; else 4 with groups; else 3 with a valuesPosition; else 2 where a field has a labelFilter or a valueFilter; else 1." },
                "form": { "enum": ["compact", "outline", "tabular"], "description": "How row labels are set out; by default compact." },
                "valuesAxis": { "enum": ["columns", "rows"], "description": "Where two or more values stand; by default across the columns." },
                "valuesPosition": { "type": "integer", "minimum": 0, "description": "How many of the valuesAxis' fields the values stand under: 0 divides the whole report into one block for each value. By default all of them, so the values stand side by side under each item." },
                "subtotalsAtTop": { "type": "boolean" },
                "grandTotalRow": { "type": "boolean" },
                "grandTotalColumn": { "type": "boolean" },
                "repeatItemLabels": { "type": "boolean" },
                "multipleFilters": { "const": true, "description": "Lets a field carry several of hiddenItems, labelFilter, dateFilter and valueFilter at once, such as last month and the top 10; without it a field carries one of them." },
                "emptyCells": { "type": "string", "description": "What a cell with no value shows, such as 0 or -, as text; by default nothing." },
                "filters": {
                  "type": "array",
                  "items": { "$ref": "#/$defs/pivotField" },
                  "description": "Fields that narrow the whole report, by the items they hide."
                },
                "rows": { "type": "array", "items": { "$ref": "#/$defs/pivotField" }, "description": "Fields down the rows, outermost first." },
                "columns": {
                  "type": "array",
                  "items": { "$ref": "#/$defs/pivotField" },
                  "description": "Fields across the columns, outermost first."
                },
                "values": { "type": "array", "items": { "$ref": "#/$defs/pivotValue" } },
                "groups": {
                  "type": "array",
                  "items": { "$ref": "#/$defs/pivotGroup" },
                  "description": "Excel's Group…: a number column in ranges, or a date column by year, quarter, month and so on. A field placed under a group's name has the groups for its items."
                }
              }
            },
            "pivotGroup": {
              "type": "object",
              "additionalProperties": false,
              "required": ["name", "field", "kind"],
              "description": "A date column in two units is two groups with the same start and end: the smallest under the column's own name, each larger one under a name such as Years (date).",
              "properties": {
                "name": { "type": "string", "description": "What rows, columns and filters place it by; the column's own name puts its groups in its place." },
                "field": { "type": "string", "description": "The input column it groups." },
                "kind": { "enum": ["range", "date"], "description": "range for a column of numbers, date for a column of dates." },
                "width": { "type": "number", "exclusiveMinimum": 0, "description": "How wide a range is; range alone, and required there." },
                "unit": { "enum": ["year", "quarter", "month", "day", "hour", "minute", "second"], "description": "The unit; date alone, and required there." },
                "days": { "type": "integer", "minimum": 1, "maximum": 32767, "description": "How many days a group holds, 7 for weeks; for the unit day alone." },
                "start": {
                  "anyOf": [{ "type": "number" }, { "type": "string" }],
                  "description": "Where the first group starts, a number or a date such as 2026-01-01; what is before it is one item. By default no start."
                },
                "end": {
                  "anyOf": [{ "type": "number" }, { "type": "string" }],
                  "description": "Where the last group ends, itself in it; what is after it is one item. By default no end."
                }
              }
            },
            "pivotField": {
              "type": "object",
              "additionalProperties": false,
              "required": ["field"],
              "properties": {
                "field": { "type": "string", "description": "The input column it groups by." },
                "sort": {
                  "type": "object",
                  "additionalProperties": false,
                  "properties": {
                    "direction": { "enum": ["ascending", "descending"] },
                    "byValue": {
                      "type": "integer",
                      "minimum": 0,
                      "description": "Sorts by this value field, counted from 0 in values; without it, by the labels."
                    }
                  }
                },
                "subtotals": { "type": "boolean", "description": "By default true." },
                "collapsed": { "type": "boolean", "description": "Its items shown closed; by default false." },
                "hiddenItems": { "type": "array", "items": { "$ref": "#/$defs/pivotItem" }, "description": "Items left out of the report." },
                "slicer": { "enum": ["buttons", "years", "quarters", "months", "days"], "description": "Draws the field's filter above the report for the reader to press: 'buttons', one for each item, or, on a field of dates, a timeline of its years, quarters, months or days. The figures are the same without it." },
                "showItemsWithNoData": { "type": "boolean", "description": "Every item of the field under each parent, those with no data too, such as months without a sale; by default false." },
                "labelFilter": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["comparison", "value"],
                  "description": "Keeps the items whose labels compare so; the layout is then at least version 2.",
                  "properties": {
                    "comparison": {
                      "enum": [
                        "equals",
                        "doesNotEqual",
                        "beginsWith",
                        "doesNotBeginWith",
                        "endsWith",
                        "doesNotEndWith",
                        "contains",
                        "doesNotContain",
                        "greaterThan",
                        "greaterThanOrEqual",
                        "lessThan",
                        "lessThanOrEqual",
                        "between",
                        "notBetween"
                      ]
                    },
                    "value": { "type": "string" },
                    "value2": { "type": "string", "description": "The second operand of between and notBetween alone." }
                  }
                },
                "dateFilter": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["comparison"],
                  "description": "Keeps the days of a date column that is in no groups, in filters, rows or columns; a period such as lastMonth is told from the day the board is read. The layout is then version 5.",
                  "properties": {
                    "comparison": {
                      "enum": [
                        "equals",
                        "doesNotEqual",
                        "before",
                        "beforeOrEqual",
                        "after",
                        "afterOrEqual",
                        "between",
                        "notBetween",
                        "tomorrow",
                        "today",
                        "yesterday",
                        "nextWeek",
                        "thisWeek",
                        "lastWeek",
                        "nextMonth",
                        "thisMonth",
                        "lastMonth",
                        "nextQuarter",
                        "thisQuarter",
                        "lastQuarter",
                        "nextYear",
                        "thisYear",
                        "lastYear",
                        "yearToDate",
                        "quarter1",
                        "quarter2",
                        "quarter3",
                        "quarter4",
                        "january",
                        "february",
                        "march",
                        "april",
                        "may",
                        "june",
                        "july",
                        "august",
                        "september",
                        "october",
                        "november",
                        "december"
                      ]
                    },
                    "value": { "type": "string", "description": "A day, yyyy-MM-dd: from equals to notBetween alone, and required there." },
                    "value2": { "type": "string", "description": "The last day of between and notBetween alone, yyyy-MM-dd." }
                  }
                },
                "valueFilter": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["value", "comparison", "operand"],
                  "description": "Keeps the items whose figure of a value field compares so, or Top 10's top or bottom, judged after the field's other filters; the layout is then at least version 2.",
                  "properties": {
                    "value": { "type": "integer", "minimum": 0, "description": "The value field, counted from 0 in values." },
                    "comparison": {
                      "enum": [
                        "equals",
                        "doesNotEqual",
                        "greaterThan",
                        "greaterThanOrEqual",
                        "lessThan",
                        "lessThanOrEqual",
                        "between",
                        "notBetween",
                        "top",
                        "bottom"
                      ]
                    },
                    "operand": { "type": "number", "description": "The figure compared with; for top and bottom, how many." },
                    "operand2": { "type": "number", "description": "The second operand of between and notBetween alone." },
                    "basis": { "enum": ["items", "percent", "sum"], "description": "What top and bottom count, which they need." }
                  }
                }
              }
            },
            "pivotItem": {
              "type": "object",
              "additionalProperties": false,
              "required": ["kind"],
              "description": "One item: its kind and its value as invariant text, a date as yyyy-MM-ddTHH:mm:ss; (blank) has no value.",
              "properties": { "kind": { "enum": ["number", "date", "text", "boolean", "error", "blank"] }, "value": { "type": "string" } }
            },
            "pivotPlace": {
              "type": "object",
              "additionalProperties": false,
              "required": ["at"],
              "description": "A place among a rule's figures: the lowest, the highest, a number, that many percent of the way between them, or a percentile. The last three need value.",
              "properties": { "at": { "enum": ["min", "max", "number", "percent", "percentile"] }, "value": { "type": "number" } }
            },
            "pivotValue": {
              "type": "object",
              "additionalProperties": false,
              "required": ["field"],
              "properties": {
                "field": { "type": "string", "description": "The input column it summarises." },
                "aggregation": {
                  "enum": ["sum", "count", "average", "max", "min", "product", "countNumbers", "stdDev", "stdDevp", "var", "varp", "distinctCount", "median"],
                  "description": "By default sum. distinctCount counts each different value once; median is the middle number."
                },
                "customAggregation": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["name", "expression"],
                  "description": "In place of aggregation, a ratio or other arithmetic over aggregations, computed again for every cell and total from its own rows; the layout is then version 7. A weighted average is {\"divide\":[{\"sum\":\"amount\"},{\"sum\":\"units\"}]}.",
                  "properties": {
                    "name": { "type": "string", "description": "What it is called, such as Average price; also its header unless caption says another." },
                    "expression": { "type": ["number", "string", "object"], "description": "A number; an aggregation's name, such as \"max\", of this value field's own field; {\"sum\":\"units\"}, one of a named input column; or {op:[...]}, op one of add, subtract, multiply, divide, power, largest and smallest, or {op:expression}, op one of abs, sqrt, ln and exp. At most 32 levels deep." }
                  }
                },
                "conditionalFormats": {
                  "type": "array",
                  "description": "Rules that give a figure a look by what it is, the first that sets a part of the look winning; the layout is then version 8. A rule is over the cells under no total unless cells is all. Its kind says which other members it takes. cell: comparison, operand, operand2 and look. top: count, percent, bottom and look. average: below, orEqual and look. error: look. colourScale: points. dataBar: colour, negativeColour, gradient, min, max and showsValue. iconSet: set, steps, reversed and showsValue.",
                  "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["kind"],
                    "properties": {
                      "kind": { "enum": ["cell", "top", "average", "error", "colourScale", "dataBar", "iconSet"] },
                      "cells": { "enum": ["items", "all"], "description": "all for the subtotals and grand totals too; by default items." },
                      "look": {
                        "type": "object",
                        "additionalProperties": false,
                        "description": "What the rule sets, one part at least; a colour is #RRGGBB. Good is fill #C6EFCE with fontColour #006100, bad is fill #FFC7CE with fontColour #9C0006.",
                        "properties": { "fontColour": { "type": "string" }, "fill": { "type": "string" }, "bold": { "type": "boolean" }, "italic": { "type": "boolean" }, "underline": { "type": "boolean" }, "strikethrough": { "type": "boolean" } }
                      },
                      "comparison": { "enum": ["equals", "doesNotEqual", "greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual", "between", "notBetween"] },
                      "operand": { "type": "number", "description": "The number a figure is compared with; under a percentage showValuesAs, 0.5 is 50%." },
                      "operand2": { "type": "number", "description": "The second number of between and notBetween alone." },
                      "count": { "type": "integer", "description": "How many figures, 1 to 1000, or what percent of them, 1 to 100." },
                      "percent": { "type": "boolean", "description": "Whether count is a percent; by default false." },
                      "bottom": { "type": "boolean", "description": "The lowest figures instead of the highest." },
                      "below": { "type": "boolean", "description": "Below the average instead of above it." },
                      "orEqual": { "type": "boolean", "description": "Whether a figure equal to the average is taken too." },
                      "points": {
                        "type": "array",
                        "minItems": 2,
                        "maxItems": 3,
                        "description": "The colours of the lowest place, of a middle one if there are three, and of the highest; min stands first only, max last only.",
                        "items": { "type": "object", "additionalProperties": false, "required": ["at", "colour"], "properties": { "at": { "enum": ["min", "max", "number", "percent", "percentile"] }, "value": { "type": "number" }, "colour": { "type": "string", "description": "#RRGGBB." } } }
                      },
                      "colour": { "type": "string", "description": "The bar's colour, #RRGGBB." },
                      "negativeColour": { "type": "string", "description": "A negative figure's bar's colour; by default colour." },
                      "gradient": { "type": "boolean", "description": "Whether the bar fades towards its tip; by default true." },
                      "min": { "$ref": "#/$defs/pivotPlace", "description": "What the shortest bar stands for; by default the lowest figure or 0, whichever is lower." },
                      "max": { "$ref": "#/$defs/pivotPlace", "description": "What the longest bar stands for; by default the highest figure or 0, whichever is higher." },
                      "set": { "enum": ["3Arrows", "3ArrowsGray", "3Flags", "3TrafficLights1", "3TrafficLights2", "3Signs", "3Symbols", "3Symbols2", "3Stars", "3Triangles", "4Arrows", "4ArrowsGray", "4RedToBlack", "4Rating", "4TrafficLights", "5Arrows", "5ArrowsGray", "5Rating", "5Quarters", "5Boxes"], "description": "The icons, the first digit saying how many." },
                      "steps": {
                        "type": "array",
                        "description": "Where each icon after the lowest begins, one fewer than the icons; by default equal parts of 100 percent.",
                        "items": { "type": "object", "additionalProperties": false, "required": ["at", "value"], "properties": { "at": { "enum": ["number", "percent", "percentile"] }, "value": { "type": "number" }, "orEqual": { "type": "boolean", "description": "false where the icon begins only above value." } } }
                      },
                      "reversed": { "type": "boolean", "description": "Whether the highest figures take the set's first icon." },
                      "showsValue": { "type": "boolean", "description": "false for the bar or the icon without the figure." }
                    }
                  }
                },
                "caption": { "type": "string", "description": "Its header, never a column's name; by default Excel's, such as Sum of pnl." },
                "showValuesAs": {
                  "enum": [
                    "noCalculation", "percentOfGrandTotal", "percentOfColumnTotal", "percentOfRowTotal",
                    "percentOf", "percentOfParentRowTotal", "percentOfParentColumnTotal", "percentOfParentTotal",
                    "differenceFrom", "percentDifferenceFrom", "runningTotalIn", "percentRunningTotalIn",
                    "rankSmallestToLargest", "rankLargestToSmallest", "index"
                  ],
                  "description": "What each figure is shown as; percentOf, percentOfParentTotal, differenceFrom, percentDifferenceFrom, runningTotalIn, percentRunningTotalIn and the two ranks need baseField."
                },
                "baseField": {
                  "type": "string",
                  "description": "The input column showValuesAs is calculated along, one in rows or columns; only for a showValuesAs that needs it."
                },
                "baseItem": {
                  "description": "What percentOf, differenceFrom and percentDifferenceFrom compare with, and only for them: previous, next, or one item of baseField.",
                  "anyOf": [{ "enum": ["previous", "next"] }, { "$ref": "#/$defs/pivotItem" }]
                },
                "numberFormat": { "type": "string", "description": "An Excel format code." }
              }
            }
          }
        }
        """;
}
