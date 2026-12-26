using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>The rows a structured reference takes, as its item specifiers say.</summary>
internal enum TableRows
{
    All,
    Data,
    Headers,
    Totals,
    HeadersAndData,
    DataAndTotals,
    ThisRow,
}

/// <summary>
/// <c>Sales[Revenue]</c>, <c>Sales[[#Totals],[Revenue]:[Cost]]</c>, <c>Sales[@Revenue]</c>, <c>Sales[]</c>: one
/// structured reference, read apart and written back (ADR-0049, ADR-0833).
/// </summary>
/// <param name="Table">The table's name as written; empty for one that names none and reads the table its Formula stands in (<c>[@Revenue]</c>).</param>
/// <param name="Rows">The rows it takes; <see langword="null"/> where it says none, which takes the data.</param>
/// <param name="Column">The first of its columns, its <c>'</c> escapes read; <see langword="null"/> for every column.</param>
/// <param name="LastColumn">The last of a range of columns; <see langword="null"/> for one column.</param>
internal sealed record StructuredReference(string Table, TableRows? Rows, string? Column, string? LastColumn)
{
    /// <summary>Its columns' names, as written: none, one, or the first and the last of a range.</summary>
    public string[] ColumnNames => [.. new[] { Column, LastColumn }.OfType<string>()];

    private const string Unclosed = "the structured reference has no closing bracket.";
    private const string Unread = "this is not a structured reference ExSheet reads.";

    /// <summary>What each of the rows but <see cref="TableRows.ThisRow"/> is written as inside the brackets.</summary>
    private static readonly (TableRows Rows, string[] Items)[] Specifiers =
    [
        (TableRows.All, ["#All"]),
        (TableRows.Data, ["#Data"]),
        (TableRows.Headers, ["#Headers"]),
        (TableRows.Totals, ["#Totals"]),
        (TableRows.HeadersAndData, ["#Headers", "#Data"]),
        (TableRows.DataAndTotals, ["#Data", "#Totals"]),
        (TableRows.ThisRow, ["#This Row"]),
    ];

    /// <summary>The characters beside whitespace that put a column's name in brackets of its own after <c>@</c>, as Excel lists them.</summary>
    private const string Bracketed = ",:.[]#'\"{}$^&*+=-<>/@()%!|~`;?\\";

    /// <summary>Its one column, where it is <c>Table[Column]</c>, the only form a Linked Table reads (ADR-0049); <see langword="null"/> for any other.</summary>
    public string? ColumnAlone => Table.Length > 0 && Rows is null && LastColumn is null ? Column : null;

    /// <summary>The same rows and columns of <paramref name="table"/>, the columns spelled as <paramref name="spell"/> spells them.</summary>
    public StructuredReference Of(string table, Func<string, string>? spell = null) =>
        this with { Table = table, Column = Column is null || spell is null ? Column : spell(Column), LastColumn = LastColumn is null || spell is null ? LastColumn : spell(LastColumn) };

    /// <summary>
    /// As a Formula writes it. Excel writes <c>Positions[[Market Value]]</c> back as <c>Positions[Market Value]</c> and
    /// <c>Positions[[Rate'#]]</c> as <c>Positions[Rate'#]</c> (observed, verification/2026-09-27-windows-excel).
    /// </summary>
    public string Write()
    {
        var columns = ColumnsInBrackets();
        return $"{Table}[{Inside()}]";

        string Inside()
        {
            if (Rows == TableRows.ThisRow) return "@" + (Column is not null && LastColumn is null && !Column.Any(c => char.IsWhiteSpace(c) || Bracketed.Contains(c, StringComparison.Ordinal)) ? Column : columns);
            if (Rows is not { } rows) return Column is not null && LastColumn is null ? Escape(Column) : columns;
            var items = Array.Find(Specifiers, s => s.Rows == rows).Items;
            if (columns.Length == 0 && items.Length == 1) return items[0];
            return string.Join(',', items.Select(item => $"[{item}]").Concat(columns.Length == 0 ? [] : [columns]));
        }
    }

    /// <summary>
    /// As <see cref="Write"/>, with the row a Formula stands in spelled out as an <c>.xlsx</c> file holds it:
    /// <c>Sales[[#This Row],[Revenue]]</c> for <c>Sales[@Revenue]</c>.
    /// </summary>
    public string WriteInFull() =>
        Rows != TableRows.ThisRow ? Write() : Column is null ? $"{Table}[#This Row]" : $"{Table}[[#This Row],{ColumnsInBrackets()}]";

    private string ColumnsInBrackets() => Column is null ? "" : LastColumn is null ? $"[{Escape(Column)}]" : $"[{Escape(Column)}]:[{Escape(LastColumn)}]";

    /// <summary>
    /// A column's name with <c>'</c> before each of <c>[ ] # ' @</c>. An <c>@</c> is escaped too, as Excel's own form
    /// escapes it: unescaped, it begins the row the Formula stands in.
    /// </summary>
    public static string Escape(string column)
    {
        var escaped = new StringBuilder(column.Length + 2);
        foreach (var c in column)
        {
            if (c is '[' or ']' or '#' or '\'' or '@') escaped.Append('\'');
            escaped.Append(c);
        }
        return escaped.ToString();
    }

    /// <summary>
    /// Reads the brackets that open at <paramref name="open"/>, after <paramref name="table"/> (empty for none), with
    /// <c>'</c> escaping the next character; <paramref name="after"/> is where they end.
    /// </summary>
    /// <exception cref="FormulaSyntaxException">They are not a form ExSheet reads.</exception>
    public static StructuredReference Read(string formula, int open, string table, out int after)
    {
        var reader = new Reader(formula, open);
        var read = reader.Read(table);
        after = reader.Position;
        return read;
    }

    /// <summary>The rows a list of specifiers names together, in either order and case; <see langword="null"/> for one Excel does not take.</summary>
    private static TableRows? RowsOf(List<string> items)
    {
        foreach (var (rows, wanted) in Specifiers)
        {
            if (wanted.Length == items.Count && wanted.All(w => items.Contains(w, StringComparer.OrdinalIgnoreCase))) return rows;
        }
        return null;
    }

    private sealed class Reader(string formula, int open)
    {
        private int _at = open + 1;

        public int Position => _at;

        private char Current => _at < formula.Length ? formula[_at] : throw new FormulaSyntaxException(formula, open, Unclosed);

        public StructuredReference Read(string table)
        {
            var inside = _at;
            SkipSpace();
            switch (Current)
            {
                case ']':
                    if (table.Length == 0) throw new FormulaSyntaxException(formula, open, "the structured reference names no column.");
                    _at++;
                    return new StructuredReference(table, null, null, null);
                case '@':
                    _at++;
                    SkipSpace();
                    if (Current == ']')
                    {
                        _at++;
                        return new StructuredReference(table, TableRows.ThisRow, null, null);
                    }
                    var (first, last) = Current == '[' ? Columns() : (Name(), null);
                    SkipSpace();
                    Close();
                    return new StructuredReference(table, TableRows.ThisRow, first, last);
                case '#':
                    var start = _at;
                    var rows = RowsOf([Specifier()]) ?? throw new FormulaSyntaxException(formula, start, Unread);
                    _at++;
                    return new StructuredReference(table, rows, null, null);
                case '[':
                    return Items(table);
                default:
                    _at = inside;
                    var column = Name();
                    _at++;
                    return new StructuredReference(table, null, column, null);
            }
        }

        private StructuredReference Items(string table)
        {
            var items = new List<string>();
            while (true)
            {
                var start = _at;
                if (Current != '[')
                {
                    // [[#This Row],Revenue]: a column without brackets of its own, as files other programs write hold it.
                    var column = Name();
                    Close();
                    return new StructuredReference(table, RowsOf(items), column, null);
                }
                _at++;
                if (Current == '#')
                {
                    items.Add(Specifier());
                    _at++;
                    if (RowsOf(items) is not { } rows) throw new FormulaSyntaxException(formula, start, Unread);
                    SkipSpace();
                    if (Current == ',')
                    {
                        _at++;
                        SkipSpace();
                        continue;
                    }
                    Close();
                    return new StructuredReference(table, rows, null, null);
                }
                _at = start;
                var (first, last) = Columns();
                SkipSpace();
                Close();
                return new StructuredReference(table, items.Count == 0 ? null : RowsOf(items), first, last);
            }
        }

        private void SkipSpace()
        {
            while (Lexer.IsFormulaWhitespace(Current)) _at++;
        }

        private void Close()
        {
            if (Current != ']') throw new FormulaSyntaxException(formula, _at, Unread);
            _at++;
        }

        /// <summary>A column's name up to the <c>]</c> that closes it, which is left to read.</summary>
        private string Name()
        {
            var column = new StringBuilder();
            while (Current is var c && (c != ']' || IsEscape(c)))
            {
                if (IsEscape(c))
                {
                    column.Append(formula[_at + 1]);
                    _at += 2;
                    continue;
                }
                if (c is '[' or '#' or '@') throw new FormulaSyntaxException(formula, _at, Unread);
                column.Append(c);
                _at++;
            }
            return column.Length > 0 ? column.ToString() : throw new FormulaSyntaxException(formula, open, "the structured reference names no column.");
        }

        private bool IsEscape(char c) => c == '\'' && _at + 1 < formula.Length;

        private string Specifier()
        {
            var start = _at;
            while (Current != ']') _at++;
            return formula[start.._at].TrimEnd();
        }

        /// <summary><c>[Column]</c> or <c>[Column]:[Column]</c>, at its <c>[</c>.</summary>
        private (string First, string? Last) Columns()
        {
            _at++;
            var first = Name();
            Close();
            if (Current != ':') return (first, null);
            _at++;
            if (Current != '[') throw new FormulaSyntaxException(formula, _at, Unread);
            _at++;
            var last = Name();
            Close();
            return (first, string.Equals(first, last, StringComparison.OrdinalIgnoreCase) ? null : last);
        }
    }
}
