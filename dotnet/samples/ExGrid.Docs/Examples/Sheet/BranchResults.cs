namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A month's results by branch, with bars and icons over the numbers: A1:E9, a header row first.</summary>
public static class BranchResults
{
    private static readonly (string Branch, int Sales, double OnLastYear, double Rating, double Delivered)[] Rows =
    [
        ("Aldgate", 48200, 0.124, 4.6, 0.98), ("Bank", 61750, 0.052, 3.9, 0.91), ("Camden", 27300, -0.081, 2.8, 0.74),
        ("Euston", 39900, 0.017, 4.1, 0.88), ("Kew", 12650, -0.143, 3.2, 0.62), ("Mayfair", 70400, 0.208, 4.8, 0.99),
        ("Soho", 33100, -0.026, 2.4, 0.35), ("Temple", 21850, 0.069, 3.6, 0.80),
    ];

    /// <summary>The ratings, D2:D9.</summary>
    public static CellRange Ratings { get; } = CellRange.Parse("D2:D9");

    /// <summary>The results as a Sheet Document, two columns with a Data Bar and two with an Icon Set.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[] headings = ["Branch", "Sales", "On last year", "Rating", "Delivered"];
        for (var column = 0; column < headings.Length; column++)
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, column), headings[column]));
        for (var r = 0; r < Rows.Length; r++)
        {
            var (branch, sales, onLastYear, rating, delivered) = Rows[r];
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r + 1, 0), branch));
            double[] numbers = [sales, onLastYear, rating, delivered];
            for (var column = 0; column < numbers.Length; column++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r + 1, column + 1), numbers[column].ToString(CultureInfo.InvariantCulture)));
        }
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("B2:B9"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("C2:C9"), NumberFormat.Parse("0.0%")));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(Ratings, NumberFormat.Parse("0.0")));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("E2:E9"), NumberFormat.Parse("0%")));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:E"), 16));
        workbook.Do(sheet, SheetEdit.SetCellFormat([CellRange.Parse("A1:E1")], new CellFormatChange { Bold = true }));

        var blue = CellColour.FromRgb(0x638EC6);
        var green = CellColour.FromRgb(0x63C384);
        var red = CellColour.FromRgb(0xFF0000);
        workbook.Do(sheet, SheetEdit.SetConditionalFormats([
            // The bars of one rule share their ends: 0 and the largest of the Sales, unless you say otherwise.
            new ConditionalFormat([CellRange.Parse("B2:B9")], new DataBarCondition(blue) { BorderColour = blue }),
            // Numbers of both signs grow from an axis that stands where 0 is among them.
            new ConditionalFormat([CellRange.Parse("C2:C9")], new DataBarCondition(green) { Gradient = false, NegativeColour = red }),
            // Traffic lights at limits of your own: yellow from 3, green from 4.
            new ConditionalFormat([Ratings], new IconSetCondition(IconSetName.ThreeTrafficLights1)
            {
                Steps = [new IconStep(ScalePlace.Number(3)), new IconStep(ScalePlace.Number(4))],
            }),
            // Without steps a set is parted evenly, here at 20, 40, 60 and 80 percent of the way from the lowest to the highest.
            new ConditionalFormat([CellRange.Parse("E2:E9")], new IconSetCondition(IconSetName.FiveQuarters)),
        ]));
        return workbook.ToDocument(sheet);
    }

    /// <summary>What the Sheet's rules draw, the first one first, as the line above the Sheet says it.</summary>
    public static string DrawingsSaid(SheetDocument document) => document.ConditionalFormats.Count == 0
        ? "No rules."
        : $"Rules, the first one first: {string.Join("; ", document.ConditionalFormats.Select(rule => $"{string.Join(" ", rule.Ranges)} {Said(rule.Condition)}"))}.";

    private static string Said(FormatCondition condition) => condition switch
    {
        DataBarCondition => "bars",
        IconSetCondition { ShowsValue: false } => "icons alone",
        IconSetCondition => "icons",
        _ => "a look",
    };
}
