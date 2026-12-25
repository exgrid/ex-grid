using Bunit;
using ExGrid.Data;
using ExGrid.Selection;

namespace ExBoard.Tests;

public sealed class BoardOutputTests : BunitContext
{
    private const string Views = """
        "views": [
          {"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "id"}, {"column": "desk"}, {"column": "pnl", "format": "#,##0"}]}},
          {"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}],
        "layout": [{"views": ["blotter", "byDesk"]}]
        """;

    private static string Board(string outputs) => $$$"""
        {"version": 1,
         "inputs": {"trades": {"columns": [{"name": "id", "type": "text"}, {"name": "desk", "type": "text"},
                                           {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
         {{{Views}}}, "outputs": {{{{outputs}}}}}
        """;

    private const string Chosen = """
        "chosen": {"from": "blotter", "on": ["id", "day"], "confirm": "Book these trades"}
        """;

    private static Snapshot Trades(BoardReading board) => board.Input("trades")!.FromJson("""
        [{"id": "T-1", "desk": "Rates", "pnl": 100, "day": "2026-10-19"},
         {"id": "T-2", "desk": "FX", "pnl": -50.5, "day": "2026-10-20"},
         {"id": "T-3", "desk": "Rates", "pnl": 75, "day": null}]
        """);

    [Fact] // ADR-0340 Q6: a selection raises nothing; a confirm hands on its values with the version
    public void A_confirm_hands_on_the_selected_values_and_their_version()
    {
        var reading = BoardSpec.Read(Board(Chosen));
        var board = BoundBoard.Bind(reading, new Dictionary<string, Snapshot> { ["trades"] = Trades(reading) });

        Assert.False(board.CanConfirm("chosen"));
        Assert.Null(board.Confirm("chosen"));
        board.Select("blotter", SelectedCells.InColumn(1, 0, 2));
        Assert.True(board.CanConfirm("chosen"));

        var output = board.Confirm("chosen")!;
        Assert.Equal(("chosen", "trades", 0L), (output.Name, output.Input, output.SourceVersion));
        Assert.Equal("""{"output":"chosen","input":"trades","version":0,"on":["id","day"],"values":[["T-1","2026-10-19"],["T-3",null]]}""", output.ToJson());

        board.Select("blotter", GridSelection.Empty);
        Assert.False(board.CanConfirm("chosen"));
        Assert.Throws<ArgumentException>(() => board.Confirm("booked"));
    }

    [Fact] // ADR-0340 Q6 / spine rule 6: the rows handed on are taken against the version they were chosen in
    public void An_output_takes_its_rows_only_from_the_version_it_was_taken_against()
    {
        var reading = BoardSpec.Read(Board(Chosen));
        var trades = Trades(reading);
        var board = BoundBoard.Bind(reading, new Dictionary<string, Snapshot> { ["trades"] = trades });
        board.Select("blotter", SelectedCells.InColumn(1, 1));
        var output = board.Confirm("chosen")!;

        var taken = output.Take(trades);
        Assert.Equal(1, taken.RowCount);
        Assert.Equal(-50.5m, taken.ValueAt(taken.Rows[0], taken["pnl"]));

        Snapshot Other(long version, bool dayAsText = false)
        {
            var builder = new SnapshotColumnsBuilder { Version = version };
            builder.Text("id").Append("T-2");
            if (dayAsText)
                builder.Text("day").Append("2026-10-20");
            else
                builder.Date("day").Append(new DateOnly(2026, 10, 20));
            return builder.Build();
        }
        var refused = Assert.Throws<BoardRefusedException>(() => output.Take(Other(1)));
        Assert.Equal("outputs.chosen", refused.Path);
        Assert.StartsWith("Output 'chosen' was taken against version 0 of input 'trades', and the data is version 1", refused.Message, StringComparison.Ordinal);
        // Version 0 names no version: other data at version 0 cannot vouch that it is what the user saw.
        Assert.StartsWith("Output 'chosen' was taken against input 'trades' at version 0, which names no version",
            Assert.Throws<BoardRefusedException>(() => output.Take(Other(0))).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0340 Q6: data that holds a column of another kind is refused, not taken as no rows
    public void An_output_refuses_data_holding_its_column_of_another_kind()
    {
        var reading = BoardSpec.Read(Board(Chosen));
        var builder = new SnapshotColumnsBuilder { Version = 4 };
        builder.Text("id").Append("T-2");
        builder.Text("desk").Append("FX");
        builder.Decimal("pnl").Append(1m);
        builder.Date("day").Append(new DateTime(2026, 10, 20, 9, 30, 15, 250));
        var trades = builder.Build();
        var board = BoundBoard.Bind(reading, new Dictionary<string, Snapshot> { ["trades"] = trades });
        board.Select("blotter", SelectedCells.InColumn(1, 0));
        var output = board.Confirm("chosen")!;

        // A time of day is written to the tick, as a Board Input reads one.
        Assert.Contains("\"2026-10-20T09:30:15.25\"", output.ToJson(), StringComparison.Ordinal);
        var other = new SnapshotColumnsBuilder { Version = 4 };
        other.Text("id").Append("T-2");
        other.Text("day").Append("2026-10-20");
        Assert.Equal("Output 'chosen', column 'day': chosen as a date, and the data holds a text.",
            Assert.Throws<BoardRefusedException>(() => output.Take(other.Build())).Message);
    }

    [Fact] // ADR-0340 Q6 / ADR-0011: a grid narrowed by a link lets go of what its selection held at once
    public void A_grid_narrowed_by_a_link_lets_go_of_its_output()
    {
        var reading = BoardSpec.Read(Board(Chosen).Replace(
            "\"outputs\"", "\"links\": [{\"from\": \"picker\", \"to\": [\"blotter\"], \"on\": [\"desk\"]}], \"outputs\"", StringComparison.Ordinal)
            .Replace("{\"id\": \"blotter\"", "{\"id\": \"picker\", \"grid\": {\"data\": \"trades\", \"columns\": [{\"column\": \"desk\"}]}}, {\"id\": \"blotter\"", StringComparison.Ordinal)
            .Replace("[\"blotter\", \"byDesk\"]", "[\"picker\", \"blotter\", \"byDesk\"]", StringComparison.Ordinal));
        var board = BoundBoard.Bind(reading, new Dictionary<string, Snapshot> { ["trades"] = Trades(reading) });
        board.Select("blotter", SelectedCells.InColumn(1, 0));
        Assert.True(board.CanConfirm("chosen"));

        board.Select("picker", SelectedCells.InColumn(1, 1));

        Assert.False(board.CanConfirm("chosen"));
    }

}
