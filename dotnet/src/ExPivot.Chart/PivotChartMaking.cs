using System.Globalization;
using ExChart.Engine;
using ExGrid.Data;
using ExPivot.Engine;

namespace ExPivot.Chart;

/// <summary>
/// A Chart Definition made of a Pivot Report's rows (ADR-0752 §3 to §7): a row with no row under it is a position, a column
/// with no column under it a series for each Value Field, and everything the report adds up is left out.
/// <c>@ex-grid/pivot-chart</c>'s <c>make-chart.ts</c> makes the same.
/// </summary>
internal sealed class PivotChartMaking(PivotReportMetadata metadata, IReadOnlyList<PivotDisplayRow> rows, IReadOnlyList<PivotField> fields,
    PivotChartOptions options)
{
    private readonly List<string> _notes = [];

    // Where a path of Items stands in the report: the names it has there, and its row or its column for each Value Field, by
    // the Value Field's place, or by −1 where the other axis says which.
    private sealed record Place(string Id, IReadOnlyList<PivotFieldItem> Path, IReadOnlyList<string> Names)
    {
        public Dictionary<int, int> At { get; } = [];
        public string Name => string.Join(" / ", Names);
    }

    // A Value Field as it is drawn.
    private sealed record DrawnValue(int Index, string Caption, PivotValueField Value, PivotChartValueOptions Own, PivotChartKind Kind, string Panel, bool Stacked);

    public PivotChart Make()
    {
        // The report filters that hide something: beside the table its own band says so, and a chart may stand anywhere.
        string[] hiding = [.. metadata.Layout.Filters.Where(filter => filter.HiddenItems.Count > 0 || filter.DateFilter is not null).Select(filter => CaptionOf(filter.Field))];
        if (hiding.Length > 0)
            _notes.Add($"Filtered by {string.Join(", ", hiding)}.");
        var labels = RowLabels();
        var positions = PlacesOf([.. rows.Select(row => (row.RowPath, row.ValueField, row.CarriesValues))],
            (_, path) => [.. Enumerable.Range(1, path.Count).Select(length => labels[PathId(path, length)])]);
        var columns = PlacesOf([.. metadata.ValueColumns.Select(column => (column.ColumnPath, column.ValueField, true))], (index, path) => ColumnNames(index, path.Count));
        var (axis, at) = Across(positions);
        var values = DrawnValues();
        var cells = new Dictionary<string, (DrawnValue Value, Place Column)>(StringComparer.Ordinal);
        var panels = new Dictionary<string, int>(StringComparer.Ordinal);
        var errors = 0;
        var series = new List<ChartSeries>();
        foreach (var drawn in values)
        {
            // Value Fields that share a panel share its colours too, and are told apart by the outline.
            var beside = panels.GetValueOrDefault(drawn.Panel);
            panels[drawn.Panel] = beside + 1;
            foreach (var column in columns)
            {
                var id = $"{Index(drawn.Index)}/{column.Id}";
                cells.Add(id, (drawn, column));
                var named = column.Path.Count > 0;
                var (format, code) = Writing(drawn.Value, drawn.Stacked);
                series.Add(new ChartSeries
                {
                    Id = id,
                    Name = !named ? drawn.Caption : values.Count > 1 ? $"{column.Name} - {drawn.Caption}" : column.Name,
                    Kind = drawn.Kind == PivotChartKind.Level ? SeriesKind.Level : SeriesKind.Amount,
                    Points = PointsOf(drawn, column, positions, at, ref errors),
                    Panel = drawn.Panel,
                    Keys = named
                        ? new AppearanceKeys($"column {column.Id}", beside == 0 ? null : $"value {Index(beside)}")
                        : new AppearanceKeys($"value {Index(drawn.Index)}"),
                    Format = format,
                    FormatCode = code,
                    Stack = drawn.Stacked ? drawn.Caption : null,
                    Axis = drawn.Own.Axis,
                    FromZero = drawn.Own.FromZero,
                });
            }
        }
        if (errors > 0)
        {
            _notes.Add(string.Create(CultureInfo.InvariantCulture,
                $"{errors} {(errors == 1 ? "figure is an error value" : "figures are error values")} in the report and {(errors == 1 ? "is" : "are")} not drawn."));
        }

        var byPosition = new Dictionary<double, Place>();
        for (var i = 0; i < positions.Count; i++)
        {
            if (at[i] is { } x)
                byPosition[x] = positions[i];
        }
        return new PivotChart(new ChartDefinition(axis, series, _notes), string.Join(", ", values.Select(drawn => drawn.Caption)), metadata,
            (seriesId, position) => cells.TryGetValue(seriesId, out var from) && byPosition.TryGetValue(position, out var place)
                && CellAt(place, from.Column, from.Value.Index) is { } cell
                    ? new PivotChartCell(rows[cell.Row], cell.Column, metadata.ValueColumns[cell.Column], from.Value.Index)
                    : null);
    }

    // A field's caption, which is its name where the source does not offer it.
    private string CaptionOf(string name) => fields.FirstOrDefault(field => field.Name == name)?.Caption ?? name;

    private static string Index(int index) => index.ToString(CultureInfo.InvariantCulture);

    // ---- The report's rows and columns -------------------------------------------------------------------

    // A path of Items as a dictionary key; the empty path, a grand total's, is the empty text. Two Items of text are one
    // where they differ in case only, as the engine tells Items apart.
    private static string PathId(IReadOnlyList<PivotFieldItem> path, int length) => string.Join('\u0001', path.Take(length).Select(at =>
        at.Item.Kind.ToString().ToLowerInvariant() + ":" + (at.Item.Kind == PivotItemKind.Text ? at.Item.Value!.ToUpperInvariant() : at.Item.Value)));

    // The places of an axis, in the report's order: every path that has no longer one under it. A subtotal and a grand total
    // have the Items they add up under them, and a collapsed Item has none.
    private static List<Place> PlacesOf(IReadOnlyList<(IReadOnlyList<PivotFieldItem> Path, int ValueField, bool Counts)> entries,
        Func<int, IReadOnlyList<PivotFieldItem>, IReadOnlyList<string>> namesOf)
    {
        var parents = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (path, _, _) in entries)
        {
            for (var length = 0; length < path.Count; length++)
                parents.Add(PathId(path, length));
        }
        var places = new List<Place>();
        var byId = new Dictionary<string, Place>(StringComparer.Ordinal);
        for (var index = 0; index < entries.Count; index++)
        {
            var (path, valueField, counts) = entries[index];
            var id = PathId(path, path.Count);
            if (!counts || parents.Contains(id))
                continue;
            if (!byId.TryGetValue(id, out var place))
            {
                place = new Place(id, path, namesOf(index, path));
                byId.Add(id, place);
                places.Add(place);
            }
            place.At[valueField] = index;
        }
        return places;
    }

    // The label of each row Item, by its path, as the report writes it: on a row of its own in the Compact and Outline
    // forms, and on the first row of its block in the Tabular one.
    private Dictionary<string, string> RowLabels()
    {
        var labels = new Dictionary<string, string>(StringComparer.Ordinal);
        var compact = metadata.Layout.Form == PivotReportForm.Compact;
        foreach (var row in rows)
        {
            // A subtotal's label says it is a total, in the Item's own place.
            if (row.Role is PivotRowRole.Subtotal or PivotRowRole.GrandTotal)
                continue;
            for (var level = compact ? Math.Max(0, row.RowPath.Count - 1) : 0; level < row.RowPath.Count; level++)
            {
                if (row.Labels[compact ? 0 : level].Text is { } text)
                    labels.TryAdd(PathId(row.RowPath, level + 1), text);
            }
        }
        return labels;
    }

    // The names a value column's Items have in the header, outermost first: each outer one's over its span, and the
    // innermost one's in the leaf header, unless that names the Value Field and the Item stands over it too.
    private string[] ColumnNames(int index, int length)
    {
        var over = metadata.HeaderSpans.Where(span => span.FirstColumn <= index && index < span.FirstColumn + span.ColumnCount)
            .OrderByDescending(span => span.Tier).Select(span => span.Label);
        string[] names = [.. over.Append(metadata.ValueColumns[index].Header).Take(length)];
        return names.Length == length ? names : throw new InvalidOperationException("Internal: a value column has fewer headers than Items.");
    }

    // The cell of a position and a column for a Value Field: each axis names the Value Field, or the other one does.
    private static (int Row, int Column)? CellAt(Place position, Place column, int valueField)
        => (position.At.TryGetValue(valueField, out var row) || position.At.TryGetValue(-1, out row))
            && (column.At.TryGetValue(valueField, out var at) || column.At.TryGetValue(-1, out at)) ? (row, at) : null;

    // ---- Across ------------------------------------------------------------------------------------------

    // The axis, and each place's position on it, null where its Item has no value to be placed by.
    private (ChartAxis Axis, IReadOnlyList<double?> At) Across(List<Place> places)
    {
        string[] captions = [.. metadata.Layout.Rows.Select(row => CaptionOf(row.Field))];
        var title = string.Join(" / ", captions);
        (ChartAxis, IReadOnlyList<double?>) ByName(string? note = null)
        {
            if (note is not null)
                _notes.Add(note);
            var grandTotal = PivotWords.Resolve(PivotWords.GrandTotal, word => metadata.Settings.Words.GetValueOrDefault(word));
            var axis = ChartAxis.Categories([.. places.Select(place => place.Path.Count == 0 ? grandTotal : place.Names[^1])], title) with
            {
                Down = options.Down,
                // The names of the outer Items stand once, under the inner ones' (ADR-0755).
                Groups = places.Any(place => place.Path.Count > 1) ? [.. places.Select(place => (IReadOnlyList<string>)[.. place.Names.SkipLast(1)])] : [],
            };
            return (axis, [.. places.Select((_, i) => (double?)i)]);
        }

        if (options.Across == PivotChartAcross.Names)
            return ByName();
        if (captions is not [var only])
            return ByName($"Placed by name: the report has {(captions.Length == 0 ? "no row field" : Index(captions.Length) + " row fields")}, and only one can be placed by its values.");
        var placed = fields.FirstOrDefault(field => field.Name == metadata.Layout.Rows[0].Field);
        var group = metadata.Layout.Groups.FirstOrDefault(each => each.Name == metadata.Layout.Rows[0].Field);
        // A group's Items are named by a range or a unit, and only a run of days starts on a date (ADR-0783).
        var days = group is PivotDateGroup { Days: not null } run ? run : null;
        if (group is not null && days is null)
            return ByName($"Placed by name: {only} is in groups, which have no one value.");
        // A date part's Items are numbers that stand for names: 1 is Jan or the first quarter.
        var keys = placed?.DatePart is null ? places.Select(place => place.Path[^1].Item).ToArray() : [];
        if (keys.FirstOrDefault(key => key.Kind is PivotItemKind.Date or PivotItemKind.Number)?.Kind is not { } kind)
            return ByName($"Placed by name: {only} holds neither dates nor numbers.");
        double?[] at = [.. keys.Select(key => key.Kind != kind ? null : key.ToValue() switch
        {
            // What lies before the start of a run of days or after its end is one Item each, and of no one date.
            DateTime date when date.Date < days?.Start?.Date || date.Date > days?.End?.Date => (double?)null,
            DateTime date => date.Ticks / TimeSpan.TicksPerDay + (double)(date.Ticks % TimeSpan.TicksPerDay) / TimeSpan.TicksPerDay,
            double number => number,
            _ => null,
        })];
        var without = at.Count(position => position is null);
        if (without > 0)
        {
            _notes.Add(string.Create(CultureInfo.InvariantCulture,
                $"{without} of {places.Count} Items of {only} {(without == 1 ? "has" : "have")} no {(kind == PivotItemKind.Date ? "date" : "number")} and {(without == 1 ? "is" : "are")} not drawn."));
        }
        return ((kind == PivotItemKind.Date ? ChartAxis.Dates(title) : ChartAxis.Numbers(title)) with { Down = options.Down }, at);
    }

    // ---- The Value Fields --------------------------------------------------------------------------------

    // Whether a Value Field's figures for the parts of a row add up to the row's: a sum or a count, as it is or as a share of
    // one total the whole row has.
    private static bool AddsUp(PivotValueField value)
        => value.CustomAggregation is null && value.Aggregation is PivotAggregation.Sum or PivotAggregation.Count or PivotAggregation.CountNumbers
            && value.ShowValuesAs is PivotShowValuesAs.NoCalculation or PivotShowValuesAs.PercentOfGrandTotal or PivotShowValuesAs.PercentOfRowTotal;

    private List<DrawnValue> DrawnValues()
    {
        var values = new List<DrawnValue>();
        for (var index = 0; index < metadata.Layout.Values.Count; index++)
        {
            var value = metadata.Layout.Values[index];
            var caption = metadata.ValueCaptions[index];
            var own = options.ValueField?.Invoke(new PivotChartValueField(index, value.Field, caption, value.Aggregation, value.ShowValuesAs)) ?? new PivotChartValueOptions();
            if (!own.Shown)
                continue;
            var kind = own.Kind ?? options.Kind;
            var stacked = (own.Stack ?? options.Stack) && kind == PivotChartKind.Amount;
            var formula = metadata.Layout.CalculatedFields.Any(field => field.Name == value.Field);
            if (stacked && (formula || !AddsUp(value)))
            {
                _notes.Add($"{caption} is not stacked: {(formula ? "a formula's figures need not add up" : "its figures do not add up")} across the columns.");
                stacked = false;
            }
            values.Add(new DrawnValue(index, caption, value, own, kind, own.Panel ?? $"value {Index(index)}", stacked));
        }
        return values;
    }

    // How a Value Field's figures are written (ADR-0752 §4): by the Excel format code that shows its number format, or where
    // Excel has none, by the format itself; and in General where it has no format. A Stack's total is a figure of the
    // chart's own, which it writes as it writes any number where there is no code.
    private (Func<object, string>? Format, string? Code) Writing(PivotValueField value, bool stacked)
    {
        // Every percentage among the Show Values As says so in its name, and is shown in 0.00% where it has no format (ADR-0060).
        var format = value.NumberFormat ?? (value.ShowValuesAs.ToString().StartsWith("Percent", StringComparison.Ordinal) ? "0.00%" : null);
        if (format is not null && PivotNumberFormat.ExcelCode(format, metadata.Culture.NumberFormat) is { } code && FormatCode.TryParse(code, out _, out _))
            return (null, code);
        return stacked ? (null, null) : (figure => figure is decimal exact
            ? PivotNumberFormat.Write(exact, format, CultureInfo.InvariantCulture)
            : PivotNumberFormat.Write((double)figure, format, CultureInfo.InvariantCulture), null);
    }

    private ChartPoint[] PointsOf(DrawnValue drawn, Place column, List<Place> positions, IReadOnlyList<double?> at, ref int errors)
    {
        var points = new List<ChartPoint>(positions.Count);
        for (var i = 0; i < positions.Count; i++)
        {
            if (at[i] is not { } x || CellAt(positions[i], column, drawn.Index) is not { } cell)
                continue;
            if (rows[cell.Row].Values[cell.Column] is not { } value)
            {
                // No record stands behind an empty cell: the sum of none is zero, and beside the others it is no bar.
                if (drawn.Stacked)
                    points.Add(new ChartPoint(x, ChartValue.Of(0m)));
                else if (drawn.Kind == PivotChartKind.Level)
                    points.Add(new ChartPoint(x, null));
            }
            else if (value.Error is not null)
            {
                errors++;
                points.Add(new ChartPoint(x, null));
            }
            else
            {
                points.Add(new ChartPoint(x, value.Exact is { } exact ? ChartValue.Of(exact) : ChartValue.Of(value.Number)));
            }
        }
        return [.. points.OrderBy(point => point.X)];
    }
}
