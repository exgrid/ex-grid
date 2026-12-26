namespace ExGrid;

/// <summary>
/// A Grid Source whose rows grow to show the text of their wrapped cells whole (ADR-0872): the grid knows its columns'
/// widths and its font, the source knows every row, so the grid tells the source what to count by, as it tells it a Sort,
/// and the source names each row's height in <see cref="IRowHeightsSource.RowHeights"/>. Over a source that is not one,
/// a row keeps the height it had and shows as many lines as that holds, the last one cut with an ellipsis.
/// <para><see cref="InMemoryGridSource{TRow}"/> is one, whose rows are all in hand.</para>
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public interface IRowFitSource<TRow> : IRowHeightsSource
{
    /// <summary>The grid has wrapped columns, and <paramref name="fit"/> says how tall a row stands to show them whole; null
    /// where it no longer has any, and as the grid lets the source go. Told again whenever an answer may have changed: a
    /// column's width, its text, or the font.</summary>
    /// <param name="fit">What a row's height is counted by, or null for nothing.</param>
    void OnRowFitChanged(GridRowFit<TRow>? fit);
}
