using System.Globalization;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The information functions and ADDRESS admitted from Microsoft's documentation (ADR-0840): N, T,
/// TYPE, ISERR, ISEVEN, ISODD, ISLOGICAL, ISNONTEXT, ISREF, ISFORMULA, FORMULATEXT, TRUE and FALSE.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The longest Formula FORMULATEXT answers, in characters.</summary>
    private const int LongestFormulaText = 8192;

    private static Operand TrueFunction(FunctionCall call) => Operand.Of(Value.FromBoolean(true));

    private static Operand FalseFunction(FunctionCall call) => Operand.Of(Value.FromBoolean(false));

    /// <summary>ISERR: TRUE for any Error Value but <c>#N/A</c>.</summary>
    private static Operand IsErr(FunctionCall call) => Inspect(call, value => value is { IsError: true } error && error.Error != ErrorValue.NA);

    /// <summary>ISLOGICAL: TRUE for a boolean only.</summary>
    private static Operand IsLogical(FunctionCall call) => Inspect(call, value => value is { Kind: ValueKind.Boolean });

    /// <summary>ISNONTEXT: TRUE for anything that is not text, a blank included.</summary>
    private static Operand IsNonText(FunctionCall call) => Inspect(call, value => value is not { Kind: ValueKind.Text });

    private static Operand IsEven(FunctionCall call) => Parity(call, 0);

    private static Operand IsOdd(FunctionCall call) => Parity(call, 1);

    /// <summary>ISEVEN and ISODD: the number truncated; text that is no number is <c>#VALUE!</c>. Refused: a boolean.</summary>
    private static Operand Parity(FunctionCall call, int remainder)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        if (value is { Kind: ValueKind.Boolean }) return call.Evaluator.Refuse();
        if (!TryNumber(call, 0, out var number, out failure)) return failure;
        return Operand.Of(Value.FromBoolean(Math.Abs(Math.Truncate(number) % 2) == remainder));
    }

    /// <summary>N: a number itself, TRUE 1, an Error Value itself, and anything else 0.</summary>
    private static Operand N(FunctionCall call)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        if (value is { Kind: ValueKind.Number } number) return Operand.Of(number);
        return Operand.Of(Value.FromNumber(value is { Kind: ValueKind.Boolean, Boolean: true } ? 1 : 0));
    }

    /// <summary>T: text itself, an Error Value itself, and anything else empty text.</summary>
    private static Operand T(FunctionCall call)
    {
        if (!TryScalar(call, 0, out var value, out var failure)) return failure;
        return Operand.Of(value is { Kind: ValueKind.Text } text ? text : Value.FromText(""));
    }

    /// <summary>
    /// TYPE: 1 for a number, 2 for text, 4 for a boolean, 16 for an Error Value and 64 for an array; a
    /// blank cell is 1. <c>#GETTING_DATA</c> and <c>#CIRC!</c> are given back, as the IS functions give
    /// them. Refused: a range of several cells, which the documentation says is not one Value and gives
    /// no number for.
    /// </summary>
    private static Operand TypeFunction(FunctionCall call)
    {
        var operand = call.OneValue(0);
        if (operand.Kind == OperandKind.Array) return Operand.Of(Value.FromNumber(64));
        if (IsArray(operand)) return Unlifted(call);
        if (call.Evaluator.ScalarOf(operand) is not { } value) return Operand.Of(Value.FromNumber(1));
        if (value is { IsError: true, Error: ErrorValue.GettingData or ErrorValue.Circ }) return Operand.Of(value);
        return Operand.Of(Value.FromNumber(value.Kind switch
        {
            ValueKind.Number => 1,
            ValueKind.Text => 2,
            ValueKind.Boolean => 4,
            ValueKind.Error => 16,
            _ => throw new InvalidOperationException("Internal: a kind of Value TYPE does not know."),
        }));
    }

    /// <summary>ISREF: whether the argument is a Reference; one that names no place is <c>#REF!</c>, an Error Value, so FALSE.</summary>
    private static Operand IsRef(FunctionCall call)
    {
        var operand = call.Operand(0);
        if (operand is { Kind: OperandKind.Scalar, Scalar: { IsError: true, Error: ErrorValue.GettingData or ErrorValue.Circ } }) return operand;
        return Operand.Of(Value.FromBoolean(operand.Kind is OperandKind.Area or OperandKind.Column));
    }

    /// <summary>
    /// The one cell ISFORMULA or FORMULATEXT asks about: its own Formula, and whether it shows one's
    /// result. A <paramref name="failure"/> is an Error Value given, <c>#VALUE!</c> for no Reference, or
    /// the refusal of a range of several.
    /// </summary>
    private static bool TryAskedCell(FunctionCall call, bool firstOfSeveral, out string? own, out bool shown, out Operand failure)
    {
        own = null;
        shown = false;
        failure = default;
        var operand = call.Operand(0);
        if (operand.IsError)
        {
            failure = operand;
            return false;
        }
        if (operand.Kind is not (OperandKind.Area or OperandKind.Column))
        {
            failure = Operand.Of(ErrorValue.Value);
            return false;
        }
        if (operand.Kind == OperandKind.Column || (!operand.Area.IsSingleCell && !firstOfSeveral))
        {
            failure = firstOfSeveral ? call.Evaluator.Refuse() : Unlifted(call);
            return false;
        }
        var address = new CellAddress(operand.Area.Row1, operand.Area.Column1);
        own = operand.Cells!.OwnFormulaAt(address);
        shown = operand.Cells.FormulaAt(address) is not null;
        return true;
    }

    /// <summary>
    /// ISFORMULA: whether the cell holds a Formula. An argument that is no Reference is <c>#VALUE!</c>.
    /// Refused: a range of several cells, for which Excel spills, and a cell another cell's array covers,
    /// which the documentation does not speak of.
    /// </summary>
    private static Operand IsFormula(FunctionCall call)
    {
        if (!TryAskedCell(call, firstOfSeveral: false, out var own, out var shown, out var failure)) return failure;
        return own is null && shown ? call.Evaluator.Refuse() : Operand.Of(Value.FromBoolean(own is not null));
    }

    /// <summary>
    /// FORMULATEXT: the Formula of the cell, or of the first cell of a range, as the Formula Bar shows it;
    /// a cell without one, or one longer than 8192 characters, is <c>#N/A</c>. Refused: a cell another
    /// cell's array covers, as under ISFORMULA, and a Linked Table's column.
    /// </summary>
    private static Operand FormulaText(FunctionCall call)
    {
        if (!TryAskedCell(call, firstOfSeveral: true, out var own, out var shown, out var failure)) return failure;
        if (own is null && shown) return call.Evaluator.Refuse();
        return own is null || own.Length > LongestFormulaText ? Operand.Of(ErrorValue.NA) : Operand.Of(Value.FromText(own));
    }

    /// <summary>
    /// ADDRESS: the text of the Reference to a row and a column, both truncated: <c>$C$2</c>, or by
    /// <c>abs_num</c> <c>C$2</c> (2), <c>$C2</c> (3) and <c>C2</c> (4); in R1C1 style where <c>a1</c> is
    /// FALSE, a relative number in brackets; behind the Sheet's name where <c>sheet_text</c> is given,
    /// quoted where a Formula would quote it. A row or column outside the Sheet, or another
    /// <c>abs_num</c>, is <c>#VALUE!</c>. Refused: an empty <c>sheet_text</c>.
    /// </summary>
    private static Operand Address(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var row, out var failure)) return failure;
        if (!TryNumber(call, 1, out var column, out failure)) return failure;
        var abs = 1.0;
        if (call.Has(2) && !TryNumber(call, 2, out abs, out failure)) return failure;
        var a1 = true;
        if (call.Has(3))
        {
            if (!TryScalar(call, 3, out var style, out failure)) return failure;
            if (style is not { } given) a1 = false;
            else if (!TryTruth(given, out a1)) return Operand.Of(ErrorValue.Value);
        }
        var sheet = "";
        if (call.Has(4))
        {
            if (!TryText(call, 4, out var name, out failure)) return failure;
            if (name.Length == 0) return call.Evaluator.Refuse();
            sheet = Reference.QuoteSheetName(name) + "!";
        }
        (row, column, abs) = (Math.Truncate(row), Math.Truncate(column), Math.Truncate(abs));
        if (row < 1 || row > Sheet.RowCount || column < 1 || column > Sheet.ColumnCount || abs < 1 || abs > 4) return Operand.Of(ErrorValue.Value);
        var rowFixed = abs <= 2;
        var columnFixed = abs is 1 or 3;
        var rowText = ((int)row).ToString(CultureInfo.InvariantCulture);
        var columnText = ((int)column).ToString(CultureInfo.InvariantCulture);
        var text = a1
            ? $"{(columnFixed ? "$" : "")}{CellAddress.ColumnName((int)column - 1)}{(rowFixed ? "$" : "")}{rowText}"
            : $"R{(rowFixed ? rowText : $"[{rowText}]")}C{(columnFixed ? columnText : $"[{columnText}]")}";
        return Operand.Of(Value.FromText(sheet + text));
    }
}
