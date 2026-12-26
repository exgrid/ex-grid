namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's Schema checked before a byte is read, in the words a CSV's is (ADR-1002): a Schema that contradicts itself is
/// the Consumer's mistake, not the file's, so it is refused with an <see cref="ArgumentException"/>.
/// </summary>
internal sealed class SchemaPlan
{
    private SchemaPlan(XlsxSchema schema, XlsxSchemaColumn[] columns, IReadOnlyList<string>[] blankTexts, CellSpan? range)
    {
        Sheet = schema.Sheet;
        Table = schema.Table;
        Range = range;
        HasHeader = schema.HasHeader;
        RecordKey = schema.RecordKey;
        Columns = columns;
        BlankTexts = blankTexts;
    }

    public string? Sheet { get; }

    public string? Table { get; }

    /// <summary>The cells declared, or null for all from the first row that holds a value.</summary>
    public CellSpan? Range { get; }

    public bool HasHeader { get; }

    public string? RecordKey { get; }

    public XlsxSchemaColumn[] Columns { get; }

    /// <summary>Each column's blank texts: its own, or the Schema's.</summary>
    public IReadOnlyList<string>[] BlankTexts { get; }

    /// <summary>Checks <paramref name="schema"/> and copies what it declares, so that a list changed while the file is read changes nothing.</summary>
    /// <exception cref="ArgumentException">The Schema contradicts itself.</exception>
    public static SchemaPlan Of(XlsxSchema schema)
    {
        if (schema.Columns is null || schema.Columns.Count == 0)
            throw Wrong("A Schema declares at least one column.");
        if (schema.Table is not null)
        {
            if (schema.Sheet is not null || schema.Range is not null)
                throw Wrong($"The Schema reads the table '{schema.Table}', which says which cells it is; leave its {(schema.Sheet is not null ? "Sheet" : "Range")} out.");
            if (!schema.HasHeader)
                throw Wrong($"The Schema reads the table '{schema.Table}', which names its columns itself; leave HasHeader out.");
        }
        CellSpan? range = null;
        if (schema.Range is { } written && (range = CellSpan.Parse(written)) is null)
            throw Wrong($"The Range '{written}' is not one: write it as B3:F200, or B3 for everything right of that cell and below.");
        var schemaBlanks = Texts(schema.BlankText, "The Schema's blank texts") ?? [];

        var columns = schema.Columns.ToArray();
        var names = new HashSet<string>(StringComparer.Ordinal);
        var headers = new Dictionary<string, string>(StringComparer.Ordinal);
        var positions = new Dictionary<int, string>();
        var blankTexts = new IReadOnlyList<string>[columns.Length];
        for (var i = 0; i < columns.Length; i++)
        {
            var column = columns[i] ?? throw Wrong($"The Schema's column {i} is null.");
            if (string.IsNullOrEmpty(column.Name))
                throw Wrong($"The Schema's column {i} has no name; every column has one.");
            var name = column.Name;
            if (!names.Add(name))
                throw Wrong($"A column named '{name}' is declared twice; a column's name is unique within a Snapshot.");
            if (!Enum.IsDefined(column.Kind))
                throw Wrong($"Column '{name}' is declared with the kind {(int)column.Kind}, which a Snapshot does not hold.");
            if (column.Header is { Length: 0 })
                throw Wrong($"Column '{name}' matches an empty header; declare its Position instead.");
            if (column.Position < 0)
                throw Wrong($"Column '{name}' is declared at position {column.Position}; a position is counted from zero.");

            if ((column.Position ?? (schema.HasHeader ? null : i)) is { } at)
            {
                if (!positions.TryAdd(at, name))
                    throw Wrong($"Columns '{positions[at]}' and '{name}' are both declared at position {at}.");
                if (range is { } within && at >= within.LastColumn - within.FirstColumn + 1)
                    throw Wrong($"Column '{name}' is declared at position {at}, but the Range '{schema.Range}' has {WorksheetLoad.Columns(within.LastColumn - within.FirstColumn + 1)}.");
            }
            else if (!headers.TryAdd(column.MatchedHeader, name))
            {
                throw Wrong($"Columns '{headers[column.MatchedHeader]}' and '{name}' both match the header '{column.MatchedHeader}'.");
            }
            blankTexts[i] = Texts(column.BlankText, $"Column '{name}''s blank texts") ?? schemaBlanks;
        }

        if (schema.RecordKey is { } keyName)
        {
            var key = Array.Find(columns, c => c.Name == keyName)
                ?? throw Wrong($"The Record Key names '{keyName}', which is not a declared column.");
            if (key.Kind is not (SnapshotKind.Text or SnapshotKind.Integer))
                throw Wrong($"Only a Text or an Integer column can be the Record Key; '{keyName}' is {key.Kind}.");
        }
        return new SchemaPlan(schema, columns, blankTexts, range);
    }

    private static IReadOnlyList<string>? Texts(IReadOnlyList<string>? texts, string what)
    {
        if (texts is null)
            return null;
        var copy = texts.ToArray();
        if (Array.Exists(copy, t => t is null))
            throw Wrong($"{what} hold a null.");
        return copy;
    }

    private static ArgumentException Wrong(string message) => new(message, "schema");
}

/// <summary>The cells of a worksheet from one to another, both included, counted from zero.</summary>
internal readonly record struct CellSpan(int FirstRow, int FirstColumn, int LastRow, int LastColumn)
{
    /// <summary>A range as <c>B3:F200</c>, or, of one cell, everything right of it and below; null for text that is neither.</summary>
    public static CellSpan? Parse(string text)
    {
        var colon = text.IndexOf(':', StringComparison.Ordinal);
        if (!XlsxCellReference.TryParse(colon < 0 ? text : text.AsSpan(0, colon), out var firstRow, out var firstColumn))
            return null;
        if (colon < 0)
            return new CellSpan(firstRow, firstColumn, XlsxCellReference.MaxRows - 1, XlsxCellReference.MaxColumns - 1);
        if (!XlsxCellReference.TryParse(text.AsSpan(colon + 1), out var lastRow, out var lastColumn) || lastRow < firstRow || lastColumn < firstColumn)
            return null;
        return new CellSpan(firstRow, firstColumn, lastRow, lastColumn);
    }
}
