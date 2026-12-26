using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ExSheet.Engine.Formulas;

internal enum TokenKind
{
    Number,
    Text,
    Error,
    Reference,
    Name,
    StructuredReference,

    /// <summary><c>[y]</c>: a <c>LAMBDA</c>'s parameter a call may leave out (ADR-0845). Its text is the name.</summary>
    OptionalName,

    Array,
    Operator,
    LeftParenthesis,
    RightParenthesis,
    Comma,
    End,
}

internal sealed record Token(TokenKind Kind, int Position, string Text, bool AfterSpace)
{
    /// <summary>How many characters of the Formula the token spans, from <see cref="Position"/>.</summary>
    public int Length { get; init; }

    public double Number { get; init; }

    public Reference? Reference { get; init; }

    public ErrorValue Error { get; init; }

    /// <summary>For an array constant: its Values (ADR-0834).</summary>
    public ValueArray? Array { get; init; }

    /// <summary>For a structured reference: what it names (ADR-0049, ADR-0833).</summary>
    public StructuredReference? Structured { get; init; }

    /// <summary>For <c>#REF!</c> written after a Sheet qualifier (<c>Sheet1!#REF!</c>), and for a name after one (<c>Sheet1!Rate</c>): the Sheet's name, unquoted.</summary>
    public string? SheetName { get; init; }
}

/// <summary>
/// Splits a Formula's invariant text into tokens: Excel's spelling, with <c>,</c> between
/// arguments and <c>.</c> as the decimal separator in every culture (ADR-0047).
/// </summary>
internal static partial class Lexer
{
    /// <summary>What stands after the name of a <c>LAMBDA</c>'s parameter in brackets: what the function computes comes last, so a comma does.</summary>
    [GeneratedRegex(@"\G\][ \n\r]*,", RegexOptions.CultureInvariant)]
    private static partial Regex OptionalEndPattern();

    [GeneratedRegex(
        """
        \G(?:(?<sheet>'(?:[^']|'')+'|[\p{L}_][\p{L}0-9_.]*)!)?
        (?:
            (?<c1>\$?[A-Za-z]{1,3})(?<r1>\$?[0-9]{1,7})(?::(?<c2>\$?[A-Za-z]{1,3})(?<r2>\$?[0-9]{1,7}))?
          | (?<cc1>\$?[A-Za-z]{1,3}):(?<cc2>\$?[A-Za-z]{1,3})
          | (?<rr1>\$?[0-9]{1,7}):(?<rr2>\$?[0-9]{1,7})
        )
        (?![\p{L}0-9_.?\\(\[!:$])
        """,
        RegexOptions.IgnorePatternWhitespace | RegexOptions.CultureInvariant)]
    private static partial Regex ReferencePattern();

    /// <summary>A cell before a range operator whose other side is no address: <c>A1</c> in <c>A1:INDEX(A:A,5)</c> (ADR-0834).</summary>
    [GeneratedRegex(
        @"\G(?:(?<sheet>'(?:[^']|'')+'|[\p{L}_][\p{L}0-9_.]*)!)?(?<c1>\$?[A-Za-z]{1,3})(?<r1>\$?[0-9]{1,7})(?::(?<c2>\$?[A-Za-z]{1,3})(?<r2>\$?[0-9]{1,7}))?(?=:)",
        RegexOptions.CultureInvariant)]
    private static partial Regex RangeStartPattern();

    /// <summary>The Reference's match at <paramref name="at"/>: whole, or the start of a range the range operator computes.</summary>
    private static Match MatchAt(string formula, int at)
    {
        var whole = ReferencePattern().Match(formula, at);
        return whole.Success ? whole : RangeStartPattern().Match(formula, at);
    }

    /// <summary>
    /// A 3D Reference's span before its <c>!</c> (ADR-0331 §7): <c>Sheet1:Sheet3!</c>, or quoted whole,
    /// <c>'Q1 Sales:Sheet3'!</c>, as Excel writes one. A Sheet's name holds no <c>:</c>, so the one
    /// inside the quotes is the span's.
    /// </summary>
    [GeneratedRegex(
        @"\G(?:'(?<first>(?:[^':]|'')+):(?<last>(?:[^':]|'')+)'|(?<first>[\p{L}_][\p{L}0-9_.]*):(?<last>[\p{L}_][\p{L}0-9_.]*))!",
        RegexOptions.CultureInvariant)]
    private static partial Regex SheetSpanPattern();

    /// <summary><c>Sheet1!#REF!</c>: a qualified Reference whose cells were deleted, as Excel writes it.</summary>
    [GeneratedRegex(@"\G(?<sheet>'(?:[^']|'')+'|[\p{L}_][\p{L}0-9_.]*)!#REF!", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex QualifiedRefErrorPattern();

    [GeneratedRegex(@"\G(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?", RegexOptions.CultureInvariant)]
    private static partial Regex NumberPattern();

    /// <summary>
    /// A name, which may hold a letter of any script (<c>名前</c>, <c>é</c>; ADR-0181, ADR-0831).
    /// </summary>
    [GeneratedRegex(@"\G[\p{L}_\\][\p{L}0-9_.?\\]*", RegexOptions.CultureInvariant)]
    private static partial Regex WideNamePattern();

    /// <summary><c>Sheet1!Rate</c>: a Sheet's own Defined Name, or the Workbook's read through a Sheet (ADR-0832).</summary>
    [GeneratedRegex(@"\G(?<sheet>'(?:[^']|'')+'|[\p{L}_][\p{L}0-9_.]*)!(?<name>[\p{L}_\\][\p{L}0-9_.?\\]*)", RegexOptions.CultureInvariant)]
    private static partial Regex QualifiedNamePattern();

    private static readonly string[] Operators = ["<>", "<=", ">=", "=", "<", ">", "+", "-", "*", "/", "^", "&", "%", ":", "@"];

    /// <summary>The largest number constant a Formula may hold: 9.99999999999999E+307, as Microsoft documents Excel's.</summary>
    private const double LargestConstant = 9.99999999999999E+307;

    /// <summary>
    /// The whitespace a Formula may hold between its tokens: a space and a line break. Excel
    /// refuses a tab (observed, verification/2026-09-27-windows-excel); a carriage return is taken
    /// with its line feed, and the pair is stored as the line feed alone (observed with real keys,
    /// verification/2026-09-27-windows-excel-2); the other space characters are refused (inferred).
    /// </summary>
    public static bool IsFormulaWhitespace(char c) => c is ' ' or '\n' or '\r';

    public static List<Token> Tokenize(string formula, int start)
    {
        var tokens = new List<Token>();
        // For each parenthesis open here, whether a LAMBDA's arguments stand in it.
        var lambdas = new Stack<bool>();
        var i = start;
        while (true)
        {
            var afterSpace = false;
            while (i < formula.Length && char.IsWhiteSpace(formula[i]))
            {
                if (!IsFormulaWhitespace(formula[i]))
                {
                    throw new FormulaSyntaxException(formula, i, "a Formula's whitespace is spaces and line breaks; Excel refuses a tab or any other space character.");
                }
                i++;
                afterSpace = true;
            }
            if (i >= formula.Length)
            {
                tokens.Add(new Token(TokenKind.End, i, "", afterSpace));
                return tokens;
            }

            var c = formula[i];
            if (c == '"')
            {
                var text = new StringBuilder();
                var j = i + 1;
                while (true)
                {
                    if (j >= formula.Length) throw new FormulaSyntaxException(formula, i, "the text has no closing quotation mark.");
                    if (formula[j] == '"')
                    {
                        if (j + 1 < formula.Length && formula[j + 1] == '"')
                        {
                            text.Append('"');
                            j += 2;
                            continue;
                        }
                        break;
                    }
                    text.Append(formula[j]);
                    j++;
                }
                tokens.Add(new Token(TokenKind.Text, i, text.ToString(), afterSpace) { Length = j + 1 - i });
                i = j + 1;
                continue;
            }

            if (c == '#')
            {
                var matched = false;
                for (var e = ErrorValue.Null; e <= ErrorValue.NA; e++)
                {
                    var spelled = e.ToText();
                    if (string.Compare(formula, i, spelled, 0, spelled.Length, StringComparison.OrdinalIgnoreCase) == 0)
                    {
                        tokens.Add(new Token(TokenKind.Error, i, spelled, afterSpace) { Error = e, Length = spelled.Length });
                        i += spelled.Length;
                        matched = true;
                        break;
                    }
                }
                if (!matched) throw new FormulaSyntaxException(formula, i, "this is not one of Excel's Error Values.");
                continue;
            }

            if (c == '{')
            {
                var (array, after) = ReadArray(formula, i);
                tokens.Add(new Token(TokenKind.Array, i, formula[i..after], afterSpace) { Array = array, Length = after - i });
                i = after;
                continue;
            }

            if (c == '(' || c == ')' || c == ',')
            {
                if (c == '(') lambdas.Push(!afterSpace && tokens is [.., { Kind: TokenKind.Name, SheetName: null } before] && before.Text.Equals("LAMBDA", StringComparison.OrdinalIgnoreCase));
                else if (c == ')') lambdas.TryPop(out _);
                tokens.Add(new Token(c == '(' ? TokenKind.LeftParenthesis : c == ')' ? TokenKind.RightParenthesis : TokenKind.Comma, i, c.ToString(), afterSpace) { Length = 1 });
                i++;
                continue;
            }

            // [y]: a LAMBDA's parameter a call may leave out (ADR-0845), which more arguments follow. Anywhere else it is a column of
            // the table the Formula stands in (ADR-0833).
            if (c == '[' && lambdas.TryPeek(out var inLambda) && inLambda && WideNamePattern().Match(formula, i + 1) is { Success: true } optional
                && OptionalEndPattern().IsMatch(formula, i + 1 + optional.Length))
            {
                tokens.Add(new Token(TokenKind.OptionalName, i, optional.Value, afterSpace) { Length = optional.Length + 2 });
                i += optional.Length + 2;
                continue;
            }

            var qualifiedError = QualifiedRefErrorPattern().Match(formula, i);
            if (qualifiedError.Success)
            {
                var raw = qualifiedError.Groups["sheet"].Value;
                var sheet = raw[0] == '\'' ? raw[1..^1].Replace("''", "'", StringComparison.Ordinal) : raw;
                tokens.Add(new Token(TokenKind.Error, i, qualifiedError.Value, afterSpace) { Error = ErrorValue.Ref, SheetName = sheet, Length = qualifiedError.Length });
                i += qualifiedError.Length;
                continue;
            }

            if (ReadThreeD(formula, i) is { } threeD)
            {
                // Sheet1:Sheet3!B2# is read as A1# is, and is #REF!, as Excel's (ADR-0331 §7).
                var (spanned, spanLength) = threeD;
                if (spanned.Shape == ReferenceShape.Cell && i + spanLength < formula.Length && formula[i + spanLength] == '#')
                {
                    spanned = spanned with { Spilled = true };
                    spanLength++;
                }
                tokens.Add(new Token(TokenKind.Reference, i, formula.Substring(i, spanLength), afterSpace) { Reference = spanned, Length = spanLength });
                i += spanLength;
                continue;
            }

            var reference = MatchAt(formula, i);
            if (reference.Success && TryReadReference(reference) is { } parsed)
            {
                // A1#: the Spill Range of the Formula in A1, written after one cell only (ADR-0125).
                var length = reference.Length;
                if (parsed.Shape == ReferenceShape.Cell && i + length < formula.Length && formula[i + length] == '#')
                {
                    parsed = parsed with { Spilled = true };
                    length++;
                }
                tokens.Add(new Token(TokenKind.Reference, i, formula.Substring(i, length), afterSpace) { Reference = parsed, Length = length });
                i += length;
                continue;
            }

            if (char.IsAsciiDigit(c) || c == '.')
            {
                var number = NumberPattern().Match(formula, i);
                if (!number.Success) throw new FormulaSyntaxException(formula, i, "this is not a number.");
                var value = ConstantParser.ParseFormulaNumber(number.Value);
                // Excel takes no number constant above 9.99999999999999E+307, its documented largest:
                // =1E308 is refused through COM and, typed, offered as the typo =E1308, which
                // ExSheet does not correct a Formula into (ADR-0047, second run).
                if (!double.IsFinite(value) || value > LargestConstant) throw new FormulaSyntaxException(formula, i, "the number is too large.");
                tokens.Add(new Token(TokenKind.Number, i, number.Value, afterSpace) { Number = value, Length = number.Length });
                i += number.Length;
                continue;
            }

            var qualified = QualifiedNamePattern().Match(formula, i);
            // Neither a function nor a table is a Sheet's.
            if (qualified.Success && !(i + qualified.Length < formula.Length && formula[i + qualified.Length] is '(' or '['))
            {
                var raw = qualified.Groups["sheet"].Value;
                var sheet = raw[0] == '\'' ? raw[1..^1].Replace("''", "'", StringComparison.Ordinal) : raw;
                tokens.Add(new Token(TokenKind.Name, i, qualified.Groups["name"].Value, afterSpace) { SheetName = sheet, Length = qualified.Length });
                i += qualified.Length;
                continue;
            }

            var name = WideNamePattern().Match(formula, i);
            if (name.Success)
            {
                var end = i + name.Length;
                if (end < formula.Length && formula[end] == '[')
                {
                    var structured = StructuredReference.Read(formula, end, name.Value, out var after);
                    tokens.Add(new Token(TokenKind.StructuredReference, i, formula[i..after], afterSpace) { Structured = structured, Length = after - i });
                    i = after;
                    continue;
                }
                tokens.Add(new Token(TokenKind.Name, i, name.Value, afterSpace) { Length = name.Length });
                i = end;
                continue;
            }

            // The table a Formula stands in, unnamed: [@Revenue] (ADR-0833).
            if (c == '[')
            {
                var unnamed = StructuredReference.Read(formula, i, "", out var after);
                tokens.Add(new Token(TokenKind.StructuredReference, i, formula[i..after], afterSpace) { Structured = unnamed, Length = after - i });
                i = after;
                continue;
            }

            var op = Array.Find(Operators, o => string.CompareOrdinal(formula, i, o, 0, o.Length) == 0);
            if (op is not null)
            {
                tokens.Add(new Token(TokenKind.Operator, i, op, afterSpace) { Length = op.Length });
                i += op.Length;
                continue;
            }

            throw new FormulaSyntaxException(formula, i, $"'{c}' is not part of the formula syntax ExSheet reads.");
        }
    }

    /// <summary>
    /// Reads the array constant that opens at <paramref name="at"/> (ADR-0834): numbers, text, booleans and Error
    /// Values, <c>,</c> between columns and <c>;</c> between rows, every row as long as the first. Excel takes nothing
    /// else in one: no Reference, name, sum or <c>%</c>.
    /// </summary>
    private static (ValueArray Array, int After) ReadArray(string formula, int at)
    {
        var rows = new List<List<Value>> { new() };
        var i = at + 1;
        while (true)
        {
            Skip();
            rows[^1].Add(Element());
            Skip();
            if (i >= formula.Length) throw Refuse("the array constant has no closing brace.");
            var c = formula[i];
            if (c is not (',' or ';' or '}')) throw Refuse($"'{c}' is not expected in an array constant.");
            i++;
            if (c == ',') continue;
            var width = rows[0].Count;
            if (rows[^1].Count != width) throw Refuse("every row of an array constant holds as many values.");
            if (c == ';')
            {
                rows.Add([]);
                continue;
            }
            if (rows.Count > Sheet.RowCount || width > Sheet.ColumnCount) throw Refuse("the array constant is larger than a Sheet.");
            var array = new ValueArray(rows.Count, width);
            for (var r = 0; r < rows.Count; r++)
            {
                for (var column = 0; column < width; column++) array[r, column] = rows[r][column];
            }
            return (array, i);
        }

        FormulaSyntaxException Refuse(string reason) => new(formula, i, reason);

        void Skip()
        {
            while (i < formula.Length && IsFormulaWhitespace(formula[i])) i++;
        }

        bool Spells(string word) => string.Compare(formula, i, word, 0, word.Length, StringComparison.OrdinalIgnoreCase) == 0;

        Value Element()
        {
            var c = i < formula.Length ? formula[i] : '\0';
            if (c == '"')
            {
                var close = i + 1;
                while (close < formula.Length && (formula[close] != '"' || (close + 1 < formula.Length && formula[close + 1] == '"')))
                {
                    close += formula[close] == '"' ? 2 : 1;
                }
                if (close >= formula.Length) throw Refuse("the text has no closing quotation mark.");
                var text = formula[(i + 1)..close].Replace("\"\"", "\"", StringComparison.Ordinal);
                i = close + 1;
                return Value.FromText(text);
            }
            for (var e = ErrorValue.Null; c == '#' && e <= ErrorValue.NA; e++)
            {
                if (!Spells(e.ToText())) continue;
                i += e.ToText().Length;
                return Value.FromError(e);
            }
            foreach (var truth in (bool[])[true, false])
            {
                var word = truth ? "TRUE" : "FALSE";
                if (!Spells(word) || WideNamePattern().Match(formula, i).Length != word.Length) continue;
                i += word.Length;
                return Value.FromBoolean(truth);
            }
            var negative = c == '-';
            var number = NumberPattern().Match(formula, Math.Min(negative ? i + 1 : i, formula.Length));
            if (!number.Success) throw Refuse("an array constant holds only numbers, text, TRUE, FALSE and Error Values.");
            var value = ConstantParser.ParseFormulaNumber(number.Value);
            if (!double.IsFinite(value) || value > LargestConstant) throw Refuse("the number is too large.");
            i += number.Length + (negative ? 1 : 0);
            return Value.FromNumber(negative ? -value : value);
        }
    }

    /// <summary>
    /// The Reference written at <paramref name="at"/>, as this grammar reads one there, or
    /// <see langword="null"/>: the match's groups say where its Sheet qualifier and each column
    /// and row part stand, <c>$</c> included — <c>c1</c>, <c>r1</c>, <c>c2</c>, <c>r2</c> for a
    /// cell or an area, <c>cc1</c>, <c>cc2</c> for whole columns and <c>rr1</c>, <c>rr2</c> for
    /// whole rows. Nothing that <see cref="Tokenize"/> would not read as a Reference: not a
    /// function name (<c>LOG10(</c>), a structured reference or a column past <c>XFD</c>.
    /// </summary>
    public static Match? MatchReference(string formula, int at)
    {
        var match = MatchAt(formula, at);
        return match.Success && TryReadReference(match) is not null ? match : null;
    }

    /// <summary>
    /// The Reference <see cref="MatchReference"/> finds at <paramref name="at"/>, read, and in
    /// <paramref name="length"/> how many characters it spans; <see langword="null"/> where it finds none.
    /// </summary>
    public static Reference? ReadReference(string formula, int at, out int length)
    {
        var match = ReferencePattern().Match(formula, at);
        var reference = match.Success ? TryReadReference(match) : null;
        length = reference is null ? 0 : match.Length;
        return reference;
    }

    /// <summary>
    /// The structured reference written at <paramref name="at"/> as <see cref="Tokenize"/> reads one there, and how many
    /// characters it spans; <see langword="null"/> where it reads none. One that names no table is read where its
    /// <c>[</c> stands.
    /// </summary>
    public static (StructuredReference Reference, int Length)? ReadStructuredReference(string formula, int at)
    {
        var name = WideNamePattern().Match(formula, at);
        var open = at + (name.Success ? name.Length : 0);
        if (open >= formula.Length || formula[open] != '[') return null;
        try
        {
            var read = StructuredReference.Read(formula, open, formula[at..open], out var after);
            return (read, after - at);
        }
        catch (FormulaSyntaxException)
        {
            return null;
        }
    }

    /// <summary>
    /// The 3D Reference written at <paramref name="at"/> (ADR-0331 §7) — a span of Sheets, then a cell,
    /// a rectangle, whole columns or whole rows, as after one Sheet's name — and how many characters it
    /// spans; <see langword="null"/> where none is. Only the lexer reads one: the readers the Formula Bar
    /// and <c>INDIRECT</c> use (<see cref="ReadReference"/>) read a Reference of one Sheet.
    /// </summary>
    private static (Reference Reference, int Length)? ReadThreeD(string formula, int at)
    {
        var span = SheetSpanPattern().Match(formula, at);
        if (!span.Success) return null;
        var place = MatchAt(formula, at + span.Length);
        if (!place.Success || place.Groups["sheet"].Success || TryReadReference(place) is not { } reference) return null;
        static string Unquoted(string name) => name.Replace("''", "'", StringComparison.Ordinal);
        return (reference with { SheetName = Unquoted(span.Groups["first"].Value), LastSheetName = Unquoted(span.Groups["last"].Value) }, span.Length + place.Length);
    }

    private static Reference? TryReadReference(Match match)
    {
        string? sheet = null;
        if (match.Groups["sheet"].Success)
        {
            var raw = match.Groups["sheet"].Value;
            sheet = raw[0] == '\'' ? raw[1..^1].Replace("''", "'", StringComparison.Ordinal) : raw;
        }

        if (match.Groups["c1"].Success)
        {
            if (!TryColumn(match.Groups["c1"].Value, out var c1, out var c1Abs) || !TryRow(match.Groups["r1"].Value, out var r1, out var r1Abs)) return null;
            if (!match.Groups["c2"].Success)
            {
                return new Reference(sheet, ReferenceShape.Cell, r1, c1, r1, c1, r1Abs, c1Abs, r1Abs, c1Abs);
            }
            if (!TryColumn(match.Groups["c2"].Value, out var c2, out var c2Abs) || !TryRow(match.Groups["r2"].Value, out var r2, out var r2Abs)) return null;
            // Excel writes a rectangle from its top-left corner, whichever corner was typed first.
            if (c2 < c1) (c1, c1Abs, c2, c2Abs) = (c2, c2Abs, c1, c1Abs);
            if (r2 < r1) (r1, r1Abs, r2, r2Abs) = (r2, r2Abs, r1, r1Abs);
            return Reference.Rectangle(sheet, r1, c1, r2, c2, r1Abs, c1Abs, r2Abs, c2Abs);
        }
        if (match.Groups["cc1"].Success)
        {
            if (!TryColumn(match.Groups["cc1"].Value, out var c1, out var c1Abs) || !TryColumn(match.Groups["cc2"].Value, out var c2, out var c2Abs)) return null;
            if (c2 < c1) (c1, c1Abs, c2, c2Abs) = (c2, c2Abs, c1, c1Abs);
            // Excel holds a whole column's rows as absolute: A:XFD is written $1:$1048576.
            return Reference.Rectangle(sheet, 0, c1, Sheet.RowCount - 1, c2, true, c1Abs, true, c2Abs);
        }
        {
            if (!TryRow(match.Groups["rr1"].Value, out var r1, out var r1Abs) || !TryRow(match.Groups["rr2"].Value, out var r2, out var r2Abs)) return null;
            if (r2 < r1) (r1, r1Abs, r2, r2Abs) = (r2, r2Abs, r1, r1Abs);
            return Reference.Rectangle(sheet, r1, 0, r2, Sheet.ColumnCount - 1, r1Abs, true, r2Abs, true);
        }
    }

    private static bool TryColumn(string text, out int column, out bool absolute)
    {
        absolute = text[0] == '$';
        return CellAddress.TryParseColumn(absolute ? text[1..] : text, out column);
    }

    private static bool TryRow(string text, out int row, out bool absolute)
    {
        absolute = text[0] == '$';
        var digits = absolute ? text[1..] : text;
        row = -1;
        if (digits[0] == '0' || !int.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var n) || n > Sheet.RowCount) return false;
        row = n - 1;
        return true;
    }
}
