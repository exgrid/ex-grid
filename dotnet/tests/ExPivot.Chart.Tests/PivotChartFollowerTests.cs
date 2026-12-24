using System.Globalization;
using ExPivot.Engine;
using Xunit;

namespace ExPivot.Chart.Tests;

/// <summary>
/// A chart that follows its report (ADR-0752 §9), over a source that answers when the test says, so that what is shown is
/// held to the order things were told in and never to which answer was quicker.
/// <c>packages/pivot-chart/test/follow-chart.test.ts</c> holds the same of <c>@ex-grid/pivot-chart</c>.
/// </summary>
public class PivotChartFollowerTests
{
    private sealed record Trade(string Desk, string Side, double Amount);

    // One thread's work, run when the test says: a component's renderer, as the follower sees it.
    private sealed class Turns : SynchronizationContext
    {
        private readonly Queue<(SendOrPostCallback Work, object? State)> _posted = new();

        public override void Post(SendOrPostCallback d, object? state)
        {
            lock (_posted)
                _posted.Enqueue((d, state));
        }

        public void Run(Action work) => Run(this, work);

        // Work of another thread's, a transport's, whose continuations run where it completes them; what it posted is then run.
        public void RunElsewhere(Action work)
        {
            Run(null, work);
            Run(() => { });
        }

        private void Run(SynchronizationContext? on, Action work)
        {
            var before = Current;
            SetSynchronizationContext(on);
            try
            {
                work();
                if (on is null)
                    return;
                while (Next() is var (callback, state))
                    callback(state);
            }
            finally
            {
                SetSynchronizationContext(before);
            }
        }

        private (SendOrPostCallback, object?)? Next()
        {
            lock (_posted)
                return _posted.TryDequeue(out var next) ? next : null;
        }
    }

    // A question the source was asked and has not answered.
    private sealed record Asked(PivotReportRequest Request, CancellationToken Token, TaskCompletionSource<PivotReportUpdate> Answer);

    private sealed class Bench : IAsyncDisposable
    {
        private readonly LocalPivotReportSource _real = PivotReportSource.From(PivotSource.From([new Trade("Rates", "Buy", 10), new Trade("Credit", "Sell", 7)],
            PivotFields.Of<Trade>().Text("Desk", trade => trade.Desk).Text("Side", trade => trade.Side).Number("Amount", trade => trade.Amount)));

        public Bench(PivotReportUpdateMode mode = PivotReportUpdateMode.Incremental)
        {
            Source = PivotReportSource.Fetch(_real.Fields, _real.Features, mode, (request, ct) =>
            {
                var asked = new Asked(request, ct, new TaskCompletionSource<PivotReportUpdate>());
                Questions.Add(asked);
                return new ValueTask<PivotReportUpdate>(asked.Answer.Task);
            });
            Turns.Run(() => Follower = new PivotChartFollower(Source, chart =>
            {
                Assert.Same(Turns, SynchronizationContext.Current);
                Charts.Add(chart);
                OnChart?.Invoke(chart);
            }, Failures.Add));
        }

        public Turns Turns { get; } = new();
        public FetchingPivotReportSource Source { get; }
        public List<Asked> Questions { get; } = [];
        public List<PivotChart> Charts { get; } = [];
        public List<Exception> Failures { get; } = [];
        public Action<PivotChart>? OnChart { get; set; }
        public PivotChartFollower Follower { get; private set; } = null!;
        public IEnumerable<string> Axes => Charts.Select(chart => chart.Definition.Axis.Title);

        public void Follow(PivotLayout layout, bool down = false) => Turns.Run(() => Follower.Follow(layout, Options with { Down = down }));

        public void Change() => Turns.RunElsewhere(() => Source.NotifyChanged());

        public async Task Answer(int question)
        {
            var update = await _real.WindowAsync(Questions[question].Request with { RefreshData = false }, TestContext.Current.CancellationToken);
            Turns.RunElsewhere(() => Questions[question].Answer.SetResult(update));
        }

        public void Fail(int question, Exception error) => Turns.RunElsewhere(() => Questions[question].Answer.SetException(error));

        public async ValueTask DisposeAsync()
        {
            Turns.Run(Follower.Dispose);
            await Source.DisposeAsync();
            await _real.DisposeAsync();
        }
    }

    private static readonly PivotChartOptions Options = new()
    {
        Settings = PivotReportSettings.From(new PivotOptions { Culture = CultureInfo.GetCultureInfo("en-US") }),
    };

    private static PivotLayout By(string field) => new()
    {
        Rows = [new PivotFieldPlacement(field)],
        Values = [new PivotValueField("Amount", PivotAggregation.Sum)],
    };

    [Fact] // ADR-0752 §9: the chart of each layout given is told, under its options
    public async Task Each_layout_followed_is_charted()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        await bench.Answer(0);
        bench.Follow(By("Side"), down: true);
        await bench.Answer(1);
        Assert.Equal(["Desk", "Side"], bench.Axes);
        Assert.Equal([false, true], bench.Charts.Select(chart => chart.Definition.Axis.Down));
    }

    [Fact] // ADR-0752 §9: the newest layout is shown whatever order the answers come back in
    public async Task The_newest_layout_wins_whatever_order_the_answers_come_in()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        bench.Follow(By("Side"));
        Assert.True(bench.Questions[0].Token.IsCancellationRequested);
        await bench.Answer(1);
        await bench.Answer(0);
        Assert.Equal(["Side"], bench.Axes);
        Assert.Empty(bench.Failures);
    }

    [Fact] // ADR-0752 §9: changes told while a question is out are asked about once, after it
    public async Task Changes_told_while_a_question_is_out_are_asked_about_once()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        bench.Change();
        bench.Change();
        bench.Change();
        Assert.Single(bench.Questions);
        await bench.Answer(0);
        Assert.Equal(2, bench.Questions.Count);
        Assert.Single(bench.Charts);
        await bench.Answer(1);
        Assert.Equal(2, bench.Questions.Count);
        Assert.Equal(2, bench.Charts.Count);
        bench.Change();
        Assert.Equal(3, bench.Questions.Count);
    }

    [Fact] // ADR-0752 §9, ADR-0153: a source that cannot name its changes is asked for its data again until it answers
    public async Task A_source_that_cannot_name_its_changes_is_asked_for_its_data_until_it_answers()
    {
        await using var bench = new Bench(PivotReportUpdateMode.FullRefresh);
        bench.Follow(By("Desk"));
        await bench.Answer(0);
        bench.Change();
        bench.Follow(By("Side"));
        bench.Fail(2, new InvalidOperationException("the server is away"));
        bench.Follow(By("Side"));
        await bench.Answer(3);
        bench.Follow(By("Desk"));
        Assert.Equal([false, true, true, true, false], bench.Questions.Select(asked => asked.Request.RefreshData));
    }

    [Fact] // ADR-0752 §9, ADR-0153: a source that names its changes is asked for nothing again
    public async Task A_source_that_names_its_changes_is_not_refreshed()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        await bench.Answer(0);
        bench.Change();
        Assert.False(bench.Questions[1].Request.RefreshData);
    }

    [Fact] // ADR-0752 §9: a failure leaves the last chart standing and is said, and the next change asks again
    public async Task A_failure_leaves_the_last_chart_standing()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        await bench.Answer(0);
        bench.Change();
        var away = new InvalidOperationException("the server is away");
        bench.Fail(1, away);
        Assert.Single(bench.Charts);
        Assert.Same(away, Assert.Single(bench.Failures));
        Assert.Equal(2, bench.Questions.Count);
        bench.Change();
        await bench.Answer(2);
        Assert.Equal(2, bench.Charts.Count);
    }

    [Fact] // ADR-0752 §9: a layout given from the callback replaces the question a change owes
    public async Task A_layout_given_from_the_chart_told_is_followed()
    {
        await using var bench = new Bench();
        bench.OnChart = _ =>
        {
            if (bench.Charts.Count == 1)
                bench.Follower.Follow(By("Side"), Options);
        };
        bench.Follow(By("Desk"));
        bench.Change();
        await bench.Answer(0);
        Assert.Equal(2, bench.Questions.Count);
        await bench.Answer(1);
        Assert.Equal(["Desk", "Side"], bench.Axes);
    }

    [Fact] // ADR-0752 §9: nothing is told after Dispose, and nothing more is followed
    public async Task Nothing_is_told_after_Dispose()
    {
        await using var bench = new Bench();
        bench.Follow(By("Desk"));
        bench.Turns.Run(bench.Follower.Dispose);
        Assert.True(bench.Questions[0].Token.IsCancellationRequested);
        await bench.Answer(0);
        bench.Change();
        Assert.Empty(bench.Charts);
        Assert.Empty(bench.Failures);
        Assert.Single(bench.Questions);
        Assert.Throws<ObjectDisposedException>(() => bench.Follower.Follow(By("Side")));
    }

    [Fact] // ADR-0752 §9: made where there is no context, it tells on the thread the source answered on
    public async Task With_no_context_the_chart_is_told_where_the_source_answers()
    {
        await using var bench = new Bench();
        var told = new List<int>();
        var layout = By("Desk");
        PivotChartFollower? follower = null;
        bench.Turns.RunElsewhere(() =>
        {
            follower = new PivotChartFollower(bench.Source, _ => told.Add(Environment.CurrentManagedThreadId), bench.Failures.Add);
            follower.Follow(layout, Options);
        });
        await bench.Answer(0);
        Assert.Equal([Environment.CurrentManagedThreadId], told);
        follower!.Dispose();
    }

    [Fact] // ADR-0752 §9: an exception a callback throws reaches the caller's context, and what a change owes is still asked
    public async Task What_a_callback_throws_reaches_the_context()
    {
        await using var bench = new Bench();
        bench.OnChart = _ => throw new InvalidOperationException("the page's own");
        bench.Follow(By("Desk"));
        bench.Change();
        Assert.Equal("the page's own", (await Assert.ThrowsAsync<InvalidOperationException>(() => bench.Answer(0))).Message);
        Assert.Equal(2, bench.Questions.Count);
    }
}
