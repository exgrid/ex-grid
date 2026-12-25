using ExGrid.Data;

namespace ExBoard.Tests;

/// <summary>A Board Input's Entered Columns (ADR-0806), bound with what the user filled in: what the shared cases of
/// <c>tests/cases/board/entered-*.json</c> cannot reach. The typing is the Script Core's alone, whose tests are
/// <c>packages/board/test/entered-columns.test.ts</c>.</summary>
public sealed class EnteredColumnTests
{
    private const string Board = """
        {"version": 1, "inputs": {"breaks": {"columns": [{"name": "id", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "amount", "type": "decimal"}],
            "key": ["id"], "entered": [{"name": "decision", "type": "text", "choices": ["Approve", "Reject"]},
                {"name": "agreed", "type": "decimal", "startsAs": "amount"}, {"name": "due", "type": "date"}, {"name": "ok", "type": "boolean"}],
            "computed": [{"name": "change", "formula": "=[@agreed]-[@amount]"}]}},
         "views": [{"id": "blotter", "grid": {"data": "breaks", "columns": [{"column": "id"}, {"column": "decision"}, {"column": "agreed", "format": "#,##0.00"},
            {"column": "change", "format": "#,##0.00"}]}},
            {"id": "total", "figure": {"data": "breaks", "column": "agreed", "format": "#,##0.00"}}],
         "layout": [{"views": ["blotter", "total"]}], "outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send"}}}
        """;

    private const string Diff = """
        {"version": 1, "views": {}, "inputs": {"breaks": {"key": ["id"], "kinds": {"id": "text", "decision": "text", "agreed": "decimal"},
            "rows": [{"key": ["B-3"], "values": {"decision": "Reject"}}, {"key": ["b-1"], "values": {"agreed": 90}}, {"key": ["B-7"], "values": {"decision": "Approve"}}]}}}
        """;

    private sealed record Break(string Id, string Desk, decimal Amount);

    private static Snapshot Rows(BoardReading board) => board.Input("breaks")!.FromJson("""
        [{"id": "B-1", "desk": "Rates", "amount": 100}, {"id": "B-2", "desk": "FX", "amount": 200}, {"id": "B-3", "desk": "FX", "amount": 300}]
        """);

    private static object?[] Column(Snapshot snapshot, string name) => [.. snapshot.Rows.Select(row => snapshot.ValueAt(row, snapshot[name]))];

    private static object?[] Shown(BoundBoard board, string column) =>
        [.. ((BoundGridView)board["blotter"]).Source.Window.Select(row => row.Page.ValueAt(row.At, row.Page[column]))];

    private static BoundBoard Bind(BoardReading board, Snapshot data, string? diff) =>
        BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["breaks"] = data }, diff: diff is null ? null : BoardDiff.Read(diff));

    [Fact] // ADR-0806: every view reads the data with what the user filled in, kept by its row's key, and an entry for a row that is gone is dropped and counted
    public void ADR0806_every_view_reads_what_the_user_filled_in()
    {
        var reading = BoardSpec.Read(Board);
        var data = Rows(reading);

        var bound = Bind(reading, data, Diff);

        Assert.Equal([null, null, "Reject"], Shown(bound, "decision"));
        Assert.Equal([90m, 200m, 300m], Shown(bound, "agreed"));
        Assert.Equal([-10m, 0m, 0m], Shown(bound, "change"));
        Assert.Equal("590.00", ((BoundFigureView)bound["total"]).Shown!.Text);
        Assert.Equal([0, 2], bound.EnteredRows("breaks"));
        Assert.Equal(["inputs.breaks: 1 row the user filled in is no longer in the data."], bound.Dropped);
        Assert.Equal(["id", "desk", "amount"], bound.Data["breaks"].Columns.Select(c => c.Name));
    }

    [Fact] // ADR-0806: an output of what is filled in hands on every such row in the data's order, and gives a workflow its own rows with the columns after them
    public void ADR0806_an_output_hands_on_every_row_filled_in()
    {
        var reading = BoardSpec.Read(Board);
        var data = Rows(reading);
        Assert.False(Bind(reading, data, null).CanConfirm("decisions"));
        Assert.Null(Bind(reading, data, null).Confirm("decisions"));

        var output = Bind(reading, data, Diff).Confirm("decisions")!;

        Assert.Equal("""
            {"output":"decisions","input":"breaks","version":0,"on":["id","decision","agreed","due","ok"],"entered":["decision","agreed","due","ok"],"values":[["B-1",null,90,null,null],["B-3","Reject",300,null,null]]}
            """, output.ToJson());
        var taken = output.Take(data);
        Assert.Equal(["id", "desk", "amount", "decision", "agreed", "due", "ok"], taken.Columns.Select(c => c.Name));
        Assert.Equal(["Rates", "FX"], Column(taken, "desk"));
        Assert.Equal([null, "Reject"], Column(taken, "decision"));
        Assert.Equal([90m, 300m], Column(taken, "agreed"));
    }

    [Fact] // ADR-0806: what the user filled in is read over rows a Change Batch moved, each by its key
    public void ADR0806_what_was_filled_in_follows_its_row_through_a_change_batch()
    {
        var reading = BoardSpec.Read(Board);
        var builder = new SnapshotBuilder<Break>().Text("id", b => b.Id).Text("desk", b => b.Desk).Decimal("amount", b => b.Amount).Key("id");
        var changed = builder.Build([new("B-1", "Rates", 100m), new("B-2", "FX", 200m), new("B-3", "FX", 300m)])
            .Apply(builder.Batch(added: [new("B-0", "EQ", 1m), new("B-7", "EQ", 7m)], changed: [], removedKeys: ["B-1"])).After;

        var bound = Bind(reading, changed, Diff);

        Assert.Equal(4, Shown(bound, "decision").Length);
        var ids = Shown(bound, "id");
        Assert.Equal("Reject", Shown(bound, "decision")[Array.IndexOf(ids, "B-3")]);
        Assert.Equal("Approve", Shown(bound, "decision")[Array.IndexOf(ids, "B-7")]);
        Assert.Equal(7m, Shown(bound, "agreed")[Array.IndexOf(ids, "B-7")]);
        Assert.Equal(["inputs.breaks: 1 row the user filled in is no longer in the data."], bound.Dropped);
    }
}
