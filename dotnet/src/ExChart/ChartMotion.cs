namespace ExChart;

/// <summary>
/// How a chart moves when its values change (ADR-0963). Each frame is a chart of values between the two, on the axes the chart now has, and everything written
/// is what it now says from the first of them. A reader who asked their system for less motion sees none.
/// </summary>
public sealed record ChartMotion
{
    // What starts by itself and goes on for longer owes its reader a way to stop it (WCAG 2.2.2).
    private static readonly TimeSpan s_longest = TimeSpan.FromSeconds(5);

    /// <summary>How long a change takes: above zero and at most five seconds, 400 milliseconds by default.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to zero or less, or to more than five seconds.</exception>
    public TimeSpan Duration
    {
        get;
        init => field = value > TimeSpan.Zero && value <= s_longest ? value
            : throw new ArgumentOutOfRangeException(nameof(value), value, "A chart's motion takes above 0 and at most 5000 ms (ADR-0963).");
    } = TimeSpan.FromMilliseconds(400);

    /// <summary>Whether the chart's first drawing is uncovered along its axis in that time, each mark in its place and at its value. False by default.</summary>
    public bool Opening { get; init; }
}
