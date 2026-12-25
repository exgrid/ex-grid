using System.Globalization;
using ExGrid;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;
using ExGrid.Selection;

namespace ExBoard.Tests;

/// <summary>
/// A Board's grid that gathers its rows into groups and totals them (ADR-0801): its rows, their figures and their words, what
/// a selected group stands for, and what a Board refuses of it. The Script Core's <c>grid-groups.test.ts</c> asks the same of
/// the TypeScript half; what the reader refuses and what the tool answers are the shared cases'.
/// </summary>
public sealed class GridGroupTests
{
    private const string Inputs = """
        "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "tradeId", "type": "text"},
            {"name": "pnl", "type": "decimal"}, {"name": "lots", "type": "integer"}, {"name": "price", "type": "double"}, {"name": "day", "type": "date"}]}}
        """;

    private const string Columns = """
        {"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"}, {"column": "tradeId", "header": "Trades", "aggregation": "count"},
        {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"}, {"column": "lots", "header": "Lots", "format": "0.0", "aggregation": "average"}
        """;

    private const string TwoLevels = """, "groupBy": ["desk", "trader"]""";

    private const string Linked = """
        , "links": [{"from": "blotter", "to": ["detail"], "on": ["desk", "trader"]}],
        "outputs": {"approved": {"from": "blotter", "on": ["tradeId"], "confirm": "Approve"}}
        """;

    private const string Withheld = "The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.";

    private static BoardReading Read(string members, string columns = Columns, string more = "") => BoardSpec.Read($$$"""
        {"version": 1, {{{Inputs}}},
         "views": [{"id": "blotter", "grid": {"data": "trades", "columns": [{{{columns}}}]{{{members}}}}},
             {"id": "detail", "grid": {"data": "trades", "columns": [{"column": "tradeId", "aggregation": "count"}, {"column": "desk"}, {"column": "pnl", "format": "0", "aggregation": "sum"}],
                 "groupBy": ["desk"]}}],
         "layout": [{"views": ["blotter"]}, {"views": ["detail"]}]{{{more}}}}
        """);

    private static Snapshot Trades(BoardReading board) => board.Input("trades")!.FromJson("""
        [{"desk": "Rates", "trader": "Ann", "tradeId": "t1", "pnl": 100.25, "lots": 10, "price": 0.5, "day": "2026-12-01"},
         {"desk": "FX", "trader": "Cho", "tradeId": "t2", "pnl": -40, "lots": 4, "price": null, "day": "2026-12-02"},
         {"desk": "Rates", "trader": "Bob", "tradeId": "t3", "pnl": 7, "lots": null, "price": 0.25, "day": "2026-12-01"},
         {"desk": "Rates", "trader": "Ann", "tradeId": null, "pnl": null, "lots": 1, "price": 1, "day": null},
         {"desk": null, "trader": "Dee", "tradeId": "t5", "pnl": null, "lots": null, "price": null, "day": "2026-12-02"}]
        """);

    private static BoundBoard Bind(string members, string columns = Columns, string more = "", CultureInfo? culture = null, BoardDiff? diff = null)
    {
        var board = Read(members, columns, more);
        return BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["trades"] = Trades(board) }, culture, diff);
    }

    private static BoundGridView Blotter(BoundBoard board) => (BoundGridView)board["blotter"];

    private static BoundGridView Detail(BoundBoard board) => (BoundGridView)board["detail"];

    private static string Shows(GridColumn<ShapedRow> column, ShapedRow row) => column.Value(row) is not { } value ? ""
        : column.Format is { } format ? format(value) : value.ToString()!;

    // The rows as the screen reads them, each cell's text.
    private static string[] Screen(BoundGridView view) =>
        [.. view.Source.Window.Select(row => $"{row.Kind}: {string.Join(" | ", view.Columns.Select(column => Shows(column, row)))}")];

    private static GridSelection Rows(params int[] rows)
    {
        var extent = new GridExtent(100, 3);
        var selection = GridSelection.Empty.Click(new CellPosition(rows[0], 0), extent);
        foreach (var row in rows.Skip(1))
            selection = selection.ToggleRange(new CellPosition(row, 0), extent);
        return selection;
    }

    [Fact] // ADR-0801: every group is closed at first, each shows its path and its figures, and the total is the last row
    public void Groups_are_closed_at_first_and_the_total_is_last()
    {
        var view = Blotter(Bind(TwoLevels));

        Assert.Equal(["Group: FX |  | 1 | -40.00 | 4.0", "Group: Rates |  | 2 | 107.25 | 5.5", "Group: (Blank) |  | 1 |  | ", "Total: Total |  | 4 | 67.25 | 5.0"], Screen(view));
        Assert.Equal(1, view.Grid!.PinnedTrailingRowCount);
        Assert.Equal("desk", view.Grid.RowToggleColumn);
        Assert.Equal([RowKind.Group, RowKind.Group, RowKind.Group, RowKind.Total], view.Source.Window.Select(ShapedGrid.KindOf));
        Assert.Equal(["Desk", "Trader", "Trades (count)", "P&L", "Lots (average)"], view.Columns.Select(column => column.Header));
    }

    [Fact] // ADR-0801: the levels the Board opens show their rows, an inner group its whole path, which its toggle is called by
    public void Open_levels_show_the_rows_under_their_groups()
    {
        var one = Blotter(Bind(TwoLevels + """, "openLevels": 1"""));
        Assert.Equal(["Group: FX |  | 1 | -40.00 | 4.0", "Group: FX | Cho | 1 | -40.00 | 4.0", "Group: Rates |  | 2 | 107.25 | 5.5", "Group: Rates | Ann | 1 | 100.25 | 5.5",
            "Group: Rates | Bob | 1 | 7.00 | ", "Group: (Blank) |  | 1 |  | ", "Group: (Blank) | Dee | 1 |  | ", "Total: Total |  | 4 | 67.25 | 5.0"], Screen(one));
        Assert.Equal(["FX", "FX, Cho", "Rates", "Rates, Ann", "Rates, Bob", "(Blank)", "(Blank), Dee", null], one.Source.Window.Select(one.Grid!.RowToggleLabel!));

        var two = Blotter(Bind(TwoLevels + """, "openLevels": 2"""));
        Assert.Equal(["Detail: FX | Cho | t2 | -40.00 | 4.0", "Detail: Rates | Ann | t1 | 100.25 | 10.0", "Detail: Rates | Ann |  |  | 1.0", "Detail: Rates | Bob | t3 | 7.00 | ", "Detail:  | Dee | t5 |  | "],
            Screen(two).Where(row => row.StartsWith("Detail", StringComparison.Ordinal)));
    }

    [Theory] // ADR-0801: a sort orders the groups by their own figures, a count in a column of text among them
    [InlineData("pnl", "Descending", "Rates,FX,(Blank)")]
    [InlineData("pnl", "Ascending", "FX,Rates,(Blank)")]
    [InlineData("tradeId", "Descending", "Rates,FX,(Blank)")]
    [InlineData("desk", "Descending", "Rates,FX,(Blank)")]
    public void A_sort_orders_the_groups_by_their_figures(string column, string direction, string expected)
    {
        var view = Blotter(Bind($$"""{{TwoLevels}}, "sorts": [{"column": "{{column}}", "direction": "{{direction}}"}]"""));
        Assert.Equal(expected, string.Join(",", view.Source.Window.Where(row => row.Kind == RowKind.Group).Select(row => Shows(view.Columns[0], row))));
    }

    [Fact] // ADR-0801: a filter is applied before the rows are gathered, so a figure is of the rows the grid holds
    public void A_filter_is_applied_before_the_rows_are_gathered()
    {
        static string By(string trader) => TwoLevels + """, "filter": {"columns": {"trader": {"combinator": "And", "clauses": [{"operator": "Equals", "value": {"type": "String", "value": "WHO"}}]}}}""".Replace("WHO", trader, StringComparison.Ordinal);
        Assert.Equal(["Group: Rates |  | 1 | 100.25 | 5.5", "Total: Total |  | 1 | 100.25 | 5.5"], Screen(Blotter(Bind(By("Ann")))));

        var none = Bind(By("Zed"), more: Linked);
        Assert.Equal(["Total: Total |  |  |  | "], Screen(Blotter(none)));
        // The total of no row selects nothing.
        Assert.False(none.Select("blotter", Rows(0)));
        Assert.Null(Blotter(none).Withheld);
        Assert.Null(none.Confirm("approved"));
    }

    [Fact] // ADR-0801: a list without groups has one total row, its word in the first column shown with no figure
    public void A_list_without_groups_has_one_total_row()
    {
        var view = Blotter(Bind("", """{"column": "pnl", "format": "0.00", "aggregation": "min"}, {"column": "trader"}, {"column": "desk"}"""));
        Assert.Equal("Total: -40.00 | Total | ", Screen(view)[^1]);
        Assert.Null(view.Grid!.RowToggleColumn);
        Assert.Null(view.Grid.RowToggleLabel);
        Assert.Null(view.Grid.Source.Groups);

        Assert.True(view.Hide("trader"));
        Assert.Equal("Total: -40.00 | Total", Screen(view)[^1]);
        Assert.True(view.Resize(new ColumnWidthChange("desk", 200)));
        Assert.Equal("Total: -40.00 | Total", Screen(view)[^1]);
    }

    [Fact] // ADR-0801, ADR-0721: a figure is toned by its column's tone and a count by none, and a column resized keeps its tone
    public void A_figure_is_toned_by_its_columns_tone()
    {
        var view = Blotter(Bind(""", "groupBy": ["desk"]""", """{"column": "desk"}, {"column": "pnl", "format": "0", "tone": "sign", "aggregation": "sum"}, {"column": "lots", "tone": "sign", "aggregation": "count"}"""));
        Assert.True(view.Resize(new ColumnWidthChange("pnl", 200)));
        CellTone?[] Tones(int column) => [.. view.Source.Window.Select(row => view.Columns[column].Value(row) is { } value ? view.Columns[column].Tone!(value) : (CellTone?)null)];
        Assert.Equal([CellTone.Negative, CellTone.Positive, null, CellTone.Positive], Tones(1));
        Assert.Equal([CellTone.None, CellTone.None, null, CellTone.None], Tones(2));
    }

    [Fact] // ADR-0801: a figure is exact, in its text and in what a copy carries, and a path is written by its columns' formats
    public void A_figure_is_exact_and_a_path_is_written_by_its_columns_formats()
    {
        var board = Read(""", "groupBy": ["day"], "openLevels": 1""", """{"column": "day", "format": "dd/mm/yyyy"}, {"column": "pnl", "format": "#,##0.00", "aggregation": "sum"}, {"column": "price", "format": "0.0", "aggregation": "sum"}""");
        var trades = board.Input("trades")!.FromJson("""
            [{"desk": "a", "trader": "", "tradeId": "", "pnl": "9000000000000.11", "lots": 1, "price": 0.1, "day": "2026-12-01"},
             {"desk": "a", "trader": "", "tradeId": "", "pnl": "1000000000000.01", "lots": 1, "price": 0.2, "day": "2026-12-01"}]
            """);
        var view = Blotter(BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["trades"] = trades }, CultureInfo.GetCultureInfo("de-DE")));

        Assert.Equal(["Group: 01/12/2026 | 10.000.000.000.000,12 | 0,3", "Detail: 01/12/2026 | 9.000.000.000.000,11 | 0,1", "Detail: 01/12/2026 | 1.000.000.000.000,01 | 0,2",
            "Total: Total | 10.000.000.000.000,12 | 0,3"], Screen(view));
        var figures = view.Source.Window[^1].Figures;
        Assert.Equal("10000000000000.12", figures["pnl"].ToString());
        Assert.Equal("0.30000000000000004", figures["price"].ToString());
        Assert.Equal("10,000,000,000,000.12", figures["pnl"].Text());
        Assert.Equal(["01/12/2026"], view.Grid!.PathOf(view.Source.Window[0]));
        Assert.Throws<ArgumentException>(() => view.Grid.PathOf(view.Source.Window[^1]));
    }

    [Fact] // ADR-0801: a row that stands for others is none of the Snapshot's, and says so where it is read as one
    public void A_groups_row_is_none_of_the_Snapshots()
    {
        var view = Blotter(Bind(""", "groupBy": ["desk"], "openLevels": 1"""));
        var (group, detail, total) = (view.Source.Window[2], view.Source.Window[3], view.Source.Window[^1]);
        Assert.Throws<InvalidOperationException>(() => group.Page);
        Assert.Throws<InvalidOperationException>(() => group.At);
        Assert.Throws<InvalidOperationException>(() => total.Position);
        Assert.Equal((0, true, 3), (group.Level, group.IsOpen, group.Rows.Count));
        Assert.Equal(["Rates"], group.Path);
        Assert.Same(detail, group.Rows[0]);
        Assert.Equal((5, 0, false), (total.Rows.Count, total.Path.Count, total.IsOpen));
        Assert.Equal((RowKind.Detail, 0, 0, 0), (detail.Kind, detail.Rows.Count, detail.Figures.Count, detail.Position));
    }

    [Fact] // ADR-0801: a group opened or closed changes no row, so the total is the same row, which the grid does not paint again
    public void Opening_a_group_leaves_the_total_as_it_was()
    {
        var view = Blotter(Bind(TwoLevels));
        var groups = view.Grid!.Source.Groups!;
        var (rates, total) = (view.Source.Window[1], view.Source.Window[^1]);

        groups.SetOpen(rates, true);
        Assert.Equal(["Group: Rates |  | 2 | 107.25 | 5.5", "Group: Rates | Ann | 1 | 100.25 | 5.5", "Group: Rates | Bob | 1 | 7.00 | "], Screen(view)[1..4]);
        Assert.Same(total, view.Source.Window[^1]);
        Assert.True(groups.IsOpen(view.Source.Window[1]));
    }

    [Fact] // ADR-0801: a column the rows are grouped by cannot be hidden, and any other can
    public void A_grouped_column_cannot_be_hidden()
    {
        var view = Blotter(Bind(TwoLevels));
        Assert.False(view.Hide("desk"));
        Assert.False(view.Hide("trader"));
        Assert.True(view.Hide("tradeId"));
        Assert.Equal("Total: Total |  | 67.25 | 5.0", Screen(view)[^1]);
    }

    [Fact] // ADR-0801: a selected group, open or closed, narrows by its rows, and the total by every row the grid shows
    public void A_selected_group_narrows_by_its_rows()
    {
        var board = Bind(TwoLevels, more: Linked);
        board.Select("blotter", Rows(1));
        Assert.Equal(["Group: 2 | Rates | 107", "Total: 2 | Total | 107"], Screen(Detail(board)));
        board.Select("blotter", Rows(0, 2));
        Assert.Equal(["Group: 1 | FX | -40", "Group: 1 | (Blank) | ", "Total: 2 | Total | -40"], Screen(Detail(board)));
        board.Select("blotter", Rows(3));
        Assert.Equal(4, Screen(Detail(board)).Length);
        board.Select("blotter", GridSelection.Empty);
        Assert.Equal(4, Screen(Detail(board)).Length);
        Assert.Equal([["Rates", "Ann"], ["Rates", "Bob"]], board.ConditionOf(board.Board.Links[0], Rows(1))!.Values);
    }

    [Fact] // ADR-0801: a group is handed on only when every row of it is selected, and the reason is said
    public void A_group_is_handed_on_only_with_every_row_of_it()
    {
        var board = Bind(""", "groupBy": ["desk"], "openLevels": 1""", more: Linked);
        var view = Blotter(board);
        string? Handed() => board.Confirm("approved")?.ToJson();
        Assert.Equal(9, view.Source.Window.Count);

        board.Select("blotter", Rows(1, 3));
        Assert.Null(view.Withheld);
        Assert.Contains("""values":[["t2"],["t1"]]""", Handed(), StringComparison.Ordinal);
        // The group and two of its three rows: nothing is handed on, and it narrows all the same by every row under it.
        board.Select("blotter", Rows(1, 2, 3, 4));
        Assert.Equal(Withheld, view.Withheld);
        Assert.False(board.CanConfirm("approved"));
        Assert.Null(Handed());
        Assert.Equal("Total: 3 | Total | 67", Screen(Detail(board))[^1]);
        board.Select("blotter", Rows(2, 3, 4, 5));
        Assert.Null(view.Withheld);
        Assert.Contains("""values":[["t1"],["t3"],[null]]""", Handed(), StringComparison.Ordinal);
        board.Select("blotter", Rows(0, 1, 2, 3, 4, 5, 6, 7, 8));
        Assert.Contains("""values":[["t2"],["t1"],["t3"],[null],["t5"]]""", Handed(), StringComparison.Ordinal);
        board.Select("blotter", Rows(1, 8));
        Assert.Equal("The selection holds the total, and not every row it counts. Select the rows to hand on.", view.Withheld);
        Assert.Null(Handed());
        board.Select("blotter", GridSelection.Empty);
        Assert.Null(view.Withheld);
    }

    [Fact] // ADR-0801, ADR-0722: a Diff that hid a column the Board now groups by shows it, and keeps what else the user changed
    public void A_hidden_column_the_Board_groups_by_is_shown_again()
    {
        var board = Bind(TwoLevels, diff: BoardDiff.Read("""
            {"version":1,"views":{"blotter":{"grid":{"viewState":{"version":1,"columns":[{"column":"trader","width":"Auto","pinned":false},
             {"column":"pnl","width":90,"pinned":false}],"sorts":[]},"hidden":["desk","lots","tradeId"],"kinds":{}}}}}
            """));
        var view = Blotter(board);
        Assert.Equal(["desk", "trader", "pnl"], view.Columns.Select(column => column.Name));
        Assert.Equal(["lots", "tradeId"], view.Hidden);
        Assert.Equal(["views.blotter.grid.hidden: the Board groups this grid by column 'desk'."], board.Dropped);
        Assert.Equal("Total: Total |  | 67.25", Screen(view)[^1]);
    }

    [Fact] // ADR-0801: what the user opened and closed is in the Diff by the groups' own values, and opens again from it
    public void Opened_groups_are_in_the_Diff()
    {
        const string Kinds = """{"column": "desk"}, {"column": "pnl", "format": "0.00"}, {"column": "day"}, {"column": "tradeId", "aggregation": "count"}""";
        const string Levels = """, "groupBy": ["desk", "day", "pnl"], "openLevels": 2""";
        var bound = Bind(Levels, Kinds);
        var view = Blotter(bound);
        var groups = view.Grid!.Source.Groups!;
        Assert.True(bound.Diff.IsEmpty);
        ShapedRow Row(string text) => view.Source.Window[Array.IndexOf(Screen(view), text)];

        groups.SetOpen(Row("Group: Rates | 100.25 | 2026-12-01 | 1"), true);
        groups.SetOpen(Row("Group: (Blank) |  |  | 1"), false);
        groups.SetOpen(Row("Group: FX |  |  | 1"), false);
        groups.SetOpen(Row("Group: FX |  |  | 1"), true);
        var change = bound.Diff.Grids["blotter"].Groups!;
        Assert.Equal(["desk", "day", "pnl"], change.By);
        Assert.Equal(2, change.OpenLevels);
        Assert.Equal([["Rates", new DateTime(2026, 12, 1), 100.25m], [null]], change.Toggled);
        Assert.Contains(""""kinds":{"day":"date","desk":"text","pnl":"decimal"},"groups":{"by":["desk","day","pnl"],"openLevels":2,"toggled":[["Rates","2026-12-01",100.25],[null]]}}"""",
            bound.Diff.ToJson(), StringComparison.Ordinal);

        var again = Bind(Levels, Kinds, diff: BoardDiff.Read(bound.Diff.ToJson()));
        Assert.Empty(again.Dropped);
        Assert.Equal(Screen(view), Screen(Blotter(again)));
        Assert.True(again.Diff.SameAs(bound.Diff));
    }

    [Fact] // ADR-0801, ADR-0722: the groups opened stay open over a Board that groups alike, and over one that does not are dropped
    public void Opened_groups_follow_a_Board_sent_again()
    {
        var bound = Bind(TwoLevels);
        var view = Blotter(bound);
        view.Grid!.Source.Groups!.SetOpen(view.Source.Window[0], true);
        BoardDiffReading Since(string members) => bound.Diff.Since(bound.Board, Read(members));

        var sorted = Since($$"""{{TwoLevels}}, "sorts": [{"column": "pnl", "direction": "Descending"}]""");
        Assert.Empty(sorted.Dropped);
        Assert.Equal([["FX"]], sorted.Diff.Grids["blotter"].Groups!.Toggled);
        foreach (var members in new[] { """, "groupBy": ["trader", "desk"]""", $"""{TwoLevels}, "openLevels": 1""", "" })
        {
            var anew = Since(members);
            Assert.Equal(["views.blotter.grid.groups: the Board groups this grid anew."], anew.Dropped);
            Assert.Null(anew.Diff.Grids["blotter"].Groups);
            Assert.Equal(anew.Dropped, bound.Diff.FitTo(Read(members)).Dropped);
        }
    }

    [Fact] // ADR-0801: the groups of a Diff are refused where no grid could have them
    public void Groups_no_grid_could_have_are_refused()
    {
        Assert.Throws<ArgumentException>(() => new BoardGridGroups([], 0, []));
        Assert.Throws<ArgumentException>(() => new BoardGridGroups(["desk", "desk"], 0, []));
        Assert.Throws<ArgumentOutOfRangeException>(() => new BoardGridGroups(["desk"], 2, []));
        Assert.Throws<ArgumentException>(() => new BoardGridGroups(["desk"], 0, [["Rates", "Ann"]]));
        Assert.Equal([["Rates"], [null]], new BoardGridGroups(["desk"], 0, [["Rates"], ["rates"], [null]]).Toggled);
        Assert.Contains("column 'desk', whose kind is not given",
            Assert.Throws<ArgumentException>(() => new BoardGridChange(new GridViewState([], [], null), [], null, new BoardGridGroups(["desk"], 0, [["Rates"]]))).Message, StringComparison.Ordinal);
    }

    [Theory] // ADR-0801: a grid over an input held on a server takes neither groups nor figures, at the member's own path
    [InlineData(TwoLevels, "views[0].grid.groupBy")]
    [InlineData("", "views[0].grid.columns[2].aggregation")]
    public async Task A_grid_over_a_server_is_refused_its_groups(string members, string path)
    {
        var board = Read(members);
        var source = new BoardSource(_ => ValueTask.FromResult(DataShape.Of(Trades(board))), (_, _) => throw new InvalidOperationException("A refused grid asks for no page."));
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(
            async () => await BoundBoard.BindAsync(board, new Dictionary<string, Snapshot>(), new Dictionary<string, BoardSource> { ["trades"] = source }, cancellationToken: TestContext.Current.CancellationToken));
        Assert.Equal(path, refused.Path);
        Assert.Equal("Input 'trades' is held on a server, whose rows a grid reads a page at a time and cannot group or total; a pivot over it asks the source for its figures.", refused.Message);
    }
}
