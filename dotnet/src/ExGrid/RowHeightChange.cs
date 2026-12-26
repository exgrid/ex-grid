namespace ExGrid;

/// <summary>
/// The height the user asked for, and for which rows (ADR-0871): a drag on a Row Heading's lower edge, a double click
/// there, or the Context Menu's Row height… and Fit row height. The grid changes nothing itself: the Consumer keeps the
/// heights, and a row moves when its source names another one for it (<see cref="IRowHeightsSource"/>, ADR-0870).
/// </summary>
/// <param name="Rows">The rows, by position in the whole result, in runs that rise and never touch: the row whose edge
/// was dragged, or every row wholly selected where it is one of them. A million rows wholly selected are one run.</param>
/// <param name="HeightPx">The height for each of them, in CSS pixels; null where the user asked for the height the row
/// needs, which is no height of its own.</param>
/// <param name="RowSequenceVersion">The Row Sequence Version the positions were read under (ADR-0011): a Consumer that
/// writes them down elsewhere drops a change taken against another.</param>
public sealed record RowHeightChange(IReadOnlyList<RowRange> Rows, double? HeightPx, int RowSequenceVersion);
