using System.Numerics;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// LINEST, LOGEST, TREND and GROWTH (ADR-0840). The least squares are solved exactly in whole numbers, from
/// the doubles the cells hold, and each answer is rounded once: columns that lie on one another are known
/// for what they are, where a computation in doubles leaves coefficients of its own rounding.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The bits an answer is carried to before it is rounded to a double's 53.</summary>
    private const int FitPrecision = 160;

    /// <summary>The most work one fit does, observations × (variables + 1)²: past it a Formula would hold the Sheet, and it is refused.</summary>
    private const long MostFitWork = 2_000_000;

    /// <summary>Numbers as whole ones, each times 2^<c>Scale</c>.</summary>
    private static (BigInteger[] Whole, int Scale) Wholes(double[] numbers)
    {
        var parts = new (BigInteger M, int E)[numbers.Length];
        var scale = 0;
        for (var i = 0; i < numbers.Length; i++)
        {
            var (m, e) = CorrectlyRounded.Decompose(numbers[i]);
            if (m.IsZero) continue;
            while (m.IsEven) (m, e) = (m / 2, e + 1);
            parts[i] = (numbers[i] < 0 ? -m : m, e);
            scale = Math.Max(scale, -e);
        }
        return (Array.ConvertAll(parts, p => p.M << (p.E + scale)), scale);
    }

    /// <summary>The observations of a regression: <c>Y</c>, and each variable's column of <c>X</c>; whether one is a column of the arrays, the variables their rows; and whether there is one variable, whose new Values may lie in any shape.</summary>
    private sealed record Observations(double[] Y, double[][] X, bool Across, bool Single);

    /// <summary>The variables of an array: one, read row by row, or a column each, or a row each.</summary>
    private static double[][] VariablesOf(double[,] matrix, bool single, bool across)
    {
        var (rows, columns) = (matrix.GetLength(0), matrix.GetLength(1));
        if (single) return [[.. matrix.Cast<double>()]];
        var variables = new double[across ? rows : columns][];
        for (var v = 0; v < variables.Length; v++)
        {
            variables[v] = new double[across ? columns : rows];
            for (var i = 0; i < variables[v].Length; i++) variables[v][i] = across ? matrix[v, i] : matrix[i, v];
        }
        return variables;
    }

    /// <summary><c>known_y's</c> and <c>known_x's</c>: with x left out, 1, 2, 3, …; an x that does not go with y is <c>#REF!</c>.</summary>
    private static bool TryObservations(FunctionCall call, bool logarithms, out Observations observed, out Operand failure)
    {
        observed = null!;
        if (!TryMatrix(call, 0, out var known, out failure)) return false;
        double[] y = [.. known.Cast<double>()];
        if (logarithms)
        {
            if (y.Any(v => v <= 0))
            {
                failure = Operand.Of(ErrorValue.Num);
                return false;
            }
            y = Array.ConvertAll(y, PortableMath.Log);
        }
        if (!call.Has(1))
        {
            observed = new(y, [[.. y.Select((_, i) => i + 1.0)]], Across: false, Single: true);
            return true;
        }
        if (!TryMatrix(call, 1, out var x, out failure)) return false;
        var (rows, columns) = (known.GetLength(0), known.GetLength(1));
        var single = x.GetLength(0) == rows && x.GetLength(1) == columns;
        var across = rows == 1;
        if (!single && !(columns == 1 && x.GetLength(0) == rows) && !(across && x.GetLength(1) == columns))
        {
            failure = Operand.Of(ErrorValue.Ref);
            return false;
        }
        observed = new(y, VariablesOf(x, single, across), across, single);
        return true;
    }

    /// <summary>A regression solved, every answer a quotient of whole numbers: the coefficient of each variable and then the constant where there is one, the diagonal of the inverse of X'X in the same order, and the sums of squares.</summary>
    private sealed record Fit(BigReal[] Coefficients, BigReal[] Spread, BigReal Residual, BigReal Total, int Degrees);

    private static BigReal FitQuotient(BigInteger n, BigInteger d, int e) => new BigReal(n, e).DividedBy(new BigReal(d, 0), FitPrecision);

    private static BigInteger Dot(BigInteger[] a, BigInteger[] b)
    {
        var sum = BigInteger.Zero;
        for (var i = 0; i < a.Length; i++) sum += a[i] * b[i];
        return sum;
    }

    /// <summary>Least squares by the normal equations, solved exactly. <see langword="null"/> where the columns determine no one answer, there are not enough observations, or the work is too much.</summary>
    private static Fit? Solve(Observations observed, bool constant)
    {
        var count = observed.Y.Length;
        var size = observed.X.Length + (constant ? 1 : 0);
        if (count < size || (double)count * size * size > MostFitWork) return null;
        var columns = observed.X.Select(Wholes).ToList();
        if (constant) columns.Add(([.. observed.Y.Select(_ => BigInteger.One)], 0));
        var (y, scale) = Wholes(observed.Y);
        var products = columns.Select(c => Dot(c.Whole, y)).ToArray();
        var rows = new BigInteger[size][];
        for (var r = 0; r < size; r++)
        {
            rows[r] = new BigInteger[(2 * size) + 1];
            for (var c = 0; c < size; c++) rows[r][c] = Dot(columns[r].Whole, columns[c].Whole);
            rows[r][size] = products[r];
            rows[r][size + 1 + r] = BigInteger.One;
        }
        var determinant = Eliminate(rows);
        if (determinant.IsZero) return null;
        var squares = Dot(y, y);
        var sum = BigInteger.Zero;
        foreach (var v in y) sum += v;
        var explained = BigInteger.Zero;
        for (var r = 0; r < size; r++) explained += products[r] * rows[r][size];
        return new(
            [.. columns.Select((c, r) => FitQuotient(rows[r][size], determinant, c.Scale - scale))],
            [.. columns.Select((c, r) => FitQuotient(rows[r][size + 1 + r], determinant, 2 * c.Scale))],
            FitQuotient((determinant * squares) - explained, determinant, -2 * scale),
            constant ? FitQuotient((count * squares) - (sum * sum), count, -2 * scale) : new BigReal(squares, -2 * scale),
            count - size);
    }

    /// <summary>e to a BigReal's power as a double; past what a double holds, infinite or 0.</summary>
    private static double Exponential(BigReal x) =>
        x.Top > 11 ? x.Sign > 0 ? double.PositiveInfinity : 0 : BigReal.Exp(x, FitPrecision).ToDouble();

    /// <summary>
    /// LINEST and LOGEST: the coefficients, the last variable's first and the constant last, and with
    /// <c>stats</c> four rows more: their standard errors; r² and the standard error of y; F and the degrees
    /// of freedom; the sums of squares. Refused: variables of which one follows from the others, no more
    /// observations than coefficients where the statistics are asked, and the statistics of a fit with nothing
    /// left over.
    /// </summary>
    private static Operand Estimate(FunctionCall call, bool logarithms)
    {
        if (!TryObservations(call, logarithms, out var observed, out var failure)) return failure;
        var constant = true;
        if (call.Has(2) && !TryFlag(call, 2, out constant, out failure)) return failure;
        if (!TryFlag(call, 3, out var stats, out failure)) return failure;
        if (Solve(observed, constant) is not { } solved) return call.Evaluator.Refuse();
        var variables = observed.X.Length;
        var answers = new double?[stats ? 5 : 1, variables + 1];
        for (var v = 0; v < variables; v++) answers[0, variables - 1 - v] = Shown(solved.Coefficients[v]);
        answers[0, variables] = constant ? Shown(solved.Coefficients[variables]) : logarithms ? 1 : 0;
        if (stats)
        {
            if (solved.Degrees == 0 || solved.Residual.Sign <= 0) return call.Evaluator.Refuse();
            var variance = solved.Residual.DividedBy(BigReal.Whole(solved.Degrees), FitPrecision);
            var regression = solved.Total.Minus(solved.Residual).Kept(FitPrecision);
            for (var v = 0; v < solved.Spread.Length; v++)
            {
                answers[1, v < variables ? variables - 1 - v : v] = solved.Spread[v].Times(variance, FitPrecision).Sqrt(FitPrecision).ToDouble();
            }
            (answers[2, 0], answers[2, 1]) = (regression.DividedBy(solved.Total, FitPrecision).ToDouble(), variance.Sqrt(FitPrecision).ToDouble());
            (answers[3, 0], answers[3, 1]) = (regression.DividedBy(variance.Times(BigReal.Whole(variables), FitPrecision), FitPrecision).ToDouble(), solved.Degrees);
            (answers[4, 0], answers[4, 1]) = (regression.ToDouble(), solved.Residual.ToDouble());
        }
        return NumbersResult(answers);

        double Shown(BigReal x) => logarithms ? Exponential(x) : x.ToDouble();
    }

    /// <summary>An array of numbers, <c>#N/A</c> where there is none.</summary>
    private static Operand NumbersResult(double?[,] numbers)
    {
        var result = new ValueArray(numbers.GetLength(0), numbers.GetLength(1));
        for (var r = 0; r < result.Rows; r++)
        {
            for (var c = 0; c < result.Columns; c++)
            {
                if (numbers[r, c] is not { } number) result[r, c] = Value.FromError(ErrorValue.NA);
                else if (!double.IsFinite(number)) return Operand.Of(ErrorValue.Num);
                else result[r, c] = Value.FromNumber(number);
            }
        }
        return Operand.Of(result);
    }

    private static Operand Linest(FunctionCall call) => Estimate(call, logarithms: false);

    private static Operand Logest(FunctionCall call) => Estimate(call, logarithms: true);

    /// <summary>TREND and GROWTH: y at each of <c>new_x's</c>, on the line or the curve LINEST or LOGEST finds; a new x that does not go with the known ones is <c>#REF!</c>.</summary>
    private static Operand Predict(FunctionCall call, bool logarithms)
    {
        if (!TryObservations(call, logarithms, out var observed, out var failure)) return failure;
        var constant = true;
        if (call.Has(3) && !TryFlag(call, 3, out constant, out failure)) return failure;
        var at = call.Has(2) ? 2 : call.Has(1) ? 1 : 0;
        if (!TryMatrix(call, at, out var wanted, out failure)) return failure;
        var variables = observed.X.Length;
        var (rows, columns) = (wanted.GetLength(0), wanted.GetLength(1));
        if (!observed.Single && variables != (observed.Across ? rows : columns)) return Operand.Of(ErrorValue.Ref);
        if (Solve(observed, constant) is not { } solved) return call.Evaluator.Refuse();
        var x = at == 0 ? observed.X : VariablesOf(wanted, observed.Single, observed.Across);
        if (!observed.Single) (rows, columns) = observed.Across ? (1, columns) : (rows, 1);
        var answers = new double?[rows, columns];
        for (var i = 0; i < x[0].Length; i++)
        {
            var sum = constant ? solved.Coefficients[variables] : BigReal.Zero;
            for (var v = 0; v < variables; v++) sum = sum.Plus(solved.Coefficients[v].Times(BigReal.Of(x[v][i]), FitPrecision)).Kept(2 * FitPrecision);
            answers[i / columns, i % columns] = logarithms ? Exponential(sum) : sum.ToDouble();
        }
        return NumbersResult(answers);
    }

    private static Operand Trend(FunctionCall call) => Predict(call, logarithms: false);

    private static Operand Growth(FunctionCall call) => Predict(call, logarithms: true);
}
