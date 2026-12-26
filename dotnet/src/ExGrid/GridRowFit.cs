using ExGrid.Cells;
using ExGrid.Columns;

namespace ExGrid;

/// <summary>One wrapped column, as a <see cref="GridRowFit{TRow}"/> counts its lines (ADR-0872).</summary>
/// <param name="Column">The column's name.</param>
/// <param name="RoomPx">The width its lines are broken in, in CSS pixels: the column's own, less what stands beside the
/// text.</param>
/// <param name="MaxLines">The most lines a row grows for, or null for as many as its text takes.</param>
public readonly record struct GridRowFitColumn(string Column, double RoomPx, int? MaxLines);

/// <summary>
/// How tall each row stands to show the text of its wrapped cells whole (ADR-0872): what a grid tells its source
/// (<see cref="IRowFitSource{TRow}"/>), another instance whenever an answer may have changed. A height is counted from the
/// row's text and reads no layout, so any row of the result is asked, painted or not.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public sealed class GridRowFit<TRow>
{
    private readonly (GridColumn<TRow> Column, GridRowFitColumn Fit)[] _columns;
    private readonly CellAppearanceOf<TRow>? _appearance;
    private readonly WrappedText _regular;
    private WrappedText? _bold;

    internal GridRowFit(GridRowFitTerms terms, IReadOnlyList<GridColumn<TRow>> columns, CellAppearanceOf<TRow>? appearance)
    {
        Terms = terms;
        _columns = [.. terms.Columns.Select(fit => (columns.First(column => column.Name == fit.Column), fit))];
        _appearance = appearance;
        _regular = new WrappedText(terms.TextMetrics);
    }

    /// <summary>What the heights are counted by, for a source that counts them somewhere else.</summary>
    public GridRowFitTerms Terms { get; }

    /// <summary>The height the row's own text asks for, in CSS pixels, or null for one that needs no more than the grid's
    /// row height.</summary>
    /// <param name="row">The row.</param>
    public double? HeightOf(TRow row)
    {
        var lines = 1;
        foreach (var (column, fit) in _columns)
        {
            var atMost = fit.MaxLines ?? int.MaxValue;
            var appearance = _appearance?.Invoke(row, column) ?? CellAppearance.None;
            if (appearance.Font is not null)
            {
                throw new InvalidOperationException($"A cell of the column \"{column.Name}\", which wraps, names a font of its own: "
                    + "how tall its row stands is counted in .NET by the grid's font, and would be wrong (ADR-0875).");
            }
            var counted = (appearance.Bold ? Bold : _regular).Count(column.Info.TextOf(row), fit.RoomPx, atMost);
            lines = Math.Max(lines, Math.Min(atMost, counted));
        }
        return lines <= Terms.LinesInRow ? null : Terms.RowHeightPx + (lines - Terms.LinesInRow) * Terms.LinePitchPx;
    }

    // Whether this one counts every row as `other` does, by the same columns, text and marks: the instance a source goes by
    // stands while it does.
    internal bool CountsAs(GridRowFitTerms terms, IReadOnlyList<GridColumn<TRow>> columns, CellAppearanceOf<TRow>? appearance)
        => ReferenceEquals(terms, Terms) && ReferenceEquals(appearance, _appearance)
            && _columns.All(held => columns.Any(column => column.Name == held.Column.Name
                && ReferenceEquals(column.Value, held.Column.Value) && ReferenceEquals(column.Format, held.Column.Format)));

    private WrappedText Bold => _bold ??= new WrappedText(Terms.TextMetrics.Bold);
}

/// <summary>What a row's fit is counted by (ADR-0872): a row whose wrapped columns take more than
/// <see cref="LinesInRow"/> lines stands <see cref="LinePitchPx"/> taller than <see cref="RowHeightPx"/> for each
/// more.</summary>
public sealed class GridRowFitTerms
{
    internal GridRowFitTerms(double rowHeightPx, double linePitchPx, int linesInRow, IReadOnlyList<GridRowFitColumn> columns, CellTextMetrics textMetrics)
    {
        RowHeightPx = rowHeightPx;
        LinePitchPx = linePitchPx;
        LinesInRow = linesInRow;
        Columns = columns;
        TextMetrics = textMetrics;
    }

    /// <summary>The grid's row height, in CSS pixels.</summary>
    public double RowHeightPx { get; }

    /// <summary>How far apart the lines stand.</summary>
    public double LinePitchPx { get; }

    /// <summary>How many lines a row of the grid's height holds.</summary>
    public int LinesInRow { get; }

    /// <summary>The columns whose text wraps.</summary>
    public IReadOnlyList<GridRowFitColumn> Columns { get; }

    /// <summary>What each character of the text is charged, at the regular weight and at the bold one: the font the browser
    /// paints in, measured (ADR-0630).</summary>
    public CellTextMetrics TextMetrics { get; }
}
