namespace ExSheet.Engine.Formulas;

/// <summary>
/// The shape of the array a refused Formula would spill, where its text alone settles it, whatever Values
/// it reads (2026-10-13, decided with the user: a refused Anchor whose array shape is known spills refusals
/// over that shape). Excel's array has that shape whatever the refused Values are, so each cell of it reads
/// as refused; where the shape could depend on a Value, nothing is known and nothing spills.
/// </summary>
/// <remarks>
/// Known: a constant (one Value); a Reference the text names to a rectangle of this Sheet, not a Spill
/// Range (<c>A1#</c>) and not one that names another Sheet or a Linked Table; an operator over those, which
/// Excel applies to each Value and pairs by the larger extent, as <see cref="Evaluator"/> does; <c>TRANSPOSE</c>
/// of a known shape; and a call whose every argument is one Value, of a function that cannot give a Reference
/// or an array from one Value (not <c>SEQUENCE</c>, nor <c>INDIRECT</c>, <c>OFFSET</c> and the others that
/// can give a Reference). Not known, among the rest: <c>FILTER</c> and <c>UNIQUE</c>, whose extent depends on
/// the Values; <c>SORT</c> and <c>SORTBY</c>, which may answer one Error Value for an argument they refuse
/// (<c>=SORT(A1:A2,1,-1)</c> over two different Error Values); <c>LET</c>; and a function given an array where it wants one Value, which Excel
/// applies to each Value and the engine does not yet (ADR-0125).
/// </remarks>
internal static class KnownShape
{
    /// <summary>The functions that can give an array from arguments of one Value each.</summary>
    private static readonly HashSet<string> ArrayFromOneValue = new(StringComparer.OrdinalIgnoreCase) { "SEQUENCE", "FREQUENCY", "MUNIT", "RANDARRAY", "EXPAND", "VSTACK", "HSTACK", "CHOOSECOLS", "CHOOSEROWS", "TEXTSPLIT", "REGEXEXTRACT" };

    /// <summary>The shape, or <see langword="null"/> where the text does not settle it.</summary>
    public static (int Rows, int Columns)? Of(Node node, Func<Reference, bool> isLocal, Func<string, bool> isCustom)
    {
        (int, int)? one = (1, 1);
        switch (node)
        {
            case NumberNode or TextNode or BooleanNode or ErrorNode or MissingNode:
                return one;
            case SingleNode:
                return one;
            case ArrayNode { Array: var constant }:
                return (constant.Rows, constant.Columns);
            case ReferenceNode { Reference: var reference }:
                if (reference.Spilled || reference.IsThreeD || !isLocal(reference)) return null;
                var area = reference.Area;
                return (long)area.Rows * area.Columns <= ValueArray.MostCells ? (area.Rows, area.Columns) : null;
            case ParenthesesNode p:
                return Of(p.Inner, isLocal, isCustom);
            case UnaryNode u:
                return Of(u.Operand, isLocal, isCustom);
            case PercentNode p:
                return Of(p.Operand, isLocal, isCustom);
            case BinaryNode b:
                // Along the chain of left operands in a loop, left to right: a long chain does not deepen the stack.
                var spine = b.Spine;
                if (Of(spine[0].Left, isLocal, isCustom) is not { } shape) return null;
                foreach (var binary in spine)
                {
                    if (binary.Operator is not ("+" or "-" or "*" or "/" or "^" or "&" or "=" or "<>" or "<" or ">" or "<=" or ">=")) return null;
                    if (Of(binary.Right, isLocal, isCustom) is not { } right) return null;
                    var rows = shape.Rows == 1 ? right.Rows : right.Rows == 1 ? shape.Rows : Math.Max(shape.Rows, right.Rows);
                    var columns = shape.Columns == 1 ? right.Columns : right.Columns == 1 ? shape.Columns : Math.Max(shape.Columns, right.Columns);
                    if ((long)rows * columns > ValueArray.MostCells) return null;
                    shape = (rows, columns);
                }
                return shape;
            case FunctionNode { Function: null } unknown:
                return isCustom(unknown.Name) ? null : one; // a Custom Function's answer is the application's to shape; #NAME? is one Value
            case FunctionNode f when f.Name.Equals("TRANSPOSE", StringComparison.OrdinalIgnoreCase) && f.Arguments.Count == 1:
                return Of(f.Arguments[0], isLocal, isCustom) is { } inner ? (inner.Columns, inner.Rows) : null;
            case FunctionNode f:
                if (f.Function.ReturnsReference || ArrayFromOneValue.Contains(f.Name)) return null;
                return f.Arguments.All(a => Of(a, isLocal, isCustom) == one) ? one : null;
            default:
                return null;
        }
    }
}
