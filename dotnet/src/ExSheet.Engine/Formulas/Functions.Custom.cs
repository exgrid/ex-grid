namespace ExSheet.Engine.Formulas;

/// <summary>
/// A call of a Custom Function (ADR-0843): its arguments read as Excel's own functions read theirs, left to right, before
/// the application's code is called; and what that code answers taken as an <see cref="Operand"/>, or refused.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>
    /// One call of <paramref name="custom"/>: <c>#VALUE!</c> for a count of arguments it does not take, the first Error
    /// Value among the arguments that take none, and otherwise what the application's code answers. What it throws
    /// refuses the Formula, as an answer that is no Value does. <c>#GETTING_DATA</c> answered makes the Formula wait, as
    /// a Linked Table's column does (ADR-0049).
    /// </summary>
    internal static Operand CallCustom(FunctionCall call, DeclaredCustomFunction custom)
    {
        if (call.Count < custom.MinimumArguments || call.Count > custom.MaximumArguments) return Operand.Of(ErrorValue.Value);
        var reads = new (CustomArgumentKind, object?)?[call.Count];
        for (var i = 0; i < call.Count; i++)
        {
            var argument = custom.ArgumentAt(i);
            if (argument.Optional && !call.Has(i)) continue;
            if (!TryReadCustom(call, i, argument, out var read, out var failure)) return failure;
            reads[i] = (argument.Takes, read);
        }
        var (cells, self) = (call.Evaluator.Cells, call.Evaluator.Self);
        if (!cells.TryRunCustom(custom, new CustomFunctionCall(custom.Name, reads), out var answer, out var thrown))
        {
            cells.CustomFailed(custom, self, thrown!);
            return call.Evaluator.Refuse();
        }
        if (ResultOf(answer, out var problem) is not { } result)
        {
            cells.CustomFailed(custom, self, new InvalidOperationException($"{custom.Name} answered {problem} (ADR-0843)."));
            return call.Evaluator.Refuse();
        }
        if (result.IsError && result.Scalar!.Value.Error == ErrorValue.GettingData) cells.Waits();
        return result;
    }

    private static bool TryReadCustom(FunctionCall call, int index, CustomArgument argument, out object? read, out Operand failure)
    {
        read = null;
        switch (argument.Takes)
        {
            case CustomArgumentKind.Number:
                if (!TryNumber(call, index, out var number, out failure)) return false;
                read = number;
                return true;
            case CustomArgumentKind.Text:
                if (!TryText(call, index, out var text, out failure)) return false;
                read = text;
                return true;
            case CustomArgumentKind.Boolean:
                if (!TryFlag(call, index, out var flag, out failure)) return false;
                read = flag;
                return true;
            case CustomArgumentKind.Value:
                if (TryScalar(call, index, out var value, out failure))
                {
                    read = value;
                    return true;
                }
                if (!argument.TakesErrors || failure.Scalar is not { IsRefused: false } error) return false;
                read = error;
                return true;
            default:
                if (!TryArray(call, index, out var array, out failure, keepingBlanks: true))
                {
                    if (!argument.TakesErrors || failure.Scalar is not { IsRefused: false } single) return false;
                    read = ValueArray.Single(single);
                    return true;
                }
                if (!argument.TakesErrors)
                {
                    foreach (var item in array.NonBlank())
                    {
                        if (!item.IsError) continue;
                        failure = Operand.Of(item);
                        return false;
                    }
                }
                read = array;
                return true;
        }
    }

    /// <summary>The answer as an Operand, or <see langword="null"/> and in words what it is when it is no Value.</summary>
    private static Operand? ResultOf(CustomFunctionResult answer, out string? problem)
    {
        problem = null;
        switch (answer.Answer)
        {
            case Value value:
                problem = ProblemOfAnswer(value);
                return problem is null ? Operand.Of(value) : null;
            case Value[,] rows:
                if (rows.Length == 0) return Operand.Of(ErrorValue.Calc);
                if (rows.LongLength > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
                var array = new ValueArray(rows.GetLength(0), rows.GetLength(1));
                for (var r = 0; r < array.Rows; r++)
                {
                    for (var c = 0; c < array.Columns; c++)
                    {
                        problem = ProblemOfAnswer(rows[r, c]);
                        if (problem is not null) return null;
                        array[r, c] = rows[r, c];
                    }
                }
                return Operand.Of(array);
            default:
                problem = "nothing";
                return null;
        }
    }

    private static string? ProblemOfAnswer(Value value) =>
        value.IsRefused ? "a Refused Formula's Value"
        : value is { IsError: true, Error: ErrorValue.Circ } ? "#CIRC!, which only a cycle is"
        : null;
}
