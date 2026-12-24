using System.Globalization;
using System.Runtime.CompilerServices;

namespace ExSheet.Engine.Formulas;

/// <summary>What the evaluator reads cells through: the Values of one recalculation, blank as <see langword="null"/>.</summary>
internal interface ICellReader
{
    Value? Read(CellAddress address);

    /// <summary>The addresses inside <paramref name="area"/> that are not blank, in row-major order.</summary>
    IEnumerable<CellAddress> NonBlankIn(Area area);

    /// <summary>Whether the Sheet hides <paramref name="row"/> (ADR-0731), which SUBTOTAL 101 to 111 and AGGREGATE's options 1, 3, 5 and 7 pass over.</summary>
    bool IsRowHidden(int row);

    /// <summary>Whether the Sheet's AutoFilter leaves <paramref name="row"/> out (ADR-0733), which SUBTOTAL, every function number, and AGGREGATE's options 1, 3, 5 and 7 pass over.</summary>
    bool IsRowFiltered(int row);

    /// <summary>
    /// A Linked Table's column (ADR-0049): the column's Values, or <c>#NAME?</c> for a table never
    /// declared, <c>#REF!</c> for a column it does not have, and <c>#GETTING_DATA</c> before its
    /// first snapshot.
    /// </summary>
    Operand TableColumn(string table, string column);

    /// <summary>Whether a Linked Table of this name is declared, the name read without regard to case (ADR-0049).</summary>
    bool IsLinkedTable(string name);

    /// <summary>What a structured reference in text reads of a Sheet Table (ADR-0833), and on which Sheet; <see langword="null"/> where no Sheet Table has its name.</summary>
    (string Sheet, SheetTables.Cells Cells)? SheetTableCells(StructuredReference reference);

    /// <summary>The Sheet Day <c>TODAY</c> answers (ADR-0121), or <see langword="null"/> while it is not known.</summary>
    DateOnly? Today { get; }

    /// <summary>The moment <c>NOW</c> answers, in the Sheet's zone, read once for the recalculation (ADR-0124); <see langword="null"/> while it is not known.</summary>
    DateTime? Now { get; }

    /// <summary>
    /// The cells of the Sheet a Reference's qualifier names, as this recalculation reads them: this
    /// Sheet's for no qualifier, another Sheet's of the Workbook for its name, without regard to case;
    /// <see langword="null"/> for a name no Sheet of the Workbook has, which is <c>#REF!</c> (ADR-0331).
    /// </summary>
    ICellReader? Resolve(string? sheetName);

    /// <summary>
    /// The cells of every Sheet a 3D Reference spans (ADR-0331 §7): the Sheets from the one named
    /// <paramref name="first"/> to the one named <paramref name="last"/>, both included, in tab order,
    /// the names read without regard to case; <see langword="null"/> when the Workbook has no Sheet of
    /// one of the names, which is <c>#NAME?</c>, as Excel's.
    /// </summary>
    IReadOnlyList<ICellReader>? ResolveSpan(string first, string last);

    /// <summary>
    /// The draw of the <c>RAND</c>, <c>RANDBETWEEN</c> or <c>RANDARRAY</c> call at <paramref name="place"/> in the
    /// Formula of <paramref name="cell"/> (ADR-0180), from the Sheet Seed and the count of changes;
    /// <see langword="null"/> while the Sheet has no seed.
    /// </summary>
    ulong? Draw(CellAddress cell, int place);

    /// <summary>
    /// <c>A1#</c> (ADR-0125): the array the Anchor at <paramref name="anchor"/> spills, as this
    /// recalculation leaves it; <c>#REF!</c> when it does not spill.
    /// </summary>
    Operand Spill(CellAddress anchor);

    /// <summary>
    /// The Formula whose result a cell shows: its own, or for a cell of a Spill Range its Anchor's
    /// (ADR-0125); <see langword="null"/> for a constant or a blank. What <c>SUBTOTAL</c> and
    /// <c>AGGREGATE</c> read to tell a nested call (ADR-0047, 2026-10-10).
    /// </summary>
    Node? FormulaAt(CellAddress address);

    /// <summary>
    /// The text of the Formula a cell itself holds, <c>=</c> included: what FORMULATEXT answers
    /// (ADR-0840); <see langword="null"/> for any other cell, one of a Spill Range that is not its
    /// Anchor included.
    /// </summary>
    string? OwnFormulaAt(CellAddress address);

    /// <summary>The Custom Function of that name the application declared, without regard to case (ADR-0843); <see langword="null"/> for none.</summary>
    DeclaredCustomFunction? CustomFunction(string name);

    /// <summary>Calls the application's code, during which the Workbook takes no change, and hands back what it answered or threw.</summary>
    bool TryRunCustom(DeclaredCustomFunction custom, CustomFunctionCall call, out CustomFunctionResult answer, out Exception? thrown);

    /// <summary>Keeps what a Custom Function threw in the Formula of <paramref name="cell"/>, for the application to be told (<see cref="Workbook.TakeFunctionFailures"/>).</summary>
    void CustomFailed(DeclaredCustomFunction custom, CellAddress? cell, Exception error);

    /// <summary>Makes the Formula being evaluated wait, <c>#GETTING_DATA</c> whatever the rest of it makes of that, as one that reads a waiting cell does.</summary>
    void Waits();
}

/// <summary>
/// Evaluates a parsed Formula to a Value, as Excel does: IEEE doubles, a blank read as 0, Error
/// Values carried through, left to right (ADR-0047).
/// </summary>
internal sealed class Evaluator(ICellReader cells, CultureInfo culture)
{
    public CultureInfo Culture { get; } = culture;

    public ICellReader Cells { get; } = cells;

    /// <summary>The cell whose Formula is being evaluated, which <c>ROW()</c> and <c>COLUMN()</c> read; null for a Formula evaluated in no cell.</summary>
    public CellAddress? Self { get; set; }

    /// <summary>
    /// How far every relative Reference is read from where it is written, wrapping at the Sheet's edges: a Conditional
    /// Format's Formula is written for one cell and judged for every cell it covers (ADR-0770).
    /// </summary>
    public (int Rows, int Columns) Offset { get; set; }

    /// <summary>
    /// A Formula's result. It is never blank: a Formula that reads an empty cell shows 0. When the
    /// Formula's last operation is an addition or a subtraction whose result nearly cancels, the
    /// result is 0, as Excel's is (<see cref="Arithmetic.FinalAdd"/>). Parentheses around it make
    /// it no longer the last: Excel was observed to leave <c>=(0.1+0.2-0.3)</c> at 5.55E-17
    /// (ADR-0047, second run).
    /// </summary>
    public Value Evaluate(Node node) => ScalarOf(EvaluateResult(node)) ?? Value.FromNumber(0);

    /// <summary>
    /// A Formula's result as it spills (ADR-0125): a range or an array of more than one Value is
    /// returned as it is, for the Sheet to spill; anything else is one Value, never blank, with the
    /// final addition's rule applied as in <see cref="Evaluate"/>. A Formula a call or an operator
    /// refused (<see cref="Refuse"/>) is the refusal, <c>#VALUE!</c>, whatever the rest of it made of it
    /// (<see cref="Value.Refusal"/>).
    /// </summary>
    public Operand EvaluateResult(Node node)
    {
        var (outerCalls, outerCall) = (_lambdaCalls, _lambdaCall);
        (_lambdaCalls, _lambdaCall) = (0, 0);
        // A Formula computed on demand while another is evaluated has its own refusal; the outer
        // Formula's is put back after it.
        var outerRefusal = _refusal;
        _refusal = null;
        try
        {
            var result = Result(node);
            return _refusal is { } refusal ? Formulas.Operand.Of(refusal) : result;
        }
        finally
        {
            _refusal = outerRefusal;
            (_lambdaCalls, _lambdaCall) = (outerCalls, outerCall);
        }
    }

    /// <summary>
    /// The refusal of the Formula being evaluated, or <see langword="null"/>: <see cref="Value.Refusal"/> once a
    /// function or an operator has refused it (<see cref="Refuse"/>), else <see cref="Value.RefusedName"/> once it
    /// has called a function Excel has and ExSheet does not declare, or named a Linked Table bare
    /// (<see cref="RefuseName"/>).
    /// </summary>
    private Value? _refusal;

    /// <summary>
    /// Refuses the Formula being evaluated: its result is the refusal, <c>#VALUE!</c>
    /// (<see cref="Value.Refusal"/>), whatever the functions and operators around it make of the
    /// Error Value returned here, so <c>IFERROR</c> cannot catch it, <c>ISBLANK</c> cannot read it as
    /// not blank and <c>COUNTA</c> cannot count it as one Value, as a Formula that meets <c>#CIRC!</c> is
    /// <c>#CIRC!</c> (ADR-0047). The cell's Value carries the refusal on: a Formula that reads it is
    /// refused in turn, whatever it does with it (2026-10-12, decided with the user: a refusal is never
    /// caught, anywhere). Every function and operator refuses so, and never with a plain <c>#VALUE!</c>,
    /// where the readings of its evaluation part or no run has settled the answer: where it is given an
    /// array and wants one Value, and is not applied to each Value of it (ADR-0836); where it would read a kept blank, and no run has
    /// settled how (ADR-0125, <see cref="FunctionCall.Operand"/>); and at every argument value "admitted
    /// with some argument values refused" keeps out (ADR-0047). A <c>#VALUE!</c> that is Excel's own
    /// answer, such as <c>=1+"a"</c>'s, is an Error Value like any other.
    /// </summary>
    public Operand Refuse()
    {
        _refusal = Value.Refusal;
        return Formulas.Operand.Of(Value.Refusal);
    }

    /// <summary>
    /// Refuses the Formula being evaluated with <c>#NAME?</c> (<see cref="Value.RefusedName"/>): a call of a
    /// function Excel has and ExSheet does not declare (<see cref="ExcelFunctionNames"/>), or a declared Linked
    /// Table's bare name, which Excel reads as the table's data (TABLE-024). The cell shows the <c>#NAME?</c> it
    /// showed before, but no Formula catches it, in its own cell or in any cell that reads it (2026-10-13,
    /// decided with the user): Excel answers these, and an ordinary <c>#NAME?</c> that <c>IFERROR</c> caught
    /// would answer otherwise. A refusal by <see cref="Refuse"/> in the same Formula comes before it.
    /// </summary>
    public Operand RefuseName()
    {
        _refusal ??= Value.RefusedName;
        return Formulas.Operand.Of(Value.RefusedName);
    }

    /// <summary>
    /// <see cref="Refuse"/>, for a function that answers with a Value: the Formula is refused, and the
    /// refusal is returned to stand where the Value would.
    /// </summary>
    public Value Refused()
    {
        _refusal = Value.Refusal;
        return Value.Refusal;
    }

    private Operand Result(Node node)
    {
        // The names a Formula reads stand around it: its last operation is still its own (ADR-0832).
        if (node is LetNode { DefinesNames: true } names) return Let(names, Result);
        if (node is BinaryNode { Operator: "+" or "-" } final)
        {
            var left = Operand(final.Left);
            var right = Operand(final.Right);
            if (IsMulti(left) || IsMulti(right)) return Elementwise(final.Operator, left, right);
            return Formulas.Operand.Of(BinaryValues(final.Operator, ScalarOf(left), ScalarOf(right), finalOperation: true));
        }
        var result = Operand(node);
        // One Value in braces is that Value.
        if (IsMulti(result) && !(result.Kind == OperandKind.Array && result.Array!.IsSingle)) return result;
        // A LAMBDA in a cell that does not call it, as its page says (ADR-0845).
        if (result.Kind == OperandKind.Lambda) return Formulas.Operand.Of(ErrorValue.Calc);
        return Formulas.Operand.Of(ScalarOf(result) ?? Value.FromNumber(0));
    }

    /// <summary>Whether an operand holds more than one Value: a range of several cells, a Linked Table's column of several, or an array.</summary>
    internal static bool IsMulti(Operand operand) => operand.Kind switch
    {
        OperandKind.Area => !operand.Area.IsSingleCell,
        OperandKind.Column => operand.Column!.Count != 1,
        OperandKind.Array => true,
        _ => false,
    };

    /// <summary>An operand read whole, as an array: a range's cells, a Linked Table's column, or one Value.</summary>
    public ValueArray ToArray(Operand operand)
    {
        switch (operand.Kind)
        {
            case OperandKind.Array:
                return operand.Array!;
            case OperandKind.Area:
                var area = operand.Area;
                if ((long)area.Rows * area.Columns > ValueArray.MostCells) return ValueArray.Single(Value.FromError(ErrorValue.Num));
                var array = new ValueArray(area.Rows, area.Columns);
                var cells = operand.Cells!;
                foreach (var address in cells.NonBlankIn(area)) array[address.Row - area.Row1, address.Column - area.Column1] = cells.Read(address);
                return array;
            case OperandKind.Column:
                var column = operand.Column!;
                if (column.Count == 0) return ValueArray.Single(Value.FromError(ErrorValue.Value));
                var values = new ValueArray(column.Count, 1);
                for (var i = 0; i < column.Count; i++) values[i, 0] = column[i];
                return values;
            default:
                return ValueArray.Single(ScalarOf(operand));
        }
    }

    /// <summary>An operator applied element by element, the two arrays broadcast as Excel broadcasts them (ADR-0125).</summary>
    private Operand Elementwise(string op, Operand leftOperand, Operand rightOperand)
    {
        var left = ToArray(leftOperand);
        var right = ToArray(rightOperand);
        var rows = left.Rows == 1 ? right.Rows : right.Rows == 1 ? left.Rows : Math.Max(left.Rows, right.Rows);
        var columns = left.Columns == 1 ? right.Columns : right.Columns == 1 ? left.Columns : Math.Max(left.Columns, right.Columns);
        if ((long)rows * columns > ValueArray.MostCells) return Formulas.Operand.Of(ErrorValue.Num);
        var result = new ValueArray(rows, columns);
        for (var r = 0; r < rows; r++)
        {
            for (var c = 0; c < columns; c++) result[r, c] = BinaryValues(op, left.Broadcast(r, c), right.Broadcast(r, c), finalOperation: false);
        }
        return Formulas.Operand.Of(result);
    }

    /// <summary>A function of one Value applied to each Value of an operand that holds several.</summary>
    private Operand Map(Operand operand, Func<Value?, Value> each)
    {
        if (!IsMulti(operand)) return Formulas.Operand.Of(each(ScalarOf(operand)));
        var source = ToArray(operand);
        var result = new ValueArray(source.Rows, source.Columns);
        for (var r = 0; r < source.Rows; r++)
        {
            for (var c = 0; c < source.Columns; c++) result[r, c] = each(source[r, c]);
        }
        return Formulas.Operand.Of(result);
    }

    /// <summary>
    /// What a node evaluates to. Operators, parentheses and the <c>LET</c> names read are computed in a
    /// loop with a stack of their own (<see cref="Operator"/>), so the evaluator's recursion goes only
    /// through calls and <c>LET</c>s, which the parser bounds (<see cref="Parser.MostNestedFunctions"/>,
    /// <see cref="Parser.MostNesting"/>); each frame of it is kept small.
    /// </summary>
    public Operand Operand(Node node) => node switch
    {
        BinaryNode or ParenthesesNode or UnaryNode or PercentNode or NameNode { Binding: not null } => Operator(node),
        LetNode or FunctionNode or InvokeNode => Deeper(node),
        LambdaNode l => Formulas.Operand.Of(new Lambda(l, new Dictionary<LetBinding, BindingSlot>(_bindings))),
        _ => Leaf(node),
    };

    /// <summary>
    /// A call. Should the stack run short all the same — a host whose threads have little of it, or
    /// cells computed on demand through <c>INDIRECT</c>, each from the one before — the Formula is
    /// refused (<see cref="Refuse"/>) rather than the process ended: said it cannot be done, never
    /// crashed on. Within the parser's bounds, on a thread of 1 MB, it never runs short.
    /// </summary>
    private Operand Call(FunctionNode f) =>
        !RuntimeHelpers.TryEnsureSufficientExecutionStack() ? Refuse()
        : f.Function is null && Cells.CustomFunction(f.Name) is { } custom ? FunctionLibrary.CallCustom(new FunctionCall(this, f.Arguments) { ThreeD = UnaskedThreeD }, custom)
        : f.Function is null ? ExcelFunctionNames.Undeclared(f.Name) ? RefuseName() : Formulas.Operand.Of(ErrorValue.Name)
        : SpanWhereOneSheetIsAsked(f) ? Formulas.Operand.Of(ErrorValue.Value)
        : MayBeApplied(f, f.Function) ? Applied(f, f.Function)
        : f.Function.Invoke(new FunctionCall(this, f.Arguments) { Place = f.Place, ThreeD = f.Function.ThreeD });

    /// <summary>Excel has no Custom Function of ExSheet's to say what a 3D Reference is to it: the Formula is refused (ADR-0843).</summary>
    private static ThreeDArgument UnaskedThreeD(int index, int count) => ThreeDArgument.Unasked;

    /// <summary>Whether an argument that wants one Value may hold several, by the call's text. Only such a one is computed before the function asks for it.</summary>
    private static bool MayBeApplied(FunctionNode f, FunctionDefinition function)
    {
        for (var i = 0; i < f.Arguments.Count; i++)
        {
            if (Lifting.LiftedAs(function, i, f.Arguments.Count) is Lifted.Each or Lifted.EachOfArray && !Lifting.IsSurelyOne(f.Arguments[i])) return true;
        }
        return false;
    }

    /// <summary>
    /// A call that may be given an array where it wants one Value (ADR-0836). Given one, the function is applied to each Value, the
    /// arrays paired as an operator pairs them, and its answers are an array. An element is an ordinary call: a range's Value is
    /// given as its cell, so a blank or a number in it is read as it would be alone. An empty cell handed on is 0 in the array, as in
    /// Excel's <c>MIN(IF(…))</c>. Refused where an element would itself be several Values, which Excel's arrays do not hold either.
    /// </summary>
    private Operand Applied(FunctionNode f, FunctionDefinition function)
    {
        var count = f.Arguments.Count;
        var arguments = new CallArguments(this, f.Arguments);
        var isOver = false;
        for (var i = 0; i < count && !isOver; i++)
        {
            var lifted = Lifting.LiftedAs(function, i, count);
            if (lifted is not (Lifted.Each or Lifted.EachOfArray) || Lifting.IsSurelyOne(f.Arguments[i])) continue;
            var given = arguments.Compute(i);
            isOver = HoldsSeveral(given) && (lifted == Lifted.Each || given is { Kind: OperandKind.Array, IsSpillRange: false });
        }
        if (!isOver) return function.Invoke(new FunctionCall(this, f.Arguments) { Place = f.Place, ThreeD = function.ThreeD, Computed = arguments.Read });

        var shape = (Rows: 1, Columns: 1);
        var over = new Operand?[count];
        for (var i = 0; i < count; i++)
        {
            var lifted = Lifting.LiftedAs(function, i, count);
            if (lifted == Lifted.Whole) continue;
            var given = arguments.Read(i);
            // Not computed for one element and left for another: a refusal in it is the Formula's.
            if (_refusal is { } refusal) return Formulas.Operand.Of(refusal);
            if (lifted == Lifted.EachOfArray && (given.Kind == OperandKind.Area || given.IsSpillRange)) continue;
            if (!HoldsSeveral(given)) continue;
            if (KnownShape.Paired(shape, ExtentOf(given)) is not { } both) return Formulas.Operand.Of(ErrorValue.Num);
            shape = both;
            over[i] = given;
        }
        var result = new ValueArray(shape.Rows, shape.Columns);
        for (var r = 0; r < shape.Rows; r++)
        {
            for (var c = 0; c < shape.Columns; c++)
            {
                var (row, column) = (r, c);
                var answer = function.Invoke(new FunctionCall(this, f.Arguments)
                {
                    Place = f.Place,
                    ThreeD = function.ThreeD,
                    Computed = i => over[i] is { } given ? ElementOf(given, row, column) : arguments.Read(i),
                });
                if (HoldsSeveral(answer) || answer.KeptBlank) return Refuse();
                var value = ScalarOf(answer);
                if (_refusal is { } refusal) return Formulas.Operand.Of(refusal);
                result[r, c] = value ?? Value.FromNumber(0);
            }
        }
        return Formulas.Operand.Of(result);
    }

    /// <summary>
    /// The arguments of one call, each computed at most once, for every element the call is applied to (ADR-0836). The refusal
    /// computing one was is the Formula's only once it is read.
    /// </summary>
    private sealed class CallArguments(Evaluator evaluator, IReadOnlyList<Node> nodes)
    {
        private readonly (Operand Operand, Value? Refusal)?[] _computed = new (Operand, Value?)?[nodes.Count];

        /// <summary>Argument <paramref name="index"/>, computed and not yet read.</summary>
        public Operand Compute(int index) => Computed(index).Operand;

        public Operand Read(int index)
        {
            var (operand, refusal) = Computed(index);
            if (refusal == Value.Refusal) evaluator._refusal = refusal;
            else evaluator._refusal ??= refusal;
            return operand;
        }

        private (Operand Operand, Value? Refusal) Computed(int index)
        {
            if (_computed[index] is { } known) return known;
            var before = evaluator._refusal;
            evaluator._refusal = null;
            try
            {
                var operand = evaluator.Operand(nodes[index]);
                var computed = (operand, evaluator._refusal);
                _computed[index] = computed;
                return computed;
            }
            finally
            {
                evaluator._refusal = before;
            }
        }
    }

    /// <summary>Whether an operand is more than one Value, or a Spill Range, whatever its size; one Value in braces is that Value.</summary>
    private static bool HoldsSeveral(Operand operand) => IsMulti(operand) && (operand.Kind != OperandKind.Array || operand.IsSpillRange || !operand.Array!.IsSingle);

    private static (int Rows, int Columns) ExtentOf(Operand operand) => operand.Kind switch
    {
        OperandKind.Area => (operand.Area.Rows, operand.Area.Columns),
        OperandKind.Column => (Math.Max(1, operand.Column!.Count), 1),
        OperandKind.Array => (operand.Array!.Rows, operand.Array.Columns),
        _ => throw new InvalidOperationException($"A {operand.Kind} holds no elements."),
    };

    /// <summary>The element of what a call is applied over, paired as <see cref="ValueArray.Broadcast"/> pairs: a range's is its cell.</summary>
    private static Operand ElementOf(Operand operand, int row, int column)
    {
        switch (operand.Kind)
        {
            case OperandKind.Area:
                var area = operand.Area;
                var r = area.Rows == 1 ? 0 : row;
                var c = area.Columns == 1 ? 0 : column;
                if (r >= area.Rows || c >= area.Columns) return Formulas.Operand.Of(ErrorValue.NA);
                return Formulas.Operand.Of(new Area(area.Row1 + r, area.Column1 + c, area.Row1 + r, area.Column1 + c), operand.Cells!);
            case OperandKind.Column:
                var values = operand.Column!;
                // A column of no rows is #VALUE!, as an operator reads it.
                if (values.Count == 0) return Formulas.Operand.Of(ErrorValue.Value);
                var at = values.Count == 1 ? 0 : row;
                return at >= values.Count ? Formulas.Operand.Of(ErrorValue.NA) : OfOne(values[at]);
            case OperandKind.Array:
                var one = OfOne(operand.Array!.Broadcast(row, column));
                return operand.KeptBlank ? one.WithKeptBlank() : one;
            default:
                throw new InvalidOperationException($"A {operand.Kind} holds no elements.");
        }

        static Operand OfOne(Value? value) => value is { } given ? Formulas.Operand.Of(given) : Formulas.Operand.Blank;
    }

    /// <summary>
    /// Whether a 3D Reference is written as an argument where the function asks for a range of one Sheet
    /// (<see cref="ThreeDArgument.OneSheet"/>): the call is <c>#VALUE!</c> before anything of it is read, as
    /// Excel's <c>SUMIF(Sheet1:Sheet3!B2,"&gt;0")</c> and <c>INDEX(Sheet1:Sheet3!B2,1)</c> are (ADR-0331 §7).
    /// </summary>
    private static bool SpanWhereOneSheetIsAsked(FunctionNode f)
    {
        if (f.Function!.ThreeD is not { } policy) return false;
        for (var i = 0; i < f.Arguments.Count; i++)
        {
            if (f.Arguments[i] is ReferenceNode { Reference.IsThreeD: true } && policy(i, f.Arguments.Count) == ThreeDArgument.OneSheet) return true;
        }
        return false;
    }

    /// <summary>A node that holds no other to compute: a constant, a Reference, a Linked Table's column, or a name nothing binds.</summary>
    private Operand Leaf(Node node) => node switch
    {
        NumberNode n => Formulas.Operand.Of(Value.FromNumber(n.Number)),
        TextNode t => Formulas.Operand.Of(Value.FromText(t.Text)),
        BooleanNode b => Formulas.Operand.Of(Value.FromBoolean(b.Value)),
        ErrorNode e => ReferenceEquals(e, ErrorNode.Refusal) ? Refuse() : Formulas.Operand.Of(e.Error),
        MissingNode => Formulas.Operand.Missing,
        ReferenceNode r => Read(ReferenceShift.Wrap(r.Reference, Offset.Rows, Offset.Columns)),
        // A Linked Table is read by its columns alone (ADR-0049); a Sheet Table's cells stand in a structured reference's place (ADR-0833).
        StructuredReferenceNode { Structured: { ColumnAlone: { } column } structured } => Cells.TableColumn(structured.Table, column),
        StructuredReferenceNode s => Cells.IsLinkedTable(s.Structured.Table) ? RefuseName() : Formulas.Operand.Of(ErrorValue.Name),
        NameNode or IntersectionNode when NamesLinkedTable(node) => RefuseName(),
        IntersectionNode i when DefinedNames.Read(i).Count == 0 => Joined(i.Left, i.Right, IntersectionNode.Shared),
        RangeNode r => Joined(r.Left, r.Right, Bounding),
        UnionNode u => Union(u),
        SingleNode s => Single(Operand(s.Operand)),
        ArrayNode a => Formulas.Operand.OfConstant(a.Array),
        NameNode or IntersectionNode => Formulas.Operand.Of(ErrorValue.Name),
        _ => throw new InvalidOperationException($"No evaluation for {node.GetType().Name}."),
    };

    /// <summary>
    /// The rectangle <paramref name="join"/> makes of two operands' (ADR-0834): the cells they share, <c>#NULL!</c> for
    /// none, or those from one to the other. The first Error Value of the two is the answer; on two Sheets, or of what is
    /// no one rectangle, it is refused.
    /// </summary>
    private Operand Joined(Node leftNode, Node rightNode, Func<Area, Area, Area?> join)
    {
        var left = Operand(leftNode);
        if (left.IsError) return left;
        var right = Operand(rightNode);
        if (right.IsError) return right;
        // Excel answers so for a 3D Reference on either side (ADR-0331 §7).
        if (left.Kind == OperandKind.ThreeD || right.Kind == OperandKind.ThreeD) return Formulas.Operand.Of(ErrorValue.Value);
        if (left.Kind != OperandKind.Area || right.Kind != OperandKind.Area || !ReferenceEquals(left.Cells, right.Cells)) return Refuse();
        return join(left.Area, right.Area) is { } area ? left.SameSheet(area) : Formulas.Operand.Of(ErrorValue.Null);
    }

    /// <summary>The smallest rectangle that holds both.</summary>
    private static Area? Bounding(Area a, Area b) =>
        new Area(Math.Min(a.Row1, b.Row1), Math.Min(a.Column1, b.Column1), Math.Max(a.Row2, b.Row2), Math.Max(a.Column2, b.Column2));

    private Operand Union(UnionNode union)
    {
        var parts = new List<Operand>();
        foreach (var node in union.Parts)
        {
            var part = Operand(node);
            if (part.IsError) return part;
            if (part.Kind == OperandKind.Union) parts.AddRange(part.Parts!);
            else if (part.Kind == OperandKind.Area) parts.Add(part);
            else return Refuse();
        }
        return Formulas.Operand.OfUnion(parts);
    }

    /// <summary>
    /// <c>@</c> (ADR-0834): a range's cell on the Formula's row, or column for a range of one row, <c>#VALUE!</c> where it has
    /// none there; an array's first Value; one Value as it is.
    /// </summary>
    private Operand Single(Operand operand)
    {
        switch (operand.Kind)
        {
            case OperandKind.Scalar or OperandKind.Missing:
                return operand;
            case OperandKind.Area when operand.Area.IsSingleCell:
                return operand;
            case OperandKind.Area when Self is { } self:
                var area = operand.Area;
                if (area.Column1 == area.Column2 && self.Row >= area.Row1 && self.Row <= area.Row2) return operand.SameSheet(new Area(self.Row, area.Column1, self.Row, area.Column1));
                if (area.Row1 == area.Row2 && self.Column >= area.Column1 && self.Column <= area.Column2) return operand.SameSheet(new Area(area.Row1, self.Column, area.Row1, self.Column));
                return Formulas.Operand.Of(ErrorValue.Value);
            // A Spill Range's cells have a place, which its Values do not say.
            case OperandKind.Array when !operand.IsSpillRange:
                return operand.Array![0, 0] is { } first ? Formulas.Operand.Of(first) : Formulas.Operand.Blank.WithKeptBlank();
            case OperandKind.Column when operand.Column!.Count == 1:
                return operand;
            default:
                return Refuse();
        }
    }

    /// <summary>Whether an unbound name, or a side of an intersection, is a declared Linked Table's bare name (ADR-0049).</summary>
    private bool NamesLinkedTable(Node node) => node switch
    {
        NameNode { Binding: null } name => Cells.IsLinkedTable(name.Name),
        IntersectionNode i => NamesLinkedTable(i.Left) || NamesLinkedTable(i.Right),
        ParenthesesNode p => NamesLinkedTable(p.Inner),
        _ => false,
    };

    /// <summary>
    /// An operand used as one Value: a single cell is read; a rectangle of more than one cell refuses
    /// the Formula (<see cref="Refused"/>): what wants one Value is applied to each Value of it before this
    /// (ADR-0836), and where it is not, ExSheet will not pick one cell of it silently.
    /// An empty argument is blank. A 3D Reference is <c>#REF!</c> where it is written, and <c>#VALUE!</c>
    /// where a function handed it on (<see cref="Operand.HandedOn"/>), as Excel answered (ADR-0331 §7).
    /// </summary>
    public Value? ScalarOf(Operand operand) => operand.Kind switch
    {
        OperandKind.Scalar => operand.Scalar,
        OperandKind.Area when operand.Area.IsSingleCell => operand.Cells!.Read(new CellAddress(operand.Area.Row1, operand.Area.Column1)),
        OperandKind.Area => Refused(),
        OperandKind.Column when operand.Column!.Count == 1 => operand.Column[0],
        OperandKind.Column => Refused(),
        OperandKind.Array => operand.Array!.IsSingle ? operand.Array[0, 0] : Refused(),
        OperandKind.Union => Refused(),
        // No page says what a LAMBDA read as a Value is (ADR-0845).
        OperandKind.Lambda => Refused(),
        OperandKind.ThreeD => Value.FromError(operand.HandedOn ? ErrorValue.Value : ErrorValue.Ref),
        _ => null,
    };

    /// <summary>The Values of a range that are not blank, in order: row-major for cells, top to bottom for a Linked Table's column.</summary>
    public IEnumerable<Value> RangeValues(Operand range) => range.Kind switch
    {
        OperandKind.Area => range.Cells!.NonBlankIn(range.Area).Select(a => range.Cells.Read(a)!.Value),
        OperandKind.Column => range.Column!.Where(v => v is not null).Select(v => v!.Value),
        OperandKind.Array => range.Array!.NonBlank(),
        // Sheet by Sheet in tab order, each row-major (ADR-0331 §7).
        OperandKind.ThreeD => range.Sheets!.SelectMany(sheet => sheet.NonBlankIn(range.Area).Select(a => sheet.Read(a)!.Value)),
        OperandKind.Union => range.Parts!.SelectMany(RangeValues),
        _ => throw new ArgumentException("Not a range.", nameof(range)),
    };

    public Value? Scalar(Node node) => ScalarOf(Operand(node));

    /// <summary>
    /// The <c>LET</c> bindings in scope while their <c>LET</c> is evaluated, each computed when first read
    /// (ADR-0181), and the parameters of the <c>LAMBDA</c> being called: a call's own scope, while it lasts
    /// (ADR-0845).
    /// </summary>
    private Dictionary<LetBinding, BindingSlot> _bindings = [];

    /// <summary>
    /// How deep calls go inside a <c>LAMBDA</c>'s own (ADR-0845): each function, <c>LET</c> and <c>LAMBDA</c>
    /// read inside another. Excel's page says too deep a recursion fails and gives no depth; deeper than
    /// this, one of a function given itself could exhaust the stack, so the Formula is refused.
    /// </summary>
    internal const int MostLambdaLevels = 256;

    /// <summary>The most calls of its <c>LAMBDA</c>s one Formula makes, past which it is refused rather than run on (ADR-0845): a call for each cell of a whole column.</summary>
    internal const int MostLambdaCalls = 1 << 20;

    /// <summary>How many calls of a <c>LAMBDA</c> the Formula being evaluated has made.</summary>
    private int _lambdaCalls;

    /// <summary>Which of them is being computed, from 1; 0 outside every one. A draw in it is its own (<see cref="DrawInCall"/>).</summary>
    private int _lambdaCall;

    /// <summary>How deep the calls go inside it.</summary>
    private int _levels;

    /// <summary>A <c>LET</c> or a call; inside a <c>LAMBDA</c>'s own call one level deeper, and refused past <see cref="MostLambdaLevels"/> (ADR-0845).</summary>
    private Operand Deeper(Node node)
    {
        if (_levels == 0) return Within(node);
        if (_levels >= MostLambdaLevels) return Refuse();
        _levels++;
        try
        {
            return Within(node);
        }
        finally
        {
            _levels--;
        }
    }

    private Operand Within(Node node) => node switch
    {
        LetNode l => Let(l, Operand),
        InvokeNode i => Invoke(i),
        _ => Call((FunctionNode)node),
    };

    /// <summary>
    /// A <c>LAMBDA</c> called (ADR-0845). Refused, as no page says: what is no <c>LAMBDA</c> called, a name
    /// of a function Excel has and ExSheet does not declare, a 3D Reference given, and <c>()</c> after one
    /// that must be given one.
    /// </summary>
    private Operand Invoke(InvokeNode node)
    {
        if (node.Callee is NameNode name && ExcelFunctionNames.Undeclared(name.Name)) return RefuseName();
        if (Operand(node.Callee).Lambda is not { } callee) return Refuse();
        if (node.Arguments.Count == 0 && callee.Node.Required == 1) return Refuse();
        var arguments = new Operand[node.Arguments.Count];
        for (var i = 0; i < arguments.Length; i++) arguments[i] = Operand(node.Arguments[i]);
        return Array.Exists(arguments, a => a.Kind == OperandKind.ThreeD) ? Refuse() : Apply(callee, arguments);
    }

    /// <summary>
    /// What <paramref name="lambda"/> answers for the arguments, a parameter left out left empty: more of
    /// them than its parameters, or fewer than it asks for, is <c>#VALUE!</c>, as its page says. Its
    /// calculation reads the names in scope where the <c>LAMBDA</c> stands, and its parameters. Once the
    /// Formula is refused no call is made: nothing it could answer would show.
    /// </summary>
    public Operand Apply(Lambda lambda, params ReadOnlySpan<Operand> arguments)
    {
        var parameters = lambda.Node.Parameters;
        if (arguments.Length < lambda.Node.Required || arguments.Length > parameters.Count) return Formulas.Operand.Of(ErrorValue.Value);
        if (_refusal is { Error: ErrorValue.Value } refusal) return Formulas.Operand.Of(refusal);
        if (++_lambdaCalls > MostLambdaCalls || _levels >= MostLambdaLevels || !RuntimeHelpers.TryEnsureSufficientExecutionStack()) return Refuse();
        var (outerBindings, outerOutOfScope, outerCall) = (_bindings, _bindingsOutOfScope, _lambdaCall);
        _bindings = new Dictionary<LetBinding, BindingSlot>(lambda.Scope);
        for (var i = 0; i < parameters.Count; i++)
        {
            _bindings[parameters[i]] = new BindingSlot { Value = i < arguments.Length ? arguments[i] : Formulas.Operand.Missing };
        }
        _bindingsOutOfScope = [];
        _lambdaCall = _lambdaCalls;
        _levels++;
        try
        {
            return Operand(lambda.Node.Calculation);
        }
        finally
        {
            _levels--;
            (_bindings, _bindingsOutOfScope, _lambdaCall) = (outerBindings, outerOutOfScope, outerCall);
        }
    }

    /// <summary>
    /// An argument that asks for a function of <paramref name="count"/> arguments (ADR-0845): a
    /// <c>LAMBDA</c>, of any count, or the name of one of those <see cref="Lambda.NamedFunction"/> finds,
    /// which is the <c>LAMBDA</c> that calls it. Anything else is refused, one left empty included.
    /// </summary>
    public bool TryFunction(Node argument, int count, out Lambda lambda, out Operand failure)
    {
        lambda = null!;
        failure = default;
        if (argument is NameNode { Binding: null } name)
        {
            if (Formulas.Lambda.NamedFunction(name.Name) is not { } definition)
            {
                failure = Refuse();
                return false;
            }
            if (count < definition.MinimumArguments || count > definition.MaximumArguments)
            {
                failure = Formulas.Operand.Of(ErrorValue.Value);
                return false;
            }
            var parameters = Enumerable.Range(0, count).Select(i => new LetBinding($"_{i}", isParameter: true)).ToArray();
            var call = new FunctionNode(definition.Name, [.. parameters.Select(p => new NameNode(p.Name, name.Position, p))], definition);
            lambda = new Lambda(new LambdaNode(parameters, count, call), new Dictionary<LetBinding, BindingSlot>());
            return true;
        }
        if (Operand(argument).Lambda is { } given)
        {
            lambda = given;
            return true;
        }
        failure = Refuse();
        return false;
    }

    /// <summary>Whether an argument is left empty where it is read, a <c>LAMBDA</c>'s parameter as its call left it (<see cref="MissingNode.IsEmpty"/>).</summary>
    public bool IsLeftEmpty(Node argument) =>
        MissingNode.IsEmpty(argument, parameter => _bindings.TryGetValue(parameter, out var slot) && slot.Value is { Kind: OperandKind.Missing });

    /// <summary>A draw as a call of a <c>LAMBDA</c> reads it: each call draws its own, the next after the last's (ADR-0845).</summary>
    public ulong DrawInCall(ulong draw) => _lambdaCall == 0 ? draw : Draws.Nth(draw, _lambdaCall);

    /// <summary>
    /// <c>LET</c> (ADR-0181): its calculation, with its names in scope. A binding is computed when its
    /// name is first read and at most once, every read giving that one Value; one never read is never
    /// computed, so its Error Value does not reach the result.
    /// </summary>
    private Operand Let(LetNode let, Func<Node, Operand> compute)
    {
        var outer = new BindingSlot?[let.Bindings.Count];
        for (var i = 0; i < outer.Length; i++)
        {
            var binding = let.Bindings[i];
            outer[i] = _bindings.GetValueOrDefault(binding);
            _bindings[binding] = new BindingSlot();
        }
        try
        {
            return compute(let.Calculation);
        }
        finally
        {
            for (var i = 0; i < outer.Length; i++)
            {
                if (outer[i] is { } slot) _bindings[let.Bindings[i]] = slot;
                else _bindings.Remove(let.Bindings[i]);
            }
        }
    }

    private Value Negate(char op, Value? value)
    {
        var operand = ToNumber(value, out var error);
        if (error is { } e) return Value.FromError(e);
        return Value.FromNumber(op == '-' ? -operand : operand);
    }

    private Value Percent(Value? value)
    {
        var operand = ToNumber(value, out var error);
        return error is { } e ? Value.FromError(e) : Number(operand / 100);
    }

    /// <summary>
    /// Operators, parentheses and the <c>LET</c> names read, computed with a stack of their own rather
    /// than by recursion, so that a chain as long as Excel accepts (<c>=1+1+…+1</c>, left-associative),
    /// parentheses and signs as deep as the parser reads, or a chain of names each bound to the one
    /// before, never deepen the call stack. Each operator computes its left operand, then its right,
    /// then itself, as Excel does; a binary operator gives one Value from two, or works element by
    /// element when either operand holds several (ADR-0125). A name's binding is computed where it is
    /// first read and at most once, every read giving that one Value. The parser resolves a name only
    /// where its binding is in scope, so a binding is never read outside its <c>LET</c> nor inside its
    /// own value; were it, it would be <c>#NAME?</c>, as an unbound name is: it is out of scope while
    /// its value is computed.
    /// </summary>
    private Operand Operator(Node top)
    {
        var work = new Stack<Step>();
        var done = new Stack<Operand>();
        // The bindings taken out of scope while their value is computed: put back if anything throws.
        var computing = new List<LetBinding>();
        work.Push(new Step(top, false));
        try
        {
            while (work.Count > 0)
            {
                var step = work.Pop();
                if (step.Operands) Combine(step.Node, done, computing);
                else Expand(step.Node, work, done, computing);
            }
        }
        finally
        {
            foreach (var binding in computing)
            {
                _bindings[binding] = _bindingsOutOfScope[binding];
                _bindingsOutOfScope.Remove(binding);
            }
        }
        return done.Pop();
    }

    /// <summary>A node to compute, or (<see cref="Operands"/>) one whose operands are computed and stand on the stack of results.</summary>
    private readonly record struct Step(Node Node, bool Operands);

    private Operand Read(Reference reference)
    {
        // A 3D Reference is its rectangle on every Sheet of its span; one that names a Sheet the Workbook
        // lacks is #NAME?, and its spill #REF!, as Excel answered (ADR-0331 §7, ticket 12).
        if (reference.IsThreeD)
        {
            return reference.Spilled ? Formulas.Operand.Of(ErrorValue.Ref)
                : Cells.ResolveSpan(reference.SheetName!, reference.LastSheetName!) is { } sheets ? Formulas.Operand.Of(reference.Area, sheets)
                : Formulas.Operand.Of(ErrorValue.Name);
        }
        // A Reference reads the Sheet its qualifier names; a name no Sheet of the Workbook has names nothing (ADR-0046, ADR-0331).
        return Cells.Resolve(reference.SheetName) is not { } sheet ? Formulas.Operand.Of(ErrorValue.Ref)
            : reference.Spilled ? sheet.Spill(new CellAddress(reference.Row1, reference.Column1))
            : Formulas.Operand.Of(reference.Area, sheet);
    }

    /// <summary>The slots of the bindings <see cref="Operator"/> has taken out of scope while their value is computed.</summary>
    private Dictionary<LetBinding, BindingSlot> _bindingsOutOfScope = [];

    /// <summary>Puts a node's operands on the work stack, after itself, or computes a node that holds none of those.</summary>
    private void Expand(Node node, Stack<Step> work, Stack<Operand> done, List<LetBinding> computing)
    {
        switch (node)
        {
            // A 3D Reference in parentheses is #NAME?, as Excel answered =(Sheet1:Sheet3!B2) (ADR-0331 §7).
            case ParenthesesNode { Inner: ReferenceNode { Reference.IsThreeD: true } }:
                done.Push(Formulas.Operand.Of(ErrorValue.Name));
                return;
            case ParenthesesNode p:
                work.Push(new Step(p.Inner, false));
                return;
            case UnaryNode u:
                work.Push(new Step(node, true));
                work.Push(new Step(u.Operand, false));
                return;
            case PercentNode p:
                work.Push(new Step(node, true));
                work.Push(new Step(p.Operand, false));
                return;
            case BinaryNode b:
                work.Push(new Step(node, true));
                work.Push(new Step(b.Right, false));
                work.Push(new Step(b.Left, false));
                return;
            case NameNode { Binding: { } binding }:
                // Read: the Value once computed; else computed now, out of scope while it is.
                if (!_bindings.TryGetValue(binding, out var slot))
                {
                    done.Push(Formulas.Operand.Of(ErrorValue.Name));
                    return;
                }
                if (slot.Value is { } value)
                {
                    done.Push(value);
                    return;
                }
                _bindings.Remove(binding);
                _bindingsOutOfScope[binding] = slot;
                computing.Add(binding);
                work.Push(new Step(node, true));
                work.Push(new Step(binding.Value, false));
                return;
            default:
                done.Push(Operand(node));
                return;
        }
    }

    /// <summary>Computes a node from its operands' results, on top of the stack of results.</summary>
    private void Combine(Node node, Stack<Operand> done, List<LetBinding> computing)
    {
        switch (node)
        {
            case UnaryNode u:
                done.Push(Map(done.Pop(), value => Negate(u.Operator, value)));
                return;
            case PercentNode:
                done.Push(Map(done.Pop(), Percent));
                return;
            case BinaryNode b:
                var right = done.Pop();
                var left = done.Pop();
                done.Push(IsMulti(left) || IsMulti(right)
                    ? Elementwise(b.Operator, left, right)
                    : Formulas.Operand.Of(BinaryValues(b.Operator, ScalarOf(left), ScalarOf(right), finalOperation: false)));
                return;
            case NameNode { Binding: { } binding }:
                var slot = _bindingsOutOfScope[binding];
                _bindingsOutOfScope.Remove(binding);
                computing.Remove(binding);
                _bindings[binding] = slot;
                // A name bound to a 3D Reference hands it on, as LET's did in Excel (ADR-0331 §7).
                slot.Value = done.Pop().HandOn();
                done.Push(slot.Value.Value);
                return;
        }
    }

    private Value BinaryValues(string op, Value? left, Value? right, bool finalOperation)
    {
        switch (op)
        {
            case "&":
                if (left is { IsError: true } le) return le;
                if (right is { IsError: true } re) return re;
                return Value.FromText(ToText(left) + ToText(right));
            case "=" or "<>" or "<" or ">" or "<=" or ">=":
                if (left is { IsError: true } cle) return cle;
                if (right is { IsError: true } cre) return cre;
                var order = Compare(left, right, Arithmetic.ApproximatelyEqual);
                return Value.FromBoolean(op switch
                {
                    "=" => order == 0,
                    "<>" => order != 0,
                    "<" => order < 0,
                    ">" => order > 0,
                    "<=" => order <= 0,
                    _ => order >= 0,
                });
        }

        var a = ToNumber(left, out var leftError);
        if (leftError is { } ae) return Value.FromError(ae);
        var b = ToNumber(right, out var rightError);
        if (rightError is { } be) return Value.FromError(be);
        switch (op)
        {
            case "+": return Number(finalOperation ? Arithmetic.FinalAdd(a, b) : a + b);
            case "-": return Number(finalOperation ? Arithmetic.FinalAdd(a, -b) : a - b);
            case "*": return Number(a * b);
            case "/": return b == 0 ? Value.FromError(ErrorValue.Div0) : Number(a / b);
            case "^":
                if (a == 0 && b == 0) return Value.FromError(ErrorValue.Num);
                if (a == 0 && b < 0) return Value.FromError(ErrorValue.Div0);
                return Arithmetic.Power(a, b) is { } power ? Number(power) : Value.FromError(ErrorValue.Num);
            default: throw new InvalidOperationException($"No operator {op}.");
        }
    }

    /// <summary>A result that is not a finite double is <c>#NUM!</c>, as in Excel.</summary>
    internal static Value Number(double result) =>
        double.IsFinite(result) ? Value.FromNumber(result) : Value.FromError(ErrorValue.Num);

    /// <summary>
    /// Excel's comparison: a blank is the empty value of the other side's kind (0, "" or FALSE);
    /// numbers sort before text, and text before booleans; numbers compare exactly; text compares
    /// as Excel collates it, without regard to case (<see cref="TextOrder"/>).
    /// </summary>
    internal static int Compare(Value? left, Value? right) => Compare(left, right, null);

    /// <summary>
    /// <see cref="Compare(Value?, Value?)"/>, except that two numbers for which
    /// <paramref name="equalNumbers"/> holds compare equal: the comparison operators compare at
    /// Excel's precision (<see cref="Arithmetic.ApproximatelyEqual"/>).
    /// </summary>
    internal static int Compare(Value? left, Value? right, Func<double, double, bool>? equalNumbers)
    {
        if (left is null && right is null) return 0;
        var a = left ?? EmptyOf(right!.Value.Kind);
        var b = right ?? EmptyOf(a.Kind);
        if (a.Kind != b.Kind) return Rank(a.Kind).CompareTo(Rank(b.Kind));
        return a.Kind switch
        {
            ValueKind.Number => equalNumbers is not null && equalNumbers(a.Number, b.Number) ? 0 : a.Number.CompareTo(b.Number),
            ValueKind.Text => TextOrder.Compare(a.Text, b.Text),
            _ => a.Boolean.CompareTo(b.Boolean),
        };

        static int Rank(ValueKind kind) => kind switch
        {
            ValueKind.Number => 0,
            ValueKind.Text => 1,
            _ => 2,
        };

        static Value EmptyOf(ValueKind kind) => kind switch
        {
            ValueKind.Text => Value.FromText(""),
            ValueKind.Boolean => Value.FromBoolean(false),
            _ => Value.FromNumber(0),
        };
    }

    /// <summary>
    /// Excel's coercion of an operand to a number: a blank is 0, a boolean 1 or 0, text that reads
    /// as a typed number would under the Sheet's culture is that number, other text is <c>#VALUE!</c>.
    /// </summary>
    public double ToNumber(Value? value, out ErrorValue? error)
    {
        error = null;
        if (value is not { } v) return 0;
        switch (v.Kind)
        {
            case ValueKind.Number: return v.Number;
            case ValueKind.Boolean: return v.Boolean ? 1 : 0;
            case ValueKind.Error:
                error = v.Error;
                return 0;
            default:
                if (ConstantParser.TryParseNumber(v.Text, Culture, out var parsed)) return parsed;
                error = ErrorValue.Value;
                return 0;
        }
    }

    /// <summary>Excel's coercion to text: a blank is empty, a number is written as Excel writes one into text (<see cref="NumberText.Written"/>) under the Sheet's culture.</summary>
    public string ToText(Value? value) => value switch
    {
        null => "",
        { Kind: ValueKind.Text } v => v.Text,
        { Kind: ValueKind.Number } v => NumberText.Written(v.Number, Culture),
        { Kind: ValueKind.Boolean } v => v.Boolean ? "TRUE" : "FALSE",
        { } v => v.Error.ToText(),
    };
}
