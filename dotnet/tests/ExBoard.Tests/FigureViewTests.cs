using System.Globalization;
using System.Text.RegularExpressions;
using ExChart;
using ExChart.Engine;
using ExGrid;
using ExGrid.Cells;
using ExGrid.Data;
using ExGrid.Selection;
using ExPivot.Engine;

namespace ExBoard.Tests;

/// <summary>
/// A Figure View bound (ADR-0760) and the figures told to the AI (ADR-0761), where the shared cases, which bind every
/// input by value and select nothing, do not reach: links, servers and the host's own choice. The Script Core's tests of
/// the same are <c>packages/board/test/figure-view.test.ts</c>.
/// </summary>
public sealed partial class FigureViewTests
{
    private const string Inputs = """
        "inputs": {"trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}, {"name": "budget", "type": "decimal"}, {"name": "lot", "type": "integer"}]}}
        """;

    private const string Blotter = """{"id": "blotter", "grid": {"data": "trades", "columns": [{"column": "desk"}, {"column": "pnl", "format": "0.0"}]}}""";
    private const string Link = """
        "links": [{"from": "blotter", "to": ["total"], "on": ["desk"]}]
        """;

    private static string Total(string more = "") => $$"""{"id": "total", "figure": {"data": "trades", "column": "pnl", "format": "#,##0.0"{{more}} } }""";

    [GeneratedRegex("\"id\": (\"[A-Za-z]+\"), \"(grid|pivot|chart|figure)\"")]
    private static partial Regex Ids { get; }

    private static BoardReading Board(string views, string more = "") => BoardSpec.Read($$"""
        {"version": 1, {{Inputs}}, "views": [{{views}}], "layout": [{"views": [{{string.Join(", ", Ids.Matches(views).Select(m => m.Groups[1].Value))}}]}]{{(more.Length == 0 ? "" : $", {more}")}}}
        """);

    private static Snapshot Of(BoardReading board, string rows) => board.Input("trades")!.FromJson(rows);

    private static Snapshot Trades() => Of(Board(Total()), """
        [{"desk": "Rates", "day": "2026-09-30", "pnl": "0.1", "budget": 100, "lot": 1},
         {"desk": "FX", "day": "2026-10-01", "pnl": "0.2", "budget": 100, "lot": 2},
         {"desk": "Rates", "day": "2026-12-31T18:00:00", "pnl": 300, "budget": 100, "lot": 3},
         {"desk": "Credit", "day": "2027-01-01", "pnl": -400, "budget": 100, "lot": 4}]
        """);

    private static BoundBoard Bind(BoardReading board, Snapshot? trades = null, CultureInfo? culture = null) =>
        BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["trades"] = trades ?? Trades() }, culture);

    private static BoundFigureView Figure(BoundBoard board) => Assert.IsType<BoundFigureView>(board["total"]);

    private static GridSelection Rows(params int[] rows) => rows.Aggregate(GridSelection.Empty, (selection, row) =>
        selection.ToggleRange(new CellPosition(row, 0), new GridExtent(100, 2)));

    [Fact] // ADR-0760: money is summed exactly, and a range keeps the whole of its last day
    public void ADR0760_a_figure_is_exact_and_a_range_keeps_the_whole_of_its_last_day()
    {
        var all = Figure(Bind(Board(Total()))).Shown!;
        var quarter = Figure(Bind(Board(Total(""", "where": {"day": {"from": "2026-10-01", "to": "2026-12-31"}}""")))).Shown!;

        // 0.1 + 0.2 + 300 - 400, which a double makes -99.70000000000005.
        Assert.Equal(("-99.7", true, 4), (all.Text, all.IsNumber, all.RowCount));
        Assert.Equal(("300.2", 2), (quarter.Text, quarter.RowCount));
    }

    [Fact] // ADR-0760: a link narrows the figure and what it is compared with, and dropping the selection restores them
    public void ADR0760_a_link_narrows_a_figure_and_its_comparison()
    {
        var bound = Bind(Board($"{Blotter}, {Total(""", "tone": "sign", "compare": {"label": "Budget", "column": "budget", "tone": "sign"}""")}", Link));
        var view = Figure(bound);
        var before = view.Shown!;

        bound.Select("blotter", Rows(0));
        Assert.Equal(("300.1", CellTone.Positive), (view.Shown!.Text, view.Shown.Tone));
        Assert.Equal(new FigureCompared("Budget", "200.0", 2, "+100.1 (+50.1%)", CellTone.Positive), Assert.Single(view.Shown.Compared));
        Assert.Contains("- total: 300.1, over 2 rows; Budget 200.0, over 2 rows, difference +100.1 (+50.1%).", BoardSpec.SayFigures(bound), StringComparison.Ordinal);
        bound.Select("blotter", Rows(3));
        Assert.Equal(("-400.0", CellTone.Negative), (view.Shown.Text, view.Shown.Tone));
        Assert.Equal(("-500.0 (-500.0%)", CellTone.Negative), (view.Shown.Compared[0].Difference, view.Shown.Compared[0].Tone));
        bound.Select("blotter", GridSelection.Empty);
        Assert.Equal((before.Text, before.Compared[0]), (view.Shown.Text, view.Shown.Compared[0]));
    }

    [Fact] // ADR-0760: a figure is divided by another once each is aggregated, and its comparison as it is
    public void ADR0760_a_figure_is_divided_by_another()
    {
        var share = Figure(Bind(Board("""
            {"id": "total", "figure": {"data": "trades", "column": "budget", "format": "0.0%", "where": {"desk": ["Rates"]}, "per": {"where": {"desk": null}},
             "compare": [{"label": "FX", "where": {"desk": ["FX"]}}, {"label": "Budget", "column": "budget", "aggregation": "max"}]}}
            """))).Shown!;

        Assert.Equal(("50.0%", 2), (share.Text, share.RowCount));
        Assert.Equal([("FX", "25.0%", "+25.0 pt"), ("Budget", "10000.0%", "-9950.0 pt")], share.Compared.Select(c => (c.Label, c.Text, c.Difference)));
    }

    [Fact] // ADR-0760: a trend is the figure for each month its dates lie in, over the rows a link lets through
    public void ADR0760_a_trend_follows_its_period_and_a_link()
    {
        var bound = Bind(Board($"{Blotter}, {Total(""", "where": {"day": {"from": "2026-12-01"}}, "trend": {"by": "day", "every": "month", "where": {"day": null}}""")}", Link));
        var view = Figure(bound);

        Assert.Equal([("2026-09", "0.1"), ("2026-10", "0.2"), ("2026-12", "300.0"), ("2027-01", "-400.0")], view.Shown!.Trend!.Points.Select(p => (p.At, p.Text)));
        Assert.Equal("2026-09 to 2027-01, least -400.0, greatest 300.0", view.Shown.Trend.Scale);
        bound.Select("blotter", Rows(0));
        Assert.Equal(["2026-09", "2026-12"], view.Shown.Trend.Points.Select(p => p.At));
    }

    [Fact] // ADR-0760, spine rule 1: past two thousand positions no line is drawn, and it is said rather than a part of it
    public void ADR0760_a_trend_of_too_many_positions_is_said_and_not_drawn()
    {
        var first = new DateOnly(2020, 1, 1);
        var days = Of(Board(Total()), $"[{string.Join(',', Enumerable.Range(0, 2_001).Select(i =>
            $$"""{"desk": "Rates", "day": "{{first.AddDays(i).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}}", "pnl": 1, "budget": 1, "lot": 1}"""))}]");
        FigureTrendShown By(string every) => Figure(Bind(Board(Total($$""", "trend": {"by": "day"{{every}}}""")), days)).Shown!.Trend!;

        var daily = By("");
        Assert.Empty(daily.Points);
        Assert.Equal("Column 'day' has more than 2,000 values, too many for a small line: group them with 'every'.", daily.Scale);
        Assert.Equal(["2020", "2021", "2022", "2023", "2024", "2025"], By(""", "every": "year" """).Points.Select(p => p.At));
    }

    [Fact] // ADR-0761: the figure is written in the Board's culture on the screen and in the invariant one to the AI
    public void ADR0761_a_figure_is_told_in_the_invariant_culture()
    {
        var bound = Bind(Board(Total(""", "where": {"desk": ["Credit"]}""")), culture: CultureInfo.GetCultureInfo("de-DE"));

        Assert.Equal("-400,0", Figure(bound).Shown!.Text);
        Assert.Equal("Figures, as the views show them:\n- total: -400.0, over 1 row.", BoardSpec.SayFigures(bound));
    }

    /// <summary>A Pivot Source whose reports the test gates or fails.</summary>
    private sealed class Asked(PivotSource source, Func<Func<ValueTask<PivotAnswer>>, ValueTask<PivotAnswer>> through) : PivotSource
    {
        public override IReadOnlyList<PivotField> Fields => source.Fields;

        public override PivotSourceFeatures Features => source.Features;

        public override ValueTask<PivotAnswer> AggregateAsync(PivotQuery query, CancellationToken cancellationToken = default) =>
            through(() => source.AggregateAsync(query, cancellationToken));

        public override ValueTask<PivotItemPage> ItemsAsync(PivotItemsQuery query, CancellationToken cancellationToken = default) => source.ItemsAsync(query, cancellationToken);

        public override ValueTask<PivotDetailPage> DetailsAsync(PivotDetailsQuery query, CancellationToken cancellationToken = default) => source.DetailsAsync(query, cancellationToken);

        public override ValueTask RefreshAsync(CancellationToken cancellationToken = default) => source.RefreshAsync(cancellationToken);
    }

    /// <summary>A server holding the trades, whose Pivot Source a test may gate or fail.</summary>
    private sealed class Server
    {
        private readonly Snapshot _held = Trades();

        public List<IReadOnlyList<LinkCondition>> Narrowings { get; } = [];

        public Func<Func<ValueTask<PivotAnswer>>, ValueTask<PivotAnswer>> Through { get; set; } = ask => ask();

        private Snapshot Kept(IReadOnlyList<LinkCondition> narrowing) => Narrowing.Copy(_held, Narrowing.Positions(_held, narrowing));

        public BoardSource Source(bool pivots) => new(_ => ValueTask.FromResult(DataShape.Of(_held)), (query, _) =>
        {
            var held = Kept(query.Narrowing);
            return ValueTask.FromResult(new ShapedPage(held, 0, held.RowCount));
        })
        {
            Thin = (query, _) => ValueTask.FromResult(ChartSource.Thin(new SnapshotChartData(Kept(query.Narrowing)), query.Chart, _held.Version)),
            Pivot = pivots ? narrowing =>
            {
                Narrowings.Add(narrowing);
                return new Asked(PivotSource.From(Kept(narrowing)), Through);
            } : null,
        };
    }

    private static Task<BoundBoard> Bind(BoardReading board, Server server, bool pivots = true) => BoundBoard.BindAsync(board, new Dictionary<string, Snapshot>(),
        new Dictionary<string, BoardSource> { ["trades"] = server.Source(pivots) }, cancellationToken: TestContext.Current.CancellationToken);

    [Fact] // ADR-0760, section 10: a figure over a server input is asked of its Pivot Source, its lists handed on as a narrowing
    public async Task ADR0760_a_figure_over_a_server_is_answered_before_the_Board_is_handed_back()
    {
        var server = new Server();
        var bound = await Bind(Board(Total(""", "where": {"desk": ["Rates", "FX"]}, "compare": {"label": "Budget", "column": "budget"}""")), server);

        var shown = Figure(bound).Shown!;
        Assert.Equal(("300.3", (int?)null), (shown.Text, shown.RowCount));
        Assert.Equal(("300.0", "+0.3 (+0.1%)"), (shown.Compared[0].Text, shown.Compared[0].Difference));
        Assert.Equal(2, server.Narrowings.Count);
        Assert.All(server.Narrowings, narrowing =>
        {
            var condition = Assert.Single(narrowing);
            Assert.Equal(["desk"], condition.On);
            Assert.Equal<object?>(["Rates", "FX"], condition.Values.Select(values => Assert.Single(values)));
        });
        Assert.Contains("- total: 300.3; Budget 300.0, difference +0.3 (+0.1%).", BoardSpec.SayFigures(bound), StringComparison.Ordinal);
    }

    [Fact] // spine rule 6: as a link narrows it no number of other rows is shown, and the newest answer alone is taken
    public async Task ADR0760_only_the_newest_answer_of_a_server_is_shown()
    {
        var server = new Server();
        var bound = await Bind(Board($"{Blotter}, {Total()}", Link), server);
        var view = Figure(bound);
        var link = bound.Board.Links[0];
        var waiting = new List<TaskCompletionSource>();
        server.Through = async ask =>
        {
            var gate = new TaskCompletionSource();
            waiting.Add(gate);
            await gate.Task;
            return await ask();
        };
        var answers = new List<string?>();
        view.Answered += () => answers.Add(view.Shown?.Text);

        bound.Narrow(link, new LinkCondition(["desk"], [["FX"]]));
        Assert.Null(view.Shown);
        Assert.Contains("- total: its source has not answered yet.", BoardSpec.SayFigures(bound), StringComparison.Ordinal);
        bound.Narrow(link, new LinkCondition(["desk"], [["Credit"]]));
        Assert.Equal(2, waiting.Count);
        waiting[1].SetResult();
        Assert.Equal("-400.0", view.Shown?.Text);
        waiting[0].SetResult();

        Assert.Equal("-400.0", view.Shown?.Text);
        Assert.Equal(["-400.0"], answers);
    }

    [Fact] // ADR-0760, section 10: a source that fails says why in the figure's place, on the screen and to the AI
    public async Task ADR0760_a_source_that_fails_says_so_in_the_figures_place()
    {
        var server = new Server { Through = _ => throw new InvalidOperationException("the server is down") };
        var bound = await Bind(Board(Total()), server);

        Assert.Null(Figure(bound).Shown);
        Assert.Equal("The source did not answer the figure: the server is down", Figure(bound).Failure);
        Assert.Contains("- total: no figure. The source did not answer the figure: the server is down", BoardSpec.SayFigures(bound), StringComparison.Ordinal);
    }

    public static TheoryData<string, bool, string, string> Refusals => new()
    {
        {
            """, "where": {"day": {"from": "2026-10-01"}}""", true, "views[0].figure.where.day",
            "Input 'trades' is held on a server, whose source is handed the values a figure keeps, and no range: keep 'day' by a list of values, or a column that names the range."
        },
        { "", false, "views[0].figure", "Input 'trades' is held on a server, and its source makes no Pivot Source (BoardSource.Pivot), which a figure is asked of." },
        {
            """, "trend": {"by": "day"}""", true, "views[0].figure.trend",
            "Input 'trades' is held on a server, which holds the rows a trend is computed over: draw its history as a chart."
        },
    };

    [Theory, MemberData(nameof(Refusals))] // ADR-0760, section 10: what a server cannot be asked is refused by path
    public async Task ADR0760_what_a_server_cannot_answer_is_refused(string more, bool pivots, string path, string message)
    {
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(() => Bind(Board(Total(more)), new Server(), pivots));

        Assert.Equal((path, message), (refused.Path, refused.Message));
    }

    [Fact] // ADR-0761, section 3: the figures of views computed on a server are said not to be told
    public async Task ADR0761_what_a_server_computes_is_said_and_not_told()
    {
        const string pivot = """{"id": "byDesk", "pivot": {"data": "trades", "layout": {"version": 1, "rows": [{"field": "desk"}], "values": [{"field": "pnl", "aggregation": "sum"}]}}}""";
        const string chart = """{"id": "line", "chart": {"version": 1, "axis": {"values": "numbers"}, "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "trades", "x": "lot", "y": "pnl"}]}}""";
        var bound = await Bind(Board($"{Blotter}, {pivot}, {chart}"), new Server());

        const string untold = "computed where its data is held, on a server, so its figures are not told here.";
        Assert.Equal($"Figures, as the views show them:\n- blotter: {untold}\n- byDesk: {untold}\n- line: {untold}", BoardSpec.SayFigures(bound));
    }

    [Fact] // ADR-0761: the answer ends with the figures, but for a host that says no, and Say never has them
    public void ADR0761_a_host_may_leave_the_figures_out_of_the_answer()
    {
        var call = $$"""{"board": {"version": 1, {{Inputs}}, "views": [{{Total()}}], "layout": [{"views": ["total"]}]}, "data": {"trades": "h-1"} }""";
        var trades = Trades();
        var told = BoardSpec.Answer(call, _ => trades);
        var without = BoardSpec.Answer(call, _ => trades, null, null, null, figures: false);

        Assert.Equal($"{without.Text}\n{BoardSpec.SayFigures(told.Bound!)}", told.Text);
        Assert.DoesNotContain("-99.7", without.Text, StringComparison.Ordinal);
        Assert.Equal(BoardSpec.Say(told.Bound!), without.Text);
    }
}
