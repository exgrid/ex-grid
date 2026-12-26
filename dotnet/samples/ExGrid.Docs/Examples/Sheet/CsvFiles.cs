namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using System.Text;
using ExSheet.Engine;
using ExSheet.Xlsx;

/// <summary>A CSV as a program sends it: its name, its text, and what an application knows of how it is written.</summary>
public sealed record CsvFile(string Name, string Text, CsvOpenOptions Options);

/// <summary>What the CSV Examples open, and how they say what stayed text.</summary>
public static class CsvFiles
{
    /// <summary>The culture typing is read in, and Values are shown in: yours to declare, never the file's.</summary>
    public static readonly CultureInfo Culture = CultureInfo.GetCultureInfo("en-US");

    /// <summary>A custodian's file, with codes a spreadsheet likes to read as numbers, and a German branch's.</summary>
    public static readonly IReadOnlyList<CsvFile> All =
    [
        new("settlements.csv", """
            Account,Reference,Lot,Settles,Quantity,Price,Amount
            0012345,4000123412341234,3-4,2026-12-30,1500,98.75,148125.00
            0012346,4000123412341235,10-12,2027-01-04,-250,101.125,-25281.25
            0071200,4000123412341236,1-2,2027-01-04,900,99.4,89460.00
            """, new() { SheetName = "settlements" }),
        // The branch writes 1.234,56 and 30.12.2026. No file says which country's numbers it holds.
        new("umsatz.csv", """
            Konto;Kunde;Datum;Betrag
            4711;Müller GmbH;30.12.2026;1.234,56
            4712;Weber AG;04.01.2027;-980,40
            """, new() { SheetName = "umsatz", Culture = CultureInfo.GetCultureInfo("de-DE") }),
    ];

    /// <summary>What stayed text, one line for each column and reason, for the reader to see.</summary>
    public static List<string> KeptLines(IReadOnlyList<CsvKeptAsText> kept) => [.. kept.Select(each =>
        $"Column {new CellAddress(0, each.Column).ToString()[..^1]}, {(each.Count == 1 ? "1 field" : $"{each.Count} fields")} kept as text ({each.FirstCell} holds {each.FirstText}): {Why(each.Reason)}.")];

    private static string Why(KeptAsText reason) => reason switch
    {
        KeptAsText.LeadingZeros => "a number would lose the zeros before it",
        KeptAsText.TooManyDigits => "a number holds no more than 15 digits",
        KeptAsText.Exponent => "it would be read as a power of ten",
        KeptAsText.PlusSign => "a number would lose its plus sign",
        KeptAsText.Date => "it does not say all of a date",
        KeptAsText.Offset => "a cell holds no time zone",
        KeptAsText.AnotherCulture => "it is written as a number of another country",
        _ => "the text of a file is never a Formula",
    };

    /// <summary>The first lines of a written file, as a text editor shows them.</summary>
    public static string FirstLines(byte[] file)
    {
        using var lines = new StreamReader(new MemoryStream(file));
        return string.Join('\n', Enumerable.Range(0, 5).Select(_ => lines.ReadLine()).TakeWhile(line => line is not null));
    }

    /// <summary>A file's bytes, as its sender's program wrote them.</summary>
    public static Stream Bytes(CsvFile file) => new MemoryStream(Encoding.UTF8.GetBytes(file.Text));
}
