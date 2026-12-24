namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A week's orders, in the order they came in, each row's Amount a Formula on its own row.</summary>
public static class OrderBook
{
    private static readonly (string Region, string Product, int Units, int Price)[] Orders =
    [
        ("West", "Pears", 40, 3), ("North", "apples", 25, 2), ("East", "Plums", 12, 5), ("North", "Apples", 60, 2),
        ("South", "Cherries", 8, 9), ("East", "Pears", 30, 3), ("West", "Apples", 15, 2), ("South", "Plums", 22, 5),
        ("North", "Cherries", 5, 9), ("East", "Apples", 45, 2),
    ];

    /// <summary>The orders, as a Sheet Document: a header row over ten rows, A1:F11.</summary>
    public static SheetDocument Document()
    {
        var workbook = Build();
        return workbook.ToDocument(workbook.Sheets[0].Name);
    }

    /// <summary>The same orders with an AutoFilter over A1:F11, so each header cell shows its button and nothing is filtered yet.</summary>
    public static SheetDocument FilteredDocument()
    {
        var workbook = Build();
        var sheet = workbook.Sheets[0].Name;
        workbook.SetAutoFilter(sheet, Range);
        return workbook.ToDocument(sheet);
    }

    /// <summary>The same orders with three rules on their Sheet, the first one first.</summary>
    public static SheetDocument RuledDocument()
    {
        var workbook = Build();
        var sheet = workbook.Sheets[0].Name;
        workbook.Do(sheet, SheetEdit.SetConditionalFormats([
            // Units of 12 or fewer: Excel's Light Red Fill with Dark Red Text.
            new ConditionalFormat([CellRange.Parse("D2:D11")], new CellCondition(ConditionOperator.LessThanOrEqual, "=12"), LightRed),
            // Each Amount in a colour between red, yellow and green, by where it stands among the ten.
            new ConditionalFormat([AmountCells], new ColourScaleCondition([
                ColourScalePoint.Min(CellColour.FromRgb(0xF8696B)),
                ColourScalePoint.Percentile(50, CellColour.FromRgb(0xFFEB84)),
                ColourScalePoint.Max(CellColour.FromRgb(0x63BE7B)),
            ])),
            // A Formula is written for the ranges' first cell, A2, and follows each cell from there: the whole order in bold.
            new ConditionalFormat([CellRange.Parse("A2:C11")], new FormulaCondition("=$B2=\"North\""), new ConditionalLook { Bold = true }),
        ]));
        return workbook.ToDocument(sheet);
    }

    /// <summary>The same orders with room for three more, the products on the list in H, and what may be typed into each column.</summary>
    public static SheetDocument ValidatedDocument()
    {
        var workbook = Build();
        var sheet = workbook.Sheets[0].Name;
        string[] products = ["Products", "Apples", "Pears", "Plums", "Cherries"];
        for (var row = 0; row < products.Length; row++)
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 7), products[row]));
        workbook.Do(sheet, SheetEdit.SetDataValidations([
            // A list written out in the rule.
            new DataValidation([CellRange.Parse("B2:B14")], new ListRule(["North", "South", "East", "West"])),
            // A list read from cells: what H2:H5 hold when it opens.
            new DataValidation([CellRange.Parse("C2:C14")], new ListFromRule("=$H$2:$H$5")),
            UnitsUpTo(100),
            // A Warning asks whether to go on, and Yes enters the price.
            new DataValidation([CellRange.Parse("E2:E14")], new NumberRule(ValidationNumberKind.Decimal, ConditionOperator.LessThanOrEqual, "=10"))
            {
                ErrorAlert = new ValidationAlert(ValidationAlertStyle.Warning, "Price", "The highest price on the list is 10."),
            },
        ]));
        return workbook.ToDocument(sheet);
    }

    /// <summary>What the Units may be: a whole number from 1 to <paramref name="most"/>, said as a cell is selected and again when it is not.</summary>
    public static DataValidation UnitsUpTo(int most) => new(
        [CellRange.Parse("D2:D14")], new NumberRule(ValidationNumberKind.Whole, ConditionOperator.Between, "=1", FormattableString.Invariant($"={most}")))
    {
        InputMessage = new ValidationMessage("Units", FormattableString.Invariant($"A whole number from 1 to {most}.")),
        ErrorAlert = new ValidationAlert(ValidationAlertStyle.Stop, "Units", FormattableString.Invariant($"One order holds 1 to {most} units.")),
    };

    /// <summary>What the Units may be, as the line above the Sheet reads it from the document.</summary>
    public static string UnitsSaid(SheetDocument document) =>
        document.DataValidations.FirstOrDefault(validation => validation.Covers(CellAddress.Parse("D2"))) switch
        {
            { InputMessage.Text: { Length: > 0 } text } => $"Units: {text}",
            { } => "Units: a rule with no Input Message.",
            null => "Units: anything.",
        };

    /// <summary>The same orders as they come back from a review: a Note on one figure, a question with its answer on another, and one that is resolved.</summary>
    public static SheetDocument ReviewedDocument()
    {
        var workbook = Build();
        var sheet = workbook.Sheets[0].Name;
        var (mai, ken) = (new CommentAuthor("Mai Ito"), new CommentAuthor("Ken Sato"));
        static DateTimeOffset At(int day, int hour, int minute) => new(2026, 12, day, hour, minute, 0, TimeSpan.Zero);
        workbook.Do(sheet, SheetEdit.SetAnnotations([
            // A Note begins with its author's name on a line of its own, as Excel's does; the name it is signed with stands beside the text.
            new AnnotatedCell(CellAddress.Parse("D5"), new CellNote("Mai Ito:\nCounted twice.", "Mai Ito")),
            // The first Comment asks, and the others answer it.
            new AnnotatedCell(CellAddress.Parse("E4"), new CommentThread([
                new CellComment(ken, At(21, 9, 5), "Is this before the discount?"),
                new CellComment(mai, At(21, 9, 40), "Yes. The invoice says 4.50."),
            ])),
            new AnnotatedCell(CellAddress.Parse("C3"), new CommentThread([new CellComment(mai, At(18, 15, 20), "Capital A?")], isResolved: true)),
        ]));
        return workbook.ToDocument(sheet);
    }

    /// <summary>What is said on the Sheet, as the line above it counts it from the document.</summary>
    public static string ReviewSaid(SheetDocument document)
    {
        var threads = document.Annotations.Select(cell => cell.Annotation).OfType<CommentThread>().ToList();
        return $"Notes: {document.Annotations.Count - threads.Count}. Open threads: {threads.Count(thread => !thread.IsResolved)}. Resolved: {threads.Count(thread => thread.IsResolved)}.";
    }

    /// <summary>The Amounts, F2:F11.</summary>
    public static CellRange AmountCells { get; } = CellRange.Parse("F2:F11");

    /// <summary>Excel's Light Red Fill with Dark Red Text.</summary>
    public static ConditionalLook LightRed { get; } = new()
    {
        Fill = CellFill.Solid(CellColour.FromRgb(0xFFC7CE)), FontColour = CellColour.FromRgb(0x9C0006),
    };

    /// <summary>Where the Sheet's rules apply, the first one first, as the line above the Sheet says it.</summary>
    public static string RulesSaid(SheetDocument document) => document.ConditionalFormats.Count == 0
        ? "No rules."
        : $"Rules, the first one first: {string.Join("; ", document.ConditionalFormats.Select(rule => string.Join(" ", rule.Ranges)))}.";

    private static Workbook Build()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[] headings = ["Order", "Region", "Product", "Units", "Price", "Amount"];
        for (var column = 0; column < headings.Length; column++)
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, column), headings[column]));
        for (var o = 0; o < Orders.Length; o++)
        {
            var row = o + 1;
            var (region, product, units, price) = Orders[o];
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 0), (1001 + o).ToString(CultureInfo.InvariantCulture)));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 1), region));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 2), product));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 3), units.ToString(CultureInfo.InvariantCulture)));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 4), price.ToString(CultureInfo.InvariantCulture)));
            // A Formula on its own row moves with the row, as in Excel.
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 5), $"=D{row + 1}*E{row + 1}"));
        }
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("E2:F11"), NumberFormat.Parse("#,##0.00")));
        workbook.Do(sheet, SheetEdit.SetCellFormat([CellRange.Parse("A1:F1")], new CellFormatChange { Bold = true }));
        return workbook;
    }

    /// <summary>The orders' range with its header row, A1:F11.</summary>
    public static CellRange Range { get; } = CellRange.Parse("A1:F11");

    /// <summary>The order numbers top to bottom, as the line above the Sheet says them.</summary>
    public static string OrderSaid(SheetDocument document)
    {
        var numbers = new List<string>();
        for (var row = 1; row <= Orders.Length; row++)
        {
            var cell = document.Cells.FirstOrDefault(found => found.Address == new CellAddress(row, 0))
                ?? throw new InvalidOperationException($"Row {row + 1} holds no order number.");
            numbers.Add(cell.Entry?.ToString() ?? throw new InvalidOperationException($"Row {row + 1} holds no order number."));
        }
        return $"Orders, top to bottom: {string.Join(", ", numbers)}.";
    }

    /// <summary>Which orders the AutoFilter leaves shown, as the line above the Sheet says them.</summary>
    public static string ShownSaid(SheetDocument document)
    {
        var shown = Enumerable.Range(1, Orders.Length).Where(row => !document.FilteredRows.Has(row))
            .Select(row => (1000 + row).ToString(CultureInfo.InvariantCulture)).ToList();
        return $"{shown.Count} of {Orders.Length} orders shown: {string.Join(", ", shown)}.";
    }
}
