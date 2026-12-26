namespace ExPivot.Components;

/// <summary>How a report's picture is painted (<see cref="ExPivot.PictureAsync"/>).</summary>
public sealed record PivotPictureOptions
{
    /// <summary>A title above the report; none when null.</summary>
    public string? Title { get; init; }

    /// <summary>The picture's pixels to a CSS pixel; the screen's when null.</summary>
    public double? Scale { get; init; }
}

/// <summary>A picture not painted: the report is larger than a browser's canvas holds (ADR-0886). A smaller
/// <see cref="PivotPictureOptions.Scale"/> may fit it; a longer report is for paper or a file.</summary>
public sealed class PivotPictureException : Exception
{
    /// <summary>A refusal saying <paramref name="message"/>.</summary>
    public PivotPictureException(string message)
        : base(message)
    {
    }
}
