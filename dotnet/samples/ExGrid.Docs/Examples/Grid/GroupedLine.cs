using System.Globalization;
using ExGrid.Columns;
using ExGrid.Rows;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>A line of the row-groups Example: a position, the line that stands above a group, or a subtotal.</summary>
public sealed record GroupedLine(RowKind Kind, string Group, int? Id, string Desk, string Instrument, int Quantity, decimal Pnl)
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    /// <summary>The columns, held once: a new list on every render would paint every row again. The first is only for the
    /// groups' names, so nothing sorts or filters by it.</summary>
    public static readonly GridColumn<GroupedLine>[] Columns =
    [
        new("Group", ColumnType.Text, l => l.Group, width: Fixed(210)) { IsQueryable = false },
        new("Id", ColumnType.Number, l => l.Id, width: Fixed(70)) { IsGroupable = false },
        new("Desk", ColumnType.Text, l => l.Desk, width: Fixed(100)),
        new("Instrument", ColumnType.Text, l => l.Instrument, width: Fixed(120)),
        new("Quantity", ColumnType.Number, l => l.Quantity, width: Fixed(110), format: v => ((int)v).ToString("N0", Invariant)) { IsGroupable = false },
        new("Pnl", ColumnType.Number, l => l.Pnl, header: "P&L", width: Fixed(140), format: v => ((decimal)v).ToString("N2", Invariant)) { IsGroupable = false },
    ];

    /// <summary>The columns of these names, outermost first, as the grid's Group Panel names them.</summary>
    public static IReadOnlyList<GridColumn<GroupedLine>> Named(IReadOnlyList<string> names) =>
        [.. names.Select(name => Columns.Single(column => column.Name == name))];

    /// <summary>A source that groups three hundred positions, closed to begin with, and a grand total after them.</summary>
    public static InMemoryGridSource<GroupedLine> Source() => GridSource.From(
        [.. Position.Sample().Select(p => new GroupedLine(RowKind.Detail, "", p.Id, p.Desk, p.Instrument, p.Quantity, p.Pnl))],
        new GridRowGrouping<GroupedLine>(Named(["Desk", "Instrument"]), HeadOf) { SubtotalRow = SubtotalOf, OpenLevels = 0 },
        trailingRows: result => [Line(RowKind.Total, $"Total ({result.Count})", result.Sum(l => l.Quantity), result.Sum(l => l.Pnl))]);

    /// <summary>Which lines are groups and totals, so the grid draws them as such.</summary>
    public static readonly Func<GroupedLine, RowKind> KindOf = line => line.Kind;

    // The line above a group. The grid sets it in by its depth, so the name is only the name.
    private static GroupedLine HeadOf(GridRowGroup<GroupedLine> group) =>
        Summed(RowKind.Group, $"{group.Value} ({group.Rows.Count})", group);

    // A subtotal after each outermost group's lines; the groups inside it have none.
    private static GroupedLine? SubtotalOf(GridRowGroup<GroupedLine> group) =>
        group.Level == 0 ? Summed(RowKind.Total, $"Total {group.Value}", group) : null;

    private static GroupedLine Summed(RowKind kind, string name, GridRowGroup<GroupedLine> group) =>
        Line(kind, name, group.Rows.Sum(l => l.Quantity), group.Rows.Sum(l => l.Pnl));

    private static GroupedLine Line(RowKind kind, string name, int quantity, decimal pnl) => new(kind, name, null, "", "", quantity, pnl);

    private static ColumnWidthSpec Fixed(double px) => new(ColumnWidth.Fixed(px));
}
