namespace ExGrid.Docs.Examples.Board;

using System.Globalization;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grid has columns the user fills in: a decision, the amount agreed and a note,
/// kept beside the data by each break's id; a pivot follows, and every row filled in is handed on.</summary>
public static class EntryBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Breaks to settle",
          "inputs": {"breaks": {"columns": [
              {"name": "breakId", "type": "text"}, {"name": "desk", "type": "text"},
              {"name": "raised", "type": "date"}, {"name": "amount", "type": "decimal"}],
            "key": ["breakId"],
            "entered": [
              {"name": "decision", "type": "text", "choices": ["Approve", "Reject", "Ask"]},
              {"name": "agreed", "type": "decimal", "startsAs": "amount"},
              {"name": "note", "type": "text"}],
            "computed": [{"name": "change", "formula": "=[@agreed]-[@amount]"}]}},
          "views": [
            {"id": "blotter", "title": "Breaks", "grid": {"data": "breaks",
              "columns": [{"column": "breakId", "header": "Break", "width": 80}, {"column": "desk", "header": "Desk", "width": 80},
                          {"column": "raised", "header": "Raised", "width": 130, "format": "yyyy-mm-dd"},
                          {"column": "amount", "header": "Amount", "width": 110, "format": "#,##0.00", "tone": "sign"},
                          {"column": "decision", "header": "Decision", "width": 130},
                          {"column": "agreed", "header": "Agreed", "width": 110, "format": "#,##0.00", "tone": "sign"},
                          {"column": "change", "header": "Change", "width": 100, "format": "#,##0.00"},
                          {"column": "note", "header": "Note", "width": 200}]}},
            {"id": "decided", "title": "By decision", "pivot": {"data": "breaks", "layout": {"version": 1,
              "rows": [{"field": "decision"}],
              "values": [{"field": "breakId", "caption": "Breaks", "aggregation": "count"},
                         {"field": "agreed", "caption": "Total agreed", "aggregation": "sum", "numberFormat": "#,##0.00"}]}}}],
          "layout": [{"views": ["blotter"], "height": 300}, {"views": ["decided"], "height": 190}],
          "outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send decisions"}}},
         "data": {"breaks": "h-41c7"}}
        """;

    // The table behind the handle: ten breaks, each value worked out from the break's number.
    private static readonly Snapshot Breaks = Build();

    private static Snapshot Build()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        var builder = new SnapshotColumnsBuilder();
        var (id, desk) = (builder.Text("breakId"), builder.Text("desk"));
        var (raised, amount) = (builder.Date("raised"), builder.Decimal("amount"));
        for (var i = 0; i < 10; i++)
        {
            id.Append(string.Create(CultureInfo.InvariantCulture, $"B-{101 + i}"));
            desk.Append(desks[i % 3]);
            raised.Append(new DateTime(2026, 12, 1 + i));
            amount.Append((i * 7_919 % 9_001) - 4_200 + 0.5m);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, the columns the user fills in among them, then its
    /// key figures; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-41c7" ? Breaks : null);
}
