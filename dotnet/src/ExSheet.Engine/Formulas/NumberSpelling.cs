using System.Globalization;
using System.Text.RegularExpressions;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// Whether a text could spell a number, a date or a time, where Excel's reading of it is not known (ADR-0047, "Text
/// beyond ASCII" of 2026-12-24). A criterion, and a text cell a number criterion meets, are read as numbers where they
/// spell one, and Excel was asked that of ASCII digits alone. A text that could spell one in some culture is not decided
/// here; every other text is text, whatever Excel reads. The characters are written out, as <see cref="TextSearch"/>'s are.
/// </summary>
internal static partial class NumberSpelling
{
    // Every character a number's digits are written with.
    private const string Digits = "0123456789０１２３４５６７８９〇一二三四五六七八九十百千万億元";

    // Spaces, signs, currencies, and the words Japanese, Chinese and Korean write a date, a time or an amount with.
    private const string Signs = " \t\r\n\u00A0　+-.,/:%$()'\"＋－．，／：％＄（）＇＂‐‑‒–—―−、。・¢£¤¥€₩￠￡￥￦"
        + "年月日時分秒午前後上下明治大正昭和平成令曜火水木金土円圓圆元时時點点년월일시분초오전후원";

    /// <summary>Whether the text could spell a number, a date or a time in some culture.</summary>
    public static bool IsPossible(string text)
    {
        var digit = false;
        foreach (var c in text)
        {
            // Another script's digits are among the characters not listed.
            if (Digits.Contains(c) || c is >= '①' and <= '⑳' || (!TextSearch.IsListed(c) && !TextSearch.IsUnlistedSign(c))) digit = true;
            else if (!Signs.Contains(c) && !IsLetterOfMonth(c)) return false;
        }
        return digit;
    }

    // A Latin or Cyrillic letter of either width: a month's name, an exponent, a currency's code.
    private static bool IsLetterOfMonth(char c) =>
        c is (>= 'A' and <= 'Z') or (>= 'a' and <= 'z') or (>= 'Ａ' and <= 'Ｚ') or (>= 'ａ' and <= 'ｚ')
            or (>= 'À' and <= 'ÿ') or (>= 'Ѐ' and <= 'џ') or 'Œ' or 'œ' or 'Ÿ';

    [GeneratedRegex("^(?:([0-9]{2}|[0-9]{4})年)?(?:([0-9]{1,2})月)?(?:([0-9]{1,2})日)?(?:([0-9]{1,2})時)?(?:([0-9]{1,2})分)?(?:([0-9]{1,2})秒)?\\z",
        RegexOptions.CultureInvariant)]
    private static partial Regex Moment();

    private static readonly (int Least, int Most)[] Ranges = [(0, 9999), (1, 12), (1, 31), (0, 23), (0, 59), (0, 59)];

    /// <summary>
    /// Whether the two texts are different dates or times written with the same of 年, 月, 日, 時, 分 and 秒, each number in
    /// its range: whichever way Excel reads them, as text or as numbers, they are not equal. <c>1月</c> and <c>2月</c> are.
    /// </summary>
    public static bool AreDifferentMoments(string left, string right)
    {
        if (MomentOf(left) is not { } a || MomentOf(right) is not { } b) return false;
        // A year of two digits may be one of four.
        if (a.Zip(b).Any(p => p.First is null != p.Second is null) || a[0]?.Digits != b[0]?.Digits) return false;
        return a.Zip(b).Any(p => p.First?.Number != p.Second?.Number);
    }

    // The numbers of a moment, each null where it is not written, or null for a text that is none.
    private static (int Number, int Digits)?[]? MomentOf(string text)
    {
        var match = Moment().Match(string.Concat(text.Select(c => c is >= '０' and <= '９' ? (char)(c - 0xFEE0) : c)));
        if (!match.Success) return null;
        var parts = new (int Number, int Digits)?[Ranges.Length];
        for (var i = 0; i < parts.Length; i++)
        {
            var group = match.Groups[i + 1];
            if (!group.Success) continue;
            var number = int.Parse(group.ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
            if (number < Ranges[i].Least || number > Ranges[i].Most) return null;
            parts[i] = (number, group.Length);
        }
        return parts;
    }
}
