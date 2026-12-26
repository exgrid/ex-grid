using System.Globalization;
using ExGrid.Docs.Examples.Pivot;
using ExPivot.Engine;
using Microsoft.Data.Sqlite;
using Xunit;

namespace ExGrid.DemoApi.Tests;

/// <summary>
/// The Docs Site's sample of a database that aggregates (<c>Examples/Pivot/SqlPivotSource.cs</c>), run as it is shown and
/// held to <c>PivotSource.From</c> over the same records. The sample is PostgreSQL's; SQLite takes the same statements,
/// so it is run here with SQLite's own date expressions and its money in whole cents, SQLite having no exact decimal.
/// </summary>
public sealed class SqlPivotExampleTests
{
    [Fact] // ADR-0066: a database's Leaf Aggregates, Items and records are the engine's own over the same records
    public async Task ADR0066_the_Docs_Sites_SQL_source_answers_as_the_engine_does()
    {
        var token = TestContext.Current.CancellationToken;
        const string memory = "Data Source=sql-pivot-example;Mode=Memory;Cache=Shared";
        await using var held = new SqliteConnection(memory);
        await held.OpenAsync(token);
        var records = SqlPivotRecords.Sample(3_000);
        TradeDatabase.Execute(held, null, "CREATE TABLE sales (id INTEGER PRIMARY KEY, region TEXT, channel TEXT, sold_on TEXT, units INTEGER, revenue INTEGER)");
        TradeDatabase.Execute(held, null, "CREATE TABLE sales_version (version INTEGER)");
        TradeDatabase.Execute(held, null, "INSERT INTO sales_version VALUES (7)");
        await using (var writing = held.BeginTransaction())
        {
            foreach (var record in records)
            {
                using var insert = held.CreateCommand();
                insert.Transaction = writing;
                insert.CommandText = "INSERT INTO sales VALUES ($id, $region, $channel, $sold, $units, $revenue)";
                insert.Parameters.AddWithValue("$id", record.Id);
                insert.Parameters.AddWithValue("$region", (object?)record.Region ?? DBNull.Value);
                insert.Parameters.AddWithValue("$channel", (object?)record.Channel ?? DBNull.Value);
                insert.Parameters.AddWithValue("$sold", record.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
                insert.Parameters.AddWithValue("$units", (object?)record.Units ?? DBNull.Value);
                insert.Parameters.AddWithValue("$revenue", (object?)(long?)(record.Revenue * 100) ?? DBNull.Value);
                insert.ExecuteNonQuery();
            }
            await writing.CommitAsync(token);
        }
        var sql = new PivotSql("sales", "id",
        [
            new(new("Region", PivotFieldType.Text), "region"),
            new(new("Channel", PivotFieldType.Text), "channel"),
            new(new("Year", PivotFieldType.Number), "CAST(strftime('%Y', sold_on) AS INTEGER)"),
            new(new("Units", PivotFieldType.Number), "units"),
            new(new("Revenue", PivotFieldType.Number), "revenue"),
        ]);
        await SqlPivotRecords.Agree(new SqlPivotSource(() => new SqliteConnection(memory), sql, "SELECT version FROM sales_version"),
            [.. records.Select(record => record with { Revenue = record.Revenue * 100 })], questions: 400);
    }
}

/// <summary>A record the sample's SQL is held over, with Blanks, empty text and Items in two spellings.</summary>
internal sealed record SqlPivotRecord(long Id, string? Region, string? Channel, DateOnly Date, int? Units, decimal? Revenue);

internal static class SqlPivotRecords
{
    private static readonly string?[] Regions = ["Europe", "EUROPE", "Asia Pacific", "O'Hare", "", null];
    private static readonly string?[] Channels = ["Online", "online", "Retail", "50%", null];

    public static SqlPivotRecord[] Sample(int count)
    {
        var random = new Random(20261225);
        return [.. Enumerable.Range(1, count).Select(id => new SqlPivotRecord(
            id,
            Regions[random.Next(Regions.Length)],
            Channels[random.Next(Channels.Length)],
            new DateOnly(2024, 1, 1).AddDays(random.Next(1_000)),
            random.Next(8) == 0 ? null : random.Next(-20, 100),
            random.Next(8) == 0 ? null : random.Next(-1_000_000, 90_000_000) / 100m))];
    }

    private static readonly IReadOnlyDictionary<string, Func<SqlPivotRecord, object?>> Accessors = new Dictionary<string, Func<SqlPivotRecord, object?>>
    {
        ["Region"] = r => r.Region,
        ["Channel"] = r => r.Channel,
        ["Year"] = r => r.Date.Year,
        ["Quarter"] = r => (r.Date.Month + 2) / 3,
        ["Date"] = r => r.Date,
        ["Units"] = r => r.Units,
        ["Revenue"] = r => r.Revenue,
    };

    /// <summary>Asks <paramref name="sql"/> and the engine over <paramref name="records"/> the same seeded questions.</summary>
    public static async Task Agree(PivotSource sql, IReadOnlyList<SqlPivotRecord> records, int questions)
    {
        var token = TestContext.Current.CancellationToken;
        var engine = PivotSource.From(records, sql.Fields.Select(f => new PivotField<SqlPivotRecord>(f.Name, f.Type, Accessors[f.Name], f.Caption, f.Format)).ToArray());
        var version = (await sql.AggregateAsync(new PivotQuery(), token)).SourceVersion;
        var engineVersion = (await engine.AggregateAsync(new PivotQuery(), token)).SourceVersion;
        var items = new Dictionary<string, IReadOnlyList<PivotItemKey>>();
        foreach (var field in sql.Fields)
        {
            var theirs = await engine.ItemsAsync(new(field.Name, engineVersion), token);
            var ours = await sql.ItemsAsync(new(field.Name, version), token);
            Assert.Equal(theirs.Total, ours.Total);
            Assert.Equal(theirs.Items.ToHashSet(), ours.Items.ToHashSet());
            var searched = await sql.ItemsAsync(new(field.Name, version, search: "O", max: 1), token);
            Assert.Equal((await engine.ItemsAsync(new(field.Name, engineVersion, search: "O", max: 1), token)).Total, searched.Total);
            items[field.Name] = theirs.Items;
        }

        var random = new Random(1);
        PivotQueryField Placed(PivotField field) => new(field.Name,
            random.Next(2) == 0 ? [] : [.. items[field.Name].OrderBy(_ => random.Next()).Take(random.Next(1, 4))]);
        for (var asked = 0; asked < questions; asked++)
        {
            var fields = sql.Fields.OrderBy(_ => random.Next()).ToArray();
            var (rows, columns, filters) = (random.Next(3), random.Next(2), random.Next(3));
            var query = new PivotQuery(
                [.. fields.Take(rows).Select(Placed)],
                [.. fields.Skip(rows).Take(columns).Select(Placed)],
                [.. fields.Skip(rows + columns).Take(filters).Select(Placed)],
                [.. fields.Reverse().Take(random.Next(1, 4)).Select(f => new PivotQueryValue(f.Name, (PivotParts)random.Next(4)))],
                maxLeaves: random.Next(10) == 0 ? 3 : PivotQuery.DefaultMaxLeaves);
            var expected = await engine.AggregateAsync(query, token);
            var actual = await sql.AggregateAsync(query, token);
            Assert.Equal(expected.Refusal, actual.Refusal);
            if (expected.IsRefused)
                continue;
            // An Item's label is one of its spellings, and a database takes another than the first in the data.
            Assert.Equal(PivotSources.Leaves(expected).Select(Upper).Order(StringComparer.Ordinal), PivotSources.Leaves(actual).Select(Upper).Order(StringComparer.Ordinal));
            if (expected.LeafCount == 0)
                continue;

            var leaf = random.Next(expected.LeafCount);
            PivotFieldItem[] Path(IReadOnlyList<PivotAnswerAxis> axes) => [.. axes.Select(axis => new PivotFieldItem(axis.Field, axis.Items[axis.ItemAt(leaf)]))];
            PivotDetailsQuery Behind(string at) => new(at, Path(expected.Rows), Path(expected.Columns), [.. query.Placed.Where(p => p.HiddenItems.Count > 0)], start: asked % 3, count: 5);
            var records5 = await sql.DetailsAsync(Behind(version), token);
            PivotSources.SameDetails(await engine.DetailsAsync(Behind(engineVersion), token), records5);
            Assert.Equal(expected.RecordsAt(leaf), records5.Total);
        }

        Assert.Equal(PivotSourceRefusalKind.SourceVersionNotHeld, (await sql.DetailsAsync(new PivotDetailsQuery("another"), token)).Refusal?.Kind);
        Assert.Equal(PivotSourceRefusalKind.UnknownField, (await sql.AggregateAsync(new PivotQuery(rows: [new("region; DROP TABLE sales")]), token)).Refusal?.Kind);
    }

    private static string Upper(string line) => line.ToUpperInvariant();
}
