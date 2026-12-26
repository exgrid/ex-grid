using System.Globalization;

namespace ExChart.Engine;

/// <summary>What stands under the ticks of a Dates axis: the day of their times (ADR-0816), the month of their days, or the year of their months (ADR-0946).</summary>
internal enum AxisSpan { Day, Month, Year }

/// <summary>One of them with the ends of its line, in pixels.</summary>
internal readonly record struct SpanLine(string Name, double Start, double End);

/// <summary>
/// The dates an axis spaces evenly, or the bars and the candles along one in proportion to time: those shown, in order, and the last one before them, where the range leaves one
/// out. <paramref name="Half"/> is half the room each bar has along the axis, in days (ADR-0946), and null where the axis spaces its dates evenly.
/// </summary>
internal sealed record Sessions(double[] Shown, double? Before, double? Half = null);

/// <summary>The days, months and years the ticks of a Dates axis stand in, whose names are said once under them.</summary>
internal static class AxisSpans
{
    /// <summary>
    /// Those between <paramref name="from"/> and <paramref name="to"/>, each on a line as long as the part of it that is on the plot: from <paramref name="map"/> or, where dates are
    /// spaced evenly, over its <paramref name="sessions"/>. A line goes round the whole of each bar that stands in its span. A range that ends as one begins ends with the one before
    /// it, unless a bar stands there.
    /// </summary>
    public static List<SpanLine> Lines(AxisSpan span, double from, double to, Func<double, double> map, Sessions? sessions, double start, double length)
    {
        if (sessions is { Half: null, Shown: var shown })
        {
            var slot = length / Math.Max(1, shown.Length);
            return Over(span, shown).ConvertAll(s => new SpanLine(s.Name, start + s.From * slot, start + s.To * slot));
        }
        return Between(span, from, to, sessions is not null).ConvertAll(s => new SpanLine(s.Name, Math.Max(start, Edge(s.From)), Math.Min(start + length, Edge(s.To))));

        // Where one span ends and the next one begins: at its day, moved past the bars either side of it that would lie across it.
        double Edge(double day)
        {
            if (sessions is not { Half: { } half, Shown: var bars }) return map(day);
            var next = LowerBound(bars, day);
            return Math.Min(Math.Max(map(day), next > 0 ? map(bars[next - 1] + half) : double.NegativeInfinity), next < bars.Length ? map(bars[next] - half) : double.PositiveInfinity);
        }
    }

    /// <summary>Whether each is told by its name: every one between two others has the room for its own on its line, and so has one at least.</summary>
    public static bool AreNamed(List<SpanLine> spans, Func<string, double> textWidth, double gap)
    {
        var fits = spans.ConvertAll(span => textWidth(span.Name) + gap <= span.End - span.Start);
        return fits.Contains(true) && fits.Skip(1).SkipLast(1).All(fit => fit);
    }

    /// <summary>The place of the first of <paramref name="list"/>, in order, that is not below <paramref name="x"/>, or its length.</summary>
    public static int LowerBound(double[] list, double x)
    {
        var at = Array.BinarySearch(list, x);
        return at < 0 ? ~at : at;
    }

    // One of them, from its first day up to the next one's; or over sessions, from the place of its first to the one after its last.
    private readonly record struct NamedSpan(string Name, double From, double To);

    private static NamedSpan At(AxisSpan span, double day)
    {
        if (span == AxisSpan.Day) return new(Moments.DayText(day), day, day + 1);
        var date = DateOnly.FromDayNumber((int)day);
        var (first, last) = span == AxisSpan.Year ? (1, 12) : (date.Month, date.Month);
        // Not the next one's first day, which the last year there is has not.
        return new(date.ToString(span == AxisSpan.Year ? "yyyy" : "MMM yyyy", CultureInfo.InvariantCulture),
            new DateOnly(date.Year, first, 1).DayNumber, new DateOnly(date.Year, last, DateTime.DaysInMonth(date.Year, last)).DayNumber + 1);
    }

    private static List<NamedSpan> Between(AxisSpan span, double from, double to, bool isWhole)
    {
        var last = Moments.Of(to);
        var end = isWhole || last.Ms > 0 ? last.Day + 1 : last.Day;
        List<NamedSpan> spans = [At(span, Moments.Of(from).Day)];
        while (spans[^1].To < end) spans.Add(At(span, spans[^1].To));
        return spans;
    }

    // Those the evenly spaced `sessions` stand in, by the places of their first session and of the one after their last.
    private static List<NamedSpan> Over(AxisSpan span, double[] sessions)
    {
        var spans = new List<NamedSpan>();
        for (var i = 0; i < sessions.Length;)
        {
            var own = At(span, Moments.Of(sessions[i]).Day);
            var next = Math.Max(i + 1, LowerBound(sessions, own.To));
            spans.Add(new(own.Name, i, next));
            i = next;
        }
        return spans;
    }
}
