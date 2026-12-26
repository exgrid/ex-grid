using System.Globalization;
using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// LEFT, RIGHT, MID, LEN, TRIM, CONCAT, TEXTJOIN, CONCATENATE, SUBSTITUTE, REPLACE and FIND, each
/// to Microsoft's documentation of it, and TEXT as ADR-0120 reads it. A number or a
/// boolean is read as the text <c>&amp;</c> makes of it. Characters are counted as Excel counts
/// them, in UTF-16 code units, so a character outside the Basic Multilingual Plane counts as two.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The most characters a cell holds; CONCAT is <c>#VALUE!</c> past it.</summary>
    internal const int TextLimit = 32_767;

    private static Operand Left(FunctionCall call) => Edge(call, fromStart: true);

    private static Operand Right(FunctionCall call) => Edge(call, fromStart: false);

    /// <summary>
    /// LEFT and RIGHT: <c>num_chars</c> is 1 when left out, 0 when given empty, truncated to a whole
    /// number, and <c>#VALUE!</c> below 0; more than the text holds gives the whole text.
    /// </summary>
    private static Operand Edge(FunctionCall call, bool fromStart)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        var count = 1.0;
        if (call.Count > 1)
        {
            count = 0;
            if (call.Has(1) && !TryNumber(call, 1, out count, out failure)) return failure;
        }
        count = Math.Truncate(count);
        if (count < 0) return Operand.Of(ErrorValue.Value);
        var length = (int)Math.Min(count, text.Length);
        return Operand.Of(Value.FromText(fromStart ? text[..length] : text[^length..]));
    }

    /// <summary>
    /// MID: <c>start_num</c> below 1 or <c>num_chars</c> below 0 is <c>#VALUE!</c>; a start past
    /// the end gives empty text, and the characters run at most to the end.
    /// </summary>
    private static Operand Mid(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryNumber(call, 1, out var start, out failure)) return failure;
        if (!TryNumber(call, 2, out var count, out failure)) return failure;
        start = Math.Truncate(start);
        count = Math.Truncate(count);
        if (start < 1 || count < 0) return Operand.Of(ErrorValue.Value);
        if (start > text.Length) return Operand.Of(Value.FromText(""));
        var from = (int)start - 1;
        var length = (int)Math.Min(count, text.Length - from);
        return Operand.Of(Value.FromText(text.Substring(from, length)));
    }

    private static Operand Len(FunctionCall call) =>
        TryText(call, 0, out var text, out var failure) ? Operand.Of(Value.FromNumber(text.Length)) : failure;

    /// <summary>
    /// TRIM removes the space character, U+0020, from both ends and leaves one between words. Other
    /// white space, the non-breaking space among it, is kept, as Excel keeps it.
    /// </summary>
    private static Operand Trim(FunctionCall call) =>
        TryText(call, 0, out var text, out var failure)
            ? Operand.Of(Value.FromText(string.Join(' ', text.Split(' ', StringSplitOptions.RemoveEmptyEntries))))
            : failure;

    /// <summary>
    /// CONCAT joins its arguments in order, and a range's cells row by row; blanks add nothing, a kept
    /// blank (<see cref="Operand.KeptBlank"/>) among them, which adds nothing whether passed over or read
    /// as empty text: an answer by agreement, not one a run read (ADR-0125). An Error Value anywhere is
    /// the result, the first one found. A result longer than a cell holds is <c>#VALUE!</c>.
    /// </summary>
    private static Operand Concat(FunctionCall call)
    {
        var evaluator = call.Evaluator;
        var joined = new StringBuilder();
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.KeepingBlanks(i);
            switch (operand.Kind)
            {
                case OperandKind.Area or OperandKind.Column or OperandKind.Array or OperandKind.ThreeD:
                    foreach (var value in evaluator.RangeValues(operand))
                    {
                        if (value.IsError) return Operand.Of(value);
                        joined.Append(evaluator.ToText(value));
                    }
                    break;
                case OperandKind.Missing:
                    break;
                default:
                    if (operand.Scalar is { IsError: true }) return operand;
                    joined.Append(evaluator.ToText(operand.Scalar));
                    break;
            }
            if (joined.Length > TextLimit) return Operand.Of(ErrorValue.Value);
        }
        return Operand.Of(Value.FromText(joined.ToString()));
    }

    /// <summary>
    /// TEXT (ADR-0120): the Value as a cell in the format shows it under the Sheet's culture, the
    /// code read in the invariant spelling and as written. A blank is 0, and text that reads as a
    /// number is that number. A number in General, or under a code of a text section alone such as
    /// <c>@</c>, is General at its own limit, 11 characters beside the minus sign
    /// (<see cref="TextGeneral"/>). An empty code shows a number as empty text, as Excel was
    /// observed to (TEXTFN-018), and text and booleans as any code without a text section shows
    /// them. A number the format cannot show is <c>#VALUE!</c>, as Excel's <c>TEXT(-1,"yyyy")</c> was
    /// (TEXTFN-015). A code the cell formats refuse is refused (<see cref="Evaluator.Refuse"/>: <c>#VALUE!</c>,
    /// the Formula's): Excel reads codes outside their subset, and the system locale's own spelling
    /// (TEXTFN-010), so whether Excel would answer is not known. The
    /// code's colour is dropped.
    /// </summary>
    private static Operand FormatAsText(FunctionCall call)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        if (!TryText(call, 1, out var code, out failure)) return failure;
        var format = NumberFormat.General;
        if (code.Length > 0 && !NumberFormat.TryParseAsWritten(code, out format)) return call.Evaluator.Refuse();

        var culture = call.Evaluator.Culture;
        var shown = value switch
        {
            null => Value.FromNumber(0),
            { Kind: ValueKind.Text } text when ConstantParser.TryParseNumber(text.Text, culture, out var number) => Value.FromNumber(number),
            { } other => other,
        };
        if (shown.Kind == ValueKind.Number && code.Length == 0) return Operand.Of(Value.FromText(""));
        if (shown.Kind == ValueKind.Number && format.ShowsNumbersAsGeneral)
        {
            return TextGeneral(shown.Number, culture) is { } general
                ? Operand.Of(Value.FromText(general))
                : Operand.Of(ErrorValue.Value);
        }
        // How Excel's TEXT fits General among a section's text is not known, so it is not answered (ADR-0830).
        if (shown.Kind == ValueKind.Number && format.FitsNumbers) return call.Evaluator.Refuse();
        var (formatted, cannotShow, _, _) = format.Format(shown, culture);
        return cannotShow ? Operand.Of(ErrorValue.Value) : Operand.Of(Value.FromText(formatted));
    }

    /// <summary>
    /// A number as TEXT's General shows it, under <c>General</c> and under a code of a text section
    /// alone, such as <c>@</c>, alike: General at its own limit,
    /// <see cref="NumberText.GeneralLimit"/> characters, as a wide column shows it, with a minus
    /// sign beside them and not counted among them, so a negative number takes one character more.
    /// <c>TEXT(1/3,"General")</c> is <c>0.333333333</c>, <c>TEXT(-1/3,"General")</c> is
    /// <c>-0.333333333</c> and <c>TEXT(1/3,"@")</c> is <c>0.333333333</c>, as Excel was observed to
    /// answer (ADR-0120; TEXTFN-017, the seventeenth Windows run; TEXTFN-025 and TEXTFN-028, the area
    /// pass of 2026-10-12; TEXTFN-029 to 034, the second). <see langword="null"/> where General cannot
    /// show the number at all.
    /// </summary>
    private static string? TextGeneral(double number, CultureInfo culture) =>
        NumberText.General(number, NumberText.GeneralLimit + (number < 0 ? 1 : 0), culture);

    // ---- TEXTJOIN, CONCATENATE, SUBSTITUTE, REPLACE, FIND ---------------------------------------

    /// <summary>
    /// TEXTJOIN: the texts in order, a range's cells row by row, with the delimiter between them;
    /// with <c>ignore_empty</c> TRUE, blanks and empty text are left out, and otherwise each is an
    /// empty item. A delimiter of more than one cell is refused with <c>#VALUE!</c> (Excel cycles
    /// through one; ADR-0047 has no arrays). An Error Value is the result, and a result longer than a
    /// cell holds is <c>#VALUE!</c>.
    /// </summary>
    private static Operand TextJoin(FunctionCall call)
    {
        // A 3D Reference's cells are delimiters taken in turn, Sheet by Sheet, as Excel's TEXTJOIN took them
        // (ADR-0331 §7, ticket 12); a delimiter of one Sheet's several cells is still refused.
        var delimiters = new List<string>();
        var given = call.OneValue(0);
        if (given.Kind == OperandKind.ThreeD)
        {
            foreach (var item in Items(given))
            {
                if (item is { IsError: true } error) return Operand.Of(error);
                delimiters.Add(call.Evaluator.ToText(item));
            }
        }
        else
        {
            if (IsArray(given)) return Unlifted(call);
            var value = call.Evaluator.ScalarOf(given);
            if (value is { IsError: true } error) return Operand.Of(error);
            delimiters.Add(call.Evaluator.ToText(value));
        }
        if (!TryScalar(call, 1, out var ignoreValue, out var failure)) return failure;
        var ignoreEmpty = false;
        if (ignoreValue is { } v && !TryTruth(v, out ignoreEmpty)) return Operand.Of(ErrorValue.Value);

        var evaluator = call.Evaluator;
        var joined = new StringBuilder();
        var joins = 0;
        for (var i = 2; i < call.Count; i++)
        {
            foreach (var item in Items(call.Operand(i)))
            {
                if (item is { IsError: true } error) return Operand.Of(error);
                var text = evaluator.ToText(item);
                if (ignoreEmpty && text.Length == 0) continue;
                if (joins > 0) joined.Append(delimiters[(joins - 1) % delimiters.Count]);
                joined.Append(text);
                joins++;
                if (joined.Length > TextLimit) return Operand.Of(ErrorValue.Value);
            }
        }
        return Operand.Of(Value.FromText(joined.ToString()));

        // Every cell of a range, blanks included as null, row by row; a scalar as itself.
        IEnumerable<Value?> Items(Operand operand)
        {
            switch (operand.Kind)
            {
                case OperandKind.Area:
                    var area = operand.Area;
                    for (var row = area.Row1; row <= area.Row2; row++)
                    {
                        for (var column = area.Column1; column <= area.Column2; column++)
                        {
                            yield return operand.Cells!.Read(new CellAddress(row, column));
                        }
                    }
                    break;
                case OperandKind.Column:
                    foreach (var value in operand.Column!) yield return value;
                    break;
                case OperandKind.ThreeD:
                    // Sheet by Sheet in tab order, each row by row (ADR-0331 §7).
                    foreach (var sheet in operand.Sheets!)
                    {
                        for (var row = operand.Area.Row1; row <= operand.Area.Row2; row++)
                        {
                            for (var column = operand.Area.Column1; column <= operand.Area.Column2; column++) yield return sheet.Read(new CellAddress(row, column));
                        }
                    }
                    break;
                case OperandKind.Array:
                    foreach (var value in operand.Array!.All()) yield return value;
                    break;
                case OperandKind.Missing:
                    yield return null;
                    break;
                default:
                    yield return operand.Scalar;
                    break;
            }
        }
    }

    /// <summary>
    /// CONCATENATE: its arguments joined, each one Value. A range of more than one cell is
    /// <c>#VALUE!</c>, where Excel 365 would spill (ADR-0047); CONCAT is the one that takes ranges.
    /// </summary>
    private static Operand Concatenate(FunctionCall call)
    {
        var joined = new StringBuilder();
        for (var i = 0; i < call.Count; i++)
        {
            if (!call.Has(i)) continue;
            if (!TryText(call, i, out var text, out var failure)) return failure;
            joined.Append(text);
            if (joined.Length > TextLimit) return Operand.Of(ErrorValue.Value);
        }
        return Operand.Of(Value.FromText(joined.ToString()));
    }

    /// <summary>
    /// SUBSTITUTE: <c>new_text</c> for every <c>old_text</c>, case-sensitive and left to right without
    /// overlapping, or for the <c>instance_num</c>-th alone, the occurrences then counted at every
    /// character, overlapping ones included: <c>SUBSTITUTE("aaaa","aa","b",2)</c> replaces the
    /// <c>aa</c> that starts at the second character, <c>aba</c>, as Excel was observed to answer
    /// (ADR-0047; SUBSTITUTE-005, the seventeenth Windows run). An <c>instance_num</c> below 1 is
    /// <c>#VALUE!</c>, and an empty <c>old_text</c> changes nothing.
    /// </summary>
    private static Operand Substitute(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryText(call, 1, out var old, out failure)) return failure;
        if (!TryText(call, 2, out var replacement, out failure)) return failure;
        if (call.Has(3))
        {
            if (!TryNumber(call, 3, out var instance, out failure)) return failure;
            instance = Math.Truncate(instance);
            if (instance < 1) return Operand.Of(ErrorValue.Value);
            if (old.Length == 0) return Operand.Of(Value.FromText(text));
            var at = -1;
            for (var n = 0; n < instance; n++)
            {
                at = text.IndexOf(old, at + 1, StringComparison.Ordinal);
                if (at < 0) return Operand.Of(Value.FromText(text));
            }
            return Operand.Of(Value.FromText(string.Concat(text.AsSpan(0, at), replacement, text.AsSpan(at + old.Length))));
        }
        return Operand.Of(Value.FromText(old.Length == 0 ? text : text.Replace(old, replacement, StringComparison.Ordinal)));
    }

    /// <summary>
    /// REPLACE: <c>num_chars</c> characters from <c>start_num</c> replaced by <c>new_text</c>; a start
    /// below 1 or a count below 0 is <c>#VALUE!</c>, and a start past the end appends.
    /// </summary>
    private static Operand Replace(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryNumber(call, 1, out var start, out failure)) return failure;
        if (!TryNumber(call, 2, out var count, out failure)) return failure;
        if (!TryText(call, 3, out var replacement, out failure)) return failure;
        start = Math.Truncate(start);
        count = Math.Truncate(count);
        if (start < 1 || count < 0) return Operand.Of(ErrorValue.Value);
        var from = (int)Math.Min(start - 1, text.Length);
        var length = (int)Math.Min(count, text.Length - from);
        var result = string.Concat(text.AsSpan(0, from), replacement, text.AsSpan(from + length));
        return result.Length > TextLimit ? Operand.Of(ErrorValue.Value) : Operand.Of(Value.FromText(result));
    }

    /// <summary>
    /// FIND: the position, from 1, of <c>find_text</c> in <c>within_text</c> from <c>start_num</c>,
    /// case-sensitive and without wildcards; not found is <c>#VALUE!</c>, and so is a start below 1
    /// or past the text's length. An empty <c>find_text</c> is found at the start.
    /// </summary>
    private static Operand Find(FunctionCall call)
    {
        if (!TryText(call, 0, out var wanted, out var failure)) return failure;
        if (!TryText(call, 1, out var within, out failure)) return failure;
        var start = 1.0;
        if (call.Has(2) && !TryNumber(call, 2, out start, out failure)) return failure;
        start = Math.Truncate(start);
        if (start < 1 || start > within.Length) return Operand.Of(ErrorValue.Value);
        if (wanted.Length == 0) return Operand.Of(Value.FromNumber(start));
        var at = within.IndexOf(wanted, (int)start - 1, StringComparison.Ordinal);
        return at < 0 ? Operand.Of(ErrorValue.Value) : Operand.Of(Value.FromNumber(at + 1));
    }

    // ---- REPT, EXACT, NUMBERVALUE --------------------------------------------------------------------

    /// <summary>REPT: the text repeated, the count truncated; below 0, or a result longer than a cell holds, <c>#VALUE!</c>.</summary>
    private static Operand Rept(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryNumber(call, 1, out var times, out failure)) return failure;
        times = Math.Truncate(times);
        if (times < 0 || text.Length * times > TextLimit) return Operand.Of(ErrorValue.Value);
        return Operand.Of(Value.FromText(new StringBuilder(text.Length * (int)times).Insert(0, text, (int)times).ToString()));
    }

    /// <summary>EXACT: whether the two texts are the same, case and all.</summary>
    private static Operand Exact(FunctionCall call)
    {
        if (!TryText(call, 0, out var first, out var failure)) return failure;
        if (!TryText(call, 1, out var second, out failure)) return failure;
        return Operand.Of(Value.FromBoolean(string.Equals(first, second, StringComparison.Ordinal)));
    }

    /// <summary>
    /// NUMBERVALUE: the text read as a number with the separators given, the first character of each;
    /// left out, the Sheet's culture's. Spaces are ignored, and so are group separators before the
    /// decimal one; each <c>%</c> at the end divides by 100; empty text is 0. A second decimal
    /// separator, a group separator after it, or anything else that is no digit is <c>#VALUE!</c>.
    /// </summary>
    private static Operand NumberValue(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        var format = call.Evaluator.Culture.NumberFormat;
        var decimalSeparator = format.NumberDecimalSeparator[0];
        var groupSeparator = format.NumberGroupSeparator.Length > 0 ? format.NumberGroupSeparator[0] : '\0';
        if (call.Has(1))
        {
            if (!TryText(call, 1, out var given, out failure)) return failure;
            if (given.Length == 0) return Operand.Of(ErrorValue.Value);
            decimalSeparator = given[0];
        }
        if (call.Has(2))
        {
            if (!TryText(call, 2, out var given, out failure)) return failure;
            if (given.Length == 0) return Operand.Of(ErrorValue.Value);
            groupSeparator = given[0];
        }
        if (decimalSeparator == groupSeparator) return Operand.Of(ErrorValue.Value);

        var digits = new StringBuilder();
        var percents = 0;
        var seenDecimal = false;
        foreach (var c in text)
        {
            if (char.IsWhiteSpace(c)) continue;
            if (percents > 0 && c != '%') return Operand.Of(ErrorValue.Value);
            if (c == '%') percents++;
            else if (c == decimalSeparator)
            {
                if (seenDecimal) return Operand.Of(ErrorValue.Value);
                seenDecimal = true;
                digits.Append('.');
            }
            else if (c == groupSeparator)
            {
                if (seenDecimal) return Operand.Of(ErrorValue.Value);
            }
            else if (char.IsAsciiDigit(c) || ((c is '-' or '+') && digits.Length == 0)) digits.Append(c);
            else return Operand.Of(ErrorValue.Value);
        }
        if (digits.Length == 0) return percents == 0 ? Operand.Of(Value.FromNumber(0)) : Operand.Of(ErrorValue.Value);
        if (!double.TryParse(digits.ToString(), NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var number))
        {
            return Operand.Of(ErrorValue.Value);
        }
        return Operand.Of(Evaluator.Number(number / PortableMath.PowWhole(10, 2 * percents)));
    }

    /// <summary>
    /// VALUE (ADR-0124): text read as a number under the Sheet's culture, as the arithmetic operators
    /// read text — a date or a time typed as one is its serial. A number is itself, a blank 0; a
    /// boolean, and text that reads as no number, are <c>#VALUE!</c>.
    /// </summary>
    private static Operand ValueOf(FunctionCall call)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        return value switch
        {
            null => Operand.Of(Value.FromNumber(0)),
            { Kind: ValueKind.Number } number => Operand.Of(number),
            { Kind: ValueKind.Text } text when ConstantParser.TryParseNumber(text.Text, call.Evaluator.Culture, out var parsed) => Operand.Of(Value.FromNumber(parsed)),
            _ => Operand.Of(ErrorValue.Value),
        };
    }
}
