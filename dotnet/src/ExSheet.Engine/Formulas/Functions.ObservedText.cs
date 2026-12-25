namespace ExSheet.Engine.Formulas;

/// <summary>
/// Text functions admitted against the 2026-10-03 Windows observations (ADR-0047). A character that has no
/// case is left as it is; another outside the domains observed, and a sigma context not observed, refuse the
/// Formula (<see cref="Evaluator.Refuse"/>: <c>#VALUE!</c>, the Formula's).
/// </summary>
internal static partial class FunctionLibrary
{
    private static Operand Upper(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (text.Any(c => !ObservedCaseCharacter(c) && !HasNoCase(c))) return call.Evaluator.Refuse();
        return Operand.Of(Value.FromText(new string(text.Select(ObservedUpper).ToArray())));
    }

    private static Operand Lower(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (text.Any(c => !ObservedCaseCharacter(c) && c is not ('Α' or 'Ο') && !HasNoCase(c)) || !ObservedSigmaContexts(text))
            return call.Evaluator.Refuse();
        var result = text.ToCharArray();
        for (var i = 0; i < result.Length; i++)
            result[i] = text[i] == 'Σ'
                ? (i + 1 < text.Length && text[i + 1] is 'Α' or 'Ο' or 'Σ' ? 'σ' : 'ς')
                : ObservedLower(text[i]);
        return Operand.Of(Value.FromText(new string(result)));
    }

    // LOWER's contextual sigma is observed only in uppercase Greek words separated by spaces.
    // A mixed script, a combining mark or punctuation beside that word remains unobserved.
    private static bool ObservedSigmaContexts(string text)
    {
        foreach (var word in text.Split(' '))
            if (word.Contains('Σ') && word.Any(c => c is not ('Α' or 'Ο' or 'Σ'))) return false;
        return true;
    }

    private static char ObservedLower(char c) => c switch
    {
        >= 'A' and <= 'Z' => (char)(c + 32),
        'É' => 'é',
        'İ' => 'i',
        'Ǳ' or 'ǲ' => 'ǳ',
        'Α' => 'α',
        'Ο' => 'ο',
        _ => c,
    };

    private static Operand Proper(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        for (var i = 0; i < text.Length; i++)
        {
            if (!ObservedCaseCharacter(text[i]) && !HasNoCase(text[i])) return call.Evaluator.Refuse();
            // Whether a kana or an ideograph is a letter to PROPER, so that the one after it keeps its small letter, is not known.
            if (i > 0 && ObservedCaseLetter(text[i]) && IsScriptWithoutCase(text[i - 1])) return call.Evaluator.Refuse();
        }
        // Only isolated sigma letters were observed for PROPER; its word context is separate
        // from LOWER's, and cannot be inferred from a Unicode title-case implementation.
        foreach (var word in text.Split(' '))
            if (word.Length > 1 && word.Any(c => c is 'σ' or 'ς' or 'Σ')) return call.Evaluator.Refuse();
        var result = text.ToCharArray();
        var initial = true;
        for (var i = 0; i < result.Length; i++)
        {
            var lowered = ObservedLower(text[i]);
            result[i] = initial ? ObservedUpper(lowered) : lowered;
            initial = !ObservedCaseLetter(text[i]);
        }
        return Operand.Of(Value.FromText(new string(result)));
    }

    private static bool ObservedCaseLetter(char c) => char.IsAsciiLetter(c) || c is
        'é' or 'É' or 'ß' or 'ẞ' or 'ı' or 'İ' or 'Ǳ' or 'ǲ' or 'ǳ' or 'ﬃ' or 'σ' or 'ς' or 'Σ';

    /// <summary>
    /// SEARCH: where one text is first found in another, from a character on. Its folding is observed for ASCII and eight
    /// characters more; beyond them it answers where no folding would change the answer (<see cref="TextSearch"/>).
    /// </summary>
    private static Operand SearchText(FunctionCall call)
    {
        if (!TryText(call, 0, out var wanted, out var failure)) return failure;
        if (!TryText(call, 1, out var within, out failure)) return failure;
        var start = 1.0;
        if (call.Has(2) && !TryNumber(call, 2, out start, out failure)) return failure;
        start = Math.Truncate(start);
        if (start < 1 || start > within.Length) return Operand.Of(ErrorValue.Value);
        if (wanted.Length == 0) return within.All(TextSearch.IsListed) ? Operand.Of(Value.FromNumber(start)) : call.Evaluator.Refuse();
        if (!TextSearch.TryFind(wanted, within, (int)start - 1, out var place)) return call.Evaluator.Refuse();
        return place is { } at ? Operand.Of(Value.FromNumber(at + 1)) : Operand.Of(ErrorValue.Value);
    }

    // Whether the character is a sign, or of a script that has no capital and small letters: kana, an ideograph, Hangul.
    // UPPER, LOWER and PROPER leave it.
    private static bool HasNoCase(char c) => IsScriptWithoutCase(c)
        || TextSearch.IsListed(c) && !char.IsAscii(c) && c is not ((>= 'À' and <= 'Ö') or (>= 'Ø' and <= 'ö') or (>= 'ø' and <= 'ÿ') or 'Œ' or 'œ' or 'Ÿ'
            or (>= 'Ѐ' and <= 'џ') or (>= 'Ａ' and <= 'Ｚ') or (>= 'ａ' and <= 'ｚ') or 'ı' or 'İ' or 'σ' or 'ς' or 'Σ');

    // Whether the character is a kana, an ideograph or a Hangul syllable, or one of their marks.
    private static bool IsScriptWithoutCase(char c) => c is '々' or '〆' or (>= 'ぁ' and <= 'ゖ') or (>= '゛' and <= 'ゞ') or (>= 'ァ' and <= 'ヾ')
        or (>= '\u3400' and <= '\u4DBF') or (>= '\u4E00' and <= '\u9FFF') or (>= '\uAC00' and <= '\uD7A3') or (>= 'ｦ' and <= 'ﾟ');

    // An explicit alphabet keeps the result independent of an operating system's Unicode tables.
    private static bool ObservedCaseCharacter(char c) => char.IsAscii(c) || c is
        'é' or 'É' or 'ß' or 'ẞ' or 'ı' or 'İ' or 'Ǳ' or 'ǲ' or 'ǳ' or 'ﬃ' or '\u00a0' or 'σ' or 'ς' or 'Σ';

    private static char ObservedUpper(char c) => c switch
    {
        >= 'a' and <= 'z' => (char)(c - 32),
        'é' => 'É',
        'ı' => 'I',
        'ǲ' or 'ǳ' => 'Ǳ',
        'σ' or 'ς' => 'Σ',
        _ => c,
    };
}
