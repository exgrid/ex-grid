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
    private const int Deepest = 32;

    private enum Operation
    {
        Add, Subtract, Multiply, Divide, Power, Largest, Smallest, Abs, Sqrt, Ln, Exp,
    }

    private static readonly (Operation Value, string Name, int Operands)[] Operations =
    [
        // Operands: 0 for two or more.
        (Operation.Add, "add", 0), (Operation.Subtract, "subtract", 2), (Operation.Multiply, "multiply", 0),
        (Operation.Divide, "divide", 2), (Operation.Power, "power", 2), (Operation.Largest, "largest", 0),
        (Operation.Smallest, "smallest", 0), (Operation.Abs, "abs", 1), (Operation.Sqrt, "sqrt", 1),
        (Operation.Ln, "ln", 1), (Operation.Exp, "exp", 1),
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

    private PivotExpression(Operation operation, params PivotExpression[] operands)
    {
        foreach (var operand in operands)
            ArgumentNullException.ThrowIfNull(operand, nameof(operands));
        _operation = operation;
        _operands = [.. operands];
        _depth = 1 + operands.Max(operand => operand._depth);
        if (_depth > Deepest)
            throw new ArgumentException($"An expression nests {Deepest} deep at most (ADR-0888).");
    }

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
        return any ? value : AggregateValue.Empty;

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
        if (scale > 28 || magnitude >= BigInteger.One << 96)
            return null;
        var mask = (BigInteger.One << 32) - 1;
        return new decimal(
            unchecked((int)(uint)(magnitude & mask)), unchecked((int)(uint)((magnitude >> 32) & mask)), unchecked((int)(uint)(magnitude >> 64)),
            product.Sign < 0, (byte)scale);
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
            if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() < 2 || (count == 2 && value.GetArrayLength() != 2))
                throw new FormatException($"An expression's '{name}' takes {(count == 2 ? "two operands" : "two operands or more")} (ADR-0888).");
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
