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
/// can give a Reference), or whose arguments that are applied to each Value of an array (<see cref="Lifting.LiftedAs"/>,
/// ADR-0836) have known shapes, paired as an operator's are. Not known, among the rest: <c>FILTER</c> and <c>UNIQUE</c>, whose extent depends on
/// the Values; <c>SORT</c> and <c>SORTBY</c>, which may answer one Error Value for an argument they refuse
/// (<c>=SORT(A1:A2,1,-1)</c> over two different Error Values); <c>LET</c>; and a function given an array where it
/// reads the whole of it as one.
/// </remarks>
internal static class KnownShape
{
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
                    if (Of(binary.Right, isLocal, isCustom) is not { } right || Paired(shape, right) is not { } both) return null;
                    shape = both;
                }
                return shape;
            case FunctionNode { Function: null } unknown:
                return isCustom(unknown.Name) ? null : one; // a Custom Function's answer is the application's to shape; #NAME? is one Value
            case FunctionNode f when f.Name.Equals("TRANSPOSE", StringComparison.OrdinalIgnoreCase) && f.Arguments.Count == 1:
                return Of(f.Arguments[0], isLocal, isCustom) is { } inner ? (inner.Columns, inner.Rows) : null;
            case FunctionNode f:
                if (Lifting.MakesArray(f.Function)) return !f.Function.ReturnsReference && !Lifting.MakesArrayOfOneValue(f.Function) && f.Arguments.All(a => Of(a, isLocal, isCustom) == one) ? one : null;
                return OfLifted(f, f.Function, isLocal, isCustom);
            default:
                return null;
        }
    }

    /// <summary>
    /// The shape a call has by the arguments it is applied over (ADR-0836): one Value where each is, but for a function that can
    /// give a Reference. What a call hands on, as <c>IF</c> its values, is part of the shape where the call is applied to several
    /// Values.
    /// </summary>
    private static (int Rows, int Columns)? OfLifted(FunctionNode call, FunctionDefinition function, Func<Reference, bool> isLocal, Func<string, bool> isCustom)
    {
        var (shape, handedOn) = ((Rows: 1, Columns: 1), (Rows: 1, Columns: 1));
        var count = call.Arguments.Count;
        for (var i = 0; i < count; i++)
        {
            var lifted = Lifting.LiftedAs(function, i, count);
            // A range the function reads makes no array of the call.
            if (lifted == Lifted.Whole && Lifting.TakenAs(function, i, count) == Taken.Range) continue;
            if (Of(call.Arguments[i], isLocal, isCustom) is not { } given) return null;
            if (lifted is Lifted.Whole or Lifted.EachOfArray && given != (1, 1)) return null;
            if (Paired(lifted == Lifted.HandedOn ? handedOn : shape, given) is not { } both) return null;
            if (lifted == Lifted.HandedOn) handedOn = both;
            else shape = both;
        }
        if (shape != (1, 1)) return Paired(shape, handedOn);
        return handedOn == (1, 1) && !function.ReturnsReference ? shape : null;
    }

    /// <summary>The extent two arrays pair to, as an operator pairs them; <see langword="null"/> for more than an array holds.</summary>
    public static (int Rows, int Columns)? Paired((int Rows, int Columns) a, (int Rows, int Columns) b)
    {
        var rows = a.Rows == 1 ? b.Rows : b.Rows == 1 ? a.Rows : Math.Max(a.Rows, b.Rows);
        var columns = a.Columns == 1 ? b.Columns : b.Columns == 1 ? a.Columns : Math.Max(a.Columns, b.Columns);
        return (long)rows * columns > ValueArray.MostCells ? null : (rows, columns);
    }
}
