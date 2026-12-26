namespace ExPivot.Engine;

/// <summary>The numbers one Conditional Format turns on in one report (ADR-0913): a cell's look is a function of its rule, these
/// numbers and its own figure.</summary>
/// <param name="ValueField">The Value Field, by its place in Values.</param>
/// <param name="Rule">The rule, by its place among the Value Field's.</param>
/// <param name="Numbers">What the rule's figures come to: the last figure of a <see cref="PivotTopRule"/>, the average, each
/// point's number of a Colour Scale, the two ends of a Data Bar, or where each icon after the first begins. Empty where the rule
/// turns on none, or the report has no figure for it.</param>
public sealed record PivotConditionalScale(int ValueField, int Rule, IReadOnlyList<double> Numbers);

/// <summary>Gathers the numbers Conditional Formats turn on over a whole report (ADR-0913), the Script Core's
/// <c>report/conditional-scales.ts</c>.</summary>
internal static class PivotConditionalScales
{
    private sealed class Gathered
    {
        public List<double> Figures { get; } = [];
        public double Sum { get; private set; }
        public double Lowest { get; private set; } = double.PositiveInfinity;
        public double Highest { get; private set; } = double.NegativeInfinity;

        private double[]? _ascending;

        public double[] Ascending
        {
            get
            {
                if (_ascending is null)
                {
                    _ascending = [.. Figures];
                    Array.Sort(_ascending);
                }
                return _ascending;
            }
        }

        public void Add(double figure)
        {
            Figures.Add(figure);
            Sum += figure;
            Lowest = Math.Min(Lowest, figure);
            Highest = Math.Max(Highest, figure);
        }
    }

    /// <summary>Whether a row stands for a total: a subtotal or the grand total, or the group row that carries its Item's
    /// subtotal at the top. A collapsed Item's row is none, and the Tabular form has a group row for such an Item alone.</summary>
    private static bool IsTotal(PivotReportRow row, PivotReportForm form)
        => row.Role is PivotRowRole.Subtotal or PivotRowRole.GrandTotal
            || (row.Role == PivotRowRole.Group && form != PivotReportForm.Tabular && !row.Labels.Any(label => label.Toggle is { IsCollapsed: true }));

    // The places a rule stands at; null for a Data Bar's end left out, which is the figures' own or 0.
    private static IReadOnlyList<PivotScalePlace?> PlacesOf(PivotConditionalFormat rule) => rule switch
    {
        PivotColourScaleRule scale => [.. scale.Points.Select(point => point.Place)],
        PivotDataBarRule bar => [bar.Min, bar.Max],
        PivotIconSetRule icons => [.. icons.Steps.Select(step => step.Place)],
        _ => [],
    };

    private static bool NeedsFigures(PivotConditionalFormat rule)
        => rule is PivotTopRule or PivotAverageRule || PlacesOf(rule).Any(place => place?.At != PivotScalePlaceKind.Number);

    // PERCENTILE.INC over ascending figures, one of them at least.
    private static double Percentile(double[] ascending, double percent)
    {
        var rank = percent / 100 * (ascending.Length - 1);
        var below = (int)Math.Floor(rank);
        var low = ascending[below];
        return below + 1 < ascending.Length ? low + ((ascending[below + 1] - low) * (rank - below)) : low;
    }

    private static double[] NumbersOf(PivotConditionalFormat rule, Gathered? over)
    {
        if (!NeedsFigures(rule))
            return [.. PlacesOf(rule).Select(place => place!.Value)];
        if (over is null || over.Figures.Count == 0)
            return [];
        var count = over.Figures.Count;
        switch (rule)
        {
            case PivotAverageRule:
                return [over.Sum / count];
            case PivotTopRule top:
                // N percent is the whole part of that share of the figures, and at least one, as a Sheet's rule (ADR-0770).
                var rank = (int)Math.Min(count, top.Percent ? Math.Max(1, (long)count * top.Count / 100) : top.Count);
                return [over.Ascending[top.Bottom ? rank - 1 : count - rank]];
            default:
                return [.. PlacesOf(rule).Select((place, i) => place?.At switch
                {
                    null => i == 0 ? Math.Min(0, over.Lowest) : Math.Max(0, over.Highest),
                    PivotScalePlaceKind.Min => over.Lowest,
                    PivotScalePlaceKind.Max => over.Highest,
                    PivotScalePlaceKind.Number => place.Value,
                    PivotScalePlaceKind.Percent => over.Lowest + ((over.Highest - over.Lowest) * place.Value / 100),
                    PivotScalePlaceKind.Percentile => Percentile(over.Ascending, place.Value),
                    _ => throw new InvalidOperationException($"Internal: {place} is not a place this switch takes."),
                })];
        }
    }

    /// <summary>Each Conditional Format's numbers over a report, the Value Fields in their order and each one's rules in theirs;
    /// none for a layout without a rule.</summary>
    public static async ValueTask<IReadOnlyList<PivotConditionalScale>> OfAsync(PivotReport report, Slicer pace)
    {
        var layout = report.Layout;
        var values = layout.Values;
        if (values.All(value => value.ConditionalFormats.Count == 0))
            return [];
        Gathered? Asked(PivotValueField value, bool all) => value.ConditionalFormats.Any(rule => rule.AllCells == all && NeedsFigures(rule)) ? new() : null;
        var items = values.Select(value => Asked(value, false)).ToArray();
        var alls = values.Select(value => Asked(value, true)).ToArray();
        if (items.Concat(alls).Any(gathered => gathered is not null))
        {
            // A report with no column field has one column a Value Field, the grand total's, and its Items' figures stand there.
            var totals = report.ValueColumns.Select(column => layout.Columns.Count > 0 && column.Role != PivotColumnRole.Item).ToArray();
            await pace.ForAsync(report.Rows.Count, (from, to) =>
            {
                for (var r = from; r < to; r++)
                {
                    var row = report.Rows[r];
                    if (!row.CarriesValues)
                        continue;
                    var isTotal = IsTotal(row, layout.Form);
                    for (var c = 0; c < totals.Length; c++)
                    {
                        var vf = report.ValueFieldAt(row, c);
                        if (vf < 0 || (alls[vf] is null && (items[vf] is null || isTotal || totals[c])))
                            continue;
                        if (report.FigureAt(row, c) is not { } figure)
                            continue;
                        alls[vf]?.Add(figure);
                        if (!isTotal && !totals[c])
                            items[vf]?.Add(figure);
                    }
                }
            }, Math.Max(1, totals.Length)).ConfigureAwait(false);
        }
        return [.. values.SelectMany((value, vf) => value.ConditionalFormats.Select((rule, i) =>
            new PivotConditionalScale(vf, i, NumbersOf(rule, rule.AllCells ? alls[vf] : items[vf]))))];
    }
}
