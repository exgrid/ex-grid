using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The text of a Formula the engine cannot read (ADR-0835). Its References are found by how Excel writes one, not by reading
/// the Formula: outside quotation marks and brackets, a word such as <c>$B$7</c>, <c>A1:C3</c>, <c>A:A</c> or <c>1:1</c>, with
/// the Sheet named before it, is a Reference and can be nothing else. A word followed by <c>(</c> is a function's name, and one
/// followed by <c>!</c> a Sheet's.
/// </summary>
internal static partial class UnreadText
{
    [GeneratedRegex(@"^\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6}\z", RegexOptions.CultureInvariant)]
    private static partial Regex CellWord();

    [GeneratedRegex(@"^\$?[A-Za-z]{1,3}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ColumnWord();

    [GeneratedRegex(@"^\$?[1-9][0-9]{0,6}\z", RegexOptions.CultureInvariant)]
    private static partial Regex RowWord();

    [GeneratedRegex(@"\G\[[0-9]+\][^\s(),[\]""']*!", RegexOptions.CultureInvariant)]
    private static partial Regex OtherWorkbook();

    /// <summary>
    /// An unread Formula's text with its References mapped as <see cref="FormulaText.RewriteReferences"/> maps a read one's.
    /// One into another workbook (<c>[1]Rates!A2</c>) is mapped only with <paramref name="includingOtherWorkbooks"/>, as a copy
    /// moves it and an insertion does not.
    /// </summary>
    public static string Rewrite(string text, Func<Reference, Reference?> map, Func<string, string?>? requalify, bool includingOtherWorkbooks)
    {
        var written = new StringBuilder();
        var kept = 0;
        // Where the qualifier before the word being read starts, and whether it names another workbook.
        (int At, bool Other)? qualifier = null;
        var i = 0;
        while (i < text.Length)
        {
            var c = text[i];
            if (c == '"')
            {
                i = AfterQuoted(text, i);
                qualifier = null;
                continue;
            }
            if (c == '\'')
            {
                var close = AfterQuoted(text, i);
                qualifier = At(text, close) == '!' ? (i, text.AsSpan(i, close - i).Contains('[')) : null;
                i = qualifier is null ? close : close + 1;
                continue;
            }
            if (c == '[')
            {
                var close = AfterBrackets(text, i);
                // `[1]Rates!A2`: the workbook, then its Sheet; and `[1]!Rate`, a name of it.
                var after = close + WordAt(text, close).Length;
                if (At(text, after) == ':') after += 1 + WordAt(text, after + 1).Length;
                qualifier = At(text, after) == '!' ? (i, true) : null;
                i = qualifier is null ? close : after + 1;
                continue;
            }
            if (c == '#' && qualifier is { } before && string.CompareOrdinal(text, i, "#REF!", 0, 5) == 0)
            {
                if (!before.Other) Map(before.At, i + 5);
                qualifier = null;
                i += 5;
                continue;
            }
            var word = WordAt(text, i);
            if (word.Length == 0)
            {
                qualifier = null;
                i++;
                continue;
            }
            var end = i + word.Length;
            var next = At(text, end);
            if (next == '!')
            {
                qualifier = (i, false);
                i = end + 1;
                continue;
            }
            if (next == ':')
            {
                var second = WordAt(text, end + 1);
                var after = At(text, end + 1 + second.Length);
                if (after == '!' && qualifier is null)
                {
                    // A 3D Reference's span: `Sheet1:Sheet3!A1`.
                    qualifier = (i, false);
                    i = end + 1 + second.Length + 1;
                    continue;
                }
                if (after is not ('(' or '!') && new[] { CellWord(), ColumnWord(), RowWord() }.Any(kind => kind.IsMatch(word) && kind.IsMatch(second))) end += 1 + second.Length;
            }
            var isReference = At(text, end) != '(' && (end > i + word.Length || CellWord().IsMatch(word));
            if (qualifier is { Other: true })
            {
                if (isReference && includingOtherWorkbooks) Map(i, end);
            }
            else if (isReference || (qualifier is not null && At(text, end) != '('))
            {
                Map(qualifier?.At ?? i, end);
            }
            qualifier = null;
            i = end;
        }
        return kept == 0 ? text : written.Append(text, kept, text.Length - kept).ToString();

        void Map(int from, int to)
        {
            var piece = text[from..to];
            var mapped = FormulaText.RewriteReferences("=" + piece, map, requalify)[1..];
            if (string.Equals(mapped, piece, StringComparison.Ordinal)) return;
            written.Append(text, kept, from - kept).Append(mapped);
            kept = to;
        }
    }

    /// <summary>The words of an unread Formula that may name a Defined Name, the tables its structured references name, and whether it reads another workbook.</summary>
    public static (IReadOnlyList<string> Names, IReadOnlyList<string> Tables, bool ReadsOtherWorkbook) NamesIn(string text)
    {
        var names = new List<string>();
        var tables = new List<string>();
        var readsOtherWorkbook = false;
        var i = 0;
        while (i < text.Length)
        {
            var c = text[i];
            if (c is '"' or '\'')
            {
                if (c == '\'' && At(text, i + 1) == '[') readsOtherWorkbook = true;
                i = AfterQuoted(text, i);
                continue;
            }
            if (c == '[')
            {
                if (OtherWorkbook().IsMatch(text, i)) readsOtherWorkbook = true;
                i = AfterBrackets(text, i);
                continue;
            }
            var word = WordAt(text, i);
            if (word.Length == 0)
            {
                i++;
                continue;
            }
            var end = i + word.Length;
            var next = At(text, end);
            var before = At(text, i - 1);
            if (next == '[')
            {
                if (!tables.Contains(word)) tables.Add(word);
            }
            else if (next is not ('(' or '!') && !(char.IsAsciiDigit(word[0]) || word[0] is '.' or '$') && !CellWord().IsMatch(word)
                && !(ColumnWord().IsMatch(word) && (next == ':' || before == ':'))
                && !word.Equals("true", StringComparison.OrdinalIgnoreCase) && !word.Equals("false", StringComparison.OrdinalIgnoreCase)
                && !word.StartsWith("_xlpm.", StringComparison.OrdinalIgnoreCase) && before != '#' && !names.Contains(word))
            {
                names.Add(word);
            }
            i = end;
        }
        return (names, tables, readsOtherWorkbook);
    }

    /// <summary>The character at a place, or NUL past either end, which no Formula holds.</summary>
    private static char At(string text, int at) => at >= 0 && at < text.Length ? text[at] : '\0';

    /// <summary>The word that begins at a place: letters, marks and digits of any script, and what a Reference or a name holds beside them.</summary>
    private static string WordAt(string text, int at)
    {
        var end = at;
        while (end < text.Length && Rune.TryGetRuneAt(text, end, out var rune) && IsWord(rune)) end += rune.Utf16SequenceLength;
        return end > at ? text[at..end] : "";

        static bool IsWord(Rune rune) => rune.Value is '_' or '.' or '$' or '\\' or '?' || Rune.GetUnicodeCategory(rune) is
            UnicodeCategory.UppercaseLetter or UnicodeCategory.LowercaseLetter or UnicodeCategory.TitlecaseLetter
            or UnicodeCategory.ModifierLetter or UnicodeCategory.OtherLetter or UnicodeCategory.NonSpacingMark
            or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark or UnicodeCategory.DecimalDigitNumber
            or UnicodeCategory.LetterNumber or UnicodeCategory.OtherNumber;
    }

    /// <summary>Past the quotation that opens at <paramref name="at"/>; a doubled quotation mark is one of its characters.</summary>
    private static int AfterQuoted(string text, int at)
    {
        var quote = text[at];
        for (var i = at + 1; i < text.Length; i++)
        {
            if (text[i] != quote) continue;
            if (At(text, i + 1) != quote) return i + 1;
            i++;
        }
        return text.Length;
    }

    /// <summary>Past the bracket that opens at <paramref name="at"/>, those inside it included; <c>'</c> before a character takes it as it is.</summary>
    private static int AfterBrackets(string text, int at)
    {
        var depth = 0;
        for (var i = at; i < text.Length; i++)
        {
            var c = text[i];
            if (c == '\'') i++;
            else if (c == '[') depth++;
            else if (c == ']' && --depth == 0) return i + 1;
        }
        return text.Length;
    }
}
