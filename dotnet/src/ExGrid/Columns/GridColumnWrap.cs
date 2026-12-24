namespace ExGrid.Columns;

/// <summary>How a column's text wraps (ADR-0872): <c>Wrap = new()</c> for as many lines as it takes,
/// <c>Wrap = new(maxLines: 3)</c> to bound what a row grows for.</summary>
public sealed record GridColumnWrap
{
    /// <summary>Text on as many lines as it takes, or on at most <paramref name="maxLines"/> of them.</summary>
    /// <param name="maxLines">The most lines a row grows for, at least 1; null for as many as the text takes.</param>
    public GridColumnWrap(int? maxLines = null)
    {
        if (maxLines is { } most)
            ArgumentOutOfRangeException.ThrowIfLessThan(most, 1, nameof(maxLines));
        MaxLines = maxLines;
    }

    /// <summary>The most lines a row grows for on its own; a row taller for another reason shows as many as it holds.</summary>
    public int? MaxLines { get; }
}
