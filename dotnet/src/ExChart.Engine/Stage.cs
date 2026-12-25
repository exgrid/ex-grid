namespace ExChart.Engine;

/// <summary>The form Stages are drawn in (ADR-0952).</summary>
public enum StageShape
{
    /// <summary>The first stage stands at the beginning of the way they run: at the top, or on the left.</summary>
    Funnel,

    /// <summary>It stands at the end of it: at the foot, or on the right.</summary>
    Pyramid,
}

/// <summary>How the Stages of a chart are drawn, and what their values are (ADR-0952). They run down the page where the axis does, and across it otherwise.</summary>
public sealed record StageDrawing
{
    /// <summary>The form; a funnel by default.</summary>
    public StageShape As { get; init; }

    /// <summary>What the values are, which the tooltip and the summary say, such as <c>Requests</c>. <c>Value</c> by default.</summary>
    public string Title { get; init; } = Stages.Untitled;
}

/// <summary>What a text of a chart of Stages says (ADR-0952).</summary>
public enum StageSays
{
    /// <summary>A line of a stage's name.</summary>
    Name,

    /// <summary>A value.</summary>
    Value,

    /// <summary>A share of the stage before.</summary>
    Share,
}

/// <summary>A text of a chart of Stages (ADR-0952).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start, its middle or its end.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>.</param>
/// <param name="Says">What it says.</param>
public sealed record StageText(string Text, double X, double Y, LabelAnchor Anchor, StageSays Says);

/// <summary>A place on the chart, in CSS pixels (ADR-0952).</summary>
/// <param name="X">How far across it is.</param>
/// <param name="Y">How far down it is.</param>
public readonly record struct StageCorner(double X, double Y);

/// <summary>A Stage as drawn (ADR-0952).</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Point">Its place among its series' points.</param>
/// <param name="Stage">The stage, as its place among the axis' names.</param>
/// <param name="Value">Its value; null where it has none that can be drawn.</param>
/// <param name="OfBefore">Its share of the stage before; null where there is none.</param>
/// <param name="OfFirst">Its share of the first stage; null where there is none.</param>
/// <param name="Bar">Its bar; null where it has no value.</param>
/// <param name="Join">The corners of the shape from the bar of the stage before to its own, in their order round it; none where one of the two has no bar.</param>
/// <param name="Middle">The middle of the place it has, whether or not a bar stands there.</param>
/// <param name="Texts">Its value and its share of the stage before, where there is room.</param>
public sealed record PlacedStage(string SeriesId, int Point, int Stage, ChartValue? Value, double? OfBefore, double? OfFirst, Box? Bar, EquatableList<StageCorner> Join, StageCorner Middle,
    EquatableList<StageText> Texts);

/// <summary>A chart of Stages, laid out (ADR-0952).</summary>
/// <param name="As">The form.</param>
/// <param name="Title">What the values are.</param>
/// <param name="Down">Whether the stages run down the page, and across it otherwise.</param>
/// <param name="Stages">The stages of each series drawn, series by series in the axis' order.</param>
/// <param name="Names">The names of the stages, where there is room.</param>
public sealed record PlacedStages(StageShape As, string Title, bool Down, EquatableList<PlacedStage> Stages, EquatableList<StageText> Names);
