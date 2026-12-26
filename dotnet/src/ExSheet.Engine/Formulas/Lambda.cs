namespace ExSheet.Engine.Formulas;

/// <summary>A binding's one Value, once it has been read (ADR-0181), or the argument a call gave a parameter.</summary>
internal sealed class BindingSlot
{
    public Operand? Value { get; set; }
}

/// <summary>
/// What a <c>LAMBDA</c> evaluates to (ADR-0845): its syntax, and the names in scope where it stands, which
/// its calculation reads wherever it is called.
/// </summary>
internal sealed record Lambda(LambdaNode Node, IReadOnlyDictionary<LetBinding, BindingSlot> Scope)
{
    /// <summary>
    /// The functions Excel takes by name where a <c>LAMBDA</c> is asked for: those <c>GROUPBY</c> offers.
    /// No other has been asked for here (ADR-0845).
    /// </summary>
    private static readonly HashSet<string> Named = new(StringComparer.Ordinal)
    {
        "SUM", "PERCENTOF", "AVERAGE", "MEDIAN", "COUNT", "COUNTA", "MAX", "MIN", "PRODUCT", "ARRAYTOTEXT", "CONCAT",
        "STDEV.S", "STDEV.P", "VAR.S", "VAR.P", "MODE.SNGL",
    };

    /// <summary>The function <paramref name="name"/> stands for where a <c>LAMBDA</c> is asked for (<c>BYROW(A1:C2,SUM)</c>), or <see langword="null"/>.</summary>
    public static FunctionDefinition? NamedFunction(string name) =>
        FunctionLibrary.Find(name) is { } definition && Named.Contains(definition.Name) ? definition : null;

    /// <summary>Whether argument <paramref name="index"/> of a call, from 0, may name a function: where a <c>LAMBDA</c> is asked for, and in the <c>HSTACK</c> that gives <c>GROUPBY</c> several (ADR-0846).</summary>
    public static bool MayNameFunction(FunctionNode call, int index) => call.Function?.Name switch
    {
        "BYROW" or "BYCOL" => index == 1,
        "REDUCE" or "SCAN" or "MAKEARRAY" or "GROUPBY" => index == 2,
        "PIVOTBY" => index == 3,
        "MAP" => index == call.Arguments.Count - 1,
        "HSTACK" => true,
        _ => false,
    };
}
