using ExGrid.Data;
using ExGrid.Finding;
using ExGrid.Rows;
using Microsoft.Extensions.Time.Testing;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// Row grouping in <c>GridSource.From</c> (ADR-0710): group rows and subtotal rows of the Consumer's own making around the
/// result's rows, what is open held by the source, and the Row Sequence Version moving with the rows shown and with nothing
/// else. The Script Core's counterpart is <c>packages/core/test/row-groups.test.ts</c>.
/// </summary>
public class RowGroupsTests
{
    private sealed record Line(string Id, string? Desk, string Book, decimal? Amount);

    private static Line[] Lines() =>
    [
        new("1", "Rates", "Swaps", 30),
        new("2", "Credit", "Bonds", 10),
        new("3", "Rates", "Bonds", 20),
        new("4", "Credit", "Bonds", 5),
        new("5", "Rates", "Swaps", 1),
    ];

    private static readonly GridColumn<Line> Desk = new("Desk", ColumnType.Text, line => line.Desk);
    private static readonly GridColumn<Line> Book = new("Book", ColumnType.Text, line => line.Book);
    private static readonly GridColumn<Line> Amount = new("Amount", ColumnType.Number, line => line.Amount);
    private static readonly IReadOnlyList<ColumnInfo<Line>> Columns = [Desk.Info, Book.Info, Amount.Info];

    private static string NameOf(GridRowGroup<Line> group) => string.Join("/", group.Path.Select(value => value ?? "null"));

    private static Line GroupRow(GridRowGroup<Line> group) => new("+" + NameOf(group), "", "", group.Aggregate(Aggregation.Sum, line => line.Amount).Exact);

    private static Line SubtotalRow(GridRowGroup<Line> group) => GroupRow(group) with { Id = "=" + NameOf(group) };

    private static InMemoryGridSource<Line> SourceOf(GridRowGrouping<Line> grouping, Line[]? rows = null)
    {
        var source = GridSource.From(rows ?? Lines(), grouping);
        source.OnColumnsChanged(Columns);
        return source;
    }

    private static InMemoryGridSource<Line> Live(GridRowGrouping<Line> grouping)
    {
        var source = GridSource.From(Lines(), grouping, line => line.Id, clock: new FakeTimeProvider());
        source.GatherInterval = TimeSpan.Zero;
        source.OnColumnsChanged(Columns);
        return source;
    }

    private static string[] Ids(InMemoryGridSource<Line> source) => [.. source.Window.Select(line => line.Id)];

    private static Line RowOf(InMemoryGridSource<Line> source, string id) => source.Window.Single(line => line.Id == id);

    [Fact] // ADR-0710: each group row stands above its rows, the groups by their values, and an open group's subtotal after them
    public void Groups_stand_among_their_rows()
    {
        var source = SourceOf(new([Desk, Book], GroupRow) { SubtotalRow = group => group.Level == 0 ? SubtotalRow(group) : null });
        Assert.Equal(
            ["+Credit", "+Credit/Bonds", "2", "4", "=Credit", "+Rates", "+Rates/Bonds", "3", "+Rates/Swaps", "1", "5", "=Rates"], Ids(source));
        Assert.Equal(12, source.TotalCount);
        Assert.Equal(51m, RowOf(source, "=Rates").Amount);

        source.Groups!.SetOpen(RowOf(source, "+Credit"), false);
        Assert.Equal(["+Credit", "+Rates"], Ids(source)[..2]);
    }

    [Fact] // ADR-0710, ADR-0023: a Blank's group stands last, and two texts that differ in case are one group
    public void Groups_are_what_a_sort_calls_equal()
    {
        var source = SourceOf(new([Desk], GroupRow), [new("1", null, "A", 1), new("2", "rates", "A", 2), new("3", "Rates", "A", 3), new("4", "null", "A", 4)]);
        Assert.Equal(["+null", "4", "+rates", "2", "3", "+null", "1"], Ids(source));
        Assert.Null(source.Groups!.GroupOf(source.Window[5])!.Value);
    }

    [Fact] // ADR-0710: groups by other columns or by none, forgetting what was open
    public void The_grouping_changes()
    {
        var source = SourceOf(new([Desk], GroupRow) { OpenLevels = 0 });
        source.Groups!.SetOpen(RowOf(source, "+Rates"), true);
        source.Groups.SetBy([Book]);
        Assert.Equal(["+Bonds", "+Swaps"], Ids(source));
        source.Groups.SetBy([]);
        Assert.Equal(["1", "2", "3", "4", "5"], Ids(source));
    }

    [Fact] // ADR-0711: the source says how far each open group reaches, its subtotal row included, outer groups first
    public void Open_groups_say_how_far_they_reach()
    {
        var source = SourceOf(new([Desk, Book], GroupRow) { SubtotalRow = group => group.Level == 0 ? SubtotalRow(group) : null });
        GridGroupSpan<Line>[] all = [new(0, 4), new(1, 3), new(5, 11), new(6, 7), new(8, 10)];
        Assert.Equal(2, source.GroupSpans!.Levels);
        Assert.Equal(all, source.GroupSpans.Spans);

        source.Groups!.SetOpen(RowOf(source, "+Credit"), false);
        Assert.Equal([new(1, 7), new(2, 3), new(4, 6)], source.GroupSpans!.Spans);
        source.Groups.SetBy([]);
        Assert.Null(source.GroupSpans);
        Assert.Null(SourceOf(new([Desk], GroupRow) { HoldGroupRows = false }).GroupSpans);
    }

    [Fact] // ADR-0710, ADR-0600: trailingRows is handed every row the Filter leaves, a closed group's among them
    public void Trailing_rows_count_closed_groups()
    {
        var source = GridSource.From(
            Lines(), new GridRowGrouping<Line>([Desk], GroupRow) { OpenLevels = 0 },
            trailingRows: result => [new("total", "", "", result.Sum(line => line.Amount))]);
        Assert.Equal([15m, 51m, 66m], source.Window.Select(line => line.Amount!.Value));
    }

    [Fact] // ADR-0710: sibling groups are sorted by their group rows, the rows within them by the same Sort, and a Sort on the grouped column by the value
    public void A_sort_orders_groups_and_their_rows()
    {
        var source = SourceOf(new([Desk], GroupRow));
        source.OnSortChanged([new SortSpec("Amount", SortDirection.Descending)]);
        Assert.Equal(["+Rates", "1", "3", "5", "+Credit", "2", "4"], Ids(source));
        source.OnSortChanged([new SortSpec("Amount", SortDirection.Ascending)]);
        Assert.Equal(["+Credit", "4", "2", "+Rates", "5", "3", "1"], Ids(source));
        source.OnSortChanged([new SortSpec("Desk", SortDirection.Descending)]);
        Assert.Equal(["+Rates", "1", "3", "5", "+Credit", "2", "4"], Ids(source));
    }

    [Fact] // ADR-0801: OrderValue is asked once a group and a column the Sort names, and for no Sort not at all
    public void OrderValue_is_asked_once_for_each_group()
    {
        var asked = new List<string>();
        var source = SourceOf(new([Desk], GroupRow)
        {
            OpenLevels = 0,
            OrderValue = (group, column) =>
            {
                asked.Add($"{NameOf(group)}.{column}");
                return column == "Book" ? group.Rows.Count : null;
            },
        });
        Assert.Empty(asked);
        source.OnSortChanged([new("Desk", SortDirection.Descending), new("Book", SortDirection.Descending), new("Amount", SortDirection.Ascending)]);
        Assert.Equal(["Credit.Amount", "Credit.Book", "Rates.Amount", "Rates.Book"], asked.Order(StringComparer.Ordinal));
        Assert.Equal(["+Rates", "+Credit"], Ids(source));
    }

    [Fact] // ADR-0801: OrderValue follows live data, and an answer that is no number is refused by name, the source as it was
    public void OrderValue_follows_live_data_and_is_a_number()
    {
        Func<GridRowGroup<Line>, double?> answer = group => group.Aggregate(Aggregation.Sum, line => line.Amount).Number;
        var source = Live(new([Desk], GroupRow) { OpenLevels = 0, OrderValue = (group, _) => answer(group) });
        source.OnSortChanged([new("Book", SortDirection.Descending)]);
        Assert.Equal(["+Rates", "+Credit"], Ids(source));
        source.Apply(new GridChangeBatch<Line>(changed: [new("2", "Credit", "Bonds", 100)]));
        Assert.Equal(["+Credit", "+Rates"], Ids(source));

        answer = _ => double.NaN;
        var refused = Assert.Throws<InvalidOperationException>(() => source.OnSortChanged([new("Amount", SortDirection.Descending)]));
        Assert.Contains("OrderValue answered NaN for the group 'Credit' and column 'Amount'", refused.Message, StringComparison.Ordinal);
        Assert.Equal("Book", Assert.Single(source.Sorts).Column);
        Assert.Equal(["+Credit", "+Rates"], Ids(source));
    }

    [Fact] // ADR-0710: the Filter comes before the grouping, and what is open outlives it
    public void A_filter_comes_before_the_grouping()
    {
        var source = SourceOf(new([Desk], GroupRow));
        source.Groups!.SetOpen(RowOf(source, "+Credit"), false);
        source.OnFilterChanged(TradeColumns.FilterOn("Amount", new FilterClause(FilterOperator.GreaterThan, 10m)));
        Assert.Equal(["+Rates", "1", "3"], Ids(source));
        Assert.Equal(50m, source.Window[0].Amount);
        source.OnFilterChanged(null);
        Assert.Equal(["+Credit", "+Rates", "1", "3", "5"], Ids(source));
    }

    [Fact] // ADR-0710, ADR-0003: opening moves the version once and is heard once, and a group nothing changed in keeps its instances
    public void Opening_moves_the_version_and_keeps_the_other_groups()
    {
        var source = SourceOf(new([Desk], GroupRow) { SubtotalRow = SubtotalRow });
        var heard = 0;
        source.StateChanged += () => heard++;
        var (version, rates, subtotal) = (source.RowSequenceVersion, RowOf(source, "+Rates"), RowOf(source, "=Rates"));
        var groups = source.Groups!;
        groups.SetOpen(RowOf(source, "+Credit"), true);
        Assert.Equal((version, 0), (source.RowSequenceVersion, heard));

        groups.SetOpen(RowOf(source, "+Credit"), false);
        Assert.Equal((version + 1, 1), (source.RowSequenceVersion, heard));
        Assert.Same(rates, RowOf(source, "+Rates"));
        Assert.Same(subtotal, RowOf(source, "=Rates"));
        Assert.Equal([false, true, null], [groups.IsOpen(RowOf(source, "+Credit")), groups.IsOpen(rates), groups.IsOpen(subtotal)]);
    }

    [Fact] // ADR-0801: the groups opened or closed one by one are answered by their paths, and taken back
    public void Toggled_groups_are_answered_and_given()
    {
        var source = SourceOf(new([Desk, Book], GroupRow) { OpenLevels = 1 });
        var groups = source.Groups!;
        Assert.Empty(groups.Toggled);
        groups.SetOpen(RowOf(source, "+Rates/Swaps"), true);
        groups.SetOpen(RowOf(source, "+Credit"), false);
        Assert.Equal([["Rates", "Swaps"], ["Credit"]], groups.Toggled);
        var shown = Ids(source);
        // One put back as its level has it is not among them.
        groups.SetOpen(RowOf(source, "+Credit"), true);
        Assert.Equal([["Rates", "Swaps"]], groups.Toggled);

        var later = SourceOf(new([Desk, Book], GroupRow) { OpenLevels = 1 });
        var version = later.RowSequenceVersion;
        later.Groups!.SetToggled([["rates", "SWAPS"], ["Credit"]]);
        Assert.Equal(shown, Ids(later));
        Assert.Equal(version + 1, later.RowSequenceVersion);
        // Exactly those: a group left out stands as its level does.
        later.Groups.SetToggled([["Credit"]]);
        Assert.Equal(["+Credit", "+Rates", "+Rates/Bonds", "+Rates/Swaps"], Ids(later));
        later.Groups.OpenLevels(1);
        Assert.Empty(later.Groups.Toggled);
    }

    [Fact] // ADR-0801: a toggled group no row is under is kept, and opens when one comes
    public void A_toggled_group_without_rows_is_kept()
    {
        var source = Live(new([Desk], GroupRow) { OpenLevels = 0 });
        source.Groups!.SetToggled([["FX"], [null]]);
        Assert.Equal(["+Credit", "+Rates"], Ids(source));
        Assert.Equal([["FX"], [null]], source.Groups.Toggled);
        source.Apply(new GridChangeBatch<Line>(added: [new("6", "FX", "Spot", 7), new("7", null, "Spot", 8)]));
        Assert.Equal(["+Credit", "+FX", "6", "+Rates", "+null", "7"], Ids(source));
    }

    [Fact] // ADR-0801: a path that names no group is refused by name, and the source stands as it was
    public void A_path_that_names_no_group_is_refused()
    {
        var source = SourceOf(new([Desk], GroupRow) { OpenLevels = 0 });
        var groups = source.Groups!;
        groups.SetToggled([["Rates"]]);
        Assert.Contains("one here holds 2 where the rows are grouped by 1", Assert.Throws<ArgumentException>(() => groups.SetToggled([["Credit"], ["Rates", "Swaps"]])).Message);
        Assert.Throws<ArgumentException>(() => groups.SetToggled([[]]));
        Assert.Contains("the path of a group holds '3' (Int32) contradicts the declared type", Assert.Throws<InvalidOperationException>(() => groups.SetToggled([[3]])).Message);
        Assert.Equal([["Rates"]], groups.Toggled);
        Assert.Equal(["+Credit", "+Rates", "1", "3", "5"], Ids(source));
        groups.SetBy([Book]);
        Assert.Empty(groups.Toggled);
    }

    [Fact] // ADR-0710: levels open as Excel's outline buttons open them
    public void Levels_open()
    {
        var source = SourceOf(new([Desk, Book], GroupRow));
        source.Groups!.OpenLevels(1);
        Assert.Equal(["+Credit", "+Credit/Bonds", "+Rates", "+Rates/Bonds", "+Rates/Swaps"], Ids(source));
        source.Groups.OpenLevels(0);
        Assert.Equal(["+Credit", "+Rates"], Ids(source));
    }

    [Fact] // ADR-0710, ADR-0011: an edit that moves no row keeps the version, one that moves a row to another group moves it
    public void An_edit_moves_the_version_only_with_the_rows()
    {
        var source = SourceOf(new([Desk], GroupRow));
        var version = source.RowSequenceVersion;
        source.ReplaceRow(RowOf(source, "3"), RowOf(source, "3") with { Amount = 25 });
        Assert.Equal((version, 56m), (source.RowSequenceVersion, RowOf(source, "+Rates").Amount));
        source.ReplaceRow(RowOf(source, "3"), RowOf(source, "3") with { Desk = "Credit" });
        Assert.Equal(version + 1, source.RowSequenceVersion);
        Assert.Equal(["+Credit", "2", "3", "4", "+Rates", "1", "5"], Ids(source));
        Assert.ThrowsAny<ArgumentException>(() => source.ReplaceRow(RowOf(source, "+Rates"), new("x", "", "", 1)));
    }

    [Fact] // ADR-0710, ADR-0141: a live change inside a closed group keeps the version and moves its figures
    public void A_live_change_in_a_closed_group_keeps_the_version()
    {
        var source = Live(new([Desk], GroupRow) { OpenLevels = 0 });
        var version = source.RowSequenceVersion;
        var heard = 0;
        source.StateChanged += () => heard++;
        source.Apply(new GridChangeBatch<Line>(added: [new("6", "Rates", "Swaps", 100)], changed: [new("2", "Credit", "Bonds", 11)]));
        Assert.Equal((version, 1), (source.RowSequenceVersion, heard));
        Assert.Equal([16m, 151m], source.Window.Select(line => line.Amount!.Value));

        source.Apply(new GridChangeBatch<Line>(added: [new("7", "FX", "Spot", 1)]));
        Assert.Equal(version + 1, source.RowSequenceVersion);
        Assert.Equal(["+Credit", "+FX", "+Rates"], Ids(source));
    }

    [Fact] // ADR-0710, ADR-0141: a Sort that takes gathered changes with it moves the version once
    public void A_sort_with_gathered_changes_moves_the_version_once()
    {
        var source = GridSource.From(Lines(), new GridRowGrouping<Line>([Desk], GroupRow), line => line.Id, clock: new FakeTimeProvider());
        source.OnColumnsChanged(Columns);
        source.Apply(new GridChangeBatch<Line>(changed: [new("2", "Credit", "Bonds", 11)]));
        var version = source.RowSequenceVersion;
        source.Apply(new GridChangeBatch<Line>(added: [new("6", "Credit", "Bonds", 1)]));
        source.OnSortChanged([new SortSpec("Amount", SortDirection.Descending)]);
        Assert.Equal(version + 1, source.RowSequenceVersion);
        Assert.Equal(["+Rates", "1", "3", "5", "+Credit", "2", "4", "6"], Ids(source));
    }

    [Fact] // ADR-0710, ADR-0332: a Replace All reaches the rows shown, and names a refused cell by its place among them
    public void Replace_all_reaches_the_rows_shown()
    {
        var source = SourceOf(new([Desk], GroupRow));
        GridReplaceRequest Request() => new()
        {
            Text = "1", Replacement = "7", Columns = ["Amount"], EditableColumns = ["Amount"], RowSequenceVersion = source.RowSequenceVersion,
        };
        var refused = source.Replace(Request(), (_, _, _) => GridReplaceWrite<Line>.Refuse("Closed."));
        Assert.Equal([1, 6], refused.Result.RefusedCells.Select(cell => cell.Row));

        source.Groups!.SetOpen(RowOf(source, "+Credit"), false);
        var answer = source.Replace(Request(), (line, _, text) => GridReplaceWrite<Line>.To(line with { Amount = decimal.Parse(text) }));
        Assert.Equal(["5"], answer.Changes.Select(change => change.Before.Id));
    }

    [Fact] // ADR-0710: a function of the Consumer's that throws leaves the source as it was
    public void A_function_that_throws_changes_nothing()
    {
        var failing = false;
        var source = SourceOf(new([Desk], group => failing ? throw new NotSupportedException("No name.") : GroupRow(group)));
        var window = source.Window;
        failing = true;
        Assert.Throws<NotSupportedException>(() => source.Groups!.SetOpen(RowOf(source, "+Credit"), false));
        Assert.Throws<NotSupportedException>(() => source.Groups!.SetBy([Book]));
        Assert.Throws<NotSupportedException>(() => source.ReplaceRow(RowOf(source, "3"), RowOf(source, "3") with { Amount = 25 }));
        Assert.Same(window, source.Window);
        Assert.Equal("Desk", source.Groups!.By.Single().Name);
        failing = false;
        source.ReplaceRow(RowOf(source, "3"), RowOf(source, "3") with { Amount = 25 });
        Assert.Equal(56m, RowOf(source, "+Rates").Amount);
    }

    [Fact] // ADR-0710: what no grouping can honour is refused by name
    public void Refusals()
    {
        Assert.Contains("twice", Assert.Throws<ArgumentException>(() => SourceOf(new([Desk, Desk], GroupRow))).Message);
        Assert.Throws<ArgumentOutOfRangeException>(() => SourceOf(new([Desk], GroupRow) { OpenLevels = -1 }));
        var source = SourceOf(new([Desk], GroupRow));
        Assert.Contains("no group's", Assert.Throws<ArgumentException>(() => source.Groups!.SetOpen(RowOf(source, "1"), false)).Message);
        var one = new Line("one", "", "", 0);
        Assert.Contains("before", Assert.Throws<InvalidOperationException>(() => SourceOf(new([Desk], _ => one))).Message);
        Assert.Contains("Row Key", Assert.Throws<ArgumentException>(() => Live(new([Desk], group => GroupRow(group) with { Id = "1" }))).Message);
        Assert.Null(GridSource.From(Lines()).Groups);
    }
}
