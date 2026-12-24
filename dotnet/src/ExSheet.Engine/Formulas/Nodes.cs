namespace ExSheet.Engine.Formulas;

/// <summary>A node of a parsed Formula. Its text is the Formula's, kept by the Entry (ADR-0047).</summary>
internal abstract class Node
{
    /// <summary>Every Reference this node reads, statically: the dependency graph's edges.</summary>
    public virtual IEnumerable<Reference> References => [];

    /// <summary>Every structured reference this node reads, statically: a Linked Table's readers (ADR-0049).</summary>
    public virtual IEnumerable<StructuredReferenceNode> StructuredReferences => [];

    /// <summary>Every function call this node makes, statically, its arguments' calls included: <c>TODAY</c>'s readers (ADR-0121).</summary>
    public virtual IEnumerable<FunctionNode> Calls => [];

    /// <summary>
    /// How deep a walk of this node goes, counted in nodes, where a walk that reads an operator's
    /// chain (<see cref="BinaryNode.Operands"/>) loops along it rather than descending: a leaf is 1, a
    /// node one more than its deepest child, except a <see cref="BinaryNode"/>'s left operand, which
    /// stands at the operator's own depth; and a name a <c>LET</c> binds one more than its value, which
    /// is computed where the name is read. The parser refuses a Formula deeper than
    /// <see cref="Parser.MostNesting"/>, so that no walk of a Formula the engine accepts can exhaust
    /// the stack.
    /// </summary>
    public virtual int Depth => 1;

    /// <summary>The nodes directly inside this one, in the text's order: a chain of operators gives its operands, a <c>LET</c> its values and its calculation.</summary>
    public virtual IEnumerable<Node> Children => [];

    /// <summary>Whether a Formula computes where a range of it ends (<c>A1:INDEX(A:A,5)</c>), so its cells are not all named in its text (ADR-0834).</summary>
    public static bool ComputesARange(Node node) => node is RangeNode || node.Children.Any(ComputesARange);

    /// <summary>Whether a Formula holds <c>@</c>, which takes the row or column of the Formula's own cell (ADR-0834).</summary>
    public static bool TakesOneByPlace(Node node) => node is SingleNode || node.Children.Any(TakesOneByPlace);
}

internal sealed class NumberNode(double number) : Node
{
    public double Number { get; } = number;
}

internal sealed class TextNode(string text) : Node
{
    public string Text { get; } = text;
}

internal sealed class BooleanNode(bool value) : Node
{
    public bool Value { get; } = value;
}

internal sealed class ErrorNode(ErrorValue error) : Node
{
    /// <summary>A Formula the engine does not compute, whose Defined Names nest too deep: its Value is the refusal (ADR-0832).</summary>
    public static ErrorNode Refusal { get; } = new(ErrorValue.Value);

    public ErrorValue Error { get; } = error;
}

/// <summary>An array constant, <c>{1,2;3,4}</c> (ADR-0834).</summary>
internal sealed class ArrayNode(ValueArray array) : Node
{
    public ValueArray Array { get; } = array;
}

/// <summary>An argument left empty, as in <c>IF(A1,,1)</c>.</summary>
internal sealed class MissingNode : Node
{
    public static MissingNode Instance { get; } = new();

    /// <summary>
    /// Whether an argument is left empty: written empty, or a <c>LET</c> name bound to a value left
    /// empty, as in <c>LET(x,,IF(A1,x,1))</c>. Such a name reads as the empty argument it is bound
    /// to would read in its place (ADR-0181; Excel's keyboard took <c>LET(x,,x)</c>, LET-107, run 17).
    /// A <c>LAMBDA</c>'s parameter is as <paramref name="isOmitted"/> says the call left it (ADR-0845).
    /// </summary>
    public static bool IsEmpty(Node argument, Func<LetBinding, bool> isOmitted) => argument switch
    {
        MissingNode => true,
        NameNode { Binding: { } binding } => binding.IsParameter ? isOmitted(binding) : IsEmpty(binding.Value, isOmitted),
        _ => false,
    };
}

internal sealed class ReferenceNode(Reference reference) : Node
{
    public Reference Reference { get; } = reference;

    public override IEnumerable<Reference> References => [Reference];
}

/// <summary>A structured reference into a Linked Table (ADR-0049) or a Sheet Table (ADR-0833).</summary>
internal sealed class StructuredReferenceNode(StructuredReference structured) : Node
{
    public StructuredReference Structured { get; } = structured;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => [this];
}

/// <summary>
/// A name that is not a function call, a Reference or a boolean: what a <c>LET</c> around it binds it to
/// (ADR-0181), else what the Workbook's Defined Name of it stands for (ADR-0832), else <c>#NAME?</c>.
/// </summary>
internal sealed class NameNode(string name, int position, LetBinding? binding, string? sheetName = null) : Node
{
    public string Name { get; } = name;

    /// <summary>Where the name stands in the Formula's text.</summary>
    public int Position { get; } = position;

    /// <summary>The Sheet's name written before it (<c>Sheet1!Rate</c>), unquoted.</summary>
    public string? SheetName { get; } = sheetName;

    /// <summary>What the name reads, a <c>LET</c>'s, a <c>LAMBDA</c>'s parameter or a Defined Name, as the text's scopes resolve it; <see langword="null"/> for none (<c>#NAME?</c>).</summary>
    public LetBinding? Binding { get; } = binding;

    /// <summary>Reading a bound name computes its value there, so it is one deeper than the value; the value is bound before any name can read it.</summary>
    public override int Depth { get; } = binding is null ? 1 : binding.Value.Depth + 1;
}

/// <summary>One name a <c>LET</c> binds, and the value it is bound to (ADR-0181); or a <c>LAMBDA</c>'s parameter, whose Value each call gives (ADR-0845).</summary>
internal sealed class LetBinding(string name, bool isParameter = false)
{
    /// <summary>Whether it is a <c>LAMBDA</c>'s parameter, whose <see cref="Value"/> is never read.</summary>
    public bool IsParameter { get; } = isParameter;

    /// <summary>The name as typed; names compare without regard to case.</summary>
    public string Name { get; } = name;

    /// <summary>The value's syntax, computed when the name is first read, and at most once (ADR-0181).</summary>
    public Node Value { get; set; } = MissingNode.Instance;
}

/// <summary>
/// <c>LET(name1, value1, …, calculation)</c> (ADR-0181): names bound inside one Formula, each seen by
/// the values after it and by the calculation. Its References, Linked Tables and calls are every one
/// its text names, the bindings' whether they are read or not, so the dependency graph, a cycle and a
/// waiting Linked Table follow the text.
/// </summary>
internal sealed class LetNode(IReadOnlyList<LetBinding> bindings, Node calculation, bool definesNames = false) : Node
{
    /// <summary>Whether it is no <c>LET</c> of the text's, but the Defined Names a Formula reads bound around it (ADR-0832).</summary>
    public bool DefinesNames { get; } = definesNames;

    public IReadOnlyList<LetBinding> Bindings { get; } = bindings;

    public Node Calculation { get; } = calculation;

    private IEnumerable<Node> Parts => Bindings.Select(b => b.Value).Append(Calculation);

    public override IEnumerable<Node> Children => Parts;

    public override IEnumerable<Reference> References => Parts.SelectMany(p => p.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Parts.SelectMany(p => p.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Parts.SelectMany(p => p.Calls);

    public override int Depth { get; } = Math.Max(bindings.Select(b => b.Value.Depth).DefaultIfEmpty(0).Max(), calculation.Depth) + 1;
}

/// <summary>
/// <c>LAMBDA(parameter1, [parameter2], …, calculation)</c> (ADR-0845): a function written in the
/// Formula, its parameters seen by its calculation alone. Its References, Linked Tables and calls are
/// the calculation's, whether it is called or not.
/// </summary>
internal sealed class LambdaNode(IReadOnlyList<LetBinding> parameters, int required, Node calculation) : Node
{
    public IReadOnlyList<LetBinding> Parameters { get; } = parameters;

    /// <summary>How many of them a call must give: those before the first written <c>[y]</c>.</summary>
    public int Required { get; } = required;

    public Node Calculation { get; } = calculation;

    public override IEnumerable<Node> Children => [Calculation];

    public override IEnumerable<Reference> References => Calculation.References;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Calculation.StructuredReferences;

    public override IEnumerable<FunctionNode> Calls => Calculation.Calls;

    public override int Depth { get; } = calculation.Depth + 1;
}

/// <summary>
/// A <c>LAMBDA</c> called where it stands, <c>LAMBDA(x,x+1)(2)</c>, or through the name it is bound to,
/// <c>f(2)</c> (ADR-0845).
/// </summary>
internal sealed class InvokeNode(Node callee, IReadOnlyList<Node> arguments) : Node
{
    public Node Callee { get; } = callee;

    public IReadOnlyList<Node> Arguments { get; } = arguments;

    public override IEnumerable<Node> Children => Arguments.Prepend(Callee);

    public override IEnumerable<Reference> References => Children.SelectMany(p => p.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Children.SelectMany(p => p.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Children.SelectMany(p => p.Calls);

    public override int Depth { get; } = arguments.Select(a => a.Depth).Append(callee.Depth).Max() + 1;
}

/// <summary>
/// The intersection of two operands written with whitespace between them (<c>Revenue March</c>,
/// <c>A1:C3 B:B</c>; ADR-0834): the cells both hold, <c>#NULL!</c> where they share none, and <c>#NAME?</c>
/// while a name in it is not defined (ADR-0047).
/// </summary>
internal sealed class IntersectionNode(Node left, Node right) : Node
{
    public Node Left { get; } = left;

    public Node Right { get; } = right;

    public override IEnumerable<Node> Children => [Left, Right];

    // Of two References written there, only the cells they share are read: =B2:B9 3:3 in E3 reads B3, not itself.
    public override IEnumerable<Reference> References => WrittenOnOneSheet(Left, Right) is var (a, b)
        ? Shared(a.Area, b.Area) is { } area ? [Reference.Rectangle(a.SheetName, area.Row1, area.Column1, area.Row2, area.Column2, true, true, true, true)] : []
        : Left.References.Concat(Right.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Left.StructuredReferences.Concat(Right.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Left.Calls.Concat(Right.Calls);

    public override int Depth { get; } = Math.Max(left.Depth, right.Depth) + 1;

    /// <summary>The cells two rectangles share; <see langword="null"/> for none.</summary>
    public static Area? Shared(Area a, Area b)
    {
        var (row1, row2) = (Math.Max(a.Row1, b.Row1), Math.Min(a.Row2, b.Row2));
        var (column1, column2) = (Math.Max(a.Column1, b.Column1), Math.Min(a.Column2, b.Column2));
        return row1 > row2 || column1 > column2 ? null : new Area(row1, column1, row2, column2);
    }

    private static (Reference, Reference)? WrittenOnOneSheet(Node left, Node right) =>
        left is ReferenceNode { Reference: { IsThreeD: false, Spilled: false } a } && right is ReferenceNode { Reference: { IsThreeD: false, Spilled: false } b }
            && string.Equals(a.SheetName, b.SheetName, StringComparison.Ordinal) ? (a, b) : null;
}

/// <summary>
/// The range operator between two operands that are not both written as one Reference
/// (<c>A1:INDEX(A:A,5)</c>; ADR-0834): the smallest rectangle that holds both.
/// </summary>
internal sealed class RangeNode(Node left, Node right) : Node
{
    public Node Left { get; } = left;

    public Node Right { get; } = right;

    public override IEnumerable<Node> Children => [Left, Right];

    public override IEnumerable<Reference> References => Children.SelectMany(c => c.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Children.SelectMany(c => c.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Children.SelectMany(c => c.Calls);

    public override int Depth { get; } = Math.Max(left.Depth, right.Depth) + 1;
}

/// <summary>The union operator, in parentheses (<c>(A1:A3,C1:C3)</c>; ADR-0834): several ranges given as one argument.</summary>
internal sealed class UnionNode(IReadOnlyList<Node> parts) : Node
{
    public IReadOnlyList<Node> Parts { get; } = parts;

    public override IEnumerable<Node> Children => Parts;

    public override IEnumerable<Reference> References => Parts.SelectMany(p => p.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Parts.SelectMany(p => p.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Parts.SelectMany(p => p.Calls);

    public override int Depth { get; } = parts.Max(p => p.Depth) + 1;
}

/// <summary>The implicit intersection operator (<c>@A1:A9</c>; ADR-0834): the one cell of a range on the Formula's row or column, or an array's first Value.</summary>
internal sealed class SingleNode(Node operand) : Node
{
    public Node Operand { get; } = operand;

    public override IEnumerable<Node> Children => [Operand];

    public override IEnumerable<Reference> References => Operand.References;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Operand.StructuredReferences;

    public override IEnumerable<FunctionNode> Calls => Operand.Calls;

    public override int Depth { get; } = operand.Depth + 1;
}

internal sealed class FunctionNode(string name, IReadOnlyList<Node> arguments, FunctionDefinition? function) : Node
{
    /// <summary>The name: upper case for a declared function, as typed otherwise.</summary>
    public string Name { get; } = name;

    public IReadOnlyList<Node> Arguments { get; } = arguments;

    public override IEnumerable<Node> Children => Arguments;

    /// <summary>The declared function, or <see langword="null"/> for a name outside the set (<c>#NAME?</c>).</summary>
    public FunctionDefinition? Function { get; } = function;

    /// <summary>
    /// For <c>RAND</c> and <c>RANDBETWEEN</c>: which of the Formula's draws this call is, counted in
    /// the Formula's text from 0 (ADR-0180). Two calls are two draws; one call read twice, as a
    /// <c>LET</c> binding is, is one.
    /// </summary>
    public int Place { get; init; }

    /// <summary>Where a name outside the set stands in the Formula's text, since it may be a Defined Name's (ADR-0832); <see langword="null"/> for a declared function.</summary>
    public int? Position { get; init; }

    public override IEnumerable<Reference> References => Arguments.SelectMany(a => a.References)
        .Concat(FunctionLibrary.CriteriaResultReferences(this));

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Arguments.SelectMany(a => a.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Arguments.SelectMany(a => a.Calls).Prepend(this);

    public override int Depth { get; } = arguments.Select(a => a.Depth).DefaultIfEmpty(0).Max() + 1;
}

internal sealed class ParenthesesNode(Node inner) : Node
{
    public Node Inner { get; } = inner;

    public override IEnumerable<Node> Children => [Inner];

    public override IEnumerable<Reference> References => Inner.References;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Inner.StructuredReferences;

    public override IEnumerable<FunctionNode> Calls => Inner.Calls;

    public override int Depth { get; } = inner.Depth + 1;
}

internal sealed class UnaryNode(char op, Node operand) : Node
{
    public char Operator { get; } = op;

    public Node Operand { get; } = operand;

    public override IEnumerable<Node> Children => [Operand];

    public override IEnumerable<Reference> References => Operand.References;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Operand.StructuredReferences;

    public override IEnumerable<FunctionNode> Calls => Operand.Calls;

    public override int Depth { get; } = operand.Depth + 1;
}

internal sealed class PercentNode(Node operand) : Node
{
    public Node Operand { get; } = operand;

    public override IEnumerable<Node> Children => [Operand];

    public override IEnumerable<Reference> References => Operand.References;

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Operand.StructuredReferences;

    public override IEnumerable<FunctionNode> Calls => Operand.Calls;

    public override int Depth { get; } = operand.Depth + 1;
}

/// <summary>
/// A binary operator. Excel's operators associate to the left, so <c>=1+1+…+1</c> is a chain of
/// these down their left operands, as long as the Formula: a walk over one loops along that chain
/// (<see cref="Spine"/>, <see cref="Operands"/>) and descends only into the right operands, so a
/// chain of thousands of operators, which Excel accepts, never deepens the stack.
/// </summary>
internal sealed class BinaryNode(string op, Node left, Node right) : Node
{
    public string Operator { get; } = op;

    public Node Left { get; } = left;

    public Node Right { get; } = right;

    public override IEnumerable<Node> Children => Operands;

    /// <summary>The left operand stands at this operator's depth: a walk loops along it.</summary>
    public override int Depth { get; } = Math.Max(left.Depth, right.Depth + 1);

    public override IEnumerable<Reference> References => Operands.SelectMany(o => o.References);

    public override IEnumerable<StructuredReferenceNode> StructuredReferences => Operands.SelectMany(o => o.StructuredReferences);

    public override IEnumerable<FunctionNode> Calls => Operands.SelectMany(o => o.Calls);

    /// <summary>
    /// This operator and those down its left operands, innermost (the first applied) first: the
    /// chain <c>1+2-3</c> is the <c>+</c>, then the <c>-</c>. The innermost's left operand is
    /// <see cref="Leftmost"/>.
    /// </summary>
    public IReadOnlyList<BinaryNode> Spine
    {
        get
        {
            var spine = new List<BinaryNode>();
            for (Node node = this; node is BinaryNode binary; node = binary.Left) spine.Add(binary);
            spine.Reverse();
            return spine;
        }
    }

    /// <summary>The first operand of the chain: the left operand of its innermost operator, which is no operator.</summary>
    public Node Leftmost
    {
        get
        {
            Node node = this;
            while (node is BinaryNode binary) node = binary.Left;
            return node;
        }
    }

    /// <summary>The chain's operands in the text's order: <see cref="Leftmost"/>, then each operator's right operand.</summary>
    public IEnumerable<Node> Operands
    {
        get
        {
            var spine = Spine;
            yield return spine[0].Left;
            foreach (var binary in spine) yield return binary.Right;
        }
    }
}
