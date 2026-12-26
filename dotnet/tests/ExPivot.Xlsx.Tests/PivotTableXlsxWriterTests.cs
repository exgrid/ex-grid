using System.Globalization;
using ExGrid.Data.Xlsx;
using ExPivot.Engine;
using Xunit;

namespace ExPivot.Xlsx.Tests;

/// <summary>
/// What the shared cases cannot hold of a PivotTable's write (ADR-0889): records a source does not answer whole, or
/// answers under another version, a date part's column, and values Excel's calendar or its Items do not hold.
/// <c>packages/pivot-xlsx/test/write-pivot-table.test.ts</c> holds the same of <c>@ex-grid/pivot-xlsx</c>.
/// </summary>
public class PivotTableXlsxWriterTests
{
    private sealed record Sale(string Region, DateOnly Date, double Amount);

    private static readonly PivotLayout Layout = new()
    {
        Rows = [new PivotFieldPlacement("Region")],
        Values = [new PivotValueField("Amount", PivotAggregation.Sum)],
    };

    private static readonly PivotTableXlsxOptions EnUs = new()
    {
        Settings = PivotReportSettings.From(new PivotOptions { Culture = CultureInfo.GetCultureInfo("en-US") }),
    };

    private static readonly Sale[] Two = [new("East", new(2026, 1, 10), 1), new("West", new(2026, 2, 3), 2)];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static LocalPivotReportSource SourceOf(params Sale[] sales) => PivotReportSource.From(PivotSource.From(sales,
        PivotFields.Of<Sale>().Text("Region", sale => sale.Region).Date("Date", sale => sale.Date).Month("Month", of: "Date").Number("Amount", sale => sale.Amount)));

    // The source, its records answered by details.
    private static PivotReportSource Answering(PivotReportSource inner, Func<PivotDetailsQuery, CancellationToken, ValueTask<PivotDetailPage>> details)
        => PivotReportSource.Fetch(inner.Fields, inner.Features, inner.UpdateMode, inner.WindowAsync, reportItems: inner.ItemsAsync, details: details);

    private static async Task<PivotXlsxException> Refused(PivotReportSource source)
    {
        using var stream = new MemoryStream();
        var refused = await Assert.ThrowsAsync<PivotXlsxException>(async () => await PivotTableXlsxWriter.WriteAsync(source, Layout, stream, EnUs, Token));
        Assert.Equal(0, stream.Length);
        return refused;
    }

    public static TheoryData<string, string, string> NotHeld() => new()
    {
        { "East", "1900-02-28", "The value of Date in record 1 is a date before March 1900, which Excel's calendar does not hold." },
        { new string('x', 256), "2026-01-10", "Region has an Item of 256 characters, and a PivotTable tells Items apart by their first 255." },
    };

    [Theory, MemberData(nameof(NotHeld))] // ADR-0889 §4 (PV-107): what Excel does not hold is refused by name, and nothing reaches the stream
    public async Task What_Excel_does_not_hold_is_refused(string region, string date, string message)
    {
        await using var source = SourceOf(new Sale(region, DateOnly.ParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture), 1));
        var refused = await Refused(source);
        Assert.Equal((PivotXlsxRefusal.PivotTable, message), (refused.Reason, refused.Message));
    }

    [Fact] // ADR-0889 §4 (PV-107): a source with no records is refused
    public async Task No_records_are_refused()
    {
        await using var source = SourceOf();
        Assert.Equal("The source holds no records, and a PivotTable is not made of none.", (await Refused(source)).Message);
    }

    [Fact] // ADR-0889 §1 (PV-108): a source that answers fewer records than it counts, or whose data moved on, refuses the write
    public async Task Records_not_answered_whole_refuse_the_write()
    {
        await using var inner = SourceOf(Two);
        await using var fewer = Answering(inner, async (query, ct) =>
        {
            var page = await inner.DetailsAsync(query, ct);
            return new PivotDetailPage(page.SourceVersion, page.Fields, page.Start, page.Total, query.Start == 0 ? [page.Records[0]] : []);
        });
        var refused = await Refused(fewer);
        Assert.Equal((PivotXlsxRefusal.Source, "The source answered 1 of its 2 records, and a file holds all of them or none."), (refused.Reason, refused.Message));

        var asked = new List<string>();
        await using var moved = Answering(inner, (query, _) =>
        {
            asked.Add(query.SourceVersion);
            return ValueTask.FromResult(PivotDetailPage.Refused(new PivotSourceRefusal(PivotSourceRefusalKind.SourceVersionNotHeld, "The data moved on.")));
        });
        refused = await Refused(moved);
        Assert.Equal((PivotXlsxRefusal.Source, "The data moved on."), (refused.Reason, refused.Message));
        using var stream = new MemoryStream();
        Assert.Equal([(await PivotTableXlsxWriter.WriteAsync(inner, Layout, stream, EnUs, Token)).SourceVersion], asked);
    }

    [Fact] // ADR-0889 §1, §2 (PV-108): every record is written, those a filter leaves out included, a date part as its label
    public async Task Every_record_is_written()
    {
        await using var source = SourceOf(Two);
        using var stream = new MemoryStream();
        var written = await PivotTableXlsxWriter.WriteAsync(source, Layout with
        {
            Filters = [new PivotFieldPlacement("Region") { HiddenItems = [new PivotItemKey(PivotItemKind.Text, "West")] }],
            Rows = [new PivotFieldPlacement("Month")],
        }, stream, EnUs, Token);
        Assert.Equal(2, written.RecordCount);
        stream.Position = 0;
        using var reader = await XlsxReader.OpenAsync(stream, cancellationToken: Token);
        var sheet = await reader.ReadSheetAsync(1);
        Assert.Equal(["Region", "Date", "Month", "Amount", "East", "46032", "Jan", "1", "West", "46056", "Feb", "2"], sheet.Cells.Select(cell => cell.Text ?? cell.Value));
    }
}
