using ExChart.Engine;
using ExPivot.Engine;

namespace ExPivot.Chart;

/// <summary>What a Value Field's figures are drawn as (ADR-0752 §4).</summary>
public enum PivotChartKind
{
    /// <summary>An Amount: a bar from zero (ADR-0750).</summary>
    Amount,

    /// <summary>A Level: a line.</summary>
    Level,
}

/// <summary>What stands across the chart (ADR-0752 §6).</summary>
public enum PivotChartAcross
{
    /// <summary>The names of the report's rows, in the report's order.</summary>
    Names,

    /// <summary>The dates or numbers a single row field's Items stand for, each at its own value.</summary>
    Values,
}

/// <summary>A Value Field of the layout, as <see cref="PivotChartOptions.ValueField"/> is asked about it.</summary>
/// <param name="Index">Its place in the layout's Values.</param>
/// <param name="Field">The Pivot Field's name.</param>
/// <param name="Caption">Its caption in the report.</param>
/// <param name="Aggregation">How the records at a cell are summarised.</param>
/// <param name="ShowValuesAs">How the figures are shown after it.</param>
public sealed record PivotChartValueField(int Index, string Field, string Caption, PivotAggregation Aggregation, PivotShowValuesAs ShowValuesAs);

/// <summary>How one Value Field is drawn, where it differs from the chart's own choices.</summary>
public sealed record PivotChartValueOptions
{
    /// <summary>Whether it is drawn at all.</summary>
    public bool Shown { get; init; } = true;

    /// <summary>What its figures are drawn as; the chart's <see cref="PivotChartOptions.Kind"/> when left out.</summary>
    public PivotChartKind? Kind { get; init; }

    /// <summary>Whether its column Items stand on top of one another; the chart's <see cref="PivotChartOptions.Stack"/>
    /// when left out.</summary>
    public bool? Stack { get; init; }

    /// <summary>The panel it is drawn in, shared with every other Value Field that names it; one of its own when left out.</summary>
    public string? Panel { get; init; }

    /// <summary>The side its axis stands on.</summary>
    public AxisSide Axis { get; init; } = AxisSide.Left;

    /// <summary>Whether a Level's axis reaches zero; it does when left out. An Amount's always does.</summary>
    public bool? FromZero { get; init; }
}

/// <summary>How a Pivot Chart is made. A property left as it is takes the default its comment names.</summary>
public sealed record PivotChartOptions
{
    /// <summary>
    /// The report's display settings: its culture, its words and its Order Key policies, as the application gives them to
    /// its component. The label geometry and the Change Highlight's duration are not used.
    /// <see cref="PivotReportSettings.From(PivotOptions)"/> of a new <see cref="PivotOptions"/> when left out.
    /// </summary>
    public PivotReportSettings? Settings { get; init; }

    /// <summary>The cap on the answer's leaves, as a report's request carries it (ADR-0066); the request's default when left out.</summary>
    public int? MaxLeaves { get; init; }

    /// <summary>What the figures are drawn as.</summary>
    public PivotChartKind Kind { get; init; } = PivotChartKind.Amount;

    /// <summary>Whether the column Items of each Value Field stand on top of one another, for the figures that add up to
    /// the row's (ADR-0752 §5); side by side when false.</summary>
    public bool Stack { get; init; }

    /// <summary>What stands across.</summary>
    public PivotChartAcross Across { get; init; } = PivotChartAcross.Names;

    /// <summary>Whether the positions run down the chart's side and the bars lie across it (ADR-0753).</summary>
    public bool Down { get; init; }

    /// <summary>How each Value Field is drawn where it differs, asked by the Value Field itself, since the user moves them.
    /// Null answered draws it as the chart's own choices say.</summary>
    public Func<PivotChartValueField, PivotChartValueOptions?>? ValueField { get; init; }
}

/// <summary>The cell of the report a bar or a point was read from.</summary>
/// <param name="Row">Its row.</param>
/// <param name="ValueColumn">Its value column's index, as <see cref="PivotReportMetadata.DetailsQuery"/> takes it.</param>
/// <param name="Column">Its value column.</param>
/// <param name="ValueField">The Value Field it shows, by its place in the layout's Values.</param>
public sealed record PivotChartCell(PivotDisplayRow Row, int ValueColumn, PivotDisplayColumn Column, int ValueField);

/// <summary>Why a chart was not made (ADR-0752).</summary>
public enum PivotChartRefusal
{
    /// <summary>The report source refused the report: its caps, an Order Key that failed, a server that did not answer.
    /// <see cref="PivotChartException.SourceRefusal"/> holds its own refusal.</summary>
    Source,

    /// <summary>The report has more rows than a chart is read from, 1,048,576.</summary>
    TooManyRows,
}

/// <summary>A Pivot Chart not made, refused by name.</summary>
public sealed class PivotChartException : Exception
{
    /// <summary>A refusal for <paramref name="reason"/>, saying <paramref name="message"/>, with the report source's own
    /// refusal where it gave one.</summary>
    public PivotChartException(PivotChartRefusal reason, string message, PivotReportRefusal? sourceRefusal = null)
        : base(message)
    {
        Reason = reason;
        SourceRefusal = sourceRefusal;
    }

    /// <summary>Why.</summary>
    public PivotChartRefusal Reason { get; }

    /// <summary>The report source's own refusal, when it refused.</summary>
    public PivotReportRefusal? SourceRefusal { get; }
}
