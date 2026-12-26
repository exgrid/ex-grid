namespace ExSheet.Engine;

/// <summary>A Sheet's Annotations (ADR-0776): no cell in two, in the order of the cells by row and then by column. Immutable.</summary>
internal sealed class Annotations
{
    /// <summary>No Annotation.</summary>
    public static readonly Annotations None = new([]);

    private readonly Dictionary<CellAddress, CellAnnotation> _byCell;

    private Annotations(IReadOnlyList<AnnotatedCell> list)
    {
        List = list;
        _byCell = list.ToDictionary(cell => cell.Address, cell => cell.Annotation);
    }

    /// <summary>Them all, by row and then by column.</summary>
    public IReadOnlyList<AnnotatedCell> List { get; }

    /// <summary><paramref name="cells"/> as a Sheet holds them; of two on one cell the last stands.</summary>
    public static Annotations Of(IEnumerable<AnnotatedCell> cells)
    {
        SortedDictionary<CellAddress, AnnotatedCell> byCell = [];
        foreach (var cell in cells) byCell[cell.Address] = cell;
        return byCell.Count == 0 ? None : new Annotations([.. byCell.Values]);
    }

    /// <summary>The one on the cell, or <see langword="null"/>.</summary>
    public CellAnnotation? At(CellAddress address) => _byCell.GetValueOrDefault(address);

    /// <summary>These with <paramref name="cells"/> put on theirs, in place of any there.</summary>
    public Annotations With(IReadOnlyList<AnnotatedCell> cells) => cells.Count == 0 ? this : Of([.. List, .. cells]);

    /// <summary>These without the ones on a cell of <paramref name="ranges"/>.</summary>
    public Annotations Without(IReadOnlyList<CellRange> ranges) => Of(List.Where(cell => !ranges.Any(range => range.Contains(cell.Address))));

    /// <summary>These with each on the cell <paramref name="move"/> answers for its own, and those it answers none for gone.</summary>
    public Annotations Moved(Func<CellAddress, CellAddress?> move) =>
        Of(List.SelectMany(cell => move(cell.Address) is { } address ? (IEnumerable<AnnotatedCell>)[new AnnotatedCell(address, cell.Annotation)] : []));

    /// <summary>The ones on a cell of <paramref name="range"/>.</summary>
    public Annotations Within(CellRange range) => Of(List.Where(cell => range.Contains(cell.Address)));

    /// <summary>These without the ones on a cell <paramref name="merged"/> covers, where no reader would see them (ADR-0877).</summary>
    public Annotations Uncovered(MergedCells merged) => merged.IsEmpty ? this : Of(List.Where(cell => !merged.IsCovered(cell.Address)));

    /// <summary>Whether <paramref name="other"/> says the same of the same cells.</summary>
    public bool IsSameAs(Annotations other) => ReferenceEquals(this, other) || List.SequenceEqual(other.List);

    /// <summary>
    /// The Annotations a paste of the ones <paramref name="copied"/> from <paramref name="source"/> leaves (ADR-0776 section 2):
    /// each cell written that comes from one with an Annotation takes it, a repeat included, and every other keeps its own.
    /// </summary>
    public Annotations AfterPaste(IReadOnlyList<AnnotatedCell> copied, CellRange source, IReadOnlyList<CellAddress> origins) =>
        copied.Count == 0 ? this : With([.. origins.SelectMany(origin => copied.Select(cell => new AnnotatedCell(
            new CellAddress(cell.Address.Row - source.First.Row + origin.Row, cell.Address.Column - source.First.Column + origin.Column), cell.Annotation)))]);
}
