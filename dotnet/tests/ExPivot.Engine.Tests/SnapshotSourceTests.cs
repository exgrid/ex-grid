using System.Globalization;
using ExGrid.Data;
using ExPivot.Engine;
using Xunit;
using static ExPivot.Engine.Tests.Pivot;
using static ExPivot.Engine.Tests.Sources;

namespace ExPivot.Engine.Tests;

/// <summary>
/// The bundled source over a Snapshot (ADR-0064/0066): numbers and money across slices of different
/// scales (PV-3, PV-4), a DateTime's Kind, what a question allocates, and the same answers as the
/// records' source over the same data (PV-22). Its fields, the Items of each column's kind and every
/// Aggregation read from typed columns are held on both engines by the shared cases
/// (<c>tests/cases/pivot/source-snapshot.json</c>).
/// </summary>
public class SnapshotSourceTests
{
    internal sealed record Row(string? Text, decimal? Money, double? Measure, long? Count, DateTime? When, bool? Flag);

    private static SnapshotBuilder<Row> Columns() => new SnapshotBuilder<Row>()
        .Text("Text", r => r.Text, caption: "Label")
        .Decimal("Money", r => r.Money)
        .Double("Measure", r => r.Measure)
        .Integer("Count", r => r.Count)
        .Date("When", r => r.When)
        .Boolean("Flag", r => r.Flag);

    private static Snapshot Rows(params Row[] rows) => Columns().Build(rows);

    /// <summary>The report <paramref name="layout"/> makes from <paramref name="source"/>'s answer.</summary>
    internal static async Task<PivotReport> ReportOf(PivotSource source, PivotLayout layout, PivotOptions? options = null)
    {
        var query = PivotQuery.For(layout);
        var answer = await source.AggregateAsync(query, Ct);
        Assert.False(answer.IsRefused, answer.Refusal?.Message);
        return PivotEngine.Report(PivotEngine.Cube(query, answer, source.Fields), layout, options ?? EnUs);
    }

    private static string[] Labels(PivotReport report)
        => report.Rows.Where(r => r.Role != PivotRowRole.GrandTotal).Select(r => r.Labels[0].Text!).ToArray();

    [Fact] // ADR-0060/0064 (PV-3): a number is its value — in every slice, whatever scale it holds it at, and as a Hidden Item's key
    public async Task A_number_is_its_value_in_every_slice()
    {
        var fields = PivotFields.Of<Row>().Number("Money", r => r.Money).Number("Measure", r => r.Measure).Number("Count", r => r.Count).Key("Text", r => r.Text);
        var source = PivotSource.From([new Row("a", 1.5m, 1.5, 1, null, null), new Row("b", 2m, 2, 2, null, null)], fields);
        // A batch's slice holds its values at a scale of its own: four places here.
        source.Apply(fields.Batch(added: [new Row("c", 1.50m, 1.5, 1, null, null), new Row("d", 0.0001m, 0.0001, 3, null, null)]));

        foreach (var field in new[] { "Money", "Measure" })
        {
            var report = await ReportOf(source, new PivotLayout { Rows = [P(field)], Values = [Value(field, PivotAggregation.Count)] });
            Assert.Equal(["i 0.0001 || 1", "i 1.5 || 2", "i 2 || 1", "t Grand Total || 4"], Lines(report));
            var hidden = await ReportOf(source, new PivotLayout { Rows = [P(field) with { HiddenItems = [PivotItemKey.Number(1.5)] }], Values = [Value(field, PivotAggregation.Count)] });
            Assert.Equal(["i 0.0001 || 1", "i 2 || 1", "t Grand Total || 2"], Lines(hidden));
        }
        // An Integer 1, a Decimal 1.0 and a Double 1 are one Item: the same key in every kind.
        var answer = await source.AggregateAsync(new PivotQuery(rows: [F("Count")]), Ct);
        Assert.Contains(PivotItemKey.For(1.0m), answer.Rows[0].Items);
        Assert.Contains(PivotItemKey.For(1.0), answer.Rows[0].Items);
    }

    [Fact] // ADR-0060/0064 (PV-3): a date is its clock value: the Kind of a DateTime is ignored
    public async Task A_date_is_its_clock_value()
    {
        var source = PivotSource.From(Rows(
            new("a", 1m, null, null, new DateTime(2026, 1, 2, 0, 0, 0, DateTimeKind.Utc), null),
            new("b", 2m, null, null, new DateTime(2026, 1, 2, 0, 0, 0, DateTimeKind.Local), null),
            new("c", 4m, null, null, new DateTime(2026, 1, 2, 13, 45, 0), null)));

        var report = await ReportOf(source, new PivotLayout { Rows = [P("When")], Values = [Sum("Money")] });

        Assert.Equal(["1/2/2026", new DateTime(2026, 1, 2, 13, 45, 0).ToString("G", EnUs.Culture)], Labels(report));
        Assert.Equal("3", Cell(report, 0, 0));
    }

    [Fact] // ADR-0060/0064 (PV-4): Integer and Decimal are summed exactly across slices held at different scales, and as decimals where 64 bits cannot hold them
    public async Task Money_is_summed_exactly_across_slices_of_different_scales()
    {
        var fields = PivotFields.Of<Row>().Text("Text", r => r.Text).Number("Money", r => r.Money).Number("Count", r => r.Count).Key("Text");
        Row[] start = [new("a", 0.10m, null, long.MaxValue, null, null), new("b", 0.20m, null, long.MaxValue, null, null)];
        var source = PivotSource.From(start, fields);
        var held = new List<Row>(start);
        // One batch at four places, one at six, one past 64 bits at its scale, one negative.
        Row[][] batches =
        [
            [new("c", 0.0001m, null, 3, null, null)],
            [new("d", 1234.567891m, null, -7, null, null)],
            [new("e", 12345678901.123456789m, null, long.MinValue, null, null)],
            [new("f", -0.3m, null, 0, null, null)],
        ];
        foreach (var batch in batches)
        {
            source.Apply(fields.Batch(added: batch));
            held.AddRange(batch);
        }

        var answer = await source.AggregateAsync(new PivotQuery(values: [V("Money"), V("Count")]), Ct);

        Assert.Equal(PivotNumber.Exact(held.Sum(r => r.Money!.Value)), answer.Values[0].SumAt(0));
        Assert.Equal(PivotNumber.Exact(held.Aggregate(0m, (sum, r) => sum + r.Count!.Value)), answer.Values[1].SumAt(0));
        Assert.Equal(PivotNumber.Exact(-0.3m), answer.Values[0].MinAt(0));
        Assert.Equal(PivotNumber.Exact(12345678901.123456789m), answer.Values[0].MaxAt(0));
        Assert.Equal(PivotNumber.Exact(long.MinValue), answer.Values[1].MinAt(0));
        // 0.1 + 0.2 in decimal is 0.3; held as a value, without the scale it was summed at.
        var tenths = await PivotSource.From(start, fields).AggregateAsync(new PivotQuery(values: [V("Money", PivotParts.Sum)]), Ct);
        Assert.Equal("0.3", tenths.Values[0].SumAt(0).ExactValue.ToString(CultureInfo.InvariantCulture));
        Assert.Equal(PivotNumber.Exact(0.3m), tenths.Values[0].SumAt(0));
    }

    [Fact] // ADR-0060/0066 (PV-4): over typed columns, every Aggregation at every cell, subtotal and grand total is the Aggregation of its own records
    public async Task Every_aggregation_over_typed_columns_is_the_aggregation_of_its_records()
    {
        var fields = PivotFields.Of<Row>()
            .Key("Key", r => r.Text)
            .Text("Group", r => r.Text![..1])
            .Number("Money", r => r.Money)
            .Number("Measure", r => r.Measure)
            .Number("Count", r => r.Count)
            .Boolean("Flag", r => r.Flag);
        var random = new Random(4);
        var held = new List<Row>();
        Row Make(int i) => new(
            "ABC"[random.Next(3)] + i.ToString(CultureInfo.InvariantCulture),
            random.Next(8) == 0 ? null : random.Next(-100_000, 100_000) / 100m,
            random.Next(8) == 0 ? null : random.Next(30) == 0 ? double.NaN : Math.Round(random.NextDouble() * 10, 3),
            random.Next(8) == 0 ? null : random.Next(-50, 50),
            null,
            random.Next(5) == 0 ? null : random.Next(2) == 0);
        held.AddRange(Enumerable.Range(0, 200).Select(Make));
        var source = PivotSource.From(held, fields);
        // A batch at four places, so the Decimal column's slices are held at two scales.
        Row[] added = [.. Enumerable.Range(200, 40).Select(i => Make(i) with { Money = random.Next(-100_000, 100_000) / 10_000m })];
        source.Apply(fields.Batch(added: added, removedKeys: [held[3].Text!, held[7].Text!]));
        held.AddRange(added);
        held.RemoveAll(r => r.Text == held[3].Text || r.Text == held[7].Text);

        var aggregations = Enum.GetValues<PivotAggregation>();
        var layout = new PivotLayout
        {
            Rows = [P("Group")],
            Columns = [P("Flag")],
            Values = [.. new[] { "Money", "Count", "Measure" }.SelectMany(field => aggregations.Select(a => Value(field, a)))],
        };
        var report = await ReportOf(source, layout);
        var cells = 0;
        foreach (var row in report.Rows.Where(r => r.CarriesValues))
        {
            for (var column = 0; column < report.ValueColumns.Count; column++)
            {
                var path = report.RowPath(row).Concat(report.ColumnPath(column)).ToArray();
                var records = held.Where(r => path.All(step => step.Field == "Group"
                    ? PivotItemKey.For(r.Text![..1]).Equals(step.Item)
                    : PivotItemKey.For(r.Flag).Equals(step.Item))).ToArray();
                var value = layout.Values[report.ValueFieldAt(row, column)];
                object? Read(Row r) => value.Field switch { "Money" => r.Money, "Count" => r.Count, _ => r.Measure };
                var expected = Expected(records.Select(Read).Where(v => v is not null).ToArray(), records.Length, value.Aggregation);
                var actual = report.ValueAt(row, column);
                var where = $"{value.Aggregation} of {value.Field} at [{string.Join(", ", path.Select(p => p.Item))}]";
                switch (expected)
                {
                    case null:
                        Assert.True(actual is null, $"{where}: empty, not {actual}");
                        break;
                    case string error:
                        Assert.True(actual?.Error == error, $"{where}: {error}, not {actual}");
                        break;
                    case decimal exact:
                        Assert.True(actual?.Exact == exact, $"{where}: exactly {exact}, not {actual}");
                        break;
                    case double number:
                        Assert.True(actual is { Exact: null, IsError: false }, $"{where}: a double, not {actual}");
                        Assert.Equal(number, actual!.Number, Math.Max(1, Math.Abs(number)) * 1e-9);
                        break;
                }
                cells++;
            }
        }
        Assert.True(cells > 33 * 9, $"{cells} cells checked");
    }

    // ADR-0060's table over one cell's values of one typed column — decimals and longs exact,
    // doubles not — and the cell's record count: null for an empty cell, a string for an error.
    private static object? Expected(object?[] values, int records, PivotAggregation aggregation)
    {
        if (records == 0 || values.Length == 0)
            return null;
        if (aggregation == PivotAggregation.Count || aggregation == PivotAggregation.CountNumbers)
            return (decimal)values.Length;
        if (aggregation == PivotAggregation.DistinctCount)
            return (decimal)values.Select(v => PivotItemKey.For(v)).Distinct().Count();
        if (values.Any(v => v is double d && !double.IsFinite(d)))
            return "#NUM!";
        var exact = values.All(v => v is decimal or long);
        var doubles = values.Select(Convert.ToDouble).ToArray();
        var sum = exact ? values.Sum(Convert.ToDecimal) : 0m;
        var n = doubles.Length;
        var mean = doubles.Average();
        var m2 = doubles.Sum(x => (x - mean) * (x - mean));
        object result = aggregation switch
        {
            PivotAggregation.Sum => exact ? sum : doubles.Sum(),
            PivotAggregation.Average => exact ? sum / n : doubles.Sum() / n,
            PivotAggregation.Max => exact ? values.Max(Convert.ToDecimal) : doubles.Max(),
            PivotAggregation.Min => exact ? values.Min(Convert.ToDecimal) : doubles.Min(),
            PivotAggregation.Product => doubles.Aggregate(1.0, (product, x) => product * x),
            PivotAggregation.Var => n < 2 ? "#DIV/0!" : m2 / (n - 1),
            PivotAggregation.StdDev => n < 2 ? "#DIV/0!" : Math.Sqrt(m2 / (n - 1)),
            PivotAggregation.Varp => m2 / n,
            PivotAggregation.Median => LeafAggregateTests.Middle(values, exact),
            PivotAggregation.StdDevp => Math.Sqrt(m2 / n),
            _ => throw new ArgumentOutOfRangeException(nameof(aggregation)),
        };
        // An overflow in double is #NUM! (ADR-0060).
        return result is double d && !double.IsFinite(d) ? "#NUM!" : result;
    }

    [Fact] // ADR-0064/0066 (PV-4): a question over typed columns boxes no value — what it allocates does not grow with the rows
    public async Task A_question_over_columns_boxes_nothing()
    {
        static Row Make(int i) => new("R" + (i % 4).ToString(CultureInfo.InvariantCulture), i / 100m, i * 0.5, i, new DateTime(2026, 1, 1).AddDays(i % 7), i % 2 == 0);
        var small = Rows([.. Enumerable.Range(0, 100_000).Select(Make)]);
        var large = Rows([.. Enumerable.Range(0, 200_000).Select(Make)]);
        var query = new PivotQuery(rows: [F("Text")], columns: [F("When"), F("Flag")], values: [V("Money"), V("Measure"), V("Count")]);
        var slicing = new PivotSlicing { Budget = TimeSpan.FromDays(1) };

        long Allocated(Snapshot snapshot)
        {
            var source = PivotSource.From(snapshot, slicing: slicing);
            var before = GC.GetAllocatedBytesForCurrentThread();
            var answer = source.AggregateAsync(query, Ct);
            Assert.True(answer.IsCompletedSuccessfully, "a question that never yields completes on the calling thread");
            var allocated = GC.GetAllocatedBytesForCurrentThread() - before;
            Assert.Equal(28, answer.Result.LeafCount);
            return allocated;
        }

        Allocated(small); // warm
        var grown = Allocated(large) - Allocated(small);

        // A box is 24 bytes: a hundred thousand more rows boxed would be 2.4 MB a column.
        Assert.True(grown < 64 * 1024, $"a hundred thousand more rows allocated {grown:N0} bytes more");
    }

    [Fact] // ADR-0066 (PV-22): the typed declarations and the untyped accessors answer alike over the same records
    public async Task Typed_and_untyped_declarations_answer_alike()
    {
        var typed = PivotFields.Of<Sale>()
            .Text("Region", s => s.Region)
            .Text("Product", s => s.Product)
            .Date("Date", s => s.Date)
            .Number("Amount", s => s.Amount)
            .Number("Quantity", s => s.Quantity)
            .Boolean("Online", s => s.Online);
        var fromTyped = PivotSource.From(Sales, typed);
        var fromAccessors = PivotSource.From(Sales, Fields);

        foreach (var query in new[]
                 {
                     new PivotQuery(rows: [F("Region"), F("Product")], columns: [F("Online")], values: [V("Amount"), V("Quantity")]),
                     new PivotQuery(rows: [F("Date")], filters: [F("Region", PivotItemKey.Text("east"))], values: [V("Amount", PivotParts.Sum)]),
                     new PivotQuery(columns: [F("Quantity")], values: [V("Online"), V("Date")]),
                 })
        {
            SameAnswer(await fromAccessors.AggregateAsync(query, Ct), await fromTyped.AggregateAsync(query, Ct), sameVersion: false);
        }
    }

    [Fact] // ADR-0066 (PV-22): a source answering through Fetch from the same Snapshot gives the same Leaf Aggregates, Items and Details, after batches too
    public async Task Fetch_over_a_snapshot_answers_as_from_does()
    {
        var fields = LiveDataTests.Declarations();
        var reference = PivotSource.From(
        [
            LiveDataTests.Row(1, "Rates", 1.25m), LiveDataTests.Row(2, "RATES", -3m) with { Risk = double.NaN },
            LiveDataTests.Row(3, null, null) with { Date = null }, LiveDataTests.Row(4, "Credit", 0.0001m) with { Book = "ny-2", Live = false },
        ], fields);
        var fetched = OverJson(reference);
        PivotQuery[] questions =
        [
            new(rows: [F("Desk")], columns: [F("Month")], values: [V("Amount"), V("Risk"), V("Quantity", PivotParts.Sum)]),
            new(rows: [F("Book", PivotItemKey.Text("LDN-1"))], filters: [F("Live", PivotItemKey.Blank)], values: [V("Desk", PivotParts.Counts), V("Date", PivotParts.Counts)]),
            new(columns: [F("Risk")], values: [V("Amount", PivotParts.Sum | PivotParts.Extremes)]),
        ];

        foreach (var batch in new[]
                 {
                     fields.Batch(),
                     fields.Batch(added: [LiveDataTests.Row(5, "fx", 12.5m)], changed: [LiveDataTests.Row(2, "Rates", 2m)], removedKeys: [3L]),
                 })
        {
            reference.Apply(batch);
            foreach (var query in questions)
            {
                var expected = await reference.AggregateAsync(query, Ct);
                SameAnswer(expected, await fetched.AggregateAsync(query, Ct));
                foreach (var field in query.Placed.Select(f => f.Field))
                    SameItems(await reference.ItemsAsync(new PivotItemsQuery(field, expected.SourceVersion), Ct), await fetched.ItemsAsync(new PivotItemsQuery(field, expected.SourceVersion), Ct));
                var layout = new PivotLayout
                {
                    Rows = [.. query.Rows.Select(f => new PivotFieldPlacement(f.Field) { HiddenItems = f.HiddenItems })],
                    Columns = [.. query.Columns.Select(f => new PivotFieldPlacement(f.Field) { HiddenItems = f.HiddenItems })],
                    Filters = [.. query.Filters.Select(f => new PivotFieldPlacement(f.Field) { HiddenItems = f.HiddenItems })],
                    Values = [.. query.Values.Select(v => Value(v.Field, PivotAggregation.Count))],
                };
                var report = PivotEngine.Report(PivotEngine.Cube(PivotQuery.For(layout), await reference.AggregateAsync(PivotQuery.For(layout), Ct), reference.Fields), layout, EnUs);
                foreach (var row in report.Rows)
                {
                    for (var column = -1; column < report.ValueColumns.Count; column++)
                    {
                        var details = report.DetailsQuery(row, column);
                        SameDetails(await reference.DetailsAsync(details, Ct), await fetched.DetailsAsync(details, Ct));
                    }
                }
            }
        }
    }

    [Fact] // ADR-0066 (PV-27): over a Snapshot, a question works in slices and stops at the next slice when cancelled
    public async Task A_snapshot_question_works_in_slices_and_stops_when_cancelled()
    {
        var snapshot = Rows([.. Enumerable.Range(0, 10).Select(i => new Row("R" + (i % 3).ToString(CultureInfo.InvariantCulture), i, null, null, null, null))]);
        var yields = 0;
        long read = 0;
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        var source = PivotSource.From(snapshot, slicing: new PivotSlicing
        {
            Budget = TimeSpan.Zero,
            RecordsPerCheck = 3,
            Yield = _ =>
            {
                if (++yields == 2)
                    cancellation.Cancel();
                return ValueTask.CompletedTask;
            },
            RowsRead = rows => read += rows,
        });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => source.AggregateAsync(new PivotQuery(rows: [F("Text")]), cancellation.Token).AsTask());

        // Two slices of three rows, and not one more.
        Assert.Equal(6, read);
    }
}
