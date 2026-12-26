using System.Globalization;
using System.Text;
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

    /// <summary>Names in a sentence, each in its quotes: <c>'a', 'b' and 'c'</c>.</summary>
    public static string Quoted(IEnumerable<string> names) => And(names.Select(name => $"'{name}'"));

    /// <summary><paramref name="text"/> on one line, whatever it holds: each run of control characters and line ends a space.</summary>
    public static string OneLine(string text) => Breaks().Replace(text, " ");

    /// <summary>A label out of the data on one line, a bar told apart from a table's, cut at <see cref="LabelLength"/>
    /// characters.</summary>
    public static string Label(string text)
    {
        var line = OneLine(text);
        return (line.Length > LabelLength ? $"{line[..LabelLength]}..." : line).Replace("|", "\\|", StringComparison.Ordinal);
    }

    /// <summary><paramref name="text"/> as JSON writes a string and nothing more, as JavaScript's <c>JSON.stringify</c>
    /// does: a quote, a backslash, a control character and a lone surrogate escaped, and every other character as it is, so
    /// that an AI reads a Formula or a name as the user typed it.</summary>
    public static string JsonText(string text)
    {
        var json = new StringBuilder("\"", text.Length + 2);
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            var paired = char.IsHighSurrogate(c) ? i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]) : i > 0 && char.IsHighSurrogate(text[i - 1]);
            json.Append(c switch
            {
                '"' => "\\\"",
                '\\' => "\\\\",
                '\b' => "\\b",
                '\f' => "\\f",
                '\n' => "\\n",
                '\r' => "\\r",
                '\t' => "\\t",
                _ when c < ' ' || (char.IsSurrogate(c) && !paired) => string.Create(CultureInfo.InvariantCulture, $"\\u{(int)c:x4}"),
                _ => c.ToString(),
            });
        }
        return json.Append('"').ToString();
    }

    // How many cells of a sheet an answer names, whatever it says of them.
    private const int CellsTold = 40;

    /// <summary>The first cells said, and how many more there are: only those are worked out.</summary>
    public static string Told<T>(IReadOnlyList<T> items, Func<T, string> say)
    {
        var more = items.Count - CellsTold;
        return string.Join("; ", items.Take(CellsTold).Select(say)) + (more > 0 ? string.Create(CultureInfo.InvariantCulture, $"; and {more:N0} more") : "");
    }

    [GeneratedRegex("[\\p{Cc}\\u2028\\u2029]+", RegexOptions.CultureInvariant)]
    private static partial Regex Breaks();
}
