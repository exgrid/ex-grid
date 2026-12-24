namespace ExSheet.Engine;

/// <summary>What a <see cref="ScalePlace"/> stands at (ADR-0770, ADR-0772).</summary>
public enum ScalePosition
{
    /// <summary>A Data Bar's end alone: the lowest (highest) number or 0, whichever is lower (higher).</summary>
    Auto,

    /// <summary>The lowest number.</summary>
    Min,

    /// <summary>The highest number.</summary>
    Max,

    /// <summary>A number.</summary>
    Number,

    /// <summary>A percent of the way from the lowest number to the highest.</summary>
    Percent,

    /// <summary>A percentile of the numbers, as <c>PERCENTILE.INC</c> answers it.</summary>
    Percentile,

    /// <summary>What a Formula answers.</summary>
    Formula,
}

/// <summary>A place among the numbers of a rule's ranges (ADR-0770, ADR-0772): a colour scale's point, a Data Bar's end or an Icon Set's step stands at one.</summary>
public sealed record ScalePlace
{
    private ScalePlace(ScalePosition at, double value = 0, string? formula = null)
    {
        At = at;
        Value = value;
        Formula = formula;
    }

    /// <summary>A Data Bar's automatic end: the lowest (highest) number or 0, whichever is lower (higher).</summary>
    public static ScalePlace Auto { get; } = new(ScalePosition.Auto);

    /// <summary>The lowest number.</summary>
    public static ScalePlace Min { get; } = new(ScalePosition.Min);

    /// <summary>The highest number.</summary>
    public static ScalePlace Max { get; } = new(ScalePosition.Max);

    /// <summary>The place at <paramref name="value"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException">It is not finite.</exception>
    public static ScalePlace Number(double value) =>
        double.IsFinite(value) ? new(ScalePosition.Number, value) : throw new ArgumentOutOfRangeException(nameof(value), value, "A place among numbers is a finite number.");

    /// <summary>The place <paramref name="value"/> percent of the way from the lowest number to the highest.</summary>
    /// <exception cref="ArgumentOutOfRangeException">It is not from 0 to 100.</exception>
    public static ScalePlace Percent(double value) => new(ScalePosition.Percent, Share(value));

    /// <summary>The place at a percentile of the numbers.</summary>
    /// <exception cref="ArgumentOutOfRangeException">It is not from 0 to 100.</exception>
    public static ScalePlace Percentile(double value) => new(ScalePosition.Percentile, Share(value));

    /// <summary>The place at what <paramref name="formula"/> answers, a Formula in invariant syntax beginning with <c>=</c>.</summary>
    public static ScalePlace AtFormula(string formula) => new(ScalePosition.Formula, formula: formula ?? throw new ArgumentNullException(nameof(formula)));

    /// <summary>What it stands at.</summary>
    public ScalePosition At { get; }

    /// <summary>The number, the percent or the percentile; 0 for a place that stands at none of them.</summary>
    public double Value { get; }

    /// <summary>The Formula, or <see langword="null"/> for a place of any other kind.</summary>
    public string? Formula { get; }

    /// <summary>It with its Formula mapped; the same instance where that did not change.</summary>
    internal ScalePlace MapFormula(Func<string, string> map) =>
        Formula is { } formula && map(formula) is var mapped && mapped != formula ? AtFormula(mapped) : this;

    private static double Share(double value) =>
        value is >= 0 and <= 100 ? value : throw new ArgumentOutOfRangeException(nameof(value), value, "A percent and a percentile are from 0 to 100.");
}
