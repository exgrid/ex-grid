namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>The Unread Cells (ADR-0835).</summary>
    private readonly HashSet<CellAddress> _unreadCells = [];

    /// <summary>
    /// What the cell at <paramref name="address"/> shows that the engine did not compute, or could not show as the file it came
    /// from does (ADR-0835): an Unread Cell's saved Value, a Value computed from one, or a Value whose Number Format the engine
    /// does not read. <see langword="null"/> for every other cell, and for one that shows nothing.
    /// </summary>
    public UnreadMark? UnreadMark(CellAddress address)
    {
        if (_cells.GetValueOrDefault(address) is not { Value: { } value } cell) return null;
        var source = cell.SpilledFrom is { } anchor ? _cells.GetValueOrDefault(anchor) : cell;
        if (source?.Entry?.Unread is { } unread) return new UnreadMark(UnreadMarkKind.Formula) { Reason = unread.Reason, Anchor = source.Address };
        if (source is { Entry.IsFormula: true, ReadsUnread: true }) return new UnreadMark(UnreadMarkKind.Dependent);
        var format = GetNumberFormat(address);
        return format.IsUnread && value.Kind == ValueKind.Number ? new UnreadMark(UnreadMarkKind.NumberFormat) { Code = format.Code } : null;
    }
}
