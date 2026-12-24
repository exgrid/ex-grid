using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>Merged Cells (ADR-0877).</summary>
public sealed partial class Sheet
{
    /// <summary>
    /// The Sheet's Merged Cells (<c>CONTEXT.md</c>, Merged Cell; ADR-0877): none unless merged. <see cref="SheetEdit.MergeCells"/>
    /// and <see cref="SheetEdit.UnmergeCells"/> change them, insertions and deletions move them, and the Sheet Document records them.
    /// </summary>
    public MergedCells MergedCells { get; private set; } = MergedCells.None;

    /// <summary>Puts the Merged Cells to <paramref name="merged"/>, every spilled array laid out again against them, and says what that changed.</summary>
    internal SheetChange PutMergedCells(MergedCells merged)
    {
        if (MergedCells.Equals(merged)) return SheetChange.None;
        MergedCells = merged;
        var anchors = _cells.Values.Where(c => c.Array is not null).Select(c => new SheetCell(this, c.Address)).ToHashSet();
        return anchors.Count == 0 ? SheetChange.CellsMerged : SheetChange.Merge([Recalculate(anchors, []), SheetChange.CellsMerged]);
    }

    /// <summary>The Merged Cells after an insertion or deletion.</summary>
    private MergedCells MergedAfter(StructuralEdit edit) =>
        edit.IsInsert ? MergedCells.Inserted(edit.Axis, edit.Start, edit.Count, (edit.Axis == SheetAxis.Rows ? RowCount : ColumnCount) - 1)
        : MergedCells.Deleted(edit.Axis, edit.Start, edit.Count);

    /// <summary>The refusal of an Entry written into the first of <paramref name="cells"/> that is covered, or <see langword="null"/> where none is.</summary>
    internal SheetRefusal? CoveredRefusal(IEnumerable<CellAddress> cells)
    {
        if (MergedCells.IsEmpty) return null;
        foreach (var cell in cells)
        {
            if (MergedCells.At(cell) is { } merged && merged.First != cell)
            {
                return new SheetRefusal(SheetRefusalReason.MergedCellCovered,
                    $"{cell} is covered by the Merged Cell {merged}, which holds its Entry in {merged.First}.") { Cell = cell };
            }
        }
        return null;
    }

    /// <summary>Why <paramref name="range"/> cannot be written over: it holds a part of a Merged Cell and not the whole.</summary>
    private static SheetRefusal? CutRefusal(MergedCells merged, CellRange range, string what) =>
        merged.CutBy(range) is { } cut ? new SheetRefusal(SheetRefusalReason.CutsMergedCell, $"{what} {range} would cut the Merged Cell {cut}.") : null;

    /// <summary>What a merge does, or why it is refused, and then nothing (ADR-0877).</summary>
    /// <param name="Refusal">Why it is refused, or <see langword="null"/>.</param>
    /// <param name="Formats">What each range is given of a Cell Format: the look of the cell kept, on every cell of it.</param>
    /// <param name="Entries">The Entry moved to each first cell, and those cleared.</param>
    /// <param name="Merged">The Sheet's Merged Cells once they are merged.</param>
    /// <param name="Annotations">Its Annotations then: the one each Merged Cell keeps, on its first cell.</param>
    internal sealed record MergePlan(SheetRefusal? Refusal, List<(CellRange Range, CellFormatChange Change)> Formats, List<KeyValuePair<CellAddress, Entry?>> Entries, MergedCells Merged, Annotations Annotations);

    /// <summary>
    /// Why the Merged Cells <paramref name="made"/> cannot be made: one lies over a Sheet Table's cells, each of which is a
    /// field of a record (ADR-0877 section 2, ADR-0833).
    /// </summary>
    private SheetRefusal? TableRefusal(IReadOnlyList<CellRange> made, string what)
    {
        if (made.Count == 0) return null;
        foreach (var table in Workbook.Held.Tables.Where(t => t.Sheet == this))
        {
            foreach (var over in made.Where(range => SheetTables.Overlap(range, table.Range)))
                return new SheetRefusal(SheetRefusalReason.MergeOverTable, $"{what} would make the Merged Cell {over} over the table '{table.Name}', whose cells stay apart.");
        }
        return null;
    }

    /// <summary>
    /// Why the Merged Cells <paramref name="made"/> cannot be made by an edit that merges as it writes: one lies over a table,
    /// or would cover an Annotation, which no reader would then see (ADR-0877 section 1, ADR-0776).
    /// </summary>
    private SheetRefusal? MadeRefusal(IReadOnlyList<CellRange> made, string what)
    {
        if (made.Count == 0) return null;
        if (TableRefusal(made, what) is { } overTable) return overTable;
        foreach (var cell in _annotations.List)
        {
            foreach (var range in made)
            {
                if (range.Contains(cell.Address) && range.First != cell.Address)
                    return new SheetRefusal(SheetRefusalReason.MergeWouldDiscard, $"{what} would cover the Annotation on {cell.Address} with the Merged Cell {range}.") { Cell = cell.Address };
            }
        }
        return null;
    }

    /// <summary>What merging <paramref name="ranges"/> does (ADR-0877), or why it is refused.</summary>
    internal MergePlan PlanMerge(IReadOnlyList<CellRange> ranges, MergeOptions options)
    {
        var formats = new List<(CellRange, CellFormatChange)>();
        var entries = new List<KeyValuePair<CellAddress, Entry?>>();
        var lost = new List<CellAddress>();
        var notes = new List<AnnotatedCell>();
        var losesNote = false;
        IReadOnlyList<CellRange> given = options.Across ? [.. ranges.SelectMany(EachRow)] : ranges;
        if (MergedCells.Sharing(given) is var (a, b))
            return Refused(new SheetRefusal(SheetRefusalReason.CutsMergedCell, $"{a} and {b} share a cell, and both cannot be merged."));
        foreach (var range in given)
        {
            if (CutRefusal(MergedCells, range, "Merging") is { } cut) return Refused(cut);
            var (held, spilled) = EntriesAndSpills(range);
            if (range.CellCount > 1 && spilled is { } part)
                return Refused(new SheetRefusal(SheetRefusalReason.MergeCutsArray, $"{part} is part of a Spill Range; you can't merge a part of an array."));
            if (range.CellCount > 1 && TableRefusal([range], "Merging it") is { } overTable) return Refused(overTable);
            if (range.CellCount > 1)
            {
                CellAddress? kept = held.Count > 0 ? held[0] : null;
                var look = OwnFormat(kept ?? range.First);
                var font = look.Font;
                formats.Add((range, new CellFormatChange
                {
                    NumberFormat = look.NumberFormat, Alignment = options.Center ? HorizontalAlignment.Center : look.Alignment, FontColour = font.Colour, Bold = font.Bold,
                    Italic = font.Italic, Underline = font.Underline, Strikethrough = font.Strikethrough, FontName = font.Name ?? Workbook.NormalFont.Name,
                    FontSize = font.Size ?? Workbook.NormalFont.Size, Fill = look.Fill, Locked = look.Locked, VerticalAlignment = look.Placement.VerticalAlignment,
                    Wrap = look.Placement.Wrap, Indent = look.Placement.Indent,
                }));
                // The Annotation of the Entry kept goes with it; without one, the first there is stays (ADR-0776).
                var annotated = _annotations.Within(range).List;
                var note = annotated.FirstOrDefault(cell => cell.Address == kept) ?? (annotated.Count > 0 ? annotated[0] : null);
                if (note is not null) notes.Add(new AnnotatedCell(range.First, note.Annotation));
                losesNote |= annotated.Count > 1;
                lost.AddRange(held.Skip(1).Concat(annotated.Where(cell => cell != note).Select(cell => cell.Address)).Distinct().Order());
                if (kept is { } moved && moved != range.First)
                {
                    entries.Add(new(moved, null));
                    entries.Add(new(range.First, GetEntry(moved)));
                }
                foreach (var other in held.Skip(1)) entries.Add(new(other, null));
            }
            else if (options.Center)
            {
                formats.Add((range, new CellFormatChange { Alignment = HorizontalAlignment.Center }));
            }
        }
        if (lost.Count > 0 && !options.DiscardOthers)
        {
            var holds = $"A Merged Cell holds one Entry{(losesNote ? " and one Annotation" : "")}";
            return Refused(new SheetRefusal(SheetRefusalReason.MergeWouldDiscard, lost.Count == 1
                ? $"{holds}, and merging would discard the one in {lost[0]}."
                : $"{holds}, and merging would discard {lost.Count}, the first in {lost[0]}.") { Cell = lost[0] });
        }
        CellRange[] merging = [.. given.Where(range => range.CellCount > 1)];
        return new MergePlan(null, formats, entries, MergedCells.Without(given).Adding(merging), _annotations.Without(merging).With(notes));

        MergePlan Refused(SheetRefusal refusal) => new(refusal, [], [], MergedCells, _annotations);
    }

    /// <summary>Each row of <paramref name="range"/> by itself: down to the last row that holds anything where it is whole columns, as a sort's rows end (ADR-0732).</summary>
    private IEnumerable<CellRange> EachRow(CellRange range)
    {
        var last = !range.IsWholeColumns ? range.Last.Row
            : _cells.Keys.Where(range.Contains).Select(address => address.Row).DefaultIfEmpty(-1).Max();
        for (var row = range.First.Row; row <= last; row++) yield return new CellRange(new CellAddress(row, range.First.Column), new CellAddress(row, range.Last.Column));
    }

    /// <summary>The cells of <paramref name="range"/> that hold an Entry, in reading order, and the first of its cells that is part of a Spill Range.</summary>
    private (List<CellAddress> Entries, CellAddress? Spilled) EntriesAndSpills(CellRange range)
    {
        var entries = new List<CellAddress>();
        CellAddress? spilled = null;
        foreach (var address in CellsIn(new Area(range.First.Row, range.First.Column, range.Last.Row, range.Last.Column)))
        {
            var cell = _cells[address];
            var spills = cell.SpilledFrom is not null || (cell.Array is { } array && !cell.SpillBlocked && (array.Rows > 1 || array.Columns > 1));
            if (spills && (spilled is null || address.CompareTo(spilled.Value) < 0)) spilled = address;
            if (cell.Entry is not null) entries.Add(address);
        }
        entries.Sort();
        return (entries, spilled);
    }

    /// <summary>What a paste of a block writes, or why it is refused, and then nothing (ADR-0877).</summary>
    /// <param name="Refusal">Why it is refused, or <see langword="null"/>.</param>
    /// <param name="States">Each cell written, not yet settled.</param>
    /// <param name="Merged">The Sheet's Merged Cells once it is pasted.</param>
    internal sealed record PastePlan(SheetRefusal? Refusal, List<(CellAddress Address, CellState State)> States, MergedCells Merged);

    /// <summary>What pasting <paramref name="block"/> over each of <paramref name="targets"/>, whole multiples of it, writes (ADR-0877), or why it is refused.</summary>
    internal PastePlan PlanPaste(SheetBlock block, IReadOnlyList<CellRange> targets)
    {
        var merged = MergedCells;
        // A later range's state replaces an earlier one's where it stood.
        var states = new Dictionary<CellAddress, CellState>();
        var single = block.Source.CellCount == 1;
        foreach (var given in targets)
        {
            var target = given;
            // One cell goes into the Merged Cells it is pasted over, and they stay as they are.
            if (single && given.CellCount == 1 && merged.At(given.First) is { } at)
            {
                if (CoveredRefusal([given.First]) is { } covered) return Refused(covered);
                target = at;
            }
            if (CutRefusal(merged, target, "Pasting over") is { } cut) return Refused(cut);
            if (single)
            {
                foreach (var origin in SheetEdit.Tiles(block, target))
                {
                    foreach (var (address, state) in Place(block, origin)) states[address] = merged.IsCovered(address) ? state with { Entry = null } : state;
                }
                continue;
            }
            merged = merged.Cleared(target);
            var made = new List<CellRange>();
            foreach (var origin in SheetEdit.Tiles(block, target))
            {
                foreach (var (address, state) in Place(block, origin)) states[address] = state;
                made.AddRange(block.MergedCells.Select(source => MovedBy(source, origin.Row - block.Source.First.Row, origin.Column - block.Source.First.Column)));
            }
            if (MadeRefusal(made, $"Pasting over {target}") is { } whyNot) return Refused(whyNot);
            merged = merged.Adding(made);
        }
        return new PastePlan(null, [.. states.Select(p => (p.Key, p.Value))], merged);

        PastePlan Refused(SheetRefusal refusal) => new(refusal, [], MergedCells);
    }

    /// <summary>
    /// The Merged Cells once <paramref name="source"/> is filled over <paramref name="target"/>, <paramref name="length"/> rows or
    /// columns at a time (ADR-0877), or why it is refused.
    /// </summary>
    private MergedCells MergedByFill(CellRange source, CellRange target, bool vertical, int length, out SheetRefusal? refusal)
    {
        refusal = null;
        if (MergedCells.IsEmpty) return MergedCells;
        refusal = CutRefusal(MergedCells, source, "Filling from") ?? CutRefusal(MergedCells, target, "Filling");
        if (refusal is not null) return MergedCells;
        var made = new List<CellRange>();
        var start = vertical ? source.First.Row : source.First.Column;
        var first = (vertical ? target.First.Row : target.First.Column) - start;
        var count = vertical ? target.RowCount : target.ColumnCount;
        var patterns = MergedCells.Touching(source);
        for (var by = (int)Math.Floor((double)first / length) * length; by < first + count; by += length)
        {
            foreach (var pattern in patterns)
            {
                // Where its copy lies along the fill, counted from the target's first row or column.
                var from = (vertical ? pattern.First.Row : pattern.First.Column) - start + by - first;
                var to = (vertical ? pattern.Last.Row : pattern.Last.Column) - start + by - first;
                if (to < 0 || from >= count) continue;
                if (from < 0 || to >= count)
                {
                    refusal = new SheetRefusal(SheetRefusalReason.CutsMergedCell, $"Filling {target} would cut the Merged Cell {pattern} it repeats: fill whole copies of {source}.");
                    return MergedCells;
                }
                made.Add(MovedBy(pattern, vertical ? by : 0, vertical ? 0 : by));
            }
        }
        foreach (var other in MergedCells.Touching(target))
        {
            if (made.Contains(other)) continue;
            refusal = new SheetRefusal(SheetRefusalReason.CutsMergedCell, $"Filling {target} would go over the Merged Cell {other}, which {source} does not repeat.");
            return MergedCells;
        }
        refusal = MadeRefusal(made, $"Filling {target}");
        return refusal is null ? MergedCells.Cleared(target).Adding(made) : MergedCells;
    }

    private static CellRange MovedBy(CellRange range, int rows, int columns) =>
        new(new CellAddress(range.First.Row + rows, range.First.Column + columns), new CellAddress(range.Last.Row + rows, range.Last.Column + columns));
}
