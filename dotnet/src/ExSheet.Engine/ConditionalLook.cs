namespace ExSheet.Engine;

/// <summary>
/// What a Conditional Format shows on a cell its condition holds for (CONTEXT.md, Conditional Look; ADR-0770): the parts
/// of a Cell Format it sets, each <see langword="null"/> where it leaves the cell's own. Painted over the Cell Format,
/// never recorded in it.
/// </summary>
public sealed record ConditionalLook
{
    /// <summary>The look that sets nothing.</summary>
    public static ConditionalLook None { get; } = new();

    /// <summary>The Number Format the cell's text is written under.</summary>
    public NumberFormat? NumberFormat { get; init; }

    /// <summary>The Font's colour; Automatic sets none.</summary>
    public CellColour? FontColour
    {
        get;
        init => field = value is { IsAutomatic: true } ? null : value;
    }

    /// <summary>Bold on, or off.</summary>
    public bool? Bold { get; init; }

    /// <summary>Italic on, or off.</summary>
    public bool? Italic { get; init; }

    /// <summary>A single underline on, or off.</summary>
    public bool? Underline { get; init; }

    /// <summary>Strikethrough on, or off.</summary>
    public bool? Strikethrough { get; init; }

    /// <summary>The Fill; no Fill sets none.</summary>
    public CellFill? Fill
    {
        get;
        init => field = value is { IsNone: true } ? null : value;
    }

    /// <summary>The line on the cell's top side; no line sets none, as on every side.</summary>
    public BorderLine? Top
    {
        get;
        init => field = value is { IsNone: true } ? null : value;
    }

    /// <summary>The line on the cell's right side.</summary>
    public BorderLine? Right
    {
        get;
        init => field = value is { IsNone: true } ? null : value;
    }

    /// <summary>The line on the cell's bottom side.</summary>
    public BorderLine? Bottom
    {
        get;
        init => field = value is { IsNone: true } ? null : value;
    }

    /// <summary>The line on the cell's left side.</summary>
    public BorderLine? Left
    {
        get;
        init => field = value is { IsNone: true } ? null : value;
    }

    /// <summary>Whether it sets no part.</summary>
    public bool IsEmpty => this == None;

    /// <summary>Whether it sets a line on any side.</summary>
    public bool SetsBorders => Top is not null || Right is not null || Bottom is not null || Left is not null;

    /// <summary>This look, with each part it leaves taken from <paramref name="later"/>: the first rule to set a part decides it (ADR-0770 section 2).</summary>
    internal ConditionalLook Before(ConditionalLook later) => new()
    {
        NumberFormat = NumberFormat ?? later.NumberFormat,
        FontColour = FontColour ?? later.FontColour,
        Bold = Bold ?? later.Bold,
        Italic = Italic ?? later.Italic,
        Underline = Underline ?? later.Underline,
        Strikethrough = Strikethrough ?? later.Strikethrough,
        Fill = Fill ?? later.Fill,
        Top = Top ?? later.Top,
        Right = Right ?? later.Right,
        Bottom = Bottom ?? later.Bottom,
        Left = Left ?? later.Left,
    };
}
