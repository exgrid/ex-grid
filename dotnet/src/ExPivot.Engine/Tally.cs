using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>What the values of a <see cref="Tally{T}"/> are numbered by: a value is named by its number,
/// and the number means one value for as long as the numbering lives.</summary>
internal interface INumbering<out T>
{
    /// <summary>The value a number names. Safe beside a reader's own additions.</summary>
    T At(int number);
}

/// <summary>A numbering that numbers values as it meets them. Values are only added, so a number read
/// before goes on naming its value on another thread.</summary>
internal sealed class MetNumbering<T> : INumbering<T>
    where T : notnull
{
    private readonly Dictionary<T, int> _numberOf = [];
    private T[] _values = new T[16];

    /// <summary>The number of a value, given the next where it is new.</summary>
    public int NumberOf(T value)
    {
        if (_numberOf.TryGetValue(value, out var held))
            return held;
        var number = _numberOf.Count;
        if (number == _values.Length)
        {
            var grown = new T[number * 2];
            _values.CopyTo(grown, 0);
            Volatile.Write(ref _values, grown);
        }
        _values[number] = value;
        _numberOf.Add(value, number);
        return number;
    }

    public T At(int number) => Volatile.Read(ref _values)[number];
}

/// <summary>The Items of an <see cref="ItemSpace"/> as a Tally's numbering.</summary>
internal sealed class ItemNumbering(ItemSpace space) : INumbering<PivotItemKey>
{
    public PivotItemKey At(int number) => space.KeyOf(number).ToPublic();
}

/// <summary>
/// One cell's Tally (ADR-0880): the distinct values among its records, and how many records carry each.
/// Distinct Count reads how many there are, over a field's Items; Median reads the numbers in their
/// order. Two tallies merge by adding their counts, so a total's is the tally of its records, as every
/// other part of a Leaf Aggregate combines (ADR-0060). It is shared between the cells that hold the
/// same one, a leaf's between the answer and the cube, and copied when one of them adds to it.
/// </summary>
internal sealed class Tally<T>
    where T : notnull
{
    private INumbering<T> _numbering;
    private Dictionary<int, long> _counts;
    private bool _shared;
    private Figure? _median;

    private sealed record Figure(PivotNumber Value);

    public Tally(INumbering<T> numbering, Dictionary<int, long>? counts = null)
    {
        _numbering = numbering;
        _counts = counts ?? [];
    }

    /// <summary>How many distinct values there are.</summary>
    public int Size => _counts.Count;

    /// <summary>How many records' values were counted.</summary>
    public long Total
    {
        get
        {
            var total = 0L;
            foreach (var count in _counts.Values)
                total += count;
            return total;
        }
    }

    /// <summary>Each value and how many records carry it, in the order they were met.</summary>
    public IEnumerable<KeyValuePair<T, long>> Entries
        => _counts.Select(entry => KeyValuePair.Create(_numbering.At(entry.Key), entry.Value));

    /// <summary>This tally, for another cell to hold too.</summary>
    public Tally<T> Share()
    {
        _shared = true;
        return this;
    }

    /// <summary>The tally with more records of the value <paramref name="number"/> names in its own
    /// numbering.</summary>
    public Tally<T> With(int number, long count = 1)
    {
        var own = Own();
        own.Add(number, count);
        return own;
    }

    /// <summary>The tally with every record of <paramref name="other"/> added.</summary>
    public Tally<T> Merged(Tally<T> other)
    {
        var own = Own();
        if (ReferenceEquals(own._numbering, other._numbering))
        {
            foreach (var (number, count) in other._counts)
                own.Add(number, count);
            return own;
        }
        // Values of two numberings meet: this tally numbers its own from here on, and another's
        // numbering is not added to.
        var met = new MetNumbering<T>();
        var counts = new Dictionary<int, long>(own._counts.Count);
        foreach (var (number, count) in own._counts)
            counts.Add(met.NumberOf(own._numbering.At(number)), count);
        own._numbering = met;
        own._counts = counts;
        foreach (var (number, count) in other._counts)
            own.Add(met.NumberOf(other._numbering.At(number)), count);
        return own;
    }

    /// <summary>The median of a tally of numbers, read once: <paramref name="read"/> finds it.</summary>
    public PivotNumber MedianBy(Func<Tally<T>, PivotNumber> read) => (_median ??= new(read(this))).Value;

    private Tally<T> Own() => _shared ? new(_numbering, new(_counts)) : this;

    private void Add(int number, long count)
    {
        _counts[number] = _counts.GetValueOrDefault(number) + count;
        _median = null;
    }
}

internal static class Tallies
{
    /// <summary>Folds a tally into a cell's, either of which may be of nothing.</summary>
    public static Tally<T>? Joined<T>(Tally<T>? held, Tally<T>? other)
        where T : notnull
        => other is null ? held : held is null ? other.Share() : held.Merged(other);

    /// <summary>
    /// The median of the numbers a tally holds, Excel's <c>MEDIAN</c>: the middle one, or of an even
    /// count the average of the two in the middle, as Average averages two numbers. Exact while every
    /// number is; a tally that holds a <c>double</c> is ordered and answered in <c>double</c>s.
    /// </summary>
    public static PivotNumber Median(Tally<PivotNumber> tally) => tally.MedianBy(ReadMedian);

    private static PivotNumber ReadMedian(Tally<PivotNumber> tally)
    {
        var entries = tally.Entries.ToArray();
        var exact = Array.TrueForAll(entries, entry => entry.Key.IsExact);
        Array.Sort(entries, exact
            ? static (a, b) => a.Key.ExactValue.CompareTo(b.Key.ExactValue)
            : static (a, b) => a.Key.Value.CompareTo(b.Key.Value));
        var total = tally.Total;
        var lower = AtRank(entries, (total - 1) / 2);
        var upper = AtRank(entries, total / 2);
        if (exact)
        {
            try
            {
                return PivotNumber.Exact(AggregateArithmetic.Canonical((lower.ExactValue + upper.ExactValue) / 2));
            }
            catch (OverflowException)
            {
                // The two outgrow a decimal together: their average is a double's.
            }
        }
        var middle = (lower.Value + upper.Value) / 2;
        return PivotNumber.Double(double.IsFinite(middle) ? middle : lower.Value / 2 + upper.Value / 2);
    }

    private static PivotNumber AtRank(KeyValuePair<PivotNumber, long>[] entries, long rank)
    {
        var passed = 0L;
        foreach (var (number, count) in entries)
        {
            passed += count;
            if (rank < passed)
                return number;
        }
        throw new InvalidOperationException("Internal: a rank is below how many numbers a tally holds.");
    }
}
