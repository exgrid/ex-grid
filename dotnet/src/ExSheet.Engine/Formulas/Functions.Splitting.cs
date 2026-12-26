using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions that take a text apart (the Script Core's <c>splitting.ts</c>; ADR-0842): TEXTSPLIT, TEXTBEFORE and
/// TEXTAFTER, by delimiters, and REGEXTEST, REGEXEXTRACT and REGEXREPLACE, by a regular expression.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>An option of 0 or 1; another number is refused.</summary>
    private static bool TryChoice(FunctionCall call, int index, out bool choice, out Operand failure)
    {
        choice = false;
        failure = default;
        if (!call.Has(index)) return true;
        if (!TryNumber(call, index, out var number, out failure)) return false;
        choice = number == 1;
        if (number is 0 or 1) return true;
        failure = call.Evaluator.Refuse();
        return false;
    }

    /// <summary>The delimiters an argument gives, one or an array of them.</summary>
    private static bool TryDelimiters(FunctionCall call, int index, out string[] delimiters, out Operand failure)
    {
        delimiters = [];
        if (!TryArray(call, index, out var array, out failure)) return false;
        var texts = new List<string>();
        foreach (var value in array.All())
        {
            if (value is { IsError: true } error)
            {
                failure = Operand.Of(error);
                return false;
            }
            texts.Add(call.Evaluator.ToText(value));
        }
        delimiters = [.. texts];
        return true;
    }

    private static bool Stands(string text, string delimiter, int at) => string.CompareOrdinal(text, at, delimiter, 0, delimiter.Length) == 0;

    /// <summary>
    /// Where delimiters stand in a text, one after another from its start. Refused, as null: two that begin at one place,
    /// unless the first given is the longest; and, <paramref name="fromEnd"/>, any that would stand elsewhere were they
    /// looked for from the end.
    /// </summary>
    private static List<(int At, int Length)>? HitsOf(string text, string[] wanted, bool fromEnd)
    {
        var hits = new List<(int, int)>();
        for (var at = 0; at < text.Length;)
        {
            if (Array.Find(wanted, d => Stands(text, d, at)) is not { } first)
            {
                at++;
                continue;
            }
            if (Array.Exists(wanted, d => d.Length > first.Length && Stands(text, d, at))) return null;
            hits.Add((at, first.Length));
            var end = at + first.Length;
            for (var i = at + 1; fromEnd && i < end; i++)
            {
                if (Array.Exists(wanted, d => i + d.Length > end && Stands(text, d, i))) return null;
            }
            at = end;
        }
        return hits;
    }

    /// <summary>Both texts as they are compared: in upper case without regard to case, false where that has no one answer.</summary>
    private static bool TryCompared(ref string text, ref string[] wanted, bool ignoreCase)
    {
        if (!ignoreCase) return true;
        if (!RegularExpression.FoldsKnown(text) || !Array.TrueForAll(wanted, RegularExpression.FoldsKnown)) return false;
        text = UpperAscii(text);
        wanted = Array.ConvertAll(wanted, UpperAscii);
        return true;

        static string UpperAscii(string given) => string.Create(given.Length, given, (span, from) =>
        {
            for (var i = 0; i < span.Length; i++) span[i] = from[i] is >= 'a' and <= 'z' ? (char)(from[i] - 32) : from[i];
        });
    }

    /// <summary>TEXTBEFORE: the text before a delimiter's <c>instance_num</c>th place, counted from the end when negative.</summary>
    private static Operand TextBefore(FunctionCall call) => BesideDelimiter(call, before: true);

    /// <summary>TEXTAFTER: the text after it.</summary>
    private static Operand TextAfter(FunctionCall call) => BesideDelimiter(call, before: false);

    /// <summary>
    /// Not found, or found fewer times, is <c>if_not_found</c>, <c>#N/A</c> when left out; an instance of 0, or above the
    /// text's length, is <c>#VALUE!</c>. With <c>match_end</c> the end of the text is one delimiter more. Refused: an empty
    /// text, on which Microsoft's page says two things; <c>match_end</c> counted from the end; an empty delimiter beside
    /// another, or at another instance than the first or the last.
    /// </summary>
    private static Operand BesideDelimiter(FunctionCall call, bool before)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryDelimiters(call, 1, out var wanted, out failure)) return failure;
        var given = 1.0;
        if (call.Has(2) && !TryNumber(call, 2, out given, out failure)) return failure;
        if (!TryChoice(call, 3, out var ignoreCase, out failure)) return failure;
        if (!TryChoice(call, 4, out var matchEnd, out failure)) return failure;
        given = Math.Truncate(given);
        if (given == 0) return Operand.Of(ErrorValue.Value);
        if (text.Length == 0 || (matchEnd && given < 0)) return call.Evaluator.Refuse();
        if (Math.Abs(given) > text.Length) return Operand.Of(ErrorValue.Value);
        var instance = (int)given;
        if (wanted.Contains(""))
        {
            if (wanted.Length > 1 || Math.Abs(instance) > 1) return call.Evaluator.Refuse();
            return Operand.Of(Value.FromText(instance > 0 == before ? "" : text));
        }
        var folded = text;
        if (!TryCompared(ref folded, ref wanted, ignoreCase) || HitsOf(folded, wanted, instance < 0) is not { } hits) return call.Evaluator.Refuse();
        var place = instance > 0 ? instance - 1 : hits.Count + instance;
        if (place >= 0 && place < hits.Count)
        {
            var (at, length) = hits[place];
            return Operand.Of(Value.FromText(before ? text[..at] : text[(at + length)..]));
        }
        if (matchEnd && instance == hits.Count + 1) return Operand.Of(Value.FromText(before ? text : ""));
        return call.Has(5) ? call.Operand(5) : Operand.Of(ErrorValue.NA);
    }

    /// <summary>
    /// TEXTSPLIT: a text cut into columns, into rows, or both, a short row filled with <c>pad_with</c>. Refused: no
    /// delimiter at all or an empty one; an empty text; a row's delimiter that overlaps a column's; and, with the empty ones
    /// left out, a row of which nothing is left.
    /// </summary>
    private static Operand TextSplit(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        string[] columns = [], rows = [];
        if (call.Has(1) && !TryDelimiters(call, 1, out columns, out failure)) return failure;
        if (call.Has(2) && !TryDelimiters(call, 2, out rows, out failure)) return failure;
        if (!TryFlag(call, 3, out var ignoreEmpty, out failure)) return failure;
        if (!TryChoice(call, 4, out var ignoreCase, out failure)) return failure;
        string[] both = [.. rows, .. columns];
        if (text.Length == 0 || both.Length == 0 || both.Contains("")) return call.Evaluator.Refuse();
        var folded = text;
        if (!TryCompared(ref folded, ref both, ignoreCase)) return call.Evaluator.Refuse();
        var (byRow, byColumn) = (both[..rows.Length], both[rows.Length..]);
        if (HitsOf(folded, byRow, fromEnd: false) is not { } rowHits) return call.Evaluator.Refuse();
        foreach (var (at, length) in rowHits)
        {
            if (Array.Exists(byColumn, d => Overlaps(folded, d, at, length))) return call.Evaluator.Refuse();
        }
        var cells = new List<List<string>>();
        foreach (var (from, to) in Pieces(folded.Length, rowHits))
        {
            if (ignoreEmpty && from == to) continue;
            if (HitsOf(folded[from..to], byColumn, fromEnd: false) is not { } hits) return call.Evaluator.Refuse();
            List<string> row = [.. Pieces(to - from, hits).Select(piece => text[(from + piece.From)..(from + piece.To)]).Where(piece => !ignoreEmpty || piece.Length > 0)];
            if (row.Count == 0) return call.Evaluator.Refuse();
            cells.Add(row);
        }
        if (cells.Count == 0) return call.Evaluator.Refuse();
        var width = cells.Max(row => row.Count);
        if ((long)width * cells.Count > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
        Value? pad = MissingValue;
        if (call.Has(5))
        {
            var operand = call.Operand(5);
            if (operand.Kind == OperandKind.Array || (operand.Kind == OperandKind.Area && !operand.Area.IsSingleCell)) return call.Evaluator.Refuse();
            pad = call.Evaluator.ScalarOf(operand);
        }
        var result = new ValueArray(cells.Count, width);
        for (var r = 0; r < cells.Count; r++)
        {
            for (var c = 0; c < width; c++) result[r, c] = c < cells[r].Count ? Value.FromText(cells[r][c]) : pad;
        }
        return Operand.Of(result);

        static bool Overlaps(string text, string delimiter, int at, int length)
        {
            for (var i = Math.Max(0, at - delimiter.Length + 1); i < at + length; i++)
            {
                if (Stands(text, delimiter, i)) return true;
            }
            return false;
        }
    }

    /// <summary>The pieces between the hits, the first and the last included.</summary>
    private static IEnumerable<(int From, int To)> Pieces(int length, List<(int At, int Length)> hits)
    {
        var start = 0;
        foreach (var (at, size) in hits)
        {
            yield return (start, at);
            start = at + size;
        }
        yield return (start, length);
    }

    /// <summary>The text and the pattern of a call, matched by <paramref name="answer"/>; a pattern not read, or that meets what has no one answer, is refused.</summary>
    private static Operand Matching(FunctionCall call, int caseIndex, Func<string, RegularExpression, Operand> answer)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryText(call, 1, out var pattern, out failure)) return failure;
        if (!TryChoice(call, caseIndex, out var ignoreCase, out failure)) return failure;
        if (pattern.Length == 0) return call.Evaluator.Refuse();
        try
        {
            return answer(text, new RegularExpression(pattern, ignoreCase));
        }
        catch (RegularExpressionRefusedException)
        {
            return call.Evaluator.Refuse();
        }
    }

    /// <summary>REGEXTEST: whether any part of the text matches the pattern.</summary>
    private static Operand RegexTest(FunctionCall call) =>
        Matching(call, 2, (text, pattern) => Operand.Of(Value.FromBoolean(pattern.Matches(text, 1).Count > 0)));

    /// <summary>
    /// REGEXEXTRACT: the first match, every match across a row (1), or the groups of the first match across a row (2);
    /// none is <c>#N/A</c>. Refused: another mode, the groups of a pattern with none, a group that took no part, and every
    /// match where one is of nothing.
    /// </summary>
    private static Operand RegexExtract(FunctionCall call)
    {
        var mode = 0.0;
        if (call.Has(2) && !TryNumber(call, 2, out mode, out var failure)) return failure;
        if (mode is not (0 or 1 or 2)) return call.Evaluator.Refuse();
        return Matching(call, 3, (text, pattern) =>
        {
            var matches = pattern.Matches(text, mode == 1 ? int.MaxValue : 1);
            if (matches.Count == 0) return Operand.Of(ErrorValue.NA);
            if (mode == 0) return Operand.Of(Value.FromText(text[matches[0][0]..matches[0][1]]));
            (int From, int To)[] spans = mode == 2
                ? [.. Enumerable.Range(1, pattern.Groups).Select(group => (matches[0][2 * group], matches[0][(2 * group) + 1]))]
                : [.. matches.Select(match => (match[0], match[1]))];
            if (spans.Length == 0 || Array.Exists(spans, span => span.From < 0 || (mode == 1 && span.From == span.To))) return call.Evaluator.Refuse();
            if (spans.Length > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
            var result = new ValueArray(1, spans.Length);
            for (var i = 0; i < spans.Length; i++) result[0, i] = Value.FromText(text[spans[i].From..spans[i].To]);
            return Operand.Of(result);
        });
    }

    /// <summary>
    /// REGEXREPLACE: every match replaced, or the <c>occurrence</c>th, counted from the end when negative; <c>$1</c> and
    /// <c>${name}</c> in the replacement stand for a group. Refused: a match of nothing among those counted, a backslash in
    /// the replacement, a <c>$</c> that names no group, and a group that took no part.
    /// </summary>
    private static Operand RegexReplace(FunctionCall call)
    {
        if (!TryText(call, 2, out var replacement, out var failure)) return failure;
        var occurrence = 0.0;
        if (call.Has(3) && !TryNumber(call, 3, out occurrence, out failure)) return failure;
        occurrence = Math.Truncate(occurrence);
        return Matching(call, 4, (text, pattern) =>
        {
            if (ReplacementParts(replacement, pattern) is not { } parts) return call.Evaluator.Refuse();
            var matches = pattern.Matches(text, occurrence > 0 ? (int)Math.Min(occurrence, int.MaxValue) : int.MaxValue);
            if (matches.Exists(match => match[0] == match[1])) return call.Evaluator.Refuse();
            var place = occurrence > 0 ? occurrence - 1 : matches.Count + occurrence;
            List<int[]> chosen = occurrence == 0 ? matches : place >= 0 && place < matches.Count ? [matches[(int)place]] : [];
            var result = new StringBuilder();
            var from = 0;
            foreach (var match in chosen)
            {
                result.Append(text, from, match[0] - from);
                foreach (var (literal, group) in parts)
                {
                    if (literal is not null)
                    {
                        result.Append(literal);
                        continue;
                    }
                    if (match[2 * group] < 0) return call.Evaluator.Refuse();
                    result.Append(text, match[2 * group], match[(2 * group) + 1] - match[2 * group]);
                }
                from = match[1];
                if (result.Length > TextLimit) return Operand.Of(ErrorValue.Value);
            }
            result.Append(text, from, text.Length - from);
            return TextResult(result.ToString());
        });
    }

    /// <summary>A replacement read as PCRE2 reads one: texts, and the numbers of groups; null for one it does not read.</summary>
    private static List<(string? Literal, int Group)>? ReplacementParts(string replacement, RegularExpression pattern)
    {
        if (replacement.Contains('\\')) return null;
        var parts = new List<(string?, int)>();
        for (var at = 0; at < replacement.Length;)
        {
            var dollar = replacement.IndexOf('$', at);
            if (dollar != at)
            {
                parts.Add((dollar < 0 ? replacement[at..] : replacement[at..dollar], 0));
                if (dollar < 0) break;
            }
            at = dollar + 1;
            if (at < replacement.Length && replacement[at] == '$')
            {
                parts.Add(("$", 0));
                at++;
                continue;
            }
            var braced = at < replacement.Length && replacement[at] == '{';
            var start = braced ? at + 1 : at;
            var end = start;
            while (end < replacement.Length && (char.IsAsciiDigit(replacement[end]) || (braced && (char.IsAsciiLetter(replacement[end]) || replacement[end] == '_')))) end++;
            var name = replacement[start..end];
            if (name.Length == 0 || (braced && (end == replacement.Length || replacement[end] != '}'))) return null;
            var group = 0;
            if (char.IsAsciiDigit(name[0]))
            {
                if (name.Length > 5 || !name.All(char.IsAsciiDigit)) return null;
                foreach (var digit in name) group = (group * 10) + (digit - '0');
                if (group > pattern.Groups) return null;
            }
            else if (!pattern.Names.TryGetValue(name, out group)) return null;
            parts.Add((null, group));
            at = braced ? end + 1 : end;
        }
        return parts;
    }
}
