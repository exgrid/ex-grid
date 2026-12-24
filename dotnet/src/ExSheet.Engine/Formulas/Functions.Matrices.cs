using System.Numerics;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// MMULT, MDETERM, MINVERSE and MUNIT (ADR-0840). A determinant and an inverse are computed exactly, in
/// whole numbers, and rounded once: a matrix that has no inverse is known for one, where a computation in
/// doubles leaves a determinant such as 6.66E-16 and an inverse of numbers in the quadrillions.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The most rows MDETERM and MINVERSE take: the work grows with their cube, and past this a Formula would hold the Sheet.</summary>
    private const int MostMatrixRows = 64;

    /// <summary>A matrix's numbers; a blank, a text or a boolean among them is <c>#VALUE!</c>.</summary>
    private static bool TryMatrix(FunctionCall call, int index, out double[,] matrix, out Operand failure)
    {
        matrix = new double[0, 0];
        if (!TryArray(call, index, out var array, out failure)) return false;
        matrix = new double[array.Rows, array.Columns];
        for (var r = 0; r < array.Rows; r++)
        {
            for (var c = 0; c < array.Columns; c++)
            {
                if (array[r, c] is not { Kind: ValueKind.Number } value)
                {
                    failure = array[r, c] is { IsError: true } error ? Operand.Of(error) : Operand.Of(ErrorValue.Value);
                    return false;
                }
                matrix[r, c] = value.Number;
            }
        }
        return true;
    }

    /// <summary>MMULT: the first array's columns must be as many as the second's rows, or <c>#VALUE!</c>.</summary>
    private static Operand MMult(FunctionCall call)
    {
        if (!TryMatrix(call, 0, out var a, out var failure)) return failure;
        if (!TryMatrix(call, 1, out var b, out failure)) return failure;
        var (rows, inner, columns) = (a.GetLength(0), a.GetLength(1), b.GetLength(1));
        if (inner != b.GetLength(0)) return Operand.Of(ErrorValue.Value);
        if ((long)rows * columns > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
        var result = new ValueArray(rows, columns);
        for (var r = 0; r < rows; r++)
        {
            for (var c = 0; c < columns; c++)
            {
                var sum = 0.0;
                for (var k = 0; k < inner; k++) sum += a[r, k] * b[k, c];
                if (!double.IsFinite(sum)) return Operand.Of(ErrorValue.Num);
                result[r, c] = Value.FromNumber(sum);
            }
        }
        return Operand.Of(result);
    }

    /// <summary>
    /// The square matrix of argument 0 as whole numbers, each the double's own value times
    /// 2^<paramref name="scale"/>, <paramref name="beside"/> more columns beside it holding the unit matrix.
    /// Refused: more than <see cref="MostMatrixRows"/> rows.
    /// </summary>
    private static bool TryWholeMatrix(FunctionCall call, bool beside, out BigInteger[][] rows, out int scale, out Operand failure)
    {
        rows = [];
        scale = 0;
        if (!TryMatrix(call, 0, out var matrix, out failure)) return false;
        var size = matrix.GetLength(0);
        if (size != matrix.GetLength(1))
        {
            failure = Operand.Of(ErrorValue.Value);
            return false;
        }
        if (size > MostMatrixRows)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        var parts = new (BigInteger Significand, int Exponent)[size, size];
        for (var r = 0; r < size; r++)
        {
            for (var c = 0; c < size; c++)
            {
                var (significand, exponent) = CorrectlyRounded.Decompose(matrix[r, c]);
                if (significand.IsZero) continue;
                while (significand.IsEven) (significand, exponent) = (significand / 2, exponent + 1);
                parts[r, c] = (matrix[r, c] < 0 ? -significand : significand, exponent);
                scale = Math.Max(scale, -exponent);
            }
        }
        rows = new BigInteger[size][];
        for (var r = 0; r < size; r++)
        {
            rows[r] = new BigInteger[beside ? 2 * size : size];
            for (var c = 0; c < size; c++) rows[r][c] = parts[r, c].Significand << (parts[r, c].Exponent + scale);
            if (beside) rows[r][size + r] = BigInteger.One;
        }
        return true;
    }

    /// <summary>
    /// Bareiss's elimination over whole numbers, every division exact: the matrix becomes its determinant
    /// times the unit matrix, and the columns beside it the adjugate times what they were. Gives the
    /// determinant, 0 where there is no inverse.
    /// </summary>
    private static BigInteger Eliminate(BigInteger[][] rows)
    {
        var divisor = BigInteger.One;
        var negative = false;
        for (var k = 0; k < rows.Length; k++)
        {
            var at = k;
            while (at < rows.Length && rows[at][k].IsZero) at++;
            if (at == rows.Length) return BigInteger.Zero;
            if (at != k)
            {
                (rows[k], rows[at]) = (rows[at], rows[k]);
                negative = !negative;
            }
            var pivotRow = rows[k];
            var pivot = pivotRow[k];
            for (var r = 0; r < rows.Length; r++)
            {
                if (r == k) continue;
                var row = rows[r];
                var factor = row[k];
                for (var c = 0; c < row.Length; c++) row[c] = ((pivot * row[c]) - (factor * pivotRow[c])) / divisor;
            }
            divisor = pivot;
        }
        if (!negative) return divisor;
        foreach (var row in rows)
        {
            for (var c = 0; c < row.Length; c++) row[c] = -row[c];
        }
        return -divisor;
    }

    /// <summary>The double nearest <paramref name="p"/> / <paramref name="q"/> × 2^<paramref name="e"/>: a quotient of 64 bits or more, its last bit set where anything is left over.</summary>
    private static double QuotientToDouble(BigInteger p, BigInteger q, int e)
    {
        if (p.IsZero) return 0;
        var (n, d) = (BigInteger.Abs(p), BigInteger.Abs(q));
        var shift = Math.Max(0, 66 + (int)d.GetBitLength() - (int)n.GetBitLength());
        var whole = BigInteger.DivRem(n << shift, d, out var rest);
        var rounded = CorrectlyRounded.RoundToDouble((whole * 2) + (rest.IsZero ? 0 : 1), e - shift - 1);
        return p.Sign == q.Sign ? rounded : -rounded;
    }

    /// <summary>MDETERM: the determinant, exact and rounded once; an array that is not square is <c>#VALUE!</c>.</summary>
    private static Operand MDeterm(FunctionCall call)
    {
        if (!TryWholeMatrix(call, beside: false, out var rows, out var scale, out var failure)) return failure;
        return Operand.Of(Evaluator.Number(CorrectlyRounded.RoundToDouble(Eliminate(rows), -scale * rows.Length)));
    }

    /// <summary>MINVERSE: the inverse, exact and each number rounded once; an array that is not square is <c>#VALUE!</c>, and one with no inverse <c>#NUM!</c>.</summary>
    private static Operand MInverse(FunctionCall call)
    {
        if (!TryWholeMatrix(call, beside: true, out var rows, out var scale, out var failure)) return failure;
        var determinant = Eliminate(rows);
        if (determinant.IsZero) return Operand.Of(ErrorValue.Num);
        var size = rows.Length;
        var result = new ValueArray(size, size);
        for (var r = 0; r < size; r++)
        {
            for (var c = 0; c < size; c++)
            {
                var number = QuotientToDouble(rows[r][size + c], determinant, scale);
                if (!double.IsFinite(number)) return Operand.Of(ErrorValue.Num);
                result[r, c] = Value.FromNumber(number);
            }
        }
        return Operand.Of(result);
    }

    /// <summary>MUNIT: the unit matrix of a size, truncated; 0 or below is <c>#VALUE!</c>, and one larger than the engine can hold <c>#NUM!</c>.</summary>
    private static Operand MUnit(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var given, out var failure)) return failure;
        given = Math.Truncate(given);
        if (given <= 0) return Operand.Of(ErrorValue.Value);
        if (given * given > ValueArray.MostCells) return Operand.Of(ErrorValue.Num);
        var size = (int)given;
        var result = new ValueArray(size, size);
        for (var r = 0; r < size; r++)
        {
            for (var c = 0; c < size; c++) result[r, c] = Value.FromNumber(r == c ? 1 : 0);
        }
        return Operand.Of(result);
    }
}
