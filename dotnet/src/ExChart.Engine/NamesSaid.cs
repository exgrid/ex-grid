namespace ExChart.Engine;

/// <summary>What a series is at the names of an axis, said in one line: of names around a middle (ADR-0960) and on a map (ADR-0961).</summary>
internal static class NamesSaid
{
    // The most names whose values are all said, where more are said by the highest and the lowest.
    private const int MostSaid = 8;

    /// <summary>What <paramref name="s"/> is at each name of the axis, whose values are <paramref name="readings"/> in its order: every one, or of many the highest and the lowest.</summary>
    public static string Values(ChartAxis axis, ChartSeries s, IReadOnlyList<ChartValue?> readings)
    {
        var all = readings.Select((value, position) => (Position: position, Value: value)).ToList();
        string Written((int Position, ChartValue? Value) r) => $"{axis.LabelName(r.Position)} {(r.Value is { } value ? s.Write(value) : "no value")}".Trim();
        if (all.Count <= MostSaid)
            return string.Join("; ", all.Select(Written));
        var known = all.FindAll(r => r.Value is not null);
        return known.Count == 0 ? "no value to read"
            : $"highest {Written(known.MaxBy(r => r.Value!.Value.ToDouble()))}; lowest {Written(known.MinBy(r => r.Value!.Value.ToDouble()))}{(known.Count == all.Count ? "" : $"; no value at {all.Count - known.Count}")}";
    }
}
