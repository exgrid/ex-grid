namespace ExSheet.Engine.Formulas;

/// <summary>
/// A Formula of a file that was entered before arrays spilled, or stored as if it were, given the <c>@</c> that says so
/// (ADR-0834). Such a Formula takes one Value wherever one is wanted: of a range, the cell on the Formula's own row or
/// column; of an array, the first. ExSheet's Formulas spill (ADR-0125), so read as it stands it would answer otherwise.
/// Excel shows such a Formula with <c>@</c> where it takes one Value, and so does this.
/// </summary>
/// <param name="names">What a Defined Name a Formula reads stands for, parsed, given the Sheet written before it; <see langword="null"/> where that is not known.</param>
internal sealed class ImplicitIntersection(Func<string, string?, Node?> names)
{
    /// <summary>What an argument is taken as.</summary>
    private enum Taken
    {
        One,

        /// <summary>A range whose cells the function reads, though an operator inside it still takes one Value.</summary>
        Range,

        /// <summary>An array, inside which nothing takes one Value.</summary>
        Array,

        /// <summary>What the call itself stands for.</summary>
        Same,
    }

    /// <summary>What a Formula computed as an array answers: one Value, an array, or a range or what may be one.</summary>
    private enum Answer
    {
        One,
        Array,
        Reference,
    }

    /// <summary>Where <c>@</c> goes in the text: before <paramref name="Start"/>, and around it all in parentheses where it binds looser than <c>@</c>.</summary>
    private readonly record struct Insertion(int Start, int End, bool Wrapped);

    /// <summary>
    /// How a function takes an argument. Those that take arrays, those Microsoft's page gives a range or an array for some
    /// arguments, and the Analysis ToolPak's, which intersect nothing, are named; the others are told by how each reads a 3D
    /// Reference, and take one Value where nothing tells.
    /// </summary>
    private static Taken TakenAs(FunctionDefinition function, int index, int count) => function.Name switch
    {
        "SUMPRODUCT" or "TRANSPOSE" or "FILTER" or "SORT" or "SORTBY" or "UNIQUE" or "MMULT" or "MDETERM" or
            "MINVERSE" or "CORREL" or "COVAR" or "COVARIANCE.P" or "COVARIANCE.S" or "PEARSON" or "RSQ" or "SLOPE" or
            "INTERCEPT" or "STEYX" or "SUMX2MY2" or "SUMX2PY2" or "SUMXMY2" or "CHITEST" or "CHISQ.TEST" or "FTEST" or
            "F.TEST" or "MODE" or "MODE.SNGL" or "MODE.MULT" or "CHOOSECOLS" or "CHOOSEROWS" or "HSTACK" or "VSTACK" or
            "PERCENTOF" or "GROUPBY" or "PIVOTBY" or "BYROW" or "BYCOL" or "MAKEARRAY" or "MAP" or "REDUCE" or "SCAN" or
            "LAMBDA" or "ISOMITTED"
            => Taken.Array,
        "INDEX" or "TAKE" or "DROP" or "EXPAND" or "TOCOL" or "TOROW" or "WRAPCOLS" or "WRAPROWS" or "ARRAYTOTEXT"
            => index == 0 ? Taken.Array : Taken.One,
        "PROB" or "TTEST" or "T.TEST"
            => index < 2 ? Taken.Array : Taken.One,
        // LOOKUP(2,1/(A1:A9=B1),C1:C9) computes its array however it was entered.
        "LOOKUP" or "FORECAST" or "FORECAST.LINEAR" or "TEXTSPLIT"
            => index == 0 ? Taken.One : Taken.Array,
        "XLOOKUP"
            => index is 1 or 2 ? Taken.Array : Taken.One,
        "XMATCH" or "TEXTBEFORE" or "TEXTAFTER"
            => index == 1 ? Taken.Array : Taken.One,
        "AGGREGATE"
            => index >= 2 ? Taken.Array : Taken.One,
        "AVEDEV" or "DEVSQ" or "GEOMEAN" or "HARMEAN" or "KURT" or "SKEW" or "SKEW.P" or "SUMSQ" or "FREQUENCY" or
            "DSUM" or "DAVERAGE" or "DCOUNT" or "DCOUNTA" or "DGET" or "DMAX" or "DMIN" or "DPRODUCT" or "DSTDEV" or
            "DSTDEVP" or "DVAR" or "DVARP" or "ISREF" or "ISFORMULA" or "FORMULATEXT" or "N" or "T"
            => Taken.Range,
        // The Analysis ToolPak's.
        "MROUND" or "YEARFRAC" or "EOMONTH" or "EDATE" or "NETWORKDAYS" or "WORKDAY" or "XNPV" or "RANDBETWEEN" or
            "ACCRINT" or "ACCRINTM" or "AMORDEGRC" or "AMORLINC" or "BIN2DEC" or "BIN2HEX" or "BIN2OCT" or "COUPDAYBS" or
            "COUPDAYS" or "COUPDAYSNC" or "COUPNCD" or "COUPNUM" or "COUPPCD" or "CUMIPMT" or "CUMPRINC" or "DEC2BIN" or
            "DEC2HEX" or "DEC2OCT" or "DELTA" or "DISC" or "DOLLARDE" or "DOLLARFR" or "DURATION" or "EFFECT" or "ERF" or
            "ERFC" or "FACTDOUBLE" or "FVSCHEDULE" or "GCD" or "GESTEP" or "HEX2BIN" or "HEX2DEC" or "HEX2OCT" or
            "INTRATE" or "ISEVEN" or "ISODD" or "LCM" or "MDURATION" or "MULTINOMIAL" or "NOMINAL" or "OCT2BIN" or
            "OCT2DEC" or "OCT2HEX" or "ODDFPRICE" or "ODDFYIELD" or "ODDLPRICE" or "ODDLYIELD" or "PRICE" or "PRICEDISC" or
            "PRICEMAT" or "QUOTIENT" or "RECEIVED" or "SERIESSUM" or "SQRTPI" or "TBILLEQ" or "TBILLPRICE" or
            "TBILLYIELD" or "WEEKNUM" or "XIRR" or "YIELD" or "YIELDDISC" or "YIELDMAT"
            => Taken.Range,
        "PERCENTILE" or "PERCENTILE.INC" or "PERCENTILE.EXC" or "QUARTILE" or "QUARTILE.INC" or "QUARTILE.EXC" or
            "PERCENTRANK" or "PERCENTRANK.INC" or "PERCENTRANK.EXC" or "TRIMMEAN" or "ZTEST" or "Z.TEST" or "IRR" or
            "MIRR" or "TRIMRANGE"
            => index == 0 ? Taken.Range : Taken.One,
        // Excel answers a 3D Reference given as a lookup's index as it does one given as the table, but an index is one Value.
        "VLOOKUP" or "HLOOKUP" or "RANK.AVG"
            => index == 1 ? Taken.Range : Taken.One,
        "LINEST" or "LOGEST"
            => index < 2 ? Taken.Range : Taken.One,
        "TREND" or "GROWTH"
            => index < 3 ? Taken.Range : Taken.One,
        "NETWORKDAYS.INTL" or "WORKDAY.INTL"
            => index == 3 ? Taken.Range : Taken.One,
        "NPV"
            => index == 0 ? Taken.One : Taken.Range,
        "IFS"
            => index % 2 == 1 ? Taken.Same : Taken.One,
        "SWITCH"
            => index == 0 ? Taken.One : Taken.Same,
        _ => function.ThreeD?.Invoke(index, count) switch
        {
            ThreeDArgument.Range or ThreeDArgument.TextRange or ThreeDArgument.OneSheet => Taken.Range,
            ThreeDArgument.HandOn => Taken.Same,
            _ => Taken.One,
        },
    };

    /// <summary><paramref name="formula"/> with <c>@</c> where it takes one Value of several; the same text where it takes none.</summary>
    public string Write(string formula, Node node, IReadOnlyDictionary<Node, (int Start, int End)> spans)
    {
        var found = new List<Insertion>();
        // An array constant, or what is computed from one, shows its first Value.
        if (Lifts(node)) found.Add(new Insertion(1, formula.Length, true));
        else Insert(node, Taken.One, spans, found);
        foreach (var (start, end, wrapped) in found.OrderByDescending(f => f.Start))
        {
            formula = wrapped ? $"{formula[..start]}@({formula[start..end]}){formula[end..]}" : $"{formula[..start]}@{formula[start..]}";
        }
        return formula;
    }

    /// <summary>
    /// The text ExSheet's spilling Formula of a Formula entered with Ctrl+Shift+Enter over <paramref name="rows"/> by
    /// <paramref name="columns"/> cells: its own, where it answers one Value for one cell or its text shows that it spills over
    /// just those cells; with <c>@</c> around it, where one cell shows the first Value of an array; <see langword="null"/> where
    /// the two would differ, or it is not known.
    /// </summary>
    public string? WriteEntered(string formula, Node node, int rows, int columns)
    {
        if (rows != 1 || columns != 1) return KnownShape.Of(node, _ => true, _ => true) == (rows, columns) ? formula : null;
        return Answers(node) switch
        {
            Answer.One => formula,
            Answer.Array => $"=@({formula[1..]})",
            _ => null,
        };
    }

    private void Insert(Node node, Taken taken, IReadOnlyDictionary<Node, (int Start, int End)> spans, List<Insertion> found)
    {
        if (taken == Taken.Array) return;
        switch (node)
        {
            case ReferenceNode or StructuredReferenceNode or NameNode:
                if (IsSeveral(node)) Single(false);
                break;
            case IntersectionNode or RangeNode:
                if (IsSeveral(node)) Single(node is IntersectionNode);
                Into(node.Children, Taken.Range);
                break;
            case UnionNode or SingleNode:
                Into(node.Children, Taken.Range);
                break;
            case ParenthesesNode p:
                Insert(p.Inner, taken, spans, found);
                break;
            case UnaryNode or PercentNode or BinaryNode:
                Into(node.Children, Taken.One);
                break;
            case LetNode let:
                Into(let.Bindings.Select(b => b.Value), Taken.Range);
                Insert(let.Calculation, taken, spans, found);
                break;
            case InvokeNode:
                Single(false);
                break;
            case FunctionNode { Function: null } call:
                if (IsApplications(call)) Single(false);
                break;
            case FunctionNode { Function: { } function } call:
                if (IsSeveral(call)) Single(false);
                for (var i = 0; i < call.Arguments.Count; i++)
                {
                    var argument = TakenAs(function, i, call.Arguments.Count);
                    Insert(call.Arguments[i], argument == Taken.Same ? taken : argument, spans, found);
                }
                break;
        }

        void Into(IEnumerable<Node> children, Taken each)
        {
            foreach (var child in children) Insert(child, each, spans, found);
        }

        void Single(bool wrapped)
        {
            if (taken == Taken.One) found.Add(new Insertion(spans[node].Start, spans[node].End, wrapped));
        }
    }

    /// <summary>Whether a Reference, or a call by itself, can stand for more than one Value; true where its text does not say.</summary>
    private bool IsSeveral(Node node)
    {
        switch (node)
        {
            case FunctionNode call: return IsSeveral(call);
            case NameNode name:
                if (ValueOf(name) is not { } value) return true;
                return AreaOf(value) is { } named ? !named.IsSingleCell : Answers(value) != Answer.One;
            // A 3D Reference is read across its Sheets or is an Error Value (ADR-0331 §7).
            case ReferenceNode { Reference.IsThreeD: true }: return false;
            // None shared is #NULL!, one Error Value.
            case IntersectionNode i when AreaOf(i.Left) is { } left && AreaOf(i.Right) is { } right:
                return IntersectionNode.Shared(left, right) is { IsSingleCell: false };
            default: return ExtentOf(node) != (1, 1);
        }
    }

    /// <summary>What a name reads: what a <c>LET</c> binds it to, or what its Defined Name stands for.</summary>
    private Node? ValueOf(NameNode name) => name.Binding is { } binding ? binding.Value : names(name.Name, name.SheetName);

    private bool IsSeveral(FunctionNode call)
    {
        var arguments = call.Arguments;
        switch (call.Function is null ? "" : call.Name)
        {
            // Those that can answer an array or a range from any arguments.
            case "FILTER" or "SORT" or "SORTBY" or "UNIQUE" or "SEQUENCE" or "TRANSPOSE" or "INDIRECT" or "RANDARRAY" or
                "FREQUENCY" or "MMULT" or "MINVERSE" or "MUNIT" or "LINEST" or "LOGEST" or "TREND" or "GROWTH" or
                "MODE.MULT" or "CHOOSECOLS" or "CHOOSEROWS" or "TAKE" or "DROP" or "EXPAND" or "HSTACK" or "VSTACK" or
                "TOCOL" or "TOROW" or "WRAPCOLS" or "WRAPROWS" or "TEXTSPLIT" or "TRIMRANGE" or "GROUPBY" or "PIVOTBY" or
                "BYROW" or "BYCOL" or "MAKEARRAY" or "MAP" or "REDUCE" or "SCAN":
                return true;
            case "REGEXEXTRACT":
                return arguments.Count > 2; // return_mode 1 and 2 give an array
            case "ROW" or "COLUMN":
                return arguments.Count > 0 && arguments[0] is not MissingNode && ExtentOf(arguments[0]) != (1, 1);
            case "OFFSET":
                return arguments.Count > 3 || ExtentOf(arguments[0]) != (1, 1);
            case "INDEX":
                if (!IsNeverZero(arguments[1])) return true;
                if (arguments.Count > 2) return !IsNeverZero(arguments[2]);
                return ExtentOf(arguments[0]) is not ({ Rows: 1 } or { Columns: 1 });
            case "XLOOKUP":
                var (sought, given) = (ExtentOf(arguments[1]), ExtentOf(arguments[2]));
                return !((sought.Columns == 1 && given.Columns == 1) || (sought.Rows == 1 && given.Rows == 1));
            default:
                return false;
        }
    }

    /// <summary>Whether a call is of what may be a function of the application's own, whose answer may be an array: neither ExSheet's nor one of Excel's it does not declare (ADR-0843).</summary>
    private static bool IsApplications(FunctionNode call) => call.Function is null && !ExcelFunctionNames.Undeclared(call.Name);

    /// <summary>Whether a node never answers 0, so that <c>INDEX</c> given it picks one row or column.</summary>
    private static bool IsNeverZero(Node node) => node switch
    {
        ParenthesesNode p => IsNeverZero(p.Inner),
        NumberNode n => n.Number != 0,
        FunctionNode { Function: not null, Name: "MATCH" or "XMATCH" or "ROW" or "COLUMN" or "ROWS" or "COLUMNS" } => true,
        _ => false,
    };

    /// <summary>How many rows and columns a Reference's text shows it has; <see langword="null"/> for a count it does not show.</summary>
    private (int? Rows, int? Columns) ExtentOf(Node node) => node switch
    {
        StructuredReferenceNode { Structured: var s } =>
            (s.Rows is TableRows.ThisRow or TableRows.Headers or TableRows.Totals ? 1 : null, s.Column is not null && s.LastColumn is null ? 1 : null),
        _ => AreaOf(node) is { } area ? (area.Rows, area.Columns) : (null, null),
    };

    /// <summary>The cells a node's text names, whatever Sheet they are on; <see langword="null"/> where it does not name them.</summary>
    private Area? AreaOf(Node node) => node switch
    {
        ReferenceNode { Reference: { IsThreeD: false, Spilled: false } reference } => reference.Area,
        ParenthesesNode p => AreaOf(p.Inner),
        IntersectionNode i => AreaOf(i.Left) is { } left && AreaOf(i.Right) is { } right ? IntersectionNode.Shared(left, right) : null,
        NameNode name => ValueOf(name) is { } value ? AreaOf(value) : null,
        _ => null,
    };

    /// <summary>Whether an array constant makes the Formula an array, as one does wherever one Value is wanted of it, however it was entered.</summary>
    private bool Lifts(Node node) => node switch
    {
        ArrayNode a => !a.Array.IsSingle,
        ParenthesesNode or UnaryNode or PercentNode or BinaryNode => node.Children.Any(Lifts),
        LetNode let => Lifts(let.Calculation),
        NameNode { Binding: { } binding } => Lifts(binding.Value),
        FunctionNode { Function: { } function } call => call.Arguments.Where((_, i) => TakenAs(function, i, call.Arguments.Count) is Taken.One or Taken.Same).Any(Lifts),
        _ => false,
    };

    private Answer Answers(Node node)
    {
        switch (node)
        {
            case ArrayNode a:
                return a.Array.IsSingle ? Answer.One : Answer.Array;
            case ReferenceNode or StructuredReferenceNode or IntersectionNode or RangeNode or UnionNode:
                return IsSeveral(node) ? Answer.Reference : Answer.One;
            case NameNode name:
                return ValueOf(name) is { } value ? Answers(value) : Answer.Reference;
            case ParenthesesNode p:
                return Answers(p.Inner);
            case LetNode let:
                return Answers(let.Calculation);
            case UnaryNode or PercentNode or BinaryNode:
                return node.Children.All(c => Answers(c) == Answer.One) ? Answer.One : Answer.Array;
            case InvokeNode:
                return Answer.Reference;
            case FunctionNode { Function: null } call:
                return IsApplications(call) ? Answer.Array : Answer.One;
            case FunctionNode { Function: { } function } call:
                if (IsSeveral(call)) return function.ReturnsReference ? Answer.Reference : Answer.Array;
                var handedOn = Answer.One;
                for (var i = 0; i < call.Arguments.Count; i++)
                {
                    var taken = TakenAs(function, i, call.Arguments.Count);
                    if (taken is not (Taken.One or Taken.Same) || Answers(call.Arguments[i]) is not (not Answer.One and var answer)) continue;
                    if (taken == Taken.One) return Answer.Array;
                    if (handedOn != Answer.Reference) handedOn = answer;
                }
                return handedOn;
            default:
                return Answer.One;
        }
    }
}
