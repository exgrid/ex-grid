namespace ExChart.Engine;

/// <summary>What a series' numbers are, which decides how it is drawn (ADR-0253). Declared, never defaulted.</summary>
public enum SeriesKind
{
    /// <summary>Not declared: a series in this state is refused.</summary>
    Undeclared = 0,

    /// <summary>
    /// A quantity at an instant: points, joined only to their neighbours in the data. With a <see cref="ChartSeries.Stack"/>, an area
    /// on top of the others of it (ADR-0900).
    /// </summary>
    Level,

    /// <summary>A rate constant over an interval: a step with a filled end where it takes the value and an open end where it does not.</summary>
    RateOverInterval,

    /// <summary>A total over its interval: a step whose height is the amount per year, from zero.</summary>
    AmountPerPeriod,

    /// <summary>
    /// One thing measured on two quantities, such as a name's leverage and spread: a marker, never
    /// joined, its points neither ordered nor unique in x (ADR-0290).
    /// </summary>
    Observation,

    /// <summary>
    /// One period's open, high, low and close, and optionally its volume: a candle, never a line, its
    /// axis not from zero (ADR-0300).
    /// </summary>
    PriceRange,

    /// <summary>
    /// A quantity at a position that adds up, such as a desk's profit: a bar from zero, beside the other
    /// Amounts there or on top of the others of its <see cref="ChartSeries.Stack"/>; a missing value is no
    /// bar, never a zero (ADR-0750).
    /// </summary>
    Amount,

    /// <summary>
    /// What a position adds to the ones before it, such as what a risk factor added to a book's value: a bar from where
    /// they had come to, between the totals its points are handed or ask for (<see cref="ChartPoint.Part"/>, ADR-0751).
    /// </summary>
    Change,

    /// <summary>
    /// Many values at one position, such as the days of a desk, said by their quartiles, their median and how far they reach: a box with whiskers, its axis not
    /// from zero (<see cref="ChartSeries.Distribution"/>, ADR-0907).
    /// </summary>
    Distribution,

    /// <summary>
    /// Two values at one position and what lies between them: a bar from the lower to the higher, or two marks where its ends have names, its axis not from
    /// zero (<see cref="ChartSeries.Spans"/>, ADR-0908).
    /// </summary>
    Span,

    /// <summary>
    /// One thing measured on several quantities, a value for each name of the axis: a line across their scales, or a dot in the plot of every two of them
    /// (<see cref="ChartSeries.Profiles"/>, ADR-0949).
    /// </summary>
    Profile,

    /// <summary>A quantity that adds up, and its place in a tree of names: a rectangle or an arc as large as its value (<see cref="ChartSeries.Parts"/>, ADR-0950).</summary>
    Part,

    /// <summary>A quantity that adds up and goes from one place to another: a band as wide as its value (<see cref="ChartSeries.Flows"/>, ADR-0951).</summary>
    Flow,

    /// <summary>How much of something got as far as its position, of what was at the one before: a bar as wide as its value, in a funnel or a pyramid (ADR-0952).</summary>
    Stage,

    /// <summary>One thing by its name, which Edges join to others: a box in a tree or a dot in a network, where the chart places it (<see cref="ChartSeries.Nodes"/>, ADR-0954).</summary>
    Node,

    /// <summary>Something that runs from one moment to another, in a row of its own name: a bar as long as it takes, or a diamond at a moment (<see cref="ChartSeries.Tasks"/>, ADR-0962).</summary>
    Task,
}

/// <summary>What a point of a Change is in its walk (ADR-0751).</summary>
public enum WalkPart
{
    /// <summary>What the position adds to where the walk stood.</summary>
    Change,

    /// <summary>What the walk stands at, handed in: an opening, a subtotal or a closing value. The walk goes on from it.</summary>
    Total,

    /// <summary>What the walk has come to, added up by the chart; the point has no value.</summary>
    Sum,
}

/// <summary>What a bar stands for: an Amount's value, or a step of a Change's walk (ADR-0751).</summary>
public enum BarRole
{
    /// <summary>An Amount's value.</summary>
    Amount,

    /// <summary>A change above zero.</summary>
    Rise,

    /// <summary>A change below zero.</summary>
    Fall,

    /// <summary>A change of zero.</summary>
    Unchanged,

    /// <summary>A total, handed in or added up.</summary>
    Total,
}

/// <summary>Which interval a step's point stands for.</summary>
public enum StepSide
{
    /// <summary>(tᵢ₋₁, tᵢ]: the value holds up to and at its own point.</summary>
    Preceding,

    /// <summary>[tᵢ, tᵢ₊₁): the value holds from its own point to the next.</summary>
    Following,
}

/// <summary>The vertical axis a series reads on.</summary>
public enum AxisSide
{
    /// <summary>The left axis.</summary>
    Left,

    /// <summary>The right axis.</summary>
    Right,
}

/// <summary>How an axis places its positions (ADR-0251); a vertical axis is proportional or logarithmic (ADR-0290).</summary>
public enum AxisScale
{
    /// <summary>Proportional to the positions: dates by their day, numbers by their value.</summary>
    Proportional,

    /// <summary>Evenly spaced, in the declared order.</summary>
    Categories,

    /// <summary>Proportional to the logarithm of the positions, which must all be above zero (ADR-0290).</summary>
    Logarithmic,
}

/// <summary>What the horizontal positions are.</summary>
public enum AxisValues
{
    /// <summary>Dates, each position a <see cref="DateOnly.DayNumber"/>, with the time of that day as its fraction (ADR-0816).</summary>
    Dates,

    /// <summary>Numbers, such as tenor years declared per column.</summary>
    Numbers,

    /// <summary>Labels, each position its index in the declared order.</summary>
    Labels,
}

/// <summary>
/// The period candles merge into past the plot's pixels (ADR-0302): each is the market's own,
/// so a merged candle is the hour's, the week's or the month's bar, never an arbitrary run of rows.
/// One within the day is counted from the day's open, the earliest time of day of the series' rows, to the quarter of an hour.
/// </summary>
public enum CandlePeriod
{
    /// <summary>One candle a row, as handed in.</summary>
    Row,

    /// <summary>A week, Monday to Sunday.</summary>
    Week,

    /// <summary>A calendar month.</summary>
    Month,

    /// <summary>A calendar quarter.</summary>
    Quarter,

    /// <summary>A calendar year.</summary>
    Year,

    /// <summary>One minute.</summary>
    Minute,

    /// <summary>Five minutes.</summary>
    FiveMinutes,

    /// <summary>A quarter of an hour.</summary>
    FifteenMinutes,

    /// <summary>Half an hour.</summary>
    HalfHour,

    /// <summary>An hour from the day's open: 09:30 to 10:30 where the day opens at half past nine.</summary>
    Hour,

    /// <summary>Four hours from the day's open, the day's last candle being what is left of it.</summary>
    FourHours,

    /// <summary>A day, midnight to midnight by the clock of the series' positions.</summary>
    Day,
}

/// <summary>Which of a series' points carries a label (ADR-0813).</summary>
public enum LabelAt
{
    /// <summary>Its first point.</summary>
    First,

    /// <summary>Its last point.</summary>
    Last,

    /// <summary>The one drawn highest.</summary>
    Highest,

    /// <summary>The one drawn lowest.</summary>
    Lowest,

    /// <summary>Every point.</summary>
    All,
}

/// <summary>What a label says (ADR-0813).</summary>
public enum LabelText
{
    /// <summary>The series' name.</summary>
    Series,

    /// <summary>The point's own name, or its position as the axis writes it.</summary>
    Name,

    /// <summary>Its value, as the tooltip writes it.</summary>
    Value,
}

/// <summary>The axis a Reference Line stands on (ADR-0814).</summary>
public enum ReferenceAxis
{
    /// <summary>The left axis of its panel.</summary>
    Left,

    /// <summary>The right axis of its panel.</summary>
    Right,

    /// <summary>The axis of the positions, across: a date, a number or a category.</summary>
    Positions,
}

/// <summary>What a Reference Line means, in the grid's own words (ADR-0006), which the theme gives a look (ADR-0814).</summary>
public enum ReferenceTone
{
    /// <summary>What is to be stayed clear of, such as a limit's breach.</summary>
    Negative,

    /// <summary>What is aimed at.</summary>
    Positive,
}

/// <summary>Which part of a label's text stands at its place across (ADR-0813).</summary>
public enum LabelAnchor
{
    /// <summary>The text starts there.</summary>
    Start,

    /// <summary>It is centred there.</summary>
    Middle,

    /// <summary>It ends there.</summary>
    End,
}

/// <summary>How a series' Interval is drawn (ADR-0303): the data is the same either way.</summary>
public enum IntervalStyle
{
    /// <summary>A vertical whisker with a cap at each bound, at each point.</summary>
    Whiskers,

    /// <summary>A band between the lower and the upper bounds, joining only neighbours.</summary>
    Band,
}
