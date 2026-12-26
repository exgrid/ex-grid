using System.Globalization;
using ExGrid.Data.Csv;

namespace ExGrid.Data.JsonTables;

/// <summary>
/// A <see cref="JsonTableSchema"/> checked before any byte is read (ADR-1007). One that contradicts itself is the
/// Consumer's mistake, not the file's, so it is refused with an <see cref="ArgumentException"/> rather than a
/// <see cref="SnapshotException"/>.
/// </summary>
internal sealed class JsonPlan
{
    private JsonPlan(JsonTableLayout layout, JsonTableColumn[] columns, DateFormat[][] dateFormats, string? recordKey)
    {
        Layout = layout;
        Columns = columns;
        DateFormats = dateFormats;
        RecordKey = recordKey;
    }

    public JsonTableLayout Layout { get; }

    public JsonTableColumn[] Columns { get; }

    /// <summary>Each column's date formats; empty for one that is no Date, or is read from numbers.</summary>
    public DateFormat[][] DateFormats { get; }

    public string? RecordKey { get; }

    /// <summary>Checks <paramref name="schema"/> and copies what it declares, so that a list changed while the file is
    /// read changes nothing.</summary>
    /// <exception cref="ArgumentException">The Schema contradicts itself.</exception>
    public static JsonPlan Of(JsonTableSchema schema)
    {
        if (schema.Columns is null || schema.Columns.Count == 0)
            throw Wrong("A Schema declares at least one column.");
        if (!Enum.IsDefined(schema.Layout))
            throw Wrong($"The layout {(int)schema.Layout} is not one a JSON file is read in: Rows, Lines or Columns.");
        var columns = schema.Columns.ToArray();
        var formats = new DateFormat[columns.Length][];
        var names = new HashSet<string>(StringComparer.Ordinal);
        var members = new Dictionary<string, string>(StringComparer.Ordinal);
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
            if (!members.TryAdd(column.MatchedMember, name))
                throw Wrong($"Columns '{members[column.MatchedMember]}' and '{name}' both read the member '{column.MatchedMember}'.");
            if (column.Kind != SnapshotKind.Date && (column.Epoch is not null || column.DateFormats is not null))
                throw Wrong($"Column '{name}' declares how a date is written, and is {column.Kind}.");
            if (column.Epoch is { } epoch && !Enum.IsDefined(epoch))
                throw Wrong($"Column '{name}' counts its dates in {(int)epoch}, which is none of Seconds, Milliseconds, Microseconds and Nanoseconds.");
            if (column.Epoch is not null && column.DateFormats is not null)
                throw Wrong($"Column '{name}' reads its dates as numbers and as text; declare its Epoch or its DateFormats.");
            formats[i] = [];
            if (column.Kind == SnapshotKind.Date && column.Epoch is null)
            {
                CsvPlan.CheckDate(name, column.DateFormats, CultureInfo.InvariantCulture);
                formats[i] = [.. (column.DateFormats ?? JsonTableColumn.IsoDateFormats).Select(format => new DateFormat(format, CultureInfo.InvariantCulture))];
            }
        }
        if (schema.RecordKey is { } keyName)
        {
            var key = Array.Find(columns, c => c.Name == keyName)
                ?? throw Wrong($"The Record Key names '{keyName}', which is not a declared column.");
            if (key.Kind is not (SnapshotKind.Text or SnapshotKind.Integer))
                throw Wrong($"Only a Text or an Integer column can be the Record Key; '{keyName}' is {key.Kind}.");
        }
        return new JsonPlan(schema.Layout, columns, formats, schema.RecordKey);
    }

    private static ArgumentException Wrong(string message) => new(message, "schema");
}
