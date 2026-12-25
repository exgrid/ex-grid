using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>Where a Base Field stands (ADR-0780): its axis, and its level there from 0.</summary>
internal sealed record BasePlace(bool Rows, int Level)
{
    /// <summary>A Base Field that stands in neither Rows nor Columns: every value is then
    /// <c>#N/A</c>, as Excel shows it.</summary>
    public static readonly BasePlace Unplaced = new(false, -1);

    /// <summary>Where the layout places a field on an axis, or <see cref="Unplaced"/>.</summary>
    public static BasePlace Of(PivotLayout layout, string field)
    {
        for (var level = 0; level < layout.Rows.Count; level++)
        {
            if (layout.Rows[level].Field == field)
                return new(true, level);
        }
        for (var level = 0; level < layout.Columns.Count; level++)
        {
            if (layout.Columns[level].Field == field)
                return new(false, level);
        }
        return Unplaced;
    }
}

/// <summary>A resolved Value Field: the cube's accumulation it reads, its Aggregation, its unique
/// caption, how it is shown and in what format, and what its Show Values As is calculated in and
/// against — null for one that takes none (ADR-0780).</summary>
internal sealed record ValueFieldPlan(
    int Source, PivotAggregation Aggregation, string Caption, PivotShowValuesAs ShowValuesAs, string? NumberFormat,
    BasePlace? Base, PivotBaseItem? BaseItem);

/// <summary>
/// Reads a Value Field's value where a row node and a column node cross, as aggregated and as its
/// Show Values As shows it (ADR-0060, ADR-0780): as it stands, a share of one of the totals, or
/// calculated in a Base Field — against another of its Items, or along its Items in the order the
/// report shows them. Shared by the report's cells and by an order by value.
/// <para>
/// What it keeps for a running total or a rank is one value a cell of the lines asked for, so a
/// report read whole reads each of its cells a bounded number of times, and a report Window only
/// the lines it reaches.
/// </para>
/// </summary>
/// <param name="cube">The cube read.</param>
/// <param name="values">The report's Value Fields.</param>
/// <param name="ordered">A row or column parent's children in the order the report shows them.</param>
internal sealed class CellReader(PivotCube cube, ValueFieldPlan[] values, Func<AxisNode, bool, IReadOnlyList<AxisNode>> ordered)
{
    // The Items of one parent at a Base Field's level, in the report's order, and each one's place
    // among them, by node id.
    private sealed record Siblings(IReadOnlyList<AxisNode> Nodes, Dictionary<int, int> Places);

    // The line of cells a cell stands on, which a Show Values As runs along: one cell under each of
    // the siblings of its Item of the Base Field, at the same Items below them and at one node of the
    // other axis.
    private sealed record Line(LineKey Key, Siblings Siblings, int Place, ItemKey[] Path, AxisNode Other, bool Rows);

    // A line's name: its Value Field, the other axis's node, the siblings' parent, and the Items below.
    private readonly struct LineKey(int vf, int other, int parent, ItemKey[] path) : IEquatable<LineKey>
    {
        private readonly int _vf = vf;
        private readonly int _other = other;
        private readonly int _parent = parent;
        private readonly ItemKey[] _path = path;

        public bool Equals(LineKey that)
            => _vf == that._vf && _other == that._other && _parent == that._parent && _path.AsSpan().SequenceEqual(that._path);

        public override bool Equals(object? obj) => obj is LineKey that && Equals(that);

        public override int GetHashCode()
        {
            var hash = new HashCode();
            hash.Add(_vf);
            hash.Add(_other);
            hash.Add(_parent);
            foreach (var item in _path)
                hash.Add(item);
            return hash.ToHashCode();
        }
    }

    // A running total as far as it has been asked for: the values so far, and what the next one
    // starts from.
    private sealed class Running
    {
        public readonly List<AggregateValue> Values = [];
        public AggregateSum Sum;
        public bool Any;
        public AggregateValue? Error;
    }

    // A report is read by one caller at a time, but a held one may be read by several in turn from
    // other threads; what is kept is guarded, since a line is extended as it is read.
    private readonly Lock _kept = new();
    private readonly Dictionary<(int Node, bool Rows), Siblings> _siblings = [];
    private readonly Dictionary<(int Node, bool Rows), Dictionary<ItemKey, AxisNode>> _children = [];
    private readonly Dictionary<LineKey, Running> _running = [];
    private readonly Dictionary<LineKey, AggregateValue[]> _ranks = [];

    public ValueFieldPlan[] Values => values;

    /// <summary>The value as it is computed, before any Show Values As.</summary>
    public AggregateValue Read(AxisNode row, AxisNode column, int vf)
    {
        var plan = values[vf];
        return cube.Read(row, column, plan.Source, plan.Aggregation);
    }

    /// <summary>
    /// The value an Item is ordered by: the one shown, for a value as it is computed and for a share
    /// of the grand, column or row total (ADR-0060); by any other the value under it, as Excel does,
    /// since a value calculated along the order cannot decide it (ADR-0780).
    /// </summary>
    public AggregateValue OrderValue(AxisNode row, AxisNode column, int vf)
        => values[vf].ShowValuesAs <= PivotShowValuesAs.PercentOfRowTotal ? Shown(row, column, vf) : Read(row, column, vf);

    /// <summary>The value as the report shows it.</summary>
    public AggregateValue Shown(AxisNode row, AxisNode column, int vf)
    {
        var plan = values[vf];
        if (ReferenceEquals(plan.Base, BasePlace.Unplaced))
            return AggregateValue.NotAvailable;
        switch (plan.ShowValuesAs)
        {
            case PivotShowValuesAs.NoCalculation:
                return Read(row, column, vf);
            case PivotShowValuesAs.PercentOfGrandTotal:
                return Share(Read(row, column, vf), Read(cube.RowRoot, cube.ColumnRoot, vf));
            case PivotShowValuesAs.PercentOfColumnTotal:
                return Share(Read(row, column, vf), Read(cube.RowRoot, column, vf));
            case PivotShowValuesAs.PercentOfRowTotal:
                return Share(Read(row, column, vf), Read(row, cube.ColumnRoot, vf));
            case PivotShowValuesAs.PercentOfParentRowTotal:
                // The grand total has no parent, and is the whole of itself.
                return Share(Read(row, column, vf), Read(row.Parent ?? row, column, vf));
            case PivotShowValuesAs.PercentOfParentColumnTotal:
                return Share(Read(row, column, vf), Read(row, column.Parent ?? column, vf));
            case PivotShowValuesAs.Index:
                return Index(Read(row, column, vf), Read(cube.RowRoot, cube.ColumnRoot, vf), Read(row, cube.ColumnRoot, vf), Read(cube.RowRoot, column, vf));
            default:
                return Based(row, column, vf, plan, plan.Base ?? throw new InvalidOperationException("Internal: a Base Field's place is missing."));
        }
    }

    // A value calculated in a Base Field. A total above the Base Field's Items is of several of them,
    // and is empty.
    private AggregateValue Based(AxisNode row, AxisNode column, int vf, ValueFieldPlan plan, BasePlace place)
    {
        var node = place.Rows ? row : column;
        if (node.Level < place.Level)
            return AggregateValue.Empty;
        var at = node;
        while (at.Level > place.Level)
            at = at.Parent!;
        if (plan.ShowValuesAs == PivotShowValuesAs.PercentOfParentTotal)
            return Share(Read(row, column, vf), place.Rows ? Read(at, column, vf) : Read(row, at, vf));
        lock (_kept)
        {
            var line = LineOf(at, node, place.Rows ? column : row, vf, place.Rows);
            return plan switch
            {
                { BaseItem: { } baseItem } => Against(line, vf, plan.ShowValuesAs, baseItem, at),
                { ShowValuesAs: PivotShowValuesAs.RunningTotalIn } => RunningTotal(line, vf, line.Place),
                { ShowValuesAs: PivotShowValuesAs.PercentRunningTotalIn }
                    => Share(RunningTotal(line, vf, line.Place), RunningTotal(line, vf, line.Siblings.Nodes.Count - 1)),
                _ => Rank(line, vf, plan.ShowValuesAs == PivotShowValuesAs.RankLargestToSmallest),
            };
        }
    }

    // A value against its Base Item's. The Base Item itself, the first Item for Previous and the last
    // for Next have nothing to differ from: their difference is empty, and their percentage of it is
    // the whole.
    private AggregateValue Against(Line line, int vf, PivotShowValuesAs showAs, PivotBaseItem baseItem, AxisNode at)
    {
        var value = At(line, vf, line.Place);
        if (BasePlaceIn(line, baseItem, at) is not { } place)
            return AggregateValue.NotAvailable;
        var itself = place == line.Place || place < 0 || place >= line.Siblings.Nodes.Count;
        if (value.IsError)
            return value;
        if (showAs == PivotShowValuesAs.DifferenceFrom)
            return itself ? AggregateValue.Empty : Difference(value, At(line, vf, place));
        if (itself && showAs == PivotShowValuesAs.PercentDifferenceFrom)
            return AggregateValue.Empty;
        if (value.IsEmpty)
            return AggregateValue.Null;
        if (itself)
            return AggregateValue.Of(1d);
        var from = At(line, vf, place);
        if (from.IsEmpty)
            return AggregateValue.Empty;
        return Share(showAs == PivotShowValuesAs.PercentOf ? value : Difference(value, from), from);
    }

    // The Base Item's place among the siblings, outside them for Previous at the first and Next at the
    // last, and null where the Item is not one of them.
    private int? BasePlaceIn(Line line, PivotBaseItem baseItem, AxisNode at)
    {
        if (baseItem.Item is not { } item)
            return baseItem == PivotBaseItem.Previous ? line.Place - 1 : line.Place + 1;
        return ChildrenByItem(at.Parent!, line.Rows).TryGetValue(ItemKey.FromPublic(item), out var node) ? line.Siblings.Places[node.Id] : null;
    }

    private Line LineOf(AxisNode at, AxisNode node, AxisNode other, int vf, bool rows)
    {
        var parent = at.Parent!;
        var siblings = SiblingsOf(parent, rows);
        var path = new ItemKey[node.Level - at.Level];
        for (var below = node; below.Level > at.Level; below = below.Parent!)
            path[below.Level - at.Level - 1] = below.Item!.Key;
        return new Line(new LineKey(vf, other.Id, parent.Id, path), siblings, siblings.Places[at.Id], path, other, rows);
    }

    // The value of a line's cell under the sibling at a place, before any Show Values As.
    private AggregateValue At(Line line, int vf, int place)
    {
        var found = line.Siblings.Nodes[place];
        foreach (var item in line.Path)
        {
            if (!ChildrenByItem(found, line.Rows).TryGetValue(item, out var below))
                return AggregateValue.Empty;
            found = below;
        }
        return line.Rows ? Read(found, line.Other, vf) : Read(line.Other, found, vf);
    }

    // The sum of a line's values as far as a place, the values as the cells show them before any Show
    // Values As: a missing one adds nothing and shows the total so far, and an error is every later
    // one's.
    private AggregateValue RunningTotal(Line line, int vf, int place)
    {
        if (!_running.TryGetValue(line.Key, out var running))
            _running.Add(line.Key, running = new Running());
        while (running.Values.Count <= place)
        {
            var next = At(line, vf, running.Values.Count);
            if (running.Error is null && next.IsError)
                running.Error = next;
            if (running.Error is { } error)
            {
                running.Values.Add(error);
                continue;
            }
            if (next.IsEmpty)
            {
                running.Values.Add(running.Values.Count == 0 ? AggregateValue.Empty : running.Values[^1]);
                continue;
            }
            if (next.Exact is { } exact)
                AggregateArithmetic.Add(ref running.Sum, exact, !running.Any);
            else
                AggregateArithmetic.Add(ref running.Sum, next.Number, !running.Any);
            running.Any = true;
            running.Values.Add(SumSoFar(running.Sum));
        }
        return running.Values[place];
    }

    // A value's place among its line's distinct values, from 1: values alike share a rank and the next
    // takes the next number, as Excel's does. A missing value has none, and an error stays itself and
    // takes no place.
    private AggregateValue Rank(Line line, int vf, bool descending)
    {
        if (!_ranks.TryGetValue(line.Key, out var ranks))
        {
            ranks = new AggregateValue[line.Siblings.Nodes.Count];
            var numbers = new List<int>();
            for (var place = 0; place < ranks.Length; place++)
            {
                ranks[place] = At(line, vf, place);
                if (ranks[place] is { IsEmpty: false, IsError: false })
                    numbers.Add(place);
            }
            var figures = (AggregateValue[])ranks.Clone();
            var exact = numbers.All(place => figures[place].Exact is not null);
            int Compare(int x, int y)
            {
                var compared = exact ? figures[x].Exact!.Value.CompareTo(figures[y].Exact!.Value) : figures[x].Number.CompareTo(figures[y].Number);
                return descending ? -compared : compared;
            }
            numbers.Sort(Compare);
            var rank = 0;
            for (var i = 0; i < numbers.Count; i++)
            {
                if (i == 0 || Compare(numbers[i - 1], numbers[i]) != 0)
                    rank++;
                ranks[numbers[i]] = AggregateValue.Of((double)rank);
            }
            _ranks.Add(line.Key, ranks);
        }
        return ranks[line.Place];
    }

    private Siblings SiblingsOf(AxisNode parent, bool rows)
    {
        if (!_siblings.TryGetValue((parent.Id, rows), out var siblings))
        {
            var nodes = ordered(parent, rows);
            var places = new Dictionary<int, int>(nodes.Count);
            for (var place = 0; place < nodes.Count; place++)
                places.Add(nodes[place].Id, place);
            _siblings.Add((parent.Id, rows), siblings = new Siblings(nodes, places));
        }
        return siblings;
    }

    private Dictionary<ItemKey, AxisNode> ChildrenByItem(AxisNode parent, bool rows)
    {
        if (!_children.TryGetValue((parent.Id, rows), out var children))
            _children.Add((parent.Id, rows), children = cube.ChildrenOf(parent, rows).ToDictionary(child => child.Item!.Key));
        return children;
    }

    // A value as a share of another: a missing or an error value stays itself, and nothing is a share
    // of zero, of a missing value or of an error.
    private static AggregateValue Share(AggregateValue value, AggregateValue whole)
    {
        if (value.IsEmpty || value.IsError)
            return value;
        if (whole.IsEmpty || whole.IsError || whole.Number == 0)
            return AggregateValue.DivideByZero;
        return Finite(value.Number / whole.Number);
    }

    // Excel's Index: the value times the grand total, over the row's total times the column's.
    private static AggregateValue Index(AggregateValue value, AggregateValue grand, AggregateValue rowTotal, AggregateValue columnTotal)
    {
        if (value.IsEmpty || value.IsError)
            return value;
        if (grand.IsEmpty || grand.IsError || rowTotal.IsEmpty || rowTotal.IsError || columnTotal.IsEmpty || columnTotal.IsError)
            return AggregateValue.DivideByZero;
        var divisor = rowTotal.Number * columnTotal.Number;
        return divisor == 0 ? AggregateValue.DivideByZero : Finite(value.Number * grand.Number / divisor);
    }

    // One value less another, exact where both are: a missing one counts as zero beside one that is
    // there.
    private static AggregateValue Difference(AggregateValue value, AggregateValue from)
    {
        if (value.IsError || from.IsEmpty)
            return value;
        if (from.IsError)
            return from;
        if (value.IsEmpty)
            return from.Exact is { } alone ? AggregateValue.Of(AggregateArithmetic.Canonical(0m - alone)) : AggregateValue.Of(-from.Number);
        if (value.Exact is { } exact && from.Exact is { } less)
        {
            try
            {
                return AggregateValue.Of(AggregateArithmetic.Canonical(exact - less));
            }
            catch (OverflowException)
            {
                // The difference outgrew a decimal: Excel's arithmetic, as a sum's is (ADR-0060).
            }
        }
        return Finite(value.Number - from.Number);
    }

    private static AggregateValue SumSoFar(AggregateSum sum)
    {
        AggregateArithmetic.Finish(ref sum);
        return sum.Inexact ? Finite(sum.Double) : AggregateValue.Of(AggregateArithmetic.Canonical(sum.Exact));
    }

    private static AggregateValue Finite(double value)
        => double.IsFinite(value) ? AggregateValue.Of(value) : AggregateValue.NumberError;
}
