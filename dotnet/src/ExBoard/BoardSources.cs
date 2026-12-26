using System.Globalization;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExBoard;

/// <summary>
/// An input held where the data lives (ADR-0343): the host's own code, which says the input's shape,
/// fetches a grid's rows and, if it can, makes a pivot's Pivot Source. The Board never talks to a server
/// itself; each call here is handed the narrowing the Board's links put on the view, for the host to
/// execute where the data lives.
/// </summary>
/// <param name="shape">Answers the input's shape, before any row (ADR-0341).</param>
/// <param name="fetch">Answers a grid view's query, narrowed by its links, with a page of rows.</param>
public sealed class BoardSource(Func<CancellationToken, ValueTask<DataShape>> shape, Func<BoardQuery, CancellationToken, ValueTask<ShapedPage>> fetch)
    : IShapedSource
{
    private readonly Func<CancellationToken, ValueTask<DataShape>> _shape = shape ?? throw new ArgumentNullException(nameof(shape));

    /// <summary>Answers a grid view's query, narrowed by its links, with a page of rows.</summary>
    public Func<BoardQuery, CancellationToken, ValueTask<ShapedPage>> Fetch { get; } = fetch ?? throw new ArgumentNullException(nameof(fetch));

    /// <summary>
    /// Makes a pivot view's source over the input's rows that the given conditions let through (all of
    /// them; none for the whole input), such as a <see cref="FetchingPivotSource"/> answering Leaf
    /// Aggregates where the data lives, the engine building the report and its totals from them
    /// (ADR-0343, ADR-0370 section 3); or null where the host cannot. Called again each time the view's
    /// narrowing changes. A Board with a pivot over this input is refused when null.
    /// </summary>
    public Func<IReadOnlyList<LinkCondition>, PivotSource>? Pivot { get; init; }

    /// <summary>
    /// Makes a source over the input's rows that the given conditions and every one of the ranges let through, for a host
    /// whose server executes a range itself, as SQL's <c>WHERE</c> does (ADR-0762); or null where the host cannot. A source
    /// that has it is handed the ranges a Figure View keeps; one without is asked the column's values, its own Leaf
    /// Aggregates by it, and those in the range are kept in the Board, which a column of more than 200,000 values, such as a
    /// time to the second, is refused. Its fields and answers are those of the source <see cref="Pivot"/> makes.
    /// </summary>
    public Func<IReadOnlyList<LinkCondition>, IReadOnlyList<BoardRange>, PivotSource>? PivotWithin { get; init; }

    /// <summary>
    /// Answers a chart view's series with the points it draws, thinned where the data lives (ADR-0344), as
    /// <see cref="ChartSource.Thin"/> thins, under the narrowing the Board's links put on the view; or null
    /// where the host cannot. A Board with a chart over this input is refused when null.
    /// </summary>
    public Func<BoardChartQuery, CancellationToken, ValueTask<ChartSourceAnswer>>? Thin { get; init; }

    /// <summary>
    /// Answers a link from a pivot view over this input with the values of the link's columns among the
    /// rows under the selected cells (ADR-0345), as <see cref="ValuesUnder"/> reads them; or null where the
    /// host cannot. A Board with such a link is refused when null.
    /// </summary>
    public Func<BoardCellsQuery, CancellationToken, ValueTask<LinkCondition>>? Under { get; init; }

    /// <summary>
    /// The reference implementation of <see cref="Under"/> (ADR-0345), and the reading the Board makes of
    /// a pivot over a Snapshot: the values of <see cref="BoardCellsQuery.On"/> of every row of
    /// <paramref name="data"/> the narrowing lets through and any of the cells stands for. A cell is over
    /// the rows whose values are the Items its paths name, so a cell on a subtotal stands for every Item
    /// below it and a grand total for every row; a row the layout's Hidden Items or filters leave out is under none
    /// (<see cref="PivotEngine.RowsShown"/>, ADR-0884), and an Item of a field the layout groups stands for every value in the group (ADR-0783).
    /// </summary>
    /// <exception cref="ArgumentException">A cell names a field, or the link a column, that the data does not hold.</exception>
    public static LinkCondition ValuesUnder(Snapshot data, BoardCellsQuery query)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(query);
        // A Value Filter is judged over the rows let through, so they are copied for it; every other filter judges an
        // Item by itself, whatever the rows, and the rows are read in place.
        if (query.Narrowing.Count > 0 && Placements(query.Layout).Any(f => f.ValueFilter is not null))
            return ValuesUnder(Narrowing.Copy(data, Narrowing.Positions(data, query.Narrowing)), query with { Narrowing = [] });
        var snapshot = data;
        // The rows the narrowing lets through, read in place rather than copied.
        IEnumerable<int> through = query.Narrowing.Count == 0 ? Enumerable.Range(0, data.Rows.Count) : Narrowing.Positions(data, query.Narrowing);
        // The Item a row's value is of a field the layout places: its group, where the layout groups the field (ADR-0783).
        PivotItemKey Item(SnapshotRow row, (SnapshotColumn Column, PivotFieldGroup? Group) field) => PivotItemKey.For(snapshot.ValueAt(row, field.Column), field.Group);
        // The cells grouped by the fields their paths name, each group a set of the Items they name
        // there, so a row's keys are read once and looked up, not compared with every cell. A step naming
        // no column of the data would constrain nothing, and so let through rows the cell does not stand for.
        var groups = new Dictionary<string, ((SnapshotColumn Column, PivotFieldGroup? Group)[] Fields, HashSet<PivotItemKey[]> Items)>(StringComparer.Ordinal);
        foreach (var cell in query.Cells)
        {
            var steps = cell.Items.ToArray();
            var fields = string.Join("\u001f", steps.Select(i => i.Field));
            if (!groups.TryGetValue(fields, out var group))
            {
                group = (steps.Select(i => snapshot.TryGetColumn(BoardDiff.SourceField(query.Layout, i.Field), out var column) ? (column, BoardDiff.GroupNamed(query.Layout, i.Field))
                    : throw new ArgumentException($"A cell names field '{i.Field}', which pivot '{query.View}' does not read from its data.", nameof(query))).ToArray(),
                    new HashSet<PivotItemKey[]>(BoundBoard.ItemsComparer.Instance));
                groups.Add(fields, group);
            }
            group.Items.Add([.. steps.Select(i => i.Item)]);
        }
        var columns = query.On.Select(n => snapshot.TryGetColumn(n, out var column) ? column
            : throw new ArgumentException($"The link compares column '{n}', which pivot '{query.View}' does not read from its data.", nameof(query))).ToArray();
        var shown = Filters(query.Layout)
            ? PivotEngine.RowsShown(data, query.Layout, new PivotOptions { Culture = query.Culture, Today = query.Today }).ToHashSet()
            : null;
        var tuples = new List<object?[]>();
        foreach (var position in through)
        {
            if (shown is not null && !shown.Contains(position))
                continue;
            var row = snapshot.Rows[position];
            if (groups.Values.Any(g => g.Items.Contains([.. g.Fields.Select(field => Item(row, field))])))
                tuples.Add([.. columns.Select(c => snapshot.ValueAt(row, c))]);
        }
        return new LinkCondition(query.On, tuples);
    }

    private static IEnumerable<PivotFieldPlacement> Placements(PivotLayout layout) => layout.Rows.Concat(layout.Columns).Concat(layout.Filters);

    /// <summary>Whether a layout leaves any row out: a field it places hides Items or carries a filter (ADR-0884).</summary>
    internal static bool Filters(PivotLayout layout) =>
        Placements(layout).Any(f => f.HiddenItems.Count > 0 || f.LabelFilter is not null || f.DateFilter is not null || f.ValueFilter is not null);

    /// <inheritdoc />
    public async ValueTask<DataShape?> ShapeAsync(CancellationToken cancellationToken = default) => await _shape(cancellationToken).ConfigureAwait(false);
}

/// <summary>
/// What a grid view over a <see cref="BoardSource"/> asks (ADR-0343): the grid's own query, its range, sort
/// and filter (ADR-0025), and the conditions the Board's links narrow the view by now, every one of which
/// a row must meet. Empty while nothing narrows it.
/// </summary>
/// <param name="View">The id of the grid view asking.</param>
/// <param name="Grid">The grid's query.</param>
/// <param name="Narrowing">The links' conditions, each over its link's columns.</param>
public sealed record BoardQuery(string View, GridQuery Grid, IReadOnlyList<LinkCondition> Narrowing);

/// <summary>
/// What a chart view over a <see cref="BoardSource"/> asks for each of its series (ADR-0344): the Chart
/// Source's question, and the conditions the Board's links narrow the view by now, every one of which a
/// row must meet. Empty while nothing narrows it.
/// </summary>
/// <param name="View">The id of the chart view asking.</param>
/// <param name="Chart">The column, the range and the pixels asked for.</param>
/// <param name="Narrowing">The links' conditions, each over its link's columns.</param>
public sealed record BoardChartQuery(string View, ChartSourceQuery Chart, IReadOnlyList<LinkCondition> Narrowing);

/// <summary>
/// What a link from a pivot view over a <see cref="BoardSource"/> asks as its cells are selected
/// (ADR-0345): the values of <see cref="On"/> among the rows under any of <see cref="Cells"/>.
/// </summary>
/// <param name="View">The id of the pivot view the cells are selected in.</param>
/// <param name="Layout">The layout the cells were read from, with the Items it hides and its filters.</param>
/// <param name="Cells">The cells selected, by the Items their paths name.</param>
/// <param name="On">The link's columns.</param>
/// <param name="Narrowing">The conditions the pivot's own links narrow it by now, every one of which a row must meet.</param>
public sealed record BoardCellsQuery(string View, PivotLayout Layout, IReadOnlyList<PivotCellItems> Cells, IReadOnlyList<string> On, IReadOnlyList<LinkCondition> Narrowing)
{
    /// <summary>The culture the pivot's Label Filters are judged in; the invariant culture unless given.</summary>
    public CultureInfo Culture { get; init; } = CultureInfo.InvariantCulture;

    /// <summary>The day a Date Filter's periods are told from; null for the day on the answering machine's clock.</summary>
    public DateOnly? Today { get; init; }
}
