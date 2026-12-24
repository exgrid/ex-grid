namespace ExSheet.Engine;

/// <summary>The look an <c>.xlsx</c> file gives a table, which ExSheet keeps and does not draw (ADR-0833).</summary>
/// <param name="Name">The style's name, such as <c>TableStyleMedium2</c>; <see langword="null"/> for None.</param>
public sealed record SheetTableStyle(string? Name)
{
    /// <summary>Whether the first column is set apart.</summary>
    public bool FirstColumn { get; init; }

    /// <summary>Whether the last column is set apart.</summary>
    public bool LastColumn { get; init; }

    /// <summary>Whether the rows are banded.</summary>
    public bool RowStripes { get; init; }

    /// <summary>Whether the columns are banded.</summary>
    public bool ColumnStripes { get; init; }
}

/// <summary>A Sheet Table, on the Sheet that holds it (CONTEXT.md, ADR-0833).</summary>
/// <param name="Name">The name Formulas read it by, in the case it is defined in.</param>
/// <param name="Range">Every cell of it, its header row and its totals row included.</param>
/// <param name="Columns">Its columns' names, in order: with a header row, the text of its cells.</param>
public sealed record SheetTable(string Name, CellRange Range, IReadOnlyList<string> Columns)
{
    /// <summary>Whether its first row is its header; it is, unless set otherwise.</summary>
    public bool HasHeaders { get; init; } = true;

    /// <summary>Whether its last row is its totals row.</summary>
    public bool HasTotals { get; init; }

    /// <summary>The look a file gives it; <see langword="null"/> where none is recorded.</summary>
    public SheetTableStyle? Style { get; init; }

    /// <summary>
    /// Why <paramref name="name"/> is not a name a Sheet Table can have, or <see langword="null"/> when it is one: what a
    /// Defined Name can be (<see cref="DefinedName.WhyNotAName"/>), but <c>?</c>.
    /// </summary>
    /// <param name="name">The name.</param>
    public static string? WhyNotAName(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Formulas.SheetTables.WhyNotAName(name);
    }

    /// <summary>
    /// Why a table cannot be <paramref name="range"/> with those columns and rows, or <see langword="null"/> when it can:
    /// whole rows or columns, no row of data, or a column that is unnamed, or named as another without regard to case.
    /// </summary>
    /// <param name="range">Every cell of the table.</param>
    /// <param name="columns">Its columns' names, in order.</param>
    /// <param name="hasHeaders">Whether its first row is its header.</param>
    /// <param name="hasTotals">Whether its last row is its totals row.</param>
    public static string? WhyNotATable(CellRange range, IReadOnlyList<string> columns, bool hasHeaders, bool hasTotals)
    {
        ArgumentNullException.ThrowIfNull(columns);
        return Formulas.SheetTables.WhyNotATable(range, columns, hasHeaders, hasTotals);
    }
}
