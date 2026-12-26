using System.Data;
using System.Data.Common;
using System.Globalization;
using ExPivot.Engine;

namespace ExGrid.Docs.Examples.Pivot;

/// <summary>A Pivot Field, and the SQL that reads it from one row: a column, or an expression over columns.</summary>
public sealed record SqlField(PivotField Field, string Sql);

/// <summary>A statement, and the values its <c>@p0</c>, <c>@p1</c>, … stand for.</summary>
public sealed record SqlStatement(string Text, IReadOnlyList<object> Parameters);

/// <summary>
/// ExPivot's questions as SQL, written for PostgreSQL. <paramref name="from"/> is the table, or a subquery that already
/// keeps to the rows this user may see; <paramref name="orderBy"/> orders its rows, and is unique. Both, and every
/// field's SQL, are your code's. What a question carries is only looked up (a field) or passed as a parameter (an Item),
/// so nothing a browser sends becomes SQL.
/// </summary>
public sealed class PivotSql(string from, string orderBy, IReadOnlyList<SqlField> fields)
{
    private readonly Dictionary<string, SqlField> _byName = fields.ToDictionary(field => field.Field.Name);

    public IReadOnlyList<SqlField> Fields => fields;

    /// <summary>The field of that name, or null: a question may name one this source does not have.</summary>
    public SqlField? Find(string name) => _byName.GetValueOrDefault(name);

    /// <summary>The Leaf Aggregates: one group per combination of the Items the layout's Rows and Columns place.</summary>
    public SqlStatement Aggregate(PivotQuery query)
    {
        var parameters = new List<object>();
        var axis = query.Rows.Concat(query.Columns).Select(placed => _byName[placed.Field]).ToArray();
        var select = axis.Select(Label).Append("count(*)").Concat(query.Values.SelectMany(Figures));
        var text = $"SELECT {string.Join(", ", select)}\nFROM {from}"
            + Where(query.Placed.Select(placed => Keeping(placed, parameters)))
            // Without a field to group by, SQL answers one row even over no records, and a pivot has no leaf there.
            + (axis.Length > 0 ? $"\nGROUP BY {string.Join(", ", axis.Select(Key))}" : "\nHAVING count(*) > 0")
            // One past the cap is enough to refuse the layout by it.
            + $"\nLIMIT {query.MaxLeaves + 1L}";
        return new(text, parameters);
    }

    /// <summary>A field's Items over all the data, for Filter….</summary>
    public SqlStatement Items(SqlField field) => new($"SELECT {Label(field)}\nFROM {from}\nGROUP BY {Key(field)}\nORDER BY {Key(field)}", []);

    /// <summary>How many records are behind a cell.</summary>
    public SqlStatement DetailCount(PivotDetailsQuery query)
    {
        var parameters = new List<object>();
        return new($"SELECT count(*)\nFROM {from}{Behind(query, parameters)}", parameters);
    }

    /// <summary>One page of the records behind a cell, every field of each.</summary>
    public SqlStatement Details(PivotDetailsQuery query)
    {
        var parameters = new List<object>();
        return new($"SELECT {string.Join(", ", fields.Select(field => field.Sql))}\nFROM {from}{Behind(query, parameters)}"
            + $"\nORDER BY {orderBy}\nLIMIT {query.Count} OFFSET {query.Start}", parameters);
    }

    // A pivot tells text Items apart ignoring case, so text is grouped and compared in upper case and labelled by one of
    // its spellings. Where the column holds one spelling of each, plain Sql in both lets an index serve the query.
    private static string Key(SqlField field) => field.Field.Type == PivotFieldType.Text ? $"upper({field.Sql})" : field.Sql;

    private static string Label(SqlField field) => field.Field.Type == PivotFieldType.Text ? $"min({field.Sql})" : field.Sql;

    // An average is never asked: ExPivot makes one from a sum and a count, so its totals are exact too.
    private IEnumerable<string> Figures(PivotQueryValue value)
    {
        var field = _byName[value.Field];
        yield return $"count({field.Sql})";
        if (field.Field.Type != PivotFieldType.Number)
            yield break;
        if (value.Parts.HasFlag(PivotParts.Sum))
            yield return $"sum({field.Sql})";
        if (value.Parts.HasFlag(PivotParts.Extremes))
        {
            yield return $"min({field.Sql})";
            yield return $"max({field.Sql})";
        }
    }

    private string Behind(PivotDetailsQuery query, List<object> parameters) => Where(
        query.RowItems.Concat(query.ColumnItems).Select(step => Carrying(step, parameters))
            .Concat(query.HiddenItems.Select(placed => Keeping(placed, parameters))));

    // The records a field's Hidden Items leave in. SQL's NOT IN drops a NULL without a word, so a Blank that is not
    // hidden is kept by name; without it, its records would be missing from every total.
    private string? Keeping(PivotQueryField placed, List<object> parameters)
    {
        if (placed.HiddenItems.Count == 0)
            return null;
        var field = _byName[placed.Field];
        var values = placed.HiddenItems.Where(item => item != PivotItemKey.Blank).Select(item => Parameter(field, item, parameters)).ToArray();
        var hidesBlank = values.Length < placed.HiddenItems.Count;
        if (values.Length == 0)
            return $"{field.Sql} IS NOT NULL";
        var notIn = $"{Key(field)} NOT IN ({string.Join(", ", values)})";
        return hidesBlank ? notIn : $"({field.Sql} IS NULL OR {notIn})";
    }

    private string Carrying(PivotFieldItem step, List<object> parameters)
    {
        var field = _byName[step.Field];
        return step.Item == PivotItemKey.Blank ? $"{field.Sql} IS NULL" : $"{Key(field)} = {Parameter(field, step.Item, parameters)}";
    }

    private static string Parameter(SqlField field, PivotItemKey item, List<object> parameters)
    {
        parameters.Add(item.ToValue() ?? throw new NotSupportedException($"{field.Field.Name}: the Item {item} is no value a column holds."));
        var name = $"@p{parameters.Count - 1}";
        return field.Field.Type == PivotFieldType.Text ? $"upper({name})" : name;
    }

    private static string Where(IEnumerable<string?> conditions)
    {
        var kept = conditions.OfType<string>().ToArray();
        return kept.Length == 0 ? "" : $"\nWHERE {string.Join("\n  AND ", kept)}";
    }
}

/// <summary>
/// A Pivot Source that has the database aggregate: it sends <see cref="PivotSql"/>'s statements over a connection of
/// yours and hands the groups to ExPivot. <paramref name="version"/> is a statement answering one value that changes
/// whenever the data does; an answer carries it, and the records behind a cell are refused once it has moved on, because
/// they would no longer add up to the cell.
/// </summary>
public sealed class SqlPivotSource(Func<DbConnection> connect, PivotSql sql, string version) : PivotSource
{
    /// <summary>What it answers. ExPivot offers its users these alone.</summary>
    public static readonly PivotSourceFeatures Offered = new(
        [PivotAggregation.Sum, PivotAggregation.Count, PivotAggregation.CountNumbers, PivotAggregation.Average, PivotAggregation.Max, PivotAggregation.Min],
        canRefresh: true);

    public override IReadOnlyList<PivotField> Fields { get; } = [.. sql.Fields.Select(field => field.Field)];

    public override PivotSourceFeatures Features => Offered;

    public override async ValueTask<PivotAnswer> AggregateAsync(PivotQuery query, CancellationToken cancellationToken = default)
    {
        if (Unknown(query.Placed.Select(placed => placed.Field).Concat(query.Values.Select(value => value.Field))) is { } refusal)
            return PivotAnswer.Refused(refusal);
        // Refused, never passed over: a figure that ignored one of these would look right and be wrong.
        if (query.Groups.Count > 0 || query.Placed.Any(placed => placed.HiddenPaths.Count > 0)
            || query.Values.Any(value => (value.Parts & ~(PivotParts.Sum | PivotParts.Extremes)) != 0))
            throw new NotSupportedException("The question asks for more than this source offers.");

        return await ReadAsync(async read =>
        {
            var answer = new PivotAnswerBuilder(query, read.Version);
            var depth = query.Rows.Count + query.Columns.Count;
            var leaves = 0;
            await foreach (var row in read.RowsAsync(sql.Aggregate(query)))
            {
                if (++leaves > query.MaxLeaves)
                    return PivotAnswer.Refused(PivotSourceRefusal.TooManyLeaves(query.MaxLeaves));
                var at = depth;
                var leaf = answer.AddLeaf([.. row.Take(depth).Select(PivotItemKey.For)], Count(row[at++]));
                for (var v = 0; v < query.Values.Count; v++)
                {
                    var isNumber = sql.Find(query.Values[v].Field)!.Field.Type == PivotFieldType.Number;
                    var count = Count(row[at++]);
                    answer.SetCounts(leaf, v, count, isNumber ? count : 0);
                    if (!isNumber)
                        continue;
                    if (query.Values[v].Parts.HasFlag(PivotParts.Sum) && row[at++] is { } sum)
                        answer.SetSum(leaf, v, Number(sum));
                    // Both are read: NULL together, where the group holds no number.
                    if (query.Values[v].Parts.HasFlag(PivotParts.Extremes) && (row[at++], row[at++]) is ({ } min, { } max))
                        answer.SetExtremes(leaf, v, Number(min), Number(max));
                }
            }
            return answer.Build();
        }, cancellationToken);
    }

    public override async ValueTask<PivotItemPage> ItemsAsync(PivotItemsQuery query, CancellationToken cancellationToken = default)
    {
        if (sql.Find(query.Field) is not { } field)
            return PivotItemPage.Refused(PivotSourceRefusal.UnknownField(query.Field));
        return await ReadAsync(async read =>
        {
            if (read.Version != query.SourceVersion)
                return PivotItemPage.Refused(PivotSourceRefusal.SourceVersionNotHeld(query.SourceVersion));
            var items = new List<PivotItemKey>();
            await foreach (var row in read.RowsAsync(sql.Items(field)))
            {
                var item = PivotItemKey.For(row[0]);
                if (query.Search is not { } search || item.Value?.Contains(search, StringComparison.OrdinalIgnoreCase) == true)
                    items.Add(item);
            }
            return new PivotItemPage(read.Version, [.. items.Take(query.Max)], items.Count);
        }, cancellationToken);
    }

    public override async ValueTask<PivotDetailPage> DetailsAsync(PivotDetailsQuery query, CancellationToken cancellationToken = default)
    {
        if (Unknown(query.RowItems.Concat(query.ColumnItems).Select(step => step.Field).Concat(query.HiddenItems.Select(placed => placed.Field))) is { } refusal)
            return PivotDetailPage.Refused(refusal);
        if (query.Groups.Count > 0 || query.HiddenPaths.Count > 0)
            throw new NotSupportedException("The question asks for more than this source offers.");
        return await ReadAsync(async read =>
        {
            if (read.Version != query.SourceVersion)
                return PivotDetailPage.Refused(PivotSourceRefusal.SourceVersionNotHeld(query.SourceVersion));
            long total = 0;
            await foreach (var row in read.RowsAsync(sql.DetailCount(query)))
                total = Count(row[0]);
            var records = new List<PivotDetailRecord>();
            await foreach (var row in read.RowsAsync(sql.Details(query)))
                records.Add(new PivotDetailRecord(row));
            return new PivotDetailPage(read.Version, Fields, query.Start, total, records);
        }, cancellationToken);
    }

    public override ValueTask RefreshAsync(CancellationToken cancellationToken = default)
    {
        OnChanged(new PivotSourceChanged());
        return ValueTask.CompletedTask;
    }

    private PivotSourceRefusal? Unknown(IEnumerable<string> names) =>
        names.FirstOrDefault(name => sql.Find(name) is null) is { } unknown ? PivotSourceRefusal.UnknownField(unknown) : null;

    private static int Count(object? value) => Convert.ToInt32(value, CultureInfo.InvariantCulture);

    // A sum of integers or decimals stays exact; only a column of doubles answers one.
    private static PivotNumber Number(object value) => value is double or float
        ? PivotNumber.Double(Convert.ToDouble(value, CultureInfo.InvariantCulture))
        : PivotNumber.Exact(Convert.ToDecimal(value, CultureInfo.InvariantCulture));

    // One transaction reads the version and the figures from one state of the data, however it is being written.
    private async Task<T> ReadAsync<T>(Func<Read, Task<T>> answer, CancellationToken token)
    {
        await using var connection = connect();
        await connection.OpenAsync(token);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
        var at = "";
        await foreach (var row in RowsAsync(transaction, new(version, []), token))
            at = Convert.ToString(row[0], CultureInfo.InvariantCulture);
        if (string.IsNullOrEmpty(at))
            throw new InvalidOperationException("The version statement answered no version.");
        return await answer(new(at, statement => RowsAsync(transaction, statement, token)));
    }

    private sealed record Read(string Version, Func<SqlStatement, IAsyncEnumerable<object?[]>> RowsAsync);

    private static async IAsyncEnumerable<object?[]> RowsAsync(DbTransaction transaction, SqlStatement statement,
        [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken token)
    {
        await using var command = transaction.Connection!.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = statement.Text;
        for (var i = 0; i < statement.Parameters.Count; i++)
        {
            var parameter = command.CreateParameter();
            parameter.ParameterName = $"@p{i}";
            parameter.Value = statement.Parameters[i];
            command.Parameters.Add(parameter);
        }
        await using var reader = await command.ExecuteReaderAsync(token);
        while (await reader.ReadAsync(token))
        {
            var row = new object?[reader.FieldCount];
            for (var i = 0; i < row.Length; i++)
                row[i] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            yield return row;
        }
    }
}
