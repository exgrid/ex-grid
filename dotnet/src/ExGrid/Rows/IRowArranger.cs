namespace ExGrid.Rows;

/// <summary>What puts the rows of a result under one another: a grouping (ADR-0710) or a tree (ADR-0861).</summary>
internal interface IRowArranger<TRow>
{
    /// <summary>The rows to show for a result; the rows as last arranged again where <paramref name="held"/>, every row held in
    /// the source's order, is null.</summary>
    Arrangement<TRow> Arrange(IReadOnlyList<TRow> result, TRow[]? held, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts);

    /// <summary>What is open and what is kept, as it stands: the answer puts it back.</summary>
    Action Held();
}

/// <summary>The rows of a result as they are shown.</summary>
/// <param name="Rows">The rows in order.</param>
/// <param name="MadeFor">Beside each, what a row a grouping made stands for, null for a row of the data.</param>
/// <param name="Spans">How far each open row reaches, null where none is to be held (ADR-0711).</param>
/// <param name="Left">The rows the trailing rows are made from.</param>
/// <param name="Signs">What the grid paints of each row that its instance does not say, where that can change under the same
/// instances: a closed row whose last child is removed is the same row without its toggle. Null for none.</param>
internal sealed record Arrangement<TRow>(
    List<TRow> Rows, IReadOnlyList<MadeRow?> MadeFor, GridGroupSpans<TRow>? Spans, IReadOnlyList<TRow> Left, IReadOnlyList<int>? Signs);
