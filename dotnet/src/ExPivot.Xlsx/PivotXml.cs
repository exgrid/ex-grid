using System.Globalization;
using System.Text;

namespace ExPivot.Xlsx;

/// <summary>
/// The XML of a PivotTable's two parts (ADR-0889), written as the file layer writes every other: an empty element closed as
/// <c> /&gt;</c>, an attribute's special characters escaped, and text XML cannot carry as ECMA-376 escapes it
/// (<c>_xHHHH_</c>). <c>@ex-grid/pivot-xlsx</c>'s <c>xml.ts</c> writes the same text.
/// </summary>
internal static class PivotXml
{
    /// <summary>One element's text: its attributes in order, one that is null left out, then its children's texts.</summary>
    public static string Element(string name, IEnumerable<(string Name, string? Value)> attributes, params IEnumerable<string> children)
    {
        var text = new StringBuilder("<").Append(name);
        foreach (var (key, value) in attributes)
        {
            if (value is not null)
                Escape(text.Append(' ').Append(key).Append("=\""), value).Append('"');
        }
        var inside = string.Concat(children);
        return (inside.Length == 0 ? text.Append(" />") : text.Append('>').Append(inside).Append("</").Append(name).Append('>')).ToString();
    }

    /// <summary>An element holding <paramref name="children"/> and their count, or nothing for none.</summary>
    public static string Group(string name, IReadOnlyCollection<string> children)
        => children.Count == 0 ? "" : Element(name, [("count", Text(children.Count))], children);

    /// <summary>A flag as a file writes it, left out where it stands at its default.</summary>
    public static string? Flag(bool value, bool whenLeftOut) => value == whenLeftOut ? null : value ? "1" : "0";

    public static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);

    private static StringBuilder Escape(StringBuilder text, string value)
    {
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            switch (c)
            {
                case '&': text.Append("&amp;"); break;
                case '<': text.Append("&lt;"); break;
                case '>': text.Append("&gt;"); break;
                case '"': text.Append("&quot;"); break;
                case '\t': text.Append("&#x9;"); break;
                case '\n': text.Append("&#xA;"); break;
                case '_' when LooksEscaped(value, i): text.Append("_x005F_"); break;
                case < ' ' or '\uFFFE' or '\uFFFF': text.Append(CultureInfo.InvariantCulture, $"_x{(int)c:X4}_"); break;
                default: text.Append(c); break;
            }
        }
        return text;
    }

    private static bool LooksEscaped(string text, int at)
        => at + 7 <= text.Length && text[at + 1] == 'x' && text[at + 6] == '_' && text.AsSpan(at + 2, 4).IndexOfAnyExcept("0123456789ABCDEFabcdef") < 0;
}
