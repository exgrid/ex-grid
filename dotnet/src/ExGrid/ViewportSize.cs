namespace ExGrid;

/// <summary>
/// One axis of the Viewport: a declared number of pixels, or <see cref="Stretch"/> — the
/// Consumer sizes the box in CSS however it likes and the browser's report <em>is</em>
/// the size (ADR-0028) — or, for the grid's height, <see cref="Rows"/>. A type rather than a flag, so the contradiction
/// "<c>ViewportHeight=480 FillViewport=true</c>" cannot be written at all — the same
/// reason Source-plus-Window is refused by name (ADR-0001).
///
/// <para>The implicit conversion keeps <c>ViewportHeight="480"</c> compiling unchanged.
/// A declared size is validated as a number a Consumer wrote; under Stretch a reported
/// zero is a hidden tab, not a bug — the refusal keys on which of the two it was.</para>
/// </summary>
public readonly record struct ViewportSize
{
    private readonly double _px;
    private readonly bool _stretch;
    private readonly bool _rows;

    private ViewportSize(double px, bool stretch = false, bool rows = false)
    {
        _px = px;
        _stretch = stretch;
        _rows = rows;
    }

    /// <summary>The element's size is whatever the CSS makes it, observed rather than
    /// asserted. The arithmetic still never reads the DOM; it is told (ADR-0028).</summary>
    public static ViewportSize Stretch { get; } = new(0, stretch: true);

    /// <summary>A declared size in pixels — what keeps <c>ViewportHeight="480"</c>
    /// compiling. It is validated where the grid uses it, as a number the Consumer
    /// wrote.</summary>
    public static implicit operator ViewportSize(double px) => new(px);

    /// <summary>For the grid's <c>ViewportHeight</c>: as tall as its rows, up to 600 pixels, past which it scrolls
    /// (ADR-1021). Worked out from what the source says of its rows, and never measured.</summary>
    public static ViewportSize Rows { get; } = RowsUpTo(600);

    /// <summary><see cref="Rows"/> with another most: the grid is as tall as its rows up to <paramref name="px"/> pixels,
    /// its header and scrollbar included, and a result that needs more scrolls in a Viewport of that height (ADR-1021).</summary>
    public static ViewportSize RowsUpTo(double px) => double.IsFinite(px) && px > 0
        ? new(px, rows: true)
        : throw new ArgumentOutOfRangeException(nameof(px), px, "The most a Viewport as tall as its rows comes to is a finite, positive number of pixels (ADR-1021).");

    /// <summary>Whether this axis is <see cref="Stretch"/>: sized by the CSS and taken from
    /// the browser's report rather than declared.</summary>
    public bool IsStretch => _stretch;

    /// <summary>Whether this axis is as tall as the rows need: <see cref="Rows"/> or <see cref="RowsUpTo"/>.</summary>
    public bool IsRows => _rows;

    /// <summary>The declared pixels. Only meaningful when neither <see cref="IsStretch"/> nor <see cref="IsRows"/> —
    /// reading it under either is a caller bug, refused rather than answered with 0.</summary>
    public double Px => _stretch ? throw new InvalidOperationException("A Stretch Viewport has no declared size; the browser's report is the size (ADR-0028).")
        : _rows ? throw new InvalidOperationException("ViewportSize.Rows declares no size: it is as tall as ExGrid's rows, and ExGrid's ViewportHeight alone takes it (ADR-1021).")
        : _px;

    /// <summary>The most pixels a Viewport as tall as its rows comes to.</summary>
    internal double RowsMostPx => _rows ? _px : throw new InvalidOperationException("This Viewport is not as tall as its rows (ADR-1021).");

    /// <summary><c>Stretch</c>, the most a Viewport as tall as its rows comes to as <c>Rows up to 600px</c>, or the declared
    /// size written as <c>480px</c>, culture-invariantly.</summary>
    public override string ToString() => _stretch ? "Stretch" : FormattableString.Invariant($"{(_rows ? "Rows up to " : "")}{_px}px");
}
