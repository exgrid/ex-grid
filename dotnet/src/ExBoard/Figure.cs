using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid;
using ExGrid.Cells;
using ExGrid.Data;

namespace ExBoard;

/// <summary>A Figure View's figure as it is shown: its text, and those of what stands under it (ADR-0760).</summary>
/// <param name="Text">The figure, through its format; <c>No rows</c> or <c>No value</c> where there is none, and an
/// error's text.</param>
/// <param name="IsNumber">Whether the text is a number.</param>
/// <param name="Tone">Its tone, <see cref="CellTone.None"/> for none.</param>
/// <param name="RowCount">How many rows it is over, those the figure below it, where it is divided by one, does not
/// count.</param>
/// <param name="Compared">What it is compared with, in the spec's order; empty for nothing.</param>
/// <param name="Trend">The line of its history, or null where the spec draws none.</param>
public sealed record FigureShown(string Text, bool IsNumber, CellTone Tone, long RowCount, IReadOnlyList<FigureCompared> Compared, FigureTrendShown? Trend);

/// <summary>A figure another is compared with, as shown (ADR-0760).</summary>
/// <param name="Label">What it is, as the spec labels it.</param>
/// <param name="Text">The figure it is compared with, written as the figure is.</param>
/// <param name="RowCount">How many rows it is over, as <see cref="FigureShown.RowCount"/> counts the figure's.</param>
/// <param name="Difference">The difference with its sign, and its share of the compared figure where that is above zero,
/// <c>-265,500 (-17.7%)</c>; null where either figure is no number.</param>
/// <param name="Tone">The difference's tone, <see cref="CellTone.None"/> for none.</param>
public sealed record FigureCompared(string Label, string Text, long RowCount, string? Difference, CellTone Tone);

/// <summary>The line of a figure's history, as shown (ADR-0760).</summary>
/// <param name="Points">The figure at each position, in order; empty where no row stands at one, or too many do.</param>
/// <param name="Scale">What is written under the line: its first and last position, its least and greatest value, or why
/// none is drawn.</param>
public sealed record FigureTrendShown(IReadOnlyList<FigureTrendPoint> Points, string Scale);

/// <summary>The figure at one position of its history (ADR-0760).</summary>
/// <param name="At">The position, as written: <c>2026-10</c>.</param>
/// <param name="Position">Where it stands across: a date's day from day one, a number itself, a text's place in the order
/// first met.</param>
/// <param name="Value">The figure there, or null where there is none, which breaks the line.</param>
/// <param name="Text">The figure as written.</param>
public sealed record FigureTrendPoint(string At, double Position, double? Value, string Text);

/// <summary>A figure as computed: the Aggregation's answer, or two divided, and how many rows it is over.</summary>
internal readonly record struct FigureAnswer(AggregateResult Result, long Rows);

/// <summary>What a Figure View was answered: its figure, each it is compared with, and its history.</summary>
/// <param name="Figure">The figure.</param>
/// <param name="Compared">Each it is compared with.</param>
/// <param name="Trend">The figure at each position of its history; null past <see cref="Figure.TrendPositions"/>, where the
/// spec draws none, or where its source did not answer it.</param>
/// <param name="TrendFailure">Why its source did not answer the history, or null.</param>
internal sealed record FigureAnswers(FigureAnswer Figure, IReadOnlyList<FigureAnswer> Compared, IReadOnlyList<FigureAt>? Trend, string? TrendFailure = null);

/// <summary>The figure at one position of its history, as computed.</summary>
internal sealed record FigureAt(string At, double Position, FigureAnswer Answer);

/// <summary>Where a value stands along a trend: what tells it from another, how it is written, and where across.</summary>
internal readonly record struct TrendPlace(object Key, string At, double Position);

/// <summary>A measure at a place of a trend.</summary>
internal sealed record TrendMeasured(TrendPlace Place, FigureAnswer Answer);

/// <summary>Where values stand along a trend, a date by the period it lies in.</summary>
internal sealed class TrendPlaces(TrendPeriod? every)
{
    private readonly Dictionary<DateTime, TrendPlace> _periods = [];

    /// <summary>Where <paramref name="value"/> stands, or null where it stands nowhere.</summary>
    public TrendPlace? Of(object? value)
    {
        switch (value)
        {
            case null:
                return null;
            case string text:
                return new TrendPlace(text, text, 0);
            // A decimal and an integer stand by the double nearest them, as a pivot tells its numbers apart (ADR-0060), so
            // that a figure and the one it is divided by meet at one place wherever each is held.
            case double number:
                return double.IsFinite(number) ? new TrendPlace(number, number.ToString("R", CultureInfo.InvariantCulture), number) : null;
            case long number:
                return new TrendPlace((double)number, number.ToString(CultureInfo.InvariantCulture), number);
            case decimal number:
                return new TrendPlace((double)number, BoardSpec.Canonical(number), (double)number);
            case DateTime date:
                // A day met before is not read again.
                if (!_periods.TryGetValue(date.Date, out var place))
                {
                    place = PeriodOf(date.Date, every ?? throw new InvalidOperationException("Internal: a trend along a date has no period."));
                    _periods.Add(date.Date, place);
                }
                return place;
            default:
                throw new InvalidOperationException($"Internal: a trend is drawn along a {value.GetType().Name}.");
        }
    }

    // The period a day lies in: its first day, and how it is written.
    private static TrendPlace PeriodOf(DateTime day, TrendPeriod every)
    {
        var quarter = (day.Month + 2) / 3;
        var (first, at) = every switch
        {
            TrendPeriod.Day => (day, day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
            TrendPeriod.Month => (new DateTime(day.Year, day.Month, 1), day.ToString("yyyy-MM", CultureInfo.InvariantCulture)),
            TrendPeriod.Quarter => (new DateTime(day.Year, (quarter * 3) - 2, 1), string.Create(CultureInfo.InvariantCulture, $"{day.Year:0000} Q{quarter}")),
            TrendPeriod.Year => (new DateTime(day.Year, 1, 1), day.ToString("yyyy", CultureInfo.InvariantCulture)),
            _ => throw new InvalidOperationException($"Internal: '{every}' is no period."),
        };
        return new TrendPlace(first, at, first.Ticks / TimeSpan.TicksPerDay);
    }
}

/// <summary>
/// A Figure View's figure, computed over a Snapshot by the family's one accumulator, over a source held on a server by
/// <see cref="FigureServed"/>, and written (ADR-0760): in words the Board draws and the tool answers. The Script Core's
/// <c>figure.ts</c>.
/// </summary>
internal static partial class Figure
{
    /// <summary>The most positions a trend is drawn at: past them it is a chart's to draw, or <c>every</c>'s to group.</summary>
    public const int TrendPositions = 2_000;

    // Hands `take` each row of `snapshot` that `narrowing` and `measure`'s own conditions keep, until it answers false;
    // answers whether it never did.
    private static bool EachKept(Snapshot snapshot, FigureMeasure measure, IReadOnlyList<LinkCondition> narrowing, Func<SnapshotRow, bool> take)
    {
        var kept = measure.Where.Select(condition => (Column: snapshot[condition.Column], Keeps: KeeperOf(condition))).ToArray();
        var rows = snapshot.Rows;
        var positions = narrowing.Count == 0 ? Enumerable.Range(0, rows.Count) : Narrowing.Positions(snapshot, narrowing);
        foreach (var position in positions)
        {
            var row = rows[position];
            if (Array.TrueForAll(kept, k => k.Keeps(snapshot.ValueAt(row, k.Column))) && !take(row))
                return false;
        }
        return true;
    }

    /// <summary>One measure's values folded in as rows are met.</summary>
    private sealed class Folded(FigureMeasure measure)
    {
        private readonly AggregateAccumulator _sum = new();
        private long _rows;

        public void Add(object? value)
        {
            _rows++;
            _sum.Add(value);
        }

        public FigureAnswer Answer => Answered(measure, _sum.Read(measure.Aggregation), _rows);
    }

    private static FigureAnswer MeasureOver(Snapshot snapshot, FigureMeasure measure, IReadOnlyList<LinkCondition> narrowing)
    {
        var column = snapshot[measure.Column];
        var folded = new Folded(measure);
        EachKept(snapshot, measure, narrowing, row =>
        {
            folded.Add(snapshot.ValueAt(row, column));
            return true;
        });
        return folded.Answer;
    }

    /// <summary>The figure <paramref name="part"/> says over the rows <paramref name="narrowing"/> and its own conditions
    /// keep, each input's rows as <paramref name="data"/> holds them.</summary>
    public static FigureAnswer Over(Func<string, Snapshot> data, FigurePart part, IReadOnlyList<LinkCondition> narrowing)
    {
        var above = MeasureOver(data(part.Data), part, narrowing);
        return part.Per is { } per ? Divided(above, MeasureOver(data(per.Data), per, narrowing)) : above;
    }

    /// <summary>The measure alone, with nothing it is divided by.</summary>
    public static FigureAnswer Over(Snapshot snapshot, FigureMeasure measure, IReadOnlyList<LinkCondition> narrowing) => MeasureOver(snapshot, measure, narrowing);

    /// <summary>Two figures divided once each is aggregated (ADR-0760, section 3), over the rows of the one above.</summary>
    public static FigureAnswer Divided(FigureAnswer above, FigureAnswer below)
    {
        if (!above.Result.IsNumber)
            return above;
        if (!below.Result.IsNumber)
            return above with { Result = below.Result };
        if (below.Result.Number == 0)
            return above with { Result = AggregateResult.Of(AggregateError.DivideByZero) };
        var share = above.Result.Number / below.Result.Number;
        return above with { Result = double.IsFinite(share) ? AggregateResult.Of(share) : AggregateResult.Of(AggregateError.NotANumber) };
    }

    /// <summary>The figure <paramref name="trend"/> says for each value of the column it is drawn along, over the rows
    /// kept: a date's by its period, a number's in order, a text's in the order the data first shows it, and a Blank's
    /// nowhere; null past <see cref="TrendPositions"/>.</summary>
    public static IReadOnlyList<FigureAt>? TrendOver(Func<string, Snapshot> data, FigureTrend trend, IReadOnlyList<LinkCondition> narrowing) =>
        TrendOf(trend, MeasuredAlong(data(trend.Data), trend, trend, narrowing), trend.Per is { } per ? MeasuredAlong(data(per.Data), per, trend, narrowing) : null);

    /// <summary>The figure at each place <paramref name="above"/> has, divided there by <paramref name="below"/>'s where
    /// the trend's figure is.</summary>
    public static IReadOnlyList<FigureAt>? TrendOf(FigureTrend trend, IReadOnlyList<TrendMeasured>? above, IReadOnlyList<TrendMeasured>? below)
    {
        if (above is null || (trend.Per is not null && below is null))
            return null;
        IEnumerable<TrendMeasured> met = trend.Kind == SnapshotKind.Text ? above : above.OrderBy(one => one.Place.Position);
        var under = below?.ToDictionary(one => one.Place.Key, one => one.Answer);
        return [.. met.Select((one, i) => new FigureAt(one.Place.At, trend.Kind == SnapshotKind.Text ? i : one.Place.Position, trend.Per is { } per
            ? Divided(one.Answer, under!.TryGetValue(one.Place.Key, out var answer) ? answer : new Folded(per).Answer)
            : one.Answer))];
    }

    /// <summary><paramref name="measure"/> at each place of <paramref name="trend"/> that a row of
    /// <paramref name="snapshot"/> kept stands at, in the order met; null past <see cref="TrendPositions"/>.</summary>
    public static IReadOnlyList<TrendMeasured>? MeasuredAlong(Snapshot snapshot, FigureMeasure measure, FigureTrend trend, IReadOnlyList<LinkCondition> narrowing)
    {
        var (column, by) = (snapshot[measure.Column], snapshot[trend.By]);
        var places = new TrendPlaces(trend.Every);
        var met = new List<(TrendPlace Place, Folded Folded)>();
        var held = new Dictionary<object, Folded>();
        var whole = EachKept(snapshot, measure, narrowing, row =>
        {
            if (places.Of(snapshot.ValueAt(row, by)) is not { } place)
                return true;
            if (!held.TryGetValue(place.Key, out var folded))
            {
                if (met.Count == TrendPositions)
                    return false;
                folded = new Folded(measure);
                held.Add(place.Key, folded);
                met.Add((place, folded));
            }
            folded.Add(snapshot.ValueAt(row, column));
            return true;
        });
        return whole ? [.. met.Select(one => new TrendMeasured(one.Place, one.Folded.Answer))] : null;
    }

    /// <summary>What <paramref name="measure"/> is over <paramref name="rows"/> rows whose Aggregation answered
    /// <paramref name="result"/>.</summary>
    public static FigureAnswer Answered(FigureMeasure measure, AggregateResult result, long rows) => new(Counted(measure, result), rows);

    // A count of nothing is 0, a true count, where a pivot leaves its cell empty (ADR-0760, section 7).
    private static AggregateResult Counted(FigureMeasure measure, AggregateResult result) =>
        result.IsEmpty && measure.Aggregation is Aggregation.Count or Aggregation.CountNumbers ? AggregateResult.Of(0m) : result;

    /// <summary>Whether a value meets <paramref name="condition"/>.</summary>
    internal static Func<object?, bool> KeeperOf(FigureCondition condition)
    {
        if (condition is FigureList list)
        {
            var values = new LinkCondition([list.Column], list.Values.Select(value => new[] { value }));
            return value => values.Matches([value]);
        }
        return ((FigureRange)condition).Range.Keeps;
    }

    /// <summary>The figure as shown, written through the spec's format in <paramref name="culture"/>.</summary>
    public static FigureShown Shown(FigureSpecReading spec, FigureAnswers answers, CultureInfo culture)
    {
        var figure = answers.Figure;
        return new FigureShown(TextOf(figure, spec.Format, culture), figure.Result.IsNumber, spec.Tone switch
        {
            null => CellTone.None,
            ShapedTone.Sign => ToneOf(figure.Result, DifferenceTone.Sign),
            ShapedTone.Negative => ToneOf(figure.Result, DifferenceTone.Negative),
            var tone => throw new InvalidOperationException($"Internal: '{tone}' is no tone."),
        }, figure.Rows, [.. spec.Compare.Select((compare, i) => Against(spec.Format, compare, figure.Result, answers.Compared[i], culture))],
            spec.Trend is not { } trend ? null : answers.TrendFailure is { } failure ? new FigureTrendShown([], failure) : TrendShown(spec, trend, answers.Trend, culture));
    }

    private static FigureCompared Against(string format, FigureComparison compare, AggregateResult value, FigureAnswer compared, CultureInfo culture)
    {
        var text = TextOf(compared, format, culture);
        var other = compared.Result;
        if (!value.IsNumber || !other.IsNumber)
            return new FigureCompared(compare.Label, text, compared.Rows, null, CellTone.None);
        var difference = DifferenceOf(value, other);
        var said = Signed(difference, format, culture);
        if (IsPercent(format))
            said = Percent().Replace(said, " pt", 1);
        // The share of a figure at or below zero would say growth for a loss that deepened (ADR-0760, section 5).
        else if (other.Number > 0)
            said += $" ({Signed(AggregateResult.Of(difference.Number / other.Number), "0.0%", culture)})";
        return new FigureCompared(compare.Label, text, compared.Rows, said, compare.Tone is { } tone ? ToneOf(difference, tone) : CellTone.None);
    }

    private static FigureTrendShown TrendShown(FigureSpecReading spec, FigureTrend trend, IReadOnlyList<FigureAt>? answer, CultureInfo culture)
    {
        if (answer is null)
        {
            var instead = trend.Kind == SnapshotKind.Date ? "group them with 'every'" : "a chart draws them";
            return new FigureTrendShown([], string.Create(CultureInfo.InvariantCulture, $"Column '{trend.By}' has more than {TrendPositions:N0} values, too many for a small line: {instead}."));
        }
        var points = answer.Select(one => new FigureTrendPoint(one.At, one.Position, one.Answer.Result.IsNumber ? one.Answer.Result.Number : null,
            TextOf(one.Answer, spec.Format, culture))).ToArray();
        return new FigureTrendShown(points, ScaleOf(points));
    }

    private static string ScaleOf(FigureTrendPoint[] points) => points switch
    {
        [] => "No rows",
        [var only] => $"{only.At}: {only.Text}",
        [var first, .., var last] => $"{first.At} to {last.At}, {(ExtremesOf(points) is (var least, var greatest) ? $"least {least.Text}, greatest {greatest.Text}" : "no value")}",
    };

    /// <summary>The first points of the least and of the greatest value, or null where none has one.</summary>
    public static (FigureTrendPoint Least, FigureTrendPoint Greatest)? ExtremesOf(IEnumerable<FigureTrendPoint> points)
    {
        var valued = points.Where(point => point.Value is not null).ToList();
        return valued.Count == 0 ? null : (valued.MinBy(point => point.Value!.Value)!, valued.MaxBy(point => point.Value!.Value)!);
    }

    // Exact figures are subtracted exactly; a difference no decimal holds, and one of a double, in Excel's double.
    private static AggregateResult DifferenceOf(AggregateResult a, AggregateResult b)
    {
        if (a.Exact is { } x && b.Exact is { } y)
        {
            try
            {
                return AggregateResult.Of(x - y);
            }
            catch (OverflowException)
            {
                // Past a decimal's range: in Excel's double, below.
            }
        }
        return AggregateResult.Of(a.Number - b.Number);
    }

    // A figure with its sign: a rise's is written before it, a fall's is the format's own. One the format rounds to zero
    // has none, as a fall's has none.
    private static string Signed(AggregateResult value, string format, CultureInfo culture)
    {
        var text = Written(value, format, culture);
        return value.Number <= 0 || text.StartsWith('+') || text == Written(AggregateResult.Of(0m), format, culture) ? text : $"+{text}";
    }

    /// <summary>A figure's text: through <paramref name="format"/>, or what there is none for.</summary>
    public static string TextOf(FigureAnswer answer, string format, CultureInfo culture)
    {
        var result = answer.Result;
        if (result.IsEmpty)
            return answer.Rows == 0 ? "No rows" : "No value";
        return result.Error switch
        {
            AggregateError.None => Written(result, format, culture),
            AggregateError.DivideByZero => "#DIV/0!",
            _ => "#NUM!",
        };
    }

    private static string Written(AggregateResult value, string format, CultureInfo culture) => FormatCode.TryParse(format, out var code, out var reason)
        ? code.Format(value.Exact is { } exact ? exact : value.Number, culture)
        : throw new InvalidOperationException($"Internal: the format code \"{format}\" was read and {reason}.");

    /// <summary>Whether a format code shows a percent: a <c>%</c> neither quoted nor escaped.</summary>
    public static bool IsPercent(string format) => Literals().Replace(format, "").Contains('%', StringComparison.Ordinal);

    private static CellTone ToneOf(AggregateResult result, DifferenceTone tone)
    {
        if (!result.IsNumber || result.Number == 0)
            return CellTone.None;
        var fell = result.Number < 0;
        return tone switch
        {
            DifferenceTone.Reversed => fell ? CellTone.Positive : CellTone.Negative,
            DifferenceTone.Sign => fell ? CellTone.Negative : CellTone.Positive,
            DifferenceTone.Negative => fell ? CellTone.Negative : CellTone.None,
            _ => throw new InvalidOperationException($"Internal: '{tone}' is no tone."),
        };
    }

    [GeneratedRegex("\"[^\"]*\"|\\\\.", RegexOptions.CultureInvariant)]
    private static partial Regex Literals();

    [GeneratedRegex("\\s*%", RegexOptions.CultureInvariant)]
    private static partial Regex Percent();
}
