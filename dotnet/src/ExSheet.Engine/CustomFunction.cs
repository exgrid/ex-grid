using System.Text.RegularExpressions;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// What an argument of a Custom Function takes (ADR-0843).
/// </summary>
public enum CustomArgumentKind
{
    /// <summary>One number, read as Excel's own functions read one: a blank is 0, a boolean 1 or 0, text that reads as a number that number; any other text is <c>#VALUE!</c>, without the function being called.</summary>
    Number,

    /// <summary>One text, read as <c>&amp;</c> reads one: a blank is empty text.</summary>
    Text,

    /// <summary>One boolean, read as <c>IF</c>'s test is: a blank is <c>FALSE</c>, a number <c>TRUE</c> unless it is 0, and text only when it spells one.</summary>
    Boolean,

    /// <summary>One Value as it stands, a blank as <see langword="null"/>.</summary>
    Value,

    /// <summary>A rectangle: a Reference's cells, a Linked Table's column, an array, or one Value as a rectangle of one.</summary>
    Range,
}

/// <summary>One argument of a Custom Function, as its declaration names it (ADR-0843).</summary>
/// <param name="Name">The name the argument hint shows, such as <c>rate</c>: letters, digits and <c>_</c>, beginning with a letter.</param>
/// <param name="Takes">What it takes.</param>
public sealed record CustomArgument(string Name, CustomArgumentKind Takes)
{
    /// <summary>Whether it may be left out: <see cref="CustomFunctionCall.Has"/> says whether it was given. Every argument after it is too.</summary>
    public bool Optional { get; init; }

    /// <summary>
    /// For <see cref="CustomArgumentKind.Value"/> and <see cref="CustomArgumentKind.Range"/>: whether the function is
    /// handed Error Values. Unless set, the first one the argument holds is the call's answer, as <c>SUM</c>'s is, and
    /// the function is not called.
    /// </summary>
    public bool TakesErrors { get; init; }

    /// <summary>The values it takes when it takes one of a fixed list, which completion lists at the argument (ADR-0058).</summary>
    public IReadOnlyList<ArgumentValue> Values { get; init; } = [];
}

/// <summary>
/// A function an application declares for its Formulas (CONTEXT.md, Custom Function; ADR-0843), which every Sheet of the
/// Workbook calls as it calls one of Excel's: <c>=DESK.PV(B2, C2)</c>. It is code, never part of a document.
/// </summary>
/// <param name="name">
/// Its name, in any case: letters, digits, <c>.</c> and <c>_</c>, beginning with a letter. A name Excel has, whether
/// ExSheet declares it or not, is refused, and so is one that reads as a cell's address. A prefix with a dot
/// (<c>DESK.PV</c>) keeps it apart from the functions Excel adds later.
/// </param>
/// <param name="description">One sentence saying what it returns, which completion shows.</param>
/// <param name="arguments">Its arguments, in order; none for a function that takes none.</param>
/// <param name="calculate">
/// Computes the answer, at once, from the call's arguments alone. It is not told which cell calls it, and it must not
/// change the Workbook. What it throws refuses the Formula, whose cell shows <c>#VALUE!</c> and which no <c>IFERROR</c>
/// catches, and is handed on by <see cref="Workbook.TakeFunctionFailures"/>. While it waits for data it answers
/// <see cref="ErrorValue.GettingData"/>, and is named to <see cref="Workbook.RecalculateFunctions"/> once the data has come.
/// </param>
public sealed class CustomFunction(string name, string description, IReadOnlyList<CustomArgument> arguments, Func<CustomFunctionCall, CustomFunctionResult> calculate)
{
    /// <summary>Its name, as it was given.</summary>
    public string Name { get; } = name ?? throw new ArgumentNullException(nameof(name));

    /// <summary>One sentence saying what it returns.</summary>
    public string Description { get; } = description ?? throw new ArgumentNullException(nameof(description));

    /// <summary>Its arguments, in order.</summary>
    public IReadOnlyList<CustomArgument> Arguments { get; } = [.. arguments ?? throw new ArgumentNullException(nameof(arguments))];

    /// <summary>Computes the answer of one call.</summary>
    public Func<CustomFunctionCall, CustomFunctionResult> Calculate { get; } = calculate ?? throw new ArgumentNullException(nameof(calculate));

    /// <summary>Whether the last argument may be given again and again, up to Excel's 255 arguments in all.</summary>
    public bool Repeats { get; init; }

    /// <summary>
    /// Whether its answer can change while its arguments do not: it is then calculated at every change of the Workbook, as
    /// <c>NOW</c> is (ADR-0124). Otherwise it is calculated when an argument changes, or when
    /// <see cref="Workbook.RecalculateFunctions"/> names it.
    /// </summary>
    public bool Volatile { get; init; }

    /// <summary>
    /// Why these functions could not be declared to a Workbook, in words, or <see langword="null"/> when they could: a name
    /// Excel has or that no Formula could call, a name given twice, or arguments that contradict themselves.
    /// </summary>
    /// <param name="functions">Each function's name, its arguments and whether its last argument repeats.</param>
    public static string? ProblemOf(IEnumerable<(string Name, IReadOnlyList<CustomArgument> Arguments, bool Repeats)> functions)
    {
        ArgumentNullException.ThrowIfNull(functions);
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, arguments, repeats) in functions)
        {
            if (DeclaredCustomFunction.ProblemOf(name, arguments, repeats) is { } problem) return $"The function '{name}' cannot be declared: {problem} (ADR-0843).";
            if (!names.Add(name)) return $"The function '{name}' is declared twice (ADR-0843).";
        }
        return null;
    }
}

/// <summary>
/// What a Custom Function answers (ADR-0843): one Value, or an array of them row by row, which spills as any array does. A
/// number, a text, a boolean, a <see cref="Value"/> and a <c>Value[,]</c> convert to it. A number that is not finite is
/// <c>#NUM!</c>.
/// </summary>
public readonly struct CustomFunctionResult
{
    private CustomFunctionResult(object? answer) => Answer = answer;

    /// <summary>A Value, an array of them, or null for no answer at all.</summary>
    internal object? Answer { get; }

    /// <summary>One number.</summary>
    public static implicit operator CustomFunctionResult(double number) =>
        new(double.IsFinite(number) ? Value.FromNumber(number) : Value.FromError(ErrorValue.Num));

    /// <summary>One text.</summary>
    public static implicit operator CustomFunctionResult(string text) => new(text is null ? null : ValueOf(text));

    /// <summary>One boolean.</summary>
    public static implicit operator CustomFunctionResult(bool value) => new(Value.FromBoolean(value));

    /// <summary>One Value, such as an Error Value.</summary>
    public static implicit operator CustomFunctionResult(Value value) => new(value);

    /// <summary>An Error Value.</summary>
    public static implicit operator CustomFunctionResult(ErrorValue error) => new(Value.FromError(error));

    /// <summary>An array, by row and column.</summary>
    public static implicit operator CustomFunctionResult(Value[,] rows) => new(rows);

    private static Value ValueOf(string text) => text.Length > FunctionLibrary.TextLimit ? Value.FromError(ErrorValue.Value) : Value.FromText(text);
}

/// <summary>
/// One call of a Custom Function, as its <see cref="CustomFunction.Calculate"/> reads it (ADR-0843). Each argument is read
/// by its place, from 0, with the reader of what it was declared to take; another reader, or an argument left out, throws.
/// </summary>
public sealed class CustomFunctionCall
{
    private readonly string _name;
    private readonly IReadOnlyList<(CustomArgumentKind Takes, object? Read)?> _reads;

    /// <summary>A call of <paramref name="name"/> with what each argument was read as, null for one left out.</summary>
    internal CustomFunctionCall(string name, IReadOnlyList<(CustomArgumentKind Takes, object? Read)?> reads) => (_name, _reads) = (name, reads);

    /// <summary>How many arguments the Formula gave.</summary>
    public int Count => _reads.Count;

    /// <summary>Whether the argument was given and not left empty.</summary>
    public bool Has(int index) => index >= 0 && index < _reads.Count && _reads[index] is not null;

    /// <summary>An argument that takes a <see cref="CustomArgumentKind.Number"/>.</summary>
    public double Number(int index) => (double)Read(index, CustomArgumentKind.Number, nameof(Number))!;

    /// <summary>An argument that takes <see cref="CustomArgumentKind.Text"/>.</summary>
    public string Text(int index) => (string)Read(index, CustomArgumentKind.Text, nameof(Text))!;

    /// <summary>An argument that takes a <see cref="CustomArgumentKind.Boolean"/>.</summary>
    public bool Boolean(int index) => (bool)Read(index, CustomArgumentKind.Boolean, nameof(Boolean))!;

    /// <summary>An argument that takes a <see cref="CustomArgumentKind.Value"/>; <see langword="null"/> for a blank.</summary>
    public Value? Value(int index) => (Value?)Read(index, CustomArgumentKind.Value, nameof(Value));

    /// <summary>An argument that takes a <see cref="CustomArgumentKind.Range"/>, by row and column; <see langword="null"/> for a blank.</summary>
    public Value?[,] Range(int index)
    {
        var array = (ValueArray)Read(index, CustomArgumentKind.Range, nameof(Range))!;
        var range = new Value?[array.Rows, array.Columns];
        for (var r = 0; r < array.Rows; r++)
        {
            for (var c = 0; c < array.Columns; c++) range[r, c] = array[r, c];
        }
        return range;
    }

    /// <summary>
    /// The numbers an argument that takes a <see cref="CustomArgumentKind.Range"/> holds, row by row, its blanks, text and
    /// booleans passed over, as <c>SUM</c> reads one.
    /// </summary>
    public IReadOnlyList<double> Numbers(int index)
    {
        var numbers = new List<double>();
        foreach (var value in ((ValueArray)Read(index, CustomArgumentKind.Range, nameof(Numbers))!).NonBlank())
        {
            if (value.IsError)
            {
                throw new InvalidOperationException(
                    $"Argument {index} of {_name} holds {value}, which Numbers({index}) cannot pass over: read it with Range({index}).");
            }
            if (value.Kind == ValueKind.Number) numbers.Add(value.Number);
        }
        return numbers;
    }

    private object? Read(int index, CustomArgumentKind takes, string reader)
    {
        if (!Has(index)) throw new ArgumentOutOfRangeException(nameof(index), index, $"Argument {index} of {_name} was left out: ask Has({index}) before reading it.");
        var read = _reads[index]!.Value;
        return read.Takes == takes ? read.Read
            : throw new InvalidOperationException($"Argument {index} of {_name} takes a {read.Takes}, which {reader}({index}) does not read.");
    }
}

/// <summary>What a Custom Function threw as a Formula called it (ADR-0843), as <see cref="Workbook.TakeFunctionFailures"/> hands it on.</summary>
/// <param name="Name">The function's name, in upper case.</param>
/// <param name="Sheet">The Sheet the Formula stands on.</param>
/// <param name="Cell">The Formula's cell.</param>
/// <param name="Error">What was thrown.</param>
public sealed record CustomFunctionFailure(string Name, string Sheet, CellAddress Cell, Exception Error);

/// <summary>A Custom Function as the engine holds it once its declaration was checked.</summary>
internal sealed partial class DeclaredCustomFunction(CustomFunction declaration)
{
    /// <summary>The most arguments a call has: Excel's 255.</summary>
    private const int MostArguments = 255;

    /// <summary>The declaration as the application handed it: the same one handed again changes nothing.</summary>
    public CustomFunction Declaration { get; } = declaration;

    /// <summary>The name in upper case.</summary>
    public string Name { get; } = declaration.Name.ToUpperInvariant();

    public int MinimumArguments { get; } = declaration.Arguments.TakeWhile(a => !a.Optional).Count();

    public int MaximumArguments { get; } = declaration.Repeats ? MostArguments : declaration.Arguments.Count;

    /// <summary>What the declaration says of the argument at <paramref name="index"/>: past the last, the one that repeats.</summary>
    public CustomArgument ArgumentAt(int index) => Declaration.Arguments[Math.Min(index, Declaration.Arguments.Count - 1)];

    /// <summary>The argument list as a hint shows it, optional ones in brackets: <c>rate, [days], ...</c>.</summary>
    public string ArgumentList =>
        string.Join(", ", Declaration.Arguments.Select(a => a.Optional ? $"[{a.Name}]" : a.Name)) + (Declaration.Repeats ? ", ..." : "");

    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_.]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex FunctionNamePattern();

    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex ArgumentNamePattern();

    [GeneratedRegex(@"^(?:R[0-9]*C?[0-9]*|C[0-9]*)\z", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex RowColumnPattern();

    /// <summary>Why a function cannot be declared, or <see langword="null"/> when it can.</summary>
    public static string? ProblemOf(string name, IReadOnlyList<CustomArgument> arguments, bool repeats)
    {
        if (name.Length > 255 || !FunctionNamePattern().IsMatch(name)) return "a name is letters, digits, \".\" and \"_\", beginning with a letter, 255 characters at most";
        if (FunctionLibrary.Find(name) is not null || ExcelFunctionNames.Undeclared(name)) return "Excel has a function of that name";
        if (CellAddress.TryParse(name, out _) || RowColumnPattern().IsMatch(name)) return "the name reads as a cell's address";
        if (arguments.Count > MostArguments) return $"a call has at most {MostArguments} arguments";
        if (repeats && arguments.Count == 0) return "it has no last argument to repeat";
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var optional = false;
        foreach (var argument in arguments)
        {
            if (!ArgumentNamePattern().IsMatch(argument.Name)) return $"'{argument.Name}' is not an argument's name: letters, digits and \"_\", beginning with a letter";
            if (!names.Add(argument.Name)) return $"it names two arguments '{argument.Name}'";
            if (!Enum.IsDefined(argument.Takes)) return $"its argument '{argument.Name}' takes '{argument.Takes}', which is no CustomArgumentKind";
            if (optional && !argument.Optional) return $"its argument '{argument.Name}' follows one that may be left out, and so may be left out too";
            if (argument is { TakesErrors: true, Takes: not (CustomArgumentKind.Value or CustomArgumentKind.Range) })
                return $"its argument '{argument.Name}' takes a {argument.Takes}, which is no Error Value";
            optional = argument.Optional;
        }
        return null;
    }
}
