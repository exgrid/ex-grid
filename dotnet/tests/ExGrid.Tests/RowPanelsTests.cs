using ExGrid.Rows;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// ADR-0876: which Row Panels a .NET source has open, and how tall each is. The Script Core's own source keeps the same rules
/// (<c>packages/core/test/row-panels.test.ts</c>), and where the rows then stand is the core's, tested there.
/// </summary>
public class RowPanelsTests
{
    private sealed record Order(string Id, string Book, int Fills);

    private static readonly Order[] Orders = [new("a", "Rates", 3), new("b", "Credit", 0), new("c", "Rates", 1), new("d", "Credit", 2)];
    private static readonly GridColumn<Order> Book = new("Book", ColumnType.Text, order => order.Book);
    private static readonly ColumnInfo<Order>[] Columns = [Book.Info];

    private static InMemoryGridSource<Order> SourceOf(params string[] open)
    {
        var source = GridSource.From(Orders, order => order.Id);
        source.RowPanelHeightOf = order => order.Fills == 0 ? null : 40 * order.Fills;
        source.RowPanels.SetOpenKeys(open);
        return source;
    }

    private static (int Row, double HeightPx)[] Runs(RowHeights? heights) => heights is null ? [] : [.. heights.Runs().Select(run => (run.Row, run.HeightPx))];

    [Fact] // ADR-0876 section 3: no row changed its place, so the Row Sequence Version stands, and with it the Selection
    public void ADR0876_opens_and_closes_the_panel_under_a_row_and_moves_no_Row_Sequence_Version()
    {
        var source = SourceOf();
        var version = source.RowSequenceVersion;
        var told = 0;
        source.StateChanged += () => told++;
        Assert.Null(source.RowPanelHeights);

        source.RowPanels.SetOpen(Orders[2], true);
        Assert.Equal([(2, 40.0)], Runs(source.RowPanelHeights));
        Assert.Same(source.RowPanelHeights, source.RowPanelHeights);
        Assert.Equal((1, version), (told, source.RowSequenceVersion));
        Assert.Equal([false, null, true, false], Orders.Select(source.RowPanels.IsOpen));

        // Said again, it is no change.
        source.RowPanels.SetOpen(Orders[2], true);
        Assert.Equal(1, told);
        source.RowPanels.SetOpen(Orders[2], false);
        Assert.Equal((2, 0), (told, Runs(source.RowPanelHeights).Length));
    }

    [Fact] // ADR-0876 section 3: kept by Row Key
    public void ADR0876_what_is_open_outlives_a_Sort_a_Filter_and_a_rows_next_version()
    {
        var source = SourceOf("a", "d");
        source.OnColumnsChanged(Columns);
        Assert.Equal([(0, 120.0), (3, 80.0)], Runs(source.RowPanelHeights));
        source.OnSortChanged([new SortSpec("Book", SortDirection.Ascending)]);
        // Credit: b, d; Rates: a, c.
        Assert.Equal([(1, 80.0), (2, 120.0)], Runs(source.RowPanelHeights));
        source.ReplaceRow(Orders[0], Orders[0] with { Fills = 5 });
        Assert.Equal([(1, 80.0), (2, 200.0)], Runs(source.RowPanelHeights));
        source.OnFilterChanged(new GridFilter(new Dictionary<string, FilterSpec> { ["Book"] = new([new FilterClause(FilterOperator.Equals, "Credit")]) }));
        Assert.Equal([(1, 80.0)], Runs(source.RowPanelHeights));
        Assert.Equal(["a", "d"], source.RowPanels.OpenKeys.Order());
        source.OnFilterChanged(null);
        Assert.Equal([(1, 80.0), (2, 200.0)], Runs(source.RowPanelHeights));
    }

    [Fact] // ADR-0876 section 3
    public void ADR0876_opens_all_that_have_one_and_closes_them_all_and_asks_the_heights_again()
    {
        var source = SourceOf();
        source.RowPanels.OpenAll();
        Assert.Equal(["a", "c", "d"], source.RowPanels.OpenKeys.Order());
        var perFill = 10.0;
        source.RowPanelHeightOf = order => perFill * (order.Fills + 1);
        Assert.Equal([(0, 40.0), (2, 20.0), (3, 30.0)], Runs(source.RowPanelHeights));
        perFill = 20;
        source.RowPanels.HeightsChanged();
        Assert.Equal([(0, 80.0), (2, 40.0), (3, 60.0)], Runs(source.RowPanelHeights));
        source.RowPanels.CloseAll();
        Assert.Null(source.RowPanelHeights);
        Assert.Empty(source.RowPanels.OpenKeys);
    }

    [Fact] // ADR-0876 section 3: what the grouping makes has none, and RowPanelHeightOf is not asked of it
    public void ADR0876_a_group_row_has_no_panel()
    {
        var asked = new List<string>();
        var source = GridSource.From(Orders, new GridRowGrouping<Order>([Book], group => new Order("g:" + group.Value, group.Value?.ToString() ?? "", 0)), order => order.Id);
        source.RowPanelHeightOf = order =>
        {
            asked.Add(order.Id);
            return 50;
        };
        source.OnColumnsChanged(Columns);
        source.RowPanels.OpenAll();
        Assert.Equal(["g:Credit", "b", "d", "g:Rates", "a", "c"], source.Window.Select(order => order.Id));
        Assert.Equal([new RowHeightRun(1, 50, 2), new RowHeightRun(4, 50, 2)], source.RowPanelHeights!.Runs());
        Assert.Null(source.RowPanels.IsOpen(source.Window[0]));
        Assert.DoesNotContain(asked, id => id.StartsWith("g:", StringComparison.Ordinal));
        Assert.Throws<ArgumentException>(() => source.RowPanels.SetOpen(source.Window[0], true));
    }

    [Fact] // ADR-0876 section 3 / spine rule 1: refused by name, and what was open stands
    public void ADR0876_a_source_without_a_Row_Key_and_a_height_that_is_none_are_refused()
    {
        var unkeyed = GridSource.From(Orders);
        Assert.Contains("Row Key", Assert.Throws<InvalidOperationException>(() => unkeyed.RowPanelHeightOf = _ => 40).Message, StringComparison.Ordinal);
        Assert.Null(unkeyed.RowPanelHeightOf);
        Assert.Null(unkeyed.RowPanelHeights);

        var source = SourceOf("a");
        source.RowPanelHeightOf = order => order.Id == "c" ? -3 : 40;
        Assert.ThrowsAny<ArgumentException>(() => source.RowPanels.SetOpen(Orders[2], true));
        Assert.Equal(["a"], source.RowPanels.OpenKeys);
        Assert.Equal([(0, 40.0)], Runs(source.RowPanelHeights));
    }

    [Fact] // ADR-0876 section 2: a server names them for the whole result, held and dropped as its row heights are
    public async Task ADR0876_the_fetching_source_holds_the_panels_a_page_names_until_the_result_moves()
    {
        var open = RowHeights.Of([new(40, 160)]);
        var total = 5_000;
        RowHeights? named = open;
        var source = GridSource.Fetch<Order>((query, _) => ValueTask.FromResult(
            new GridPage<Order>([.. Enumerable.Range(query.Range.Start, Math.Min(query.Range.Count, total - query.Range.Start)).Select(at => new Order(at.ToString(), "Rates", at))],
                query.Range.Start, total) { RowPanelHeights = named }), 0);
        source.OnColumnsChanged(Columns);
        await source.OnRangeNeededAsync(new RowRange(0, 10));
        Assert.Same(open, source.RowPanelHeights);
        Assert.Null(source.RowHeights);

        named = null;
        await source.OnRangeNeededAsync(new RowRange(1_000, 10));
        Assert.Same(open, source.RowPanelHeights);
        named = RowHeights.None;
        await source.OnRangeNeededAsync(new RowRange(2_000, 10));
        Assert.Same(RowHeights.None, source.RowPanelHeights);
        (named, total) = (null, 4_990);
        await source.OnRangeNeededAsync(new RowRange(3_000, 10));
        Assert.Null(source.RowPanelHeights);

        Assert.Throws<ArgumentOutOfRangeException>(() => new GridPage<Order>([], 0, 10) { RowPanelHeights = RowHeights.Of([new(10, 40)]) });
    }
}
