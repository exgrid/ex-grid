using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExBoard.Tests;

/// <summary>
/// ADR-0370 section 1: Blazor's Script ExBoard hands its Script Core the Board as JSON, so a Board read in .NET is written
/// back to JSON that reads as the same Board: every part, each written by the writer of what it holds. Every accepted
/// shared case is also held to this (<see cref="Cases.BoardSpecCaseTests"/>).
/// </summary>
public class BoardSpecWritingTests
{
    /// <summary>That <paramref name="board"/> written and read again is the same Board, and writes the same JSON again.</summary>
    internal static void AssertWrittenWhole(BoardReading board)
    {
        var written = BoardSpec.Write(board);
        var again = BoardSpec.Read(written);
        Assert.Equal(written, BoardSpec.Write(again));
        Assert.Equal(board.Title, again.Title);
        Assert.Equal(board.Inputs.Select(i => (i.Name, Columns: string.Join(",", i.Columns.Select(c => $"{c.Name}:{c.Kind}")))),
            again.Inputs.Select(i => (i.Name, Columns: string.Join(",", i.Columns.Select(c => $"{c.Name}:{c.Kind}")))));
        // ADR-0802: the formulas cross, since the Script Core computes them for the drawing.
        Assert.Equal(board.Inputs.Select(i => string.Join(",", i.Computed.Select(c => $"{c.Name}{c.Formula}"))),
            again.Inputs.Select(i => string.Join(",", i.Computed.Select(c => $"{c.Name}{c.Formula}"))));
        Assert.Equal(board.Views.Select(Said), again.Views.Select(Said));
        Assert.Equal(board.Layout.Select(r => (string.Join(",", r.Cells), r.Height)), again.Layout.Select(r => (string.Join(",", r.Cells), r.Height)));
        Assert.Equal(board.Links.Select(l => $"{l.From}>{string.Join(",", l.To)}:{string.Join(",", l.On)}:{l.By}"), again.Links.Select(l => $"{l.From}>{string.Join(",", l.To)}:{string.Join(",", l.On)}:{l.By}"));
        Assert.Equal(board.Sync.Select(together => string.Join(",", together)), again.Sync.Select(together => string.Join(",", together)));
        Assert.Equal(board.Outputs, again.Outputs, (a, b) => a.Name == b.Name && a.From == b.From && a.On.SequenceEqual(b.On) && a.Confirm == b.Confirm);
    }

    private static string Said(BoardView view) => view switch
    {
        BoardGridView grid => $"{view.Id}|{view.Title}|grid {grid.Grid.Data} {string.Join(",", grid.Grid.Columns)} {GridViewStateJson.Write(grid.Grid.ViewState)} "
            + $"by {string.Join(",", grid.Grid.GroupBy)} open {grid.Grid.OpenLevels} total {grid.Grid.GrandTotalRow} highlighting {string.Join(";", GridHighlighting.Said(grid.Highlight, name => name, null))} "
            + $"trends {string.Join(";", grid.Trends.Select(trend => trend is GridTrendOfColumns { Of: var of } ? $"{trend.Column} {trend.Drawing} of {string.Join(",", of)}" : $"{trend}"))}",
        BoardPivotView pivot => $"{view.Id}|{view.Title}|pivot {pivot.Input} {PivotLayoutJson.Write(pivot.Layout)}",
        BoardChartView chart => $"{view.Id}|{view.Title}|chart {chart.Spec}",
        BoardPivotChartView chart => $"{chart.Chart} of {string.Join(",", chart.Data)}",
        BoardFigureView figure => $"{view.Id}|{view.Title}|figure {Cases.BoardSpecCaseTests.Figure(figure.Figure).ToJsonString()}",
        BoardSheetView sheet => $"{view.Id}|{view.Title}|sheet {string.Join(",", sheet.Data)} {Cases.BoardSpecCaseTests.Sheets(sheet.Sheet).ToJsonString()}",
        _ => throw new InvalidOperationException(view.GetType().Name),
    };

    [Fact] // ADR-0896: what a grid highlights crosses as it was read, a day and a time each as written
    public void ADR0896_a_grid_is_written_with_what_it_highlights()
    {
        var board = BoardSpec.Read("""
            {"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
             "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "0"}],
                 "highlight": [{"when": {"pnl": {"to": -100000.50}, "day": {"from": "2026-12-01", "to": "2026-12-31T17:30:00"}}, "look": "bad"},
                               {"when": {"desk": ["Rates", null]}, "columns": ["desk"], "look": "warning"},
                               {"columns": ["pnl"], "paint": "highGood"}]}}],
             "layout": [{"views": ["blotter"]}]}
            """);
        Assert.Equal(3, Assert.IsType<BoardGridView>(board.Views[0]).Highlight.Count);
        AssertWrittenWhole(board);
    }

    [Fact] // ADR-0958: a column's trend crosses as it was read, its period and its drawing written out
    public void ADR0958_a_grid_is_written_with_its_columns_trends()
    {
        var board = BoardSpec.Read("""
            {"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"},
                                                             {"name": "jan", "type": "decimal"}, {"name": "feb", "type": "decimal"}]}},
             "views": [{"id": "desks", "grid": {"data": "trades", "groupBy": ["desk"], "columns": [
                 {"column": "desk"},
                 {"column": "pnl", "format": "0", "aggregation": "sum", "trend": {"by": "day", "every": "month", "as": "columns"}},
                 {"column": "jan", "format": "0", "aggregation": "max", "trend": {"by": "day"}},
                 {"column": "feb", "format": "0", "trend": {"of": ["jan", "feb"], "as": "winLoss"}}]}}],
             "layout": [{"views": ["desks"]}]}
            """);
        Assert.Equal([new GridTrendAlong("pnl", GridTrendDrawing.Columns, "day", SnapshotKind.Date, TrendPeriod.Month), new GridTrendAlong("jan", GridTrendDrawing.Line, "day", SnapshotKind.Date, TrendPeriod.Day)],
            Assert.IsType<BoardGridView>(board.Views[0]).Trends.OfType<GridTrendAlong>());
        AssertWrittenWhole(board);
    }

    [Fact] // ADR-0370 section 1, ADR-0342: a grid's headers, formats, widths, pinning, sorts and filter cross as they were read
    public void ADR0370_a_grid_is_written_with_its_View_State() => AssertWrittenWhole(BoardSpec.Read("""
        {"version": 1, "title": "Desk P&L",
         "inputs": {"trades": {"columns": [{"name": "id", "type": "integer"}, {"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
         "views": [{"id": "blotter", "title": "Trades", "grid": {"data": "trades",
                      "columns": [{"column": "id", "pinned": true}, {"column": "desk", "header": "Desk", "width": 140},
                                  {"column": "pnl", "header": "P&L", "format": "#,##0.00", "width": 90}, {"column": "day", "format": "yyyy-mm-dd"}],
                      "sorts": [{"column": "pnl", "direction": "Descending"}],
                      "filter": {"columns": {"desk": {"combinator": "And", "clauses": [{"operator": "Equals", "value": {"type": "String", "value": "Rates & <FX>"}}]}}}}},
                   {"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}},
                   {"id": "curve", "title": "Curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}]}}],
         "layout": [{"views": ["blotter", "byDesk"], "widths": [2, 1], "height": 360}, {"views": ["curve"]}],
         "links": [{"from": "blotter", "to": ["curve"], "on": ["desk"]}],
         "outputs": {"chosen": {"from": "blotter", "on": ["id"], "confirm": "Book these"}}}
        """));

    [Theory] // ADR-0801: what a grid groups by, opens and totals crosses as it was read, a total row left out among it
    [InlineData(""", "groupBy": ["desk", "day"], "openLevels": 2""")]
    [InlineData(""", "groupBy": ["desk"], "openLevels": 1, "grandTotalRow": false""")]
    [InlineData("")]
    public void ADR0801_a_grids_groups_are_written(string groups) => AssertWrittenWhole(BoardSpec.Read($$$"""
        {"version": 1, "inputs": {"trades": {"columns": [{"name": "id", "type": "integer"}, {"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}},
         "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "day"}, {"column": "id", "aggregation": "count"},
             {"column": "pnl", "format": "#,##0.00", "tone": "sign", "aggregation": "average"}]{{{groups}}}}}],
         "layout": [{"views": ["blotter"]}]}
        """));

    [Fact] // ADR-0801: a Board that groups nothing is written as it was before there were groups
    public void ADR0801_a_grid_without_groups_writes_none_of_their_members()
    {
        var written = BoardSpec.Write(BoardSpec.Read("""
            {"version": 1, "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}]}},
             "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}]}}], "layout": [{"views": ["blotter"]}]}
            """));
        Assert.DoesNotContain("groupBy", written, StringComparison.Ordinal);
        Assert.DoesNotContain("openLevels", written, StringComparison.Ordinal);
        Assert.DoesNotContain("grandTotalRow", written, StringComparison.Ordinal);
    }
}
