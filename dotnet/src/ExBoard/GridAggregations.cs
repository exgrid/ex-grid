namespace ExBoard;

using ExGrid;

/// <summary>A grid column's aggregation as a Board writes it (ADR-0801, ADR-0802).</summary>
internal static class GridAggregations
{
    internal static string Written(ShapedAggregation aggregation) => aggregation switch
    {
        ShapedAggregation.Sum => "sum",
        ShapedAggregation.Count => "count",
        ShapedAggregation.Average => "average",
        ShapedAggregation.Max => "max",
        ShapedAggregation.Min => "min",
        ShapedAggregation.RatioOfSums => "ratioOfSums",
        _ => throw new InvalidOperationException($"Internal: a grid shows no {aggregation}."),
    };
}
