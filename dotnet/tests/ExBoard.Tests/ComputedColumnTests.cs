using System.Globalization;
using System.Text.RegularExpressions;
using ExChart;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExGrid.Selection;
using ExPivot.Engine;

namespace ExBoard.Tests;

/// <summary>A Board whose inputs compute columns (ADR-0802), bound: what the shared cases of
/// <c>tests/cases/board/computed-*.json</c> cannot reach.</summary>
public sealed partial class ComputedColumnTests
{
    private const string Trades = """
        "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"},
            {"name": "budget", "type": "decimal"}, {"name": "notional", "type": "decimal"}],
          "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}, {"name": "margin", "formula": "=[@pnl]/[@notional]"}]}
        """;

    private const string Blotter = """
        {"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "variance", "format": "#,##0.00", "tone": "sign"},
            {"column": "margin", "format": "0.0%"}]}}
        """;
    private const string Other = """{"id": "other", "grid": {"data": "trades", "columns": [{"column": "variance", "format": "#,##0"}]}}""";
    private const string Pivot = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "variance", "aggregation": "sum"}]}}}""";
    private const string Chart = """{"id": "days", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "variance", "name": "Variance", "kind": "level", "data": "trades", "x": "day", "y": "variance"}]}}""";
    private const string Figure = """{"id": "total", "figure": {"data": "trades", "column": "variance", "aggregation": "sum", "format": "#,##0.00"}}""";
    private const string Sheet = """{"id": "plan", "sheet": {"data": ["trades"], "sheets": [{"name": "Plan", "cells": {"A1": "=SUM(trades[variance])"}}]}}""";

    [GeneratedRegex("^\\s*\\{\"id\": (\"[A-Za-z]+\")")]
    private static partial Regex Id { get; }

    private static BoardReading Board(string[] views, string more = "", string inputs = Trades) => BoardSpec.Read($$"""
        {"version": 1, "inputs": {{{inputs}}}, "views": [{{string.Join(", ", views)}}],
         "layout": [{"views": [{{string.Join(", ", views.Select(view => Id.Match(view).Groups[1].Value))}}]}]{{more}}}
        """);

    private static Snapshot Rows(BoardReading board) => board.Input("trades")!.FromJson("""
        [{"desk": "Rates", "day": "2026-10-01", "pnl": 120, "budget": 100, "notional": 1000},
         {"desk": "FX", "day": "2026-10-02", "pnl": 50, "budget": 70, "notional": 3000},
         {"desk": "Rates", "day": "2026-10-03", "pnl": 90, "budget": null, "notional": 0},
         {"desk": "Credit", "day": "2026-10-04", "pnl": 30, "budget": 50, "notional": 90}]
        """);

    private static BoundBoard Bind(BoardReading board, Snapshot data) => BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["trades"] = data });

    private static GridSelection Selected(params int[] rows) => rows.Aggregate(GridSelection.Empty, (selection, row) =>
        selection.ToggleRange(new CellPosition(row, 0), new GridExtent(100, 3)));

    private static string[] Names(Snapshot snapshot) => [.. snapshot.Columns.Select(c => c.Name)];

    private static object?[] Shown(BoundBoard board, string id, string column) =>
        [.. ((BoundGridView)board[id]).Source.Window.Select(row => row.Page.ValueAt(row.At, row.Page[column]))];

    private static decimal[] Points(BoundBoard board) =>
        [.. ((BoundChartView)board["days"]).Reading.Definition.Series.SelectMany(s => s.Points).Where(p => p.Y is not null).Select(p => Convert.ToDecimal(p.Y!.Value.Value, null))];

    [Fact] // ADR-0802: BoundBoard.Data is what the host bound, and every view reads one Snapshot computed once over it
    public void ADR0802_the_hosts_Snapshot_stays_the_hosts()
    {
        var reading = Board([Blotter, Pivot]);
        var data = Rows(reading);
        var bound = Bind(reading, data);

        Assert.Same(data, bound.Data["trades"]);
        Assert.Equal(["desk", "day", "pnl", "budget", "notional"], Names(data));
        var read = ((BoundGridView)bound["blotter"]).Grid!.Snapshot;
        Assert.Equal(["desk", "day", "pnl", "budget", "notional", "variance", "margin"], Names(read));
        Assert.Same(read, ((BoundPivotView)bound["byDesk"]).Source!.Snapshot);
        Assert.Equal<object?>([20m, -20m, null, -20m], Shown(bound, "blotter", "variance"));
        // Of twenty-eight digits, which .NET's grid holds as they are.
        Assert.Equal<object?>([0.12m, 50m / 3000m, null, 30m / 90m], Shown(bound, "blotter", "margin"));
    }

    [Fact] // ADR-0802: an input that computes nothing is read as the host bound it, not from a copy
    public void ADR0802_an_input_that_computes_nothing_is_read_as_it_was_bound()
    {
        var reading = Board([Other], "", """
            "trades": {"columns": [{"name": "variance", "type": "decimal"}]}
            """);
        var data = reading.Input("trades")!.FromJson("""[{"variance": 1}]""");

        Assert.Same(data, ((BoundGridView)Bind(reading, data)["other"]).Grid!.Snapshot);
    }

    [Fact] // ADR-0802: an output's rows are the host's, at version 0 as well, which only that very Snapshot answers
    public void ADR0802_an_outputs_rows_are_the_hosts()
    {
        var reading = Board([Blotter], """, "outputs": {"picked": {"from": "blotter", "on": ["desk", "pnl"], "confirm": "Use"}}""");
        var data = Rows(reading);
        var bound = Bind(reading, data);
        bound.Select("blotter", Selected(1, 3));

        var taken = bound.Confirm("picked")!.Take(data);

        Assert.Equal(2, taken.RowCount);
        Assert.Equal(["desk", "day", "pnl", "budget", "notional"], Names(taken));
    }

    [Fact] // ADR-0802: a link may be on a computed column, and narrows every kind of view by it
    public void ADR0802_a_link_on_a_computed_column_narrows_every_kind_of_view()
    {
        var bound = Reading(out var board);
        void Assertion(object?[] other, int pivot, decimal[] chart, string figure, string sheet)
        {
            Assert.Equal(other, Shown(board, "other", "variance"));
            Assert.Equal(pivot, ((BoundPivotView)board["byDesk"]).Source!.Snapshot.RowCount);
            Assert.Equal(chart, Points(board));
            Assert.Equal(figure, ((BoundFigureView)board["total"]).Shown!.Text);
            Assert.Contains($"- plan: A1 {sheet}.", BoardSpec.SayFigures(board), StringComparison.Ordinal);
        }
        Assertion([20m, -20m, null, -20m], 4, [20m, -20m, -20m], "-20.00", "-20");

        // FX's variance is Credit's too.
        board.Select("blotter", Selected(1));
        Assertion([-20m, -20m], 2, [-20m, -20m], "-40.00", "-40");

        // A Blank is a value a link compares, as any column's is.
        board.Select("blotter", Selected(2));
        Assertion([null], 1, [], "No value", "0");

        board.Select("blotter", GridSelection.Empty);
        Assertion([20m, -20m, null, -20m], 4, [20m, -20m, -20m], "-20.00", "-20");
        Assert.Same(bound, board.Data["trades"]);

        static Snapshot Reading(out BoundBoard board)
        {
            var reading = Board([Blotter, Other, Pivot, Chart, Figure, Sheet], """, "links": [{"from": "blotter", "to": ["other", "byDesk", "days", "total", "plan"], "on": ["variance"]}]""");
            var data = Rows(reading);
            board = Bind(reading, data);
            return data;
        }
    }

    [Fact] // ADR-0802: a pivot's cells stand for the rows whose computed values are theirs
    public void ADR0802_a_pivots_cells_stand_for_the_rows_whose_computed_values_are_theirs()
    {
        const string byVariance = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "variance"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}""";
        var reading = Board([byVariance, Blotter], """, "links": [{"from": "byDesk", "to": ["blotter"], "on": ["variance"]}]""");
        var bound = Bind(reading, Rows(reading));

        bound.SelectCells("byDesk", [new PivotCellItems([new PivotFieldItem("variance", PivotItemKey.Number(-20))], [])]);

        Assert.Equal<object?>(["FX", "Credit"], Shown(bound, "blotter", "desk"));
    }

    [Fact] // ADR-0802: a server's sort, filter and pivots run over its own columns, so an input held there computes none
    public async Task ADR0802_an_input_held_on_a_server_computes_none()
    {
        var asked = 0;
        var source = new BoardSource(_ => { asked++; return ValueTask.FromResult(DataShape.Of(Rows(Board([Other])))); }, (_, _) => throw new InvalidOperationException("Asked."));
        Task<BoundBoard> Over(BoardReading board) => BoundBoard.BindAsync(board, new Dictionary<string, Snapshot>(), new Dictionary<string, BoardSource> { ["trades"] = source },
            cancellationToken: Xunit.TestContext.Current.CancellationToken);

        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Over(Board([Other])));
        Assert.Equal(("trades", "Input 'trades' is held on a server, which computes no column for a Board; have the source answer 'variance' and 'margin', and declare them in columns."),
            (refused.Path, refused.Message));
        Assert.Equal(0, asked);

        var alone = await Assert.ThrowsAsync<BoardRefusedException>(() => Over(Board([Other], "", """
            "trades": {"columns": [{"name": "pnl", "type": "decimal"}, {"name": "budget", "type": "decimal"}], "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}]}
            """)));
        Assert.Equal(("trades", "Input 'trades' is held on a server, which computes no column for a Board; have the source answer 'variance', and declare it in columns."),
            (alone.Path, alone.Message));
    }

    [Fact] // ADR-0802: a chart and a figure over a server input and a computed one read both
    public async Task ADR0802_a_chart_and_a_figure_over_a_server_input_and_a_computed_one_read_both()
    {
        const string both = """
            {"id": "days", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [
              {"id": "pnl", "name": "P&L", "kind": "level", "data": "served", "x": "day", "y": "pnl"},
              {"id": "variance", "name": "Variance", "kind": "level", "data": "trades", "x": "day", "y": "variance"}]}}
            """;
        const string compared = """
            {"id": "total", "figure": {"data": "served", "column": "pnl", "format": "#,##0.00", "compare": {"label": "Variance", "data": "trades", "column": "variance"}}}
            """;
        var reading = Board([Other, both, compared], "", $$"""{{Trades}}, "served": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}""");
        var data = Rows(reading);
        var source = new BoardSource(_ => ValueTask.FromResult(DataShape.Of(data)), (_, _) => throw new InvalidOperationException("Asked."))
        {
            Pivot = narrowing => PivotSource.From(Narrowing.Copy(data, Narrowing.Positions(data, narrowing))),
            Thin = (query, _) => ValueTask.FromResult(ChartSource.Thin(new SnapshotChartData(data), query.Chart, data.Version)),
        };

        var bound = await BoundBoard.BindAsync(reading, new Dictionary<string, Snapshot> { ["trades"] = data }, new Dictionary<string, BoardSource> { ["served"] = source },
            cancellationToken: Xunit.TestContext.Current.CancellationToken);

        Assert.Equal([120m, 50m, 90m, 30m, 20m, -20m, -20m], Points(bound));
        Assert.Equal("-20.00", Assert.Single(((BoundFigureView)bound["total"]).Shown!.Compared).Text);
        Assert.Same(data, bound.Data["trades"]);
    }

    [Fact] // ADR-0802: a source that already holds a computed column is refused, with the way to show it
    public void ADR0802_a_source_that_already_holds_a_computed_column_is_refused()
    {
        var reading = Board([Other]);
        var held = reading.Input("trades")!.WithComputed(Rows(reading)).Snapshot;

        var refused = Assert.Throws<BoardRefusedException>(() => Bind(reading, held));

        Assert.Equal(("trades", "Input 'trades' computes column 'variance', which its source already holds; declare it in columns to show the source's."), (refused.Path, refused.Message));
    }

    [Fact] // ADR-0802: the Board's JSON carries the formulas to the Script Core, and the declared columns alone beside them
    public void ADR0802_a_Board_is_written_with_its_formulas_and_the_declared_columns()
    {
        var written = BoardSpec.Write(Board([Other], "", """
            "trades": {"columns": [{"name": "pnl", "type": "decimal"}, {"name": "budget", "type": "decimal"}], "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}]}
            """));

        Assert.Contains("""{"trades":{"columns":[{"name":"pnl","type":"decimal"},{"name":"budget","type":"decimal"}],"computed":[{"name":"variance","formula":"=[@pnl]-[@budget]"}]}}""", written, StringComparison.Ordinal);
    }

    [Theory] // ADR-0802: a chart holds a computed decimal to fifteen significant digits, half to even, and never rounded before its point
    [InlineData("0.3333333333333333333333333333", "0.333333333333333")]
    [InlineData("-0.6666666666666666666666666667", "-0.666666666666667")]
    [InlineData("0.0000346175844594594594594595", "0.0000346175844594595")]
    [InlineData("184243850.8337375", "184243850.833738")]
    [InlineData("184243850.833737", "184243850.833737")]
    [InlineData("1.000000000000005", "1")]
    [InlineData("1.000000000000015", "1.00000000000002")]
    [InlineData("-1.000000000000025", "-1.00000000000002")]
    [InlineData("0.9999999999999999", "1")]
    [InlineData("12345678901234567.89", "12345678901234568")]
    [InlineData("123456789012345678901234", "123456789012345678901234")]
    [InlineData("1500000000000000000", "1500000000000000000")]
    public void ADR0802_a_chart_holds_a_computed_decimal_to_fifteen_significant_digits(string exact, string shown) =>
        Assert.Equal(shown, DeclaredChartData.ComputedChartValue(decimal.Parse(exact, CultureInfo.InvariantCulture)).ToString(CultureInfo.InvariantCulture));
}
