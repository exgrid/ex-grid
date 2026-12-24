using System.Globalization;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// DAVERAGE, DCOUNT, DCOUNTA, DGET, DMAX, DMIN, DPRODUCT, DSTDEV, DSTDEVP, DSUM, DVAR and DVARP (ADR-0840):
/// a range of records under a row of labels, and a range of criteria under labels of their own. The criteria
/// of one row must all hold; the rows are alternatives. Each criterion is read as COUNTIF reads one, but a
/// text with no operator finds the texts that begin with it.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>A range argument read whole, its blanks kept. Refused: anything but cells, which Excel takes no other list in.</summary>
    private static bool TryRange(FunctionCall call, int index, out ValueArray array, out Operand failure)
    {
        var operand = call.Operand(index);
        failure = operand;
        array = null!;
        if (operand.IsError) return false;
        if (operand.Kind != OperandKind.Area)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        array = call.Evaluator.ToArray(operand);
        return true;
    }

    /// <summary>The column of <paramref name="database"/> under the label <paramref name="name"/>, without regard to case, the first of several; -1 where none is.</summary>
    private static int LabelledColumn(ValueArray database, string name)
    {
        for (var c = 0; c < database.Columns; c++)
        {
            if (database[0, c] is { Kind: ValueKind.Text } label && string.Equals(label.Text, name, StringComparison.OrdinalIgnoreCase)) return c;
        }
        return -1;
    }

    /// <summary>
    /// A criterion as these functions read it: whether a record's Value meets it, <see langword="null"/> where
    /// that is not settled, and <see langword="null"/> itself where its reading is not. A text with no operator
    /// finds the texts that begin with it, <c>=text</c> those that equal it.
    /// </summary>
    private static Func<Value?, bool?>? DatabaseTest(Value value, CultureInfo culture)
    {
        var typed = value.Kind == ValueKind.Text ? value.Text : null;
        if (typed is "" || Criterion.Parse(value, culture) is not { } exact) return null;
        if (exact.Wanted is { Kind: ValueKind.Text } wanted)
        {
            if (Criterion.Parse(Value.FromText($"={wanted.Text}*"), culture) is not { } prefix) return null;
            if (typed is not null && !typed.StartsWith('=') && exact.Operator == "=") return prefix.Matches;
            if (exact.Operator == "=") return exact.Matches;
            // <>text: whether it leaves out the texts that only begin with it, no page says.
            return candidate => exact.Matches(candidate) is var other && other == true && prefix.Matches(candidate) != false ? null : other;
        }
        if (exact.Wanted is not { Kind: ValueKind.Number } || exact.Operator != "=") return exact.Matches;
        // A text that reads as the number: COUNTIF counts it, and no page says whether these do.
        return candidate => exact.Matches(candidate) is var same && candidate is { Kind: ValueKind.Text } && same == true ? null : same;
    }

    /// <summary>The records that meet the criteria, as rows of <paramref name="database"/>. Refused: a criterion under no label of the list, which Excel may read as a Formula of its own, and one that is not settled.</summary>
    private static bool TryRecords(FunctionCall call, ValueArray database, out List<int> met, out Operand failure)
    {
        met = [];
        if (!TryRange(call, 2, out var criteria, out failure)) return false;
        if (criteria.Rows < 2)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        var alternatives = new List<List<(int Column, Func<Value?, bool?> Test)>>();
        for (var r = 1; r < criteria.Rows; r++)
        {
            var all = new List<(int Column, Func<Value?, bool?> Test)>();
            for (var c = 0; c < criteria.Columns; c++)
            {
                if (criteria[r, c] is not { } value) continue;
                var label = criteria[0, c];
                if (label is { IsError: true } error)
                {
                    failure = Operand.Of(error);
                    return false;
                }
                var column = label is null ? -1 : LabelledColumn(database, call.Evaluator.ToText(label));
                if (column < 0 || DatabaseTest(value, call.Evaluator.Culture) is not { } test)
                {
                    failure = call.Evaluator.Refuse();
                    return false;
                }
                all.Add((column, test));
            }
            alternatives.Add(all);
        }
        for (var r = 1; r < database.Rows; r++)
        {
            var one = false;
            foreach (var all in alternatives)
            {
                var every = true;
                foreach (var (column, test) in all)
                {
                    if (test(database[r, column]) is not { } holds)
                    {
                        failure = call.Evaluator.Refuse();
                        return false;
                    }
                    every &= holds;
                }
                one |= every;
            }
            if (one) met.Add(r);
        }
        return true;
    }

    /// <summary>
    /// The Values of the field in the records that meet the criteria. The field is a label, or a column's
    /// number from 1; one that is none is <c>#VALUE!</c>. Left out, which DCOUNT and DCOUNTA allow, it gives
    /// -1 as the column.
    /// </summary>
    private static bool TryField(FunctionCall call, bool optional, out int column, out List<Value?> values, out Operand failure)
    {
        column = -1;
        values = [];
        if (!TryRange(call, 0, out var database, out failure)) return false;
        if (call.Has(1))
        {
            if (!TryScalar(call, 1, out var field, out failure)) return false;
            if (field is not { Kind: ValueKind.Text or ValueKind.Number } given)
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            var at = given.Kind == ValueKind.Text ? LabelledColumn(database, given.Text) : Math.Truncate(given.Number) - 1;
            if (at < 0 || at >= database.Columns)
            {
                failure = Operand.Of(ErrorValue.Value);
                return false;
            }
            column = (int)at;
        }
        else if (!optional)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (!TryRecords(call, database, out var met, out failure)) return false;
        foreach (var r in met) values.Add(column < 0 ? null : database[r, column]);
        return true;
    }

    /// <summary>The numbers of the field, texts, booleans and blanks passed over; the first Error Value is the result.</summary>
    private static Operand OverField(FunctionCall call, Func<List<double>, Operand> reduce)
    {
        if (!TryField(call, optional: false, out _, out var values, out var failure)) return failure;
        var numbers = new List<double>();
        foreach (var value in values)
        {
            if (value is { IsError: true } error) return Operand.Of(error);
            if (value is { Kind: ValueKind.Number } number) numbers.Add(number.Number);
        }
        return reduce(numbers);
    }

    private static Operand DSum(FunctionCall call) => OverField(call, numbers => Operand.Of(Evaluator.Number(numbers.Aggregate(0.0, (a, b) => a + b))));

    private static Operand DAverage(FunctionCall call) => OverField(call, AverageOf);

    private static Operand DMax(FunctionCall call) => OverField(call, MaxOf);

    private static Operand DMin(FunctionCall call) => OverField(call, MinOf);

    private static Operand DProduct(FunctionCall call) => OverField(call, ProductOf);

    private static Operand DStDev(FunctionCall call) => OverField(call, numbers => SpreadOf(numbers, sample: true, root: true));

    private static Operand DStDevP(FunctionCall call) => OverField(call, numbers => SpreadOf(numbers, sample: false, root: true));

    private static Operand DVar(FunctionCall call) => OverField(call, numbers => SpreadOf(numbers, sample: true, root: false));

    private static Operand DVarP(FunctionCall call) => OverField(call, numbers => SpreadOf(numbers, sample: false, root: false));

    /// <summary>DCOUNT: the records whose field is a number, or, with no field, every record that meets the criteria.</summary>
    private static Operand DCount(FunctionCall call) =>
        TryField(call, optional: true, out var column, out var values, out var failure)
            ? Operand.Of(Value.FromNumber(column < 0 ? values.Count : values.Count(v => v is { Kind: ValueKind.Number })))
            : failure;

    /// <summary>DCOUNTA: the records whose field is not blank, or, with no field, every record that meets the criteria.</summary>
    private static Operand DCountA(FunctionCall call) =>
        TryField(call, optional: true, out var column, out var values, out var failure)
            ? Operand.Of(Value.FromNumber(column < 0 ? values.Count : values.Count(v => v is not null)))
            : failure;

    /// <summary>DGET: the one record's field; no record is <c>#VALUE!</c>, and more than one <c>#NUM!</c>. Refused: a blank field.</summary>
    private static Operand DGet(FunctionCall call)
    {
        if (!TryField(call, optional: false, out _, out var values, out var failure)) return failure;
        return values.Count switch
        {
            0 => Operand.Of(ErrorValue.Value),
            1 => values[0] is { } value ? Operand.Of(value) : call.Evaluator.Refuse(),
            _ => Operand.Of(ErrorValue.Num),
        };
    }
}
