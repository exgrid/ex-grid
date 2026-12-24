namespace ExGrid.Data.Xlsx;

/// <summary>
/// The rows or the columns of a sheet as lengths in pixels, for what a file places by the pixel: the box of a Note. The TypeScript file
/// layer's axis.ts.
/// </summary>
internal sealed class SheetAxis
{
    /// <summary>A run of rows or columns of one length each, both ends within it, and where the run begins.</summary>
    private readonly record struct Span(int First, int Last, long Size, long Start);

    private readonly List<Span> spans = [];

    /// <summary>An axis of <paramref name="count"/> rows or columns.</summary>
    /// <param name="count">How many there are.</param>
    /// <param name="standard">How long one is that no span holds.</param>
    /// <param name="given">The runs of another length, in order, none over another.</param>
    public SheetAxis(int count, int standard, IEnumerable<(int First, int Last, long Size)> given)
    {
        var next = 0;
        void Add(int last, long size)
        {
            if (last < next)
                return;
            spans.Add(new Span(next, last, size, Length));
            Length += (last - next + 1) * size;
            next = last + 1;
        }
        foreach (var (first, last, size) in given)
        {
            Add(first - 1, standard);
            Add(last, size);
        }
        Add(count - 1, standard);
    }

    /// <summary>How long all of them are together.</summary>
    public long Length { get; private set; }

    /// <summary>Where the row or column at <paramref name="index"/> begins.</summary>
    public long StartOf(int index)
    {
        var span = Last(each => each.First <= index);
        return span.Start + (index - span.First) * span.Size;
    }

    /// <summary>How long the row or column at <paramref name="index"/> is.</summary>
    public long SizeOf(int index) => Last(each => each.First <= index).Size;

    /// <summary>The row or column that holds the pixel <paramref name="at"/>, and how far into it that is; the end of the last for the
    /// axis's own end.</summary>
    public (long Index, long Offset) At(long at)
    {
        var span = Last(each => each.Start <= at);
        var index = span.Size == 0 ? span.First : Math.Min(span.Last, span.First + (at - span.Start) / span.Size);
        return (index, at - span.Start - (index - span.First) * span.Size);
    }

    /// <summary>The last span <paramref name="holds"/> is true of, which it is of the first and of none after one it is false of.</summary>
    private Span Last(Func<Span, bool> holds)
    {
        var (low, high) = (0, spans.Count - 1);
        while (low < high)
        {
            var middle = (low + high + 1) / 2;
            if (holds(spans[middle]))
                low = middle;
            else
                high = middle - 1;
        }
        return spans[low];
    }
}
