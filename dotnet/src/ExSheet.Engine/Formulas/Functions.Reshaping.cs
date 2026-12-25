namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions that take arrays apart and put them together (the Script Core's <c>reshaping.ts</c>; ADR-0840's fifth
/// group): VSTACK, HSTACK, TAKE, DROP, CHOOSECOLS, CHOOSEROWS, EXPAND, TOCOL, TOROW, WRAPROWS, WRAPCOLS, TRIMRANGE, and
/// with them RANDARRAY, which draws one, and PERCENTOF, made for the arrays GROUPBY gives.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>An array of <paramref name="rows"/> by <paramref name="columns"/> whose Values <paramref name="at"/> gives; more than one array holds is <c>#NUM!</c>.</summary>
    private static Operand Filled(double rows, double columns, Func<int, int, Value?> at)
    {
        if (rows * columns > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
        var result = new ValueArray((int)rows, (int)columns);
        for (var r = 0; r < result.Rows; r++)
        {
            for (var c = 0; c < result.Columns; c++) result[r, c] = at(r, c);
        }
        return Made(result);
    }

    /// <summary>An argument as an array, one larger than an array holds <c>#NUM!</c>.</summary>
    private static bool TryWholeArray(FunctionCall call, int index, out ValueArray array, out Operand failure, bool keepingBlanks = true)
    {
        var operand = keepingBlanks ? call.KeepingBlanks(index) : call.Operand(index);
        if (operand.Kind == OperandKind.Area && (long)operand.Area.Rows * operand.Area.Columns > ValueArray.MostCells)
        {
            array = null!;
            failure = Operand.Of(ErrorValue.Num);
            return false;
        }
        return TryArray(call, index, out array, out failure, keepingBlanks);
    }

    /// <summary>The arrays VSTACK and HSTACK put together: a 3D Reference gives one from each of its Sheets. Refused: an argument that is one Error Value, or left empty.</summary>
    private static bool TryStacked(FunctionCall call, out List<ValueArray> arrays, out Operand failure)
    {
        arrays = [];
        failure = default;
        var cells = 0L;
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.Has(i) ? call.KeepingBlanks(i) : Operand.Missing;
            if (operand.IsError || operand.Kind == OperandKind.Missing)
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            var parts = operand.Kind == OperandKind.ThreeD ? operand.Sheets!.Select(sheet => Operand.Of(operand.Area, sheet)) : [operand];
            foreach (var part in parts)
            {
                if (part.Kind == OperandKind.Area) cells += (long)part.Area.Rows * part.Area.Columns;
                if (cells > ValueArray.MostCells)
                {
                    failure = Operand.Of(ErrorValue.Num);
                    return false;
                }
                arrays.Add(call.Evaluator.ToArray(part));
            }
        }
        return true;
    }

    private static readonly Value MissingValue = Value.FromError(ErrorValue.NA);

    /// <summary>VSTACK: the arrays one under another, a narrower one filled with <c>#N/A</c>.</summary>
    private static Operand VStack(FunctionCall call)
    {
        if (!TryStacked(call, out var arrays, out var failure)) return failure;
        (ValueArray Array, int Row)[] lines = [.. arrays.SelectMany(array => Enumerable.Range(0, array.Rows).Select(row => (array, row)))];
        return Filled(lines.Length, arrays.Max(array => array.Columns), (r, c) => c < lines[r].Array.Columns ? lines[r].Array[lines[r].Row, c] : MissingValue);
    }

    /// <summary>HSTACK: the arrays side by side, a shorter one filled with <c>#N/A</c>.</summary>
    private static Operand HStack(FunctionCall call)
    {
        if (!TryStacked(call, out var arrays, out var failure)) return failure;
        (ValueArray Array, int Column)[] lines = [.. arrays.SelectMany(array => Enumerable.Range(0, array.Columns).Select(column => (array, column)))];
        return Filled(arrays.Max(array => array.Rows), lines.Length, (r, c) => r < lines[c].Array.Rows ? lines[c].Array[r, lines[c].Column] : MissingValue);
    }

    /// <summary>
    /// TAKE: the first <c>rows</c> rows and <c>columns</c> columns, or the last for a negative count; what is left out is
    /// all of them. Of a Reference it is a Reference. Nothing left is <c>#CALC!</c>. Refused: a count read from a blank cell.
    /// </summary>
    private static Operand Take(FunctionCall call) => Part(call, (size, count) =>
        count == 0 ? null : count > 0 ? (0, (int)Math.Min(size, count) - 1) : ((int)Math.Max(0, size + count), size - 1));

    /// <summary>DROP: what TAKE of the same counts leaves.</summary>
    private static Operand Drop(FunctionCall call) => Part(call, (size, count) =>
        Math.Abs(count) >= size ? null : count >= 0 ? ((int)count, size - 1) : (0, size + (int)count - 1));

    /// <summary>TAKE and DROP: <paramref name="keep"/> gives the first and last line, from 0, that they keep of so many, or none.</summary>
    private static Operand Part(FunctionCall call, Func<int, double, (int First, int Last)?> keep)
    {
        var source = call.KeepingBlanks(0);
        if (source.IsError) return source;
        var (rows, columns) = Extent(source);
        var kept = new (int First, int Last)[] { (0, rows - 1), (0, columns - 1) };
        for (var i = 1; i <= 2; i++)
        {
            if (!call.Has(i)) continue;
            if (!TryWholeCount(call, i, out var count, out var failure)) return failure;
            if (keep(i == 1 ? rows : columns, count) is not { } lines) return Operand.Of(ErrorValue.Calc);
            kept[i - 1] = lines;
        }
        return Within(call, source, kept[0].First, kept[0].Last, kept[1].First, kept[1].Last);
    }

    /// <summary>The rows and columns of an operand.</summary>
    private static (int Rows, int Columns) Extent(Operand source) => source.Kind switch
    {
        OperandKind.Area => (source.Area.Rows, source.Area.Columns),
        OperandKind.Array => (source.Array!.Rows, source.Array.Columns),
        OperandKind.Column => (source.Column!.Count, 1),
        _ => (1, 1),
    };

    /// <summary>Rows <paramref name="r1"/> to <paramref name="r2"/> and columns <paramref name="c1"/> to <paramref name="c2"/> of an operand, from 0: a Reference's as a Reference.</summary>
    private static Operand Within(FunctionCall call, Operand source, int r1, int r2, int c1, int c2)
    {
        if (source.Kind == OperandKind.Area)
        {
            var area = source.Area;
            return source.SameSheet(new Area(area.Row1 + r1, area.Column1 + c1, area.Row1 + r2, area.Column1 + c2));
        }
        if (source.Kind == OperandKind.Column) return Operand.Of([.. source.Column!.Skip(r1).Take(r2 - r1 + 1)]);
        var result = Slice(call.Evaluator.ToArray(source), r1, r2, c1, c2);
        if (source.IsSpillRange) return Operand.OfSpillRange(result);
        return source.KeptBlank ? Made(result) : Operand.Of(result);
    }

    /// <summary>A count, truncated; a blank cell is refused, as no page says whether it is 0 or left out.</summary>
    private static bool TryWholeCount(FunctionCall call, int index, out double count, out Operand failure)
    {
        count = 0;
        if (!TryScalar(call, index, out var value, out failure)) return false;
        if (value is null)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (!TryNumber(call, index, out count, out failure)) return false;
        count = Math.Truncate(count);
        return true;
    }

    /// <summary>CHOOSECOLS: the columns of the numbers given, counted from the end when negative.</summary>
    private static Operand ChooseCols(FunctionCall call)
    {
        if (!TryWholeArray(call, 0, out var array, out var failure)) return failure;
        if (!TryChosen(call, array.Columns, out var lines, out failure)) return failure;
        return Filled(array.Rows, lines.Count, (r, c) => array[r, lines[c]]);
    }

    /// <summary>CHOOSEROWS: as CHOOSECOLS, by rows.</summary>
    private static Operand ChooseRows(FunctionCall call)
    {
        if (!TryWholeArray(call, 0, out var array, out var failure)) return failure;
        if (!TryChosen(call, array.Rows, out var lines, out failure)) return failure;
        return Filled(lines.Count, array.Columns, (r, c) => array[lines[r], c]);
    }

    /// <summary>The lines asked for, from 0: 0, or a number past <paramref name="size"/>, is <c>#VALUE!</c>. An argument may be an array of numbers, read row by row; anything else in one is refused.</summary>
    private static bool TryChosen(FunctionCall call, int size, out List<int> lines, out Operand failure)
    {
        lines = [];
        failure = default;
        for (var i = 1; i < call.Count; i++)
        {
            if (!TryArray(call, i, out var given, out failure)) return false;
            foreach (var value in given.All())
            {
                if (value is { IsError: true } error)
                {
                    failure = Operand.Of(error);
                    return false;
                }
                double number;
                if (given.IsSingle)
                {
                    if (!TryNumber(call, i, out number, out failure)) return false;
                }
                else if (value is { Kind: ValueKind.Number } plain) number = plain.Number;
                else
                {
                    failure = call.Evaluator.Refuse();
                    return false;
                }
                var line = Math.Truncate(number);
                if (line == 0 || Math.Abs(line) > size)
                {
                    failure = Operand.Of(ErrorValue.Value);
                    return false;
                }
                lines.Add(line > 0 ? (int)line - 1 : size + (int)line);
            }
        }
        return true;
    }

    /// <summary>What fills the cells an array has no Value for: <c>#N/A</c> when left out.</summary>
    private static bool TryPadding(FunctionCall call, int index, out Value? pad, out Operand failure)
    {
        pad = MissingValue;
        failure = default;
        if (!call.Has(index)) return true;
        var operand = call.Operand(index);
        if (!operand.IsError) return TryScalar(call, index, out pad, out failure);
        pad = operand.Scalar;
        return true;
    }

    /// <summary>EXPAND: the array made larger, filled with <c>pad_with</c>; a size below the array's is <c>#VALUE!</c>.</summary>
    private static Operand Expand(FunctionCall call)
    {
        if (!TryWholeArray(call, 0, out var array, out var failure)) return failure;
        var sizes = new double[] { array.Rows, array.Columns };
        for (var i = 1; i <= 2; i++)
        {
            // Left out, or a blank cell, is the array's own size.
            if (!call.Has(i)) continue;
            if (!TryScalar(call, i, out var value, out failure)) return failure;
            if (value is null) continue;
            if (!TryNumber(call, i, out var number, out failure)) return failure;
            var size = Math.Truncate(number);
            if (size < sizes[i - 1]) return Operand.Of(ErrorValue.Value);
            sizes[i - 1] = size;
        }
        if (!TryPadding(call, 3, out var pad, out failure)) return failure;
        return Filled(sizes[0], sizes[1], (r, c) => r < array.Rows && c < array.Columns ? array[r, c] : pad);
    }

    /// <summary>TOCOL: the Values in one column, read row by row, or column by column.</summary>
    private static Operand ToCol(FunctionCall call) => TryLined(call, out var values, out var failure) ? Filled(values.Count, 1, (r, _) => values[r]) : failure;

    /// <summary>TOROW: as TOCOL, in one row.</summary>
    private static Operand ToRow(FunctionCall call) => TryLined(call, out var values, out var failure) ? Filled(1, values.Count, (_, c) => values[c]) : failure;

    /// <summary>The Values of TOCOL and TOROW: <c>ignore</c> 1 leaves out the blanks, 2 the Error Values, 3 both; none left is <c>#CALC!</c>. Refused: another <c>ignore</c>.</summary>
    private static bool TryLined(FunctionCall call, out List<Value?> values, out Operand failure)
    {
        values = [];
        failure = default;
        var ignore = 0.0;
        if (call.Has(1) && !TryNumber(call, 1, out ignore, out failure)) return false;
        if (ignore is not (0 or 1 or 2 or 3))
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (!TryFlag(call, 2, out var byColumn, out failure)) return false;
        var (noBlanks, noErrors) = (ignore is 1 or 3, ignore >= 2);
        if (!TryWholeArray(call, 0, out var array, out failure, keepingBlanks: !noBlanks)) return false;
        var (lines, along) = byColumn ? (array.Columns, array.Rows) : (array.Rows, array.Columns);
        for (var line = 0; line < lines; line++)
        {
            for (var k = 0; k < along; k++)
            {
                var value = byColumn ? array[k, line] : array[line, k];
                if ((noBlanks && value is null) || (noErrors && value is { IsError: true })) continue;
                values.Add(value);
            }
        }
        if (values.Count > 0) return true;
        failure = Operand.Of(ErrorValue.Calc);
        return false;
    }

    /// <summary>WRAPROWS: a row or a column cut into rows of <c>wrap_count</c>, the last filled with <c>pad_with</c>.</summary>
    private static Operand WrapRows(FunctionCall call) => Wrapped(call, byRows: true);

    /// <summary>WRAPCOLS: as WRAPROWS, by columns.</summary>
    private static Operand WrapCols(FunctionCall call) => Wrapped(call, byRows: false);

    /// <summary>A vector of several rows and columns is <c>#VALUE!</c>, and a <c>wrap_count</c> below 1 <c>#NUM!</c>; one of all the Values or more leaves one line, not filled.</summary>
    private static Operand Wrapped(FunctionCall call, bool byRows)
    {
        if (!TryWholeArray(call, 0, out var vector, out var failure)) return failure;
        if (vector.Rows > 1 && vector.Columns > 1) return Operand.Of(ErrorValue.Value);
        if (!TryNumber(call, 1, out var given, out failure)) return failure;
        Value?[] values = [.. vector.All()];
        var count = (int)Math.Min(Math.Max(0, Math.Truncate(given)), values.Length);
        if (count < 1) return Operand.Of(ErrorValue.Num);
        if (!TryPadding(call, 2, out var pad, out failure)) return failure;
        var lines = (values.Length + count - 1) / count;
        Value? At(int line, int k) => (line * count) + k < values.Length ? values[(line * count) + k] : pad;
        return byRows ? Filled(lines, count, At) : Filled(count, lines, (r, c) => At(c, r));
    }

    /// <summary>
    /// TRIMRANGE: a range without the blank rows and columns at its edges, before (1), after (2) or both (3, when left
    /// out); of a Reference it is a Reference. A Formula that answers an empty text is no blank. Refused: a range with
    /// nothing in it, and another number.
    /// </summary>
    private static Operand TrimRange(FunctionCall call)
    {
        var source = call.Operand(0);
        if (source.IsError) return source;
        var edges = new double[] { 3, 3 };
        for (var i = 1; i <= 2; i++)
        {
            if (!call.Has(i)) continue;
            if (!TryNumber(call, i, out edges[i - 1], out var failure)) return failure;
            if (edges[i - 1] is not (0 or 1 or 2 or 3)) return call.Evaluator.Refuse();
        }
        var (rows, columns) = Extent(source);
        var (r1, r2, c1, c2) = (rows, -1, columns, -1);
        void Found(int r, int c) => (r1, r2, c1, c2) = (Math.Min(r1, r), Math.Max(r2, r), Math.Min(c1, c), Math.Max(c2, c));
        if (source.Kind == OperandKind.Area)
        {
            foreach (var address in source.Cells!.NonBlankIn(source.Area)) Found(address.Row - source.Area.Row1, address.Column - source.Area.Column1);
        }
        else
        {
            var array = call.Evaluator.ToArray(source);
            for (var r = 0; r < rows; r++)
            {
                for (var c = 0; c < columns; c++)
                {
                    if (array[r, c] is not null) Found(r, c);
                }
            }
        }
        if (r2 < 0) return call.Evaluator.Refuse();
        return Within(call, source,
            edges[0] is 1 or 3 ? r1 : 0, edges[0] >= 2 ? r2 : rows - 1, edges[1] is 1 or 3 ? c1 : 0, edges[1] >= 2 ? c2 : columns - 1);
    }

    /// <summary>PERCENTOF: the sum of the subset over the sum of it all, as its page defines it.</summary>
    private static Operand PercentOf(FunctionCall call)
    {
        var sums = new double[2];
        for (var i = 0; i < 2; i++)
        {
            var numbers = new List<double>();
            if (AddNumbers(call.Evaluator, call.KeepingBlanks(i), numbers, keptBlankAsZero: false) is { } error) return Operand.Of(error);
            if (SumOf(numbers).Scalar is not { Kind: ValueKind.Number } sum) return Operand.Of(ErrorValue.Num);
            sums[i] = sum.Number;
        }
        return sums[1] == 0 ? Operand.Of(ErrorValue.Div0) : Number(sums[0] / sums[1]);
    }

    /// <summary>
    /// RANDARRAY: an array of draws (ADR-0180), each evenly spread from <c>min</c> to <c>max</c>, whole when <c>integer</c>.
    /// The call has one draw as RAND does, and the array's are the numbers that follow from it, row by row. <c>min</c> not
    /// below <c>max</c> is <c>#VALUE!</c>. Refused: a fractional bound of whole draws, as RANDBETWEEN's.
    /// </summary>
    private static Operand RandArray(FunctionCall call)
    {
        var given = new double[] { 1, 1, 0, 1 };
        Operand failure;
        for (var i = 0; i < 4; i++)
        {
            if (call.Has(i) && !TryNumber(call, i, out given[i], out failure)) return failure;
        }
        if (!TryFlag(call, 4, out var whole, out failure)) return failure;
        var (rows, columns, min, max) = (Math.Truncate(given[0]), Math.Truncate(given[1]), given[2], given[3]);
        if (rows < 0 || columns < 0) return Operand.Of(ErrorValue.Value);
        if (rows == 0 || columns == 0) return Operand.Of(ErrorValue.Calc);
        if (min >= max) return Operand.Of(ErrorValue.Value);
        if (whole && !(IsCount(min) && IsCount(max))) return call.Evaluator.Refuse();
        if (!double.IsFinite(max - min)) return call.Evaluator.Refuse();
        if (DrawOf(call) is not { } draw) return Operand.Of(ErrorValue.GettingData);
        return Filled(rows, columns, (r, c) =>
        {
            var nth = Draws.Nth(draw, (r * (int)columns) + c);
            // Rounding may carry the last double before max onto it, and no draw is max.
            return Value.FromNumber(whole ? Draws.Between(nth, (long)min, (long)max) : Math.Min(min + (Draws.Unit(nth) * (max - min)), Math.BitDecrement(max)));
        });

        static bool IsCount(double bound) => Math.Truncate(bound) == bound && Math.Abs(bound) <= 9007199254740992;
    }
}
