using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The text functions admitted from Microsoft's documentation (ADR-0840): CHAR, CODE, UNICHAR, UNICODE,
/// CLEAN, FIXED, DOLLAR, VALUETOTEXT, ARRAYTOTEXT, ENCODEURL, ASC and DBCS.
/// </summary>
internal static partial class FunctionLibrary
{
    private static Operand TextResult(string text) =>
        text.Length > TextLimit ? Operand.Of(ErrorValue.Value) : Operand.Of(Value.FromText(text));

    /// <summary>CHAR: 1 to 127, which every character set of Windows agrees on; below 1 or above 255 <c>#VALUE!</c>. Refused: 128 to 255, which each computer's own set decides.</summary>
    private static Operand Char(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var code, out var failure)) return failure;
        code = Math.Truncate(code);
        if (code is < 1 or > 255) return Operand.Of(ErrorValue.Value);
        return code > 127 ? call.Evaluator.Refuse() : TextResult(((char)code).ToString());
    }

    /// <summary>CODE: the first character's; empty text is <c>#VALUE!</c>. Refused: a character past ASCII, as under CHAR.</summary>
    private static Operand Code(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (text.Length == 0) return Operand.Of(ErrorValue.Value);
        return text[0] > 127 ? call.Evaluator.Refuse() : Operand.Of(Value.FromNumber(text[0]));
    }

    /// <summary>UNICHAR: 0, a negative number and one past Unicode are <c>#VALUE!</c>, and half a surrogate pair <c>#N/A</c>. Refused: a code point Unicode keeps for no character.</summary>
    private static Operand UniChar(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var given, out var failure)) return failure;
        given = Math.Truncate(given);
        if (given is < 1 or > 0x10FFFF) return Operand.Of(ErrorValue.Value);
        var point = (int)given;
        if (point is >= 0xD800 and <= 0xDFFF) return Operand.Of(ErrorValue.NA);
        if ((point & 0xFFFE) == 0xFFFE || point is >= 0xFDD0 and <= 0xFDEF) return call.Evaluator.Refuse();
        return TextResult(char.ConvertFromUtf32(point));
    }

    /// <summary>UNICODE: the first character's code point; empty text, and half a surrogate pair, is <c>#VALUE!</c>.</summary>
    private static Operand Unicode(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        return text.Length > 0 && Rune.TryGetRuneAt(text, 0, out var rune) ? Operand.Of(Value.FromNumber(rune.Value)) : Operand.Of(ErrorValue.Value);
    }

    /// <summary>CLEAN: the text without the first 32 characters of ASCII.</summary>
    private static Operand Clean(FunctionCall call) =>
        TryText(call, 0, out var text, out var failure) ? TextResult(string.Concat(text.Where(c => c >= 32))) : failure;

    /// <summary>
    /// The number rounded to <paramref name="decimals"/> as ROUND rounds it, and shown under the format
    /// <paramref name="shape"/> gives of that many decimals: more than 127 is <c>#VALUE!</c>. Refused: more
    /// than 30, which no number format shows.
    /// </summary>
    private static Operand Rounded(FunctionCall call, double decimals, Func<string, string> shape)
    {
        if (!TryNumber(call, 0, out var number, out var failure)) return failure;
        if (decimals > 127) return Operand.Of(ErrorValue.Value);
        if (decimals > 30) return call.Evaluator.Refuse();
        var places = decimals > 0 ? "." + new string('0', (int)decimals) : "";
        if (!NumberFormat.TryParseAsWritten(shape(places), out var format)) throw new InvalidOperationException($"Internal: {shape(places)} is a number format.");
        var (shown, cannotShow, _, _) = format.Format(Value.FromNumber(RoundAt(number, decimals, Rounding.HalfAwayFromZero)), call.Evaluator.Culture);
        return cannotShow ? call.Evaluator.Refuse() : TextResult(shown);
    }

    /// <summary>FIXED: 2 decimals when left out, the thousands separated unless <c>no_commas</c> is TRUE.</summary>
    private static Operand Fixed(FunctionCall call)
    {
        var decimals = 2.0;
        if (call.Has(1) && !TryNumber(call, 1, out decimals, out var failure)) return failure;
        var plain = false;
        if (call.Has(2))
        {
            if (!TryScalar(call, 2, out var flag, out failure)) return failure;
            if (flag is { } given && !TryTruth(given, out plain)) return Operand.Of(ErrorValue.Value);
        }
        return Rounded(call, Math.Truncate(decimals), places => (plain ? "0" : "#,##0") + places);
    }

    /// <summary>DOLLAR: the text in dollars, a negative number in parentheses. Refused under any culture but en-US, whose currency and way of writing it this is.</summary>
    private static Operand Dollar(FunctionCall call)
    {
        var decimals = 2.0;
        if (call.Has(1) && !TryNumber(call, 1, out decimals, out var failure)) return failure;
        if (call.Evaluator.Culture.Name != "en-US") return call.Evaluator.Refuse();
        return Rounded(call, Math.Truncate(decimals), places => $"$#,##0{places};($#,##0{places})");
    }

    /// <summary>The <c>format</c> argument of VALUETOTEXT and ARRAYTOTEXT: 0 concise, 1 strict, another <c>#VALUE!</c>.</summary>
    private static bool TryStrict(FunctionCall call, out bool strict, out Operand failure)
    {
        strict = false;
        failure = default;
        var format = 0.0;
        if (call.Has(1) && !TryNumber(call, 1, out format, out failure)) return false;
        format = Math.Truncate(format);
        strict = format == 1;
        if (format is 0 or 1) return true;
        failure = Operand.Of(ErrorValue.Value);
        return false;
    }

    /// <summary>One Value as VALUETOTEXT writes it: an Error Value by its name, and in the strict form a text in quotation marks.</summary>
    private static string Written(FunctionCall call, Value? value, bool strict)
    {
        if (value is { IsError: true } error) return error.ToString();
        var text = call.Evaluator.ToText(value);
        return strict && value is { Kind: ValueKind.Text } ? $"\"{text.Replace("\"", "\"\"", StringComparison.Ordinal)}\"" : text;
    }

    /// <summary>Whether an Error Value is a state of this Sheet's and not a Value to be written: data that has not arrived, or a cycle.</summary>
    private static bool IsState(Value? value) => value is { IsError: true, Error: ErrorValue.GettingData or ErrorValue.Circ };

    /// <summary>VALUETOTEXT: the Value as text, an Error Value too. Refused: a blank in the strict form.</summary>
    private static Operand ValueToText(FunctionCall call)
    {
        if (!TryStrict(call, out var strict, out var failure)) return failure;
        var operand = call.OneValue(0);
        if (operand.IsRange && operand is not { Kind: OperandKind.Area, Area.IsSingleCell: true }) return call.Evaluator.Refuse();
        var value = call.Evaluator.ScalarOf(operand);
        if (IsState(value)) return Operand.Of(value!.Value);
        return strict && value is null ? call.Evaluator.Refuse() : TextResult(Written(call, value, strict));
    }

    /// <summary>
    /// ARRAYTOTEXT: every Value as VALUETOTEXT writes it, row by row: with <c>, </c> between them, or strict as
    /// an array constant, <c>,</c> between columns and <c>;</c> between rows. Refused: a blank in the strict
    /// form, and a culture that writes a decimal comma, whose separators the page does not give.
    /// </summary>
    private static Operand ArrayToText(FunctionCall call)
    {
        if (!TryStrict(call, out var strict, out var failure)) return failure;
        if (call.Evaluator.ToText(Value.FromNumber(0.5)).Contains(',')) return call.Evaluator.Refuse();
        var array = call.Evaluator.ToArray(call.Operand(0));
        var lines = new List<string>();
        var length = 0;
        for (var r = 0; r < array.Rows; r++)
        {
            var line = new List<string>();
            for (var c = 0; c < array.Columns; c++)
            {
                var value = array[r, c];
                if (IsState(value)) return Operand.Of(value!.Value);
                if (strict && value is null) return call.Evaluator.Refuse();
                var text = Written(call, value, strict);
                length += text.Length + 1;
                if (length > TextLimit + 1) return Operand.Of(ErrorValue.Value);
                line.Add(text);
            }
            lines.Add(string.Join(strict ? "," : ", ", line));
        }
        return TextResult(strict ? $"{{{string.Join(';', lines)}}}" : string.Join(", ", lines));
    }

    /// <summary>
    /// ENCODEURL: every character but the letters, the digits, <c>-</c>, <c>_</c> and <c>.</c> as <c>%</c> and
    /// its UTF-8 bytes. Refused: <c>~</c>, <c>!</c>, <c>*</c>, <c>'</c>, <c>(</c> and <c>)</c>, which encoders
    /// disagree on, and half a surrogate pair.
    /// </summary>
    private static Operand EncodeUrl(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        var result = new StringBuilder();
        Span<byte> bytes = stackalloc byte[4];
        for (var i = 0; i < text.Length;)
        {
            if ("~!*'()".Contains(text[i]) || !Rune.TryGetRuneAt(text, i, out var rune)) return call.Evaluator.Refuse();
            i += rune.Utf16SequenceLength;
            if (rune.IsAscii && (char.IsAsciiLetterOrDigit((char)rune.Value) || rune.Value is '-' or '_' or '.')) result.Append((char)rune.Value);
            else
            {
                foreach (var b in bytes[..rune.EncodeToUtf8(bytes)]) result.Append('%').Append(b.ToString("X2", System.Globalization.CultureInfo.InvariantCulture));
            }
        }
        return TextResult(result.ToString());
    }

    /// <summary>The katakana the half-width block writes, in its order from U+FF61.</summary>
    private const string WideKana = "。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン゛゜";

    /// <summary>What Excel's sets write otherwise than Unicode's pairs, and no page gives: quotation marks, the backslash and the yen sign.</summary>
    private const string UnsettledWide = "＂＇｀＼￥”’‘";

    private const string UnsettledNarrow = "\"'`\\¥";

    /// <summary>One full-width character in half width; <see langword="null"/> where it has none.</summary>
    private static string? NarrowOf(char c)
    {
        if (c == '\u3000') return " ";
        if (c is >= '\uFF01' and <= '\uFF5E') return ((char)(c - 0xFEE0)).ToString();
        var at = WideKana.IndexOf(c);
        if (at >= 0) return ((char)(0xFF61 + at)).ToString();
        if (c == 'ヴ') return "ｳﾞ";
        // A voiced kana follows its plain one, and a half-voiced one follows that.
        var plain = WideKana.IndexOf((char)(c - 1));
        if (c is >= '\u30AC' and <= '\u30DC' && plain >= 21) return $"{(char)(0xFF61 + plain)}ﾞ";
        var halfVoiced = WideKana.IndexOf((char)(c - 2));
        return c is >= '\u30D1' and <= '\u30DD' && halfVoiced >= 41 ? $"{(char)(0xFF61 + halfVoiced)}ﾟ" : null;
    }

    /// <summary>Whether the Sheet's culture is Japanese, the language whose widths these functions know.</summary>
    private static bool IsJapanese(FunctionCall call) => call.Evaluator.Culture.Name.StartsWith("ja", StringComparison.Ordinal);

    /// <summary>
    /// ASC: full-width letters, digits, signs and katakana in half width, under a Japanese culture; a text with
    /// none of them is itself under any. Refused: a text with one under another culture, where Excel's answer
    /// depends on the language it runs in, and the marks no page gives the counterpart of.
    /// </summary>
    private static Operand Asc(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        var result = new StringBuilder();
        foreach (var c in text)
        {
            if (UnsettledWide.Contains(c)) return call.Evaluator.Refuse();
            if (NarrowOf(c) is not { } narrow) result.Append(c);
            else if (IsJapanese(call)) result.Append(narrow);
            else return call.Evaluator.Refuse();
        }
        return TextResult(result.ToString());
    }

    /// <summary>DBCS: ASC the other way round, a half-width kana and the voicing mark after it one character.</summary>
    private static Operand Dbcs(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        var result = new StringBuilder();
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            var isKana = c is >= '\uFF61' and <= '\uFF9F';
            if (!isKana && (c is < ' ' or (> '~' and not '¥')))
            {
                result.Append(c);
                continue;
            }
            if (!IsJapanese(call) || UnsettledNarrow.Contains(c)) return call.Evaluator.Refuse();
            if (!isKana)
            {
                result.Append(c == ' ' ? '\u3000' : (char)(c + 0xFEE0));
                continue;
            }
            var wide = WideKana[c - 0xFF61];
            var joined = '\0';
            if (i + 1 < text.Length)
            {
                var pair = text.Substring(i, 2);
                if (c == 'ｳ' && pair == "ｳﾞ") joined = 'ヴ';
                else if (NarrowOf((char)(wide + 1)) == pair) joined = (char)(wide + 1);
                else if (NarrowOf((char)(wide + 2)) == pair) joined = (char)(wide + 2);
            }
            result.Append(joined == '\0' ? wide : joined);
            if (joined != '\0') i++;
        }
        return TextResult(result.ToString());
    }
}
