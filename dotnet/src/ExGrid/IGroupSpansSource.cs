namespace ExGrid;

/// <summary>
/// A Grid Source whose rows are gathered under group rows, which says how far each group reaches, so the grid holds a
/// group's row under its header while the group's rows scroll by (ADR-0711). Over a source that is not one, a group row
/// scrolls away with the rest.
/// <para><see cref="InMemoryGridSource{TRow}"/> made with a grouping is one.</para>
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public interface IGroupSpansSource<TRow>
{
    /// <summary>The group rows that stand over the Window's rows, or null where none is to be held.
    /// <see cref="IGridSource{TRow}.StateChanged"/> is raised when this changes.</summary>
    GridGroupSpans<TRow>? GroupSpans { get; }
}

/// <summary>The group rows that stand over a source's rows (ADR-0711).</summary>
/// <param name="Levels">The most group rows that stand over one row of the result, whether or not the Window shows such
/// a row now: what the grid keeps clear above a row it scrolls to before the source has said what stands over it.</param>
/// <param name="Spans">Every open group with a row in the Window, in the order of their group rows' positions. Each is
/// whole inside another or apart from it.</param>
/// <typeparam name="TRow">The row type.</typeparam>
public sealed record GridGroupSpans<TRow>(int Levels, IReadOnlyList<GridGroupSpan<TRow>> Spans);

/// <summary>One group row and the rows it stands over (ADR-0711).</summary>
/// <param name="Position">Where the group row stands in the result.</param>
/// <param name="Through">Where the last row of its group stands, a subtotal row after them included.</param>
/// <param name="Row">The group row itself, read where the Window does not hold it. One that is neither here nor there is
/// painted as a Placeholder.</param>
/// <typeparam name="TRow">The row type.</typeparam>
public readonly record struct GridGroupSpan<TRow>(int Position, int Through, TRow? Row = default);
