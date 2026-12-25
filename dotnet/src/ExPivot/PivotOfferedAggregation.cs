using ExPivot.Engine;

namespace ExPivot;

/// <summary>
/// A Custom Aggregation the application offers in Value Field Settings…, after Excel's own (ADR-0888). Choosing it writes
/// it whole into the layout as a <see cref="PivotCustomAggregation"/>, so a report shown or saved needs the list no longer.
/// </summary>
/// <param name="Name">What it is called; no two of a list are alike.</param>
/// <param name="Expression">What it computes.</param>
public sealed record PivotOfferedAggregation(string Name, PivotExpression Expression)
{
    /// <summary>The Pivot Fields whose Value Fields it is offered on; null, as unless set, offers it on every one.</summary>
    public IReadOnlyList<string>? Fields { get; init; }

    /// <summary>The number format a Value Field takes on choosing it, while the user has typed none; null, as unless set,
    /// keeps the Value Field's own.</summary>
    public string? NumberFormat { get; init; }
}
