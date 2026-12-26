using ExGrid.Data;
using ExGrid.Data.Xlsx;

namespace ExGrid.Docs.Examples.Pivot;

/// <summary>The sales as a workbook a user keeps them in: a file made in memory, as a user would otherwise choose one with
/// Blazor's <c>InputFile</c>.</summary>
public static class SalesXlsx
{
    /// <summary>The record a malformed file breaks, counted from one.</summary>
    public const int MalformedRow = 1_234;

    /// <summary><paramref name="count"/> sales as the Excel Table <c>Sales</c>, on a worksheet of the same name: money and units
    /// as numbers, the order date as a date. With <paramref name="malformed"/>, the revenue of record
    /// <see cref="MalformedRow"/> is a text with a letter O for its first digit, as a hand-edited workbook might hold.</summary>
    public static async Task<byte[]> WriteAsync(int count, bool malformed = false)
    {
        var sales = Sales.Sample(count).ToList();
        var broken = malformed ? sales[MalformedRow - 1] : null;
        var table = new ExportTable<Sale>(
        [
            new("Order", s => s.Id),
            new("Region", s => s.Region),
            new("Country", s => s.Country),
            new("Category", s => s.Category),
            new("Product", s => s.Product),
            new("Channel", s => s.Channel),
            new("Order date", s => s.Date),
            new("Units", s => s.Units),
            new("Revenue", s => ReferenceEquals(s, broken) ? "O" + s.Revenue.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)[1..] : s.Revenue),
            new("Cost", s => s.Cost),
        ], sales);

        using var file = new MemoryStream();
        await ExportXlsx.WriteAsync(table, file, new()
        {
            SheetName = "Sales",
            TableName = "Sales",
            NumberFormats = new Dictionary<string, string> { ["Revenue"] = "#,##0.00", ["Cost"] = "#,##0.00" },
        });
        return file.ToArray();
    }
}
