using System.Globalization;
using System.Text;

namespace ExSheet.Engine;

/// <summary>
/// The locale a Number Format names in brackets, <c>[$-411]</c> or <c>[$€-407]</c>, and what follows from it
/// (ADR-0830): the language of a date's names, the Japanese eras, and the two codes that stand for the system's own
/// long date and time.
/// </summary>
/// <param name="Names">The culture whose month and day names the section shows, or <see langword="null"/> for a locale the engine holds no names of.</param>
/// <param name="IsGregorian">Whether dates under it are the Gregorian calendar's in Western digits, which is all the engine writes.</param>
/// <param name="WritesFirstYear">Whether an era's first year is written <c>元</c>, as <c>[$-ja-JP-x-gannen]</c> asks.</param>
/// <param name="System">The system's own long date (<c>longDate</c>, <c>[$-F800]</c>) or time (<c>longTime</c>, <c>[$-F400]</c>), shown in place of the codes the section spells.</param>
internal sealed record NumberFormatLocale(CultureInfo? Names, bool IsGregorian, bool WritesFirstYear = false, string? System = null)
{
    /// <summary>The locales whose names both engines hold, by the number Windows gives them.</summary>
    private static readonly Dictionary<int, string> HeldById = new() { [0x0409] = "en-US", [0x0809] = "en-GB", [0x0407] = "de-DE", [0x0411] = "ja-JP", [0x040C] = "fr-FR" };

    /// <summary>The primary language of English, whose month and day names no region changes.</summary>
    private const int English = 0x09;

    /// <summary>
    /// The primary languages Windows writes dates of in another calendar or other digits by default: Arabic, Thai,
    /// Urdu, Persian, Hindi, Divehi, Pashto and Dari.
    /// </summary>
    private static readonly HashSet<int> OtherCalendars = [0x01, 0x1E, 0x20, 0x29, 0x39, 0x65, 0x63, 0x8C];

    private static CultureInfo Held(string name) => HeldCulture.Of(CultureInfo.GetCultureInfo(name));

    /// <summary>The locale a bracket names after its <c>-</c>: a hexadecimal number, or a BCP 47 tag; or <see langword="null"/> for one that is neither.</summary>
    internal static NumberFormatLocale? Named(string named)
    {
        if (named.Length is >= 1 and <= 4 && named.All(char.IsAsciiHexDigit))
        {
            var id = int.Parse(named, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture);
            if (id == 0xF800) return new(null, true, System: "longDate");
            if (id == 0xF400) return new(null, true, System: "longTime");
            var language = id & 0x3FF;
            var names = HeldById.TryGetValue(id, out var held) ? Held(held) : language == English ? Held("en-US") : null;
            return new(names, !OtherCalendars.Contains(language));
        }
        if (named.Equals("ja-JP-x-gannen", StringComparison.OrdinalIgnoreCase)) return new(Held("ja-JP"), true, WritesFirstYear: true);
        return HeldById.Values.FirstOrDefault(tag => tag.Equals(named, StringComparison.OrdinalIgnoreCase)) is { } tagged ? new(Held(tagged), true) : null;
    }

    /// <summary>The Japanese eras from the first serial on, the newest first, each with its first day and what one, two and three <c>g</c> show.</summary>
    private static readonly (int From, int Year, string[] Names)[] Eras =
    [
        (43_586, 2019, ["R", "令", "令和"]),
        (32_516, 1989, ["H", "平", "平成"]),
        (9_856, 1926, ["S", "昭", "昭和"]),
        (4_595, 1912, ["T", "大", "大正"]),
        (0, 1868, ["M", "明", "明治"]),
    ];

    /// <summary>The Japanese era a serial falls in, its names, and the year of it that <paramref name="year"/> is.</summary>
    internal static (string[] Names, int Year) EraOf(int serial, int year)
    {
        var era = Array.Find(Eras, e => serial >= e.From);
        return (era.Names, year - era.Year + 1);
    }

    /// <summary>The code the system's long date or long time spells under a culture.</summary>
    internal static string SystemCode(string system, CultureInfo culture) => system == "longTime"
        // ICU parts the time from its half of the day by a narrow space, where Windows, which Excel reads, writes a plain one.
        ? CodeOf(culture.DateTimeFormat.LongTimePattern.Replace('\u202F', ' '))
        : culture.Name switch
        {
            // What Windows' regional settings give the cultures both engines hold.
            "" => "dddd, dd mmmm yyyy",
            "en-US" => "dddd, mmmm d, yyyy",
            "en-GB" => "dd mmmm yyyy",
            "de-DE" => "dddd, d. mmmm yyyy",
            "ja-JP" => "yyyy\"年\"m\"月\"d\"日\"",
            "fr-FR" => "dddd d mmmm yyyy",
            _ => CodeOf(culture.DateTimeFormat.LongDatePattern),
        };

    /// <summary>One of .NET's custom date and time patterns as a format code: its own letters, the rest quoted.</summary>
    private static string CodeOf(string pattern)
    {
        var code = new StringBuilder();
        for (var i = 0; i < pattern.Length; i++)
        {
            var c = pattern[i];
            if (c is '\'' or '"')
            {
                var close = pattern.IndexOf(c, i + 1);
                if (close < 0) close = pattern.Length;
                code.Append('"').Append(pattern, i + 1, close - i - 1).Append('"');
                i = close;
            }
            else if (c == 't')
            {
                while (i + 1 < pattern.Length && pattern[i + 1] == 't') i++;
                code.Append("AM/PM");
            }
            else if (c is 'd' or 'M' or 'y' or 'H' or 'h' or 'm' or 's') code.Append(char.ToLowerInvariant(c));
            else if (c == '\\' && i + 1 < pattern.Length) code.Append('\\').Append(pattern[++i]);
            else code.Append('\\').Append(c);
        }
        return code.ToString();
    }
}
