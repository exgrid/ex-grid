using System.Numerics;
using System.Text;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions of whole numbers admitted from Microsoft's documentation (ADR-0840): CEILING and FLOOR
/// under their older names, EVEN, ODD, QUOTIENT, GCD, LCM, the factorials and counts, ROMAN and ARABIC, BASE
/// and DECIMAL, the conversions between binary, octal, decimal and hexadecimal, the BIT functions, DELTA,
/// GESTEP, SQRTPI and SERIESSUM.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>2^53: from here on not every whole number is a double, and GCD, LCM and BASE take none.</summary>
    private const double BeyondWhole = 9_007_199_254_740_992;

    /// <summary>A number argument as the older engineering functions take it: a boolean is refused, as no page says how it is read.</summary>
    private static bool TryPlainNumber(FunctionCall call, int index, out double number, out Operand failure)
    {
        number = 0;
        if (!TryScalar(call, index, out var value, out failure)) return false;
        if (value is { Kind: ValueKind.Boolean })
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        return TryNumber(call, index, out number, out failure);
    }

    /// <summary>A number's result, never the negative zero a division or a truncation leaves.</summary>
    private static Operand WithoutNegativeZero(double number) => Operand.Of(Evaluator.Number(number == 0 ? 0 : number));

    /// <summary>
    /// CEILING and FLOOR: <c>number</c> at the multiple of <c>significance</c> above or below it, both of one
    /// sign, or the number negative and the significance positive; a positive number with a negative
    /// significance is <c>#NUM!</c>. Refused: a significance of 0, and a quotient that is a whole number but
    /// for its last digits, as under CEILING.MATH.
    /// </summary>
    private static Operand Multiple(FunctionCall call, bool up)
    {
        if (!TryNumber(call, 0, out var number, out var failure)) return failure;
        if (!TryNumber(call, 1, out var significance, out failure)) return failure;
        if (significance == 0) return call.Evaluator.Refuse();
        if (number == 0) return Operand.Of(Value.FromNumber(0));
        if (number > 0 && significance < 0) return Operand.Of(ErrorValue.Num);
        if (WholeQuotient(number, significance) is not { } quotient) return call.Evaluator.Refuse();
        return WithoutNegativeZero((up ? Math.Ceiling(quotient) : Math.Floor(quotient)) * significance);
    }

    /// <summary><paramref name="number"/> / <paramref name="divisor"/>, or <see langword="null"/> where it is a whole number at fifteen digits and not in full: which side Excel takes there is not known.</summary>
    private static double? WholeQuotient(double number, double divisor)
    {
        var quotient = number / divisor;
        var nearest = Math.Round(quotient);
        return quotient != nearest && Arithmetic.ApproximatelyEqual(quotient, nearest) ? null : quotient;
    }

    private static Operand Ceiling(FunctionCall call) => Multiple(call, up: true);

    private static Operand Floor(FunctionCall call) => Multiple(call, up: false);

    /// <summary>EVEN: away from zero to an even whole number.</summary>
    private static Operand Even(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var number, out var failure)) return failure;
        var result = Math.Ceiling(Math.Abs(number) / 2) * 2;
        return Operand.Of(Evaluator.Number(number < 0 ? -result : result));
    }

    /// <summary>ODD: away from zero to an odd whole number; 0 is 1.</summary>
    private static Operand Odd(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var number, out var failure)) return failure;
        var whole = Math.Ceiling(Math.Abs(number));
        var result = whole % 2 == 0 ? whole + 1 : whole;
        return Operand.Of(Evaluator.Number(number < 0 ? -result : result));
    }

    /// <summary>QUOTIENT: the division's whole part, toward zero; by 0 <c>#DIV/0!</c>. Refused as CEILING is, near a whole number.</summary>
    private static Operand Quotient(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var number, out var failure)) return failure;
        if (!TryPlainNumber(call, 1, out var divisor, out failure)) return failure;
        if (divisor == 0) return Operand.Of(ErrorValue.Div0);
        return WholeQuotient(number, divisor) is { } quotient ? WithoutNegativeZero(Math.Truncate(quotient)) : call.Evaluator.Refuse();
    }

    /// <summary>
    /// The numbers GCD, LCM and MULTINOMIAL take, each truncated: one below 0, or of 2^53 or more, is
    /// <c>#NUM!</c>, a text that is no number <c>#VALUE!</c>, and a blank in a range is passed over. Refused: a
    /// text or a boolean in a range, a boolean typed, and no number at all.
    /// </summary>
    private static bool TryWholeNumbers(FunctionCall call, out List<double> numbers, out Operand failure)
    {
        numbers = [];
        failure = default;
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.Operand(i);
            if (operand.IsError)
            {
                failure = operand;
                return false;
            }
            if (operand.IsRange)
            {
                foreach (var value in call.Evaluator.RangeValues(operand))
                {
                    if (value.Kind != ValueKind.Number)
                    {
                        failure = value.IsError ? Operand.Of(value) : call.Evaluator.Refuse();
                        return false;
                    }
                    numbers.Add(Math.Truncate(value.Number));
                }
                continue;
            }
            if (!TryPlainNumber(call, i, out var number, out failure)) return false;
            numbers.Add(Math.Truncate(number));
        }
        if (numbers.Count == 0)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (!numbers.Any(n => n < 0 || n >= BeyondWhole)) return true;
        failure = Operand.Of(ErrorValue.Num);
        return false;
    }

    private static double CommonDivisor(double a, double b)
    {
        while (b != 0) (a, b) = (b, a % b);
        return a;
    }

    private static Operand Gcd(FunctionCall call) =>
        TryWholeNumbers(call, out var numbers, out var failure) ? WithoutNegativeZero(numbers.Aggregate(0.0, CommonDivisor)) : failure;

    /// <summary>LCM: <c>#NUM!</c> at 2^53; 0 where a number is 0.</summary>
    private static Operand Lcm(FunctionCall call)
    {
        if (!TryWholeNumbers(call, out var numbers, out var failure)) return failure;
        if (numbers.Contains(0)) return Operand.Of(Value.FromNumber(0));
        var result = 1.0;
        foreach (var number in numbers)
        {
            result = result / CommonDivisor(result, number) * number;
            if (result >= BeyondWhole) return Operand.Of(ErrorValue.Num);
        }
        return Operand.Of(Value.FromNumber(result));
    }

    /// <summary>A whole number computed exactly, as the double nearest it; past the largest one, <c>#NUM!</c>.</summary>
    private static Operand WholeResult(BigInteger whole) => Operand.Of(Evaluator.Number(CorrectlyRounded.RoundToDouble(whole, 0)));

    /// <summary><paramref name="from"/> × (<paramref name="from"/> + <paramref name="step"/>) × … up to <paramref name="to"/>, exactly.</summary>
    private static BigInteger ProductBy(int from, int to, int step)
    {
        var result = BigInteger.One;
        for (var k = from; k <= to; k += step) result *= k;
        return result;
    }

    /// <summary>FACT: of the number truncated; below 0, or past 170, <c>#NUM!</c>.</summary>
    private static Operand Fact(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var n, out var failure)) return failure;
        n = Math.Truncate(n);
        return n is < 0 or > 170 ? Operand.Of(ErrorValue.Num) : WholeResult(ProductBy(2, (int)n, 1));
    }

    /// <summary>FACTDOUBLE: n (n-2) (n-4) …; below 0, or past 300, <c>#NUM!</c>. Refused: -1, for which the page and the usual definition part.</summary>
    private static Operand FactDouble(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var n, out var failure)) return failure;
        n = Math.Truncate(n);
        if (n == -1) return call.Evaluator.Refuse();
        return n is < 0 or > 300 ? Operand.Of(ErrorValue.Num) : WholeResult(ProductBy(n % 2 == 0 ? 2 : 1, (int)n, 2));
    }

    /// <summary>The combinations of <paramref name="k"/> out of <paramref name="n"/>, exactly; <see langword="null"/> past what a double holds.</summary>
    private static BigInteger? Combinations(double n, double k)
    {
        var least = Math.Min(k, n - k);
        var result = BigInteger.One;
        var top = new BigInteger(n);
        for (var i = 1; i <= least; i++)
        {
            result = result * (top - i + 1) / i;
            // Each factor from here on is above 1, so the count only grows.
            if (i > 1000 && double.IsInfinity(CorrectlyRounded.RoundToDouble(result, 0))) return null;
        }
        return result;
    }

    /// <summary>The two whole numbers of COMBIN and its kin, truncated.</summary>
    private static bool TryTwoWhole(FunctionCall call, out double n, out double k, out Operand failure)
    {
        k = 0;
        if (!TryPlainNumber(call, 0, out n, out failure) || !TryPlainNumber(call, 1, out k, out failure)) return false;
        (n, k) = (Math.Truncate(n), Math.Truncate(k));
        return true;
    }

    private static Operand CountResult(BigInteger? count) => count is { } whole ? WholeResult(whole) : Operand.Of(ErrorValue.Num);

    /// <summary>COMBIN: a negative number, or fewer than chosen, is <c>#NUM!</c>.</summary>
    private static Operand Combin(FunctionCall call)
    {
        if (!TryTwoWhole(call, out var n, out var k, out var failure)) return failure;
        return n < 0 || k < 0 || n < k ? Operand.Of(ErrorValue.Num) : CountResult(Combinations(n, k));
    }

    /// <summary>COMBINA: the combinations with repetitions; a negative number is <c>#NUM!</c>. Refused: fewer than chosen, which the page rules out and its formula answers, and 0 items.</summary>
    private static Operand CombinA(FunctionCall call)
    {
        if (!TryTwoWhole(call, out var n, out var k, out var failure)) return failure;
        if (n < 0 || k < 0) return Operand.Of(ErrorValue.Num);
        return n < k || n == 0 ? call.Evaluator.Refuse() : CountResult(Combinations(n + k - 1, k));
    }

    /// <summary>PERMUT: n below 1, k below 0, or fewer than chosen, is <c>#NUM!</c>.</summary>
    private static Operand Permut(FunctionCall call)
    {
        if (!TryTwoWhole(call, out var n, out var k, out var failure)) return failure;
        if (n <= 0 || k < 0 || n < k) return Operand.Of(ErrorValue.Num);
        var result = BigInteger.One;
        var top = new BigInteger(n);
        for (var i = 0; i < k; i++)
        {
            result *= top - i;
            if (i > 0 && i % 100 == 0 && double.IsInfinity(CorrectlyRounded.RoundToDouble(result, 0))) return Operand.Of(ErrorValue.Num);
        }
        return WholeResult(result);
    }

    /// <summary>PERMUTATIONA: n to the k; a negative number is <c>#NUM!</c>. Refused: 0 items.</summary>
    private static Operand PermutationA(FunctionCall call)
    {
        if (!TryTwoWhole(call, out var n, out var k, out var failure)) return failure;
        if (n < 0 || k < 0) return Operand.Of(ErrorValue.Num);
        if (n == 0) return call.Evaluator.Refuse();
        if (n == 1) return Operand.Of(Value.FromNumber(1));
        return k > 1024 ? Operand.Of(ErrorValue.Num) : WholeResult(BigInteger.Pow(new BigInteger(n), (int)k));
    }

    /// <summary>MULTINOMIAL: the factorial of the sum over the product of the factorials. Refused: a sum past 170, whose factorial no double holds.</summary>
    private static Operand Multinomial(FunctionCall call)
    {
        if (!TryWholeNumbers(call, out var numbers, out var failure)) return failure;
        var sum = 0.0;
        var result = BigInteger.One;
        foreach (var number in numbers)
        {
            sum += number;
            if (sum > 170) return call.Evaluator.Refuse();
            result *= Combinations(sum, number)!.Value;
        }
        return WholeResult(result);
    }

    private const string Numerals = "MDCLXVI";
    private static readonly int[] NumeralValues = [1000, 500, 100, 50, 10, 5, 1];

    /// <summary>A whole number from 0 to 3999 in Roman numerals, <paramref name="form"/> 0 the classic one and each above it shorter.</summary>
    private static string RomanOf(int number, int form)
    {
        var rest = number;
        var text = new StringBuilder();
        for (var i = 0; i < 4; i++)
        {
            var at = 2 * i;
            var digit = rest / NumeralValues[at];
            if (digit % 5 == 4)
            {
                var over = digit == 4 ? at - 1 : at - 2;
                for (var step = 0; step < form && at < 6 && NumeralValues[over] - NumeralValues[at + 1] <= rest; step++) at++;
                text.Append(Numerals[at]).Append(Numerals[over]);
                rest += NumeralValues[at] - NumeralValues[over];
            }
            else
            {
                if (digit > 4) text.Append(Numerals[at - 1]);
                text.Append(Numerals[at], digit % 5);
                rest %= NumeralValues[at];
            }
        }
        return text.ToString();
    }

    /// <summary>ROMAN: <c>form</c> 0 to 4, TRUE the classic form and FALSE the simplest; a number below 0 or above 3999, or another form, is <c>#VALUE!</c>.</summary>
    private static Operand Roman(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var number, out var failure)) return failure;
        var form = 0.0;
        if (call.Has(1))
        {
            if (!TryScalar(call, 1, out var value, out failure)) return failure;
            if (value is { Kind: ValueKind.Boolean } flag) form = flag.Boolean ? 0 : 4;
            else if (!TryNumber(call, 1, out form, out failure)) return failure;
        }
        (number, form) = (Math.Truncate(number), Math.Truncate(form));
        return number is < 0 or > 3999 || form is < 0 or > 4 ? Operand.Of(ErrorValue.Value) : Operand.Of(Value.FromText(RomanOf((int)number, (int)form)));
    }

    /// <summary>
    /// ARABIC: the number a Roman numeral writes, in either case, spaces around it passed over, negative
    /// behind a minus sign; empty text is 0, and a text with any other character, or longer than 255,
    /// <c>#VALUE!</c>. Refused: numerals that ROMAN writes in none of its forms.
    /// </summary>
    private static Operand Arabic(FunctionCall call)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        if (value is not (null or { Kind: ValueKind.Text })) return Operand.Of(ErrorValue.Value);
        var given = value is { } typed ? typed.Text : "";
        if (given.Length > 255) return Operand.Of(ErrorValue.Value);
        var text = given.Trim(' ');
        if (text.Length == 0) return Operand.Of(Value.FromNumber(0));
        var negative = text[0] == '-';
        if (negative) text = text[1..];
        if (!text.All(c => Numerals.Contains(char.ToUpperInvariant(c)) && char.IsAscii(c))) return Operand.Of(ErrorValue.Value);
        var upper = text.ToUpperInvariant();
        var number = 0;
        for (var i = 0; i < upper.Length; i++)
        {
            var own = NumeralValues[Numerals.IndexOf(upper[i])];
            var next = i + 1 < upper.Length ? NumeralValues[Numerals.IndexOf(upper[i + 1])] : 0;
            number += own < next ? -own : own;
        }
        var written = number is > 0 and <= 3999 && Enumerable.Range(0, 5).Any(form => RomanOf(number, form) == upper);
        return written ? Operand.Of(Value.FromNumber(negative ? -number : number)) : call.Evaluator.Refuse();
    }

    /// <summary>A whole number of at most 2^53 written in a base, upper-case letters after 9.</summary>
    private static string DigitsIn(double number, int radix)
    {
        var rest = (long)number;
        var digits = new StringBuilder();
        do
        {
            digits.Insert(0, "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[(int)(rest % radix)]);
            rest /= radix;
        }
        while (rest > 0);
        return digits.ToString();
    }

    /// <summary>BASE: the number in <c>radix</c> 2 to 36, zeros in front up to <c>min_length</c>; a number outside 0 to 2^53, or another radix or length past 255, is <c>#NUM!</c>.</summary>
    private static Operand Base(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var number, out var failure)) return failure;
        if (!TryNumber(call, 1, out var radix, out failure)) return failure;
        var length = 0.0;
        if (call.Has(2) && !TryNumber(call, 2, out length, out failure)) return failure;
        (number, radix, length) = (Math.Truncate(number), Math.Truncate(radix), Math.Truncate(length));
        if (number < 0 || number >= BeyondWhole || radix is < 2 or > 36 || length is < 0 or > 255) return Operand.Of(ErrorValue.Num);
        return Operand.Of(Value.FromText(DigitsIn(number, (int)radix).PadLeft((int)length, '0')));
    }

    /// <summary>The number <paramref name="text"/> writes in <paramref name="radix"/>; <see langword="null"/> where a character is no digit of it.</summary>
    private static double? NumberIn(string text, int radix)
    {
        var number = 0.0;
        foreach (var c in text)
        {
            var digit = c switch
            {
                >= '0' and <= '9' => c - '0',
                >= 'A' and <= 'Z' => c - 'A' + 10,
                >= 'a' and <= 'z' => c - 'a' + 10,
                _ => 36,
            };
            if (digit >= radix) return null;
            number = (number * radix) + digit;
        }
        return number;
    }

    /// <summary>
    /// DECIMAL: the number a text writes in <c>radix</c>, in either case. Refused: what the page answers
    /// "#NUM! or #VALUE!" to, a radix outside 2 to 36 or a character that is no digit of it, and an empty text
    /// or a number of 2^53 or more.
    /// </summary>
    private static Operand Decimal(FunctionCall call)
    {
        if (!TryText(call, 0, out var text, out var failure)) return failure;
        if (!TryNumber(call, 1, out var radix, out failure)) return failure;
        radix = Math.Truncate(radix);
        if (radix is < 2 or > 36 || text.Length is 0 or > 255) return call.Evaluator.Refuse();
        return NumberIn(text, (int)radix) is { } number && number < BeyondWhole ? Operand.Of(Value.FromNumber(number)) : call.Evaluator.Refuse();
    }

    /// <summary>Two's complement in ten digits: 10 bits of binary, 30 of octal, 40 of hexadecimal.</summary>
    private static double SpanOf(int radix) => radix switch
    {
        2 => 1L << 10,
        8 => 1L << 30,
        16 => 1L << 40,
        _ => throw new ArgumentOutOfRangeException(nameof(radix), radix, "Internal: no base of the conversions."),
    };

    /// <summary>
    /// What the ten digits of BIN2DEC and its kin write, the first bit its sign: more than ten characters, or
    /// one that is no digit, is <c>#NUM!</c>. Refused: a boolean, a blank and an empty text.
    /// </summary>
    private static bool TryComplement(FunctionCall call, int radix, out double number, out Operand failure)
    {
        number = 0;
        if (!TryScalar(call, 0, out var value, out failure)) return false;
        var text = value is null or { Kind: ValueKind.Boolean } ? "" : call.Evaluator.ToText(value);
        if (text.Length == 0)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (text.Length > 10 || NumberIn(text, radix) is not { } read)
        {
            failure = Operand.Of(ErrorValue.Num);
            return false;
        }
        number = read >= SpanOf(radix) / 2 ? read - SpanOf(radix) : read;
        return true;
    }

    /// <summary>
    /// A whole number in the ten digits of a base: outside what they hold, <c>#NUM!</c>; one below 0 in two's
    /// complement, whatever <c>places</c> says; else with zeros in front up to <c>places</c>, <c>#NUM!</c> where
    /// they are too few or below 0. Refused: <c>places</c> of 0 or past 10.
    /// </summary>
    private static Operand InDigits(FunctionCall call, double number, int radix)
    {
        var places = 0.0;
        if (call.Has(1))
        {
            if (!TryPlainNumber(call, 1, out places, out var failure)) return failure;
            places = Math.Truncate(places);
            if (places < 0) return Operand.Of(ErrorValue.Num);
            if (places is 0 or > 10) return call.Evaluator.Refuse();
        }
        var span = SpanOf(radix);
        if (number < -span / 2 || number >= span / 2) return Operand.Of(ErrorValue.Num);
        if (number < 0) return Operand.Of(Value.FromText(DigitsIn(number + span, radix)));
        var digits = DigitsIn(number, radix);
        return places > 0 && digits.Length > places ? Operand.Of(ErrorValue.Num) : Operand.Of(Value.FromText(digits.PadLeft((int)places, '0')));
    }

    private static Operand FromDecimal(FunctionCall call, int radix) =>
        TryPlainNumber(call, 0, out var number, out var failure) ? InDigits(call, Math.Truncate(number), radix) : failure;

    private static Operand ToDecimal(FunctionCall call, int radix) =>
        TryComplement(call, radix, out var number, out var failure) ? Operand.Of(Value.FromNumber(number)) : failure;

    private static Operand Between(FunctionCall call, int from, int to) =>
        TryComplement(call, from, out var number, out var failure) ? InDigits(call, number, to) : failure;

    private static Operand Bin2Dec(FunctionCall call) => ToDecimal(call, 2);

    private static Operand Bin2Hex(FunctionCall call) => Between(call, 2, 16);

    private static Operand Bin2Oct(FunctionCall call) => Between(call, 2, 8);

    private static Operand Dec2Bin(FunctionCall call) => FromDecimal(call, 2);

    private static Operand Dec2Hex(FunctionCall call) => FromDecimal(call, 16);

    private static Operand Dec2Oct(FunctionCall call) => FromDecimal(call, 8);

    private static Operand Hex2Bin(FunctionCall call) => Between(call, 16, 2);

    private static Operand Hex2Dec(FunctionCall call) => ToDecimal(call, 16);

    private static Operand Hex2Oct(FunctionCall call) => Between(call, 16, 8);

    private static Operand Oct2Bin(FunctionCall call) => Between(call, 8, 2);

    private static Operand Oct2Dec(FunctionCall call) => ToDecimal(call, 8);

    private static Operand Oct2Hex(FunctionCall call) => Between(call, 8, 16);

    /// <summary>The largest number the BIT functions take.</summary>
    private const long MostBits = (1L << 48) - 1;

    /// <summary>A number of the BIT functions: one below 0, above 2^48-1 or not whole is <c>#NUM!</c>.</summary>
    private static bool TryBits(FunctionCall call, int index, out long bits, out Operand failure)
    {
        bits = 0;
        if (!TryPlainNumber(call, index, out var number, out failure)) return false;
        if (number is < 0 or > MostBits || number != Math.Floor(number))
        {
            failure = Operand.Of(ErrorValue.Num);
            return false;
        }
        bits = (long)number;
        return true;
    }

    private static Operand Bitwise(FunctionCall call, Func<long, long, long> combine)
    {
        if (!TryBits(call, 0, out var a, out var failure)) return failure;
        return TryBits(call, 1, out var b, out failure) ? Operand.Of(Value.FromNumber(combine(a, b))) : failure;
    }

    private static Operand BitAnd(FunctionCall call) => Bitwise(call, (a, b) => a & b);

    private static Operand BitOr(FunctionCall call) => Bitwise(call, (a, b) => a | b);

    private static Operand BitXor(FunctionCall call) => Bitwise(call, (a, b) => a ^ b);

    /// <summary>BITLSHIFT and BITRSHIFT: a shift below 0 goes the other way; one past 53 either way, or a result above 2^48-1, is <c>#NUM!</c>. Refused: a shift that is not whole.</summary>
    private static Operand Shift(FunctionCall call, int direction)
    {
        if (!TryBits(call, 0, out var number, out var failure)) return failure;
        if (!TryPlainNumber(call, 1, out var by, out failure)) return failure;
        if (Math.Abs(by) > 53) return Operand.Of(ErrorValue.Num);
        if (by != Math.Floor(by)) return call.Evaluator.Refuse();
        var left = (int)by * direction;
        var result = left >= 0 ? new BigInteger(number) << left : new BigInteger(number) >> -left;
        return result > MostBits ? Operand.Of(ErrorValue.Num) : Operand.Of(Value.FromNumber((long)result));
    }

    private static Operand BitLShift(FunctionCall call) => Shift(call, 1);

    private static Operand BitRShift(FunctionCall call) => Shift(call, -1);

    /// <summary>The two numbers of DELTA and GESTEP, the second 0 when left out.</summary>
    private static bool TryTwoNumbers(FunctionCall call, out double first, out double second, out Operand failure)
    {
        second = 0;
        return TryPlainNumber(call, 0, out first, out failure) && (!call.Has(1) || TryPlainNumber(call, 1, out second, out failure));
    }

    /// <summary>DELTA: 1 where the two numbers are equal, 0 otherwise.</summary>
    private static Operand Delta(FunctionCall call) =>
        TryTwoNumbers(call, out var a, out var b, out var failure) ? Operand.Of(Value.FromNumber(a == b ? 1 : 0)) : failure;

    /// <summary>GESTEP: 1 where the number is at least the step, 0 otherwise.</summary>
    private static Operand GeStep(FunctionCall call) =>
        TryTwoNumbers(call, out var a, out var b, out var failure) ? Operand.Of(Value.FromNumber(a >= b ? 1 : 0)) : failure;

    /// <summary>SQRTPI: the square root of the number times pi; below 0 <c>#NUM!</c>.</summary>
    private static Operand SqrtPi(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var number, out var failure)) return failure;
        return number < 0 ? Operand.Of(ErrorValue.Num) : Operand.Of(Evaluator.Number(Math.Sqrt(number * Math.PI)));
    }

    /// <summary>
    /// SERIESSUM: a1 x^n + a2 x^(n+m) + a3 x^(n+2m) + …, a term at a time; a coefficient that is no number is
    /// <c>#VALUE!</c>, and a power with no answer <c>#NUM!</c>. Refused: an <c>x</c> of 0, and a blank coefficient.
    /// </summary>
    private static Operand SeriesSum(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var x, out var failure)) return failure;
        if (!TryPlainNumber(call, 1, out var first, out failure)) return failure;
        if (!TryPlainNumber(call, 2, out var step, out failure)) return failure;
        var operand = call.Operand(3);
        if (operand.IsError) return operand;
        var coefficients = new List<double>();
        foreach (var value in call.Evaluator.ToArray(operand).All())
        {
            if (value is not { } given) return call.Evaluator.Refuse();
            if (given.Kind != ValueKind.Number) return given.IsError ? Operand.Of(given) : Operand.Of(ErrorValue.Value);
            coefficients.Add(given.Number);
        }
        if (x == 0) return call.Evaluator.Refuse();
        var sum = 0.0;
        for (var i = 0; i < coefficients.Count; i++)
        {
            if (Arithmetic.Power(x, first + (i * step)) is not { } power) return Operand.Of(ErrorValue.Num);
            sum += coefficients[i] * power;
        }
        return Operand.Of(Evaluator.Number(sum));
    }
}
