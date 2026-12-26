using System.Globalization;
using System.Text;
using ExGrid.Data;

namespace ExChart.Engine;

/// <summary>What a scale's ticks are written to (ADR-0810).</summary>
/// <param name="Places">The decimals its step needs, negative where the step is a multiple of ten or more.</param>
/// <param name="Power">The power of ten its longest number starts at, which an exponent's code counts its decimals from.</param>
internal readonly record struct TickDigits(int Places, int Power);

/// <summary>
/// How a scale's ticks are written (ADR-0810): with the decimals its step needs, so no two read alike, and by the
/// format code its series share where they declare one.
/// </summary>
internal static class TickWriting
{
    // A tick has at most this many decimals unless its step needs more.
    private const int UsualPlaces = 4;

    /// <summary>What the multiples of <paramref name="step"/> are written to on a scale from <paramref name="lo"/> to <paramref name="hi"/>.</summary>
    public static TickDigits OfStep(double step, double lo, double hi) => new(PlacesOf(step), PowerOf(Math.Max(Math.Abs(lo), Math.Abs(hi))));

    /// <summary>What a logarithmic scale's tick is written to: what it needs itself.</summary>
    public static TickDigits OfTick(double value) => new(PlacesOf(value), PowerOf(value));

    /// <summary>What an axis ticked at <paramref name="positions"/> is written to: the smallest distance between two of them stands for its step.</summary>
    public static TickDigits Between(IReadOnlyCollection<double> positions)
    {
        var sorted = positions.Distinct().Order().ToList();
        var gaps = sorted.Zip(sorted.Skip(1), (before, x) => x - before).ToList();
        return new(gaps.Count == 0 ? 0 : -PowerOf(gaps.Min()), sorted.Count == 0 ? 0 : PowerOf(sorted.Max(Math.Abs)));
    }

    /// <summary>
    /// <paramref name="value"/> as a tick of a scale: through <paramref name="code"/> where the scale has one, given the
    /// decimals it lacks, or as a plain number with up to four decimals, or as many as its step needs where that is more.
    /// </summary>
    public static string Write(double value, TickDigits digits, string? code = null)
    {
        // A code at the reader's longest has no room for the decimals; the plain number is never two ticks alike.
        if (code is not null && FormatCode.TryParse(WithPlaces(code, digits), out var read, out _))
            return read.Format(value, CultureInfo.InvariantCulture);
        return value.ToString("0." + new string('#', Math.Max(UsualPlaces, digits.Places)), CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// <paramref name="value"/> as a scale <paramref name="span"/> long says it in a sentence, or beside a key: with its
    /// own decimals, up to two digits finer than the span, so an end that is no multiple of a step is not written to its
    /// twelfth digit.
    /// </summary>
    public static string Within(double value, double span, string? code = null)
    {
        var own = PlacesOf(value);
        return Write(value, new(span > 0 ? Math.Min(own, 2 - PowerOf(span)) : own, PowerOf(value)), code);
    }

    /// <summary>
    /// A value the chart worked out itself, beside one it was given, on a scale <paramref name="span"/> long: as a plain
    /// number, to a thousandth of the span's own size at the finest.
    /// </summary>
    public static string Computed(double value, double span) =>
        value.ToString("0." + new string('#', Math.Max(0, 3 - PowerOf(span))), CultureInfo.InvariantCulture);

    /// <summary>A scale's two ends, as its ticks are written.</summary>
    public static string Range(double from, double to, string? code = null) => $"{Within(from, to - from, code)} to {Within(to, to - from, code)}";

    /// <summary>
    /// The code that writes one side's axis of one panel: the one its series share, hidden ones included. A series that
    /// declares none has no say; two that declare different codes leave the axis to plain numbers. An axis of shares is in percent,
    /// whatever its values are written with (ADR-0901).
    /// </summary>
    public static string? SharedCode(IEnumerable<ChartSeries> series, string panel, AxisSide side)
    {
        var read = series.Where(s => s.Panel == panel && s.Axis == side).ToList();
        if (read.Exists(s => s.Share))
            return "0%";
        var codes = read.Select(s => s.FormatCode).OfType<string>().Distinct(StringComparer.Ordinal).Take(2).ToList();
        return codes is [var one] ? one : null;
    }

    /// <summary>
    /// <paramref name="code"/> with the decimals it lacks to write a tick, each section given its own: a <c>%</c> moves
    /// the point two places, a scaling comma three, and an exponent to the scale's first digit.
    /// </summary>
    internal static string WithPlaces(string code, TickDigits digits) => string.Join(';', Sections(code).Select(s => SectionWithPlaces(s, digits)));

    // The decimals that write `value`, and every multiple of it, exactly to twelve significant digits: 3 for 0.005, 6
    // for 0.000025, and -2 for 500, whose last two digits before the point are zeros.
    internal static int PlacesOf(double value)
    {
        if (value == 0) return 0;
        var written = Math.Abs(value).ToString("E11", CultureInfo.InvariantCulture);
        var at = written.IndexOf('E', StringComparison.Ordinal);
        return written[..at].Replace(".", "", StringComparison.Ordinal).TrimEnd('0').Length - 1 - int.Parse(written.AsSpan(at + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
    }

    // The power of ten of `value`'s first digit: 5 for 150000, and 0 for 0.
    internal static int PowerOf(double value)
    {
        if (value == 0) return 0;
        var written = Math.Abs(value).ToString("E11", CultureInfo.InvariantCulture);
        return int.Parse(written.AsSpan(written.IndexOf('E', StringComparison.Ordinal) + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
    }

    // The positions of a code's characters that are neither quoted nor escaped.
    private static IEnumerable<int> PlainPositions(string code)
    {
        for (var i = 0; i < code.Length; i++)
        {
            if (code[i] == '"') i = code.IndexOf('"', i + 1);
            else if (code[i] == '\\') i++;
            else yield return i;
        }
    }

    private static List<string> Sections(string code)
    {
        var sections = new List<string>();
        var start = 0;
        foreach (var i in PlainPositions(code).Where(at => code[at] == ';'))
        {
            sections.Add(code[start..i]);
            start = i + 1;
        }
        sections.Add(code[start..]);
        return sections;
    }

    private static string SectionWithPlaces(string section, TickDigits digits)
    {
        var (exponent, point, whole, fraction, last, percents) = (false, -1, 0, 0, -1, 0);
        // The commas after the last digit, before the point or past the decimals, each dividing by a thousand.
        var scaling = new List<int>();
        foreach (var i in PlainPositions(section))
        {
            switch (section[i])
            {
                case '%':
                    percents++;
                    break;
                case 'E' or 'e':
                    exponent = true;
                    break;
                case '.':
                    point = i;
                    break;
                case '0' or '#' when !exponent:
                    last = i;
                    if (point < 0)
                    {
                        whole++;
                        scaling.Clear();
                    }
                    else
                    {
                        fraction++;
                    }
                    break;
                case ',' when last >= 0:
                    scaling.Add(i);
                    break;
            }
        }
        var lacks = digits.Places - 2 * percents + 3 * scaling.Count + (exponent ? digits.Power - (whole - 1) : 0) - fraction;
        if (last < 0 || lacks <= 0)
            return section;
        if (point >= 0)
            return section.Insert(Math.Max(point, last) + 1, new string(fraction > 0 ? section[last] : '0', lacks));
        // A comma divides where it follows the digits, so the scaling ones stay after them, before the point.
        var rest = new StringBuilder(section);
        foreach (var at in Enumerable.Reverse(scaling)) rest.Remove(at, 1);
        return rest.Insert(last + 1, new string(',', scaling.Count) + "." + new string('0', lacks)).ToString();
    }
}
