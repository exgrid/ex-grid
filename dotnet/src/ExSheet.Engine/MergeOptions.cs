namespace ExSheet.Engine;

/// <summary>How a merge is made (ADR-0877).</summary>
public sealed record MergeOptions
{
    /// <summary>Whether each row of a range is merged by itself, Excel's Merge Across.</summary>
    public bool Across { get; init; }

    /// <summary>Whether what each range shows is centred, as Excel's Merge &amp; Center does.</summary>
    public bool Center { get; init; }

    /// <summary>
    /// Whether every Entry but the one kept may go; a merge that would discard one is refused
    /// (<see cref="SheetRefusalReason.MergeWouldDiscard"/>) unless they may.
    /// </summary>
    public bool DiscardOthers { get; init; }
}
