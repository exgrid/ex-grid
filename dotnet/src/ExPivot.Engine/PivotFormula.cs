using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text;

namespace ExPivot.Engine;

/// <summary>Why a calculated field's formula cannot be read (ADR-0914), for words other than the sentence's.</summary>
public enum PivotFormulaRefusal
{
    /// <summary>It does not begin with <c>=</c>.</summary>
    NotAFormula = 0,

    /// <summary>It reads no field.</summary>
    NoField,

    /// <summary>A parenthesis is not closed.</summary>
    OpenParenthesis,

    /// <summary>A quote is not closed.</summary>
    OpenQuote,

    /// <summary>It nests over 32 deep.</summary>
    TooDeep,

    /// <summary>It calls a function a calculated field does not have.</summary>
    Function,

    /// <summary>It gives a function another number of arguments than it takes.</summary>
    Arguments,

    /// <summary>What stands at a place cannot be read there.</summary>
    Unread,
}

/// <summary>A formula that cannot be read (ADR-0914). Its message is one sentence that begins with <c>it</c>.</summary>
public sealed class PivotFormulaException : FormatException
{
    internal PivotFormulaException(PivotFormulaRefusal refusal, string message, string? name = null, int? at = null) : base(message)
    {
        Refusal = refusal;
        Function = name;
        At = at;
    }

    /// <summary>Why it cannot be read.</summary>
    public PivotFormulaRefusal Refusal { get; }

    /// <summary>The function, for <see cref="PivotFormulaRefusal.Function"/> and <see cref="PivotFormulaRefusal.Arguments"/>.</summary>
    public string? Function { get; }

    /// <summary>The place, for <see cref="PivotFormulaRefusal.Unread"/>: characters from 1, the <c>=</c> among them.</summary>
    public int? At { get; }
}

/// <summary>
/// The text of a calculated field (ADR-0914): Excel's, over the sums of fields. It is read into a Custom Aggregation's
/// <see cref="PivotExpression"/> (ADR-0888), which alone the engine computes.
/// </summary>
public static class PivotFormula
{
    /// <summary>The functions a formula takes, in the order a list shows them.</summary>
    public static IReadOnlyList<string> Functions { get; } =
        ["IF", "AND", "OR", "NOT", "IFERROR", "ROUND", "ROUNDUP", "ROUNDDOWN", "INT", "ABS", "MIN", "MAX", "SUM", "SQRT", "POWER", "LN", "EXP"];

    /// <summary>Reads the formula <paramref name="text"/>, beginning with <c>=</c>: each field in it is the sum of that field.</summary>
    /// <exception cref="PivotFormulaException">It cannot be read.</exception>
    public static PivotExpression Read(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        return new Reader(text).Read();
    }

    /// <summary>A field's name as a formula writes it: as it is, or in single quotes where it is not one word.</summary>
    public static string NameOf(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return WordOf(name, 0) == name ? name : $"'{name.Replace("'", "''", StringComparison.Ordinal)}'";
    }

    // The word that begins at `at`, or "" where none does: letters, digits, `_` and `.`, no digit first.
    private static string WordOf(string text, int at)
    {
        var to = at;
        while (to < text.Length && (char.IsLetter(text[to]) || text[to] == '_'
                   || (to > at && (char.IsNumber(text[to]) || text[to] == '.' || IsMark(text[to])))))
            to++;
        return text[at..to];
    }

    private static bool IsMark(char ch)
        => char.GetUnicodeCategory(ch) is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;

    // The levels a text nests before its expression is made: Excel's own limit, which bounds how deep the reader calls itself.
    private const int Deepest = 64;

    private static readonly (string Sign, PivotExpression.Operation Operation)[] Comparisons =
    [
        ("<>", PivotExpression.Operation.NotEqual), ("<=", PivotExpression.Operation.LessOrEqual), (">=", PivotExpression.Operation.GreaterOrEqual),
        ("=", PivotExpression.Operation.Equal), ("<", PivotExpression.Operation.Less), (">", PivotExpression.Operation.Greater),
    ];

    private sealed class Reader(string text)
    {
        private int _at = 1;
        private int _open;
        private bool _reads;

        public PivotExpression Read()
        {
            if (!text.StartsWith('='))
                throw new PivotFormulaException(PivotFormulaRefusal.NotAFormula, "it is written as a formula, beginning with '='");
            var root = Comparison();
            if (Next() != '\0')
                throw Unread(_at);
            return !_reads ? throw new PivotFormulaException(PivotFormulaRefusal.NoField, "it reads no field")
                : root.Depth > PivotExpression.Deepest ? throw TooDeep()
                : root;
        }

        // The character the reader stands at, past any space; '\0' at the end.
        private char Next()
        {
            while (_at < text.Length && text[_at] is ' ' or '\t' or '\r' or '\n' or '\u00A0' or '\u3000')
                _at++;
            return _at < text.Length ? text[_at] : '\0';
        }

        private PivotExpression Comparison()
        {
            var left = Sum();
            while (true)
            {
                Next();
                var found = false;
                foreach (var (sign, operation) in Comparisons)
                {
                    if (string.CompareOrdinal(text, _at, sign, 0, sign.Length) != 0)
                        continue;
                    _at += sign.Length;
                    left = PivotExpression.Unchecked(operation, left, Sum());
                    found = true;
                    break;
                }
                if (!found)
                    return left;
            }
        }

        private PivotExpression Sum()
        {
            var left = Product();
            for (var op = Next(); op is '+' or '-'; op = Next())
            {
                _at++;
                var right = Product();
                left = op == '-' ? PivotExpression.Unchecked(PivotExpression.Operation.Subtract, left, right)
                    : PivotExpression.Unchecked(PivotExpression.Operation.Add, [.. left.Terms, right]);
            }
            return left;
        }

        private PivotExpression Product()
        {
            var left = Power();
            for (var op = Next(); op is '*' or '/'; op = Next())
            {
                _at++;
                left = PivotExpression.Unchecked(op == '*' ? PivotExpression.Operation.Multiply : PivotExpression.Operation.Divide, left, Power());
            }
            return left;
        }

        // From the left, as Excel's: 2^3^2 is 64.
        private PivotExpression Power()
        {
            var left = Percent();
            while (Next() == '^')
            {
                _at++;
                left = PivotExpression.Unchecked(PivotExpression.Operation.Power, left, Percent());
            }
            return left;
        }

        private PivotExpression Percent()
        {
            var of = Signed();
            while (Next() == '%')
            {
                _at++;
                of = PivotExpression.Unchecked(PivotExpression.Operation.Divide, of, 100);
            }
            return of;
        }

        // A sign binds tighter than any operation, as Excel's does: -a^2 is (-a)^2.
        private PivotExpression Signed()
        {
            var negative = false;
            for (var sign = Next(); sign is '+' or '-'; sign = Next())
            {
                _at++;
                negative ^= sign == '-';
            }
            var of = Operand();
            return !negative ? of : of.AsNumber is { } number ? -number : PivotExpression.Unchecked(PivotExpression.Operation.Subtract, 0, of);
        }

        private PivotExpression Operand()
        {
            var ch = Next();
            if (ch == '(')
            {
                Enter();
                var inside = Comparison();
                Leave();
                return inside;
            }
            if (ch == '\'')
                return Quoted();
            if (NumberAt() is { Length: > 0 } number)
                return Number(number);
            var from = _at;
            var word = WordOf(text, from);
            if (word.Length == 0)
                throw Unread(from);
            _at += word.Length;
            if (Next() != '(')
                return Field(word);
            var name = word.ToUpperInvariant();
            if (!Functions.Contains(name))
                throw new PivotFormulaException(PivotFormulaRefusal.Function,
                    $"it calls {name}, which a calculated field does not have; it has {string.Join(", ", Functions)}", name);
            return Called(name, Arguments(name));
        }

        private PivotExpression Field(string name)
        {
            _reads = true;
            return PivotExpression.Sum(name);
        }

        // A name in single quotes, a quote inside written twice.
        private PivotExpression Quoted()
        {
            var from = _at;
            var name = new StringBuilder();
            for (var at = from + 1; ; at++)
            {
                if (at >= text.Length)
                    throw new PivotFormulaException(PivotFormulaRefusal.OpenQuote, "it has a quote that is not closed");
                if (text[at] == '\'')
                {
                    if (at + 1 >= text.Length || text[at + 1] != '\'')
                    {
                        if (name.Length == 0)
                            throw Unread(from);
                        _at = at + 1;
                        return Field(name.ToString());
                    }
                    at++;
                }
                name.Append(text[at]);
            }
        }

        private string NumberAt()
        {
            var to = _at;
            while (to < text.Length && char.IsAsciiDigit(text[to]))
                to++;
            var whole = to > _at;
            if (to < text.Length && text[to] == '.' && (whole || (to + 1 < text.Length && char.IsAsciiDigit(text[to + 1]))))
            {
                to++;
                while (to < text.Length && char.IsAsciiDigit(text[to]))
                    to++;
            }
            return text[_at..to];
        }

        private PivotExpression Number(string number)
        {
            // A number of more digits than a double holds is refused, never rounded to one that is not the one written.
            if (number.Replace(".", "", StringComparison.Ordinal).TrimStart('0').Length > 15)
                throw Unread(_at, number);
            _at += number.Length;
            return double.Parse(number, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture);
        }

        private PivotExpression[] Arguments(string name)
        {
            Enter();
            var given = new List<PivotExpression>();
            if (Next() != ')')
            {
                given.Add(Comparison());
                while (Next() == ',')
                {
                    _at++;
                    given.Add(Comparison());
                }
            }
            Leave();
            var (least, most) = name switch
            {
                "IF" => (2, 3),
                "AND" or "OR" or "MIN" or "MAX" or "SUM" => (1, int.MaxValue),
                "IFERROR" or "ROUND" or "ROUNDUP" or "ROUNDDOWN" or "POWER" => (2, 2),
                _ => (1, 1),
            };
            if (given.Count < least || given.Count > most)
            {
                var takes = most == int.MaxValue ? "one or more" : least == most ? $"{least}" : $"{least} or {most}";
                throw new PivotFormulaException(PivotFormulaRefusal.Arguments,
                    $"it gives {name} {(given.Count == 1 ? "1 argument" : $"{given.Count} arguments")}, and {name} takes {takes}", name);
            }
            return [.. given];
        }

        private void Enter()
        {
            if (_open == Deepest)
                throw TooDeep();
            _open++;
            _at++;
        }

        private void Leave()
        {
            var close = Next();
            if (close == '\0')
                throw new PivotFormulaException(PivotFormulaRefusal.OpenParenthesis, "it has a parenthesis that is not closed");
            if (close != ')')
                throw Unread(_at);
            _at++;
            _open--;
        }

        private static PivotFormulaException TooDeep() => new(PivotFormulaRefusal.TooDeep, "it nests over 32 deep");

        [SuppressMessage("Globalization", "CA1305", Justification = "A place in a text is a whole number from 1.")]
        private PivotFormulaException Unread(int at, string? what = null)
        {
            var place = $"it cannot be read at character {at + 1}";
            if (at >= text.Length)
                return new(PivotFormulaRefusal.Unread, $"{place}: it ends there", at: at + 1);
            what ??= WordOf(text, at);
            if (what.Length == 0)
                what = text.Substring(at, char.IsSurrogatePair(text, at) ? 2 : 1);
            return new(PivotFormulaRefusal.Unread, $"{place}: '{what}'", at: at + 1);
        }
    }

    private static PivotExpression Called(string name, PivotExpression[] given)
    {
        var only = given.Length == 1;
        return name switch
        {
            // IF without its third answers FALSE in Excel, which is 0.
            "IF" => Call(PivotExpression.Operation.If, given[0], given[1], given.Length == 3 ? given[2] : 0),
            "AND" => only ? Call(PivotExpression.Operation.NotEqual, given[0], 0) : Call(PivotExpression.Operation.And, given),
            "OR" => only ? Call(PivotExpression.Operation.NotEqual, given[0], 0) : Call(PivotExpression.Operation.Or, given),
            "NOT" => Call(PivotExpression.Operation.Not, given),
            "IFERROR" => Call(PivotExpression.Operation.IfError, given),
            "ROUND" => Call(PivotExpression.Operation.Round, given),
            "ROUNDUP" => Call(PivotExpression.Operation.RoundUp, given),
            "ROUNDDOWN" => Call(PivotExpression.Operation.RoundDown, given),
            "INT" => Call(PivotExpression.Operation.Int, given),
            "ABS" => Call(PivotExpression.Operation.Abs, given),
            "MIN" => only ? given[0] : Call(PivotExpression.Operation.Smallest, given),
            "MAX" => only ? given[0] : Call(PivotExpression.Operation.Largest, given),
            "SUM" => only ? given[0] : Call(PivotExpression.Operation.Add, given),
            "SQRT" => Call(PivotExpression.Operation.Sqrt, given),
            "POWER" => Call(PivotExpression.Operation.Power, given),
            "LN" => Call(PivotExpression.Operation.Ln, given),
            "EXP" => Call(PivotExpression.Operation.Exp, given),
            _ => throw new InvalidOperationException($"Internal: '{name}' is no function of a formula."),
        };

        static PivotExpression Call(PivotExpression.Operation operation, params PivotExpression[] operands) => PivotExpression.Unchecked(operation, operands);
    }
}
