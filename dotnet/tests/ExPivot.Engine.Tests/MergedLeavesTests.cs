using System.Globalization;
using ExGrid.Data;
using Xunit;

namespace ExPivot.Engine.Tests;

/// <summary>
/// Some leaves of an answer merged into one set of records (ADR-0762, ADR-0066): what is read of them is what the records
/// themselves give, whatever the Aggregation. The Script Core's test of the same is
/// <c>packages/pivot-engine/test/merged.test.ts</c>.
/// </summary>
public sealed class MergedLeavesTests
{
    private static readonly (double Day, decimal? Pnl)[] Records =
        [(1, 0.1m), (1, 0.2m), (2, 300.25m), (2, null), (2, -400m), (3, 7m), (3, 7m), (4, 12345678901234567890.25m)];

    private static readonly PivotSource Source = PivotSource.From(
        new BoardInput("trades", [new DataShapeColumn("day", SnapshotKind.Double), new DataShapeColumn("pnl", SnapshotKind.Decimal)]).FromJson(
            $"[{string.Join(',', Records.Select(record => FormattableString.Invariant($$"""{"day": {{record.Day}}, "pnl": {{record.Pnl?.ToString(CultureInfo.InvariantCulture) ?? "null"}}}""")))}]"));

    public static TheoryData<PivotAggregation> Aggregations => [.. Enum.GetValues<Aggregation>().Select(shared => Enum.Parse<PivotAggregation>(shared.ToString()))];

    [Theory, MemberData(nameof(Aggregations))] // ADR-0762: an Aggregation of leaves merged is the one of their records
    public async Task ADR0762_leaves_merged_are_read_as_their_records(PivotAggregation aggregation)
    {
        var query = PivotQuery.For(PivotLayout.Empty with { Rows = [new PivotFieldPlacement("day")], Values = [new PivotValueField("pnl", aggregation)] });
        var answer = await Source.AggregateAsync(query, TestContext.Current.CancellationToken);
        var shared = Enum.Parse<Aggregation>(aggregation.ToString());

        foreach (var (from, to) in new[] { (1, 2), (2, 3), (2, 2), (1, 4), (5, 9) })
        {
            var days = answer.Rows[0].Items.Select(item => double.Parse(item.Value!, CultureInfo.InvariantCulture)).ToArray();
            var leaves = Enumerable.Range(0, answer.LeafCount).Where(leaf => days[answer.Rows[0].ItemAt(leaf)] is var day && day >= from && day <= to);
            var kept = Records.Where(record => record.Day >= from && record.Day <= to).ToArray();
            var rows = new AggregateAccumulator();
            foreach (var (_, pnl) in kept)
                rows.Add(pnl);

            var total = answer.Merged(query, leaves);

            Assert.Equal(kept.Length, total.RecordCount);
            var (merged, direct) = (total.Read(0, aggregation), rows.Read(shared));
            // A variance merged of two is the one of their records but for the last bits of a double (Chan's merge, ADR-0060).
            if (merged is { IsNumber: true, Exact: null } && direct.IsNumber)
                Assert.Equal(1, merged.Number / direct.Number, 12);
            else
                Assert.Equal(direct, merged);
        }
    }

    [Fact] // ADR-0880: the two only a pivot computes are read off every value of the leaves
    public async Task ADR0880_leaves_merged_have_their_records_distinct_count_and_median()
    {
        PivotValueField[] values = [new("pnl", PivotAggregation.DistinctCount), new("pnl", PivotAggregation.Median)];
        var query = PivotQuery.For(PivotLayout.Empty with { Rows = [new PivotFieldPlacement("day")], Values = values });
        var answer = await Source.AggregateAsync(query, TestContext.Current.CancellationToken);

        var total = answer.Merged(query, Enumerable.Range(0, answer.LeafCount));

        // 0.1, 0.2, 300.25, -400, 7, 7 and the largest: six of them different, and 7 in the middle.
        Assert.Equal(6m, total.Read(0, PivotAggregation.DistinctCount).Exact);
        Assert.Equal(7m, total.Read(0, PivotAggregation.Median).Exact);
    }

    [Fact] // ADR-0066: an answer to another question is refused by name, never merged
    public async Task ADR0762_an_answer_to_another_question_is_not_merged()
    {
        var value = new PivotValueField("pnl", PivotAggregation.Sum);
        var query = PivotQuery.For(PivotLayout.Empty with { Rows = [new PivotFieldPlacement("day")], Values = [value] });
        var answer = await Source.AggregateAsync(query, TestContext.Current.CancellationToken);

        Assert.StartsWith("The answer does not answer the question:",
            Assert.Throws<InvalidOperationException>(() => answer.Merged(PivotQuery.For(PivotLayout.Empty with { Values = [value] }), [])).Message, StringComparison.Ordinal);
        Assert.Equal("The answer does not answer the question: the source refused: This layout needs more than 200,000 cells. (ADR-0066).",
            Assert.Throws<InvalidOperationException>(() => PivotAnswer.Refused(PivotSourceRefusal.TooManyLeaves(200_000)).Merged(query, [])).Message);
        Assert.Throws<ArgumentOutOfRangeException>(() => answer.Merged(query, [0]).Read(1, PivotAggregation.Sum));
        Assert.StartsWith("Max reads a part this field was not aggregated with",
            Assert.Throws<InvalidOperationException>(() => answer.Merged(query, [0]).Read(0, PivotAggregation.Max)).Message, StringComparison.Ordinal);
    }
}
