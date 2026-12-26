using System.Diagnostics;

namespace ExGrid.Data.Storage;

/// <summary>
/// Paces a load in slices sized by time (ADR-0064): a slice works until its budget is spent, then
/// the load reports its progress and yields, so a browser — which has one thread — keeps painting
/// while a million rows load. Cancellation is looked at between slices.
/// </summary>
internal sealed class Pacer
{
    private readonly long budget;
    private readonly Func<ValueTask> yield;
    private readonly IProgress<SnapshotProgress>? progress;
    private readonly CancellationToken cancellationToken;
    private long sliceStart;

    public Pacer(SnapshotLoadOptions? options, CancellationToken cancellationToken)
    {
        var slice = (options ?? Defaults).SliceBudget;
        budget = slice <= TimeSpan.Zero ? 0 : (long)(slice.TotalSeconds * Stopwatch.Frequency);
        yield = options?.Yield ?? DefaultYield;
        progress = options?.Progress;
        this.cancellationToken = cancellationToken;
        sliceStart = Stopwatch.GetTimestamp();
    }

    private static SnapshotLoadOptions Defaults { get; } = new();

    /// <summary>The clock reading at which the current slice has spent its budget.</summary>
    public long Deadline => sliceStart + budget;

    /// <summary>Whether the current slice has spent its budget.</summary>
    public bool Due => Stopwatch.GetTimestamp() >= Deadline;

    /// <summary>Ends the slice: reports <paramref name="state"/>, yields, and starts the next slice,
    /// unless the load was cancelled meanwhile.</summary>
    public async ValueTask EndSliceAsync(SnapshotProgress state)
    {
        progress?.Report(state);
        await yield().ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        sliceStart = Stopwatch.GetTimestamp();
    }

    public void Report(SnapshotProgress state) => progress?.Report(state);

    /// <summary>The load lets other work run and carries on. In a browser that is a turn of the
    /// page's event loop, in which it paints: one frame a slice, at 0.4–0.6 ms a yield, where a
    /// delay of 1 ms painted two at 4.3–4.4 ms (ExGrid.Data's ticket 07 measured both).</summary>
    internal static ValueTask DefaultYield() => YieldOnce();

    private static async ValueTask YieldOnce() => await Task.Yield();
}
