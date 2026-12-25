using System.Globalization;
using System.Text.RegularExpressions;

namespace ExChart.Engine;

/// <summary>A text broken into lines no wider than a width, by the font's estimates, as every label's width is (ADR-0021).</summary>
internal static partial class WrappedText
{
    // A stretch of spaces; a letter of a script written without them, with the closing marks no line begins with; or a word.
    [GeneratedRegex(@"\s+|[\u2e80-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef][\u3001\u3002\u300d\u300f\u3011\uff01\uff09\uff0c\uff0e\uff1f\u30fc\u2026]*|[^\s\u2e80-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+")]
    private static partial Regex Pieces();

    /// <summary>The text in lines no wider than <paramref name="width"/>, or null where a word of it is wider than a line: none is broken.</summary>
    public static List<string>? WholeWords(string text, double width, Func<string, double> textWidth) =>
        Pieces().Matches(text).Any(m => textWidth(m.Value.Trim()) > width) ? null : Of(text, width, textWidth);

    /// <summary>What stands between the text's spaces.</summary>
    public static string[] Words(string text) => Spaces().Split(text);

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    /// <summary>The text in lines no wider than <paramref name="width"/>: broken at its spaces, between the letters of a script written without them, and inside a word that is wider than a line.</summary>
    public static List<string> Of(string text, double width, Func<string, double> textWidth)
    {
        var lines = new List<string>();
        var line = "";
        foreach (Match match in Pieces().Matches(text))
        {
            if (textWidth(match.Value.Trim()) <= width)
                Add(match.Value);
            else
                for (var letters = StringInfo.GetTextElementEnumerator(match.Value); letters.MoveNext();)
                    Add(letters.GetTextElement());
        }
        if (line.Length > 0) lines.Add(line.TrimEnd());
        return lines;

        void Add(string piece)
        {
            if (line.Length > 0 && textWidth((line + piece).TrimEnd()) > width)
            {
                lines.Add(line.TrimEnd());
                line = "";
            }
            line = line.Length == 0 ? piece.TrimStart() : line + piece;
        }
    }
}
