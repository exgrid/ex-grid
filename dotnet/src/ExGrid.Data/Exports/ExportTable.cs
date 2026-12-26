using System.Globalization;

namespace ExGrid.Data;

/// <summary>
/// The columns and the rows a file is written from, whatever the format (ADR-1004): what <see cref="ExportCsv"/> and
/// <c>ExGrid.Data.Xlsx</c>'s <c>ExportXlsx</c> write. ExGrid's <c>GridTable</c> makes one from a grid's columns and its
/// source; code without a grid makes one by hand.
/// </summary>
/// <typeparam name="TRow">The type of a row.</typeparam>
public sealed class ExportTable<TRow>
{
    /// <summary>A table of <paramref name="rows"/> under <paramref name="columns"/>, of which there is at least one.</summary>
    /// <param name="columns">The columns, in the file's order.</param>
    /// <param name="rows">Every row the file holds, in the order it lists them.</param>
    public ExportTable(IReadOnlyList<ExportColumn<TRow>> columns, IReadOnlyList<TRow> rows)
    {
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(rows);
        if (columns.Count == 0)
            throw new ArgumentException("A table without a column has nothing to write.", nameof(columns));
        Columns = [.. columns];
        Rows = rows;
    }

    /// <summary>The columns, in the file's order.</summary>
    public IReadOnlyList<ExportColumn<TRow>> Columns { get; }

    /// <summary>Every row the file holds.</summary>
    public IReadOnlyList<TRow> Rows { get; }

    /// <summary>The lines above the headers, the highest first, each its labels from left to right; none unless set.</summary>
    /// <exception cref="ArgumentException">A label stands outside the columns, or two of one line over the same column.</exception>
    public IReadOnlyList<IReadOnlyList<ExportHeader>> HeaderTiers
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var tier in value)
            {
                var next = 0;
                foreach (var (label, first, count) in tier)
                {
                    if (first < 0 || count < 1 || first > Columns.Count - count)
                        throw new ArgumentException(string.Create(CultureInfo.InvariantCulture, $"The label '{label}' stands over {count} columns from {first}, and the table has {Columns.Count}."), nameof(HeaderTiers));
                    if (first < next)
                        throw new ArgumentException($"The label '{label}' stands over a column another label of its line stands over, or before it.", nameof(HeaderTiers));
                    next = first + count;
                }
            }
            field = value;
        }
    } = [];

    /// <summary>Whether a row stands out, as a grid's group and total rows do: an <c>.xlsx</c> writes it in bold. No row unless
    /// set.</summary>
    public Func<TRow, bool>? Emphasised { get; init; }
}

/// <summary>One column of an <see cref="ExportTable{TRow}"/>.</summary>
/// <typeparam name="TRow">The type of a row.</typeparam>
public sealed class ExportColumn<TRow>
{
    /// <summary>A column named <paramref name="name"/> that reads <paramref name="value"/> from a row.</summary>
    /// <param name="name">What the options of a file and a refusal name the column by.</param>
    /// <param name="value">Reads the column's value from a row.</param>
    /// <param name="header">The text of its header; the name when left out.</param>
    /// <param name="text">The text the column shows for a row; the value's own when left out.</param>
    public ExportColumn(string name, Func<TRow, object?> value, string? header = null, Func<TRow, string>? text = null)
    {
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(value);
        Name = name;
        Value = value;
        Header = header ?? name;
        Text = text;
    }

    /// <summary>What the options of a file and a refusal name the column by.</summary>
    public string Name { get; }

    /// <summary>The text of its header.</summary>
    public string Header { get; }

    /// <summary>Reads the column's value from a row. What the value is decides what the file holds: any of .NET's numbers is a
    /// number; a <see cref="bool"/> a boolean; a <see cref="DateOnly"/>, a <see cref="DateTime"/> or a
    /// <see cref="DateTimeOffset"/> a date; null and <see cref="DBNull"/> nothing; a string text; and anything else its own
    /// text, in the invariant culture.</summary>
    public Func<TRow, object?> Value { get; }

    /// <summary>The text the column shows for a row, for a file asked to hold what a screen shows, or null for the value's own.</summary>
    public Func<TRow, string>? Text { get; }
}

/// <summary>A label over adjacent columns, in a line above the headers.</summary>
/// <param name="Label">The text.</param>
/// <param name="FirstColumn">The first column it stands over, from 0.</param>
/// <param name="ColumnCount">How many columns it stands over.</param>
public sealed record ExportHeader(string Label, int FirstColumn, int ColumnCount);

/// <summary>How far a write has come.</summary>
/// <param name="Rows">The rows written so far.</param>
/// <param name="TotalRows">The rows there are to write.</param>
public readonly record struct ExportProgress(int Rows, int TotalRows);

/// <summary>Why a file was not written.</summary>
public enum ExportRefusal
{
    /// <summary>A text is longer than the 32,767 characters a cell of Excel holds, or holds half of a surrogate pair, which no
    /// file carries.</summary>
    Text,

    /// <summary>More rows than a worksheet's 1,048,576, the headers counted.</summary>
    TooManyRows,

    /// <summary>More columns than a worksheet's 16,384.</summary>
    TooManyColumns,

    /// <summary>The source could not hand over its whole result.</summary>
    Source,
}

/// <summary>A file refused whole, and nothing written: <c>Row 12,345, column 'Note': …</c>.</summary>
public sealed class ExportException : Exception
{
    /// <summary>A refusal for <paramref name="message"/>, a sentence that follows the row and the column it names.</summary>
    /// <param name="refusal">Why.</param>
    /// <param name="message">What was wrong.</param>
    /// <param name="row">The 1-based number of the row, the header not counted, when the refusal is about one.</param>
    /// <param name="column">The column's name, when the refusal is about one.</param>
    /// <param name="innerException">What caused it, when it was another exception.</param>
    public ExportException(ExportRefusal refusal, string message, long? row = null, string? column = null, Exception? innerException = null)
        : base(Format(message, row, column), innerException)
    {
        Refusal = refusal;
        Row = row;
        Column = column;
    }

    /// <summary>Why.</summary>
    public ExportRefusal Refusal { get; }

    /// <summary>The 1-based number of the row refused, or <see langword="null"/> when the refusal is not about one row.</summary>
    public long? Row { get; }

    /// <summary>The name of the column refused, or <see langword="null"/> when the refusal is not about one column.</summary>
    public string? Column { get; }

    private static string Format(string message, long? row, string? column)
    {
        ArgumentNullException.ThrowIfNull(message);
        return (row, column) switch
        {
            ({ } r, { } c) => string.Create(CultureInfo.InvariantCulture, $"Row {r:N0}, column '{c}': {message}"),
            ({ } r, null) => string.Create(CultureInfo.InvariantCulture, $"Row {r:N0}: {message}"),
            (null, { } c) => $"Column '{c}': {message}",
            _ => message,
        };
    }
}
