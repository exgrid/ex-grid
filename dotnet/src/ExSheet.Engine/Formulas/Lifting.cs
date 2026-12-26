using System.Runtime.CompilerServices;

namespace ExSheet.Engine.Formulas;

/// <summary>What an argument is taken as.</summary>
internal enum Taken
{
    One,

    /// <summary>A range whose cells the function reads, though an operator inside it still takes one Value.</summary>
    Range,

    /// <summary>An array, inside which nothing takes one Value.</summary>
    Array,

    /// <summary>What the call itself stands for.</summary>
    Same,
}

/// <summary>What several Values given as an argument are to the call (ADR-0836).</summary>
internal enum Lifted
{
    /// <summary>Read by the function itself.</summary>
    Whole,

    /// <summary>The call is applied to each.</summary>
    Each,

    /// <summary>The call is applied to each of an array's, but not of a range's, as the Analysis ToolPak's functions are.</summary>
    EachOfArray,

    /// <summary>One of what the call hands on, which takes the shape the others give.</summary>
    HandedOn,
}

/// <summary>
/// How each argument of a declared function is taken, and which of them the call is applied over when it is given an array
/// where it wants one Value (ADR-0834, ADR-0836).
/// </summary>
internal static class Lifting
{
    /// <summary>
    /// How a function takes an argument. Those that take arrays, those Microsoft's page gives a range or an array for some
    /// arguments, and the Analysis ToolPak's, which intersect nothing, are named; the others are told by how each reads a 3D
    /// Reference, and take one Value where nothing tells.
    /// </summary>
    public static Taken TakenAs(FunctionDefinition function, int index, int count) => function.Name switch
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

    /// <summary>What an array given as argument <paramref name="index"/> of <paramref name="count"/> is to the call.</summary>
    public static Lifted LiftedAs(FunctionDefinition function, int index, int count) => function.Name switch
    {
        // The Analysis ToolPak's that take one Value each.
        "MROUND" or "YEARFRAC" or "EOMONTH" or "EDATE" or "ACCRINT" or "ACCRINTM" or "AMORDEGRC" or "AMORLINC" or
            "BIN2DEC" or "BIN2HEX" or "BIN2OCT" or "COUPDAYBS" or "COUPDAYS" or "COUPDAYSNC" or "COUPNCD" or "COUPNUM"
            or "COUPPCD" or "CUMIPMT" or "CUMPRINC" or "DEC2BIN" or "DEC2HEX" or "DEC2OCT" or "DELTA" or "DISC" or
            "DOLLARDE" or "DOLLARFR" or "DURATION" or "EFFECT" or "ERF" or "ERFC" or "FACTDOUBLE" or "GESTEP" or
            "HEX2BIN" or "HEX2DEC" or "HEX2OCT" or "INTRATE" or "ISEVEN" or "ISODD" or "MDURATION" or "NOMINAL" or
            "OCT2BIN" or "OCT2DEC" or "OCT2HEX" or "ODDFPRICE" or "ODDFYIELD" or "ODDLPRICE" or "ODDLYIELD" or "PRICE"
            or "PRICEDISC" or "PRICEMAT" or "QUOTIENT" or "RECEIVED" or "SQRTPI" or "TBILLEQ" or "TBILLPRICE" or
            "TBILLYIELD" or "WEEKNUM" or "YIELD" or "YIELDDISC" or "YIELDMAT"
            => Lifted.EachOfArray,
        // Their holidays are read whole. Of the later two no page says what a range of dates is to them, so it stays refused.
        "NETWORKDAYS" or "WORKDAY" => index < 2 ? Lifted.EachOfArray : Lifted.Whole,
        "NETWORKDAYS.INTL" or "WORKDAY.INTL" => index < 3 ? Lifted.EachOfArray : Lifted.Whole,
        // LARGE's and SMALL's k: a range there is one more range of the reference form.
        "AGGREGATE" => index == 3 ? Lifted.EachOfArray : index < 2 ? Lifted.Each : Lifted.Whole,
        "XLOOKUP" or "XMATCH" => index == 0 ? Lifted.Each : Lifted.Whole,
        // TEXTJOIN takes its delimiters in turn; each Value would give INDIRECT, OFFSET, SEQUENCE and the others that make an
        // array a Reference or an array of its own, and RANDBETWEEN a draw of its own;
        // TYPE says that an array is one.
        "TEXTJOIN" or "INDIRECT" or "OFFSET" or "SEQUENCE" or "TAKE" or "DROP" or "EXPAND" or "TOCOL" or "TOROW" or
            "WRAPCOLS" or "WRAPROWS" or "MUNIT" or "RANDARRAY" or "TRIMRANGE" or "LINEST" or "LOGEST" or "TREND" or
            "GROWTH" or "ARRAYTOTEXT" or "TEXTSPLIT" or "RANDBETWEEN" or "TYPE"
            => Lifted.Whole,
        _ => TakenAs(function, index, count) switch
        {
            Taken.One => Lifted.Each,
            Taken.Same => Lifted.HandedOn,
            _ => Lifted.Whole,
        },
    };

    /// <summary>The functions that make an array, or may, of arguments that are each one Value, or whose array the text does not show.</summary>
    public static bool MakesArray(FunctionDefinition function) => function.Name is
        "FILTER" or "SORT" or "SORTBY" or "UNIQUE" or "TRANSPOSE" or "SEQUENCE" or "XLOOKUP" or "INDIRECT" or "OFFSET"
            or "INDEX" or "BYCOL" or "BYROW" or "CHOOSECOLS" or "CHOOSEROWS" or "DROP" or "EXPAND" or "FREQUENCY" or
            "GROUPBY" or "GROWTH" or "HSTACK" or "LINEST" or "LOGEST" or "MAKEARRAY" or "MAP" or "MINVERSE" or "MMULT"
            or "MODE.MULT" or "MUNIT" or "PIVOTBY" or "RANDARRAY" or "REDUCE" or "SCAN" or "TAKE" or "TEXTSPLIT" or
            "TOCOL" or "TOROW" or "TREND" or "TRIMRANGE" or "VSTACK" or "WRAPCOLS" or "WRAPROWS" or "REGEXEXTRACT";

    /// <summary>Of those, the functions that can give an array from arguments of one Value each.</summary>
    public static bool MakesArrayOfOneValue(FunctionDefinition function) => function.Name is
        "SEQUENCE" or "FREQUENCY" or "MUNIT" or "RANDARRAY" or "EXPAND" or "VSTACK" or "HSTACK" or "CHOOSECOLS" or
            "CHOOSEROWS" or "TEXTSPLIT" or "REGEXEXTRACT" or "LINEST" or "LOGEST";

    /// <summary>What <see cref="IsSurelyOne"/> answered of a node before: a Formula is evaluated many times, and its text does not change.</summary>
    private static readonly ConditionalWeakTable<Node, object> SurelyOne = [];

    /// <summary>
    /// Whether a node's text shows that it is one Value, so that a call given it need not compute it before the function asks
    /// for it: <c>IFERROR</c>'s fallback is computed only where it is read.
    /// </summary>
    public static bool IsSurelyOne(Node node)
    {
        switch (node)
        {
            case NumberNode or TextNode or BooleanNode or ErrorNode or MissingNode or SingleNode or LambdaNode:
                return true;
            case ReferenceNode { Reference: var reference }:
                return !reference.Spilled && !reference.IsThreeD && reference.Area.IsSingleCell;
        }
        if (SurelyOne.TryGetValue(node, out var known)) return (bool)known;
        var read = node switch
        {
            NameNode { Binding: { IsParameter: false } binding } => IsSurelyOne(binding.Value),
            LetNode l => IsSurelyOne(l.Calculation),
            ParenthesesNode p => IsSurelyOne(p.Inner),
            UnaryNode u => IsSurelyOne(u.Operand),
            PercentNode p => IsSurelyOne(p.Operand),
            BinaryNode b => b.Operands.All(IsSurelyOne),
            // What an application's own function, or a LAMBDA called, answers its text does not show.
            FunctionNode { Function: null } or InvokeNode => false,
            FunctionNode { Function: { } function } f => !MakesArray(function)
                && f.Arguments.Select((a, i) => (a, i)).All(x => LiftedAs(function, x.i, f.Arguments.Count) == Lifted.Whole || IsSurelyOne(x.a)),
            _ => false,
        };
        SurelyOne.AddOrUpdate(node, read);
        return read;
    }
}
