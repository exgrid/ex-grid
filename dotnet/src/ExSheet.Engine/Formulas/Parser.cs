using System.Runtime.CompilerServices;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// Reads a Formula in Excel's invariant syntax (ADR-0047) into nodes, with Excel's operator
/// precedence, from the loosest binding:
/// comparison (<c>= &lt;&gt; &lt; &gt; &lt;= &gt;=</c>), <c>&amp;</c>, <c>+ -</c>, <c>* /</c>,
/// <c>^</c>, <c>%</c>, then negation — so <c>-2^2</c> is 4 and <c>2^3^2</c> is 64, as in Excel.
/// Anything it cannot read is refused with a <see cref="FormulaSyntaxException"/>, as Excel
/// refuses such a Formula; that includes, as Excel refuses it, a call that gives an argument Excel takes
/// only as a Reference something that can never be one (<see cref="FunctionDefinition.ReferenceOnly"/>).
/// The reference operators (ADR-0834) bind tighter than any of those: <c>:</c> first, then <c>@</c>, then a
/// space, then the union's <c>,</c>, which is read inside parentheses alone. An intersection with a name in it
/// is <c>#NAME?</c> while the name is not defined, whatever the other side is (ADR-0047, second run).
/// A <c>(</c> straight after a <c>LAMBDA</c>, or after a name bound where no declared function has that name, calls it (ADR-0845).
/// </summary>
internal sealed partial class Parser
{
    private readonly string _formula;
    private readonly List<Token> _tokens;
    private int _at;

    /// <summary>The <c>LET</c>s and <c>LAMBDA</c>s being read, the innermost on top: the scopes a name is resolved in (ADR-0181).</summary>
    private readonly Stack<LetScope> _lets = new();

    /// <summary>
    /// The most levels of nested functions a Formula holds, a <c>LET</c> counted as one: 64, Excel's
    /// own limit, past which Excel refuses the Formula on entry ("more levels of nesting than allowed").
    /// </summary>
    internal const int MostNestedFunctions = 64;

    /// <summary>
    /// The deepest Formula the engine reads (<see cref="Node.Depth"/>): parentheses, signs, <c>%</c>,
    /// functions, the right operands of operators and the <c>LET</c> names read, each counted as a
    /// level, while a chain of operators down their left operands (<c>=1+1+…+1</c>) is not, since
    /// every walk loops along it. Deeper, a walk of the Formula could exhaust the stack and end the
    /// process, so the Formula is refused on entry rather than accepted and crash (the spine's first
    /// rule). Sixty-four functions nested with ordinary arguments stay well inside it.
    /// </summary>
    internal const int MostNesting = 256;

    /// <summary>How many parentheses, signs and calls the parser is inside: its own recursion, kept within <see cref="MostNesting"/>.</summary>
    private int _nesting;

    /// <summary>How many calls the parser is inside, kept within <see cref="MostNestedFunctions"/>.</summary>
    private int _functions;

    /// <summary>The Defined Names the Formula is read with (ADR-0832); <see langword="null"/> where it is read by its text alone.</summary>
    private readonly FormulaNames? _names;

    /// <summary>Where each part a reference operator can take stands, from its first character up to its end, recorded where it is asked for.</summary>
    private readonly Dictionary<Node, (int Start, int End)>? _spans;

    private Parser(string formula, List<Token> tokens, FormulaNames? names = null, Dictionary<Node, (int Start, int End)>? spans = null)
    {
        _spans = spans;
        _names = names;
        _formula = formula;
        _tokens = tokens;
    }

    /// <summary>Parses a Formula; <paramref name="formula"/> starts with <c>=</c>.</summary>
    public static Node Parse(string formula) => Parse(formula, out _);

    /// <summary>Parses a Formula, and gives the tokens it was read from.</summary>
    public static Node Parse(string formula, out IReadOnlyList<Token> tokens)
    {
        if (formula.Length == 0 || formula[0] != '=') throw new FormulaSyntaxException(formula, 0, "a Formula begins with '='.");
        var parser = new Parser(formula, Lexer.Tokenize(formula, 1));
        tokens = parser._tokens;
        return parser.ParseWhole();
    }

    /// <summary>Parses a Formula with the Defined Names it reads bound (ADR-0832). One the engine reads on its own is refused here only past <see cref="MostNesting"/>.</summary>
    public static Node Parse(string formula, FormulaNames names) => new Parser(formula, Lexer.Tokenize(formula, 1), names).ParseWhole();

    /// <summary>Parses a Formula, and gives where each of its References, names, calls, ranges, intersections and <c>@</c>s stands.</summary>
    public static Node ParseWithSpans(string formula, out IReadOnlyDictionary<Node, (int Start, int End)> spans)
    {
        var recorded = new Dictionary<Node, (int Start, int End)>(ReferenceEqualityComparer.Instance);
        spans = recorded;
        return new Parser(formula, Lexer.Tokenize(formula, 1), spans: recorded).ParseWhole();
    }

    /// <summary>Records that <paramref name="node"/> stands from the token at <paramref name="from"/> up to the one last read.</summary>
    private Node Spanned(Node node, int from)
    {
        if (_spans is not null) _spans[node] = (_tokens[from].Position, _tokens[_at - 1].Position + _tokens[_at - 1].Length);
        return node;
    }

    /// <summary>How many calls of <c>RAND</c>, <c>RANDBETWEEN</c> and <c>RANDARRAY</c> a Formula's text holds (ADR-0180).</summary>
    public static int CountDraws(string formula)
    {
        if (!formula.Contains("rand", StringComparison.OrdinalIgnoreCase)) return 0;
        var tokens = Lexer.Tokenize(formula, 1);
        return Enumerable.Range(0, tokens.Count - 1).Count(i => IsDrawCall(tokens, i));
    }

    private Node ParseWhole()
    {
        if (Peek.Kind == TokenKind.End) throw new FormulaSyntaxException(_formula, 1, "the Formula is empty.");
        var node = ParseComparison();
        if (Peek.Kind != TokenKind.End) throw Unexpected();
        return Bounded(node, Peek);
    }

    private Token Peek => _tokens[_at];

    /// <summary>
    /// For <c>RAND</c>, <c>RANDBETWEEN</c> and <c>RANDARRAY</c>: how many calls of these stand before this one in the
    /// Formula's text — its place among the Formula's draws (ADR-0180). 0 for any other function.
    /// </summary>
    private int DrawPlace(Token name)
    {
        if (!IsDraw(name.Text)) return 0;
        var place = _names?.FirstPlace ?? 0;
        for (var i = 0; _tokens[i].Position < name.Position; i++)
        {
            if (IsDrawCall(_tokens, i)) place++;
        }
        return place;
    }

    private static bool IsDrawCall(List<Token> tokens, int at) =>
        tokens[at].Kind == TokenKind.Name && IsDraw(tokens[at].Text) && tokens[at + 1] is { Kind: TokenKind.LeftParenthesis, AfterSpace: false };

    private static bool IsDraw(string text) =>
        text.Equals("RAND", StringComparison.OrdinalIgnoreCase) || text.Equals("RANDBETWEEN", StringComparison.OrdinalIgnoreCase)
        || text.Equals("RANDARRAY", StringComparison.OrdinalIgnoreCase);

    private Token Next() => _tokens[_at++];

    private bool PeekOperator(params string[] ops) => Peek.Kind == TokenKind.Operator && Array.IndexOf(ops, Peek.Text) >= 0;

    private FormulaSyntaxException Unexpected() =>
        Peek.Kind == TokenKind.End
            ? new FormulaSyntaxException(_formula, Peek.Position, "the Formula ends too early.")
            : new FormulaSyntaxException(_formula, Peek.Position, $"'{Peek.Text}' is not expected here.");

    /// <summary>
    /// An expression: operands joined by binary operators, read with a stack of operators rather than a
    /// method for each level of precedence, so that a level of parentheses or a call costs the parser
    /// few frames of its own (<see cref="MostNesting"/>). An operator applies every operator before it
    /// that binds at least as tightly, which makes each associate to the left, as in Excel.
    /// </summary>
    private Node ParseComparison()
    {
        var operands = new List<Node> { ParseUnary() };
        var operators = new List<Token>();
        while (Peek.Kind == TokenKind.Operator && Precedence(Peek.Text) is var precedence and > 0)
        {
            while (operators.Count > 0 && Precedence(operators[^1].Text) >= precedence) Apply();
            operators.Add(Next());
            operands.Add(ParseUnary());
        }
        while (operators.Count > 0) Apply();
        return operands[0];

        void Apply()
        {
            var op = operators[^1];
            operators.RemoveAt(operators.Count - 1);
            var right = operands[^1];
            operands.RemoveAt(operands.Count - 1);
            operands[^1] = Bounded(new BinaryNode(op.Text, operands[^1], right), op);
        }
    }

    /// <summary>
    /// How tightly a binary operator binds, from the loosest: comparison, <c>&amp;</c>, <c>+ -</c>,
    /// <c>* /</c>, <c>^</c>; 0 for a token that is no binary operator (<c>%</c>). Every one associates
    /// to the left, <c>^</c> too: <c>2^3^2</c> is <c>(2^3)^2</c>, as in Excel.
    /// </summary>
    private static int Precedence(string op) => op switch
    {
        "=" or "<>" or "<" or ">" or "<=" or ">=" => 1,
        "&" => 2,
        "+" or "-" => 3,
        "*" or "/" => 4,
        "^" => 5,
        _ => 0,
    };

    /// <summary>
    /// An operand: signs, then an intersection or a primary, then any <c>%</c>. Negation binds tighter
    /// than <c>^</c> in Excel, and <c>%</c> tighter than negation. A run of signs is read in a loop,
    /// not by recursion.
    /// </summary>
    private Node ParseUnary()
    {
        var signs = new List<Token>();
        while (PeekOperator("-", "+"))
        {
            signs.Add(Next());
            Enter(signs[^1]);
        }
        var node = ParseIntersection();
        while (PeekOperator("%")) node = Bounded(new PercentNode(node), Next());
        for (var i = signs.Count - 1; i >= 0; i--)
        {
            node = Bounded(new UnaryNode(signs[i].Text[0], node), signs[i]);
            _nesting--;
        }
        return node;
    }

    /// <summary>
    /// The intersection operator, whitespace between two References, names, structured references or calls that give a
    /// Reference, which binds tighter than <c>%</c> and negation in Excel (ADR-0834).
    /// </summary>
    private Node ParseIntersection()
    {
        var from = _at;
        var node = ParseSingle();
        while (ReferenceLike(node) && Peek.AfterSpace && IsIntersectionOperand(_at))
        {
            var at = Peek;
            node = Spanned(Bounded(new IntersectionNode(node, ParseSingle()), at), from);
        }
        return node;
    }

    /// <summary>Whether the token at <paramref name="index"/> starts what an intersection takes: a Reference, a structured one, a name, or a call that gives a Reference.</summary>
    private bool IsIntersectionOperand(int index)
    {
        var token = _tokens[index];
        if (token.Kind is TokenKind.Reference or TokenKind.StructuredReference) return true;
        if (token.Kind != TokenKind.Name) return false;
        if (_tokens[index + 1] is { Kind: TokenKind.LeftParenthesis, AfterSpace: false }) return FunctionLibrary.Find(token.Text) is { ReturnsReference: true };
        return !token.Text.Equals("TRUE", StringComparison.OrdinalIgnoreCase) && !token.Text.Equals("FALSE", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary><c>@</c>, which takes one Value of what follows it (ADR-0834), then a range.</summary>
    private Node ParseSingle()
    {
        if (!PeekOperator("@")) return ParseRange();
        var from = _at;
        var at = Next();
        Enter(at);
        var node = Spanned(Bounded(new SingleNode(ParseRange()), at), from);
        _nesting--;
        return node;
    }

    /// <summary>A primary, or the range from one to another where the lexer read no Reference whole: <c>A1:INDEX(A:A,5)</c> (ADR-0834).</summary>
    private Node ParseRange()
    {
        var from = _at;
        var node = Spanned(ParsePrimary(), from);
        while (ReferenceLike(node) && PeekOperator(":"))
        {
            var at = Next();
            var start = Peek;
            var right = ParsePrimary();
            if (!ReferenceLike(right)) throw new FormulaSyntaxException(_formula, start.Position, "a range ends at a Reference.");
            node = Spanned(Bounded(new RangeNode(node, right), at), from);
        }
        return node;
    }

    /// <summary>What stands in parentheses: an expression, or the union of several References (ADR-0834).</summary>
    private Node ParseUnion()
    {
        var at = Peek;
        var parts = new List<Node> { ParseComparison() };
        while (Peek.Kind == TokenKind.Comma)
        {
            if (!ReferenceLike(parts[^1])) throw Unexpected();
            Next();
            var start = Peek;
            var part = ParseComparison();
            if (!ReferenceLike(part)) throw new FormulaSyntaxException(_formula, start.Position, "a union holds only References.");
            parts.Add(part);
        }
        return parts.Count == 1 ? parts[0] : Bounded(new UnionNode(parts), at);
    }

    /// <summary>Whether a node can give a Reference, for the reference operators (ADR-0834): what a cell deleted leaves, <c>#REF!</c>, too.</summary>
    private static bool ReferenceLike(Node node) => node switch
    {
        ReferenceNode or StructuredReferenceNode or NameNode or IntersectionNode or RangeNode or UnionNode or SingleNode or LetNode or InvokeNode => true,
        ErrorNode e => e.Error == ErrorValue.Ref,
        ParenthesesNode p => ReferenceLike(p.Inner),
        FunctionNode f => f.Function is { ReturnsReference: true },
        _ => false,
    };

    /// <summary>A primary, and every call written straight after it: <c>LAMBDA(x,x+1)(2)</c> (ADR-0845).</summary>
    private Node ParsePrimary()
    {
        var node = ParseOperand();
        while (Peek is { Kind: TokenKind.LeftParenthesis, AfterSpace: false } && CanBeCalled(node))
        {
            var at = Peek;
            EnterFunction(at);
            node = Bounded(new InvokeNode(node, ArgumentList()), at);
            _functions--;
            _nesting--;
        }
        return node;
    }

    private Node ParseOperand()
    {
        var token = Peek;
        switch (token.Kind)
        {
            case TokenKind.Number:
                Next();
                return new NumberNode(token.Number);
            case TokenKind.Text:
                Next();
                return new TextNode(token.Text);
            case TokenKind.Error:
                Next();
                return new ErrorNode(token.Error);
            case TokenKind.Array:
                Next();
                return new ArrayNode(token.Array!);
            case TokenKind.Reference:
                Next();
                return new ReferenceNode(token.Reference!);
            case TokenKind.StructuredReference:
                Next();
                return _names?.Table(token.Structured!) ?? new StructuredReferenceNode(token.Structured!);
            case TokenKind.LeftParenthesis:
                Enter(Next());
                var inner = ParseUnion();
                if (Peek.Kind != TokenKind.RightParenthesis) throw Unexpected();
                _nesting--;
                return Bounded(new ParenthesesNode(inner), Next());
            case TokenKind.Name:
                Next();
                if (token.SheetName is { } sheet) return Bounded(new NameNode(token.Text, token.Position, _names?.Resolve(token.Text, sheet, false), sheet), token);
                if (Peek.Kind == TokenKind.LeftParenthesis && !Peek.AfterSpace) return ParseCall(token);
                if (token.Text.Equals("TRUE", StringComparison.OrdinalIgnoreCase)) return new BooleanNode(true);
                if (token.Text.Equals("FALSE", StringComparison.OrdinalIgnoreCase)) return new BooleanNode(false);
                return Bounded(new NameNode(token.Text, token.Position, Resolve(token.Text) ?? _names?.Resolve(token.Text, null, false)), token);
            default:
                throw Unexpected();
        }
    }

    private Node ParseCall(Token name)
    {
        var function = FunctionLibrary.Find(name.Text);
        var binding = function is null ? Resolve(name.Text) ?? _names?.Resolve(name.Text, null, true) : null;
        EnterFunction(name);
        Node call = binding is not null ? new InvokeNode(new NameNode(name.Text, name.Position, binding), ArgumentList())
            : function?.Name == "LET" ? ParseLet(name)
            : function?.Name == "LAMBDA" ? ParseLambda(name)
            : ParseCall(name, function);
        _functions--;
        _nesting--;
        return Bounded(call, name);
    }

    /// <summary>
    /// Goes one level deeper into parentheses, a sign or a call, refusing the Formula once that is
    /// deeper than <see cref="MostNesting"/>: the parser's own recursion stays bounded.
    /// </summary>
    private void Enter(Token at)
    {
        if (++_nesting > MostNesting) throw TooDeep(at.Position);
        // A host whose thread has too little stack for this Formula refuses it, never crashes on it.
        if (!RuntimeHelpers.TryEnsureSufficientExecutionStack())
        {
            throw new FormulaSyntaxException(_formula, at.Position,
                "the stack of the thread reading it cannot hold a Formula nested this deep; ExSheet refuses it rather than stop.") { IsBeyondLimit = true };
        }
    }

    /// <summary>Goes into a call's arguments, refusing a 65th level of nested functions as Excel does (<see cref="MostNestedFunctions"/>).</summary>
    private void EnterFunction(Token name)
    {
        if (_functions + 1 > MostNestedFunctions)
        {
            throw new FormulaSyntaxException(_formula, name.Position,
                $"functions are nested more than {MostNestedFunctions} levels deep; Excel refuses such a Formula too.") { IsBeyondLimit = true };
        }
        _functions++;
        Enter(name);
    }

    /// <summary>The node, or a refusal when it is deeper than <see cref="MostNesting"/> (<see cref="Node.Depth"/>).</summary>
    private T Bounded<T>(T node, Token at) where T : Node =>
        node.Depth > MostNesting ? throw TooDeep(at.Position) : node;

    private FormulaSyntaxException TooDeep(int position) =>
        new(_formula, position,
            $"the Formula is nested more than {MostNesting} levels deep (parentheses, signs, functions, and operators within operators); ExSheet cannot compute one so deep.") { IsBeyondLimit = true };

    /// <summary>The arguments of a call, from its <c>(</c> to its <c>)</c>: none for <c>()</c>.</summary>
    private List<Node> ArgumentList()
    {
        Next(); // (
        var arguments = new List<Node>();
        if (Peek.Kind == TokenKind.RightParenthesis)
        {
            Next();
            return arguments;
        }
        while (true)
        {
            arguments.Add(ArgumentOrMissing());
            if (Peek.Kind is not (TokenKind.Comma or TokenKind.RightParenthesis)) throw Unexpected();
            if (Next().Kind == TokenKind.RightParenthesis) return arguments;
        }
    }

    private Node ArgumentOrMissing() => Peek.Kind is TokenKind.Comma or TokenKind.RightParenthesis ? MissingNode.Instance : ParseComparison();

    private FunctionNode ParseCall(Token name, FunctionDefinition? function)
    {
        var arguments = ArgumentList();
        if (function is null) return new FunctionNode(name.Text, arguments, null) { Position = name.Position };
        // Excel refuses a call with too few or too many arguments when the Formula is entered.
        if (arguments.Count < function.MinimumArguments)
        {
            throw new FormulaSyntaxException(_formula, name.Position, $"{function.Name} takes at least {function.MinimumArguments} argument(s).");
        }
        if (arguments.Count > function.MaximumArguments)
        {
            throw new FormulaSyntaxException(_formula, name.Position, $"{function.Name} takes at most {function.MaximumArguments} argument(s).");
        }
        if (function.InPairs && (arguments.Count - function.PairOffset) % 2 != 0)
        {
            throw new FormulaSyntaxException(_formula, name.Position, $"{function.Name} takes its arguments in pairs.");
        }
        if (function.ReferenceOnly is var (first, last))
        {
            for (var i = first; i <= last && i < arguments.Count; i++)
            {
                if (NeverAReference(arguments[i]))
                {
                    throw new FormulaSyntaxException(_formula, name.Position, $"{function.Name} takes only a Reference as its argument {i + 1}.");
                }
            }
        }
        return new FunctionNode(function.Name, arguments, function) { Place = DrawPlace(name) };
    }

    /// <summary>
    /// Whether an argument can never be a Reference, as Excel tells one when a Formula is entered
    /// (<see cref="FunctionDefinition.ReferenceOnly"/>): a number, a text or a boolean, an operator's
    /// result (but parentheses around a Reference), or a call of a declared function that never gives
    /// one, such as <c>SEQUENCE</c>. A Reference, a structured reference, a name (a <c>LET</c>'s may
    /// stand for a range), an Error Value (where a deletion left <c>#REF!</c>), an argument left empty,
    /// a <c>LET</c>, and a call of a function that can give a Reference (<c>INDIRECT</c>,
    /// <c>OFFSET</c>, <c>INDEX</c>, <c>CHOOSE</c>, <c>IF</c> and their kin) or of a name outside the
    /// declared set are taken, and judged when they are computed.
    /// </summary>
    private static bool NeverAReference(Node argument) => argument switch
    {
        NumberNode or TextNode or BooleanNode or ArrayNode => true,
        BinaryNode or UnaryNode or PercentNode => true,
        ParenthesesNode parentheses => NeverAReference(parentheses.Inner),
        FunctionNode { Function: { } declared } => !declared.ReturnsReference,
        _ => false,
    };
}
