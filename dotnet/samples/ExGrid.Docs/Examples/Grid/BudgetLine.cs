using System.Globalization;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>A line of the budget: an account, and the key of the account it is part of. An account made of others has no
/// amounts of its own.</summary>
public sealed record BudgetLine(string Key, string? Parent, string Account, string Owner, decimal? Budget = null, decimal? Actual = null)
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    /// <summary>The budget as a tree, its two outermost levels open.</summary>
    public static InMemoryGridSource<BudgetLine> Source() =>
        GridSource.From(Lines, new GridRowTree<BudgetLine>(l => l.Parent) { ParentRow = Summed, OpenLevels = 2 }, l => l.Key);

    /// <summary>The columns over a source. A sum is not typed in, so a budget takes an edit only where it was entered.</summary>
    public static GridColumn<BudgetLine>[] ColumnsOver(InMemoryGridSource<BudgetLine> source) =>
    [
        new("Account", ColumnType.Text, l => l.Account, width: Fixed(220), editable: true),
        new("Owner", ColumnType.Text, l => l.Owner, width: Fixed(110)),
        new("Budget", ColumnType.Number, l => l.Budget, width: Fixed(130), editable: true, format: Whole,
            validate: (_, text) => decimal.TryParse(text, NumberStyles.Number, Invariant, out var _) ? EditVerdict.Accept : EditVerdict.Reject($"'{text}' is not an amount"))
        {
            EditableWhen = l => Entered(source, l).Budget is not null,
        },
        new("Actual", ColumnType.Number, l => l.Actual, width: Fixed(130), format: Whole),
        new("Left", ColumnType.Number, l => l.Budget - l.Actual, width: Fixed(130), format: Whole),
    ];

    /// <summary>Writes an edit on the line as it was entered, never on the sums shown in its place.</summary>
    public static void Write(InMemoryGridSource<BudgetLine> source, GridEditIntent<BudgetLine> edit)
    {
        var before = Entered(source, edit.Row);
        source.ReplaceRow(before, edit.Column == "Budget"
            ? before with { Budget = decimal.Parse(edit.Value, NumberStyles.Number, Invariant) }
            : before with { Account = edit.Value });
    }

    // The line as it was entered, under the one the tree shows.
    private static BudgetLine Entered(InMemoryGridSource<BudgetLine> source, BudgetLine shown) =>
        source.Tree!.NodeOf(shown)?.Row ?? throw new InvalidOperationException($"The budget holds no line {shown.Key}.");

    // What an account made of others shows: the same line, with the sums of the amounts under it. Aggregate adds up only the
    // lines with none under them, so an account in the middle is not counted twice.
    private static BudgetLine Summed(GridTreeNode<BudgetLine> node) => node.Row with
    {
        Budget = node.Aggregate(Aggregation.Sum, l => l.Budget).Exact,
        Actual = node.Aggregate(Aggregation.Sum, l => l.Actual).Exact,
    };

    private static string Whole(object value) => ((decimal)value).ToString("N0", Invariant);

    private static ColumnWidthSpec Fixed(double px) => new(ColumnWidth.Fixed(px));

    private static readonly BudgetLine[] Lines =
    [
        new("costs", null, "Running costs", "Group"),
        new("projects", null, "Projects", "Group"),
        new("people", "costs", "People", "HR"),
        new("places", "costs", "Places", "Facilities"),
        new("tech", "costs", "Technology", "IT"),
        new("pay", "people", "Salaries", "HR", 4_800_000, 4_655_200),
        new("pension", "people", "Pensions", "HR", 620_000, 611_940),
        new("training", "people", "Training", "HR", 85_000, 97_300),
        new("rent", "places", "Rent", "Facilities"),
        new("tokyo", "rent", "Tokyo", "Facilities", 910_000, 910_000),
        new("london", "rent", "London", "Facilities", 1_240_000, 1_275_500),
        new("newyork", "rent", "New York", "Facilities", 1_080_000, 1_080_000),
        new("energy", "places", "Energy", "Facilities", 140_000, 163_420),
        new("cleaning", "places", "Cleaning", "Facilities", 95_000, 91_800),
        new("cloud", "tech", "Cloud", "IT"),
        new("compute", "cloud", "Compute", "IT", 730_000, 802_150),
        new("storage", "cloud", "Storage", "IT", 210_000, 188_300),
        new("network", "cloud", "Network", "IT", 120_000, 117_940),
        new("licences", "tech", "Licences", "IT", 460_000, 455_000),
        new("laptops", "tech", "Laptops", "IT", 180_000, 142_600),
        new("move", "projects", "Office move", "Facilities"),
        new("fitout", "move", "Fit-out", "Facilities", 350_000, 290_750),
        new("removal", "move", "Removal", "Facilities", 60_000, 58_200),
        new("site", "projects", "New website", "Marketing", 150_000, 171_900),
    ];
}
