using System.Globalization;
using Xunit;
using static ExGrid.Data.Xlsx.Tests.Fixtures;

namespace ExGrid.Data.Xlsx.Tests;

/// <summary>
/// What the shared cases of an Export Table written as <c>.xlsx</c> (<c>tests/cases/export/xlsx.json</c>, run by
/// <see cref="Cases.ExportXlsxCaseTests"/>) cannot hold (ADR-1004): a table larger than a worksheet, the file read back by this
/// package's own reader, the stream of a refused one, and the write reported and cancelled between slices.
/// </summary>
public class ExportXlsxTests
{
    /// <summary>A list as long as it says, of nothing, so that a table past a worksheet's rows costs no memory.</summary>
    private sealed class Rows(int count) : IReadOnlyList<int>
    {
        public int Count => count;

        public int this[int index] => index;

        public IEnumerator<int> GetEnumerator() => Enumerable.Range(0, count).GetEnumerator();

        System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
    }

    private sealed class Told(Action<ExportProgress> told) : IProgress<ExportProgress>
    {
        public void Report(ExportProgress value) => told(value);
    }

    private static ExportTable<int> Many(int rows) => new([new("Id", row => row), new("Note", row => $"Note {row}")], new Rows(rows));

    [Fact] // ADR-1004 §5: more rows or columns than a worksheet has are refused before a row is read, and as many as it has are not
    public async Task A_table_larger_than_a_worksheet_is_refused()
    {
        var read = 0;
        ExportTable<int> Blank(int rows, int columns = 1, int tiers = 0) => new(
            [.. Enumerable.Range(0, columns).Select(i => new ExportColumn<int>($"C{i}", _ => { read++; return null; }))], new Rows(rows))
        {
            HeaderTiers = [.. Enumerable.Repeat<IReadOnlyList<ExportHeader>>([], tiers)],
        };
        var stream = new MemoryStream();

        var rows = await Assert.ThrowsAsync<ExportException>(async () => await ExportXlsx.WriteAsync(Blank(1_048_576), stream, cancellationToken: Token));
        Assert.Equal((ExportRefusal.TooManyRows, "The table has 1048576 rows, which with its headers is more than a worksheet's 1048576."), (rows.Refusal, rows.Message));
        Assert.Equal((null, null), (rows.Row, rows.Column));
        var tiered = await Assert.ThrowsAsync<ExportException>(async () => await ExportXlsx.WriteAsync(Blank(1_048_575, tiers: 1), stream, cancellationToken: Token));
        Assert.Equal(ExportRefusal.TooManyRows, tiered.Refusal);
        var columns = await Assert.ThrowsAsync<ExportException>(async () => await ExportXlsx.WriteAsync(Blank(1, 16_385), stream, cancellationToken: Token));
        Assert.Equal((ExportRefusal.TooManyColumns, "The table has 16385 columns, which is more than a worksheet's 16384."), (columns.Refusal, columns.Message));
        Assert.Equal(0, read);
        Assert.Equal(0, stream.Length);

        await ExportXlsx.WriteAsync(Blank(1_048_575), Stream.Null, cancellationToken: Token);
        await ExportXlsx.WriteAsync(Blank(1, 16_384), Stream.Null, cancellationToken: Token);
    }

    [Fact] // ADR-1004 §5: a refused table leaves the stream as it was, and a text of 32,767 characters, the most a cell holds, is written whole
    public async Task A_refused_table_writes_nothing()
    {
        var stream = new MemoryStream();
        var refused = await Assert.ThrowsAsync<ExportException>(async () => await ExportXlsx.WriteAsync(
            new ExportTable<string>([new("V", row => row)], ["fine", new string('x', 32_768)]), stream, cancellationToken: Token));
        Assert.Equal((2, "V"), (refused.Row, refused.Column));
        Assert.Equal(0, stream.Length);

        var longest = new string('x', 32_767);
        await ExportXlsx.WriteAsync(new ExportTable<string>([new("V", row => row)], [longest]), stream, cancellationToken: Token);
        using var reader = await OpenAsync(stream.ToArray());
        using var sheet = reader.OpenSheet(0);
        await sheet.ReadAsync();
        Assert.Equal(["V", longest], sheet.Cells.Select(cell => cell.Text));
    }

    [Fact] // ADR-1004 §6: a large table is written in slices, each reported, and every cell reads back
    public async Task A_large_table_is_written_in_slices()
    {
        var reports = new List<ExportProgress>();
        var stream = new MemoryStream();
        await ExportXlsx.WriteAsync(Many(100_000), stream, new ExportXlsxOptions { Progress = new Told(reports.Add) }, Token);

        Assert.True(reports.Count > 1, $"{reports.Count} reports.");
        Assert.Equal(reports.Order(Comparer<ExportProgress>.Create((a, b) => a.Rows.CompareTo(b.Rows))), reports);
        Assert.Equal(new ExportProgress(100_000, 100_000), reports[^1]);
        using var reader = await OpenAsync(stream.ToArray());
        using var sheet = reader.OpenSheet(0);
        var cells = 0;
        while (await sheet.ReadAsync())
        {
            foreach (var cell in sheet.Cells.Where(cell => cell.Row > 0))
            {
                var id = (cell.Row - 1).ToString(CultureInfo.InvariantCulture);
                Assert.Equal(cell.Column == 0 ? id : $"Note {id}", cell.Column == 0 ? cell.Value : cell.Text);
                cells++;
            }
        }
        Assert.Equal(200_000, cells);
    }

    [Fact] // ADR-1004 §6: a write cancelled between slices is given up, and one cancelled before it begins reads and writes nothing
    public async Task A_write_is_cancelled()
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(Token);
        var options = new ExportXlsxOptions { Progress = new Told(_ => cancel.Cancel()) };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await ExportXlsx.WriteAsync(Many(200_000), Stream.Null, options, cancel.Token));

        var read = 0;
        var stream = new MemoryStream();
        var counted = new ExportTable<int>([new("V", row => { read++; return row; })], [1, 2]);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await ExportXlsx.WriteAsync(counted, stream, cancellationToken: cancel.Token));
        Assert.Equal(0, read);
        Assert.Equal(0, stream.Length);
    }
}
