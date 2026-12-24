using System.Collections.Concurrent;
using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>How a function reads <c>~</c>.</summary>
internal enum TildeReading
{
    /// <summary>SEARCH and the lookups take <c>~~</c> for <c>~</c>.</summary>
    EscapesItself,

    /// <summary>A criterion leaves a repeated <c>~</c> as it is.</summary>
    Literal,
}

/// <summary>
/// Whether one text is, or holds, another, where Excel's folding of their characters is not known (ADR-0047,
/// "Text beyond ASCII" of 2026-12-24).
/// <para>
/// Excel was asked how it folds ASCII, and for SEARCH eight characters more. For the rest it is not known whether it
/// tells a small letter from its capital, full width from half, Hiragana from Katakana, or a small kana from a large one;
/// nor whether a character and the mark that combines with it are one character or two, or a ligature its letters. So a
/// pattern is matched under every reading at either end: each such character as itself alone and as every character it
/// could be folded to, with those joined and with them apart. Where all give one answer, no folding between them gives
/// another, and that is the answer; where they do not, it is refused. At the wide end a sign not listed here, an emoji
/// among them, may be passed over, and any other character not listed is anything at all or nothing. The mappings are
/// written out, so the answer does not depend on an operating system's Unicode tables.
/// </para>
/// </summary>
internal static class TextSearch
{
    // In a reading's keys: any characters, or none. These five are no characters (Unicode's noncharacters), and one met
    // in a text equals nothing.
    private const char Anything = '\uFDD0';
    // In a pattern's keys: the one character '?' stands for.
    private const char OneCharacter = '\uFDD1';
    // In a reading's keys: a sign that may be passed over, and may equal another.
    private const char PassedOver = '\uFDD2';
    // In a pattern's keys and in a text's: a character that equals nothing.
    private const char StrayInPattern = '\uFDD3';
    private const char StrayInText = '\uFDD4';

    // One way to read characters: each folded to itself alone or to every character it could be, and joined ones as one or apart.
    private readonly record struct Reading(bool Wide, bool Joined);

    private static readonly Reading AsWritten = new(Wide: false, Joined: false);
    private static readonly Reading[] Apart = [AsWritten, new(Wide: true, Joined: false)];
    private static readonly Reading[] EitherWay = [.. Apart, new(Wide: false, Joined: true), new(Wide: true, Joined: true)];

    // A text's characters under a reading, and the index in the text each came from.
    private readonly record struct Keys(string Text, IReadOnlyList<int> Places);

    // One piece of a pattern: a character to match, or a wildcard.
    private readonly record struct Piece(char Character, bool Wild);

    /// <summary>
    /// Where SEARCH finds <paramref name="wanted"/> in <paramref name="within"/> from the index <paramref name="from"/>:
    /// <paramref name="place"/> is the index, or null where it does not. False where Excel's answer is not known.
    /// <c>*</c>, <c>?</c> and <c>~</c> are Excel's wildcards and their escape.
    /// </summary>
    public static bool TryFind(string wanted, string within, int from, out int? place)
    {
        var pieces = PiecesOf(wanted, TildeReading.EscapesItself);
        var text = within[from..];
        if (wanted.All(IsObservedInSearch) && within.All(IsObservedInSearch))
        {
            place = from + FirstPlace(ReadPattern(pieces, AsWritten, SearchFold), ReadText(text, AsWritten, SearchFold), AsWritten, static _ => true);
            return true;
        }
        var found = ReadingsFor(wanted, text).Select(reading => FirstPlace(ReadPattern(pieces, reading, SearchFold),
            ReadText(text, reading, SearchFold), reading, reading.Wide ? static _ => true : IsListed)).ToArray();
        place = from + found[0];
        return found.All(at => at == found[0]);
    }

    /// <summary>
    /// Matches whole texts against <paramref name="pattern"/>, as a criterion and an exact lookup do: true or false, or
    /// null where Excel's answer is not known. For a pattern and a text of which either holds a character beyond ASCII.
    /// </summary>
    public static Func<string, bool?> WholeTextMatcher(string pattern, TildeReading tilde)
    {
        var pieces = PiecesOf(pattern, tilde);
        var read = EitherWay.Select(reading => (Reading: reading, Keys: ReadPattern(pieces, reading, AsciiUpper))).ToArray();
        var literal = pieces.Any(p => p.Wild) ? null : string.Concat(pieces.Select(p => p.Character));
        var joins = CanBeJoined(pattern);
        return text =>
        {
            if (text == literal) return true;
            // What no wide reading matches, no narrow one does.
            var possible = Matches(text, wide: true);
            if (!possible.Contains(true)) return false;
            return possible.Contains(false) || Matches(text, wide: false).Contains(false) ? null : true;
        };

        bool[] Matches(string text, bool wide) =>
        [
            .. from r in read
               where r.Reading.Wide == wide && (!r.Reading.Joined || joins || CanBeJoined(text))
               select IsWhole(r.Keys, ReadText(text, r.Reading, AsciiUpper).Text, wide ? static _ => true : IsListed),
        ];
    }

    /// <summary>
    /// The text with every character as each one it could be folded with has it, and one not listed here as itself:
    /// full-width <c>ＴＲＵＥ</c> is <c>TRUE</c>.
    /// </summary>
    public static string WidestForm(string text) => string.Concat(text.Select(WidestFold));

    /// <summary>Whether every character of the text is ASCII.</summary>
    public static bool IsAscii(string text) => text.All(char.IsAscii);

    /// <summary>
    /// Whether the character is one whose foldings are written out here: a letter, a kana, an ideograph, a Hangul
    /// syllable or a sign of one UTF-16 unit.
    /// </summary>
    public static bool IsListed(char c) => IsObservedInSearch(c) || InRanges(c, ListedRanges);

    // ---- Patterns -------------------------------------------------------------------------------------------

    private static List<Piece> PiecesOf(string pattern, TildeReading tilde)
    {
        var pieces = new List<Piece>(pattern.Length);
        for (var i = 0; i < pattern.Length; i++)
        {
            var c = pattern[i];
            if (c == '~' && i + 1 < pattern.Length
                && (pattern[i + 1] is '*' or '?' || (pattern[i + 1] == '~' && tilde == TildeReading.EscapesItself)))
                pieces.Add(new(pattern[++i], Wild: false));
            else
                pieces.Add(new(c, Wild: c is '*' or '?'));
        }
        return pieces;
    }

    // The pattern's keys under a reading. At the wide end a full-width '＊' or '？' may be a wildcard, and after a '~' of
    // either width the character itself.
    private static string ReadPattern(List<Piece> pieces, Reading reading, Func<char, char> fold)
    {
        var keys = new StringBuilder();
        var run = new StringBuilder();
        for (var i = 0; i < pieces.Count; i++)
        {
            var (c, wild) = pieces[i];
            char? wildcard = wild ? (c == '*' ? Anything : OneCharacter)
                : reading.Wide && (c is '＊' or '？' || (c is '~' or '～' && i + 1 < pieces.Count && pieces[i + 1].Character is '*' or '?' or '＊' or '？'))
                    ? Anything
                    : null;
            if (wildcard is null)
            {
                run.Append(c);
                continue;
            }
            keys.Append(ReadText(run.ToString(), reading, fold, StrayInPattern).Text).Append(wildcard.Value);
            run.Clear();
        }
        return keys.Append(ReadText(run.ToString(), reading, fold, StrayInPattern).Text).ToString();
    }

    // ---- Texts ----------------------------------------------------------------------------------------------

    // The readings that can differ for the pattern and the text: joined or apart matters only where something can be joined.
    private static Reading[] ReadingsFor(string pattern, string text) => CanBeJoined(pattern) || CanBeJoined(text) ? EitherWay : Apart;

    private static bool CanBeJoined(string text)
    {
        foreach (var c in text)
            if (Of(c).Joins) return true;
        return false;
    }

    private static Keys ReadText(string text, Reading reading, Func<char, char> fold, char stray = StrayInText)
    {
        var keys = new StringBuilder(text.Length);
        var places = new List<int>(text.Length);
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            var at = i;
            // What a character and its combining mark are together is not written out here.
            if (i + 1 < text.Length && Of(text[i + 1]).Combines)
                keys.Append(reading.Wide ? Anything : reading.Joined || IsKey(c) ? stray : fold(c));
            else
            {
                if (reading.Joined && i + 1 < text.Length && Voiced(c, text[i + 1]) is { } kana)
                {
                    c = kana;
                    i++;
                }
                if (reading.Joined && LetterPair(c) is { } letters) keys.Append(letters);
                else keys.Append(KeyOf(c, reading, fold, stray));
            }
            while (places.Count < keys.Length) places.Add(at);
        }
        return new(keys.ToString(), places);
    }

    private static char KeyOf(char c, Reading reading, Func<char, char> fold, char stray)
    {
        if (IsKey(c)) return stray;
        if (reading.Wide) return Of(c).Widest;
        return reading.Joined && Of(c).Combines ? stray : fold(c);
    }

    // Whether a character met is one of the noncharacters above.
    private static bool IsKey(char c) => c is >= Anything and <= StrayInText;

    // What the readings ask of a character: its key at the wide end, apart from its neighbours; whether it combines with
    // the one before it (an accent, a voicing mark, a Hangul final); and whether it may be more or fewer characters than
    // one, alone or with the one before it.
    private readonly record struct Character(char Widest, bool Combines, bool Joins);

    // Worked out once for each character met.
    private static readonly ConcurrentDictionary<char, Character> Characters = new();

    private static Character Of(char c) => Characters.GetOrAdd(c, static c =>
    {
        var combines = InRanges(c, CombiningRanges);
        return new(IsListed(c) ? WidestFold(c) : IsUnlistedSign(c) && !combines ? PassedOver : Anything, combines,
            Joins: combines || LetterPair(c) is not null || c is Voicing or SemiVoicing);
    });

    /// <summary>
    /// Whether a character not listed is a sign and no letter: an arrow, a tick, an emoji, a rare ideograph's half, a
    /// joiner. A mathematical letter's half is not.
    /// </summary>
    public static bool IsUnlistedSign(char c) =>
        c is (>= '\uD800' and <= '\uDFFF' and not '\uD835') or (>= '\u200B' and <= '\u200F') or (>= '\u2190' and <= '\u245F')
            or (>= '\u2500' and <= '\u2BFF') or (>= '\uFE00' and <= '\uFE0F') or '\uFEFF';

    // ---- Matching -------------------------------------------------------------------------------------------

    private static bool IsWhole(string pattern, string text, Func<char, bool> oneStandsFor)
    {
        if (!IsOpen(pattern) && !IsOpen(text)) return pattern == text;
        var ends = new bool[text.Length + 1];
        ends[text.Length] = true;
        for (var t = text.Length - 1; t >= 0 && MayBeNothing(text[t]); t--) ends[t] = true;
        return MatchesFrom(pattern, text, oneStandsFor, ends)[0];
    }

    private static bool MayBeNothing(char key) => key is Anything or PassedOver;

    // Whether the keys hold one that stands for more than itself.
    private static bool IsOpen(string keys) => keys.AsSpan().ContainsAny(Anything, OneCharacter, PassedOver);

    // The first index of the text the pattern matches from, whatever follows the match; inside a ligature's letters only
    // at the wide end.
    private static int? FirstPlace(string pattern, Keys text, Reading reading, Func<char, bool> oneStandsFor)
    {
        var ends = new bool[text.Text.Length + 1];
        Array.Fill(ends, true);
        var from = MatchesFrom(pattern, text.Text, oneStandsFor, ends);
        for (var k = 0; k < text.Places.Count; k++)
            if (from[k] && (reading.Wide || k == 0 || text.Places[k] != text.Places[k - 1])) return text.Places[k];
        return null;
    }

    // Whether the pattern matches the text from each index of it, given where a finished pattern may stand. A suffix of
    // the pattern is matched at every index, from its last character to its first.
    private static bool[] MatchesFrom(string pattern, string text, Func<char, bool> oneStandsFor, bool[] ends)
    {
        var next = ends;
        for (var p = pattern.Length - 1; p >= 0; p--)
        {
            var c = pattern[p];
            var skipped = MayBeNothing(c);
            var current = new bool[text.Length + 1];
            current[text.Length] = skipped && next[text.Length];
            for (var t = text.Length - 1; t >= 0; t--)
            {
                var at = text[t];
                if (c == Anything || at == Anything) current[t] = next[t] || current[t + 1];
                else if ((skipped && next[t]) || (at == PassedOver && current[t + 1])) current[t] = true;
                else current[t] = next[t + 1] && (c == OneCharacter ? oneStandsFor(at) : c == at);
            }
            next = current;
        }
        return next;
    }

    // ---- Characters -----------------------------------------------------------------------------------------

    private static bool InRanges(char c, (char First, char Last)[] ranges)
    {
        foreach (var (first, last) in ranges)
            if (c >= first && c <= last) return true;
        return false;
    }

    // ASCII and the characters Excel's SEARCH was asked about on 2026-10-03.
    private static bool IsObservedInSearch(char c) => char.IsAscii(c) || c is 'é' or 'É' or 'ß' or 'ı' or 'İ' or 'σ' or 'ς' or 'Σ';

    private static char AsciiUpper(char c) => c is >= 'a' and <= 'z' ? (char)(c - 32) : c;

    // The folding observed in SEARCH: dotless i does not equal i, although UPPER maps both to I.
    private static char SearchFold(char c) => c switch
    {
        'é' => 'É',
        'σ' or 'ς' => 'Σ',
        _ => AsciiUpper(c),
    };

    private static readonly (char First, char Last)[] CombiningRanges =
    [
        ('\u0300', '\u036F'), ('\u0483', '\u0489'), ('\u1160', '\u11FF'), ('\u1AB0', '\u1AFF'), ('\u1DC0', '\u1DFF'), ('\u20D0', '\u20FF'),
        ('\u3099', '\u309A'), ('\uFE20', '\uFE2F'),
    ];

    // The characters beyond ASCII whose foldings are written out below: letters, kana, ideographs, Hangul and signs of one
    // UTF-16 unit. The most met first: ideographs, Hiragana, Katakana, the full-width and half-width forms, Hangul.
    private static readonly (char First, char Last)[] ListedRanges =
    [
        ('\u4E00', '\u9FFF'), ('\u3041', '\u3096'), ('\u30A1', '\u30FE'), ('\uFF01', '\uFF9F'), ('\uAC00', '\uD7A3'),
        ('\u00A0', '\u00A9'), ('\u00AB', '\u00AC'), ('\u00AE', '\u00B1'), ('\u00B4', '\u00B4'), ('\u00B6', '\u00B8'), ('\u00BB', '\u00BB'),
        ('\u00BF', '\u00FF'), ('\u0152', '\u0153'), ('\u0178', '\u0178'), ('\u0400', '\u045F'), ('\u2010', '\u2015'), ('\u2018', '\u201E'),
        ('\u2020', '\u2022'), ('\u2026', '\u2026'), ('\u2030', '\u2030'), ('\u2032', '\u2033'), ('\u203B', '\u203B'), ('\u20A9', '\u20A9'),
        ('\u20AC', '\u20AC'), ('\u2116', '\u2116'), ('\u2122', '\u2122'), ('\u2190', '\u2193'), ('\u2460', '\u2473'), ('\u2500', '\u257F'),
        ('\u25A0', '\u25FF'), ('\u2600', '\u2606'), ('\u3000', '\u3003'), ('\u3005', '\u3015'), ('\u301C', '\u301C'), ('\u309B', '\u309E'),
        ('\u3400', '\u4DBF'), ('\uFFE0', '\uFFE6'),
    ];

    private const string HalfWidthKana = "ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン";
    private const string HalfWidthMarks = "。「」、・";
    private const string FullWidthSigns = "¢£¬¯¦¥₩";
    private const string SmallKana = "ぁぃぅぇぉっゃゅょゎゕゖ";
    private const string LargeKana = "あいうえおつやゆよわかけ";
    private const char Voicing = 'ﾞ';
    private const char SemiVoicing = 'ﾟ';

    // The letters a ligature may be read as, in the capitals both foldings give.
    private static string? LetterPair(char c) => c switch
    {
        'ß' => "SS",
        'Æ' or 'æ' => "AE",
        'Œ' or 'œ' => "OE",
        'Þ' or 'þ' => "TH",
        _ => null,
    };

    // One key for every character c could be folded with: its capital, its other width, its other kana and its other size.
    private static char WidestFold(char c) => c switch
    {
        '\u00A0' or '\u3000' => ' ',
        '\u301C' => '~',
        >= '\uFF01' and <= '\uFF5E' => AsciiUpper((char)(c - 0xFEE0)),
        >= '\uFF61' and <= '\uFF65' => HalfWidthMarks[c - 0xFF61],
        >= '\uFF66' and <= '\uFF9D' => WidestKana(HalfWidthKana[c - 0xFF66]),
        Voicing => '゛',
        SemiVoicing => '゜',
        >= '\uFFE0' and <= '\uFFE6' => FullWidthSigns[c - 0xFFE0],
        >= '\u3041' and <= '\u30FE' => WidestKana(c),
        >= '\u00E0' and <= '\u00FE' and not '\u00F7' => (char)(c - 0x20),
        '\u00FF' => 'Ÿ',
        'œ' => 'Œ',
        'ı' or 'İ' => 'I',
        'σ' or 'ς' => 'Σ',
        >= '\u0430' and <= '\u044F' => (char)(c - 0x20),
        >= '\u0450' and <= '\u045F' => (char)(c - 0x50),
        _ => AsciiUpper(c),
    };

    private static char WidestKana(char c)
    {
        var hiragana = c is (>= '\u30A1' and <= '\u30F6') or (>= '\u30FD' and <= '\u30FE') ? (char)(c - 0x60) : c;
        var small = SmallKana.IndexOf(hiragana);
        return small < 0 ? hiragana : LargeKana[small];
    }

    // The full-width kana a half-width one and the voicing mark after it are, or null where they are not one.
    private static char? Voiced(char kana, char mark)
    {
        if (mark is not (Voicing or SemiVoicing) || kana is < '\uFF66' or > '\uFF9D') return null;
        var full = HalfWidthKana[kana - 0xFF66];
        if ("ハヒフヘホ".Contains(full)) return (char)(full + (mark == Voicing ? 1 : 2));
        if (mark == SemiVoicing) return null;
        if ("カキクケコサシスセソタチツテト".Contains(full)) return (char)(full + 1);
        return full switch { 'ウ' => 'ヴ', 'ワ' => 'ヷ', 'ヲ' => 'ヺ', _ => null };
    }
}
