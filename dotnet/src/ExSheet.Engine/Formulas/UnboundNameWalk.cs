namespace ExSheet.Engine.Formulas;

/// <summary>
/// The names a parsed Formula reads that nothing in it binds (<see cref="Entry.UnboundNames"/>): every
/// <see cref="NameNode"/> of the tree the parser has already built, less those a <c>LET</c> binds and those
/// a <c>LAMBDA</c> takes as parameters (ADR-0330 §4), and less a function named where a <c>LAMBDA</c> is
/// asked for (<c>BYROW(A1:C2,SUM)</c>; ADR-0845).
/// </summary>
internal static class UnboundNameWalk
{
    public static IReadOnlyList<string> Of(Node formula)
    {
        var found = new List<string>();
        Walk(formula, found);
        return found.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    private static void Walk(Node node, List<string> found)
    {
        switch (node)
        {
            case NameNode name:
                if (name.Binding is null && Lexer.FirstWide(name.Name) < 0) found.Add(name.Name);
                break;
            case LetNode let:
                foreach (var binding in let.Bindings) Walk(binding.Value, found);
                Walk(let.Calculation, found);
                break;
            case LambdaNode lambda:
                Walk(lambda.Calculation, found);
                break;
            case InvokeNode invoke:
                foreach (var part in invoke.Parts) Walk(part, found);
                break;
            case FunctionNode call:
                var place = Lambda.Place(call);
                for (var i = 0; i < call.Arguments.Count; i++)
                {
                    // A function named where a LAMBDA is asked for is Excel's, and no name a workbook defines (ADR-0845).
                    if (i != place || call.Arguments[i] is not NameNode { Binding: null } function || Lambda.NamedFunction(function.Name) is null) Walk(call.Arguments[i], found);
                }
                break;
            case IntersectionNode intersection:
                Walk(intersection.Left, found);
                Walk(intersection.Right, found);
                break;
            case BinaryNode binary:
                // Along the chain of left operands in a loop: a chain of thousands of operators does not deepen the stack.
                foreach (var operand in binary.Operands) Walk(operand, found);
                break;
            case ParenthesesNode parentheses:
                Walk(parentheses.Inner, found);
                break;
            case UnaryNode unary:
                Walk(unary.Operand, found);
                break;
            case PercentNode percent:
                Walk(percent.Operand, found);
                break;
        }
    }
}
