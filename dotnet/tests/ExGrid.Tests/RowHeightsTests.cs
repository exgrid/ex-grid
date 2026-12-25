using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// ADR-0870: the heights a source names for its result's rows, as .NET holds them. What the grid does with them is the
/// Script Core's, tested there (<c>tests/cases/viewport/row-heights.json</c>).
/// </summary>
public class RowHeightsTests
{
    private static readonly Trade[] Trades = [.. Enumerable.Range(0, 6).Select(at => new Trade(Book: $"Book {at}", Amount: at))];

    [Fact] // ADR-0870: a row not named stands at the grid's height, whether before, between or after the ones named
    public void ADR0870_a_row_answers_the_height_it_was_named_with_and_the_others_none()
    {
        var heights = RowHeights.Of([new(2, 60), new(5, 30.5, 2)]);
        Assert.Equal([null, null, 60, null, null, 30.5, 30.5, null], Enumerable.Range(0, 8).Select(heights.HeightOf));
        Assert.Equal(7, heights.End);
        Assert.Equal([new RowHeightRun(2, 60), new RowHeightRun(5, 30.5, 2)], heights.Runs());
    }

    [Fact] // ADR-0870: heights are held in 64ths of a pixel, the browser's own unit, so equal ones compare equal
    public void ADR0870_the_same_heights_are_equal_however_they_were_named()
    {
        var byRun = RowHeights.Of([new(1, 40.004, 3)]);
        var byRow = RowHeights.OfRows(9, row => row is >= 1 and < 4 ? 40.003 : null);
        Assert.Equal(byRun, byRow);
        Assert.Equal(byRun.GetHashCode(), byRow.GetHashCode());
        Assert.Equal(40, byRow.HeightOf(3));
        Assert.Equal(4, byRow.End);
        Assert.NotEqual(byRun, RowHeights.Of([new(1, 40, 2)]));
        Assert.Same(RowHeights.None, RowHeights.OfRows(3, _ => null));
        Assert.Same(RowHeights.None, RowHeights.Of([]));
    }

    [Theory] // ADR-0870: a height that is no height, and runs that contradict each other, are refused by name
    [InlineData(0.0)]
    [InlineData(0.5)]
    [InlineData(-20.0)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    public void ADR0870_a_height_below_one_pixel_or_not_finite_is_refused(double heightPx)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.Of([new(0, heightPx)]));
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.OfRows(1, _ => heightPx));
    }

    [Fact]
    public void ADR0870_runs_that_overlap_or_stand_out_of_order_are_refused()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.Of([new(3, 40, 2), new(4, 50)]));
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.Of([new(3, 40), new(1, 50)]));
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.Of([new(-1, 40)]));
        Assert.Throws<ArgumentOutOfRangeException>(() => RowHeights.Of([new(0, 40, 0)]));
    }

    [Fact] // ADR-0870 / ADR-0011: a height belongs to its row, so it moves with it under a Sort
    public void ADR0870_the_in_memory_source_names_the_heights_of_its_result_as_it_is_ordered_now()
    {
        var source = GridSource.From<Trade>(Trades);
        source.OnColumnsChanged(TradeColumns.All);
        Assert.Null(source.RowHeights);

        var changes = 0;
        source.StateChanged += () => changes++;
        source.RowHeightOf = trade => trade.Amount is 1 ? 72 : null;
        Assert.Equal(1, changes);
        Assert.Equal([new RowHeightRun(1, 72)], source.RowHeights!.Runs());

        source.OnSortChanged([new SortSpec("Amount", SortDirection.Descending)]);
        Assert.Equal([new RowHeightRun(4, 72)], source.RowHeights!.Runs());

        source.RowHeightOf = null;
        Assert.Null(source.RowHeights);
    }

    [Fact] // ADR-0870: the same instance says no height changed, which is what keeps them from crossing again
    public void ADR0870_heights_asked_again_are_a_new_object_only_where_one_changed()
    {
        var dragged = 40.0;
        var source = GridSource.From<Trade>(Trades);
        source.RowHeightOf = trade => trade.Amount is 3 ? dragged : null;
        var held = source.RowHeights;
        Assert.Same(held, source.RowHeights);

        var changes = 0;
        source.StateChanged += () => changes++;
        source.RowHeightsChanged();
        Assert.Same(held, source.RowHeights);
        Assert.Equal(0, changes);

        dragged = 55;
        source.RowHeightsChanged();
        Assert.Equal(55, source.RowHeights!.HeightOf(3));
        Assert.Equal(1, changes);
        Assert.Contains("ADR-0870", Assert.Throws<InvalidOperationException>(GridSource.From<Trade>(Trades).RowHeightsChanged).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0870: a server names them for the whole result, and they stand while the order and the total do
    public async Task ADR0870_the_fetching_source_holds_the_heights_a_page_names_until_the_result_moves()
    {
        var heights = RowHeights.Of([new(40, 60)]);
        var total = 5_000;
        RowHeights? named = heights;
        var source = GridSource.Fetch<Trade>((query, _) => ValueTask.FromResult(
            new GridPage<Trade>([.. Enumerable.Range(query.Range.Start, Math.Min(query.Range.Count, total - query.Range.Start)).Select(at => new Trade(Amount: at))], query.Range.Start, total) { RowHeights = named }), 0);
        source.OnColumnsChanged(TradeColumns.All);
        await source.OnRangeNeededAsync(new RowRange(0, 10));
        Assert.Same(heights, source.RowHeights);

        named = null;
        await source.OnRangeNeededAsync(new RowRange(1_000, 10));
        Assert.Same(heights, source.RowHeights);

        total = 4_990;
        await source.OnRangeNeededAsync(new RowRange(2_000, 10));
        Assert.Null(source.RowHeights);

        named = heights;
        await source.OnRangeNeededAsync(new RowRange(3_000, 10));
        Assert.Same(heights, source.RowHeights);
        named = null;
        source.OnSortChanged([new SortSpec("Amount", SortDirection.Descending)]);
        Assert.Null(source.RowHeights);
    }

    [Fact] // ADR-0870: a height past the total would be a row nothing else knows of
    public void ADR0870_a_page_that_names_a_height_past_its_total_is_refused()
        => Assert.Throws<ArgumentOutOfRangeException>(() => new GridPage<Trade>([], 0, 10) { RowHeights = RowHeights.Of([new(10, 40)]) });
}
