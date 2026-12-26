using System.Globalization;
using ExPivot.Engine;
using Xunit;

namespace ExPivot.Chart.Tests;

/// <summary>
/// What the shared cases cannot hold of a Pivot Chart read once (ADR-0752): the question it asks, a report past its rows, a
/// click followed to the records behind it, an exact sum kept exact and a reading cancelled.
/// <c>packages/pivot-chart/test/read-chart.test.ts</c> holds the same of <c>@ex-grid/pivot-chart</c>.
/// </summary>
public class PivotChartTests
{
    private sealed record Trade(string Desk, string Side, decimal Amount);

    private static readonly PivotLayout Layout = new()
    {
        Rows = [new PivotFieldPlacement("Desk")],
        Columns = [new PivotFieldPlacement("Side")],
        Values = [new PivotValueField("Amount", PivotAggregation.Sum)],
    };

    private static readonly PivotChartOptions EnUs = new()
    {
        Settings = PivotReportSettings.From(new PivotOptions { Culture = CultureInfo.GetCultureInfo("en-US") }),
    };

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static LocalPivotReportSource Desks() => PivotReportSource.From(PivotSource.From(
        [new Trade("Rates", "Buy", 10.10m), new Trade("Rates", "Sell", -4m), new Trade("Credit", "Buy", 7m), new Trade("Rates", "Buy", 2.50m)],
        PivotFields.Of<Trade>().Text("Desk", trade => trade.Desk).Text("Side", trade => trade.Side).Number("Amount", trade => trade.Amount)));

    [Fact] // ADR-0752 §2: a chart is one Window of the whole report, under the caps and settings it is given
    public async Task A_chart_asks_for_one_Window_of_the_whole_report()
    {
        await using var inner = Desks();
        var asked = new List<PivotReportRequest>();
        await using var source = PivotReportSource.Fetch(inner.Fields, inner.Features, inner.UpdateMode, (request, ct) =>
        {
            asked.Add(request);
            return inner.WindowAsync(request, ct);
        });
        await PivotChart.ReadAsync(source, Layout, EnUs with { MaxLeaves = 50 }, Token);
        var question = Assert.Single(asked);
        Assert.Equal(new PivotReportWindow(0, 1_048_576), question.Window);
        Assert.Equal("en-US", question.Settings.CultureName);
        Assert.Equal(50, question.MaxLeaves);
        Assert.False(question.MarkChanges);
        Assert.False(question.RefreshData);
    }

    [Fact] // ADR-0752 §2: a report with more rows than a chart is read from is refused as TooManyRows
    public async Task A_report_of_more_rows_than_a_chart_is_read_from_is_refused()
    {
        await using var inner = Desks();
        await using var source = PivotReportSource.Fetch(inner.Fields, inner.Features, inner.UpdateMode, async (request, ct) =>
        {
            var update = await inner.WindowAsync(request, ct);
            return update with { Metadata = update.Metadata! with { RowCount = 1_048_577 } };
        });
        var refused = await Assert.ThrowsAsync<PivotChartException>(async () => await PivotChart.ReadAsync(source, Layout, EnUs, Token));
        Assert.Equal(PivotChartRefusal.TooManyRows, refused.Reason);
        Assert.Equal("The report has 1048577 rows, more than the 1048576 a chart is read from.", refused.Message);
        Assert.Null(refused.SourceRefusal);
    }

    [Fact] // ADR-0752 §8: a click leads back to the records behind the bar, whose figures add up to it
    public async Task A_click_leads_back_to_the_records_behind_the_bar()
    {
        await using var source = Desks();
        var chart = await PivotChart.ReadAsync(source, Layout, EnUs, Token);
        var buy = chart.Definition.Series.Single(series => series.Name == "Buy");
        var rates = chart.Definition.Axis.Labels.ToList().IndexOf("Rates");
        // The sum is the report's own decimal, with the digits it has there (ADR-0060, ADR-0251).
        Assert.Equal(12.60m, buy.Points.Single(point => point.X == rates).Y?.Value);
        var cell = chart.CellOf(buy.Id, rates);
        Assert.NotNull(cell);
        var details = await source.DetailsAsync(chart.Metadata.DetailsQuery(cell.Row, cell.ValueColumn), Token);
        Assert.Equal([10.10m, 2.50m], details.Records.Select(record => record.Values[^1]));
    }

    [Fact] // ADR-0752 §8: a series the Consumer added, or a position no row stands at, has no cell
    public async Task A_click_the_report_did_not_draw_has_no_cell()
    {
        await using var source = Desks();
        var chart = await PivotChart.ReadAsync(source, Layout, EnUs, Token);
        Assert.Null(chart.CellOf("target", 0));
        Assert.Null(chart.CellOf(chart.Definition.Series[0].Id, 0.5));
    }

    [Fact] // ADR-0752 §2: a reading cancelled throws, before asking and once asked
    public async Task A_reading_cancelled_throws()
    {
        await using var inner = Desks();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await PivotChart.ReadAsync(inner, Layout, EnUs, new CancellationToken(canceled: true)));
        using var cancellation = new CancellationTokenSource();
        await using var source = PivotReportSource.Fetch(inner.Fields, inner.Features, inner.UpdateMode, async (request, _) =>
        {
            var update = await inner.WindowAsync(request, Token);
            await cancellation.CancelAsync();
            return update;
        });
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await PivotChart.ReadAsync(source, Layout, EnUs, cancellation.Token));
    }
}
