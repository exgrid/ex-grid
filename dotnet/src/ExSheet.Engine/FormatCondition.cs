namespace ExSheet.Engine;

/// <summary>How a <see cref="CellCondition"/> compares the cell with its operands (ADR-0770), in the order Excel lists them.</summary>
public enum ConditionOperator
{
    /// <summary>Between the two operands, either of them included, whichever is the larger.</summary>
    Between,

    /// <summary>Not between the two operands.</summary>
    NotBetween,

    /// <summary>Equal to the operand.</summary>
    Equal,

    /// <summary>Not equal to the operand.</summary>
    NotEqual,

    /// <summary>Greater than the operand.</summary>
    GreaterThan,

    /// <summary>Less than the operand.</summary>
    LessThan,

    /// <summary>Greater than the operand, or equal to it.</summary>
    GreaterThanOrEqual,

    /// <summary>Less than the operand, or equal to it.</summary>
    LessThanOrEqual,
}

/// <summary>How a <see cref="TextCondition"/> looks for its text in the cell's (ADR-0770), in the order Excel lists them.</summary>
public enum ConditionTextOperator
{
    /// <summary>The cell's text holds the text, found as <c>SEARCH</c> finds it.</summary>
    Contains,

    /// <summary>The cell's text does not hold the text.</summary>
    NotContains,

    /// <summary>The cell's text begins with the text.</summary>
    BeginsWith,

    /// <summary>The cell's text ends with the text.</summary>
    EndsWith,
}

/// <summary>The days a <see cref="DateCondition"/> holds on (ADR-0770), counted from the Sheet Day; a week begins on Sunday.</summary>
public enum ConditionPeriod
{
    /// <summary>The day before the Sheet Day.</summary>
    Yesterday,

    /// <summary>The Sheet Day.</summary>
    Today,

    /// <summary>The day after the Sheet Day.</summary>
    Tomorrow,

    /// <summary>The Sheet Day and the six days before it.</summary>
    Last7Days,

    /// <summary>The week before the Sheet Day's.</summary>
    LastWeek,

    /// <summary>The Sheet Day's week.</summary>
    ThisWeek,

    /// <summary>The week after the Sheet Day's.</summary>
    NextWeek,

    /// <summary>The month before the Sheet Day's.</summary>
    LastMonth,

    /// <summary>The Sheet Day's month.</summary>
    ThisMonth,

    /// <summary>The month after the Sheet Day's.</summary>
    NextMonth,
}

/// <summary>
/// What a <see cref="ConditionalFormat"/> asks of each cell it applies to (ADR-0770). An operand and a Formula are in
/// invariant syntax, beginning with <c>=</c>: <c>=5</c>, <c>="late"</c>, <c>=$B$1</c>. A relative Reference in one is
/// written for the top-left corner of the rule's ranges taken together, and follows each cell from there.
/// </summary>
public abstract record FormatCondition
{
    private protected FormatCondition()
    {
    }

    /// <summary>Its name in a Sheet Document, and in the TypeScript engine.</summary>
    internal abstract string Kind { get; }

    /// <summary>Whether it reads all the ranges the rule applies to: duplicates, top and bottom, the average, a colour scale.</summary>
    internal virtual bool ReadsItsRanges => false;

    /// <summary>The Formula Excel judges it by for <paramref name="cell"/>, or <see langword="null"/> where it reads all the rule's ranges.</summary>
    internal virtual string? JudgedBy(string cell) => null;

    /// <summary>It with each Formula it holds mapped; the same instance where none changed.</summary>
    internal virtual FormatCondition MapFormulas(Func<string, string> map) => this;

    /// <summary>It checked, its Formulas as the engine writes them.</summary>
    internal virtual FormatCondition Checked() => this;

    private protected static T Defined<T>(T value, string parameter) where T : struct, Enum =>
        Enum.IsDefined(value) ? value : throw new ArgumentOutOfRangeException(parameter, value, $"Not a {typeof(T).Name}.");
}

/// <summary>The cell compared with one operand, or with two for <see cref="ConditionOperator.Between"/> and <see cref="ConditionOperator.NotBetween"/> (ADR-0770).</summary>
/// <param name="Operator">How it is compared.</param>
/// <param name="First">The first operand, a Formula: <c>=5</c>, <c>=$B$1</c>.</param>
/// <param name="Second">The second operand of the two that take one; <see langword="null"/> for the rest.</param>
public sealed record CellCondition(ConditionOperator Operator, string First, string? Second = null) : FormatCondition
{
    internal override string Kind => "cell";

    internal override string JudgedBy(string cell)
    {
        var first = $"({First[1..]})";
        var second = Second is null ? "" : $"({Second[1..]})";
        // Between holds between the two operands whichever is the larger (ADR-0770 section 2).
        var between = $"OR(AND({cell}>={first},{cell}<={second}),AND({cell}>={second},{cell}<={first}))";
        return Operator switch
        {
            ConditionOperator.Equal => $"={cell}={first}",
            ConditionOperator.NotEqual => $"={cell}<>{first}",
            ConditionOperator.GreaterThan => $"={cell}>{first}",
            ConditionOperator.LessThan => $"={cell}<{first}",
            ConditionOperator.GreaterThanOrEqual => $"={cell}>={first}",
            ConditionOperator.LessThanOrEqual => $"={cell}<={first}",
            ConditionOperator.Between => $"={between}",
            ConditionOperator.NotBetween => $"=NOT({between})",
            _ => throw new InvalidOperationException($"No Formula for {Operator}."),
        };
    }

    internal override FormatCondition MapFormulas(Func<string, string> map)
    {
        var first = map(First);
        var second = Second is null ? null : map(Second);
        return first == First && second == Second ? this : new CellCondition(Operator, first, second);
    }

    internal override FormatCondition Checked()
    {
        var takesTwo = Defined(Operator, nameof(Operator)) is ConditionOperator.Between or ConditionOperator.NotBetween;
        if (takesTwo != Second is not null) throw new ArgumentException($"{Operator} compares with {(takesTwo ? "two operands" : "one operand")}.", nameof(Second));
        return MapFormulas(ConditionalFormat.CheckedFormula);
    }
}

/// <summary>The cell's text looked in for a text, without regard to case (ADR-0770).</summary>
/// <param name="Operator">How it is looked for.</param>
/// <param name="Text">The text, not empty.</param>
public sealed record TextCondition(ConditionTextOperator Operator, string Text) : FormatCondition
{
    internal override string Kind => "text";

    internal override string JudgedBy(string cell)
    {
        var text = "\"" + Text.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
        return Operator switch
        {
            ConditionTextOperator.Contains => $"=NOT(ISERROR(SEARCH({text},{cell})))",
            ConditionTextOperator.NotContains => $"=ISERROR(SEARCH({text},{cell}))",
            ConditionTextOperator.BeginsWith => $"=LEFT({cell},LEN({text}))={text}",
            ConditionTextOperator.EndsWith => $"=RIGHT({cell},LEN({text}))={text}",
            _ => throw new InvalidOperationException($"No Formula for {Operator}."),
        };
    }

    internal override FormatCondition Checked()
    {
        Defined(Operator, nameof(Operator));
        ArgumentException.ThrowIfNullOrEmpty(Text);
        return this;
    }
}

/// <summary>The cell's day lies in a period counted from the Sheet Day (ADR-0770).</summary>
/// <param name="Period">The period.</param>
public sealed record DateCondition(ConditionPeriod Period) : FormatCondition
{
    internal override string Kind => "date";

    internal override string JudgedBy(string cell) => Period switch
    {
        ConditionPeriod.Yesterday => $"=INT({cell})=TODAY()-1",
        ConditionPeriod.Today => $"=INT({cell})=TODAY()",
        ConditionPeriod.Tomorrow => $"=INT({cell})=TODAY()+1",
        ConditionPeriod.Last7Days => $"=AND(TODAY()-INT({cell})<=6,INT({cell})<=TODAY())",
        ConditionPeriod.LastWeek => $"=AND(TODAY()-ROUNDDOWN({cell},0)>=(WEEKDAY(TODAY())),TODAY()-ROUNDDOWN({cell},0)<(WEEKDAY(TODAY())+7))",
        ConditionPeriod.ThisWeek => $"=AND(TODAY()-ROUNDDOWN({cell},0)<=WEEKDAY(TODAY())-1,ROUNDDOWN({cell},0)-TODAY()<=7-WEEKDAY(TODAY()))",
        ConditionPeriod.NextWeek => $"=AND(ROUNDDOWN({cell},0)-TODAY()>(7-WEEKDAY(TODAY())),ROUNDDOWN({cell},0)-TODAY()<(15-WEEKDAY(TODAY())))",
        ConditionPeriod.LastMonth => $"=AND(MONTH({cell})=MONTH(EDATE(TODAY(),0-1)),YEAR({cell})=YEAR(EDATE(TODAY(),0-1)))",
        ConditionPeriod.ThisMonth => $"=AND(MONTH({cell})=MONTH(TODAY()),YEAR({cell})=YEAR(TODAY()))",
        ConditionPeriod.NextMonth => $"=AND(MONTH({cell})=MONTH(EDATE(TODAY(),0+1)),YEAR({cell})=YEAR(EDATE(TODAY(),0+1)))",
        _ => throw new InvalidOperationException($"No Formula for {Period}."),
    };

    internal override FormatCondition Checked()
    {
        Defined(Period, nameof(Period));
        return this;
    }
}

/// <summary>The cell holds nothing, or text of spaces alone (ADR-0770); or, with <paramref name="Not"/>, something else.</summary>
/// <param name="Not">Whether it holds on every other cell instead.</param>
public sealed record BlankCondition(bool Not = false) : FormatCondition
{
    internal override string Kind => Not ? "notBlank" : "blank";

    internal override string JudgedBy(string cell) => Not ? $"=LEN(TRIM({cell}))>0" : $"=LEN(TRIM({cell}))=0";
}

/// <summary>The cell shows an Error Value (ADR-0770); or, with <paramref name="Not"/>, anything else. One that waits, <c>#GETTING_DATA</c>, is neither.</summary>
/// <param name="Not">Whether it holds on every other cell instead.</param>
public sealed record ErrorCondition(bool Not = false) : FormatCondition
{
    internal override string Kind => Not ? "notError" : "error";

    internal override string JudgedBy(string cell) => Not ? $"=NOT(ISERROR({cell}))" : $"=ISERROR({cell})";
}

/// <summary>The cell's Value stands in the rule's ranges more than once (ADR-0770); or, with <paramref name="Unique"/>, once. A blank is neither.</summary>
/// <param name="Unique">Whether it holds on the Values that stand once instead.</param>
public sealed record DuplicateCondition(bool Unique = false) : FormatCondition
{
    internal override string Kind => Unique ? "unique" : "duplicate";

    internal override bool ReadsItsRanges => true;
}

/// <summary>The cell is among the highest numbers of the rule's ranges, or the lowest, every tie of the last included (ADR-0770).</summary>
/// <param name="Rank">How many, from 1 to 1000; or what percent of them, from 1 to 100.</param>
/// <param name="Percent">Whether <paramref name="Rank"/> is a percent of the numbers.</param>
/// <param name="Bottom">Whether it is the lowest rather than the highest.</param>
public sealed record TopCondition(int Rank, bool Percent = false, bool Bottom = false) : FormatCondition
{
    internal override string Kind => "top";

    internal override bool ReadsItsRanges => true;

    internal override FormatCondition Checked()
    {
        var most = Percent ? 100 : 1000;
        if (Rank < 1 || Rank > most) throw new ArgumentOutOfRangeException(nameof(Rank), Rank, $"A {(Percent ? "percent" : "top")} rank is a whole number from 1 to {most}.");
        return this;
    }
}

/// <summary>The cell is above the average of the numbers in the rule's ranges, or below it (ADR-0770).</summary>
/// <param name="Below">Whether it is below rather than above.</param>
/// <param name="OrEqual">Whether a cell equal to the average holds too.</param>
public sealed record AverageCondition(bool Below = false, bool OrEqual = false) : FormatCondition
{
    internal override string Kind => "average";

    internal override bool ReadsItsRanges => true;
}

/// <summary>A Formula answers TRUE for the cell, or a number other than 0 (ADR-0770).</summary>
/// <param name="Formula">The Formula, written for the top-left corner of the rule's ranges: <c>=$C2&gt;100</c>.</param>
public sealed record FormulaCondition(string Formula) : FormatCondition
{
    internal override string Kind => "formula";

    internal override string JudgedBy(string cell) => Formula;

    internal override FormatCondition MapFormulas(Func<string, string> map) =>
        map(Formula) is var formula && formula == Formula ? this : new FormulaCondition(formula);

    internal override FormatCondition Checked() => MapFormulas(ConditionalFormat.CheckedFormula);
}

/// <summary>Every number of the rule's ranges, its Fill a colour between those of two or three points (ADR-0770).</summary>
/// <param name="Points">The points, the lowest first: two or three.</param>
public sealed record ColourScaleCondition(IReadOnlyList<ColourScalePoint> Points) : FormatCondition
{
    internal override string Kind => "colourScale";

    internal override bool ReadsItsRanges => true;

    internal override FormatCondition MapFormulas(Func<string, string> map)
    {
        var points = Points.Select(point => point.Formula is { } formula && map(formula) is var mapped && mapped != formula ? point.WithFormula(mapped) : point).ToList();
        return points.SequenceEqual(Points) ? this : new ColourScaleCondition(points);
    }

    internal override FormatCondition Checked()
    {
        ArgumentNullException.ThrowIfNull(Points);
        if (Points.Count is < 2 or > 3) throw new ArgumentException("A colour scale has two points or three.", nameof(Points));
        foreach (var point in Points) ArgumentNullException.ThrowIfNull(point, nameof(Points));
        return new ColourScaleCondition([.. Points]).MapFormulas(ConditionalFormat.CheckedFormula);
    }

    /// <summary>Whether two are the same points in the same order.</summary>
    public bool Equals(ColourScaleCondition? other) => other is not null && Points.SequenceEqual(other.Points);

    /// <summary>A hash of the points.</summary>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var point in Points) hash.Add(point);
        return hash.ToHashCode();
    }
}

/// <summary>Where a <see cref="ColourScalePoint"/> stands among the numbers of the rule's ranges (ADR-0770).</summary>
public enum ColourScalePosition
{
    /// <summary>At the lowest number.</summary>
    Min,

    /// <summary>At the highest number.</summary>
    Max,

    /// <summary>At a number.</summary>
    Number,

    /// <summary>A percent of the way from the lowest number to the highest.</summary>
    Percent,

    /// <summary>At a percentile of the numbers, as <c>PERCENTILE.INC</c> answers it.</summary>
    Percentile,

    /// <summary>At what a Formula answers.</summary>
    Formula,
}

/// <summary>A point of a colour scale (ADR-0770): where it stands, and the colour of a number there.</summary>
public sealed record ColourScalePoint
{
    private ColourScalePoint(ColourScalePosition at, CellColour colour, double value = 0, string? formula = null)
    {
        At = at;
        Colour = colour.IsAutomatic ? throw new ArgumentException("A colour scale's point has a colour of its own.", nameof(colour)) : colour;
        Value = value;
        Formula = formula;
    }

    /// <summary>The point at the lowest number.</summary>
    public static ColourScalePoint Min(CellColour colour) => new(ColourScalePosition.Min, colour);

    /// <summary>The point at the highest number.</summary>
    public static ColourScalePoint Max(CellColour colour) => new(ColourScalePosition.Max, colour);

    /// <summary>The point at <paramref name="value"/>.</summary>
    public static ColourScalePoint Number(double value, CellColour colour) =>
        double.IsFinite(value) ? new(ColourScalePosition.Number, colour, value) : throw new ArgumentOutOfRangeException(nameof(value), value, "A colour scale's point stands at a finite number.");

    /// <summary>The point <paramref name="value"/> percent of the way from the lowest number to the highest, 0 to 100.</summary>
    public static ColourScalePoint Percent(double value, CellColour colour) => new(ColourScalePosition.Percent, colour, Share(value));

    /// <summary>The point at a percentile of the numbers, 0 to 100.</summary>
    public static ColourScalePoint Percentile(double value, CellColour colour) => new(ColourScalePosition.Percentile, colour, Share(value));

    /// <summary>The point at what <paramref name="formula"/> answers, a Formula in invariant syntax beginning with <c>=</c>.</summary>
    public static ColourScalePoint AtFormula(string formula, CellColour colour) =>
        new(ColourScalePosition.Formula, colour, formula: formula ?? throw new ArgumentNullException(nameof(formula)));

    /// <summary>Where it stands.</summary>
    public ColourScalePosition At { get; }

    /// <summary>The colour of a number there.</summary>
    public CellColour Colour { get; }

    /// <summary>The number, the percent or the percentile it stands at; 0 for a point that stands at none of them.</summary>
    public double Value { get; }

    /// <summary>The Formula it stands at, or <see langword="null"/> for a point of any other kind.</summary>
    public string? Formula { get; }

    internal ColourScalePoint WithFormula(string formula) => new(At, Colour, formula: formula);

    private static double Share(double value) =>
        value is >= 0 and <= 100 ? value : throw new ArgumentOutOfRangeException(nameof(value), value, "A colour scale's percent and its percentile are from 0 to 100.");
}
