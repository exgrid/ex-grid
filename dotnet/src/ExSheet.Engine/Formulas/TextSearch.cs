namespace ExSheet.Engine.Formulas;

/// <summary>
/// Where SEARCH finds one text in another (ADR-0047, "Characters beyond the observed alphabet" of 2026-12-24).
/// </summary>
/// <remarks>
/// Excel's folding was observed for ASCII and eight more characters. For the rest it is not known whether Excel tells a
/// small letter from its capital, full width from half, Hiragana from Katakana or a small kana from a large one. So a
/// text holding any of them is searched twice: once with each such character equal to itself alone, and once with it
/// equal to every one it could be folded to. Where the two agree, no folding between them gives another answer, and
/// that is the answer; where they do not, it is refused. The mappings are written out, so the answer does not depend on
/// an operating system's Unicode tables.
/// </remarks>
internal static class TextSearch
{
    private const string HalfWidthKana = "ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン";
    private const string HalfWidthMarks = "。「」、・";
    private const string FullWidthSigns = "¢£¬¯¦¥₩";
    private const string SmallKana = "ぁぃぅぇぉっゃゅょゎゕゖ";
    private const string LargeKana = "あいうえおつやゆよわかけ";
    private const char Voicing = '\uFF9E';
    private const char SemiVoicing = '\uFF9F';

    /// <summary>
    /// The first index of <paramref name="wanted"/> in <paramref name="within"/> from <paramref name="from"/>, null where
    /// it is not there. False where Excel's answer is not known. <c>*</c>, <c>?</c> and <c>~</c> are Excel's wildcards and
    /// their escape.
    /// </summary>
    public static bool TryFind(string wanted, string within, int from, out int? found)
    {
        found = null;
        if (!wanted.All(IsAdmitted) || !within.All(IsAdmitted)) return false;
        var pattern = PatternOf(wanted);
        var searched = Enumerable.Range(from, within.Length - from).Select(i => (Key: within[i], At: i)).ToList();
        found = FirstMatch(pattern, searched, ObservedFold);
        if (wanted.All(IsObserved) && within.All(IsObserved)) return true;
        // A half-width kana and the voicing mark after it are one full-width character, and ? stands for one character:
        // which of the two it takes is not known.
        var joined = Joined(searched);
        if (joined.Count != searched.Count && pattern.Any(unit => unit is { Wild: true, Key: '?' })) return false;
        return FirstMatch(Joined(pattern), joined, WidestFold) == found;
    }

    private static List<(char Key, bool Wild)> PatternOf(string wanted)
    {
        var units = new List<(char Key, bool Wild)>();
        for (var i = 0; i < wanted.Length; i++)
        {
            var c = wanted[i];
            if (c == '~' && i + 1 < wanted.Length && wanted[i + 1] is '*' or '?' or '~')
                units.Add((wanted[++i], false));
            else
                units.Add((c, c is '*' or '?'));
        }
        return units;
    }

    /// <summary>
    /// A suffix of the pattern is matched at every place of the text. Once the pattern ends, remaining text is allowed:
    /// SEARCH finds a substring, unlike a full-cell criterion.
    /// </summary>
    private static int? FirstMatch(List<(char Key, bool Wild)> pattern, List<(char Key, int At)> text, Func<char, char> fold)
    {
        var keys = text.Select(unit => fold(unit.Key)).ToArray();
        var next = new bool[text.Count + 1];
        var current = new bool[text.Count + 1];
        Array.Fill(next, true);
        for (var p = pattern.Count - 1; p >= 0; p--)
        {
            var (c, wild) = pattern[p];
            var star = wild && c == '*';
            var key = fold(c);
            current[text.Count] = star && next[text.Count];
            for (var t = text.Count - 1; t >= 0; t--)
                current[t] = star ? next[t] || current[t + 1] : next[t + 1] && (wild || key == keys[t]);
            (current, next) = (next, current);
        }
        for (var t = 0; t < text.Count; t++)
            if (next[t]) return text[t].At;
        return null;
    }

    private static List<(char Key, int At)> Joined(List<(char Key, int At)> text)
    {
        var joined = new List<(char Key, int At)>();
        foreach (var unit in text)
        {
            if (joined.Count > 0 && Voiced(joined[^1].Key, unit.Key) is { } one) joined[^1] = (one, joined[^1].At);
            else joined.Add(unit);
        }
        return joined;
    }

    private static List<(char Key, bool Wild)> Joined(List<(char Key, bool Wild)> pattern)
    {
        var joined = new List<(char Key, bool Wild)>();
        foreach (var unit in pattern)
        {
            if (joined.Count > 0 && Voiced(joined[^1].Key, unit.Key) is { } one) joined[^1] = (one, false);
            else joined.Add(unit);
        }
        return joined;
    }

    /// <summary>The full-width kana a half-width one and the voicing mark after it are, or null where they are not one.</summary>
    private static char? Voiced(char kana, char mark)
    {
        if (mark is not (Voicing or SemiVoicing) || kana is < '\uFF66' or > '\uFF9D') return null;
        var full = HalfWidthKana[kana - 0xFF66];
        if ("ハヒフヘホ".Contains(full)) return (char)(full + (mark == Voicing ? 1 : 2));
        if (mark == SemiVoicing) return null;
        if ("カキクケコサシスセソタチツテト".Contains(full)) return (char)(full + 1);
        return full switch { 'ウ' => 'ヴ', 'ワ' => 'ヷ', 'ヲ' => 'ヺ', _ => null };
    }

    /// <summary>ASCII and the characters Excel was asked about on 2026-10-03.</summary>
    private static bool IsObserved(char c) => char.IsAscii(c) || c is
        'é' or 'É' or 'ß' or 'ı' or 'İ' or 'σ' or 'ς' or 'Σ';

    /// <summary>The folding observed: dotless i does not equal i, although UPPER maps both to I.</summary>
    private static char ObservedFold(char c) => c switch
    {
        >= 'a' and <= 'z' => (char)(c - 32),
        'é' => 'É',
        'σ' or 'ς' => 'Σ',
        _ => c,
    };

    /// <summary>
    /// The characters answered: those observed, and beyond them letters, kana, ideographs, Hangul and signs of one UTF-16 unit.
    /// </summary>
    private static bool IsAdmitted(char c) => IsObserved(c) || c is
        >= '\u00A0' and <= '\u00A9' or '\u00AB' or '\u00AC' or >= '\u00AE' and <= '\u00B1' or '\u00B4' or >= '\u00B6' and <= '\u00B8'
        or '\u00BB' or >= '\u00BF' and <= '\u00FF' or '\u0152' or '\u0153' or '\u0178' or >= '\u0400' and <= '\u045F'
        or >= '\u2010' and <= '\u2015' or >= '\u2018' and <= '\u201E' or >= '\u2020' and <= '\u2022' or '\u2026' or '\u2030'
        or '\u2032' or '\u2033' or '\u203B' or '\u20A9' or '\u20AC' or '\u2116' or '\u2122' or >= '\u2190' and <= '\u2193'
        or >= '\u2460' and <= '\u2473' or >= '\u2500' and <= '\u257F' or >= '\u25A0' and <= '\u25FF' or >= '\u2600' and <= '\u2606'
        or >= '\u3000' and <= '\u3003' or >= '\u3005' and <= '\u3015' or '\u301C' or >= '\u3041' and <= '\u3096'
        or >= '\u309B' and <= '\u309E' or >= '\u30A1' and <= '\u30FE' or >= '\u3400' and <= '\u4DBF' or >= '\u4E00' and <= '\u9FFF'
        or >= '\uAC00' and <= '\uD7A3' or >= '\uFF01' and <= '\uFF9F' or >= '\uFFE0' and <= '\uFFE6';

    /// <summary>
    /// One key for every character <paramref name="c"/> could be folded with: its capital, its other width, its other
    /// kana and its other size.
    /// </summary>
    private static char WidestFold(char c) => c switch
    {
        '\u00A0' or '\u3000' => ' ',
        >= '\uFF01' and <= '\uFF5E' => ObservedFold((char)(c - 0xFEE0)),
        >= '\uFF61' and <= '\uFF65' => HalfWidthMarks[c - 0xFF61],
        >= '\uFF66' and <= '\uFF9D' => WidestKana(HalfWidthKana[c - 0xFF66]),
        Voicing => '゛',
        SemiVoicing => '゜',
        >= '\uFFE0' and <= '\uFFE6' => FullWidthSigns[c - 0xFFE0],
        >= '\u3041' and <= '\u30FE' => WidestKana(c),
        '\u00F7' => c,
        >= '\u00E0' and <= '\u00FE' => (char)(c - 0x20),
        'ÿ' => 'Ÿ',
        'œ' => 'Œ',
        >= '\u0430' and <= '\u044F' => (char)(c - 0x20),
        >= '\u0450' and <= '\u045F' => (char)(c - 0x50),
        _ => ObservedFold(c),
    };

    private static char WidestKana(char c)
    {
        var hiragana = c is >= '\u30A1' and <= '\u30F6' or >= '\u30FD' and <= '\u30FE' ? (char)(c - 0x60) : c;
        var small = SmallKana.IndexOf(hiragana);
        return small < 0 ? hiragana : LargeKana[small];
    }
}
