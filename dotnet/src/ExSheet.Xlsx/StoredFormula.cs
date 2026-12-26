using System.Text;
using System.Text.RegularExpressions;

namespace ExSheet.Xlsx;

/// <summary>Why a Formula as the file stores it is refused before the engine reads it.</summary>
internal enum StoredFormulaProblem
{
    None,

    /// <summary>A Reference into another workbook: <c>[1]Sheet1!A1</c>, <c>'[1]Sheet 1'!A1</c>, <c>[1]!Rate</c>.</summary>
    OtherWorkbook,

    /// <summary>A Spill Range reference (<c>_xlfn.ANCHORARRAY</c>) whose argument is not one cell.</summary>
    SpillRange,
}

/// <summary>
/// A Formula's text as an <c>.xlsx</c> stores it, read into the text ExSheet's engine reads (ADR-0330 §4): Excel's
/// stored prefixes taken off — <c>_xlfn.</c> before a function newer than Excel 2007, <c>_xlws.</c> before a worksheet-only
/// one, <c>_xlpm.</c> before a name a <c>LET</c> binds or a <c>LAMBDA</c> takes, and <c>_xleta.</c> before a function named
/// where a <c>LAMBDA</c> is asked for (ADR-0845) — a parameter a call may leave out, <c>_xlop.y</c>, written <c>[y]</c>,
/// <c>_xlfn.ANCHORARRAY(A1)</c> written as the Spill Range reference <c>A1#</c> it stands for (ADR-0125), and
/// <c>_xlfn.SINGLE(A1:A9)</c> as <c>@A1:A9</c> (ADR-0834). A Reference into
/// another workbook is refused here, by name, before it would read as a plausible <c>#REF!</c> or <c>#NAME?</c>. Text in quotes, a
/// Sheet's name in quotes, and a structured reference's brackets (ADR-0833) are never touched.
/// </summary>
internal static partial class StoredFormula
{
    private static readonly string[] Prefixes = ["_xlfn.", "_xlws.", "_xlpm.", "_xleta."];

    private const string OptionalPrefix = "_xlop.";

    /// <summary>The Formula ExSheet reads, with its <c>=</c>, or the problem that refuses it.</summary>
    public static string Read(string stored, out StoredFormulaProblem problem)
    {
        problem = Refusal(stored);
        if (problem != StoredFormulaProblem.None) return "=" + stored;
        var text = Strip(Singles(stored));
        text = AnchorArrays(text, out var anchored);
        if (!anchored) problem = StoredFormulaProblem.SpillRange;
        return "=" + text;
    }

    /// <summary>The text with every stored prefix taken off, outside quotes, and a parameter that may be left out written <c>[y]</c>.</summary>
    public static string Strip(string stored)
    {
        var text = new StringBuilder(stored.Length);
        var i = 0;
        while (i < stored.Length)
        {
            var c = stored[i];
            if (c is '"' or '\'' or '[')
            {
                var end = c == '[' ? SkipBrackets(stored, i) : SkipQuoted(stored, i);
                text.Append(stored, i, end - i);
                i = end;
                continue;
            }
            if (c == '_' && (text.Length == 0 || !IsNameChar(text[^1])) && Prefixes.FirstOrDefault(p => string.Compare(stored, i, p, 0, p.Length, StringComparison.OrdinalIgnoreCase) == 0) is { } prefix)
            {
                i += prefix.Length;
                continue;
            }
            if (c == '_' && (text.Length == 0 || !IsNameChar(text[^1])) && string.Compare(stored, i, OptionalPrefix, 0, OptionalPrefix.Length, StringComparison.OrdinalIgnoreCase) == 0)
            {
                var start = i + OptionalPrefix.Length;
                i = start;
                while (i < stored.Length && IsNameChar(stored[i])) i++;
                text.Append('[').Append(stored, start, i - start).Append(']');
                continue;
            }
            text.Append(c);
            i++;
        }
        return text.ToString();
    }

    /// <summary>Why the stored text is refused before it is read, outside quotes; <see cref="StoredFormulaProblem.None"/> when it is not.</summary>
    private static StoredFormulaProblem Refusal(string stored)
    {
        for (var i = 0; i < stored.Length; i++)
        {
            var c = stored[i];
            if (c == '"')
            {
                i = SkipQuoted(stored, i) - 1;
                continue;
            }
            if (c == '\'')
            {
                // A Sheet's name cannot hold '[' (Excel's rule, and ExSheet's): one that starts with it names a workbook.
                if (i + 1 < stored.Length && stored[i + 1] == '[') return StoredFormulaProblem.OtherWorkbook;
                i = SkipQuoted(stored, i) - 1;
                continue;
            }
            if (c == '[')
            {
                var before = i > 0 ? stored[i - 1] : '\0';
                // [1]Sheet1!A1 and [1]!Rate read another workbook; any other bracket is a structured reference's (ADR-0833).
                if (!IsNameChar(before) && WorkbookIndex().IsMatch(stored.AsSpan(i))) return StoredFormulaProblem.OtherWorkbook;
                i = SkipBrackets(stored, i) - 1;
                continue;
            }
        }
        return StoredFormulaProblem.None;
    }

    private const string Single = "_xlfn.SINGLE(";

    /// <summary>Each <c>_xlfn.SINGLE(x)</c> written as <c>@x</c>, or <c>@(x)</c> where an operator in <c>x</c> binds looser than <c>@</c> (ADR-0834).</summary>
    private static string Singles(string text)
    {
        var written = new StringBuilder(text.Length);
        for (var i = 0; i < text.Length;)
        {
            var c = text[i];
            if (c is '"' or '\'' or '[')
            {
                var end = c == '[' ? SkipBrackets(text, i) : SkipQuoted(text, i);
                written.Append(text, i, end - i);
                i = end;
                continue;
            }
            if (c != '_' || (i > 0 && IsNameChar(text[i - 1])) || string.Compare(text, i, Single, 0, Single.Length, StringComparison.OrdinalIgnoreCase) != 0)
            {
                written.Append(c);
                i++;
                continue;
            }
            var open = i + Single.Length;
            var close = CloseOf(text, open, out var loose, out _);
            var inner = Singles(text[open..close].Trim());
            written.Append(loose ? $"@({inner})" : $"@{inner}");
            i = close + 1;
        }
        return written.ToString();
    }

    /// <summary>A Defined Name's stored text as Excel writes one: a union's parentheses, which only a Formula needs, taken off (ADR-0834).</summary>
    public static string NameText(string stored) =>
        stored.StartsWith('(') && CloseOf(stored, 1, out _, out var union) == stored.Length - 1 && union ? stored[1..^1] : stored;

    /// <summary>
    /// Where the parenthesis open before <paramref name="at"/> closes, or the text's end, and whether an operator other than
    /// <c>:</c>, and a comma, stands in it outside any other.
    /// </summary>
    private static int CloseOf(string text, int at, out bool loose, out bool union)
    {
        loose = false;
        union = false;
        var depth = 0;
        var i = at;
        while (i < text.Length)
        {
            var c = text[i];
            if (c is '"' or '\'' or '[')
            {
                i = c == '[' ? SkipBrackets(text, i) : SkipQuoted(text, i);
                continue;
            }
            if (c == ')' && depth == 0) break;
            if (c is '(' or '{') depth++;
            else if (c is ')' or '}') depth--;
            else if (depth == 0 && " ,+-*/^&=<>%".Contains(c, StringComparison.Ordinal)) loose = true;
            if (depth == 0 && c == ',') union = true;
            i++;
        }
        return i;
    }

    /// <summary>
    /// Each <c>ANCHORARRAY(ref)</c> written as <c>ref#</c>; <paramref name="read"/> is false when one names anything but
    /// one cell, which the engine's grammar does not spell.
    /// </summary>
    private static string AnchorArrays(string text, out bool read)
    {
        read = true;
        const string Name = "ANCHORARRAY(";
        StringBuilder? written = null;
        var at = 0;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c is '"' or '\'' or '[')
            {
                i = (c == '[' ? SkipBrackets(text, i) : SkipQuoted(text, i)) - 1;
                continue;
            }
            if (c is not ('A' or 'a') || (i > 0 && IsNameChar(text[i - 1])) || string.Compare(text, i, Name, 0, Name.Length, StringComparison.OrdinalIgnoreCase) != 0) continue;
            var open = i + Name.Length;
            var close = open;
            while (close < text.Length && text[close] != ')')
            {
                close = text[close] is '"' or '\'' ? SkipQuoted(text, close) : close + 1;
            }
            var inner = close < text.Length ? text[open..close].Trim() : "";
            if (!CellPattern().IsMatch(inner))
            {
                read = false;
                return text;
            }
            written ??= new StringBuilder(text.Length);
            written.Append(text, at, i - at).Append(inner).Append('#');
            at = close + 1;
            i = close;
        }
        if (written is null) return text;
        written.Append(text, at, text.Length - at);
        return written.ToString();
    }

    /// <summary>Where the brackets that open at <paramref name="start"/> end: past the <c>]</c> that closes them, <c>'</c> taking the next character as it is.</summary>
    private static int SkipBrackets(string text, int start)
    {
        var depth = 0;
        for (var i = start; i < text.Length; i++)
        {
            if (text[i] == '\'') i++;
            else if (text[i] == '[') depth++;
            else if (text[i] == ']' && --depth == 0) return i + 1;
        }
        return text.Length;
    }

    /// <summary>Where the quoted run that starts at <paramref name="start"/> ends: past its closing quote, a doubled quote read as one.</summary>
    private static int SkipQuoted(string text, int start)
    {
        var quote = text[start];
        var i = start + 1;
        while (i < text.Length)
        {
            if (text[i] == quote)
            {
                if (i + 1 < text.Length && text[i + 1] == quote)
                {
                    i += 2;
                    continue;
                }
                return i + 1;
            }
            i++;
        }
        return text.Length;
    }

    private static bool IsNameChar(char c) => char.IsLetterOrDigit(c) || c is '_' or '.' or '\\' or '?';

    [GeneratedRegex(@"\G\[[0-9]+\](?:!|[^!(),\[\]""']+!)")]
    private static partial Regex WorkbookIndex();

    /// <summary>One cell, as a Spill Range reference names its anchor: <c>A1</c>, <c>$B$2</c>, <c>Sheet2!A1</c>, <c>'My Sheet'!A1</c>.</summary>
    [GeneratedRegex(@"^(?:'(?:[^']|'')+'!|[A-Za-z0-9_.\\]+!)?\$?[A-Za-z]{1,3}\$?[0-9]+\z")]
    private static partial Regex CellPattern();
}
