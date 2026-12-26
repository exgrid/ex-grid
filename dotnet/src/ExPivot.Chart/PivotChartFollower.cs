using ExPivot.Engine;

namespace ExPivot.Chart;

/// <summary>
/// A chart that follows a report source (ADR-0752 §9): it is made again when <see cref="Follow"/> gives a layout and when
/// the source says its data changed. The newest layout wins whatever order the answers come back in, and changes that come
/// faster than a report is computed are asked about together, once the question that is out is answered.
/// <c>@ex-grid/pivot-chart</c>'s <c>followPivotChart</c> follows the same way.
/// </summary>
/// <remarks>
/// <para>Give the chart a report source of its own, over the Pivot Source the pivot shows: a report source is one report's
/// state, and two layouts asked of one would take each other's held versions and Change Highlight away.</para>
/// <para>What it is told and what it tells run on the <see cref="SynchronizationContext"/> it was made on: made in a
/// component, its callbacks may change the component's state and call <c>StateHasChanged</c>. Made where there is none, they
/// run one at a time on whichever thread the source answered on. An exception a callback throws is the caller's own, as an
/// event handler's is.</para>
/// </remarks>
public sealed class PivotChartFollower : IDisposable
{
    private readonly Lock _gate = new();
    private readonly SynchronizationContext? _context = SynchronizationContext.Current;
    private readonly PivotReportSource _source;
    private readonly Action<PivotChart> _onChart;
    private readonly Action<Exception> _onFailed;
    private (PivotLayout Layout, PivotChartOptions Options)? _asked;
    private Question? _out;
    // The changes of the data told so far, and how many of them the last answer was asked after.
    private long _changes;
    private long _answered;
    private bool _disposed;

    // A question that is out, and how many changes had been told when it was asked.
    private sealed record Question(CancellationTokenSource Cancellation, long Changes);

    /// <summary>Follows <paramref name="source"/> once <see cref="Follow"/> says which layout.</summary>
    /// <param name="source">The report source, which stays the caller's to dispose.</param>
    /// <param name="onChart">Takes each chart: the first, and one after each layout and each change of the data.</param>
    /// <param name="onFailed">Takes why a chart was not made: a <see cref="PivotChartException"/>, or whatever the source
    /// threw. The last chart still stands, so say this beside it.</param>
    public PivotChartFollower(PivotReportSource source, Action<PivotChart> onChart, Action<Exception> onFailed)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(onChart);
        ArgumentNullException.ThrowIfNull(onFailed);
        _source = source;
        _onChart = onChart;
        _onFailed = onFailed;
        source.Changed += OnChanged;
    }

    /// <summary>Makes the chart of <paramref name="layout"/> from now on. Until its chart is told, the last one stands; an
    /// answer to an earlier layout is dropped, whenever it arrives.</summary>
    /// <param name="layout">The Pivot Layout.</param>
    /// <param name="options">How it is drawn, and the report's settings.</param>
    /// <exception cref="ObjectDisposedException">The follower was disposed.</exception>
    public void Follow(PivotLayout layout, PivotChartOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            _asked = (layout, options ?? new PivotChartOptions());
            Ask();
        }
    }

    /// <summary>Stops for good: nothing is told after it.</summary>
    public void Dispose()
    {
        lock (_gate)
        {
            if (_disposed)
                return;
            _disposed = true;
            _source.Changed -= OnChanged;
            var question = _out;
            _out = null;
            question?.Cancellation.Cancel();
        }
    }

    private void OnChanged(PivotSourceChanged change)
    {
        if (_context is null)
            Changed();
        else
            _context.Post(static follower => ((PivotChartFollower)follower!).Changed(), this);
    }

    private void Changed()
    {
        lock (_gate)
        {
            _changes++;
            // A question that is out is let finish: replacing it at every tick would never show an answer.
            if (_out is null && !_disposed)
                Ask();
        }
    }

    // Asks for the layout followed, in place of whatever is out. Called under the gate.
    private void Ask()
    {
        if (_asked is not { } asked)
            return;
        var superseded = _out;
        _out = new Question(new CancellationTokenSource(), _changes);
        superseded?.Cancellation.Cancel();
        Answer(asked.Layout, asked.Options, _out);
    }

    // async void, so that what a callback throws reaches the context, as an event handler's exception does.
    private async void Answer(PivotLayout layout, PivotChartOptions options, Question question)
    {
        using var cancellation = question.Cancellation;
        // A source that cannot name its changes answers what it holds until it is asked for its data again (ADR-0153).
        var refresh = _source.UpdateMode == PivotReportUpdateMode.FullRefresh && _changes > _answered;
        PivotChart? chart = null;
        Exception? failure = null;
        try
        {
            chart = await PivotChart.AskAsync(_source, layout, options, refresh, cancellation.Token);
        }
        catch (Exception e)
        {
            failure = e;
        }
        lock (_gate)
        {
            // A newer layout has asked its own question, or the follower was disposed: this answer is nobody's.
            if (_out != question)
                return;
            _out = null;
            try
            {
                if (chart is not null)
                {
                    _answered = question.Changes;
                    _onChart(chart);
                }
                else
                {
                    _onFailed(failure!);
                }
            }
            finally
            {
                // Whatever changed while it was out is asked about now, once, unless the callback has already asked.
                if (_out is null && !_disposed && _changes > question.Changes)
                    Ask();
            }
        }
    }
}
