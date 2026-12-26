using System.Globalization;
using ExChart.Engine;
using ExGrid;
using ExGrid.Data;
using ExGrid.Rows;
using ExPivot.Engine;
using static ExBoard.Words;

namespace ExBoard;

// The key figures of a bound Board, as its views show them (ADR-0761): what draw_board's answer ends with, so that the AI
// says the numbers the user is looking at. The Script Core's board-figures.ts, held to the same words by the shared cases.
public static partial class BoardSpec
{
    /// <summary>How many figures a pivot's report is told whole up to.</summary>
    private const int WholeReport = 60;

    /// <summary>How many of its outermost Items a larger one is told by, and of its outermost groups a grid.</summary>
    private const int Outermost = 10;

    /// <summary>How many value columns a larger one is told across; past them, by its grand total's.</summary>
    private const int Across = 6;

    /// <summary>How many number columns of a grid are told.</summary>
    private const int NumberColumns = 12;

    /// <summary>How many series of a chart are told.</summary>
    private const int SeriesTold = 8;

    /// <summary>How many rows the user filled in are told.</summary>
    private const int FilledRows = 20;

    private const string Elsewhere = "computed where its data is held, on a server, so its figures are not told here.";

    /// <summary>
    /// The key figures of a Board, as its views show them now (ADR-0761): a line for each view in the layout's order, a
    /// pivot's followed by its report as a table, and a grid's that gathers or totals its rows by the figures of its
    /// outermost groups and of its total (ADR-0801). What the user changed is in them, and what a link narrows. A view over
    /// a source held on a server is said to be, except a Figure View, whose answer the Board holds. Written in the
    /// invariant culture, whatever culture the Board is drawn in; no row of the data is in it but those the user filled in,
    /// the first twenty by their keys (ADR-0806), and its length is bounded by what the Board shows.
    /// </summary>
    /// <param name="board">The Board bound.</param>
    public static string SayFigures(BoundBoard board)
    {
        ArgumentNullException.ThrowIfNull(board);
        var lines = board.Board.Layout.SelectMany(row => row.Cells).Select(cell =>
        {
            var view = board[cell.View];
            var (id, title) = (view.View.Id, view.View.Title);
            return $"- {(title.Length == 0 ? id : $"{id} (\"{OneLine(title)}\")")}{Told(view)}";
        });
        return string.Join('\n', lines.Prepend("Figures, as the views show them:").Concat(board.Board.Inputs.SelectMany(input => EnteredTold(input, board))));
    }

    // A value as an output's JSON writes it, a text and a date without their quotes.
    private static string EnteredText(object? value)
    {
        if (value is string text)
            return text;
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var json = new System.Text.Json.Utf8JsonWriter(buffer))
            BoardOutput.Write(json, value);
        var written = System.Text.Encoding.UTF8.GetString(buffer.WrittenSpan);
        return value is DateTime ? written.Trim('"') : written;
    }

    // What the user has filled in (ADR-0806), a row a line by its key: theirs to say, and what the AI is asked about next.
    private static IEnumerable<string> EnteredTold(BoardInput input, BoundBoard board)
    {
        var positions = board.EnteredRows(input.Name);
        if (positions.Count == 0)
            yield break;
        var read = board.ReadBy(input.Name);
        string Said(string column, int row) => $"{OneLine(column)} {Label(EnteredText(read.ValueAt(read.Rows[row], read[column])))}";
        yield return $"- filled in by the user, {Count(positions.Count, "row")} of {OneLine(input.Name)}{(positions.Count > FilledRows ? $", the first {FilledRows}" : "")}:";
        foreach (var row in positions.Take(FilledRows))
        {
            var values = input.Entered.Where(column => board.IsEntered(input.Name, row, column.Name)).Select(column => Said(column.Name, row));
            yield return $"  - {string.Join(", ", input.Key.Select(name => Said(name, row)))}: {string.Join("; ", values)}";
        }
    }

    private static string Told(BoundView view) => view switch
    {
        BoundGridView grid => GridTold(grid),
        BoundPivotView pivot => PivotTold(pivot),
        BoundChartView chart => ChartTold(chart),
        // Said once, under the pivot (ADR-0895).
        BoundPivotChartView { View: BoardPivotChartView chart } => $": the figures of {OneLine(chart.Chart.Pivot)}.",
        BoundFigureView figure => FigureTold(figure),
        BoundSheetView sheet => SheetSaid.Figures(sheet),
        _ => throw new InvalidOperationException($"Internal: a view of the type {view.GetType().Name}."),
    };

    private static string FigureTold(BoundFigureView view)
    {
        if (view.Failure is { } failure)
            return $": no figure. {OneLine(failure)}";
        if (view.Said is not { } said)
            return ": its source has not answered yet.";
        static string Over(long rows) => rows == 0 ? "" : $", over {Count(rows, "row")}";
        var parts = new List<string> { $"{said.Text}{Over(said.RowCount)}" };
        foreach (var compared in said.Compared)
            parts.Add($"{OneLine(compared.Label)} {compared.Text}{Over(compared.RowCount)}{(compared.Difference is { } difference ? $", difference {difference}" : "")}");
        if (view.Figure.Trend is { } trend && said.Trend is { } shown)
            parts.Add($"trend along {FigureSpec.TrendAxis(trend.By, trend.Every)}: {TrendTold(shown)}");
        return $": {string.Join("; ", parts)}.";
    }

    // A trend as a chart's series is told: how many values, the first, the last, the least and the greatest.
    private static string TrendTold(FigureTrendShown trend)
    {
        var valued = trend.Points.Where(point => point.Value is not null).ToList();
        if (Figure.ExtremesOf(valued) is not (var least, var greatest))
        {
            var scale = OneLine(trend.Scale);
            return scale.EndsWith('.') ? scale[..^1] : scale;
        }
        static string Point(FigureTrendPoint point) => $"{point.Text} at {Label(point.At)}";
        return valued.Count == 1 ? $"1 value, {Point(valued[0])}"
            : $"{Count(valued.Count, "value")}, first {Point(valued[0])}, last {Point(valued[^1])}, least {Point(least)}, greatest {Point(greatest)}";
    }

    private static string GridTold(BoundGridView view)
    {
        if (view.Grid is not { } held)
            return $": {Elsewhere}";
        var snapshot = held.Snapshot;
        var spec = view.Spec;
        var window = view.Source.Window;
        // Every row the grid holds is under one of its outermost groups, open or closed; without groups each is in the window.
        var groups = window.Where(row => row.Kind == RowKind.Group && row.Level == 0).ToList();
        IReadOnlyList<ShapedRow> rows = spec.GroupBy.Count > 0 ? [.. groups.SelectMany(group => group.Rows)]
            : spec.GrandTotalRow ? [.. window.Where(row => row.Kind == RowKind.Detail)] : window;
        var parts = new List<string> { rows.Count == snapshot.RowCount ? Count(rows.Count, "row") : string.Create(CultureInfo.InvariantCulture, $"{rows.Count:N0} of {Count(snapshot.RowCount, "row")}") };
        if (rows.Count == 0)
            return $": {parts[0]}.";
        var columns = view.Columns.Select(shown => spec.Columns.First(c => c.Column == shown.Name)).ToList();
        // A column with an Aggregation is told by the table of its figures, below.
        var numbers = columns.Where(c => c.Aggregation is null && FigureSpec.IsNumber(c.Kind)).ToList();
        foreach (var number in numbers.Take(NumberColumns))
        {
            var column = snapshot[number.Column];
            var figures = new AggregateAccumulator();
            foreach (var row in rows)
                figures.Add(row.Page.ValueAt(row.At, column));
            var format = number.Format ?? ShapedGrid.IntegerFormat;
            string Text(Aggregation aggregation) => Figure.TextOf(new FigureAnswer(figures.Read(aggregation), rows.Count), format, CultureInfo.InvariantCulture);
            var named = Label(number.Header);
            var least = Text(Aggregation.Min);
            if (figures.Read(Aggregation.Min).IsEmpty)
                parts.Add($"{named} has no value");
            // Percents do not add up, and no more does a ratio shown another way (ADR-0802).
            else if (number.Computed is { IsRatio: true } || Figure.IsPercent(format))
                parts.Add($"{named} from {least} to {Text(Aggregation.Max)}");
            else
                parts.Add($"{named} sums to {Text(Aggregation.Sum)}, from {least} to {Text(Aggregation.Max)}");
        }
        if (numbers.Count > NumberColumns)
            parts.Add($"and {Count(numbers.Count - NumberColumns, "more number column")}");
        var figured = columns.Where(c => c.Aggregation is not null).ToList();
        if (figured.Count == 0)
            return $": {string.Join("; ", parts)}.";
        var heads = figured.Select(c => Label(view.Columns.First(shown => shown.Name == c.Column).Header));
        IEnumerable<string> Cells(ShapedRow row) => figured.Select(c => row.Figures.GetValueOrDefault(c.Column)?.Text() ?? "");
        var total = window.Where(row => row.Kind == RowKind.Total);
        if (spec.GroupBy.Count == 0)
        {
            parts.Add("its total row");
            return $": {string.Join("; ", parts)}:{Lined([heads, .. total.Select(Cells)])}";
        }
        // Its outermost groups, the first of them in the order shown, and its grand total, as a larger pivot's items are told.
        var by = Label(spec.Columns.First(c => c.Column == spec.GroupBy[0]).Header);
        parts.Add(groups.Count > Outermost ? $"the first {Outermost} of {Count(groups.Count, "group")} of {by}" : $"each group of {by}");
        return $": {string.Join("; ", parts)}:{Lined([
            heads.Prepend(by),
            .. groups.Take(Outermost).Select(group => Cells(group).Prepend(Label(held.PathOf(group)[0]))),
            .. total.Select(row => Cells(row).Prepend("Total")),
        ])}";
    }

    // Lines of cells, each on its own line under what they are the figures of.
    private static string Lined(IEnumerable<IEnumerable<string>> lines) => string.Concat(lines.Select(cells => $"\n  {string.Join(" | ", cells)}".TrimEnd()));

    private static string PivotTold(BoundPivotView view)
    {
        if (view.Source is not { } source)
            return $": {Elsewhere}";
        if (view.Layout.Values.Count == 0)
            return ": no values.";
        var data = source.Snapshot;
        if (data.RowCount == 0)
            return ": no rows.";
        // Each row its Items' names in full and each Value Field a column, whatever form the view is shown in: a form
        // arranges the figures and changes none.
        var flat = view.Layout with { Form = PivotReportForm.Tabular, RepeatItemLabels = true, ValuesAxis = PivotAxis.Columns, ValuesPosition = null };
        var whole = ReportOf(data, flat);
        var values = $", {And(whole.Metadata.ValueCaptions.Select(Label))}";
        var rows = whole.Rows.Where(row => row.CarriesValues).ToList();
        var columns = whole.Metadata.ValueColumns.Count;
        if (rows.Count == 0 || columns == 0)
            return $"{values}: no figures.";
        return (long)rows.Count * columns <= WholeReport
            ? $"{values}:{Table(whole, rows, [.. Enumerable.Range(0, columns)])}"
            : Shortened(data, flat, values);
    }

    // A larger report: its outermost Items' totals, the first of them in its order, and its grand total.
    private static string Shortened(Snapshot data, PivotLayout flat, string values)
    {
        var outer = flat.Rows.Count == 0 ? null : flat.Rows[0];
        IReadOnlyList<PivotFieldPlacement> collapsed = outer is null ? []
            : [outer with { Collapsed = flat.Rows.Count > 1, ToggledItems = [] }, .. flat.Rows.Skip(1)];
        var report = ReportOf(data, flat with { Rows = collapsed, GrandTotalRow = true, GrandTotalColumn = true });
        var items = report.Rows.Where(row => row.Role != PivotRowRole.GrandTotal).ToList();
        var notes = new List<string>();
        if (outer is not null)
        {
            var field = Label(outer.Field);
            notes.Add(items.Count > Outermost ? $"the first {Outermost} of {Count(items.Count, "item")} of {field}" : $"each item of {field}");
        }
        var columns = Enumerable.Range(0, report.Metadata.ValueColumns.Count).ToList();
        if (flat.Columns.Count > 0 && columns.Count > Across)
        {
            var total = columns.Where(c => report.Metadata.ValueColumns[c].Role == PivotColumnRole.GrandTotal).ToList();
            notes.Add($"its {Count(columns.Count - total.Count, "column")} told by their total");
            columns = total;
        }
        return $"{values}, {string.Join(", ", notes)}:{Table(report, [.. items.Take(Outermost), .. report.Rows.Where(row => row.Role == PivotRowRole.GrandTotal)], columns)}";
    }

    // A budget no computation reaches, so that the report is made in one go on the calling thread.
    private static readonly PivotSlicing Unsliced = new() { Budget = TimeSpan.MaxValue };

    // The whole report of a layout over a Snapshot, computed on the calling thread.
    private static PivotReportState ReportOf(Snapshot data, PivotLayout layout)
    {
        var source = PivotReportSource.From(PivotSource.From(data, slicing: Unsliced), slicing: Unsliced);
        var asked = source.WindowAsync(new PivotReportRequest("figures", layout, PivotReportSettings.Invariant, new PivotReportWindow(0, int.MaxValue), null, int.MaxValue));
        // Let go of with nothing to dispose: it is over a Snapshot that raises no change.
        if (!asked.IsCompleted)
            throw new InvalidOperationException("Internal: a report over a Snapshot was not computed on the calling thread.");
        var update = asked.GetAwaiter().GetResult();
        if (update.Refusal is { } refusal)
            throw new InvalidOperationException($"Internal: a pivot the Board shows was refused: {refusal.Message}");
        return new PivotReportState(update.Metadata!, update.Window, update.Rows!);
    }

    private static string Table(PivotReportState report, IReadOnlyList<PivotDisplayRow> rows, IReadOnlyList<int> columns)
    {
        var heads = report.Metadata.LabelColumns.Select(column => Label(column.Header)).Concat(columns.Select(c => HeaderOf(report.Metadata, c)));
        var lines = rows.Where(row => row.CarriesValues).Select(row => row.Labels.Select(one => one.Text is { } text ? Label(text) : "")
            .Concat(columns.Select(c => row.Values[c]?.Text ?? "")));
        return Lined(lines.Prepend(heads));
    }

    // A value column's header with those over it, outermost first: `Q3 / Sum of pnl`.
    private static string HeaderOf(PivotReportMetadata report, int at)
    {
        var over = report.HeaderSpans.Where(span => span.FirstColumn <= at && at < span.FirstColumn + span.ColumnCount).OrderByDescending(span => span.Tier).Select(span => span.Label);
        return string.Join(" / ", over.Append(report.ValueColumns[at].Header).Select(Label));
    }

    // Where the chart's range begins and ends: a period is counted back from the last position its series hold (ADR-0939), as the chart counts it.
    private static (double? From, double? To) StretchOf(BoundChartView view)
    {
        if (view.Range is not { Period: { } period, From: null })
            return (view.Range?.From, view.Range?.To);
        var definition = view.Reading.Definition;
        var positions = definition.Series.SelectMany(s => s.Points.Select(p => p.X).Concat((s.Tasks ?? []).SelectMany(t => new[] { t.From, t.To ?? t.From }))).ToList();
        if (positions.Count == 0)
            return (null, null);
        var from = period.StartOf(positions.Max(), definition.Axis.Clock);
        return from > positions.Min() ? (from, positions.Max()) : (null, null);
    }

    // What is drawn on it goes with its figures (ADR-0966): a value the user drew at is theirs to be asked about.
    private static string ChartTold(BoundChartView view) => view.Refusal is null && view.Sketches is { Items.Count: > 0 } drawn
        ? $"{SeriesOf(view)} {OneLine(drawn.Say(view.Reading.Definition.Axis))}" : SeriesOf(view);

    private static string SeriesOf(BoundChartView view)
    {
        if (view.Thinned)
            return $": {Elsewhere}";
        if (view.Refusal is { } refusal)
            return $": not drawn. {OneLine(refusal)}";
        if (view.Reading.Surface is { } surface)
            return $": {OneLine(SurfaceMesh.Figures(surface))}";
        var definition = view.Reading.Definition;
        IReadOnlyList<string> lines;
        try
        {
            var (from, to) = StretchOf(view);
            var shown = new ChartView(view.HiddenSeries, from, to, view.Scale);
            lines = ChartSummary.Figures(definition, ChartScene.Build(definition, new ChartMetrics(800, 400), shown));
        }
        catch (ChartRefusedException e)
        {
            return $": not drawn. {OneLine(e.Message)}";
        }
        if (lines.Count == 0)
            return ": no series shown.";
        var more = lines.Count - SeriesTold;
        return $": {string.Join(' ', lines.Take(SeriesTold).Select(OneLine))}{(more > 0 ? string.Create(CultureInfo.InvariantCulture, $" And {more} more series.") : "")}";
    }
}
