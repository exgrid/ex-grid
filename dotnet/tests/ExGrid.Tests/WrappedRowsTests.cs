using ExGrid.Cells;
using ExGrid.Columns;
using Microsoft.AspNetCore.Components;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// ADR-0872: a column whose text wraps, and the in-memory source that answers how tall each row then stands. Where a text
/// breaks is held to the Script Core's own answer by <c>tests/cases/columns/wrapped-text.json</c>.
/// </summary>
public class WrappedRowsTests
{
    private sealed record Note(string Text, string Author = "");

    private static readonly GridColumn<Note> Text = new("Text", ColumnType.Text, note => note.Text, width: new(ColumnWidth.Fixed(100))) { Wrap = new() };

    // Ten pixels a character in a column of `roomPx`: a row of 28px holds one line, and each more is 17px.
    private static GridRowFit<Note> Fit(double roomPx, int? maxLines = null, GridColumn<Note>? column = null, CellAppearanceOf<Note>? appearance = null)
        => new(new GridRowFitTerms(28, 17, 1, [new GridRowFitColumn("Text", roomPx, maxLines)], new CellTextMetrics(10, 8)), [column ?? Text], appearance);

    [Fact] // ADR-0872: refused by name, where it is declared
    public void ADR0872_a_column_that_cannot_wrap_says_why()
    {
        Assert.Contains("two lines reads as two", Assert.Throws<ArgumentException>(
            () => new GridColumn<Note>("Length", ColumnType.Number, note => note.Text.Length, width: new(ColumnWidth.Fixed(80))) { Wrap = new() }).Message, StringComparison.Ordinal);
        Assert.Contains("dates", Assert.Throws<ArgumentException>(
            () => new GridColumn<Note>("At", ColumnType.Date, _ => null, width: new(ColumnWidth.Fixed(80))) { Wrap = new() }).Message, StringComparison.Ordinal);
        Assert.Contains("declares no width", Assert.Throws<ArgumentException>(
            () => new GridColumn<Note>("Text", ColumnType.Text, note => note.Text) { Wrap = new() }).Message, StringComparison.Ordinal);
        Assert.Contains("paints actions", Assert.Throws<ArgumentException>(
            () => GridColumn<Note>.ActionColumn("Do", [new GridAction("open", "Open")], width: new(ColumnWidth.Fixed(80))) with { Wrap = new() }).Message, StringComparison.Ordinal);
        Assert.Contains("paints a template", Assert.Throws<ArgumentException>(
            () => GridColumn<Note>.TemplateColumn("Text", ColumnType.Text, note => note.Text, _ => _ => { }, width: new(ColumnWidth.Fixed(80))) with { Wrap = new() }).Message, StringComparison.Ordinal);
        Assert.Throws<ArgumentOutOfRangeException>(() => new GridColumnWrap(0));
        Assert.Equal(3, (Text with { Wrap = new(maxLines: 3) }).Wrap!.MaxLines);
    }

    [Fact] // ADR-0872: a row is as tall as the most lines among its wrapped cells, and one that needs no more is the grid's
    public void ADR0872_a_row_stands_a_line_taller_for_each_line_past_the_first()
    {
        Assert.Null(Fit(100).HeightOf(new Note("one line")));
        Assert.Equal(28 + 17, Fit(100).HeightOf(new Note("two lines of it")));
        Assert.Equal(28 + (2 * 17), Fit(100).HeightOf(new Note("one\ntwo\nthree")));
        Assert.Equal(28 + 17, Fit(100, maxLines: 2).HeightOf(new Note("one\ntwo\nthree")));
        Assert.Null(Fit(100).HeightOf(new Note("")));
    }

    [Fact] // ADR-0872: half a surrogate pair, which a JSON case cannot carry to .NET, is charged as the character it is read as
    public void ADR0872_half_a_surrogate_pair_is_charged_and_breaks()
    {
        var half = new string(['\ud800', 'a']);
        Assert.Equal(1, WrappedText.Count(half, 20, new CellTextMetrics(10, 8), 99));
        Assert.Equal(2, WrappedText.Count(half, 19, new CellTextMetrics(10, 8), 99));
    }

    [Fact] // ADR-0872 / ADR-0050: a bold cell's text is wider, and is counted so; the text is the column's Format's
    public void ADR0872_the_lines_are_counted_from_the_text_as_it_is_painted()
    {
        // Ten characters fill 100px; bold they are charged 4% more.
        Assert.Null(Fit(100).HeightOf(new Note("0123 56789")));
        Assert.Equal(45, Fit(100, appearance: (note, _) => new CellAppearance { Bold = note.Text.StartsWith('0') }).HeightOf(new Note("0123 56789")));
        Assert.Equal(45, Fit(100, column: new GridColumn<Note>("Text", ColumnType.Text, note => note.Text, width: new(ColumnWidth.Fixed(100)), format: text => $"{text} and more") { Wrap = new() })
            .HeightOf(new Note("short")));
    }

    [Fact] // ADR-0875: .NET holds the widths of the grid's own font only, and says so rather than count by them
    public void ADR0875_a_wrapped_cell_in_a_font_of_its_own_is_refused()
        => Assert.Contains("ADR-0875", Assert.Throws<InvalidOperationException>(
            () => Fit(100, appearance: (_, _) => new CellAppearance { Font = new GridFont(sizePx: 28) }).HeightOf(new Note("one line"))).Message, StringComparison.Ordinal);

    [Fact] // ADR-0872 / ADR-0870: the heights are the result's, move with their rows, and give way to a height of the row's own
    public void ADR0872_the_in_memory_source_fits_its_rows_and_a_rows_own_height_comes_first()
    {
        var source = GridSource.From<Note>([new("short"), new("two lines of it"), new("a word\nand another\nand one")]);
        source.OnColumnsChanged([Text.Info]);
        var changes = 0;
        source.StateChanged += () => changes++;

        source.OnRowFitChanged(Fit(120));
        Assert.Equal(1, changes);
        Assert.Equal([new RowHeightRun(1, 45), new RowHeightRun(2, 62)], source.RowHeights!.Runs());

        source.OnSortChanged([new SortSpec("Text", SortDirection.Ascending)]);
        Assert.Equal([new RowHeightRun(0, 62), new RowHeightRun(2, 45)], source.RowHeights!.Runs());

        source.RowHeightOf = note => note.Text.StartsWith("two", StringComparison.Ordinal) ? 33 : null;
        Assert.Equal([new RowHeightRun(0, 62), new RowHeightRun(2, 33)], source.RowHeights!.Runs());
        source.RowHeightOf = null;
        Assert.Equal([new RowHeightRun(0, 62), new RowHeightRun(2, 45)], source.RowHeights!.Runs());

        changes = 0;
        source.OnRowFitChanged(null);
        Assert.Null(source.RowHeights);
        source.OnRowFitChanged(null);
        Assert.Equal(1, changes);
    }

    [Fact] // ADR-0872 / ADR-0003: a text is counted once, not again for every Sort, Filter and change of another row
    public void ADR0872_a_rows_text_is_counted_once_while_the_row_stands()
    {
        var asked = 0;
        var column = new GridColumn<Note>("Text", ColumnType.Text, note => note.Text, width: new(ColumnWidth.Fixed(100)), format: text =>
        {
            asked++;
            return (string)text;
        }) { Wrap = new() };
        var source = GridSource.From<Note>([new("a", "x"), new("b", "y"), new("c c c c c c c", "z")], note => note.Author);
        source.OnColumnsChanged([column.Info]);
        source.OnRowFitChanged(Fit(100, column: column));
        Assert.Equal([new RowHeightRun(2, 45)], source.RowHeights!.Runs());
        Assert.Equal(3, asked);

        source.OnFilterChanged(new GridFilter(new Dictionary<string, FilterSpec> { ["Text"] = new([new FilterClause(FilterOperator.Equals, "b")]) }));
        Assert.Equal([], source.RowHeights!.Runs());
        source.OnFilterChanged(null);
        source.OnSortChanged([new SortSpec("Text", SortDirection.Descending)]);
        Assert.Equal([new RowHeightRun(0, 45)], source.RowHeights!.Runs());
        Assert.Equal(3, asked);

        // Versions of a live row past what is in hand are let go, and the rows that stand are not counted again.
        for (var version = 0; version < 5_000; version++)
        {
            source.Apply(new GridChangeBatch<Note>(changed: [new($"b{version}", "y")]));
            source.PublishGathered();
            _ = source.RowHeights;
        }
        Assert.Equal(3 + 5_000, asked);
        source.OnRowFitChanged(Fit(200, column: column));
        Assert.Equal([], source.RowHeights!.Runs());
        Assert.Equal(3 + 5_000 + 3, asked);
    }
}
