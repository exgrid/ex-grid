using System.Globalization;
using System.Text.RegularExpressions;

namespace ExBoard;

/// <summary>How a Board's sentences to an AI write a count, a list and a name out of the data: the Script Core's
/// <c>words.ts</c>.</summary>
internal static partial class Words
{
    /// <summary>How many characters of a label out of the data an AI is told, before <c>...</c>.</summary>
    public const int LabelLength = 40;

    /// <summary>A count and its noun: <c>1 row</c>, <c>1,234 rows</c>.</summary>
    public static string Count(long count, string noun) => string.Create(CultureInfo.InvariantCulture, $"{count:N0} {noun}{(count == 1 ? "" : "s")}");

    /// <summary>A list in a sentence: <c>a, b and c</c>.</summary>
    public static string And(IEnumerable<string> items)
    {
        var list = items.ToList();
        return list.Count switch
        {
            0 => "nothing",
            1 => list[0],
            _ => $"{string.Join(", ", list.Take(list.Count - 1))} and {list[^1]}",
        };
    }

    /// <summary><paramref name="text"/> on one line, whatever it holds: each run of control characters and line ends a space.</summary>
    public static string OneLine(string text) => Breaks().Replace(text, " ");

    /// <summary>A label out of the data on one line, a bar told apart from a table's, cut at <see cref="LabelLength"/>
    /// characters.</summary>
    public static string Label(string text)
    {
        var line = OneLine(text);
        return (line.Length > LabelLength ? $"{line[..LabelLength]}..." : line).Replace("|", "\\|", StringComparison.Ordinal);
    }

    [GeneratedRegex("[\\p{Cc}\\u2028\\u2029]+", RegexOptions.CultureInvariant)]
    private static partial Regex Breaks();
}
