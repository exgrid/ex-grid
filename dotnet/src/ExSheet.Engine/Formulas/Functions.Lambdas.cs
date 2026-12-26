namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions that call a LAMBDA (ADR-0845): MAP, REDUCE, SCAN, BYROW, BYCOL and MAKEARRAY, and
/// ISOMITTED, which asks about one's parameter.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>LAMBDA is read into a <see cref="LambdaNode"/> of its own, and never called as a function: declared as LET is.</summary>
    private static Operand LambdaFunction(FunctionCall call) =>
        throw new InvalidOperationException("LAMBDA is evaluated as a LambdaNode, never as a call.");

    /// <summary>An array a <c>LAMBDA</c> is given parts of: a range's as References, so what reads a Reference reads them as Excel's does.</summary>
    private sealed record Parts(Operand Source, ValueArray? Array, int Rows, int Columns)
    {
        /// <summary>The Value at <paramref name="row"/> and <paramref name="column"/>, from 0.</summary>
        public Operand One(int row, int column) => Of(row, column, 1, 1, line: false);

        /// <summary>
        /// The rectangle of <paramref name="rows"/> by <paramref name="columns"/> cells whose first is at
        /// <paramref name="row"/> and <paramref name="column"/>; a <paramref name="line"/> of one computed
        /// Value stays an array.
        /// </summary>
        public Operand Of(int row, int column, int rows, int columns, bool line)
        {
            if (Array is null)
            {
                var (row1, column1) = (Source.Area.Row1 + row, Source.Area.Column1 + column);
                return Source.SameSheet(new Area(row1, column1, row1 + rows - 1, column1 + columns - 1));
            }
            var part = new ValueArray(rows, columns);
            for (var i = 0; i < rows; i++)
            {
                for (var j = 0; j < columns; j++) part[i, j] = Array[row + i, column + j];
            }
            var operand = line && part.IsSingle ? Operand.AsArray(part[0, 0]) : Operand.Of(part);
            return Source.KeptBlank ? operand.WithKeptBlank() : operand;
        }
    }

    /// <summary>Argument <paramref name="index"/> in parts. Refused: one Error Value, and an argument left empty, of which no page says what becomes.</summary>
    private static bool TryParts(FunctionCall call, int index, out Parts parts, out Operand failure)
    {
        parts = null!;
        failure = default;
        if (!call.Has(index) || call.KeepingBlanks(index) is not { IsError: false } source)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (source.Kind == OperandKind.Area)
        {
            if ((long)source.Area.Rows * source.Area.Columns > ValueArray.MostCells)
            {
                failure = Operand.Of(ErrorValue.Num);
                return false;
            }
            parts = new Parts(source, null, source.Area.Rows, source.Area.Columns);
            return true;
        }
        if (!TryArray(call, index, out var array, out failure, keepingBlanks: true)) return false;
        parts = new Parts(source, array, array.Rows, array.Columns);
        return true;
    }

    /// <summary>An array of what <paramref name="at"/> answers for each cell, row by row: one Value each. Refused: several, or a <c>LAMBDA</c>, for one.</summary>
    private static Operand Each(FunctionCall call, double rows, double columns, Func<int, int, Operand> at)
    {
        if (rows * columns > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
        var result = new ValueArray((int)rows, (int)columns);
        for (var r = 0; r < result.Rows; r++)
        {
            for (var c = 0; c < result.Columns; c++)
            {
                var value = call.Evaluator.ScalarOf(at(r, c));
                if (value is { IsRefused: true } refused) return Operand.Of(refused);
                result[r, c] = value;
            }
        }
        return Made(result);
    }

    /// <summary>MAP: the array of what the <c>LAMBDA</c> answers for each Value, or for the Values at each place of several arrays. Refused: arrays of different sizes.</summary>
    private static Operand Map(FunctionCall call)
    {
        var arrays = new Parts[call.Count - 1];
        for (var i = 0; i < arrays.Length; i++)
        {
            if (!TryParts(call, i, out arrays[i], out var failure)) return failure;
        }
        var first = arrays[0];
        if (arrays.Any(a => a.Rows != first.Rows || a.Columns != first.Columns)) return call.Evaluator.Refuse();
        if (!call.TryLambda(call.Count - 1, arrays.Length, out var lambda, out var noLambda)) return noLambda;
        return Each(call, first.Rows, first.Columns, (r, c) => call.Evaluator.Apply(lambda, Array.ConvertAll(arrays, a => a.One(r, c))));
    }

    /// <summary>REDUCE: the accumulator the <c>LAMBDA</c> leaves after the last Value; it may be an array. Refused: one that is a <c>LAMBDA</c>.</summary>
    private static Operand Accumulate(FunctionCall call)
    {
        if (!TryAccumulated(call, out var parts, out var lambda, out var start, out var failure)) return failure;
        var accumulator = start ?? parts.One(0, 0);
        for (var i = start is null ? 1L : 0; i < (long)parts.Rows * parts.Columns; i++)
        {
            accumulator = call.Evaluator.Apply(lambda, accumulator, parts.One((int)(i / parts.Columns), (int)(i % parts.Columns)));
            if (accumulator.Kind == OperandKind.Lambda) return call.Evaluator.Refuse();
        }
        return accumulator;
    }

    /// <summary>SCAN: every accumulator REDUCE goes through, laid out as the array is, each one Value.</summary>
    private static Operand Scan(FunctionCall call)
    {
        if (!TryAccumulated(call, out var parts, out var lambda, out var accumulator, out var failure)) return failure;
        return Each(call, parts.Rows, parts.Columns, (r, c) =>
        {
            var value = parts.One(r, c);
            accumulator = accumulator is { } before ? call.Evaluator.Apply(lambda, before, value) : value;
            return accumulator.Value;
        });
    }

    /// <summary>The array, the <c>LAMBDA</c> and the initial value of REDUCE and SCAN, <see langword="null"/> where the first Value stands for one left out.</summary>
    private static bool TryAccumulated(FunctionCall call, out Parts parts, out Lambda lambda, out Operand? start, out Operand failure)
    {
        start = call.Has(0) ? call.KeepingBlanks(0) : null;
        lambda = null!;
        return TryParts(call, 1, out parts, out failure) && call.TryLambda(2, 2, out lambda, out failure);
    }

    /// <summary>BYROW: a column of what the <c>LAMBDA</c> answers for each row, one Value each.</summary>
    private static Operand ByRow(FunctionCall call)
    {
        if (!TryParts(call, 0, out var parts, out var failure) || !call.TryLambda(1, 1, out var lambda, out failure)) return failure;
        return Each(call, parts.Rows, 1, (r, _) => call.Evaluator.Apply(lambda, parts.Of(r, 0, 1, parts.Columns, line: true)));
    }

    /// <summary>BYCOL: a row of what the <c>LAMBDA</c> answers for each column, one Value each.</summary>
    private static Operand ByCol(FunctionCall call)
    {
        if (!TryParts(call, 0, out var parts, out var failure) || !call.TryLambda(1, 1, out var lambda, out failure)) return failure;
        return Each(call, 1, parts.Columns, (_, c) => call.Evaluator.Apply(lambda, parts.Of(0, c, parts.Rows, 1, line: true)));
    }

    /// <summary>MAKEARRAY: an array of what the <c>LAMBDA</c> answers for each row and column, from 1. A size below 1 is <c>#VALUE!</c>; one that is no whole number is refused.</summary>
    private static Operand MakeArray(FunctionCall call)
    {
        Span<double> sizes = [0, 0];
        for (var i = 0; i < 2; i++)
        {
            if (!TryNumber(call, i, out sizes[i], out var error)) return error;
            if (sizes[i] < 1) return Operand.Of(ErrorValue.Value);
            if (sizes[i] != Math.Floor(sizes[i])) return call.Evaluator.Refuse();
        }
        if (!call.TryLambda(2, 2, out var lambda, out var failure)) return failure;
        return Each(call, sizes[0], sizes[1], (r, c) =>
            call.Evaluator.Apply(lambda, Operand.Of(Value.FromNumber(r + 1)), Operand.Of(Value.FromNumber(c + 1))));
    }

    /// <summary>ISOMITTED: whether the call of a <c>LAMBDA</c> left its parameter empty. Refused: anything else asked about.</summary>
    private static Operand IsOmitted(FunctionCall call) =>
        call.Argument(0) is NameNode { Binding.IsParameter: true } parameter
            ? Operand.Of(Value.FromBoolean(call.Evaluator.IsLeftEmpty(parameter)))
            : call.Evaluator.Refuse();
}
