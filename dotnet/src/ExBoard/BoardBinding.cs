using System.Globalization;
using ExChart;
using ExChart.Engine;
using ExGrid;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;
using ExGrid.Selection;
using ExPivot.Engine;
using ExSheet.Engine;

namespace ExBoard;

/// <summary>
/// A Board with every input bound to its data (ADR-0341): each input's shape checked against its
/// declaration, and each view made what it draws. Built by <see cref="Bind(BoardReading, IReadOnlyDictionary{string, Snapshot}, CultureInfo?, BoardDiff?)"/>; drawn by the
/// <c>ExBoard</c> component.
/// </summary>
public sealed class BoundBoard
{
    private readonly Dictionary<BoardLink, LinkCondition> _conditions = [];
    private readonly Dictionary<string, (LinkCondition Condition, Snapshot From)> _taken = new(StringComparer.Ordinal);
    private readonly CultureInfo _culture;
    // The questions for what a pivot's filters let through, still to be answered.
    private readonly HashSet<Task> _filtering = [];
    // Whether the charts and the figures read through their sources were asked a first time: until then a narrowing asks
    // nothing of them.
    private bool _begun;

    // The Snapshots the views read: the host's, or, for an input whose user fills columns in or that computes some, one that
    // holds them after the host's own (ADR-0802, ADR-0806).
    private readonly Dictionary<string, Snapshot> _read;
    private readonly Dictionary<string, EnteredInput> _entered;

    private BoundBoard(BoardReading board, BoundData data, IReadOnlyDictionary<string, BoardSource> sources,
        IReadOnlyList<BoundView> views, IReadOnlyList<string> dropped, CultureInfo culture)
    {
        _culture = culture;
        Board = board;
        Data = data.Host;
        _read = data.Read;
        _entered = data.Entered;
        Blanks = data.Blanks;
        Sources = sources;
        Views = views;
        Dropped = dropped;
    }

    /// <summary>What of the Diff laid over at <see cref="Bind(BoardReading, IReadOnlyDictionary{string, Snapshot}, CultureInfo?, BoardDiff?)"/> no longer fit the Board, one sentence
    /// per part naming its path (<see cref="BoardDiff.FitTo"/>); empty when everything applied.</summary>
    public IReadOnlyList<string> Dropped { get; }

    /// <summary>
    /// What the user has changed, as one Board Diff (ADR-0340, Q7): each view's part that differs from
    /// what the Board writes. The Board itself is never rewritten.
    /// </summary>
    public BoardDiff Diff => new(
        Parts(Views.OfType<BoundGridView>().Select(v => (v.View.Id, v.Change))),
        Parts(Views.OfType<BoundPivotView>().Select(v => (v.View.Id, v.Change))),
        Parts(Views.OfType<BoundChartView>().Select(v => (v.View.Id, v.Change)).Concat(Views.OfType<BoundPivotChartView>().Select(v => (v.View.Id, v.Change)))),
        Parts(Views.OfType<BoundSheetView>().Select(v => (v.View.Id, v.Change))),
        Parts(_entered.Select(input => (input.Key, input.Value.Change))));

    // Each view's part read once, and those with none left out.
    private static Dictionary<string, T> Parts<T>(IEnumerable<(string Id, T? Part)> parts) where T : class
    {
        var kept = new Dictionary<string, T>(StringComparer.Ordinal);
        foreach (var (id, part) in parts)
        {
            if (part is not null)
                kept[id] = part;
        }
        return kept;
    }

    /// <summary>The Board.</summary>
    public BoardReading Board { get; }

    /// <summary>The Snapshot each input held in memory is bound to: the one the host gave, without the columns the
    /// user fills in and those the Board computes, which the views read from Snapshots of their own (ADR-0802, ADR-0806).</summary>
    public IReadOnlyDictionary<string, Snapshot> Data { get; }

    /// <summary>For each input that computes columns, how many of its rows each is Blank in, and why (ADR-0802).</summary>
    internal IReadOnlyDictionary<string, IReadOnlyList<ComputedBlanks>> Blanks { get; }

    /// <summary>What the user has filled in of input <paramref name="name"/> (ADR-0806): the positions in
    /// <see cref="Snapshot.Rows"/> of the rows filled in, in the data's order. Empty for an input with no Entered
    /// Column.</summary>
    public IReadOnlyList<int> EnteredRows(string name) => _entered.TryGetValue(name, out var entered) ? entered.Positions : [];

    /// <summary>The positions of the rows of input <paramref name="name"/> that the user or an AI has filled in (ADR-0893): those an
    /// output of what is filled in hands on.</summary>
    public IReadOnlyList<int> FilledRows(string name) => _entered.TryGetValue(name, out var entered) ? entered.Filled : [];

    /// <summary>Whether what stands in <paramref name="column"/> of the row at <paramref name="row"/> of input <paramref name="name"/> is
    /// an AI's, and no person has written over it (ADR-0893).</summary>
    public bool IsFromAi(string name, int row, string column) => _entered.TryGetValue(name, out var entered) && entered.IsFromAi(row, column);

    /// <summary>How many rows of input <paramref name="name"/> an AI has answered in its AI Column <paramref name="column"/>.</summary>
    internal int AnsweredCount(string name, string column) => _entered[name].AnsweredCount(column);

    /// <summary>Whether the user filled in <paramref name="column"/> of input <paramref name="name"/> in the row at
    /// <paramref name="row"/>.</summary>
    internal bool IsEntered(string name, int row, string column) => _entered.TryGetValue(name, out var entered) && entered.Has(row, column);

    /// <summary>The Snapshot the views over input <paramref name="name"/> read: the host's, with the Entered and the Computed
    /// Columns after its own.</summary>
    internal Snapshot ReadBy(string name) => _read[name];

    /// <summary>The source each input held where the data lives is bound to (ADR-0343).</summary>
    public IReadOnlyDictionary<string, BoardSource> Sources { get; }

    /// <summary>The views, in the Board's order.</summary>
    public IReadOnlyList<BoundView> Views { get; }

    /// <summary>The view whose id is <paramref name="id"/>.</summary>
    public BoundView this[string id] => Views.First(v => v.View.Id == id);

    /// <summary>The condition <paramref name="link"/> narrows by now, or null while its view selects nothing.</summary>
    public LinkCondition? ConditionOf(BoardLink link) => _conditions.GetValueOrDefault(link);

    /// <summary>
    /// The condition <paramref name="selection"/>, made in <paramref name="link"/>'s grid, narrows by:
    /// the values in the link's columns of every row the selection covers, in any column, read from
    /// the rows the grid shows, a group's row standing for its rows and the grand total for every row, shown or not
    /// (ADR-0801); null when it selects nothing, which narrows nothing (ADR-0011), and
    /// when it reaches rows the grid does not hold, which a grid over a source held on a server has not
    /// fetched (ADR-0343).
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="link"/> is not one of the Board's, or starts at another view than a grid.</exception>
    public LinkCondition? ConditionOf(BoardLink link, GridSelection selection)
    {
        ArgumentNullException.ThrowIfNull(selection);
        return LinkFrom(link) is BoundGridView grid
            ? SelectedIn(grid, selection) is { } selected ? ConditionOn(link.On, selected.StoodFor).Condition : null
            : throw StartsAt(link, "rows are selected in a grid");
    }

    /// <summary>
    /// The condition <paramref name="cells"/>, selected in <paramref name="link"/>'s pivot, narrows by
    /// (ADR-0340, Q5): the values in the link's columns of every row of the pivot's data under any of
    /// the cells, read from the rows the pivot shows. A cell is over the rows whose values are the Items
    /// its paths name, so a cell on a subtotal stands for every Item below it and a grand total for
    /// every row; an Item the pivot hides is under none. Null when no cell is selected, which narrows
    /// nothing (ADR-0011).
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="link"/> is not one of the Board's, or starts at another view than a pivot.</exception>
    public LinkCondition? ConditionOf(BoardLink link, IReadOnlyList<PivotCellItems> cells)
    {
        ArgumentNullException.ThrowIfNull(cells);
        if (link is { By: BoardLinkBy.Filters })
            throw new ArgumentException($"The link narrows by the filters of pivot '{link.From}', not by its cells.", nameof(link));
        return LinkFrom(link) is BoundPivotView pivot
            ? CellCondition(pivot, link.On, cells)
            : throw StartsAt(link, "cells are selected in a pivot");
    }

    /// <summary>
    /// The condition <paramref name="points"/>, selected in <paramref name="link"/>'s chart, narrows by (ADR-0936): the values in the
    /// link's columns of every row they were read from, as <see cref="ChartSpecReading.RowsAt"/> says them. With none
    /// selected it is what the user has gone into there (ADR-0937), and null at the chart's top, which narrows nothing (ADR-0011); points with no row, as a 0 read where there is none, let no row through.
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="link"/> is not one of the Board's, or starts at another view than a chart.</exception>
    public LinkCondition? ConditionOfPoints(BoardLink link, IReadOnlyList<SelectedPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        return LinkFrom(link) is BoundChartView chart
            ? ConditionUnder(link, chart.RowsUnder(points))
            : throw StartsAt(link, "points are selected in a chart");
    }

    private ArgumentException StartsAt(BoardLink link, string selected) =>
        new($"The link starts at {BoardSpec.KindOf(this[link.From].View)} '{link.From}', and {selected}.", nameof(link));

    // What the rows under the points of a chart hold in the link's columns: nothing lets none through, and no point is no condition.
    private LinkCondition? ConditionUnder(BoardLink link, IReadOnlyList<ChartPointRows> under) => under.Count == 0 ? null : new LinkCondition(link.On, under.SelectMany(point =>
    {
        var shape = Board.Input(point.Data)!.Shape;
        var columns = link.On.Select(name => shape.Columns.First(c => c.Name == name)).ToArray();
        return point.Rows.Select(row => columns.Select(c => ChartValues.Read(point.Table.Value(c.Name, row), c.Kind, c.Name)).ToArray());
    }));

    // The grand total's cell, which stands for every row a pivot shows.
    private static readonly PivotCellItems[] EveryRow = [new([], [])];

    // The question for the values of a link's columns under cells of a pivot, as its layout is now.
    private BoardCellsQuery Under(BoundPivotView pivot, IReadOnlyList<PivotCellItems> cells, IReadOnlyList<string> on, IReadOnlyList<LinkCondition> narrowing) =>
        new(pivot.View.Id, pivot.Layout, cells, on, narrowing) { Culture = _culture, Today = DateOnly.FromDateTime(DateTime.Now) };

    private BoardLink[] LinksFrom(string from, BoardLinkBy by) => [.. Board.Links.Where(l => l.From == from && l.By == by)];

    private LinkCondition? CellCondition(BoundPivotView pivot, IReadOnlyList<string> on, IReadOnlyList<PivotCellItems> cells) =>
        cells.Count == 0 ? null : BoardSource.ValuesUnder(pivot.Source!.Snapshot, Under(pivot, cells, on, []));

    internal sealed class ItemsComparer : IEqualityComparer<PivotItemKey[]>
    {
        public static readonly ItemsComparer Instance = new();

        public bool Equals(PivotItemKey[]? x, PivotItemKey[]? y) => x is not null && y is not null && x.AsSpan().SequenceEqual(y);

        public int GetHashCode(PivotItemKey[] items)
        {
            var hash = new HashCode();
            foreach (var item in items)
                hash.Add(item);
            return hash.ToHashCode();
        }
    }

    /// <summary>The rows a selection covers, each once and in the order met (ADR-0801).</summary>
    /// <param name="Rows">Those of the data selected themselves: what an output hands on.</param>
    /// <param name="StoodFor">Those, and the rows each group's row and the grand total stand for, shown or not: what a link
    /// narrows by.</param>
    /// <param name="Withheld">Why an output takes none of them: a row that stands for others is selected, and not every one
    /// of those.</param>
    private sealed record SelectedRows(IReadOnlyList<ShapedRow> Rows, IReadOnlyList<ShapedRow> StoodFor, string? Withheld);

    // The rows of the grid's the selection covers; null when it selects none, or reaches past the rows held (Unheld).
    private static SelectedRows? SelectedIn(BoundGridView grid, GridSelection selection)
    {
        // A selection taken against other rows than these is dropped, never read against them.
        if (selection.Ranges.Count == 0 || selection.Ranges.Any(range => Unheld(grid, range)))
            return null;
        var (shown, start) = (grid.Source.Window, grid.Source.WindowStart);
        var taken = new HashSet<ShapedRow>();
        var met = new List<ShapedRow>();
        foreach (var range in selection.Ranges)
        {
            for (var r = range.TopRow; r <= range.BottomRow; r++)
            {
                if (taken.Add(shown[r - start]))
                    met.Add(shown[r - start]);
            }
        }
        var rows = met.Where(row => row.Kind == RowKind.Detail).ToList();
        if (rows.Count == met.Count)
            return new SelectedRows(rows, rows, null);
        var stoodFor = met.SelectMany(row => row.Kind == RowKind.Detail ? [row] : row.Rows).Distinct().ToList();
        // The total of a grid left with no row stands for none, and so selects nothing.
        if (stoodFor.Count == 0)
            return null;
        var unmet = met.Find(row => row.Rows.Count > rows.Count || row.Rows.Any(under => !taken.Contains(under)));
        return new SelectedRows(rows, stoodFor, unmet?.Kind switch
        {
            null => null,
            RowKind.Group => "The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.",
            _ => "The selection holds the total, and not every row it counts. Select the rows to hand on.",
        });
    }

    // The values `rows` hold in the columns `on`, and the data they were read from: the grid's Snapshot, or, over a fetched
    // source, the page they came back in, null when they came back in pages of different versions.
    private static (LinkCondition Condition, Snapshot? From) ConditionOn(IReadOnlyList<string> on, IReadOnlyList<ShapedRow> rows)
    {
        var tuples = new List<object?[]>(rows.Count);
        Snapshot? page = null;
        SnapshotColumn[] columns = [];
        var versions = new HashSet<long>();
        foreach (var row in rows)
        {
            if (!ReferenceEquals(row.Page, page))
            {
                page = row.Page;
                columns = [.. on.Select(n => page[n])];
                versions.Add(page.Version);
            }
            tuples.Add([.. columns.Select(c => row.Page.ValueAt(row.At, c))]);
        }
        return (new LinkCondition(on, tuples), versions.Count == 1 ? page : null);
    }

    private static bool Unheld(BoundGridView grid, SelectionRange range) =>
        range.TopRow < grid.Source.WindowStart || range.BottomRow >= grid.Source.WindowStart + grid.Source.Window.Count;

    /// <summary>
    /// Narrows every view <paramref name="link"/> reaches by <paramref name="condition"/>, or, given
    /// null, takes the link's narrowing away (ADR-0340, Q5). A view narrowed by several links shows
    /// the rows all of them let through. A grid keeps its rows' sort and filter, and the user's; a
    /// pivot is given a source over the rows let through, and a chart its data read again from them; a
    /// chart its spec cannot draw from them says why in <see cref="BoundChartView.Refusal"/>.
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="link"/> is not one of the Board's, or
    /// <paramref name="condition"/> compares other columns than it does.</exception>
    public void Narrow(BoardLink link, LinkCondition? condition)
    {
        if (Set(link, condition))
        {
            foreach (var target in link.To)
                NarrowView(target);
        }
    }

    /// <summary>
    /// Narrows by <paramref name="selection"/>, made in grid view <paramref name="from"/>: each link
    /// from it narrows by the condition the selection makes (<see cref="ConditionOf(BoardLink, GridSelection)"/>),
    /// and each view they reach is narrowed once. A selection that moves within the same values, an
    /// arrow key inside the selected rows, narrows nothing again. One holding a group's row, or the grand total's, without
    /// every row it stands for narrows by them all and hands nothing on, and <see cref="BoundGridView.Withheld"/> says why
    /// (ADR-0801).
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    public bool Select(string from, GridSelection selection)
    {
        ArgumentNullException.ThrowIfNull(from);
        ArgumentNullException.ThrowIfNull(selection);
        SelectedRows? selected = null;
        if (this[from] is BoundGridView grid)
        {
            selected = SelectedIn(grid, selection);
            grid.Withheld = selected?.Withheld;
            // Over a source held on a server, a selection reaching rows not fetched is said, not read (ADR-0343).
            grid.Unread = grid.Fetched is not null && selection.Ranges.Any(r => Unheld(grid, r))
                ? "The selection reaches rows not fetched from the source, so it narrows nothing and hands nothing on."
                : null;
            foreach (var output in Board.Outputs.Where(o => o.From == from))
            {
                if (selected is null || selected.Withheld is not null)
                {
                    _taken.Remove(output.Name);
                    continue;
                }
                var (condition, read) = ConditionOn(output.On, selected.Rows);
                if (read is null)
                {
                    grid.Unread = "The selected rows were read at different versions of the source, so nothing is handed on.";
                    _taken.Remove(output.Name);
                }
                else
                {
                    _taken[output.Name] = (condition, read);
                }
            }
        }
        var targets = new HashSet<string>(StringComparer.Ordinal);
        foreach (var link in Board.Links.Where(l => l.From == from))
        {
            // Read once for them all; a selection of none, and one made in a pivot, is ConditionOf's to answer or refuse.
            if (Set(link, selected is null ? ConditionOf(link, selection) : ConditionOn(link.On, selected.StoodFor).Condition))
                targets.UnionWith(link.To);
        }
        foreach (var target in targets)
            NarrowView(target);
        return targets.Count > 0;
    }

    /// <summary>
    /// Narrows by <paramref name="cells"/>, selected in pivot view <paramref name="from"/>, as its
    /// <c>ItemsOf</c> reads them: each link from it narrows by the condition the cells make
    /// (<see cref="ConditionOf(BoardLink, IReadOnlyList{PivotCellItems})"/>), and each view they reach is
    /// narrowed once. Null, a selection the pivot could not read, narrows nothing, as no selection does.
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    /// <exception cref="InvalidOperationException">The pivot is over a source held on a server, whose rows
    /// are asked for there (<see cref="SelectCellsAsync"/>).</exception>
    public bool SelectCells(string from, IReadOnlyList<PivotCellItems>? cells)
    {
        ArgumentNullException.ThrowIfNull(from);
        if (this[from] is not BoundPivotView pivot)
            throw new ArgumentException($"View '{from}' is not a pivot.", nameof(from));
        if (pivot.ReportSource is not null)
            throw new InvalidOperationException($"Pivot '{from}' is over a source held on a server, which is asked for the values under its cells: select them with SelectCellsAsync.");
        var targets = new HashSet<string>(StringComparer.Ordinal);
        foreach (var link in LinksFrom(from, BoardLinkBy.Selection))
        {
            if (Set(link, cells is null ? null : CellCondition(pivot, link.On, cells)))
                targets.UnionWith(link.To);
        }
        foreach (var target in targets)
            NarrowView(target);
        return targets.Count > 0;
    }

    /// <summary>
    /// <see cref="SelectCells"/> for any pivot: over a source held on a server, each link from it asks the
    /// source for the values under the cells (ADR-0345), and the views it reaches are narrowed once every
    /// answer has come. A selection a later one has replaced narrows nothing when its answers come (spine
    /// rule 6), and answers false.
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    /// <exception cref="Exception">The source failed to answer the newest selection; its links let go, so nothing is narrowed by it.</exception>
    public async Task<bool> SelectCellsAsync(string from, IReadOnlyList<PivotCellItems>? cells, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(from);
        if (this[from] is not BoundPivotView pivot)
            throw new ArgumentException($"View '{from}' is not a pivot.", nameof(from));
        if (pivot.ReportSource is null)
            return SelectCells(from, cells);
        var selected = ++pivot.Selected;
        var links = LinksFrom(from, BoardLinkBy.Selection);
        var conditions = new LinkCondition?[links.Length];
        if (cells is { Count: > 0 })
        {
            var narrowing = _conditions.Where(c => c.Key.To.Contains(from)).Select(c => c.Value).ToArray();
            var under = Sources[pivot.Input].Under!;
            // Asked together, and resumed where the Board was called (no ConfigureAwait(false)): what follows
            // narrows views, whose renderer is the caller's.
            var asks = links.Select(l => under(Under(pivot, cells, l.On, narrowing), cancellationToken).AsTask()).ToArray();
            try
            {
                var answered = await Task.WhenAll(asks);
                answered.CopyTo(conditions, 0);
            }
            catch when (selected == pivot.Selected)
            {
                // The newest selection was not answered: its links let go, so no view stays narrowed by the
                // selection before it while the pivot shows this one (spine rule 1).
                var released = new HashSet<string>(StringComparer.Ordinal);
                foreach (var link in links)
                {
                    if (Set(link, null))
                        released.UnionWith(link.To);
                }
                foreach (var target in released)
                    NarrowView(target);
                throw;
            }
            catch
            {
                // A selection a later one replaced: its failure says nothing about what is shown (spine rule 6).
                return false;
            }
        }
        return selected == pivot.Selected && NarrowBy(links, conditions);
    }

    // Sets each link's condition, and narrows each view they reach once; whether any was.
    private bool NarrowBy(BoardLink[] links, LinkCondition?[] conditions)
    {
        var targets = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < links.Length; i++)
        {
            if (Set(links[i], conditions[i]))
                targets.UnionWith(links[i].To);
        }
        foreach (var target in targets)
            NarrowView(target);
        return targets.Count > 0;
    }

    /// <summary>
    /// Narrows by <paramref name="points"/>, the whole of what is selected in chart view <paramref name="from"/> now (ADR-0936): each
    /// link from it narrows by the condition the points make (<see cref="ConditionOfPoints"/>), and each view they reach is narrowed
    /// once. None narrows by what the user has gone into there (ADR-0937), and at the chart's top by nothing.
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    /// <exception cref="ArgumentException">View <paramref name="from"/> is not a chart.</exception>
    public bool SelectPoints(string from, IReadOnlyList<SelectedPoint> points)
    {
        ArgumentNullException.ThrowIfNull(from);
        ArgumentNullException.ThrowIfNull(points);
        if (this[from] is not BoundChartView chart)
            throw new ArgumentException($"View '{from}' is not a chart.", nameof(from));
        return NarrowBy(from, chart.Select(points));
    }

    /// <summary>
    /// Goes into <paramref name="opened"/> in chart view <paramref name="id"/> (ADR-0937): the names of the positions the user opened, outermost first, or none for
    /// the chart's top. The chart is read again of what is there, over its whole range and with nothing selected, both of which were of the
    /// positions left; and each link from it narrows by the rows under what was opened.
    /// </summary>
    /// <returns>Whether they were other names than the chart stood at.</returns>
    /// <exception cref="ArgumentException">View <paramref name="id"/> is not a chart, or <paramref name="opened"/> is longer than its <c>axis.drill</c>.</exception>
    public bool OpenChart(string id, IReadOnlyList<string> opened)
    {
        ArgumentNullException.ThrowIfNull(id);
        ArgumentNullException.ThrowIfNull(opened);
        if (this[id] is not BoundChartView chart)
            throw new ArgumentException($"View '{id}' is not a chart.", nameof(id));
        if (!chart.Open(opened))
            return false;
        DrawChart(chart);
        return true;
    }

    // Narrows each view the links from a chart reach by the rows under what is selected in it, once each; whether any was.
    private bool NarrowBy(string from, IReadOnlyList<ChartPointRows> under)
    {
        var links = LinksFrom(from, BoardLinkBy.Selection);
        return NarrowBy(links, [.. links.Select(link => ConditionUnder(link, under))]);
    }

    /// <summary>Whether output <paramref name="name"/> can be confirmed: its grid selects something; for one of what the user
    /// filled in, whether anything is (ADR-0806).</summary>
    public bool CanConfirm(string name) => Board.Outputs.FirstOrDefault(output => output.Name == name) is { Entered: true } filled
        ? FilledRows(InputOf(filled)).Count > 0
        : _taken.ContainsKey(name);

    private string InputOf(BoardOutputDeclaration output) => ((BoardGridView)Board.View(output.From)!).Grid.Data;

    /// <summary>
    /// Narrows by the filters of pivot view <paramref name="from"/> as its layout has them now (ADR-0884): each link
    /// from it by <see cref="BoardLinkBy.Filters"/> narrows by the values in its columns of the rows the pivot shows,
    /// once its Hidden Items and its Label, Date and Value Filters are judged, and each view they reach is narrowed
    /// once. A pivot that leaves no row out narrows nothing, and one whose filters cannot be judged says why in
    /// <see cref="BoundPivotView.FilterFailure"/>. The Board does so itself as it is bound and as a link narrows the
    /// pivot; call it when the pivot's layout changed.
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    /// <exception cref="ArgumentException">View <paramref name="from"/> is not a pivot.</exception>
    /// <exception cref="InvalidOperationException">The pivot is over a source held on a server, whose rows
    /// are asked for there (<see cref="ApplyFiltersAsync"/>).</exception>
    public bool ApplyFilters(string from)
    {
        ArgumentNullException.ThrowIfNull(from);
        if (this[from] is not BoundPivotView pivot)
            throw new ArgumentException($"View '{from}' is not a pivot.", nameof(from));
        if (pivot.ReportSource is not null)
            throw new InvalidOperationException($"Pivot '{from}' is over a source held on a server, which is asked for the rows its filters let through: apply them with ApplyFiltersAsync.");
        var links = LinksFrom(from, BoardLinkBy.Filters);
        var conditions = new LinkCondition?[links.Length];
        string? failure = null;
        if (BoardSource.Filters(pivot.Layout))
        {
            try
            {
                conditions = [.. links.Select(l => CellCondition(pivot, l.On, EveryRow))];
            }
            catch (InvalidOperationException e)
            {
                // A layout the pivot cannot lay out narrows nothing and says why, as its report does (spine rule 1).
                failure = $"The pivot's filters cannot be judged, so they narrow nothing: {e.Message}";
            }
        }
        pivot.FilterFailure = failure;
        return NarrowBy(links, conditions);
    }

    /// <summary>
    /// <see cref="ApplyFilters"/> for any pivot: over a source held on a server, each link by
    /// <see cref="BoardLinkBy.Filters"/> asks the source for the values under the grand total, whose rows are all the
    /// pivot shows (<see cref="BoardSource.Under"/>), and the views it reaches are narrowed once every answer has come.
    /// Filters changed again meanwhile drop the answers for these, and it answers false (spine rule 6). A source that
    /// fails for the newest filters lets its links go, and says so in <see cref="BoundPivotView.FilterFailure"/>.
    /// </summary>
    /// <returns>Whether any view was narrowed again.</returns>
    /// <exception cref="ArgumentException">View <paramref name="from"/> is not a pivot.</exception>
    public async Task<bool> ApplyFiltersAsync(string from, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(from);
        if (this[from] is not BoundPivotView pivot)
            throw new ArgumentException($"View '{from}' is not a pivot.", nameof(from));
        if (pivot.ReportSource is null)
            return ApplyFilters(from);
        var links = LinksFrom(from, BoardLinkBy.Filters);
        if (links.Length == 0)
            return false;
        var filtered = ++pivot.Filtered;
        var conditions = new LinkCondition?[links.Length];
        string? failure = null;
        if (BoardSource.Filters(pivot.Layout))
        {
            var narrowing = _conditions.Where(c => c.Key.To.Contains(from)).Select(c => c.Value).ToArray();
            var under = Sources[pivot.Input].Under!;
            try
            {
                // Asked together, and resumed where the Board was called, as a selection's are.
                conditions = await Task.WhenAll(links.Select(l => under(Under(pivot, EveryRow, l.On, narrowing), cancellationToken).AsTask()));
            }
            catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                failure = $"The source did not answer for the pivot's filters, so they narrow nothing: {e.Message}";
            }
            if (filtered != pivot.Filtered)
                return false;
        }
        pivot.FilterFailure = failure;
        return NarrowBy(links, conditions);
    }

    // Applies a pivot's filters as something else moved: the answer over a server comes later, and is waited for only
    // while the Board is bound.
    private void Refilter(string pivot)
    {
        if (LinksFrom(pivot, BoardLinkBy.Filters).Length == 0)
            return;
        if (this[pivot] is BoundPivotView { ReportSource: null })
        {
            ApplyFilters(pivot);
            return;
        }
        var asked = ApplyFiltersAsync(pivot);
        if (!_begun)
            _filtering.Add(asked);
    }

    /// <summary>
    /// What confirming output <paramref name="name"/> hands on (ADR-0340, Q6): the values its grid's
    /// selection holds in its columns, on its input, with the version of the input's data they were
    /// taken against; null while its grid selects nothing. Its rows are of the Snapshot the host bound, never of the one
    /// the Board computed columns into (ADR-0802). Nothing is raised by a selection on the
    /// way: only this, called when the user confirms. An output of what the user filled in hands on every row filled in, whether the
    /// grid shows it or not, and is null while none is (ADR-0806).
    /// </summary>
    /// <exception cref="ArgumentException">The Board declares no output <paramref name="name"/>.</exception>
    public BoardOutput? Confirm(string name)
    {
        var declared = Board.Outputs.FirstOrDefault(o => o.Name == name)
            ?? throw new ArgumentException($"The Board declares no output '{name}'.", nameof(name));
        var input = InputOf(declared);
        var shape = Board.Input(input)!.Shape;
        SnapshotKind[] kinds = [.. declared.On.Select(c => shape.Columns.First(k => k.Name == c).Kind)];
        if (declared.Entered)
        {
            var positions = FilledRows(input);
            if (positions.Count == 0)
                return null;
            var whole = _read[input];
            var columns = declared.On.Select(column => whole[column]).ToArray();
            var filled = new LinkCondition(declared.On,
                positions.Select(row => (IReadOnlyList<object?>)[.. columns.Select(column => whole.ValueAt(whole.Rows[row], column))]));
            var entered = Board.Input(input)!.Entered;
            return new BoardOutput(name, input, Data[input], filled, kinds, [.. entered.Select(column => column.Name)],
                entered.Any(column => column.Ask is not null)
                    ? [.. positions.Select(row => (IReadOnlyList<string>)[.. entered.Where(column => IsFromAi(input, row, column.Name)).Select(column => column.Name)])] : []);
        }
        if (!_taken.TryGetValue(name, out var taken))
            return null;
        // The rows stand where they stood; only the Snapshot they are told of is the host's.
        var from = _read.TryGetValue(input, out var read) && ReferenceEquals(taken.From, read) ? Data[input] : taken.From;
        return new BoardOutput(name, input, from, taken.Condition, kinds);
    }

    // Records the link's condition; false when it is the one already held, which narrows nothing again.
    private bool Set(BoardLink link, LinkCondition? condition)
    {
        LinkFrom(link);
        if (condition is not null && !condition.On.SequenceEqual(link.On, StringComparer.Ordinal))
            throw new ArgumentException($"The link compares {string.Join(", ", link.On)}, and the condition {string.Join(", ", condition.On)}.", nameof(condition));
        var held = _conditions.GetValueOrDefault(link);
        if (held is null ? condition is null : held.LetsThroughAs(condition))
            return false;
        if (condition is null)
            _conditions.Remove(link);
        else
            _conditions[link] = condition;
        return true;
    }

    private BoundView LinkFrom(BoardLink link)
    {
        ArgumentNullException.ThrowIfNull(link);
        if (!Board.Links.Contains(link))
            throw new ArgumentException("The link is not one of the Board's.", nameof(link));
        return this[link.From];
    }

    private void NarrowView(string id)
    {
        var conditions = _conditions.Where(c => c.Key.To.Contains(id)).Select(c => c.Value).ToArray();
        switch (this[id])
        {
            case BoundGridView { Grid: { } held } grid:
                var rows = held.Rows;
                held.Source.ReplaceAll(conditions.Length == 0 ? rows : [.. Narrowing.Positions(held.Snapshot, conditions).Select(p => rows[p])]);
                LetGo(grid, id);
                break;
            case BoundGridView grid:
                // Held on a server: the source is asked again, handed the conditions to execute (ADR-0343).
                grid.Narrowing = conditions;
                grid.Fetched!.Source.Requery();
                LetGo(grid, id);
                break;
            case BoundPivotView { ReportSource: not null } pivot:
                pivot.ReportSource = PivotReportSource.From(Sources[pivot.Input].Pivot!(conditions));
                // Its report changed, so its selection is dropped, with an answer still on its way for it,
                // and what it narrowed is let go now (ADR-0345).
                pivot.Selected++;
                foreach (var link in LinksFrom(id, BoardLinkBy.Selection))
                    Narrow(link, null);
                // What its filters let through changed with its rows (ADR-0884).
                Refilter(id);
                break;
            case BoundPivotView pivot:
                var data = _read[pivot.Input];
                pivot.Source = conditions.Length == 0 ? pivot.Unnarrowed : PivotSource.From(Narrowing.Copy(data, Narrowing.Positions(data, conditions)));
                // Its report changed, so its selection is dropped, and what it narrowed is let go now.
                foreach (var link in LinksFrom(id, BoardLinkBy.Selection))
                    Narrow(link, null);
                Refilter(id);
                break;
            case BoundChartView { Thinned: true } chart:
                LetGo(chart, id);
                // Asked again, handed the conditions, as a fetched grid is; drawn when the answer comes.
                if (_begun)
                    _ = AskAsync(chart, default);
                break;
            case BoundChartView chart:
                DrawChart(chart);
                break;
            case BoundFigureView { Served: true } figure:
                // Asked again, handed the conditions; shown as asked until the answer comes (ADR-0760).
                if (_begun)
                    _ = AskFigureAsync(figure, default);
                break;
            case BoundFigureView figure:
                ReadFigure(figure);
                break;
            case BoundSheetView sheet:
                // Its Formulas read the rows let through, and are computed again as they come; its cells are the user's.
                sheet.NarrowTo(conditions);
                break;
        }
    }

    // Reads a chart again: what is under the names gone into (ADR-0937), of the rows its links let through. Its points are others, so what was
    // selected of them is dropped, and what the chart narrows is now what is under those names (ADR-0936).
    private void DrawChart(BoundChartView chart)
    {
        var id = chart.View.Id;
        var conditions = NarrowingOf(id);
        if (conditions.Count == 0 && chart.Waits is { } waits)
        {
            chart.Refusal = waits.Shown;
        }
        else if (conditions.Count == 0 && chart.Opened.Count == 0)
        {
            chart.Reading = chart.Whole;
            chart.Refusal = null;
        }
        else
        {
            var path = $"views[{Board.Views.ToList().FindIndex(v => v.Id == id)}].chart";
            try
            {
                var reading = ReadChart((BoardChartView)chart.View, _read, Board.Inputs.ToDictionary(i => i.Name, StringComparer.Ordinal), path,
                    conditions.Count == 0 ? null : name => Narrowing.Positions(_read[name], conditions), chart.Opened);
                // Each series looks as it does in the whole: a colour that changed hands would name another desk (ADR-0936). A surface has none.
                chart.Reading = reading.Surface is null ? reading.WithLooksOf(chart.Whole) : reading;
                chart.Refusal = null;
            }
            catch (BoardRefusedException refused)
            {
                chart.Refusal = chart.Waits is { } waiting ? $"{waiting.Shown} What is selected now cannot be drawn: {refused.Message}" : $"{refused.Path}: {refused.Message}";
            }
        }
        NarrowBy(id, chart.Select([]));
    }

    private IReadOnlyList<LinkCondition> NarrowingOf(string id) => [.. _conditions.Where(c => c.Key.To.Contains(id)).Select(c => c.Value)];

    // Computes a figure over the Snapshots its inputs are bound to, under the narrowing it has now.
    private void ReadFigure(BoundFigureView view)
    {
        var narrowing = NarrowingOf(view.View.Id);
        var figure = view.Figure;
        view.Show(new FigureAnswers(Figure.Over(name => _read[name], figure, narrowing),
            [.. figure.Compare.Select(one => Figure.Over(name => _read[name], one, narrowing))],
            figure.Trend is { } trend ? Figure.TrendOver(name => _read[name], trend, narrowing) : null));
    }

    // Asks a figure's sources its questions, one that is asked twice once: a figure, the one it is compared with and its
    // line often read the same leaves, and then tell one version of the data (ADR-0762, section 5).
    private Func<ServedQuestion, Task<ServedAnswer>> Asker(IReadOnlyList<LinkCondition> narrowing, CancellationToken cancellationToken)
    {
        var asked = new List<(ServedQuestion Question, Task<ServedAnswer> Answer)>();
        return question =>
        {
            foreach (var (met, answered) in asked)
            {
                if (met.IsSame(question))
                    return answered;
            }
            var source = Sources[question.Data];
            IReadOnlyList<LinkCondition> over = [.. narrowing, .. question.Lists];
            var answer = FigureServed.AskAsync(question.Ranges.Count == 0 ? source.Pivot!(over) : source.PivotWithin!(over, question.Ranges), question, cancellationToken);
            asked.Add((question, answer));
            return answer;
        };
    }

    // Asks a figure over a server input again, under the narrowing it has now, and shows the newest answer alone (spine
    // rule 6). Until it comes the figure is shown as asked, never as the number of other rows; a source that fails says so
    // in its place.
    private async Task AskFigureAsync(BoundFigureView view, CancellationToken cancellationToken)
    {
        var asked = view.Ask();
        var narrowing = NarrowingOf(view.View.Id);
        var figure = view.Figure;
        var ask = Asker(narrowing, cancellationToken);
        async Task<FigureAnswer> Measured(FigureMeasure measure) => Sources.TryGetValue(measure.Data, out var source)
            ? await FigureServed.MeasureAsync(ask, measure, source.PivotWithin is not null)
            : Figure.Over(_read[measure.Data], measure, narrowing);
        async Task<IReadOnlyList<TrendMeasured>?> Along(FigureMeasure measure, FigureTrend trend) => Sources.TryGetValue(measure.Data, out var source)
            ? await FigureServed.TrendAsync(ask, measure, trend, source.PivotWithin is not null)
            : Figure.MeasuredAlong(_read[measure.Data], measure, trend, narrowing);
        async Task<FigureAnswer> Over(FigurePart part)
        {
            if (part.Per is not { } per)
                return await Measured(part);
            // Asked together, the one above and the one below.
            var answered = await Task.WhenAll(Measured(part), Measured(per));
            return Figure.Divided(answered[0], answered[1]);
        }
        // A line its source does not answer says why in its place, under a figure that was answered (spine rule 1).
        async Task<(IReadOnlyList<FigureAt>? Points, string? Failure)> History(FigureTrend trend)
        {
            try
            {
                // Asked together, the one above and the one below.
                var measured = await Task.WhenAll(Along(trend, trend), trend.Per is { } per ? Along(per, trend) : Task.FromResult<IReadOnlyList<TrendMeasured>?>(null));
                return (Figure.TrendOf(trend, measured[0], measured[1]), null);
            }
            catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                return (null, $"The source did not answer the line: {e.Message}");
            }
        }
        FigureAnswers? answers = null;
        string? failure = null;
        try
        {
            // Resumed where the ask was made (no ConfigureAwait(false)): the figure shown is the renderer's.
            var line = figure.Trend is { } trend ? History(trend) : Task.FromResult<(IReadOnlyList<FigureAt>?, string?)>(default);
            var all = await Task.WhenAll(figure.Compare.Prepend<FigurePart>(figure).Select(Over));
            var (points, unanswered) = await line;
            answers = new FigureAnswers(all[0], all[1..], points, unanswered);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception e)
        {
            failure = $"The source did not answer the figure: {e.Message}";
        }
        if (!view.Answers(asked))
            return;
        if (answers is not null)
            view.Show(answers);
        else
            view.Fail(failure!);
        view.RaiseAnswered();
    }

    // A grid's rows changed, so its selection is dropped (ADR-0011): what the selection held is let go
    // now, not when the grid next raises it, so nothing is confirmed or narrowed by a selection the grid
    // no longer shows.
    private void LetGo(BoundGridView grid, string id)
    {
        grid.Unread = null;
        grid.Withheld = null;
        foreach (var output in Board.Outputs.Where(o => o.From == id))
            _taken.Remove(output.Name);
        foreach (var link in Board.Links.Where(l => l.From == id))
            Narrow(link, null);
    }

    // A chart's rows changed, so what is selected of them is dropped, and what they narrowed is let go now (ADR-0936).
    private void LetGo(BoundChartView chart, string id)
    {
        chart.Select([]);
        foreach (var link in Board.Links.Where(l => l.From == id))
            Narrow(link, null);
    }

    /// <summary>
    /// Binds each of <paramref name="board"/>'s inputs to the Snapshot <paramref name="data"/> holds
    /// under its name, computes the columns it computes, once and over every row (ADR-0802), and makes each view. Nothing
    /// is drawn unless every input binds and every view
    /// can be made: an input with no data, a Snapshot whose shape is not the declaration, or that already holds a column
    /// the input computes, an answer wider than a decimal, and a chart
    /// its spec cannot draw from the data are refused, naming the input or the path.
    /// </summary>
    /// <param name="board">The Board.</param>
    /// <param name="data">The Snapshot for each input, by the input's name. Data for a name the Board
    /// does not declare is not read.</param>
    /// <param name="culture">The culture a grid's text is written in; the invariant culture by default.</param>
    /// <param name="diff">What the user changed last time, laid over the Board (ADR-0340, Q7): what
    /// still fits applies, and what does not is dropped and named in <see cref="Dropped"/>.</param>
    /// <exception cref="BoardRefusedException">An input or a view is refused.</exception>
    public static BoundBoard Bind(BoardReading board, IReadOnlyDictionary<string, Snapshot> data, CultureInfo? culture = null, BoardDiff? diff = null)
        => Bind(board, data, culture, diff, drawn: null);

    /// <summary>
    /// Binds <paramref name="board"/> as <see cref="Bind(BoardReading, IReadOnlyDictionary{string, Snapshot}, CultureInfo?, BoardDiff?)"/>
    /// does, laying over it a Diff made on another Board, <paramref name="drawn"/> (ADR-0722): each part
    /// <paramref name="board"/> sets differently from <paramref name="drawn"/> drops the user's change to it
    /// (<see cref="BoardDiff.Since"/>), named in <see cref="Dropped"/>.
    /// </summary>
    /// <param name="board">The Board.</param>
    /// <param name="data">The Snapshot for each input, by the input's name.</param>
    /// <param name="culture">The culture a grid's text is written in; the invariant culture when null.</param>
    /// <param name="diff">What the user changed, made on <paramref name="drawn"/>.</param>
    /// <param name="drawn">The Board <paramref name="diff"/> was made on; null, or <paramref name="board"/> itself, for
    /// a Diff made on the Board bound.</param>
    /// <exception cref="BoardRefusedException">An input or a view is refused.</exception>
    public static BoundBoard Bind(BoardReading board, IReadOnlyDictionary<string, Snapshot> data, CultureInfo? culture, BoardDiff? diff, BoardReading? drawn)
    {
        ArgumentNullException.ThrowIfNull(board);
        ArgumentNullException.ThrowIfNull(data);
        var held = new Dictionary<string, BoardSource>(StringComparer.Ordinal);
        BoardDiffReading? since = drawn is null || ReferenceEquals(drawn, board) || diff is null ? null : diff.Since(drawn, board);
        var laid = LaidOver(board, since?.Diff ?? diff, since?.Dropped);
        return Make(board, BindData(board, data, held, laid), held, culture, laid);
    }

    /// <summary>
    /// Binds each of <paramref name="board"/>'s inputs to the Snapshot <paramref name="data"/> holds
    /// under its name, or to the source held where the data lives that <paramref name="sources"/> holds
    /// (ADR-0343), and makes each view. Each source is asked its shape, and checked against the input's
    /// declaration, before any view is made or any row is fetched (ADR-0341). Nothing is drawn unless
    /// every input binds and every view can be made. Over a source, a grid's rows are fetched a page at a
    /// time, each fetch handed the narrowing the Board's links put on it; a pivot's Pivot Source is made
    /// by the source, given that narrowing, and its report built over it; a chart is read through the source's <see cref="BoardSource.Thin"/>
    /// (ADR-0344); a figure is asked of the source's Pivot Source, and waited for (ADR-0760); and a link from a pivot asks its <see cref="BoardSource.Under"/> (ADR-0345). A chart or
    /// such a link over a source that answers no such question is refused by path, and so are a sheet, whose Formulas read
    /// their inputs whole (ADR-0800), and an input that computes columns, whose source answers them itself (ADR-0802),
    /// or whose columns the user fills in, which its rows there do not hold (ADR-0806).
    /// </summary>
    /// <param name="board">The Board.</param>
    /// <param name="data">The Snapshot for each input held in memory, by the input's name.</param>
    /// <param name="sources">The source for each input held where the data lives, by the input's name. An
    /// input named in both is refused.</param>
    /// <param name="culture">The culture a grid's text is written in; the invariant culture by default.</param>
    /// <param name="diff">What the user changed last time, laid over the Board (ADR-0340, Q7).</param>
    /// <param name="cancellationToken">Cancels the questions to the sources.</param>
    /// <exception cref="BoardRefusedException">An input or a view is refused.</exception>
    public static async Task<BoundBoard> BindAsync(BoardReading board, IReadOnlyDictionary<string, Snapshot> data, IReadOnlyDictionary<string, BoardSource> sources,
        CultureInfo? culture = null, BoardDiff? diff = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(board);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(sources);
        var held = new Dictionary<string, BoardSource>(StringComparer.Ordinal);
        foreach (var input in board.Inputs)
        {
            if (!sources.TryGetValue(input.Name, out var source) || source is null)
                continue;
            if (data.ContainsKey(input.Name))
                throw new BoardRefusedException($"inputs.{input.Name}", $"Input '{input.Name}' is bound both to a Snapshot and to a source held on a server.");
            // Its sort, its filter and its pivots run there, over the source's own columns: one computed here would be
            // shown and could not be sorted by (ADR-0802).
            if (input.Computed.Count > 0)
            {
                throw new BoardRefusedException(input.Name, $"Input '{input.Name}' is held on a server, which computes no column for a Board; "
                    + $"have the source answer {Words.Quoted(input.Computed.Select(c => c.Name))}, and declare {(input.Computed.Count == 1 ? "it" : "them")} in columns.");
            }
            if (input.Entered.Count > 0)
                throw new BoardRefusedException(input.Name, $"Input '{input.Name}' is held on a server, whose rows hold no column the user fills in; bind it to a Snapshot.");
            try
            {
                await input.CheckAsync(source, cancellationToken).ConfigureAwait(false);
            }
            catch (BoardRefusedException refused)
            {
                throw new BoardRefusedException($"inputs.{input.Name}", refused.Message);
            }
            held[input.Name] = source;
        }
        var laid = LaidOver(board, diff, null);
        var made = Make(board, BindData(board, data, held, laid), held, culture, laid);
        // The views a pivot's filters narrow from the start (ADR-0884) are narrowed before the Board is drawn.
        while (made._filtering.Count > 0)
        {
            var asked = made._filtering.ToArray();
            await Task.WhenAll(asked).WaitAsync(cancellationToken).ConfigureAwait(false);
            made._filtering.ExceptWith(asked);
        }
        // A figure over a server input is asked with the charts, and waited for, so that the Board is drawn, and said to an
        // AI, with its number; a source that fails one says so in its place, as a pivot's does (ADR-0760, section 10).
        var figures = Task.WhenAll(made.Views.OfType<BoundFigureView>().Where(f => f.Served).Select(f => made.AskFigureAsync(f, cancellationToken)));
        // A chart over a server input is read from its sources' first answers before the Board is
        // drawn, and a spec they cannot draw is refused by path, as one over a Snapshot is.
        for (var i = 0; i < board.Views.Count; i++)
        {
            if (made.Views[i] is BoundChartView { Thinned: true } chart)
            {
                try
                {
                    var read = await made.ReadThroughSourcesAsync(chart, [.. made._conditions.Where(c => c.Key.To.Contains(chart.View.Id)).Select(c => c.Value)], cancellationToken).ConfigureAwait(false);
                    chart.Reading = read.Reading;
                    chart.Versions = read.Versions;
                }
                catch (ChartSpecRefusedException e)
                {
                    throw new BoardRefusedException(e.Path.Length == 0 ? $"views[{i}].chart" : $"views[{i}].chart.{e.Path}", e.Message);
                }
            }
        }
        await figures.ConfigureAwait(false);
        made._begun = true;
        return made;
    }

    /// <summary>
    /// How many pixels a chart over a server input asks its source for (ADR-0344): the device pixels of a
    /// plot 1,024 CSS pixels wide, at the two device pixels a CSS pixel ExChart counts in. A wider plot
    /// thins on top in the browser, which keeps every extreme the source kept.
    /// </summary>
    public const int ChartPixels = 2048;

    // A chart read through Chart Sources: a server input through its BoardSource, an input held in
    // memory through the reference implementation over its declared columns, each under the narrowing.
    private Task<ChartSourceReading> ReadThroughSourcesAsync(BoundChartView chart, IReadOnlyList<LinkCondition> conditions, CancellationToken cancellationToken)
    {
        var inputs = Board.Inputs.ToDictionary(i => i.Name, StringComparer.Ordinal);
        var view = (BoardChartView)chart.View;
        // A period without where it begins is counted from what the sources hold (ADR-0939).
        return chart.Range is { Period: { } period, From: null }
            ? ChartSpec.ReadAsync(view.Spec, SourceOf, ChartPixels, period, cancellationToken)
            : ChartSpec.ReadAsync(view.Spec, SourceOf, ChartPixels, chart.Range?.From, chart.Range?.To, cancellationToken);

        IChartSource? SourceOf(string name)
        {
            if (!inputs.TryGetValue(name, out var input))
                return null;
            if (Sources.TryGetValue(name, out var source))
                return new SourceThinning(source, view.Id, conditions);
            var snapshot = _read[name];
            return ChartSource.Over(new DeclaredChartData(new SnapshotChartData(snapshot), input,
                conditions.Count == 0 ? null : Narrowing.Positions(snapshot, conditions)), snapshot.Version);
        }
    }

    // Asks a chart over a server input again, under the narrowing and the range it has now. Only the
    // newest ask is drawn, and never an answer older than the version the chart shows (ADR-0322).
    internal async Task AskAsync(BoundChartView chart, CancellationToken cancellationToken)
    {
        var asked = ++chart.Asked;
        var conditions = _conditions.Where(c => c.Key.To.Contains(chart.View.Id)).Select(c => c.Value).ToArray();
        string? refusal = null;
        ChartSourceReading? read = null;
        try
        {
            // Resumed where the ask was made (no ConfigureAwait(false)): the chart's reading is the renderer's.
            read = await ReadThroughSourcesAsync(chart, conditions, cancellationToken);
        }
        catch (ChartSpecRefusedException e)
        {
            var path = $"views[{Board.Views.ToList().FindIndex(v => v.Id == chart.View.Id)}].chart";
            refusal = $"{(e.Path.Length == 0 ? path : $"{path}.{e.Path}")}: {e.Message}";
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            refusal = $"The source did not answer the chart: {e.Message}";
        }
        if (asked != chart.Asked)
            return;
        if (read is not null && read.Versions.FirstOrDefault(v => chart.Versions.TryGetValue(v.Key, out var shown) && v.Value < shown) is { Key: not null } older)
        {
            // Never drawn over the newer data shown, and not left drawing what was asked before as if it were
            // the answer: the chart says so in its place (spine rule 1).
            chart.Refusal = $"The source answered the chart from version {older.Value} of '{older.Key}', older than version {chart.Versions[older.Key]} the chart was drawn from, so it is not drawn.";
        }
        else if (read is not null)
        {
            chart.Reading = read.Reading;
            chart.Versions = read.Versions;
            chart.Refusal = null;
        }
        else
        {
            chart.Refusal = refusal;
        }
        chart.RaiseAnswered();
    }

    private sealed class SourceThinning(BoardSource source, string view, IReadOnlyList<LinkCondition> conditions) : IChartSource
    {
        public ValueTask<ChartSourceAnswer> ThinAsync(ChartSourceQuery query, CancellationToken cancellationToken = default) =>
            source.Thin!(new BoardChartQuery(view, query, conditions), cancellationToken);
    }

    /// <summary>The Diff as it is laid over the Board, and what of it no longer fits, to which what the data no longer holds is
    /// added.</summary>
    private sealed record Laid(BoardDiff Diff, List<string> Dropped);

    private static Laid LaidOver(BoardReading board, BoardDiff? diff, IReadOnlyList<string>? droppedSince)
    {
        var fitted = (diff ?? BoardDiff.Empty).FitTo(board);
        return new Laid(fitted.Diff, [.. droppedSince ?? [], .. fitted.Dropped]);
    }

    /// <summary>What the inputs held in memory are bound to: the Snapshots the host gave, those the views read, what the user
    /// filled in of those that take it (ADR-0806), and, for each input that computes columns, how many of its rows each is Blank
    /// in, and why (ADR-0802).</summary>
    private sealed record BoundData(Dictionary<string, Snapshot> Host, Dictionary<string, Snapshot> Read, Dictionary<string, EnteredInput> Entered,
        Dictionary<string, IReadOnlyList<ComputedBlanks>> Blanks);

    private static BoundData BindData(BoardReading board, IReadOnlyDictionary<string, Snapshot> data, Dictionary<string, BoardSource> held, Laid laid)
    {
        var bound = new BoundData(new(StringComparer.Ordinal), new(StringComparer.Ordinal), new(StringComparer.Ordinal), new(StringComparer.Ordinal));
        foreach (var input in board.Inputs.Where(i => !held.ContainsKey(i.Name)))
        {
            if (!data.TryGetValue(input.Name, out var snapshot) || snapshot is null)
                throw new BoardRefusedException($"inputs.{input.Name}", $"Input '{input.Name}' is bound to no data.");
            bound.Host[input.Name] = bound.Read[input.Name] = input.Bind(snapshot);
            if (input.Entered.Count > 0)
            {
                var entered = new EnteredInput(input, snapshot, laid.Diff.Inputs.GetValueOrDefault(input.Name), laid.Dropped);
                bound.Entered[input.Name] = entered;
                bound.Read[input.Name] = entered.Snapshot;
            }
            if (input.Computed.Count > 0)
            {
                var computed = input.WithComputed(bound.Read[input.Name]);
                bound.Read[input.Name] = computed.Snapshot;
                bound.Blanks[input.Name] = computed.Blanks;
            }
        }
        return bound;
    }

    private static BoundBoard Make(BoardReading board, BoundData data, Dictionary<string, BoardSource> held, CultureInfo? culture, Laid laid)
    {
        var bound = data.Read;
        var inputs = board.Inputs.ToDictionary(i => i.Name, StringComparer.Ordinal);
        var views = new List<BoundView>();
        for (var i = 0; i < board.Views.Count; i++)
        {
            var path = $"views[{i}]";
            views.Add(board.Views[i] switch
            {
                BoardGridView grid when held.TryGetValue(grid.Grid.Data, out var source) => FetchedGrid(grid, source, culture, $"{path}.grid"),
                BoardGridView grid => HeldGrid(grid, bound[grid.Grid.Data], culture, $"{path}.grid"),
                BoardPivotView pivot when held.TryGetValue(pivot.Input, out var source) => source.Pivot is { } over
                    ? new BoundPivotView(pivot, PivotReportSource.From(over([])), inputs[pivot.Input].Shape)
                    : throw new BoardRefusedException($"{path}.pivot", $"Input '{pivot.Input}' is held on a server, and its source makes no Pivot Source for a pivot (BoardSource.Pivot)."),
                BoardPivotView pivot => new BoundPivotView(pivot, PivotSource.From(bound[pivot.Input]), inputs[pivot.Input].Shape),
                BoardChartView { IsSurface: true } chart when chart.Data.FirstOrDefault(held.ContainsKey) is { } whole => throw new BoardRefusedException($"{path}.chart",
                    $"Input '{whole}' is held on a server, and a 3D surface stands on every row of its grid, which no source thins: bind it to a Snapshot."),
                BoardChartView chart when chart.Data.FirstOrDefault(d => held.TryGetValue(d, out var s) && s.Thin is null) is { } unthinned => throw new BoardRefusedException($"{path}.chart",
                    $"Input '{unthinned}' is held on a server, and its source thins no chart's points (BoardSource.Thin)."),
                // Read through Chart Sources, the server's thinning where the data lives, once bound (ADR-0344).
                BoardChartView chart when chart.Data.Any(held.ContainsKey) => new BoundChartView(chart, null!) { Thinned = true },
                BoardChartView { IsSurface: true } chart => SurfaceOf(board, chart, bound, inputs, $"{path}.chart"),
                BoardChartView chart => new BoundChartView(chart, ReadChart(chart, bound, inputs, $"{path}.chart", null, [])),
                BoardPivotChartView chart => new BoundPivotChartView(chart),
                BoardFigureView figure => FigureOf(figure, $"{path}.figure", held, culture),
                // A Linked Table is pushed whole (ADR-0049): there is no page of one a Formula could sum.
                BoardSheetView sheet when sheet.Data.FirstOrDefault(held.ContainsKey) is { } served => throw new BoardRefusedException($"{path}.sheet",
                    $"Input '{served}' is held on a server, and a sheet's Formulas read their inputs whole: bind it to a Snapshot."),
                BoardSheetView sheet => new BoundSheetView(sheet, inputs, bound, culture ?? CultureInfo.InvariantCulture, $"{path}.sheet"),
                var other => throw new InvalidOperationException($"Unknown view {other.GetType().Name}."),
            });
        }
        for (var l = 0; l < board.Links.Count; l++)
        {
            if (board.View(board.Links[l].From) is BoardChartView from)
                CheckChartLink(from, board.Links[l], $"links[{l}]", held);
            if (board.View(board.Links[l].From) is BoardPivotView pivot && held.TryGetValue(pivot.Input, out var source) && source.Under is null)
            {
                throw new BoardRefusedException($"links[{l}].from",
                    $"Pivot '{pivot.Id}' is over input '{pivot.Input}', held on a server, where the rows under a cell are, and its source answers no values under cells (BoardSource.Under).");
            }
        }
        foreach (var view in views)
        {
            switch (view)
            {
                case BoundGridView grid when laid.Diff.Grids.TryGetValue(grid.View.Id, out var change):
                    grid.LayOver(change);
                    break;
                case BoundPivotView pivot when laid.Diff.Pivots.TryGetValue(pivot.View.Id, out var layout):
                    pivot.ChangeLayout(layout.Layout);
                    break;
                case BoundChartView chart when laid.Diff.Charts.TryGetValue(chart.View.Id, out var change):
                    chart.LayOver(change);
                    break;
                case BoundPivotChartView chart when laid.Diff.Charts.TryGetValue(chart.View.Id, out var change):
                    chart.LayOver(change);
                    break;
                case BoundSheetView sheet when laid.Diff.Sheets.TryGetValue(sheet.View.Id, out var change):
                    sheet.Edit(change.Workbook, change.Moved);
                    break;
            }
        }
        // Told of a layout only once what the Diff laid out is laid: a range the user chose is of that report.
        foreach (var chart in views.OfType<BoundPivotChartView>())
            views.OfType<BoundPivotView>().First(pivot => pivot.View.Id == ((BoardPivotChartView)chart.View).Chart.Pivot).Charts.Add(chart);
        var made = new BoundBoard(board, data, held, views, laid.Dropped.AsReadOnly(), culture ?? CultureInfo.InvariantCulture);
        foreach (var chart in views.OfType<BoundChartView>().Where(c => c.Thinned))
            chart.Ask = () => made.AskAsync(chart, default);
        foreach (var figure in views.OfType<BoundFigureView>().Where(f => !f.Served))
            made.ReadFigure(figure);
        // What each pivot's filters narrow, from the start (ADR-0884); over a server, asked for and still to come.
        foreach (var pivot in views.OfType<BoundPivotView>())
            made.Refilter(pivot.View.Id);
        // What the user had gone into is read, and narrows by its links, once the Board that holds them is made (ADR-0937).
        foreach (var chart in views.OfType<BoundChartView>().Where(c => c.Opened.Count > 0))
            made.DrawChart(chart);
        return made;
    }

    // A surface over every row (ADR-0965), or, where those stand on no one grid and a link narrows it, as one table holds the surfaces of many currency pairs, one that waits for a
    // selection. That one would draw it is seen from the rows alike to the first: where they cannot be drawn either, the Board is refused.
    private static BoundChartView SurfaceOf(BoardReading board, BoardChartView view, IReadOnlyDictionary<string, Snapshot> bound, Dictionary<string, BoardInput> inputs, string path)
    {
        var links = board.Links.Where(link => link.To.Contains(view.Id)).ToList();
        var held = bound[view.Data[0]];
        try
        {
            return new BoundChartView(view, ReadChart(view, bound, inputs, path, null, []));
        }
        catch (BoardRefusedException refused) when (links.Count > 0 && held.RowCount > 0)
        {
            var alike = links.Select(link => new LinkCondition(link.On, [link.On.Select(name => held.ValueAt(held.Rows[0], held[name])).ToArray()])).ToList();
            ReadChart(view, bound, inputs, path, name => Narrowing.Positions(bound[name], alike), []);
            var from = links.Select(link => link.From).Distinct(StringComparer.Ordinal).Select(id => board.View(id)!).Select(one => $"\"{(one.Title.Length == 0 ? one.Id : one.Title)}\"");
            var shown = $"Select in {Words.And(from)} to draw this surface.";
            return new BoundChartView(view, null!) { Waits = (shown, refused.Message), Refusal = shown };
        }
    }

    // A figure, each of its parts over an input its source can answer (ADR-0760, section 10).
    private static BoundFigureView FigureOf(BoardFigureView view, string path, Dictionary<string, BoardSource> held, CultureInfo? culture)
    {
        var figure = view.Figure;
        var parts = new List<(FigureMeasure Measure, string Path)>();
        void Add(FigurePart part, string at)
        {
            parts.Add((part, at));
            if (part.Per is { } per)
                parts.Add((per, $"{at}.per"));
        }
        Add(figure, path);
        for (var c = 0; c < figure.Compare.Count; c++)
            Add(figure.Compare[c], figure.Compare.Count == 1 ? $"{path}.compare" : $"{path}.compare[{c}]");
        if (figure.Trend is { } line)
            Add(line, $"{path}.trend");
        var served = false;
        foreach (var (part, at) in parts)
        {
            if (!held.TryGetValue(part.Data, out var source))
                continue;
            served = true;
            if (source.Pivot is null)
                throw new BoardRefusedException(at, $"Input '{part.Data}' is held on a server, and its source makes no Pivot Source (BoardSource.Pivot), which a figure is asked of.");
        }
        // A source answers a text's values in no order a line could follow: the data's own is the rows', which it holds, and
        // a line in another would show a rise or a fall that never was (ADR-0762, section 4).
        if (figure.Trend is { Kind: SnapshotKind.Text } trend
            && new[] { trend.Data, trend.Per?.Data }.FirstOrDefault(name => name is not null && held.ContainsKey(name)) is { } remote)
        {
            throw new BoardRefusedException($"{path}.trend.by", $"Input '{remote}' is held on a server, which answers the values of text column '{trend.By}' in no order of its own: "
                + "draw the line along a date or a number, or the values as a chart.");
        }
        return new BoundFigureView(view, served, culture ?? CultureInfo.InvariantCulture);
    }

    // A chart read through its sources holds the points they kept and no rows, so of a point it knows its place alone (ADR-0936).
    private static void CheckChartLink(BoardChartView chart, BoardLink link, string path, Dictionary<string, BoardSource> held)
    {
        if (chart.Data.FirstOrDefault(held.ContainsKey) is not { } served)
            return;
        for (var c = 0; c < link.On.Count; c++)
        {
            if (chart.Series.FirstOrDefault(s => s.X != link.On[c]) is { } other)
            {
                throw new BoardRefusedException($"{path}.on[{c}]", $"The link compares column '{link.On[c]}', and chart '{chart.Id}' is over input '{served}', held on a server, "
                    + $"which answers its points and not its rows: a link from it compares the column they stand at, '{other.X}', and no other.");
            }
        }
    }

    // Each fetch hands the source the grid's query and the narrowing the view holds when it is asked.
    private static BoundGridView FetchedGrid(BoardGridView view, BoardSource source, CultureInfo? culture, string path)
    {
        // Before the grid is made, which asks its source for its first page.
        GridHighlighting.CheckUnpainted(view.Highlight, view.Grid.Data, path);
        BoundGridView? made = null;
        FetchedShapedGrid grid;
        try
        {
            grid = ShapedGrid.Fetch(view.Grid, (query, cancellation) => source.Fetch(new BoardQuery(view.Id, query, made?.Narrowing ?? []), cancellation), culture);
        }
        catch (BoardRefusedException e)
        {
            throw new BoardRefusedException($"{path}.{e.Path}", e.Message);
        }
        made = new BoundGridView(view, grid);
        return made;
    }

    private static BoundGridView HeldGrid(BoardGridView view, Snapshot snapshot, CultureInfo? culture, string path)
    {
        GridTrends.CheckPlaces(view.Trends, view.Grid, snapshot, path);
        return new BoundGridView(view, GridOf(snapshot, view.Grid, culture));
    }

    private static ShapedGrid GridOf(Snapshot snapshot, GridViewSpecReading spec, CultureInfo? culture)
    {
        var grid = ShapedGrid.Of(snapshot, spec, culture);
        // Its rows change only when a link narrows them, a step the user took, which reaches the grid
        // at once rather than at the end of a live feed's gathering interval.
        grid.Source.GatherInterval = TimeSpan.Zero;
        return grid;
    }

    private static ChartSpecReading ReadChart(BoardChartView chart, IReadOnlyDictionary<string, Snapshot> bound, Dictionary<string, BoardInput> inputs, string path,
        Func<string, List<int>>? narrowed, IReadOnlyList<string> opened)
    {
        try
        {
            // A chart reads only what its inputs declare or compute: a column the source has beside them is
            // not there for it, as it is not for a grid or a pivot (ADR-0341).
            return ChartSpec.Read(chart.Spec, name => bound.TryGetValue(name, out var snapshot) && inputs.TryGetValue(name, out var input)
                ? new DeclaredChartData(new SnapshotChartData(snapshot), input, narrowed?.Invoke(name))
                : null, opened);
        }
        catch (ChartSpecRefusedException e)
        {
            throw new BoardRefusedException(e.Path.Length == 0 ? path : $"{path}.{e.Path}", e.Message);
        }
    }
}

/// <summary>A view of a bound Board.</summary>
public abstract class BoundView
{
    private protected BoundView(BoardView view) => View = view;

    /// <summary>The view as the Board writes it.</summary>
    public BoardView View { get; }
}

/// <summary>
/// A grid view, its columns built from its input's shape (ADR-0342), and shown as the user has
/// changed them since: the columns' order, widths, pinning and those hidden, here, and the sort and the
/// filter in its source. The Board's own spec is never rewritten (ADR-0340, Q7); what differs from it
/// is <see cref="Change"/>.
/// </summary>
public sealed class BoundGridView : BoundView
{
    private readonly Func<IReadOnlyList<ColumnViewState>, IReadOnlyList<GridColumn<ShapedRow>>> _arranged;
    private List<ColumnViewState> _shown;
    private SortedSet<string> _hidden = new(StringComparer.Ordinal);

    internal BoundGridView(BoardGridView view, ShapedGrid grid)
        : this(view, grid.Spec, grid.Columns, grid.Source, grid.Arranged) => Grid = grid;

    internal BoundGridView(BoardGridView view, FetchedShapedGrid grid)
        : this(view, grid.Spec, grid.Columns, grid.Source, grid.Arranged) => Fetched = grid;

    private BoundGridView(BoardGridView view, GridViewSpecReading spec, IReadOnlyList<GridColumn<ShapedRow>> columns, IGridSource<ShapedRow> source,
        Func<IReadOnlyList<ColumnViewState>, IReadOnlyList<GridColumn<ShapedRow>>> arranged)
        : base(view)
    {
        Spec = spec;
        Source = source;
        _arranged = arranged;
        _shown = [.. spec.ViewState.Columns];
        Columns = columns;
    }

    /// <summary>The grid over its input's Snapshot, as the Board's spec builds it; null when its input is
    /// held where the data lives, and its rows are fetched (<see cref="Fetched"/>).</summary>
    public ShapedGrid? Grid { get; }

    /// <summary>The grid whose rows are fetched from its input's source (ADR-0343); null when its input
    /// is held in memory (<see cref="Grid"/>).</summary>
    public FetchedShapedGrid? Fetched { get; }

    /// <summary>The grid's source, in memory or fetching.</summary>
    public IGridSource<ShapedRow> Source { get; }

    /// <summary>The grid view's spec, as the Board writes it.</summary>
    public GridViewSpecReading Spec { get; }

    /// <summary>Why the grid's selection narrows nothing and hands nothing on although it selects rows, a
    /// sentence the Board shows under the grid; null otherwise (ADR-0343).</summary>
    public string? Unread { get; internal set; }

    /// <summary>Why the grid's selection hands nothing on although it selects rows, a sentence the Board shows where the user
    /// confirms: it holds a group's row, or the grand total's, and not every row that stands for (ADR-0801). Its links narrow by
    /// them all. Null otherwise.</summary>
    public string? Withheld { get; internal set; }

    // The links' conditions narrowing a fetched grid now, handed to its source with each fetch.
    internal IReadOnlyList<LinkCondition> Narrowing { get; set; } = [];

    /// <summary>The columns shown, in the user's order at the user's widths: a new list each time
    /// they change, which is what tells the grid (ADR-0003).</summary>
    public IReadOnlyList<GridColumn<ShapedRow>> Columns { get; private set; }

    /// <summary>How many leading columns are pinned.</summary>
    public int PinnedColumnCount => _shown.Count(c => c.Pinned);

    /// <summary>The columns the user hid, in the order of their names.</summary>
    public IReadOnlyList<string> Hidden => [.. _hidden];

    /// <summary>The View State the grid is shown under now (ADR-0207).</summary>
    public GridViewState ViewState => new(_shown, Source.Sorts, Source.Filter);

    /// <summary>What differs from the Board's spec, or null where nothing does.</summary>
    public BoardGridChange? Change
    {
        get
        {
            var state = ViewState;
            var groups = Grid?.Source.Groups?.Toggled is { Count: > 0 } toggled ? new BoardGridGroups(Spec.GroupBy, Spec.OpenLevels, toggled) : null;
            if (state == Spec.ViewState && _hidden.Count == 0 && groups is null)
                return null;
            var kinds = Spec.Columns.ToDictionary(c => c.Column, c => c.Kind, StringComparer.Ordinal);
            return new BoardGridChange(state, _hidden,
                (state.Filter?.Columns.Keys.Where(kinds.ContainsKey) ?? []).Concat(groups?.By ?? []).Distinct(StringComparer.Ordinal)
                    .ToDictionary(c => c, c => kinds[c], StringComparer.Ordinal),
                groups);
        }
    }

    // A gesture is taken against the columns the grid was shown: one naming a column no longer shown,
    // a round trip behind a hide, is refused rather than applied to others (spine rule 6), and each says
    // whether it was taken.

    /// <summary>A resize drag released (ADR-0016): the column takes the width as Fixed.</summary>
    /// <returns>Whether it was taken: false for a column not shown, or a width that is not a number.</returns>
    public bool Resize(ColumnWidthChange change)
    {
        ArgumentNullException.ThrowIfNull(change);
        var at = Shown(change.Column);
        if (at < 0 || !double.IsFinite(change.WidthPx) || change.WidthPx <= 0)
            return false;
        _shown[at] = new ColumnViewState(change.Column, ColumnWidth.Fixed(change.WidthPx), _shown[at].Pinned);
        Rebuild();
        return true;
    }

    /// <summary>A header drag dropped (ADR-0011/0032): the shown columns take <paramref name="order"/>,
    /// the pinned ones still leading; a shown column it leaves out keeps its place after them.</summary>
    /// <returns>Whether it was taken: false for an order naming a column not shown, or one twice.</returns>
    public bool Reorder(IReadOnlyList<string> order)
    {
        ArgumentNullException.ThrowIfNull(order);
        if (order.Distinct(StringComparer.Ordinal).Count() != order.Count || order.Any(name => Shown(name) < 0))
            return false;
        var pinned = PinnedColumnCount;
        var moved = order.Select(name => _shown[Shown(name)]).ToList();
        moved.AddRange(_shown.Where(c => !order.Contains(c.Column, StringComparer.Ordinal)));
        _shown = [.. moved.Select((c, i) => new ColumnViewState(c.Column, c.Width, i < pinned))];
        Rebuild();
        return true;
    }

    /// <summary>The column menu's "hide this column" (ADR-0010). The last column shown is kept: a grid
    /// of none could not be shown a column again. So is one the rows are grouped by, whose groups would stand with no name
    /// (ADR-0801).</summary>
    /// <returns>Whether the column was hidden: false for a column not shown, or one kept.</returns>
    public bool Hide(string column)
    {
        var at = Shown(column);
        if (at < 0 || _shown.Count == 1 || Spec.GroupBy.Contains(column, StringComparer.Ordinal))
            return false;
        _shown.RemoveAt(at);
        _hidden.Add(column);
        Rebuild();
        return true;
    }

    /// <summary>The column menu's "pin up to this column" (ADR-0004/0010): the leading
    /// <paramref name="count"/> columns are pinned.</summary>
    /// <returns>Whether it was taken: false for a count outside [0, the columns shown].</returns>
    public bool Pin(int count)
    {
        if (count < 0 || count > _shown.Count)
            return false;
        _shown = [.. _shown.Select((c, i) => new ColumnViewState(c.Column, c.Width, i < count))];
        return true;
    }

    // A part of a Diff already fitted to this view (BoardDiff.FitTo).
    internal void LayOver(BoardGridChange change)
    {
        _shown = [.. change.ViewState.Columns];
        _hidden = new SortedSet<string>(change.Hidden, StringComparer.Ordinal);
        Rebuild();
        if (change.Groups is { } groups)
            Grid?.Source.Groups?.SetToggled(groups.Toggled);
        Source.OnSortChanged(change.ViewState.Sorts);
        Source.OnFilterChanged(change.ViewState.Filter);
    }

    private int Shown(string column)
    {
        ArgumentNullException.ThrowIfNull(column);
        return _shown.FindIndex(c => c.Column == column);
    }

    private void Rebuild() => Columns = _arranged(_shown);
}

/// <summary>A pivot view over its input's Snapshot, or over a report source its input's source held
/// where the data lives makes (ADR-0343).</summary>
public sealed class BoundPivotView : BoundView
{
    internal BoundPivotView(BoardPivotView view, SnapshotPivotSource source, DataShape shape)
        : this(view, shape) => Source = Unnarrowed = source;

    internal BoundPivotView(BoardPivotView view, PivotReportSource source, DataShape shape)
        : this(view, shape) => ReportSource = source;

    private BoundPivotView(BoardPivotView view, DataShape shape)
        : base(view)
    {
        Input = view.Input;
        Layout = view.Layout;
        _shape = shape;
    }

    private readonly DataShape _shape;

    /// <summary>The user changed the layout from the field list or a header (ADR-0059).</summary>
    public void ChangeLayout(PivotLayout layout)
    {
        Layout = layout ?? throw new ArgumentNullException(nameof(layout));
        foreach (var chart in Charts)
            chart.ChangeRange(null);
    }

    // The charts of this pivot (ADR-0895): a new layout returns each to its whole, since a position is then another place.
    internal List<BoundPivotChartView> Charts { get; } = [];

    /// <summary>The layout, or null where it is the Board's.</summary>
    public BoardPivotChange? Change => PivotLayoutJson.Write(Layout) == PivotLayoutJson.Write(((BoardPivotView)View).Layout)
        ? null
        : new BoardPivotChange(Layout, BoardDiff.KindsOf(_shape, BoardDiff.Placed(Layout)));

    /// <summary>The pivot's source: over its input's rows, or, while a link narrows it, over the rows
    /// let through; null when its input is held where the data lives (<see cref="ReportSource"/>).</summary>
    public SnapshotPivotSource? Source { get; internal set; }

    /// <summary>The report source its input's source made, handed the links' narrowing, when its input is
    /// held where the data lives; null when it is held in memory (<see cref="Source"/>).</summary>
    public PivotReportSource? ReportSource { get; internal set; }

    internal SnapshotPivotSource? Unnarrowed { get; }

    // The selections made in a pivot over a server, so only the newest one's answers narrow (ADR-0345).
    internal int Selected { get; set; }

    // The filters asked about over a server, so only the newest ones' answers narrow (ADR-0884).
    internal int Filtered { get; set; }

    /// <summary>Why the pivot's filters narrow nothing (ADR-0884): the source held on a server did not answer for them,
    /// or they cannot be judged over the data; null while neither is so.</summary>
    public string? FilterFailure { get; internal set; }

    internal string Input { get; }

    /// <summary>The layout shown: the Board's, until the user changes it.</summary>
    public PivotLayout Layout { get; private set; }
}

/// <summary>A chart view, its Chart Spec read from its inputs' data.</summary>
public sealed class BoundChartView : BoundView
{
    internal BoundChartView(BoardChartView view, ChartSpecReading reading)
        : base(view)
    {
        Reading = reading;
        Whole = reading;
        _shows = view.Shows;
        _writes = SketchesChange.Written(view.Spec)?.Count;
        Range = BoardChartChange.Shown(null, _shows);
    }

    // The period the Board opens it at (ADR-0939); null for the whole.
    private readonly ChartPeriod? _shows;

    // The chart of every row, read as the Board was bound, whose looks a narrowed one takes (ADR-0936). Not asked of a chart read
    // through its sources.
    internal ChartSpecReading Whole { get; }

    // Of a surface no one grid holds every row of, until a selection narrows it (ADR-0965): what is said in its place, and why the whole is not drawn.
    internal (string Shown, string Reason)? Waits { get; init; }

    /// <summary>The chart's title and definition, read from the rows its links let through.</summary>
    public ChartSpecReading Reading { get; internal set; }

    /// <summary>The keys of the series the user hid: a new set each time it changes, which is what
    /// tells the chart (ADR-0272).</summary>
    public IReadOnlySet<string> HiddenSeries { get; private set; } = new SortedSet<string>(StringComparer.Ordinal);

    /// <summary>The range the chart stands at, or null for the whole: the period its axis <c>shows</c> (ADR-0939) until the user narrows it or returns it to the whole.</summary>
    public ChartRange? Range { get; private set; }

    /// <summary>The axis the user switched to, or null for the declared one.</summary>
    public AxisScale? Scale { get; private set; }

    /// <summary>The points the user selected, where a link starts at the chart (ADR-0936): a new list each time they change.</summary>
    public IReadOnlyList<SelectedPoint> Selected { get; private set; } = [];

    /// <summary>The names of the positions the user went into, outermost first (ADR-0937): a new list each time they change, and none at the chart's top.</summary>
    public IReadOnlyList<string> Opened { get; private set; } = [];

    // The rows each was read from, as they were when it was selected.
    private Dictionary<SelectedPoint, ChartPointRows> _under = [];

    // The rows each of the points was read from. One the user had selected before the chart was asked again, and whose answer now
    // leaves it out (ADR-0344), keeps the row it was selected on: what narrows is what was chosen, not what the last answer kept.
    // With none selected they are the rows under what the user went into (ADR-0937), where the chart is drawn.
    internal IReadOnlyList<ChartPointRows> RowsUnder(IReadOnlyList<SelectedPoint> points) => points.Count == 0 ? (Opened.Count == 0 || Refusal is not null ? [] : Reading.RowsOpened) : [.. points.Select(point =>
    {
        var read = Reading.RowsAt(point.SeriesId, point.Position, point.Row);
        return read.Rows.Count == 0 && _under.TryGetValue(point, out var held) ? held : read;
    })];

    // Takes the points as what is selected, and answers the rows under them.
    internal IReadOnlyList<ChartPointRows> Select(IReadOnlyList<SelectedPoint> points)
    {
        var under = RowsUnder(points);
        Selected = Array.AsReadOnly([.. points]);
        _under = points.Zip(under).DistinctBy(p => p.First).ToDictionary(p => p.First, p => p.Second);
        return under;
    }

    // Takes the names as what the user went into, over the whole range; false where they are what they stood at.
    internal bool Open(IReadOnlyList<string> opened)
    {
        if (opened.SequenceEqual(Opened))
            return false;
        var columns = Thinned ? 0 : Whole.OpensInto.Count;
        if (opened.Count > columns)
            throw new ArgumentException($"Chart '{View.Id}' opens into {columns} {(columns == 1 ? "column" : "columns")}, and {string.Join(" › ", opened)} is {opened.Count} deep.", nameof(opened));
        Opened = Array.AsReadOnly([.. opened]);
        Range = null;
        return true;
    }

    /// <summary>What the user changed, or null where nothing is.</summary>
    public BoardChartChange? Change => new BoardChartChange(HiddenSeries, BoardChartChange.Said(Range, _shows), Scale, Opened, _drawn.Sketches, _drawn.Removed) is { IsNone: false } change ? change : null;

    // What the user drew, changed and took off (ADR-0966), and how many Sketches the Board writes; null where nobody draws on the chart.
    private SketchesChange _drawn = SketchesChange.None;
    private int? _writes;

    /// <summary>
    /// What is drawn on the chart (ADR-0966), as it takes it in its <c>Sketches</c>: those the Board writes that its data has a place for, as the user has them, then the user's
    /// own. Null where the Board's spec says nothing of drawing and the user has drawn nothing: nobody draws on the chart then.
    /// </summary>
    public ChartSketches? Sketches => _writes is null && _drawn.Sketches.Count == 0 ? null : _drawn.Over(_writes ?? 0, Reading?.Sketches ?? ChartSketches.None);

    /// <summary>Everything drawn on the chart, as it hands it over (ADR-0942): what the user drew, changed and took off is kept as their change.</summary>
    /// <param name="sketches">The whole list.</param>
    public void ChangeSketches(ChartSketches sketches)
    {
        ArgumentNullException.ThrowIfNull(sketches);
        _drawn = _drawn.Raised(_writes ?? 0, Reading?.Sketches ?? ChartSketches.None, Sketches ?? ChartSketches.None, sketches);
        // One they take off again leaves the chart to be drawn on.
        _writes ??= 0;
    }

    /// <summary>A series hidden or shown from the legend (ADR-0271).</summary>
    public void ChangeVisibility(SeriesVisibility change)
    {
        ArgumentNullException.ThrowIfNull(change);
        var hidden = new SortedSet<string>(HiddenSeries, StringComparer.Ordinal);
        if (change.Hidden ? hidden.Add(change.Key) : hidden.Remove(change.Key))
            HiddenSeries = hidden;
    }

    /// <summary>The range narrowed, or returned to the whole with null (ADR-0273). A chart over a server
    /// input asks its sources again for the range, drawn at full detail (ADR-0344).</summary>
    public void ChangeRange(ChartRange? range)
    {
        var moved = range?.Period != Range?.Period || (range?.Period is null && (range?.From != Range?.From || range?.To != Range?.To));
        Range = range;
        if (moved && Ask is { } ask)
            _ = ask();
        // Where a period begins was so of what the chart held as it was raised: another ask, under another narrowing, counts it again (ADR-0939).
        if (range is not null)
            Range = BoardChartChange.Alone(range);
    }

    /// <summary>
    /// Whether the chart is read through Chart Sources (ADR-0344): an input of it is held on a server,
    /// thinned there, so it holds only the points drawn, and is asked again as it is narrowed.
    /// </summary>
    public bool Thinned { get; internal init; }

    /// <summary>Raised when an answer to the chart's sources has been taken, or has said why it is not drawn.</summary>
    public event Action? Answered;

    internal void RaiseAnswered() => Answered?.Invoke();

    // How it asks again, set by the Board that bound it, and the asks made so far.
    internal Func<Task>? Ask { get; set; }

    internal int Asked { get; set; }

    // The version of each input the reading drawn was read at.
    internal IReadOnlyDictionary<string, long> Versions { get; set; } = new Dictionary<string, long>();

    /// <summary>The axis switched under Chart Filters (ADR-0251).</summary>
    public void ChangeScale(AxisScale scale) => Scale = scale;

    internal void LayOver(BoardChartChange change)
    {
        HiddenSeries = new SortedSet<string>(change.HiddenSeries, StringComparer.Ordinal);
        Range = BoardChartChange.Shown(change.Range, _shows);
        Scale = change.Scale;
        Opened = change.Opened;
        _drawn = change.Drawn;
    }

    /// <summary>Why the chart is not drawn, naming the path, when its spec cannot draw the rows its links
    /// let through; null while it is drawn. <see cref="Reading"/> is then of other rows, and not shown.</summary>
    public string? Refusal { get; internal set; }
}

/// <summary>The chart of one of the Board's pivots (ADR-0895), which the browser makes from that pivot's report: what the user
/// changes in it is kept here.</summary>
public sealed class BoundPivotChartView : BoundView
{
    internal BoundPivotChartView(BoardPivotChartView view)
        : base(view)
    {
    }

    /// <summary>The keys of the series the user hid (ADR-0272).</summary>
    public IReadOnlySet<string> HiddenSeries { get; private set; } = new SortedSet<string>(StringComparer.Ordinal);

    /// <summary>The range the user narrowed the chart to, or null for the whole. A new layout of the pivot returns it to the
    /// whole.</summary>
    public ChartRange? Range { get; private set; }

    /// <summary>The axis the user switched to, or null for the declared one.</summary>
    public AxisScale? Scale { get; private set; }

    /// <summary>What the user changed, or null where nothing is.</summary>
    public BoardChartChange? Change => HiddenSeries.Count == 0 && Range is null && Scale is null ? null : new BoardChartChange(HiddenSeries, Range, Scale);

    /// <summary>A series hidden or shown from the legend (ADR-0271).</summary>
    public void ChangeVisibility(SeriesVisibility change)
    {
        ArgumentNullException.ThrowIfNull(change);
        var hidden = new SortedSet<string>(HiddenSeries, StringComparer.Ordinal);
        if (change.Hidden ? hidden.Add(change.Key) : hidden.Remove(change.Key))
            HiddenSeries = hidden;
    }

    /// <summary>The range narrowed, or returned to the whole with null (ADR-0273).</summary>
    public void ChangeRange(ChartRange? range) => Range = range;

    /// <summary>The axis switched under Chart Filters (ADR-0251).</summary>
    public void ChangeScale(AxisScale scale) => Scale = scale;

    internal void LayOver(BoardChartChange change)
    {
        HiddenSeries = new SortedSet<string>(change.HiddenSeries, StringComparer.Ordinal);
        Range = change.Range;
        Scale = change.Scale;
    }
}

/// <summary>
/// A Figure View (ADR-0760): its figure over the rows its <c>where</c> keeps of those its links let through, and what it is
/// compared with; computed over Snapshots, or asked of the source its input is held at on a server.
/// </summary>
public sealed class BoundFigureView : BoundView
{
    private readonly CultureInfo _culture;
    private FigureAnswers? _answers;
    private int _asked;

    internal BoundFigureView(BoardFigureView view, bool served, CultureInfo culture)
        : base(view)
    {
        Figure = view.Figure;
        Served = served;
        _culture = culture;
    }

    /// <summary>The figure's spec, as the Board writes it.</summary>
    public FigureSpecReading Figure { get; }

    /// <summary>Whether its input, or that of one of its parts, is held on a server, whose source is asked again as it is
    /// narrowed.</summary>
    public bool Served { get; }

    /// <summary>The figure as shown, a new object each time it is computed; null while its source has not answered yet, or
    /// did not answer.</summary>
    public FigureShown? Shown { get; private set; }

    /// <summary>Why its source did not answer, or null.</summary>
    public string? Failure { get; private set; }

    /// <summary>Raised when an answer to the figure's source has been taken, or has said why there is none.</summary>
    public event Action? Answered;

    /// <summary>The figure as shown, its numbers written in the invariant culture, as an AI is told it.</summary>
    internal FigureShown? Said => _answers is null ? null : ExBoard.Figure.Shown(Figure, _answers, CultureInfo.InvariantCulture);

    internal void Show(FigureAnswers answers)
    {
        _answers = answers;
        Shown = ExBoard.Figure.Shown(Figure, answers, _culture);
        Failure = null;
    }

    internal void Fail(string failure)
    {
        LetGo();
        Failure = failure;
    }

    // An ask begun, which lets go of the figure of other rows: its number.
    internal int Ask()
    {
        LetGo();
        return ++_asked;
    }

    // Whether ask `asked` is the newest, whose answer is shown.
    internal bool Answers(int asked) => asked == _asked;

    internal void RaiseAnswered() => Answered?.Invoke();

    private void LetGo()
    {
        _answers = null;
        Shown = null;
        Failure = null;
    }
}

/// <summary>
/// A sheet view (ADR-0800): the Workbook Document the Board writes, the rows its Formulas read by name as Linked Tables take
/// them, and the Workbook as the user last left it.
/// </summary>
public sealed class BoundSheetView : BoundView
{
    private readonly Dictionary<string, BoardInput> _inputs;
    private readonly IReadOnlyDictionary<string, Snapshot> _snapshots;
    private IReadOnlyList<LinkCondition> _conditions = [];
    private Dictionary<string, IReadOnlyList<IReadOnlyList<Value?>>>? _tables;
    private Workbook? _computed;
    private bool _moved;

    internal BoundSheetView(BoardSheetView view, Dictionary<string, BoardInput> inputs, IReadOnlyDictionary<string, Snapshot> snapshots, CultureInfo culture, string path)
        : base(view)
    {
        _inputs = inputs;
        _snapshots = snapshots;
        try
        {
            Written = SheetViewWorkbook.WrittenBy(view.Sheet, inputs, culture);
        }
        catch (NotSupportedException e)
        {
            throw new BoardRefusedException(path, $"A sheet cannot be written in '{HeldCultures.NameOf(culture)}': {e.Message}");
        }
        Document = Written;
    }

    /// <summary>The Workbook Document the Board writes: its Entries, formats, widths and Frozen Panes, and a Linked Table
    /// declared for each input the sheet reads.</summary>
    public WorkbookDocument Written { get; }

    /// <summary>The Workbook Document shown: the Board's, until the user changes it.</summary>
    public WorkbookDocument Document { get; private set; }

    /// <summary>Each input's rows, by its name, as a Linked Table takes them (<see cref="Workbook.PushLinkedTable"/>):
    /// every row, or, while links narrow the sheet, those they let through.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<IReadOnlyList<Value?>>> Tables => _tables ??= View.Data.ToDictionary(name => name,
        name => SheetViewWorkbook.TableRowsOf(_inputs[name], _snapshots[name], _conditions.Count == 0 ? null : Narrowing.Positions(_snapshots[name], _conditions)),
        StringComparer.Ordinal);

    /// <summary>The user changed the Workbook: what it now is, and whether any of its cells were moved
    /// (<see cref="BoardSheetChange.Moved"/>).</summary>
    public void Edit(WorkbookDocument document, bool moved = false)
    {
        ArgumentNullException.ThrowIfNull(document);
        _moved = moved;
        Document = document;
        _computed = null;
    }

    /// <summary>The user's changes, or null where the Workbook is as the Board writes it. A width ExSheet gave a column by
    /// itself is no change of the user's.</summary>
    public BoardSheetChange? Change => SheetViewWorkbook.Same(Document, Written) ? null : new BoardSheetChange(Written, Document, _moved);

    /// <summary>Whether a link narrows the rows the sheet reads.</summary>
    internal bool IsNarrowed => _conditions.Count > 0;

    internal void NarrowTo(IReadOnlyList<LinkCondition> conditions)
    {
        _conditions = conditions;
        _tables = null;
        _computed = null;
    }

    /// <summary>The Workbook computed over the rows shown, for what its cells say now; not the one on screen, and not to be
    /// changed. <c>TODAY</c> and <c>NOW</c> wait in it, as they do until a screen says the day.</summary>
    internal Workbook Computed
    {
        get
        {
            if (_computed is null)
            {
                var workbook = Workbook.Open(Document);
                foreach (var (name, rows) in Tables)
                    workbook.PushLinkedTable(name, rows);
                _computed = workbook;
            }
            return _computed;
        }
    }

    /// <summary>The sheet as a Workbook of its own, computed over the rows shown and with its columns as wide as what they show,
    /// for where nothing draws it (ADR-0891): <c>ExSheet.Xlsx</c>'s <c>XlsxWorkbookWriter</c> writes it as an Excel file, on a
    /// server too. It is made anew at each call and is the caller's.</summary>
    /// <param name="now">The date and time <c>TODAY</c> and <c>NOW</c> answer: the engine reads no clock. Null leaves a cell that
    /// reads one waiting as <c>#GETTING_DATA</c>, which a file cannot hold, and saving it is refused by its address.</param>
    public Workbook ToWorkbook(DateTime? now = null)
    {
        var workbook = Workbook.Open(Document);
        if (now is { } moment)
        {
            workbook.NowSource = () => moment;
            workbook.SetToday(DateOnly.FromDateTime(moment));
        }
        foreach (var (name, rows) in Tables)
            workbook.PushLinkedTable(name, rows);
        SheetFit.FitColumns(workbook);
        return workbook;
    }

    /// <summary>The Number Format the dates of <paramref name="column"/> of <paramref name="table"/> are read in, or null for a
    /// column of anything else: what <c>XlsxSaveOptions.LinkedTableFormat</c> takes, since the rows a sheet reads hold a date as its
    /// serial.</summary>
    public NumberFormat? LinkedTableFormat(string table, string column)
    {
        if (!Tables.TryGetValue(table, out var rows))
            return null;
        var columns = _inputs[table].Shape.Columns;
        var at = 0;
        while (at < columns.Count && columns[at].Name != column)
            at++;
        if (at == columns.Count || columns[at].Kind != SnapshotKind.Date)
            return null;
        return NumberFormat.Parse(rows.Any(row => row[at] is { Kind: ValueKind.Number } value && !double.IsInteger(value.Number)) ? "yyyy-mm-dd hh:mm:ss" : "yyyy-mm-dd");
    }

    /// <summary>The columns of the inputs that hold a value no sheet number is, shown as <c>#NUM!</c>, each with how many:
    /// an integer of more than fifteen digits, a double that is not finite, a date before 1900 (ADR-0800).</summary>
    internal IReadOnlyList<(string Column, int Count)> Unheld =>
    [
        .. View.Data.SelectMany(name => _inputs[name].Shape.Columns.Select((column, c) => ($"{name}[{column.Name}]", Tables[name].Count(row => row[c] is { IsError: true }))))
            .Where(one => one.Item2 > 0),
    ];
}

/// <summary>A chart's table showing only the columns its input declares and computes, and, while a link narrows
/// it, only the rows at <c>rows</c>.</summary>
internal sealed class DeclaredChartData(IChartData data, BoardInput input, IReadOnlyList<int>? rows) : IChartData
{
    public IReadOnlyList<string> Columns { get; } = [.. input.Shape.Columns.Select(c => c.Name)];

    public int RowCount => rows?.Count ?? data.RowCount;

    public object? Value(string column, int row)
    {
        if (!input.Shape.TryGetColumn(column, out var held))
            throw new ArgumentException($"Input '{input.Name}' does not declare column '{column}'.", nameof(column));
        var value = data.Value(column, rows is null ? row : rows[row]);
        return held.Computed is not null && value is decimal computed ? ComputedChartValue(computed) : value;
    }

    /// <summary>A decimal the Board computed as a chart holds it, and the Script Core's <c>computedChartValue</c> (ADR-0802): of
    /// more than fifteen significant digits it is rounded to fifteen, half to even, and never before its point. A chart writes
    /// every digit it is handed and takes no format, and a quotient's digits do not end. <paramref name="value"/> is canonical,
    /// as a Snapshot hands it out, and so is the answer.</summary>
    internal static decimal ComputedChartValue(decimal value) => FifteenDigits.Of(value);
}

/// <summary>What a chart's table answers, in the form a Snapshot hands its values out (ADR-0936).</summary>
internal static class ChartValues
{
    // A source of the host's own may answer a decimal or an integer as a double, which is then the one its text says; a value of
    // another kind is refused, since it would match no row, quietly.
    public static object? Read(object? value, SnapshotKind kind, string column) => (kind, value) switch
    {
        (_, null) => null,
        (SnapshotKind.Text, string) or (SnapshotKind.Boolean, bool) or (SnapshotKind.Date, DateTime)
            or (SnapshotKind.Double, double) or (SnapshotKind.Integer, long) or (SnapshotKind.Decimal, decimal) => value,
        (SnapshotKind.Date, DateOnly day) => day.ToDateTime(TimeOnly.MinValue),
        (SnapshotKind.Double, float number) => (double)number,
        (SnapshotKind.Double, int number) => (double)number,
        (SnapshotKind.Double, long number) => (double)number,
        (SnapshotKind.Integer, int number) => (long)number,
        (SnapshotKind.Integer, double number) when Math.Abs(number) <= MostExact && Math.Truncate(number) == number => (long)number,
        (SnapshotKind.Decimal, int number) => (decimal)number,
        (SnapshotKind.Decimal, long number) => (decimal)number,
        (SnapshotKind.Decimal, double number) when Shortest(number) is { } read => read,
        _ => throw new InvalidOperationException($"The chart's column '{column}' is declared a {BoardInput.NameOf(kind)}, and its source answered a {value!.GetType().Name} there."),
    };

    // The largest whole number below which a double holds every one.
    private const double MostExact = 9007199254740991;

    // A double as the decimal its shortest text names, 200.5 as 200.5 (never the runtime's cast, ADR-0560), or null where a decimal
    // holds no such number.
    private static decimal? Shortest(double number) =>
        decimal.TryParse(number.ToString("R", CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out var read)
        && double.Parse(read.ToString(CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture).Equals(number) ? read : null;
}
