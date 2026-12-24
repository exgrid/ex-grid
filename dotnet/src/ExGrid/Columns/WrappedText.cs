using System.Buffers;

namespace ExGrid.Columns;

/// <summary>
/// How many lines a text takes in a width (ADR-0872): the height of a row whose rows are .NET's is counted here, and the
/// Script Core breaks the lines it paints by the same rules at the same places (<c>columns/wrapped-text.ts</c>), which
/// <c>tests/cases/columns/wrapped-text.json</c> holds the two to. Nothing is measured from a layout.
/// </summary>
internal sealed class WrappedText(CellTextMetrics metrics)
{
    private const int LineFeed = '\n';
    private const int CarriageReturn = '\r';
    private const int ZeroWidthSpace = '\u200B';
    private const int ZeroWidthJoiner = '\u200D';

    // What never starts a line beside a character lines break around, and what never ends one there: the closing and the
    // opening marks, the small kana, the iteration and the prolonged sound marks (JIS X 4051's basic set).
    private static readonly SearchValues<char> NeverFirst = SearchValues.Create(
        "、。，．・：；？！゛゜ヽヾゝゞ々〻ー〜～…‥）］｝〕〉》」』】〙〗〟’”｠»ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ｡｣､･ｰﾞﾟｧｨｩｪｫｬｭｮｯ,.:;?!)]}%％℃");

    private static readonly SearchValues<char> NeverLast = SearchValues.Create("（［｛〔〈《「『【〘〖〝‘“｟«｢([{￥＄");

    // Each character's charge, kept beside the metrics that say it, since the same few hundred characters are charged once
    // for every row of a result. NaN stands for one not asked yet.
    private readonly double[] _charges = Uncharged();

    /// <summary>How many lines <paramref name="text"/> takes where <paramref name="roomPx"/> is the width its lines are
    /// broken in, charged by <paramref name="metrics"/>; more than <paramref name="atMost"/> answers one more than
    /// it.</summary>
    internal static int Count(string text, double roomPx, CellTextMetrics metrics, int atMost) => new WrappedText(metrics).Count(text, roomPx, atMost);

    /// <summary>How many lines <paramref name="text"/> takes in <paramref name="roomPx"/>, or one more than
    /// <paramref name="atMost"/> as soon as there are more than that.</summary>
    /// <remarks>
    /// A line breaks where the text says so, after a space, after a hyphen inside a word that no digit follows, and on
    /// either side of a character of a script written without spaces, short of the marks that never start or end a line. A
    /// word wider than the room breaks between two of its characters. Spaces at the end of a line hang.
    /// </remarks>
    internal int Count(string text, double roomPx, int atMost)
    {
        ArgumentNullException.ThrowIfNull(text);
        var lines = 1;
        var start = 0;
        var x = 0d;
        // The last place the line may break before, and how far the line reached there; none is -1.
        var breakAt = -1;
        var xAtBreak = 0d;
        var previous = -1;
        var hyphened = false;
        for (var i = 0; i < text.Length;)
        {
            var c = char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1])
                ? char.ConvertToUtf32(text[i], text[i + 1]) : text[i];
            var next = i + (c > 0xFFFF ? 2 : 1);
            if (c is LineFeed or CarriageReturn)
            {
                if (c == CarriageReturn && next < text.Length && text[next] == LineFeed)
                    next += 1;
                lines += 1;
                if (lines > atMost)
                    return lines;
                start = next;
                x = 0;
                breakAt = -1;
                previous = -1;
                hyphened = false;
                i = next;
                continue;
            }
            var joined = Joins(c) || previous == ZeroWidthJoiner;
            var width = joined || c == ZeroWidthSpace ? 0 : ChargeOf(c == '\t' ? ' ' : c);
            var hanging = Hangs(c);
            if (i > start && !joined && !hanging
                && (Hangs(previous) || previous == ZeroWidthSpace || (hyphened && c is not (>= '0' and <= '9'))
                    || ((BreaksAround(c) || BreaksAround(previous)) && !In(NeverFirst, c) && !In(NeverLast, previous))))
            {
                breakAt = i;
                xAtBreak = x;
            }
            x += width;
            var room = hanging ? double.PositiveInfinity : roomPx;
            while (x > room && i > start)
            {
                var at = breakAt > start ? breakAt : i;
                lines += 1;
                if (lines > atMost)
                    return lines;
                x = at == i ? width : x - xAtBreak;
                start = at;
                breakAt = -1;
            }
            // A hyphen joins two halves of a word; one that starts a word, a sign or a bullet, stays with what it stands before.
            hyphened = c is '\u2013' or '\u2014' || (c == '-' && previous != -1 && !Hangs(previous) && previous != '-');
            if (!Joins(c) || c == ZeroWidthJoiner)
                previous = c;
            i = next;
        }
        return lines;
    }

    private double ChargeOf(int c)
    {
        if (c >= _charges.Length)
            return metrics.WidthOf(c);
        var charge = _charges[c];
        if (double.IsNaN(charge))
            _charges[c] = charge = metrics.WidthOf(c);
        return charge;
    }

    private static double[] Uncharged()
    {
        var charges = new double[0x10000];
        Array.Fill(charges, double.NaN);
        return charges;
    }

    private static bool In(SearchValues<char> glyphs, int c) => c is >= 0 and <= 0xFFFF && glyphs.Contains((char)c);

    /// <summary>Whether a line may break on either side of <paramref name="c"/>, as it may between two characters of a text
    /// written without spaces, and beside a pictograph.</summary>
    private static bool BreaksAround(int c) => CellTextMetrics.IsFullWidth(c) || c is (>= 0xFF61 and <= 0xFF9F) or (>= 0x1F300 and <= 0x1FAFF);

    /// <summary>Whether <paramref name="c"/> is drawn into the character before it: a combining mark, a variation selector, a
    /// joiner, a skin tone.</summary>
    private static bool Joins(int c) => c is (>= 0x300 and <= 0x36F) or (>= 0x20D0 and <= 0x20FF) or 0x3099 or 0x309A
        or ZeroWidthJoiner or (>= 0xFE00 and <= 0xFE0F) or (>= 0x1F3FB and <= 0x1F3FF);

    /// <summary>Whether <paramref name="c"/> hangs past the end of a line rather than starting the next.</summary>
    private static bool Hangs(int c) => c is ' ' or '\t' or '\u3000';
}
