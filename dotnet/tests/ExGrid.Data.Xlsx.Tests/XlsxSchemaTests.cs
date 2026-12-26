using Xunit;
using static ExGrid.Data.Xlsx.Tests.Fixtures;

namespace ExGrid.Data.Xlsx.Tests;

/// <summary>What the shared cases of a worksheet read into a Snapshot (<c>tests/cases/xlsx-snapshot</c>) cannot hold: a workbook
/// already open, a cancelled read, and two Schemas compared.</summary>
public class XlsxSchemaTests
{
    [Fact] // ADR-1002 section 1
    public async Task A_workbook_already_open_is_read_more_than_once_and_left_open_even_after_a_refusal()
    {
        using var workbook = await XlsxReader.OpenAsync(new MemoryStream(Numbers()), cancellationToken: TestContext.Current.CancellationToken);
        var schema = new XlsxSchema([new XlsxSchemaColumn("N", SnapshotKind.Integer)]) { HasHeader = false };

        await Assert.ThrowsAsync<SnapshotException>(async () => await (schema with { HasHeader = true }).ReadAsync(workbook, TestContext.Current.CancellationToken));
        var first = await schema.ReadAsync(workbook, TestContext.Current.CancellationToken);
        var second = await schema.ReadAsync(workbook, TestContext.Current.CancellationToken);

        Assert.Equal(3, first.RowCount);
        Assert.Equal(3, second.RowCount);
        using var sheet = workbook.OpenSheet(0);
        Assert.True(await sheet.ReadAsync());
    }

    [Fact] // ADR-1002 section 4
    public async Task A_cancelled_read_yields_nothing()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        var schema = new XlsxSchema([new XlsxSchemaColumn("N", SnapshotKind.Integer)]) { HasHeader = false };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await schema.ReadAsync(new MemoryStream(Numbers()), cancellationToken: cancelled.Token));
    }

    [Fact] // ADR-1002 section 1
    public void Two_schemas_declared_alike_are_equal_and_a_difference_in_any_part_tells_them_apart()
    {
        static XlsxSchema Declared() => new([new XlsxSchemaColumn("A", SnapshotKind.Text) { BlankText = ["-"] }]) { Sheet = "S", BlankText = ["n/a"] };

        Assert.Equal(Declared(), Declared());
        Assert.Equal(Declared().GetHashCode(), Declared().GetHashCode());
        Assert.NotEqual(Declared(), Declared() with { Sheet = "T" });
        Assert.NotEqual(Declared(), Declared() with { BlankText = [] });
        Assert.NotEqual(Declared(), Declared() with { Columns = [new XlsxSchemaColumn("A", SnapshotKind.Text) { BlankText = ["*"] }] });
    }

    private static byte[] Numbers()
        => Book(Sheet("""<row r="1"><c r="A1"><v>1</v></c></row><row r="2"><c r="A2"><v>2</v></c></row><row r="3"><c r="A3"><v>3</v></c></row>"""));
}
