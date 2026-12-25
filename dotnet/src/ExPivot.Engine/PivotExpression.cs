using System.Globalization;
using System.Numerics;
using System.Text;
using System.Text.Json;
using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>
/// What a Custom Aggregation computes (ADR-0888): a number, an Aggregation of a field, or arithmetic over
/// other expressions, written with C#'s operators —
/// <c>PivotExpression.Sum("Revenue") / PivotExpression.Sum("Units")</c>. It is data and never a delegate: it
/// stands in the layout, so a saved report, a server and the browser's engine carry it whole. Every cell,
/// subtotal and grand total evaluates it over its own records' Aggregations, never over the figures below it.
/// Two are equal when they are written alike.
/// </summary>
public sealed class PivotExpression : IEquatable<PivotExpression>
{
    // The deepest an expression nests: a guard on the reader's stack, never on what is computed.
    internal const int Deepest = 32;

    // Those after Exp came with calculated fields (ADR-0914): a reader of the layout before that knows none of them.
    internal enum Operation
    {
        Add, Subtract, Multiply, Divide, Power, Largest, Smallest, Abs, Sqrt, Ln, Exp,
        Equal, NotEqual, Less, LessOrEqual, Greater, GreaterOrEqual, And, Or, Not, If, IfError, Round, RoundUp, RoundDown, Int,
    }

    private static readonly (Operation Value, string Name, int Operands)[] Operations =
    [
        // Operands: 0 for two or more.
        (Operation.Add, "add", 0), (Operation.Subtract, "subtract", 2), (Operation.Multiply, "multiply", 0),
        (Operation.Divide, "divide", 2), (Operation.Power, "power", 2), (Operation.Largest, "largest", 0),
        (Operation.Smallest, "smallest", 0), (Operation.Abs, "abs", 1), (Operation.Sqrt, "sqrt", 1),
        (Operation.Ln, "ln", 1), (Operation.Exp, "exp", 1),
        (Operation.Equal, "equal", 2), (Operation.NotEqual, "notEqual", 2), (Operation.Less, "less", 2),
        (Operation.LessOrEqual, "lessOrEqual", 2), (Operation.Greater, "greater", 2), (Operation.GreaterOrEqual, "greaterOrEqual", 2),
        (Operation.And, "and", 0), (Operation.Or, "or", 0), (Operation.Not, "not", 1), (Operation.If, "if", 3),
        (Operation.IfError, "ifError", 2), (Operation.Round, "round", 2), (Operation.RoundUp, "roundUp", 2),
        (Operation.RoundDown, "roundDown", 2), (Operation.Int, "int", 1),
    ];

    private readonly double? _number;
    private readonly PivotAggregation? _aggregation;
    private readonly string? _field;
    private readonly Operation _operation;
    private readonly PivotExpression[] _operands = [];
    private readonly int _depth = 1;

    private PivotExpression(double number)
    {
        if (!double.IsFinite(number))
            throw new ArgumentException($"An expression's number is finite, not {number.ToString(CultureInfo.InvariantCulture)} (ADR-0888).", nameof(number));
        _number = number == 0 ? 0 : number;
    }

    private PivotExpression(PivotAggregation aggregation, string? field)
    {
        if (!Enum.IsDefined(aggregation))
            throw new ArgumentOutOfRangeException(nameof(aggregation), aggregation, "Unknown Aggregation.");
        _aggregation = aggregation;
        _field = field;
    }

    private PivotExpression(Operation operation, params PivotExpression[] operands) : this(operands, operation)
    {
        if (_depth > Deepest)
            throw new ArgumentException($"An expression nests {Deepest} deep at most (ADR-0888).");
    }

    private PivotExpression(PivotExpression[] operands, Operation operation)
    {
        foreach (var operand in operands)
            ArgumentNullException.ThrowIfNull(operand, nameof(operands));
        _operation = operation;
        _operands = [.. operands];
        _depth = 1 + operands.Max(operand => operand._depth);
    }

    // An expression whose depth the caller judges, which a formula's reader does once it has read the whole (ADR-0914).
    internal static PivotExpression Unchecked(Operation operation, params PivotExpression[] operands) => new(operands, operation);

    internal int Depth => _depth;

    internal double? AsNumber => _number;

    // What an addition adds, or the expression alone.
    internal IEnumerable<PivotExpression> Terms => _operands.Length > 0 && _operation == Operation.Add ? _operands : [this];

    // How many parts it is made of.
    internal int Size => 1 + _operands.Sum(operand => operand.Size);

    internal bool UsesLaterOperations => _operands.Length > 0 && (_operation > Operation.Exp || _operands.Any(operand => operand.UsesLaterOperations));

    // The expression with each Aggregation of a named field in the place of which `of` gives another expression.
    internal PivotExpression WithReads(Func<string, PivotExpression?> of)
        => _aggregation is not null ? _field is { } field && of(field) is { } other ? other : this
            : _operands.Length == 0 ? this
            : Unchecked(_operation, Array.ConvertAll(_operands, operand => operand.WithReads(of)));

    /// <summary>A number.</summary>
    public static PivotExpression Number(double value) => new(value);

    /// <summary>An Aggregation of the field named <paramref name="field"/>, or, where it is null, of the Value
    /// Field's own: the expression is then an Aggregation of whichever field it is chosen for.</summary>
    public static PivotExpression Of(PivotAggregation aggregation, string? field = null)
    {
        if (field is not null)
            ArgumentException.ThrowIfNullOrEmpty(field);
        return new(aggregation, field);
    }

    /// <summary>The sum of a field, or of the Value Field's own.</summary>
    public static PivotExpression Sum(string? field = null) => Of(PivotAggregation.Sum, field);

    /// <summary>How many values a field has, or the Value Field's own.</summary>
    public static PivotExpression Count(string? field = null) => Of(PivotAggregation.Count, field);

    /// <summary>The average of a field, or of the Value Field's own.</summary>
    public static PivotExpression Average(string? field = null) => Of(PivotAggregation.Average, field);

    /// <summary>The largest number of a field, or of the Value Field's own.</summary>
    public static PivotExpression Max(string? field = null) => Of(PivotAggregation.Max, field);

    /// <summary>The smallest number of a field, or of the Value Field's own.</summary>
    public static PivotExpression Min(string? field = null) => Of(PivotAggregation.Min, field);

    /// <summary>The largest of several expressions, passing over the empty ones.</summary>
    public static PivotExpression Largest(params PivotExpression[] of) => Several(Operation.Largest, of);

    /// <summary>The smallest of several expressions, passing over the empty ones.</summary>
    public static PivotExpression Smallest(params PivotExpression[] of) => Several(Operation.Smallest, of);

    /// <summary><paramref name="value"/> to the power <paramref name="power"/>.</summary>
    public static PivotExpression Power(PivotExpression value, PivotExpression power) => new(Operation.Power, value, power);

    /// <summary>The magnitude.</summary>
    public static PivotExpression Abs(PivotExpression value) => new(Operation.Abs, value);

    /// <summary>The square root: <c>#NUM!</c> below 0.</summary>
    public static PivotExpression Sqrt(PivotExpression value) => new(Operation.Sqrt, value);

    /// <summary>The natural logarithm: <c>#NUM!</c> at 0 and below.</summary>
    public static PivotExpression Ln(PivotExpression value) => new(Operation.Ln, value);

    /// <summary>e to the power <paramref name="value"/>.</summary>
    public static PivotExpression Exp(PivotExpression value) => new(Operation.Exp, value);

    /// <summary>1 where the two are equal, and 0 where they are not.</summary>
    public static PivotExpression Equal(PivotExpression left, PivotExpression right) => new(Operation.Equal, left, right);

    /// <summary>1 where the two are not equal, and 0 where they are.</summary>
    public static PivotExpression NotEqual(PivotExpression left, PivotExpression right) => new(Operation.NotEqual, left, right);

    /// <summary>1 where the first is below the second, and 0 elsewhere.</summary>
    public static PivotExpression operator <(PivotExpression left, PivotExpression right) => new(Operation.Less, left, right);

    /// <summary>1 where the first is above the second, and 0 elsewhere.</summary>
    public static PivotExpression operator >(PivotExpression left, PivotExpression right) => new(Operation.Greater, left, right);

    /// <summary>1 where the first is at most the second, and 0 elsewhere.</summary>
    public static PivotExpression operator <=(PivotExpression left, PivotExpression right) => new(Operation.LessOrEqual, left, right);

    /// <summary>1 where the first is at least the second, and 0 elsewhere.</summary>
    public static PivotExpression operator >=(PivotExpression left, PivotExpression right) => new(Operation.GreaterOrEqual, left, right);

    /// <summary>1 where every one is true, any number but 0, and 0 elsewhere.</summary>
    public static PivotExpression And(params PivotExpression[] of) => Several(Operation.And, of);

    /// <summary>1 where one of them is true, any number but 0, and 0 elsewhere.</summary>
    public static PivotExpression Or(params PivotExpression[] of) => Several(Operation.Or, of);

    /// <summary>1 where it is 0, and 0 elsewhere.</summary>
    public static PivotExpression Not(PivotExpression value) => new(Operation.Not, value);

    /// <summary><paramref name="then"/> where <paramref name="condition"/> is any number but 0, and
    /// <paramref name="otherwise"/> where it is 0. An error in the one not taken is not the answer.</summary>
    public static PivotExpression If(PivotExpression condition, PivotExpression then, PivotExpression otherwise) => new(Operation.If, condition, then, otherwise);

    /// <summary><paramref name="otherwise"/> where <paramref name="value"/> is an error.</summary>
    public static PivotExpression IfError(PivotExpression value, PivotExpression otherwise) => new(Operation.IfError, value, otherwise);

    /// <summary>At so many decimal places, a half away from 0; before the point where they are below 0. From -28 to 28:
    /// <c>#NUM!</c> beyond.</summary>
    public static PivotExpression Round(PivotExpression value, PivotExpression places) => new(Operation.Round, value, places);

    /// <summary>At so many decimal places, away from 0.</summary>
    public static PivotExpression RoundUp(PivotExpression value, PivotExpression places) => new(Operation.RoundUp, value, places);

    /// <summary>At so many decimal places, toward 0.</summary>
    public static PivotExpression RoundDown(PivotExpression value, PivotExpression places) => new(Operation.RoundDown, value, places);

    /// <summary>The whole number at or below it.</summary>
    public static PivotExpression Int(PivotExpression value) => new(Operation.Int, value);

    /// <summary>A number stands where an expression does.</summary>
    public static implicit operator PivotExpression(double value) => new(value);

    /// <summary>The two added.</summary>
    public static PivotExpression operator +(PivotExpression left, PivotExpression right) => new(Operation.Add, left, right);

    /// <summary>The second taken from the first.</summary>
    public static PivotExpression operator -(PivotExpression left, PivotExpression right) => new(Operation.Subtract, left, right);

    /// <summary>The two multiplied.</summary>
    public static PivotExpression operator *(PivotExpression left, PivotExpression right) => new(Operation.Multiply, left, right);

    /// <summary>The first divided by the second: <c>#DIV/0!</c> where that is 0.</summary>
    public static PivotExpression operator /(PivotExpression left, PivotExpression right) => new(Operation.Divide, left, right);

    private static PivotExpression Several(Operation operation, PivotExpression[] of)
    {
        ArgumentNullException.ThrowIfNull(of);
        return of.Length < 2 ? throw new ArgumentException("Of two expressions or more (ADR-0888).", nameof(of)) : new(operation, of);
    }

    // ---- What it reads -------------------------------------------------------------------------

    /// <summary>Whether it reads the Value Field's own field without naming it.</summary>
    public bool ReadsOwnField => _aggregation is not null ? _field is null : _operands.Any(operand => operand.ReadsOwnField);

    /// <summary>Every Aggregation it reads, in the order it names them, the Value Field's own field being
    /// <paramref name="own"/>.</summary>
    /// <param name="own">The Value Field's own field.</param>
    public IEnumerable<(string Field, PivotAggregation Aggregation)> Reads(string own)
        => _aggregation is { } aggregation ? [(_field ?? own, aggregation)] : _operands.SelectMany(operand => operand.Reads(own));

    // ---- Evaluating it -------------------------------------------------------------------------

    /// <summary>
    /// The expression over one cell's Aggregations, which <paramref name="read"/> answers for a field. A cell in
    /// which every Aggregation read is empty is empty; otherwise an empty one counts as 0, as Excel's arithmetic
    /// counts a Blank, but for <see cref="Largest"/> and <see cref="Smallest"/>, which pass over it. The first
    /// error met, from the left, is the answer.
    /// </summary>
    internal AggregateValue Evaluate(string own, Func<string, PivotAggregation, AggregateValue> read)
    {
        var any = false;
        var value = Value(this);
        // An empty branch of an If is 0 beside a figure that is there, as every other empty operand is.
        return !any ? AggregateValue.Empty : value.IsEmpty ? AggregateValue.Of(0m) : value;

        AggregateValue Value(PivotExpression each)
        {
            if (each._number is { } number)
                return double.IsInteger(number) && Math.Abs(number) <= 9007199254740991 ? AggregateValue.Of((decimal)(long)number) : AggregateValue.Of(number);
            if (each._aggregation is { } aggregation)
            {
                var answer = read(each._field ?? own, aggregation);
                any |= !answer.IsEmpty;
                return answer;
            }
            var operands = Array.ConvertAll(each._operands, Value);
            // Every operand is read, so that whether the cell is empty does not turn on the one taken.
            if (each._operation == Operation.IfError)
                return operands[0].IsError ? operands[1] : operands[0];
            if (each._operation == Operation.If)
                return operands[0].IsError ? operands[0] : IsTrue(operands[0]) ? operands[1] : operands[2];
            foreach (var operand in operands)
            {
                if (operand.IsError)
                    return operand;
            }
            return Computed(each._operation, operands);
        }
    }

    private static AggregateValue Computed(Operation operation, AggregateValue[] operands)
    {
        if (operation is Operation.Largest or Operation.Smallest)
        {
            var best = AggregateValue.Empty;
            foreach (var each in operands)
            {
                if (each.IsEmpty)
                    continue;
                var order = best.IsEmpty ? 0 : Compared(each, best);
                if (best.IsEmpty || (operation == Operation.Largest ? order > 0 : order < 0))
                    best = each;
            }
            return best;
        }
        var numbers = Array.ConvertAll(operands, operand => operand.IsEmpty ? AggregateValue.Of(0m) : operand);
        var first = numbers[0];
        return operation switch
        {
            Operation.Add => numbers.Aggregate(Added),
            Operation.Subtract => Added(first, Negated(numbers[1])),
            Operation.Multiply => numbers.Aggregate(Multiplied),
            Operation.Divide => numbers[1].Number == 0 ? AggregateValue.DivideByZero : Finite(first.Number / numbers[1].Number),
            Operation.Power => Finite(Math.Pow(first.Number, numbers[1].Number)),
            Operation.Abs => first.Number < 0 ? Negated(first) : first,
            Operation.Sqrt => Finite(Math.Sqrt(first.Number)),
            Operation.Ln => Finite(Math.Log(first.Number)),
            Operation.Exp => Finite(Math.Exp(first.Number)),
            Operation.Equal => Truth(Compared(first, numbers[1]) == 0),
            Operation.NotEqual => Truth(Compared(first, numbers[1]) != 0),
            Operation.Less => Truth(Compared(first, numbers[1]) < 0),
            Operation.LessOrEqual => Truth(Compared(first, numbers[1]) <= 0),
            Operation.Greater => Truth(Compared(first, numbers[1]) > 0),
            Operation.GreaterOrEqual => Truth(Compared(first, numbers[1]) >= 0),
            Operation.And => Truth(Array.TrueForAll(numbers, IsTrue)),
            Operation.Or => Truth(Array.Exists(numbers, IsTrue)),
            Operation.Not => Truth(!IsTrue(first)),
            Operation.Round or Operation.RoundUp or Operation.RoundDown => Rounded(first, numbers[1].Number, operation),
            Operation.Int => Rounded(first, 0, operation),
            _ => throw new InvalidOperationException($"Internal: '{operation}' is no operation."),
        };
    }

    // Two decimals by their values, anything else as doubles.
    private static int Compared(AggregateValue a, AggregateValue b)
        => a.Exact is { } x && b.Exact is { } y ? x.CompareTo(y) : a.Number.CompareTo(b.Number);

    // A decimal while both are and a decimal holds the sum; a double otherwise.
    private static AggregateValue Added(AggregateValue a, AggregateValue b)
    {
        if (a.Exact is { } x && b.Exact is { } y)
        {
            try
            {
                return AggregateValue.Of(AggregateArithmetic.Canonical(x + y));
            }
            catch (OverflowException)
            {
                // No decimal holds it: Excel's double, below.
            }
        }
        return AggregateValue.Of(a.Number + b.Number);
    }

    private static AggregateValue Negated(AggregateValue value) => value.Exact is { } exact ? AggregateValue.Of(0 - exact) : AggregateValue.Of(-value.Number);

    // A decimal while both are and a decimal holds the product whole; a double otherwise, never a decimal rounded.
    private static AggregateValue Multiplied(AggregateValue a, AggregateValue b)
        => a.Exact is { } x && b.Exact is { } y && Product(x, y) is { } product ? AggregateValue.Of(product) : AggregateValue.Of(a.Number * b.Number);

    private static decimal? Product(decimal a, decimal b)
    {
        var product = Unscaled(a) * Unscaled(b);
        var scale = a.Scale + b.Scale;
        while (scale > 0 && product % 10 == 0)
        {
            product /= 10;
            scale--;
        }
        var magnitude = BigInteger.Abs(product);
        return scale > 28 || magnitude >= BigInteger.One << 96 ? null : Decimal(product, scale);
    }

    private static bool IsTrue(AggregateValue value) => !value.IsEmpty && value.Number != 0;

    private static AggregateValue Truth(bool value) => AggregateValue.Of(value ? 1m : 0m);

    // The most places a rounding takes either side of the point: a decimal's.
    private const int MostPlaces = 28;

    // A number at `given` decimal places (ADR-0914): a decimal exactly, a double from the fifteen digits Excel holds of it.
    private static AggregateValue Rounded(AggregateValue value, double given, Operation way)
    {
        var places = Math.Truncate(given);
        if (Math.Abs(places) > MostPlaces)
            return AggregateValue.NumberError;
        // A double of sixteen whole digits has no decimal places to lose.
        if (value.Exact is null && Math.Abs(value.Number) >= 1e15 && places >= 0)
            return value;
        var (mantissa, scale) = value.Exact is { } exact ? (Unscaled(exact), exact.Scale) : FifteenDigits(value.Number);
        var dropped = scale - (int)places;
        if (dropped <= 0)
            return InTens(mantissa, scale);
        var unit = BigInteger.Pow(10, dropped);
        var kept = BigInteger.DivRem(BigInteger.Abs(mantissa), unit, out var rest);
        var away = way switch
        {
            Operation.Round => rest * 2 >= unit,
            Operation.RoundUp => !rest.IsZero,
            Operation.Int => mantissa.Sign < 0 && !rest.IsZero,
            _ => false,
        };
        if (away)
            kept++;
        return InTens(mantissa.Sign < 0 ? -kept : kept, (int)places);
    }

    // A finite double's fifteen significant digits, a half away from 0, from the shortest text that reads back as it: the one
    // text both engines' languages write.
    private static (BigInteger Mantissa, int Scale) FifteenDigits(double value)
    {
        var text = Math.Abs(value).ToString("R", CultureInfo.InvariantCulture);
        var power = text.IndexOf('E', StringComparison.Ordinal);
        var digits = power < 0 ? text : text[..power];
        var point = digits.IndexOf('.', StringComparison.Ordinal);
        var scale = (point < 0 ? 0 : digits.Length - point - 1) - (power < 0 ? 0 : int.Parse(text.AsSpan(power + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture));
        var significant = digits.Replace(".", "", StringComparison.Ordinal).TrimStart('0');
        var mantissa = significant.Length == 0 ? BigInteger.Zero : BigInteger.Parse(significant, CultureInfo.InvariantCulture);
        var over = significant.Length - 15;
        if (over > 0)
        {
            var unit = BigInteger.Pow(10, over);
            mantissa = BigInteger.DivRem(mantissa, unit, out var rest);
            if (rest * 2 >= unit)
                mantissa++;
            scale -= over;
        }
        return (value < 0 ? -mantissa : mantissa, scale);
    }

    // A whole number of 10^-scale as a decimal where one holds it, and the nearest double where none does.
    private static AggregateValue InTens(BigInteger digits, int places)
    {
        while (places > 0 && digits % 10 == 0)
        {
            digits /= 10;
            places--;
        }
        if (digits.IsZero)
            return AggregateValue.Of(0m);
        var whole = places is < 0 and >= -MostPlaces ? digits * BigInteger.Pow(10, -places) : digits;
        return places is >= -MostPlaces and <= MostPlaces && BigInteger.Abs(whole) < BigInteger.One << 96
            ? AggregateValue.Of(Decimal(whole, Math.Max(places, 0)))
            : Finite(double.Parse($"{digits.ToString(CultureInfo.InvariantCulture)}E{(-places).ToString(CultureInfo.InvariantCulture)}", NumberStyles.Float, CultureInfo.InvariantCulture));
    }

    // A magnitude below 2^96 at a decimal's scale.
    private static decimal Decimal(BigInteger digits, int scale)
    {
        var magnitude = BigInteger.Abs(digits);
        var mask = (BigInteger.One << 32) - 1;
        return new decimal(
            unchecked((int)(uint)(magnitude & mask)), unchecked((int)(uint)((magnitude >> 32) & mask)), unchecked((int)(uint)(magnitude >> 64)),
            digits.Sign < 0, (byte)scale);
    }

    private static BigInteger Unscaled(decimal value)
    {
        Span<int> bits = stackalloc int[4];
        decimal.GetBits(value, bits);
        var magnitude = ((BigInteger)(uint)bits[2] << 64) | ((BigInteger)(uint)bits[1] << 32) | (uint)bits[0];
        return value < 0 ? -magnitude : magnitude;
    }

    private static AggregateValue Finite(double value) => double.IsFinite(value) ? AggregateValue.Of(value) : AggregateValue.NumberError;

    // ---- As JSON -------------------------------------------------------------------------------

    /// <summary>Writes it as the layout's JSON carries it.</summary>
    internal void Write(Utf8JsonWriter json)
    {
        if (_number is { } number)
        {
            json.WriteNumberValue(number);
        }
        else if (_aggregation is { } aggregation)
        {
            var name = PivotLayoutJson.Name(aggregation);
            if (_field is null)
            {
                json.WriteStringValue(name);
                return;
            }
            json.WriteStartObject();
            json.WriteString(name, _field);
            json.WriteEndObject();
        }
        else
        {
            var (_, name, count) = Operations.First(known => known.Value == _operation);
            json.WriteStartObject();
            json.WritePropertyName(name);
            if (count == 1)
            {
                _operands[0].Write(json);
            }
            else
            {
                json.WriteStartArray();
                foreach (var operand in _operands)
                    operand.Write(json);
                json.WriteEndArray();
            }
            json.WriteEndObject();
        }
    }

    /// <summary>Reads it back; refuses, with a <see cref="FormatException"/>, what is no expression.</summary>
    internal static PivotExpression Read(JsonElement element, int depth = 1)
    {
        if (depth > Deepest)
            throw new FormatException($"An expression nests {Deepest} deep at most (ADR-0888).");
        if (element.ValueKind == JsonValueKind.Number)
            return element.TryGetDouble(out var number) && double.IsFinite(number) ? new(number) : throw new FormatException("An expression's number is finite (ADR-0888).");
        if (element.ValueKind == JsonValueKind.String)
        {
            var own = element.GetString()!;
            return PivotLayoutJson.AggregationNamed(own) is { } read ? new(read, null)
                : throw new FormatException($"'{own}' is not an Aggregation an expression can read (ADR-0888).");
        }
        if (element.ValueKind != JsonValueKind.Object)
            throw new FormatException("An expression is a number, the name of an Aggregation, or an object of one member (ADR-0888).");
        var members = element.EnumerateObject().ToArray();
        if (members.Length != 1)
            throw new FormatException($"An expression's object has one member, not {members.Length} (ADR-0888).");
        var (name, value) = (members[0].Name, members[0].Value);
        if (PivotLayoutJson.AggregationNamed(name) is { } aggregation)
        {
            return value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } field ? new(aggregation, field)
                : throw new FormatException($"An expression's '{name}' names the field it is of (ADR-0888).");
        }
        foreach (var (operation, known, count) in Operations)
        {
            if (known != name)
                continue;
            if (count == 1)
                return new(operation, Read(value, depth + 1));
            if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() < 2 || (count > 0 && value.GetArrayLength() != count))
                throw new FormatException($"An expression's '{name}' takes {(count == 2 ? "two operands" : count == 3 ? "three operands" : "two operands or more")} (ADR-0888).");
            return new(operation, [.. value.EnumerateArray().Select(operand => Read(operand, depth + 1))]);
        }
        throw new FormatException($"'{name}' is not an operation an expression knows (ADR-0888).");
    }

    // ---- As a value ----------------------------------------------------------------------------

    /// <summary>The expression as its JSON: <c>{"divide":[{"sum":"Revenue"},{"sum":"Units"}]}</c>.</summary>
    public override string ToString()
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
            Write(json);
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    /// <inheritdoc />
    public bool Equals(PivotExpression? other)
        => other is not null && (ReferenceEquals(this, other)
            || (Nullable.Equals(_number, other._number) && _aggregation == other._aggregation && _field == other._field
                && _operation == other._operation && _operands.AsSpan().SequenceEqual(other._operands)));

    /// <inheritdoc />
    public override bool Equals(object? obj) => Equals(obj as PivotExpression);

    /// <inheritdoc />
    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(_number);
        hash.Add(_aggregation);
        hash.Add(_field);
        hash.Add(_operation);
        foreach (var operand in _operands)
            hash.Add(operand);
        return hash.ToHashCode();
    }
}

/// <summary>
/// A Custom Aggregation as a Value Field carries it (ADR-0888): what it is called, and what it computes.
/// </summary>
public sealed record PivotCustomAggregation
{
    /// <summary>A Custom Aggregation called <paramref name="name"/>, on one line, which reads at least one
    /// Aggregation of a field.</summary>
    public PivotCustomAggregation(string name, PivotExpression expression)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(expression);
        if (Problem(name, expression) is { } problem)
            throw new ArgumentException(problem);
        Name = name;
        Expression = expression;
    }

    /// <summary>What it is called: <c>Average price</c>.</summary>
    public string Name { get; }

    /// <summary>What it computes.</summary>
    public PivotExpression Expression { get; }

    /// <summary>Why the two make no Custom Aggregation, or null where they do.</summary>
    internal static string? Problem(string name, PivotExpression expression)
        => string.IsNullOrWhiteSpace(name) || name.AsSpan().IndexOfAny("\r\n\t") >= 0 ? "A Custom Aggregation has a name, on one line (ADR-0888)."
            : !expression.Reads(name).Any() ? $"The Custom Aggregation '{name}' reads no Aggregation of any field (ADR-0888)."
            : null;
}
