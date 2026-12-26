using System.Diagnostics;

namespace ExGrid.Exports;

/// <summary>
/// Paces a write as a load is paced (ADR-0064): in slices of 30 ms, yielding between them so that a browser, which has one
/// thread, goes on painting, and seeing a cancellation at each.
/// </summary>
internal sealed class ExportSlices(Action onSlice, CancellationToken cancellationToken)
{
    private static readonly long Budget = Stopwatch.Frequency * 30 / 1000;

    private long start = Stopwatch.GetTimestamp();

    /// <summary>The rows between two turns.</summary>
    public const int Batch = 256;

    /// <summary>A point between batches of rows: when the slice has spent its time, says so and lets other work run.</summary>
    public async ValueTask TurnAsync()
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (Stopwatch.GetTimestamp() < start + Budget)
            return;
        onSlice();
        await YieldAsync().ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        start = Stopwatch.GetTimestamp();
    }

    private static async ValueTask YieldAsync() => await Task.Yield();
}
