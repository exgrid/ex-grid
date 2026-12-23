namespace ExSheet.Engine;

/// <summary>One Sort Level (ADR-0732): a column of the range sorted, by its index on the Sheet, and its order.</summary>
/// <param name="Column">The column whose cells order the rows, by its index on the Sheet, from 0; inside the range sorted.</param>
/// <param name="Descending">Z to A, largest to smallest, where <see langword="true"/>; A to Z where <see langword="false"/>. A blank cell is last either way.</param>
public sealed record SortLevel(int Column, bool Descending);

/// <summary>How a range is sorted, beside its levels (ADR-0732).</summary>
public sealed record SortOptions
{
    /// <summary>Whether the range's first row is a header, which does not move.</summary>
    public bool Header { get; init; }

    /// <summary>Whether texts equal but for case are ordered a lowercase letter first, as Excel's Sort Options' Case sensitive.</summary>
    public bool CaseSensitive { get; init; }
}
