using Bunit;
using ExChart;
using ExGrid;
using ExGrid.Components;
using ExGrid.Data;
using ExGrid.Selection;
using ExPivot.Engine;

namespace ExBoard.Tests;

public sealed class BoardLinkTests : BunitContext
{
    private const string Inputs = """
        "inputs": {
          "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "text"},
                                 {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]},
          "limits": {"columns": [{"name": "desk", "type": "text"}, {"name": "limit", "type": "decimal"}]},
          "quotes": {"columns": [{"name": "desk", "type": "integer"}]}}
        """;

    private const string Blotter = """{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "month"}, {"column": "pnl", "format": "#,##0.00"}]}}""";
    private const string Other = """{"id": "other", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "month"}]}}""";
    private const string Limits = """{"id": "limits", "grid": {"data": "limits", "columns": [{"column": "desk"}, {"column": "limit", "format": "#,##0"}]}}""";
    private const string Quotes = """{"id": "quotes", "grid": {"data": "quotes", "columns": [{"column": "desk"}]}}""";
    private const string Pivot = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}""";
    private const string Chart = """{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}]}}""";

    private static string Board(string links, string views = $"{Blotter}, {Other}, {Limits}, {Quotes}, {Pivot}, {Chart}") =>
        $$"""
        {"version": 1, {{Inputs}}, "views": [{{views}}],
         "layout": [{"views": [{{string.Join(", ", System.Text.RegularExpressions.Regex.Matches(views, "\"id\": (\"[A-Za-z]+\"), \"(grid|pivot|chart|sheet)\"").Select(m => m.Groups[1].Value))}}]}],
         "links": [{{links}}]}
        """;

    private static BoardInput Declared(BoardReading board, string name) => board.Input(name)!;

    private static Dictionary<string, Snapshot> Data(BoardReading board) => new()
    {
        ["trades"] = Declared(board, "trades").FromJson("""
            [{"desk": "Rates", "month": "Jan", "pnl": 100, "day": "2026-01-05"},
             {"desk": "Credit", "month": "Feb", "pnl": 200, "day": "2026-01-06"},
             {"desk": "Rates", "month": "Feb", "pnl": 300, "day": "2026-01-07"},
             {"desk": "Credit", "month": "Jan", "pnl": 400, "day": "2026-01-08"},
             {"desk": "FX", "month": "Jan", "pnl": 500, "day": "2026-01-09"}]
            """),
        ["limits"] = Declared(board, "limits").FromJson("""
            [{"desk": "rates", "limit": 1000}, {"desk": "Credit", "limit": 2000}, {"desk": "FX", "limit": 3000}]
            """),
        ["quotes"] = Declared(board, "quotes").FromJson("""[{"desk": 1}]"""),
    };

    private static IEnumerable<string> Desks(BoundGridView grid) =>
        grid.Grid!.Source.Window.Select(r => (string)grid.Grid!.Snapshot.ValueAt(r.At, grid.Grid!.Snapshot["desk"])!);

    [Fact] // ADR-0340 Q5: the condition is the selected rows' tuples, never a cross product of lists
    public void A_condition_lets_through_only_the_tuples_selected()
    {
        var condition = new LinkCondition(["desk", "month"], [["Rates", "Jan"], ["Credit", "Feb"], ["rates", "jan"]]);

        Assert.Equal(2, condition.Values.Count);
        Assert.True(condition.Matches(["Rates", "Jan"]));
        Assert.True(condition.Matches(["CREDIT", "feb"]));
        Assert.False(condition.Matches(["Rates", "Feb"]));
        Assert.False(condition.Matches(["Credit", "Jan"]));
        Assert.False(condition.Matches([null, "Jan"]));
        Assert.True(new LinkCondition(["desk"], [[null]]).Matches([null]));
        Assert.False(new LinkCondition(["pnl"], [[1m]]).Matches([1.0]));
    }

    [Fact] // ADR-0340 Q5: a grid's selected rows narrow a grid, a pivot and a chart; a drop restores them (ADR-0011)
    public void A_selection_narrows_every_view_it_reaches_and_a_drop_restores_them()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["other", "byDesk", "curve", "limits"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var link = reading.Links[0];

        var condition = board.ConditionOf(link, SelectedCells.Rows(0, 2));
        Assert.Equal([["Rates"]], condition!.Values);
        board.Narrow(link, condition);

        Assert.Same(condition, board.ConditionOf(link));
        Assert.Equal(["Rates", "Rates"], Desks((BoundGridView)board["other"]));
        // Across inputs that share the column, and as the grid's value list compares text.
        Assert.Equal(["rates"], Desks((BoundGridView)board["limits"]));
        Assert.Equal(2, ((BoundPivotView)board["byDesk"]).Source!.Snapshot.RowCount);
        Assert.Equal<object>([100m, 300m], ((BoundChartView)board["curve"]).Reading.Definition.Series[0].Points.Select(p => p.Y!.Value.Value));

        board.Narrow(link, board.ConditionOf(link, GridSelection.Empty));

        Assert.Null(board.ConditionOf(link));
        Assert.Equal(5, ((BoundGridView)board["other"]).Grid!.Source.Window.Count);
        Assert.Same(board.Data["trades"], ((BoundPivotView)board["byDesk"]).Source!.Snapshot);
        Assert.Equal(5, ((BoundChartView)board["curve"]).Reading.Definition.Series[0].Points.Count);
    }

    [Fact] // ADR-0340 Q5: on two columns, rows (Rates, Jan) and (Credit, Feb) let through no (Rates, Feb)
    public void A_selection_on_two_columns_narrows_to_its_own_rows()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["other"], "on": ["desk", "month"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var link = reading.Links[0];

        board.Narrow(link, board.ConditionOf(link, SelectedCells.Rows(0, 1)));

        var other = (BoundGridView)board["other"];
        Assert.Equal([0, 1], other.Grid!.Source.Window.Select(r => r.Position));
    }

    [Fact] // ADR-0340 Q5 / ADR-0011: the selection is read against the rows as the grid shows them
    public void A_selection_is_read_in_the_order_the_grid_shows()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["other"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var link = reading.Links[0];
        var blotter = (BoundGridView)board["blotter"];
        blotter.Grid!.Source.OnSortChanged([new SortSpec("pnl", SortDirection.Descending)]);

        // Shown first: FX (500); a selection taken against more rows than are shown narrows nothing.
        Assert.Equal([["FX"]], board.ConditionOf(link, SelectedCells.Rows(0))!.Values);
        Assert.Null(board.ConditionOf(link, SelectedCells.Rows(7)));
    }

    [Fact] // ADR-0340 Q5: a narrowed grid keeps the sort the user set on it
    public void A_narrowed_grid_keeps_its_sort()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["other"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var link = reading.Links[0];
        var other = (BoundGridView)board["other"];
        other.Grid!.Source.OnSortChanged([new SortSpec("month", SortDirection.Ascending)]);

        board.Narrow(link, board.ConditionOf(link, SelectedCells.Rows(0)));

        // Rates' rows, Feb before Jan.
        Assert.Equal([2, 0], other.Grid!.Source.Window.Select(r => r.Position));
        Assert.Equal("month", Assert.Single(other.Grid!.Source.Sorts).Column);
    }

    [Fact] // ADR-0340 Q5: two links into one view narrow it to what both let through
    public void Two_links_into_one_view_narrow_it_to_what_both_let_through()
    {
        var reading = BoardSpec.Read(Board("""
            {"from": "blotter", "to": ["byDesk"], "on": ["desk"]}, {"from": "other", "to": ["byDesk"], "on": ["month"]}
            """));
        var board = BoundBoard.Bind(reading, Data(reading));

        board.Narrow(reading.Links[0], new LinkCondition(["desk"], [["Rates"]]));
        board.Narrow(reading.Links[1], new LinkCondition(["month"], [["Feb"]]));

        var pivot = ((BoundPivotView)board["byDesk"]).Source!.Snapshot;
        Assert.Equal(1, pivot.RowCount);
        Assert.Equal(300m, pivot.ValueAt(pivot.Rows[0], pivot["pnl"]));
        Assert.Throws<ArgumentException>(() => board.Narrow(reading.Links[0], new LinkCondition(["month"], [["Feb"]])));
    }

    [Fact] // ADR-0340 Q5: a chart narrowed to no rows draws none, never the rows it drew before
    public void A_chart_narrowed_to_no_rows_draws_none()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["curve"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var chart = (BoundChartView)board["curve"];

        board.Narrow(reading.Links[0], new LinkCondition(["desk"], [["Equities"]]));
        Assert.Null(chart.Refusal);
        Assert.Empty(chart.Reading.Definition.Series[0].Points);

        board.Narrow(reading.Links[0], null);
        Assert.Equal(5, chart.Reading.Definition.Series[0].Points.Count);
    }

    [Fact] // ADR-0965: a surface whose rows hold those of many pairs waits for a selection, is drawn of the pair selected, and says what it cannot draw
    public void A_surface_waits_for_the_selection_that_narrows_it()
    {
        const string Pairs = """
            {"version": 1, "inputs": {"vols": {"columns": [{"name": "pair", "type": "text"}, {"name": "tenor", "type": "text"}, {"name": "delta", "type": "integer"}, {"name": "vol", "type": "decimal"}]}},
             "views": [{"id": "pairs", "title": "Pairs", "grid": {"data": "vols", "columns": [{"column": "pair"}]}},
                       {"id": "smile", "chart": {"version": 1, "surface": {"data": "vols", "x": "tenor", "y": "delta", "z": "vol"}}}],
             "layout": [{"views": ["pairs", "smile"]}], "links": [{"from": "pairs", "to": ["smile"], "on": ["pair"]}]}
            """;
        var reading = BoardSpec.Read(Pairs);
        var rows = from pair in new[] { "EURUSD", "USDJPY" } from tenor in new[] { "1M", "1Y" } from delta in new[] { 25, 50 } select $$"""{"pair": "{{pair}}", "tenor": "{{tenor}}", "delta": {{delta}}, "vol": {{(pair == "EURUSD" ? 7 : 9)}}.{{delta}}}""";
        var board = BoundBoard.Bind(reading, new Dictionary<string, Snapshot> { ["vols"] = Declared(reading, "vols").FromJson($"[{string.Join(", ", rows)}]") });
        var smile = (BoundChartView)board["smile"];
        Assert.Equal("Select in \"Pairs\" to draw this surface.", smile.Refusal);

        board.Narrow(reading.Links[0], new LinkCondition(["pair"], [["USDJPY"]]));
        Assert.Null(smile.Refusal);
        Assert.Equal([9.25, 9.25, 9.5, 9.5], smile.Reading.Surface!.Z.SelectMany(row => row).Select(z => z!.Value.ToDouble()));

        board.Narrow(reading.Links[0], new LinkCondition(["pair"], [["USDJPY"], ["EURUSD"]]));
        Assert.StartsWith("Select in \"Pairs\" to draw this surface. What is selected now cannot be drawn: surface: two rows of \"vols\" lie at tenor 1M and delta 25", smile.Refusal, StringComparison.Ordinal);

        board.Narrow(reading.Links[0], null);
        Assert.Equal("Select in \"Pairs\" to draw this surface.", smile.Refusal);
    }

    [Fact] // ADR-0815: a link narrows a chart's events with its points, so only the selected desk's stand on it
    public void A_charts_events_are_narrowed_with_its_points()
    {
        const string Happened = """
            {"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}],
             "eventMarks": [{"data": "trades", "x": "day", "label": "desk"}, {"at": "2026-10-01", "name": "Audit"}]}}
            """;
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["curve"], "on": ["desk"]}""", $"{Blotter}, {Happened}"));
        var board = BoundBoard.Bind(reading, Data(reading));
        var chart = (BoundChartView)board["curve"];
        string[] Named() => chart.Reading.Definition.EventMarks.Select(m => m.Name).Distinct().Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(["Audit", "Credit", "FX", "Rates"], Named());

        board.Narrow(reading.Links[0], new LinkCondition(["desk"], [["Rates"]]));
        Assert.Null(chart.Refusal);
        Assert.Equal(["Audit", "Rates"], Named());
    }

    [Fact] // ADR-0814: a link narrows a chart's limit with its points, so one desk's limit is never read against another's
    public void A_charts_limit_is_narrowed_with_its_points()
    {
        const string Limited = """
            {"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}],
             "referenceLines": [{"name": "Credit limit", "at": {"data": "limits", "column": "limit", "where": {"column": "desk", "equals": "Credit"}}}]}}
            """;
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["curve"], "on": ["desk"]}""", $"{Blotter}, {Limited}"));
        var board = BoundBoard.Bind(reading, Data(reading));
        var chart = (BoundChartView)board["curve"];
        Assert.Equal([2000.0], chart.Reading.Definition.ReferenceLines.Select(l => l.At!.Value.ToDouble()));

        board.Narrow(reading.Links[0], new LinkCondition(["desk"], [["Credit"]]));
        Assert.Equal([2000.0], chart.Reading.Definition.ReferenceLines.Select(l => l.At!.Value.ToDouble()));

        board.Narrow(reading.Links[0], new LinkCondition(["desk"], [["Rates"]]));
        Assert.Null(chart.Refusal);
        Assert.Empty(chart.Reading.Definition.ReferenceLines);
        Assert.Equal(["Credit limit is not shown: \"limit\" of \"limits\" holds no value where \"desk\" is \"Credit\"."], chart.Reading.Definition.Notes);
    }

    [Fact] // ADR-0340 Q5: a selection that moves within the same values narrows nothing again
    public void A_selection_within_the_same_values_narrows_nothing_again()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["byDesk"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));

        Assert.True(board.Select("blotter", SelectedCells.Rows(0)));
        var pivot = ((BoundPivotView)board["byDesk"]).Source;
        // Row 2 is Rates too: the same condition, so the pivot keeps its source.
        Assert.False(board.Select("blotter", SelectedCells.Rows(2)));
        Assert.Same(pivot, ((BoundPivotView)board["byDesk"]).Source);
        Assert.True(board.Select("blotter", GridSelection.Empty));
        Assert.False(board.Select("blotter", GridSelection.Empty));
    }

    [Fact] // ADR-0340 Q5: a link is the same link by what it says, and is held as a copy
    public void A_link_is_compared_by_what_it_says()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["other"], "on": ["desk"]}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        var to = new List<string> { "other" };
        var link = new BoardLink("blotter", to, ["desk"]);
        to.Add("limits");

        Assert.Equal(reading.Links[0], link);
        board.Narrow(link, new LinkCondition(["desk"], [["FX"]]));
        Assert.Equal(["FX"], Desks((BoundGridView)board["other"]));
    }

    private const string Matrix = """{"id": "matrix", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"HIDDEN}], "columns": [{"field": "month"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}""";

    private static PivotCellItems Cell(string? desk = null, string? month = null) => new(
        desk is null ? [] : [new PivotFieldItem("desk", PivotItemKey.Text(desk))],
        month is null ? [] : [new PivotFieldItem("month", PivotItemKey.Text(month))]);

    private static BoundBoard MatrixBoard(string links, string hidden = "")
    {
        var reading = BoardSpec.Read(Board(links, $"{Blotter}, {Other}, {Matrix.Replace("HIDDEN", hidden, StringComparison.Ordinal)}"));
        return BoundBoard.Bind(reading, Data(reading));
    }

    [Fact] // ADR-0340 Q5: a pivot's cell stands for the rows under it; a subtotal for every Item below, a grand total for all
    public void A_pivot_cell_narrows_by_the_rows_under_it()
    {
        var board = MatrixBoard("""{"from": "matrix", "to": ["blotter"], "on": ["desk", "month"]}""");
        var link = board.Board.Links[0];

        Assert.Equal([["Rates", "Jan"]], board.ConditionOf(link, [Cell("Rates", "Jan")])!.Values);
        Assert.Equal([["Rates", "Jan"], ["Rates", "Feb"]], board.ConditionOf(link, [Cell("Rates")])!.Values);
        Assert.Equal([["Credit", "Feb"], ["Rates", "Feb"]], board.ConditionOf(link, [Cell(month: "Feb")])!.Values);
        Assert.Equal(5, board.ConditionOf(link, [Cell()])!.Values.Count);
        // Two cells are the rows under either, and a cell over no rows lets nothing through.
        Assert.Equal([["Rates", "Jan"], ["FX", "Jan"]], board.ConditionOf(link, [Cell("Rates", "Jan"), Cell("FX")])!.Values);
        Assert.Empty(board.ConditionOf(link, [Cell("FX", "Feb")])!.Values);
        Assert.Null(board.ConditionOf(link, []));
    }

    [Fact] // ADR-0340 Q5: an Item the pivot hides is under no cell, its grand total included
    public void A_hidden_item_is_under_no_cell()
    {
        var board = MatrixBoard("""{"from": "matrix", "to": ["blotter"], "on": ["desk"]}""", """, "hiddenItems": [{"kind": "text", "value": "FX"}]""");

        Assert.Equal([["Rates"], ["Credit"]], board.ConditionOf(board.Board.Links[0], [Cell()])!.Values);
    }

    [Fact] // ADR-0340 Q5: a selection is read by the kind of view it starts at
    public void A_selection_is_read_by_the_kind_of_its_view()
    {
        var board = MatrixBoard("""{"from": "matrix", "to": ["blotter"], "on": ["desk"]}, {"from": "other", "to": ["blotter"], "on": ["desk"]}""");

        Assert.Throws<ArgumentException>(() => board.ConditionOf(board.Board.Links[0], SelectedCells.Rows(0)));
        Assert.Throws<ArgumentException>(() => board.ConditionOf(board.Board.Links[1], [Cell()]));
        Assert.Throws<ArgumentException>(() => board.SelectCells("other", [Cell()]));
        // A cell naming a field the pivot's data does not hold would constrain nothing: refused, not let through.
        Assert.Throws<ArgumentException>(() => board.ConditionOf(board.Board.Links[0], [new PivotCellItems([new PivotFieldItem("book", PivotItemKey.Text("A"))], [])]));
    }

    [Fact] // ADR-0340 Q5 / ADR-0011: selected cells narrow; none, or cells the pivot could not read, restore
    public void Selected_cells_narrow_and_unread_cells_restore()
    {
        var board = MatrixBoard("""{"from": "matrix", "to": ["blotter"], "on": ["desk"]}""");
        var blotter = (BoundGridView)board["blotter"];

        Assert.True(board.SelectCells("matrix", [Cell("Credit", "Jan")]));
        Assert.Equal(["Credit", "Credit"], Desks(blotter));
        Assert.False(board.SelectCells("matrix", [Cell("Credit", "Feb")]));

        Assert.True(board.SelectCells("matrix", null));
        Assert.Equal(5, blotter.Grid!.Source.Window.Count);
        board.SelectCells("matrix", [Cell("FX")]);
        Assert.True(board.SelectCells("matrix", []));
        Assert.Equal(5, blotter.Grid!.Source.Window.Count);
    }

    [Fact] // ADR-0340 Q5 / ADR-0011: a pivot narrowed again drops its selection, and lets go of what it narrowed
    public void A_pivot_narrowed_again_lets_go_of_what_its_cells_narrowed()
    {
        var board = MatrixBoard("""{"from": "other", "to": ["matrix"], "on": ["month"]}, {"from": "matrix", "to": ["blotter"], "on": ["desk"]}""");
        var blotter = (BoundGridView)board["blotter"];
        board.SelectCells("matrix", [Cell("Rates")]);
        Assert.Equal(2, blotter.Grid!.Source.Window.Count);

        board.Select("other", SelectedCells.Rows(0));

        Assert.Equal(3, ((BoundPivotView)board["matrix"]).Source!.Snapshot.RowCount);
        Assert.Null(board.ConditionOf(board.Board.Links[1]));
        Assert.Equal(5, blotter.Grid!.Source.Window.Count);
    }
    [Fact] // ADR-0805: an input's column a selection on the Board narrows is told by the rows it lets through
    public void A_sheet_read_while_narrowed_tells_the_rows_let_through()
    {
        var reading = BoardSpec.Read(Board("""{"from": "blotter", "to": ["plan"], "on": ["desk"]}""",
            $$$"""{{{Blotter}}}, {"id": "plan", "sheet": {"data": ["trades"], "sheets": [{"name": "Plan", "cells": {"A1": "=SUM(trades[pnl])"}}]}}"""));
        var board = BoundBoard.Bind(reading, Data(reading));
        Assert.Equal("plan!A1 and what it comes from:\n- A1 =SUM(trades[pnl]) is 1500\n- trades[pnl] is 5 rows", BoardSpec.ReadSheet("""{"cells": "plan!A1"}""", board).Text);

        board.Select("blotter", SelectedCells.Rows(0));

        Assert.Equal("plan!A1 and what it comes from:\n- A1 =SUM(trades[pnl]) is 400\n- trades[pnl] is 2 rows, those a selection on the Board lets through",
            BoardSpec.ReadSheet("""{"cells": "plan!A1"}""", board).Text);
    }

    private const string AfterJanuary6 = """, "filters": [{"field": "day", "dateFilter": {"comparison": "after", "value": "2026-01-06"}}]""";
    private const string ByFilters = """{"from": "byDesk", "to": ["blotter", "curve"], "on": ["day"], "by": "filters"}""";

    private static BoundBoard FilteredBoard(string filters, string links)
    {
        var pivot = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 5, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]FILTERS}}}"""
            .Replace("FILTERS", filters, StringComparison.Ordinal);
        var reading = BoardSpec.Read(Board(links, $"{Blotter}, {Other}, {Limits}, {pivot}, {Chart}"));
        return BoundBoard.Bind(reading, Data(reading));
    }

    [Fact] // ADR-0884: a pivot's filters narrow from the start, on any column of its input, and only the views its link names
    public void A_pivots_filters_narrow_from_the_start()
    {
        var board = FilteredBoard(AfterJanuary6, ByFilters);

        Assert.Equal(["Rates", "Credit", "FX"], Desks((BoundGridView)board["blotter"]));
        Assert.Equal(3, ((BoundChartView)board["curve"]).Reading.Definition.Series[0].Points.Count);
        Assert.Equal(5, ((BoundGridView)board["other"]).Grid!.Source.Window.Count);
    }

    [Fact] // ADR-0884: they are applied again as the layout changes, and a pivot that leaves no row out narrows nothing
    public void A_pivots_filters_narrow_as_its_layout_changes()
    {
        var board = FilteredBoard("", ByFilters);
        var pivot = (BoundPivotView)board["byDesk"];
        var unfiltered = pivot.Layout;
        Assert.Null(board.ConditionOf(board.Board.Links[0]));
        Assert.False(board.ApplyFilters("byDesk"));

        pivot.ChangeLayout(((BoundPivotView)FilteredBoard(AfterJanuary6, "")["byDesk"]).Layout);
        Assert.True(board.ApplyFilters("byDesk"));
        Assert.Equal(["Rates", "Credit", "FX"], Desks((BoundGridView)board["blotter"]));
        Assert.False(board.ApplyFilters("byDesk"));

        pivot.ChangeLayout(unfiltered);
        Assert.True(board.ApplyFilters("byDesk"));
        Assert.Equal(5, ((BoundGridView)board["blotter"]).Grid!.Source.Window.Count);
        Assert.Throws<ArgumentException>(() => board.ApplyFilters("blotter"));
    }

    [Fact] // ADR-0884: the pivot's cells narrow along their own links, and leave what its filters narrow alone
    public void Selected_cells_and_filters_narrow_along_their_own_links()
    {
        var board = FilteredBoard(AfterJanuary6, ByFilters + """, {"from": "byDesk", "to": ["other"], "on": ["desk"]}""");

        Assert.True(board.SelectCells("byDesk", [Cell("FX")]));
        Assert.Equal(["FX"], Desks((BoundGridView)board["other"]));
        Assert.Equal(3, ((BoundGridView)board["blotter"]).Grid!.Source.Window.Count);
        board.SelectCells("byDesk", null);
        Assert.Equal(5, ((BoundGridView)board["other"]).Grid!.Source.Window.Count);
        Assert.Equal(3, ((BoundGridView)board["blotter"]).Grid!.Source.Window.Count);
        Assert.Throws<ArgumentException>(() => board.ConditionOf(board.Board.Links[0], [Cell("FX")]));
    }

    [Fact] // ADR-0884: a Value Filter is judged again over the rows another link leaves the pivot
    public void A_pivot_narrowed_again_judges_its_filters_again()
    {
        var board = FilteredBoard("", """{"from": "other", "to": ["byDesk"], "on": ["month"]}, {"from": "byDesk", "to": ["limits"], "on": ["desk"], "by": "filters"}""");
        var pivot = (BoundPivotView)board["byDesk"];
        pivot.ChangeLayout(pivot.Layout with { Rows = [pivot.Layout.Rows[0] with { ValueFilter = new PivotValueFilter(0, PivotValueComparison.Top, 1, basis: PivotTopBasis.Items) }] });
        board.ApplyFilters("byDesk");
        Assert.Equal(["Credit"], Desks((BoundGridView)board["limits"]));

        // January's rows alone: FX's 500 is above Credit's 400.
        board.Select("other", SelectedCells.Rows(0));
        Assert.Equal(["FX"], Desks((BoundGridView)board["limits"]));
        board.Select("other", GridSelection.Empty);
        Assert.Equal(["Credit"], Desks((BoundGridView)board["limits"]));
    }

    [Fact] // ADR-0884 / spine rule 1: filters that cannot be judged narrow nothing and say why
    public void Filters_that_cannot_be_judged_narrow_nothing_and_say_why()
    {
        var board = FilteredBoard(AfterJanuary6, ByFilters);
        var pivot = (BoundPivotView)board["byDesk"];
        var layout = pivot.Layout;
        pivot.ChangeLayout(layout with { Rows = [layout.Rows[0] with { DateFilter = layout.Filters[0].DateFilter }], Filters = [] });
        board.ApplyFilters("byDesk");

        Assert.StartsWith("The pivot's filters cannot be judged, so they narrow nothing: 'desk' carries a Date Filter", pivot.FilterFailure, StringComparison.Ordinal);
        Assert.Equal(5, ((BoundGridView)board["blotter"]).Grid!.Source.Window.Count);

        pivot.ChangeLayout(layout);
        board.ApplyFilters("byDesk");
        Assert.Null(pivot.FilterFailure);
        Assert.Equal(3, ((BoundGridView)board["blotter"]).Grid!.Source.Window.Count);
    }

    [Fact] // ADR-0340 Q5 / ADR-0641: a row any of the pivot's filters leaves out is under no cell, as a hidden Item is
    public void A_filtered_row_is_under_no_cell()
    {
        var board = FilteredBoard(AfterJanuary6.Replace("01-06", "01-07", StringComparison.Ordinal), """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}""");
        Assert.Equal([["Credit"], ["FX"]], board.ConditionOf(board.Board.Links[0], [Cell()])!.Values);
    }

    private static BoundBoard ChartBoard(string links, string views = $"{Blotter}, {Other}, {Limits}, {Chart}")
    {
        var reading = BoardSpec.Read(Board(links, views));
        return BoundBoard.Bind(reading, Data(reading));
    }

    private static SelectedPoint On(int day) => new("pnl", new DateOnly(2026, 1, day).DayNumber);

    // A bar a desk over the trades that opens into its months.
    private const string Drilled = """{"id": "curve", "chart": {"version": 1, "axis": {"values": "labels", "drill": ["month"]}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "desk", "y": "pnl"}]}}""";

    private static BoundBoard Opening(string links, BoardDiff? diff = null)
    {
        var reading = BoardSpec.Read(Board(links, $"{Blotter}, {Other}, {Limits}, {Drilled}"));
        return BoundBoard.Bind(reading, Data(reading), diff: diff);
    }

    private static IReadOnlyList<string> Labels(BoundBoard board) => ((BoundChartView)board["curve"]).Reading.Definition.Axis.Labels;

    [Fact] // ADR-0937: a chart is read again of what is under the name gone into, over its whole range, and narrows by the rows there
    public void ADR0937_a_chart_narrows_by_what_was_opened()
    {
        var board = Opening("""{"from": "curve", "to": ["other"], "on": ["desk", "month"]}""");
        var curve = (BoundChartView)board["curve"];
        curve.ChangeRange(new ChartRange(1, 2));

        Assert.True(board.OpenChart("curve", ["Rates"]));
        Assert.Equal(["Jan", "Feb"], Labels(board));
        Assert.Null(curve.Range);
        Assert.Equal(["Rates"], curve.Change!.Opened);
        Assert.Equal(["Rates", "Rates"], Desks((BoundGridView)board["other"]));
        Assert.False(board.OpenChart("curve", ["Rates"]));

        board.SelectPoints("curve", [new SelectedPoint("pnl", 1)]);
        Assert.Equal([["Rates", "Feb"]], board.ConditionOf(board.Board.Links[0])!.Values);
        // Let go of, it is what was opened again, and not every row.
        board.SelectPoints("curve", []);
        Assert.Equal(["Rates", "Rates"], Desks((BoundGridView)board["other"]));

        Assert.True(board.OpenChart("curve", []));
        Assert.Equal(["Rates", "Credit", "FX"], Labels(board));
        Assert.Null(curve.Change);
        Assert.Equal(5, Desks((BoundGridView)board["other"]).Count());
    }

    [Fact] // ADR-0937: a chart narrowed itself stands where the user had gone into, and narrows by the rows left there
    public void ADR0937_a_chart_narrowed_stands_where_it_was_opened()
    {
        var board = Opening("""{"from": "blotter", "to": ["curve"], "on": ["month"]}, {"from": "curve", "to": ["other"], "on": ["desk", "month"]}""");
        board.OpenChart("curve", ["Rates"]);
        board.Select("blotter", SelectedCells.Rows(1));
        Assert.Equal(["Feb"], Labels(board));
        Assert.Equal([["Rates", "Feb"]], board.ConditionOf(board.Board.Links[1])!.Values);
        // No row of FX is in February: the chart is of nothing, and lets no row through.
        board.OpenChart("curve", ["FX"]);
        Assert.Empty(Labels(board));
        Assert.Empty(Desks((BoundGridView)board["other"]));
    }

    [Fact] // ADR-0937: a Diff of an earlier look stands the chart where the user had gone into, and it narrows from there
    public void ADR0937_a_diff_stands_the_chart_where_it_was_opened()
    {
        const string link = """{"from": "curve", "to": ["other"], "on": ["desk"]}""";
        var first = Opening(link);
        first.OpenChart("curve", ["Credit"]);
        ((BoundChartView)first["curve"]).ChangeRange(new ChartRange(0, 0));

        var board = Opening(link, first.Diff);
        Assert.Equal(["Feb", "Jan"], Labels(board));
        Assert.Equal(new ChartRange(0, 0), ((BoundChartView)board["curve"]).Range);
        Assert.Equal(["Credit", "Credit"], Desks((BoundGridView)board["other"]));
        Assert.Equal(first.Diff.ToJson(), board.Diff.ToJson());
    }

    [Fact] // ADR-0937: a chart opens no further than its drill, and nothing but a chart opens
    public void ADR0937_a_chart_opens_no_further_than_its_drill()
    {
        var board = Opening("");
        Assert.Throws<ArgumentException>(() => board.OpenChart("curve", ["Rates", "Jan"]));
        Assert.Throws<ArgumentException>(() => board.OpenChart("blotter", []));
        Assert.Empty(((BoundChartView)board["curve"]).Opened);
    }

    [Fact] // ADR-0936: a selected point narrows by the rows it was read from, on a column that is not its axis'
    public void Selected_points_narrow_by_the_rows_they_were_read_from()
    {
        var board = ChartBoard("""{"from": "curve", "to": ["other", "limits"], "on": ["desk"]}""");
        var link = board.Board.Links[0];

        Assert.True(board.SelectPoints("curve", [On(6)]));
        Assert.Equal([["Credit"]], board.ConditionOf(link)!.Values);
        Assert.Equal(["Credit", "Credit"], Desks((BoundGridView)board["other"]));
        Assert.Equal(["Credit"], Desks((BoundGridView)board["limits"]));
        // Another day of the same desk narrows nothing again.
        Assert.False(board.SelectPoints("curve", [On(6), On(8)]));
        Assert.True(board.SelectPoints("curve", [On(6), On(5)]));
        Assert.Equal(["rates", "Credit"], Desks((BoundGridView)board["limits"]));

        Assert.True(board.SelectPoints("curve", []));
        Assert.Equal(5, Desks((BoundGridView)board["other"]).Count());
    }

    [Fact] // ADR-0936: the date and the desk of a point are compared as one tuple, the date as the Snapshot hands it out
    public void The_condition_of_points_is_their_rows_tuples()
    {
        var board = ChartBoard("""{"from": "curve", "to": ["other"], "on": ["day", "desk"]}""");
        var link = board.Board.Links[0];

        Assert.Equal([[new DateTime(2026, 1, 5), "Rates"], [new DateTime(2026, 1, 6), "Credit"]], board.ConditionOfPoints(link, [On(5), On(6)])!.Values);
        Assert.Null(board.ConditionOfPoints(link, []));
        board.SelectPoints("curve", [On(5)]);
        Assert.Equal(["Rates"], Desks((BoundGridView)board["other"]));
    }

    [Fact] // ADR-0936 with ADR-0905: a 0 read where there is no row lets no row through
    public void A_zero_with_no_row_lets_no_row_through()
    {
        const string stacked = """{"id": "curve", "chart": {"version": 1, "axis": {"values": "labels"}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "month", "y": "pnl", "split": "desk", "stack": "All", "noRow": "zero"}]}}""";
        // One row a desk and month: the trades hold no FX in February.
        var board = ChartBoard("""{"from": "curve", "to": ["other"], "on": ["desk", "month"]}""", $"{Other}, {stacked}");

        board.SelectPoints("curve", [new SelectedPoint("pnl/FX", 1)]);
        Assert.Empty(Desks((BoundGridView)board["other"]));
        board.SelectPoints("curve", [new SelectedPoint("pnl/FX", 1), new SelectedPoint("pnl/FX", 0)]);
        Assert.Equal(["FX"], Desks((BoundGridView)board["other"]));
    }

    [Fact] // ADR-0936 / ADR-0011: a chart narrowed itself drops its selection, and lets go of what it narrowed
    public void A_chart_narrowed_lets_go_of_its_selection()
    {
        var board = ChartBoard("""{"from": "blotter", "to": ["curve"], "on": ["desk"]}, {"from": "curve", "to": ["other"], "on": ["desk"]}""");
        var curve = (BoundChartView)board["curve"];
        board.SelectPoints("curve", [On(6)]);
        Assert.Equal([On(6)], curve.Selected);

        board.Select("blotter", SelectedCells.Rows(0));

        Assert.Empty(curve.Selected);
        Assert.Null(board.ConditionOf(board.Board.Links[1]));
        Assert.Equal(5, Desks((BoundGridView)board["other"]).Count());
    }

    [Fact] // ADR-0936: a narrowed chart draws each series in the colour it has in the whole
    public void A_narrowed_chart_keeps_its_series_looks()
    {
        const string stacked = """{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "day", "y": "pnl", "split": "desk", "stack": "all"}]}}""";
        var board = ChartBoard("""{"from": "other", "to": ["curve"], "on": ["desk"]}""", $"{Other}, {stacked}");
        var curve = (BoundChartView)board["curve"];
        var whole = curve.Reading;
        var fx = ExChart.Engine.Appearance.Of(whole.Definition).Looks.Single(l => l.Key.EndsWith("FX", StringComparison.Ordinal));
        Assert.Equal(2, fx.Value.Colour);

        board.Select("other", SelectedCells.Rows(4));

        Assert.Equal(fx, Assert.Single(ExChart.Engine.Appearance.Of(curve.Reading.Definition).Looks));
        board.Select("other", GridSelection.Empty);
        Assert.Same(whole, curve.Reading);
    }

    [Fact] // ADR-0936: points are selected in a chart, and in nothing else
    public void Points_are_read_as_a_charts()
    {
        var board = ChartBoard("""{"from": "blotter", "to": ["other"], "on": ["desk"]}, {"from": "curve", "to": ["other"], "on": ["desk"]}""");
        var (fromGrid, fromChart) = (board.Board.Links[0], board.Board.Links[1]);

        Assert.StartsWith("The link starts at grid 'blotter', and points are selected in a chart.",
            Assert.Throws<ArgumentException>(() => board.ConditionOfPoints(fromGrid, [])).Message, StringComparison.Ordinal);
        Assert.StartsWith("The link starts at chart 'curve', and rows are selected in a grid.",
            Assert.Throws<ArgumentException>(() => board.ConditionOf(fromChart, SelectedCells.Rows(0))).Message, StringComparison.Ordinal);
        Assert.StartsWith("The link starts at chart 'curve', and cells are selected in a pivot.",
            Assert.Throws<ArgumentException>(() => board.ConditionOf(fromChart, [Cell()])).Message, StringComparison.Ordinal);
        Assert.Throws<ArgumentException>(() => board.SelectPoints("blotter", []));
    }

    [Theory] // ADR-0936: what a host's source answers is read back as the Snapshot holds it, and never as the nearest value of another kind
    [InlineData(200.5, "200.5")]
    [InlineData(0.0000001, "0.0000001")]
    [InlineData(100.0, "100")]
    public void A_double_a_source_answers_for_a_decimal_is_the_one_its_text_says(double answered, string read) =>
        Assert.Equal(decimal.Parse(read, System.Globalization.CultureInfo.InvariantCulture), ChartValues.Read(answered, SnapshotKind.Decimal, "pnl"));

    [Fact] // ADR-0936
    public void A_value_of_another_kind_is_refused()
    {
        Assert.Equal(new DateTime(2026, 1, 5), ChartValues.Read(new DateOnly(2026, 1, 5), SnapshotKind.Date, "day"));
        Assert.Equal(3L, ChartValues.Read(3.0, SnapshotKind.Integer, "n"));
        Assert.Null(ChartValues.Read(null, SnapshotKind.Text, "desk"));
        Assert.Equal("The chart's column 'desk' is declared a text, and its source answered a Double there.",
            Assert.Throws<InvalidOperationException>(() => ChartValues.Read(3.0, SnapshotKind.Text, "desk")).Message);
        Assert.Throws<InvalidOperationException>(() => ChartValues.Read(1e-30, SnapshotKind.Decimal, "pnl"));
        Assert.Throws<InvalidOperationException>(() => ChartValues.Read(1e30, SnapshotKind.Decimal, "pnl"));
        Assert.Throws<InvalidOperationException>(() => ChartValues.Read(double.NaN, SnapshotKind.Decimal, "pnl"));
        Assert.Throws<InvalidOperationException>(() => ChartValues.Read(3.5, SnapshotKind.Integer, "n"));
    }
}
