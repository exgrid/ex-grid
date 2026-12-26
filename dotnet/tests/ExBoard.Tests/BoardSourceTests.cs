using Bunit;
using ExChart;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExGrid.Selection;
using ExPivot.Engine;

namespace ExBoard.Tests;

/// <summary>A Board over sources held where the data lives (ADR-0343).</summary>
public sealed class BoardSourceTests : BunitContext
{
    private const string Inputs = """
        "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "day", "type": "date"}]}}
        """;

    private const string Blotter = """{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "#,##0"}]}}""";
    private const string Other = """{"id": "other", "grid": {"data": "trades", "columns": [{"column": "desk"}]}}""";
    private const string Pivot = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}""";
    private const string Chart = """{"id": "curve", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "day", "y": "pnl"}]}}""";

    private static BoardReading Board(string views, string links = "", string outputs = "")
    {
        var ids = System.Text.RegularExpressions.Regex.Matches(views, "\"id\": (\"[A-Za-z]+\"), \"(grid|pivot|chart)\"").Select(m => m.Groups[1].Value);
        return BoardSpec.Read($$"""
            {"version": 1, {{Inputs}}, "views": [{{views}}], "layout": [{"views": [{{string.Join(", ", ids)}}]}],
             "links": [{{links}}]{{(outputs.Length == 0 ? "" : $", \"outputs\": {{{outputs}}}")}}}
            """);
    }

    private static readonly BoardInput Trades = new("trades", [new("desk", SnapshotKind.Text), new("pnl", SnapshotKind.Decimal), new("day", SnapshotKind.Date)]);

    /// <summary>A server holding the trades: it answers its shape, and each query under the narrowing it is handed.</summary>
    private sealed class Server
    {
        public Snapshot Held { get; } = Held7();

        private static Snapshot Held7()
        {
            var builder = new SnapshotColumnsBuilder { Version = 7 };
            var desk = builder.Text("desk");
            var pnl = builder.Decimal("pnl");
            var day = builder.Date("day");
            foreach (var (d, p, n) in new[] { ("Rates", 100m, 19), ("FX", 200m, 20), ("Rates", 300m, 21), ("Credit", 400m, 22) })
            {
                desk.Append(d);
                pnl.Append(p);
                day.Append(new DateOnly(2026, 10, n));
            }
            return builder.Build();
        }

        public DataShape Shape { get; set; } = DataShape.Of(Trades.FromJson("[]"));

        public List<BoardQuery> Asked { get; } = [];

        public List<IReadOnlyList<LinkCondition>> Reports { get; } = [];

        public int ShapeAsked { get; private set; }

        public List<BoardChartQuery> Charted { get; } = [];

        // Each chart query answered by a task the test may hold, in the order asked; null answers at once.
        public Func<BoardChartQuery, Task>? HoldChart { get; set; }

        // The version a chart's answer names; null names the held data's own.
        public long? ChartVersion { get; set; }

        public List<BoardCellsQuery> Cells { get; } = [];

        // Each cells query answered by a task the test may hold; null answers at once.
        public Func<BoardCellsQuery, Task>? HoldCells { get; set; }

        public BoardSource Source(bool reports = true, bool thins = true, bool under = true) => new(_ => { ShapeAsked++; return ValueTask.FromResult(Shape); }, (query, _) =>
        {
            Asked.Add(query);
            var through = Narrowing.Positions(Held, query.Narrowing);
            var start = Math.Min(query.Grid.Range.Start, through.Count);
            var count = Math.Min(query.Grid.Range.Count, through.Count - start);
            return ValueTask.FromResult(new ShapedPage(Narrowing.Copy(Held, through.GetRange(start, count)), start, through.Count));
        })
        {
            Pivot = reports ? narrowing =>
            {
                Reports.Add(narrowing);
                return PivotSource.From(Narrowing.Copy(Held, Narrowing.Positions(Held, narrowing)));
            } : null,
            Thin = thins ? async (query, _) =>
            {
                Charted.Add(query);
                if (HoldChart is { } hold)
                    await hold(query);
                var through = Narrowing.Copy(Held, Narrowing.Positions(Held, query.Narrowing));
                return ChartSource.Thin(new SnapshotChartData(through), query.Chart, ChartVersion ?? Held.Version);
            } : null,
            Under = under ? async (query, _) =>
            {
                Cells.Add(query);
                if (HoldCells is { } hold)
                    await hold(query);
                return BoardSource.ValuesUnder(Held, query);
            } : null,
        };
    }

    private static readonly Dictionary<string, Snapshot> NoData = [];

    private static Task<BoundBoard> Bind(BoardReading board, Server server, bool reports = true, bool thins = true, bool under = true, BoardDiff? diff = null) =>
        BoundBoard.BindAsync(board, NoData, new Dictionary<string, BoardSource> { ["trades"] = server.Source(reports, thins, under) }, diff: diff, cancellationToken: Xunit.TestContext.Current.CancellationToken);

    private static GridSelection Rows(int top, int bottom) =>
        GridSelection.Reported([new SelectionRange(top, 0, bottom - top + 1, 1)], new(top, 0), 0);

    [Fact] // ADR-0343 with ADR-0341: the source's shape is asked and checked before any row is fetched
    public async Task A_source_of_another_shape_is_refused_before_any_row_is_fetched()
    {
        var server = new Server { Shape = new DataShape([new("desk", SnapshotKind.Text), new("pnl", SnapshotKind.Double), new("day", SnapshotKind.Date)]) };

        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board(Blotter), server));

        Assert.Equal("inputs.trades", refused.Path);
        Assert.Contains("'pnl'", refused.Message, StringComparison.Ordinal);
        Assert.Equal(1, server.ShapeAsked);
        Assert.Empty(server.Asked);
    }

    [Fact] // ADR-0343: an input bound both to a Snapshot and to a source is refused, never one chosen
    public async Task An_input_bound_twice_is_refused()
    {
        var server = new Server();
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => BoundBoard.BindAsync(Board(Blotter),
            new Dictionary<string, Snapshot> { ["trades"] = server.Held }, new Dictionary<string, BoardSource> { ["trades"] = server.Source() },
            cancellationToken: Xunit.TestContext.Current.CancellationToken));
        Assert.Equal("inputs.trades", refused.Path);
    }

    [Fact] // ADR-0343: a grid's rows are fetched, and a link hands its condition to the source to execute
    public async Task A_link_hands_the_source_its_condition_and_the_view_is_asked_again()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Other}, {Pivot}", """{"from": "blotter", "to": ["other", "byDesk"], "on": ["desk"]}"""), server);
        var blotter = (BoundGridView)board["blotter"];
        var other = (BoundGridView)board["other"];
        Assert.Null(blotter.Grid);
        Assert.Equal(["Rates", "FX", "Rates", "Credit"], blotter.Source.Window.Select(r => (string)blotter.Columns[0].Value(r)!));
        Assert.All(server.Asked, q => Assert.Empty(q.Narrowing));
        Assert.Empty(Assert.Single(server.Reports));

        Assert.True(board.Select("blotter", Rows(0, 0)));

        var asked = server.Asked[^1];
        Assert.Equal("other", asked.View);
        Assert.Equal([["Rates"]], Assert.Single(asked.Narrowing).Values);
        Assert.Equal(["Rates", "Rates"], other.Source.Window.Select(r => (string)other.Columns[0].Value(r)!));
        var pivot = (BoundPivotView)board["byDesk"];
        Assert.Null(pivot.Source);
        Assert.Equal([["Rates"]], Assert.Single(server.Reports[^1]).Values);
        Assert.Same(pivot.ReportSource, pivot.ReportSource);

        // The selection let go, the narrowing goes with it, and the views are asked for the whole again.
        Assert.True(board.Select("blotter", GridSelection.Empty));
        Assert.Empty(server.Asked[^1].Narrowing);
        Assert.Empty(server.Reports[^1]);
        Assert.Equal(4, other.Source.Window.Count);
    }

    [Fact] // ADR-0343 / spine rule 1: a selection reaching rows not fetched narrows nothing, hands nothing on, and says so
    public async Task A_selection_past_the_rows_fetched_narrows_nothing_and_says_so()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Other}", """{"from": "blotter", "to": ["other"], "on": ["desk"]}""",
            """ "review": {"from": "blotter", "on": ["desk"], "confirm": "Send"} """), server);
        var asked = server.Asked.Count;

        Assert.False(board.Select("blotter", Rows(2, 900)));

        Assert.Equal(asked, server.Asked.Count);
        Assert.False(board.CanConfirm("review"));
        Assert.Null(board.Confirm("review"));
        Assert.Equal("The selection reaches rows not fetched from the source, so it narrows nothing and hands nothing on.", ((BoundGridView)board["blotter"]).Unread);

        // A selection of rows fetched is read again, and what was said of the last one goes.
        Assert.True(board.Select("blotter", Rows(1, 1)));
        Assert.Null(((BoundGridView)board["blotter"]).Unread);
    }

    [Fact] // ADR-0343 with ADR-0340 Q6: an output from a fetched grid carries the version its rows were read at
    public async Task An_output_from_a_fetched_grid_carries_the_version_of_its_page()
    {
        var server = new Server();
        var board = await Bind(Board(Blotter, outputs: """ "review": {"from": "blotter", "on": ["desk"], "confirm": "Send"} """), server);

        board.Select("blotter", Rows(1, 2));
        var output = board.Confirm("review")!;

        Assert.Equal(7, output.SourceVersion);
        Assert.Equal([["FX"], ["Rates"]], output.Condition.Values);
        Assert.Equal(3, output.Take(server.Held).RowCount);
    }

    [Fact] // ADR-0345: a link from a pivot over a source that answers no values under cells is refused by path
    public async Task A_link_from_a_pivot_whose_source_answers_nothing_under_cells_is_refused()
    {
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), new Server(), under: false));
        Assert.Equal("links[0].from", refused.Path);
        Assert.Equal("Pivot 'byDesk' is over input 'trades', held on a server, where the rows under a cell are, and its source answers no values under cells (BoardSource.Under).", refused.Message);
    }

    private static PivotCellItems Desk(string desk) => new([new PivotFieldItem("desk", PivotItemKey.Text(desk))], []);

    [Fact] // ADR-0345: cells selected in a pivot over a server ask the source for the values under them, and narrow by its answer
    public async Task Cells_selected_in_a_server_pivot_ask_the_source_for_the_values_under_them()
    {
        var server = new Server();
        var board = await Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), server);
        var blotter = (BoundGridView)board["blotter"];

        Assert.True(await board.SelectCellsAsync("byDesk", [Desk("Rates")], Xunit.TestContext.Current.CancellationToken));

        var asked = Assert.Single(server.Cells);
        Assert.Equal("byDesk", asked.View);
        Assert.Equal(["desk"], asked.On);
        Assert.Same(((BoundPivotView)board["byDesk"]).Layout, asked.Layout);
        Assert.Empty(asked.Narrowing);
        Assert.Equal([["Rates"]], board.ConditionOf(board.Board.Links[0])!.Values);
        Assert.Equal([["Rates"]], Assert.Single(server.Asked[^1].Narrowing).Values);
        Assert.Equal(["Rates", "Rates"], blotter.Source.Window.Select(r => (string)blotter.Columns[0].Value(r)!));

        // A selection let go asks nothing, and takes the narrowing away.
        Assert.True(await board.SelectCellsAsync("byDesk", [], Xunit.TestContext.Current.CancellationToken));
        Assert.Single(server.Cells);
        Assert.Null(board.ConditionOf(board.Board.Links[0]));
    }

    [Fact] // ADR-0345: a pivot over a server cannot be read at once, so the synchronous selection refuses it
    public async Task The_synchronous_selection_refuses_a_server_pivot()
    {
        var board = await Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), new Server());
        Assert.Throws<InvalidOperationException>(() => board.SelectCells("byDesk", [Desk("FX")]));
    }

    [Fact] // ADR-0345 / spine rule 6: the answer for a selection a later one replaced narrows nothing, whichever comes first
    public async Task An_answer_for_a_replaced_selection_narrows_nothing()
    {
        var server = new Server();
        var board = await Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), server);
        var held = new List<TaskCompletionSource>();
        server.HoldCells = _ =>
        {
            var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            held.Add(gate);
            return gate.Task;
        };

        var first = board.SelectCellsAsync("byDesk", [Desk("Rates")], Xunit.TestContext.Current.CancellationToken);
        var second = board.SelectCellsAsync("byDesk", [Desk("FX")], Xunit.TestContext.Current.CancellationToken);
        held[1].SetResult();
        Assert.True(await second);
        held[0].SetResult();
        Assert.False(await first);

        Assert.Equal([["FX"]], board.ConditionOf(board.Board.Links[0])!.Values);
    }

    [Fact] // ADR-0345 / spine rule 1: a source that fails the newest selection lets its links go, so no view stays narrowed by the one before
    public async Task A_source_that_fails_the_selection_lets_its_links_go()
    {
        var server = new Server();
        var board = await Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), server);
        Assert.True(await board.SelectCellsAsync("byDesk", [Desk("Rates")], Xunit.TestContext.Current.CancellationToken));
        server.HoldCells = _ => Task.FromException(new InvalidOperationException("the server is down"));

        await Assert.ThrowsAsync<InvalidOperationException>(() => board.SelectCellsAsync("byDesk", [Desk("FX")], Xunit.TestContext.Current.CancellationToken));

        Assert.Null(board.ConditionOf(board.Board.Links[0]));
        Assert.Empty(server.Asked[^1].Narrowing);
    }

    [Fact] // ADR-0345 / spine rule 6: a failure for a selection a later one replaced says nothing, and leaves the later one's narrowing
    public async Task A_failure_for_a_replaced_selection_is_dropped()
    {
        var server = new Server();
        var board = await Bind(Board($"{Pivot}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["desk"]}"""), server);
        var held = new List<TaskCompletionSource>();
        server.HoldCells = _ =>
        {
            var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            held.Add(gate);
            return gate.Task;
        };

        var first = board.SelectCellsAsync("byDesk", [Desk("Rates")], Xunit.TestContext.Current.CancellationToken);
        var second = board.SelectCellsAsync("byDesk", [Desk("FX")], Xunit.TestContext.Current.CancellationToken);
        held[1].SetResult();
        Assert.True(await second);
        held[0].SetException(new InvalidOperationException("the server is down"));
        Assert.False(await first);

        Assert.Equal([["FX"]], board.ConditionOf(board.Board.Links[0])!.Values);
    }

    [Fact] // ADR-0345: the reference implementation reads a subtotal's rows and leaves out the Items the layout hides
    public void The_reference_reads_a_total_and_leaves_hidden_items_out()
    {
        var server = new Server();
        var layout = PivotLayoutJson.Read("""{"version": 1, "rows": [{"field": "desk", "hiddenItems": [{"kind": "text", "value": "Credit"}]}], "values": [{"field": "pnl", "aggregation": "sum"}]}""");
        var total = new PivotCellItems([], []);

        var under = BoardSource.ValuesUnder(server.Held, new BoardCellsQuery("byDesk", layout, [total], ["desk"], []));

        Assert.Equal([["Rates"], ["FX"]], under.Values);
    }

    [Fact] // ADR-0783: the reference reads the rows in the groups a cell names, and leaves out a group the layout hides
    public void The_reference_reads_the_rows_of_a_group()
    {
        var server = new Server();
        const string groups = """
            "groups": [{"name": "Years (day)", "field": "day", "kind": "date", "unit": "year"}, {"name": "pnl", "field": "pnl", "kind": "range", "width": 200, "start": 100}]
            """;
        IReadOnlyList<IReadOnlyList<object?>> Under(string pnl, PivotCellItems cell)
        {
            var layout = PivotLayoutJson.Read($$"""{"version": 4, "rows": [{"field": "Years (day)"}, {{pnl}}], "values": [{"field": "pnl", "aggregation": "sum"}], {{groups}}}""");
            return BoardSource.ValuesUnder(server.Held, new BoardCellsQuery("byDesk", layout, [cell], ["desk"], [])).Values;
        }

        var range = new PivotCellItems([new("Years (day)", PivotItemKey.Number(2026)), new("pnl", PivotItemKey.Number(100))], []);
        Assert.Equal([["Rates"], ["FX"]], Under("""{"field": "pnl"}""", range));
        Assert.Equal([["Rates"], ["Credit"]], Under("""{"field": "pnl", "hiddenItems": [{"kind": "number", "value": "100"}]}""", new PivotCellItems([], [])));

        var misfit = PivotLayoutJson.Read("""{"version": 4, "rows": [{"field": "desk"}], "groups": [{"name": "desk", "field": "desk", "kind": "range", "width": 10}]}""");
        var refused = Assert.Throws<ArgumentException>(() => BoardSource.ValuesUnder(server.Held,
            new BoardCellsQuery("byDesk", misfit, [new PivotCellItems([new("desk", PivotItemKey.Number(0))], [])], ["desk"], [])));
        Assert.StartsWith("'desk' holds a text, which is in no range of numbers (ADR-0783).", refused.Message);
    }

    [Fact] // ADR-0344: a chart over a server input is read from the points its source thinned, asked at the Board's pixels
    public async Task A_chart_over_a_server_input_is_read_from_its_thinned_points()
    {
        var server = new Server();
        var board = await Bind(Board(Chart), server);

        var chart = (BoundChartView)board["curve"];
        Assert.True(chart.Thinned);
        Assert.Null(chart.Refusal);
        var query = Assert.Single(server.Charted);
        Assert.Equal(new ChartSourceQuery("trades", "day", "pnl", AxisValues.Dates, null, null, BoundBoard.ChartPixels), query.Chart);
        Assert.Equal("curve", query.View);
        Assert.Equal([100.0, 200.0, 300.0, 400.0], chart.Reading.Definition.Series.Single().Points.Select(p => p.Y!.Value.ToDouble()));
    }

    [Fact] // ADR-0344: a chart over a server input whose source thins nothing is refused by path
    public async Task A_chart_over_a_source_that_thins_nothing_is_refused()
    {
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board(Chart), new Server(), thins: false));
        Assert.Equal("views[0].chart", refused.Path);
    }

    [Fact] // ADR-0965: a surface stands on every row of its grid, so one over a server input is refused by path, though its source thins
    public async Task A_surface_over_a_server_input_is_refused()
    {
        var server = new Server();
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board("""{"id": "smile", "chart": {"version": 1, "surface": {"data": "trades", "x": "desk", "y": "day", "z": "pnl"}}}"""), server));
        Assert.Equal("views[0].chart", refused.Path);
        Assert.Equal("Input 'trades' is held on a server, and a 3D surface stands on every row of its grid, which no source thins: bind it to a Snapshot.", refused.Message);
        Assert.Empty(server.Charted);
    }

    [Fact] // ADR-0344: what a thinned point cannot stand for is refused at binding, by the view's path
    public async Task A_chart_spec_a_source_cannot_draw_is_refused_by_path()
    {
        var observation = Chart.Replace("\"kind\": \"level\"", "\"kind\": \"observation\"", StringComparison.Ordinal);
        var server = new Server();
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board(observation), server));
        Assert.Equal("views[0].chart.series[0].kind", refused.Path);
        Assert.Empty(server.Charted);
    }

    [Fact] // ADR-0344: a link's narrowing is handed to the chart's source, and the chart drawn from its answer
    public async Task A_link_narrows_a_server_chart_through_its_source()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Chart}", """{"from": "blotter", "to": ["curve"], "on": ["desk"]}"""), server);
        var chart = (BoundChartView)board["curve"];
        var answered = 0;
        chart.Answered += () => answered++;

        Assert.True(board.Select("blotter", Rows(0, 0)));

        await WaitFor(() => answered == 1);
        Assert.Equal([["Rates"]], Assert.Single(server.Charted[^1].Narrowing).Values);
        Assert.Equal([100.0, 300.0], chart.Reading.Definition.Series.Single().Points.Select(p => p.Y!.Value.ToDouble()));
    }

    private static string FromChart(string on) => $$"""{"from": "curve", "to": ["blotter"], "on": [{{on}}]}""";

    [Fact] // ADR-0936: a server's chart knows a point's place alone, so its link compares the column of its axis and no other
    public async Task A_link_from_a_server_chart_compares_the_column_of_its_axis_alone()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Chart}", FromChart("\"day\"")), server);
        var blotter = (BoundGridView)board["blotter"];

        Assert.True(board.SelectPoints("curve", [new SelectedPoint("pnl", new DateOnly(2026, 10, 20).DayNumber)]));

        Assert.Equal([[new DateTime(2026, 10, 20)]], Assert.Single(server.Asked[^1].Narrowing).Values);
        Assert.Equal(["FX"], blotter.Source.Window.Select(r => (string)blotter.Columns[0].Value(r)!));

        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board($"{Blotter}, {Chart}", FromChart("\"day\", \"desk\"")), server));
        Assert.Equal("links[0].on[1]", refused.Path);
        Assert.Equal("The link compares column 'desk', and chart 'curve' is over input 'trades', held on a server, which answers its points and not its rows: "
            + "a link from it compares the column they stand at, 'day', and no other.", refused.Message);
    }

    [Fact] // ADR-0936: a point selected before the source was asked again keeps its row, though the answer leaves it out
    public async Task A_point_the_next_answer_leaves_out_keeps_its_row()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Chart}", FromChart("\"day\"")), server);
        var chart = (BoundChartView)board["curve"];
        var blotter = (BoundGridView)board["blotter"];
        var answered = 0;
        chart.Answered += () => answered++;
        var first = new SelectedPoint("pnl", new DateOnly(2026, 10, 19).DayNumber);
        board.SelectPoints("curve", [first]);
        chart.ChangeRange(new ChartRange(new DateOnly(2026, 10, 20).DayNumber, null));
        await WaitFor(() => answered == 1);
        Assert.Equal(3, chart.Reading.Definition.Series.Single().Points.Count);
        Assert.Equal([first], chart.Selected);

        board.SelectPoints("curve", [first, new SelectedPoint("pnl", new DateOnly(2026, 10, 22).DayNumber)]);

        Assert.Equal(["Rates", "Credit"], blotter.Source.Window.Select(r => (string)blotter.Columns[0].Value(r)!));
    }

    [Fact] // ADR-0344: a range the user narrows the chart to is asked of the source, so it is drawn at full detail
    public async Task A_range_narrowed_is_asked_of_the_source()
    {
        var server = new Server();
        var board = await Bind(Board(Chart), server);
        var chart = (BoundChartView)board["curve"];
        var answered = 0;
        chart.Answered += () => answered++;
        var from = new DateOnly(2026, 10, 20).DayNumber;

        chart.ChangeRange(new ChartRange(from, null));

        await WaitFor(() => answered == 1);
        Assert.Equal((double?)from, server.Charted[^1].Chart.From);
        Assert.Equal(3, chart.Reading.Definition.Series.Single().Points.Count);
        // The same range again asks nothing.
        chart.ChangeRange(new ChartRange(from, null));
        Assert.Equal(2, server.Charted.Count);
    }

    // The same chart, opening at its last two days (ADR-0939).
    private static readonly string Opening = Chart.Replace("\"values\": \"dates\"", "\"values\": \"dates\", \"periods\": [\"1 day\", \"2 days\", \"all\"], \"shows\": \"2 days\"", StringComparison.Ordinal);

    private static double? Day(int day) => new DateOnly(2026, 10, day).DayNumber;

    private static IEnumerable<double> Values(BoundChartView chart) => chart.Reading.Definition.Series.Single().Points.Select(p => p.Y!.Value.ToDouble());

    [Fact] // ADR-0939: a chart opens at the period its axis shows, asked for whole and then from where the period begins, and that is no change of the user's
    public async Task ADR0939_a_chart_opens_at_the_period_its_axis_shows()
    {
        var server = new Server();
        var board = await Bind(Board(Opening), server);
        var chart = (BoundChartView)board["curve"];
        Assert.Equal([null, Day(21)], server.Charted.Select(q => q.Chart.From));
        Assert.Equal([300.0, 400.0], Values(chart));
        Assert.Equal(ChartRange.Last(ChartPeriod.Days(2)), chart.Range);
        Assert.True(board.Diff.IsEmpty);

        // Returned to the whole, which the Diff keeps.
        var answered = 0;
        chart.Answered += () => answered++;
        chart.ChangeRange(null);
        await WaitFor(() => answered == 1);
        Assert.Equal([100.0, 200.0, 300.0, 400.0], Values(chart));
        Assert.Equal("""{"version":1,"views":{"curve":{"chart":{"hidden":[],"range":{}}}}}""", board.Diff.ToJson());
        var again = (BoundChartView)(await Bind(Board(Opening), server, diff: board.Diff))["curve"];
        Assert.Null(again.Range);
        Assert.Equal(4, Values(again).Count());
    }

    [Fact] // ADR-0939: a period the chart counted is asked for once, and counted again under another narrowing
    public async Task ADR0939_a_period_is_counted_again_under_another_narrowing()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Chart}", """{"from": "blotter", "to": ["curve"], "on": ["desk"]}"""), server);
        var chart = (BoundChartView)board["curve"];
        var answered = 0;
        chart.Answered += () => answered++;
        chart.ChangeRange(new ChartRange(Day(21), null) { Period = ChartPeriod.Days(2) });
        await WaitFor(() => answered == 1);
        Assert.Equal([null, Day(21)], server.Charted.Select(q => q.Chart.From));
        Assert.Equal([300.0, 400.0], Values(chart));
        Assert.Equal("""{"version":1,"views":{"curve":{"chart":{"hidden":[],"range":{"period":"2 days"}}}}}""", board.Diff.ToJson());

        // The Rates desk's own data end on the 21st, and its last two days with them.
        Assert.True(board.Select("blotter", Rows(0, 0)));
        await WaitFor(() => answered == 2);
        Assert.Equal([null, Day(20)], server.Charted.Skip(2).Select(q => q.Chart.From));
        Assert.Equal([300.0], Values(chart));
    }

    [Fact] // ADR-0344 / spine rule 6: an answer to an ask a later one replaced is never drawn, whichever comes first
    public async Task An_answer_overtaken_by_a_later_ask_is_dropped()
    {
        var server = new Server();
        var board = await Bind(Board(Chart), server);
        var chart = (BoundChartView)board["curve"];
        var held = new List<TaskCompletionSource>();
        server.HoldChart = _ =>
        {
            var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            held.Add(gate);
            return gate.Task;
        };
        var answered = 0;
        chart.Answered += () => answered++;
        var day = new DateOnly(2026, 10, 21).DayNumber;   // the rows run from the 19th to the 22nd

        // The first ask is from the 20th, the second from the 21st; the second is answered first.
        chart.LayOver(new BoardChartChange(new SortedSet<string>(), new ChartRange(day - 1, null), null));
        var first = board.AskAsync(chart, Xunit.TestContext.Current.CancellationToken);
        chart.LayOver(new BoardChartChange(new SortedSet<string>(), new ChartRange(day, null), null));
        var second = board.AskAsync(chart, Xunit.TestContext.Current.CancellationToken);
        held[1].SetResult();
        await second;
        held[0].SetResult();
        await first;

        Assert.Equal(1, answered);
        Assert.Equal([300.0, 400.0], chart.Reading.Definition.Series.Single().Points.Select(p => p.Y!.Value.ToDouble()));
    }

    [Fact] // ADR-0344: a source that fails says so in the chart's place
    public async Task A_source_that_fails_says_so_in_the_charts_place()
    {
        var server = new Server();
        var board = await Bind(Board($"{Blotter}, {Chart}", """{"from": "blotter", "to": ["curve"], "on": ["desk"]}"""), server);
        var chart = (BoundChartView)board["curve"];
        server.HoldChart = _ => Task.FromException(new InvalidOperationException("the server is down"));
        var answered = 0;
        chart.Answered += () => answered++;

        board.Select("blotter", Rows(0, 0));

        await WaitFor(() => answered == 1);
        Assert.Equal("The source did not answer the chart: the server is down", chart.Refusal);
    }

    [Fact] // ADR-0344 / spine rule 1: an answer from older data than the chart shows is not drawn, and the chart says so
    public async Task An_answer_from_older_data_is_said_not_drawn()
    {
        var server = new Server();
        var board = await Bind(Board(Chart), server);
        var chart = (BoundChartView)board["curve"];
        server.ChartVersion = server.Held.Version - 1;

        await board.AskAsync(chart, Xunit.TestContext.Current.CancellationToken);

        Assert.Equal($"The source answered the chart from version {server.Held.Version - 1} of 'trades', older than version {server.Held.Version} the chart was drawn from, so it is not drawn.", chart.Refusal);
    }

    private static async Task WaitFor(Func<bool> condition)
    {
        // An answer is taken on the thread pool; the test waits for what it reads, never for a time.
        for (var i = 0; i < 500 && !condition(); i++)
            await Task.Delay(10, Xunit.TestContext.Current.CancellationToken);
        Assert.True(condition());
    }

    [Fact] // ADR-0343: a pivot over a source that makes no Pivot Source is refused by path
    public async Task A_pivot_over_a_source_making_no_Pivot_Source_is_refused()
    {
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board(Pivot), new Server(), reports: false));
        Assert.Equal("views[0].pivot", refused.Path);
    }

    private const string PivotByDay = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 5, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}], "filters": [{"field": "day", "dateFilter": {"comparison": "after", "value": "2026-10-20"}}]}}}""";

    [Fact] // ADR-0884: over a server, a pivot's filters narrow before the Board is handed back, a chart's first reading with them
    public async Task A_server_pivots_filters_narrow_before_the_Board_is_handed_back()
    {
        var server = new Server();
        var board = await Bind(Board($"{PivotByDay}, {Blotter}, {Chart}", """{"from": "byDesk", "to": ["blotter", "curve"], "on": ["day"], "by": "filters"}"""), server);

        var asked = Assert.Single(server.Cells);
        Assert.Equal(["day"], asked.On);
        Assert.Empty(asked.Narrowing);
        var cell = Assert.Single(asked.Cells);
        Assert.Empty(cell.Row);
        Assert.Empty(cell.Column);
        Assert.NotNull(asked.Today);
        Assert.Single(Assert.Single(server.Charted).Narrowing);
        Assert.Equal(2, board.ConditionOf(board.Board.Links[0])!.Values.Count);
        Assert.Throws<InvalidOperationException>(() => board.ApplyFilters("byDesk"));
    }

    [Fact] // ADR-0884 / spine rule 6: only the newest filters' answer narrows, and a pivot unfiltered again asks nothing
    public async Task An_answer_for_replaced_filters_narrows_nothing()
    {
        var server = new Server();
        var board = await Bind(Board($"{PivotByDay}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["day"], "by": "filters"}"""), server);
        var pivot = (BoundPivotView)board["byDesk"];
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        server.HoldCells = _ => gate.Task;

        var first = board.ApplyFiltersAsync("byDesk", Xunit.TestContext.Current.CancellationToken);
        pivot.ChangeLayout(pivot.Layout with { Filters = [] });
        Assert.True(await board.ApplyFiltersAsync("byDesk", Xunit.TestContext.Current.CancellationToken));
        gate.SetResult();
        Assert.False(await first);

        Assert.Equal(2, server.Cells.Count);
        Assert.Null(board.ConditionOf(board.Board.Links[0]));
    }

    [Fact] // ADR-0884 / spine rule 1: a source that fails for the filters lets their links go and says so
    public async Task A_source_that_fails_for_the_filters_lets_their_links_go()
    {
        var server = new Server();
        var board = await Bind(Board($"{PivotByDay}, {Blotter}", """{"from": "byDesk", "to": ["blotter"], "on": ["day"], "by": "filters"}"""), server);
        server.HoldCells = _ => Task.FromException(new InvalidOperationException("the server is down"));

        Assert.True(await board.ApplyFiltersAsync("byDesk", Xunit.TestContext.Current.CancellationToken));

        Assert.Equal("The source did not answer for the pivot's filters, so they narrow nothing: the server is down", ((BoundPivotView)board["byDesk"]).FilterFailure);
        Assert.Null(board.ConditionOf(board.Board.Links[0]));
    }
}
