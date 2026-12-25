namespace ExChart.Engine;

/// <summary>Something that happened at a position of the chart, named in a strip above its plots (ADR-0815).</summary>
/// <param name="At">The position it stands at, in the axis' terms: a day number with its time, a number, or a label's index.</param>
/// <param name="Name">What happened, in a word or a few: "Rate cut", "Limit raised"; required.</param>
public sealed record EventMark(double At, string Name)
{
    /// <summary>The sentence or two behind the name, read under the pointer; a text of nothing is none.</summary>
    public string? Text
    {
        get;
        init => field = string.IsNullOrWhiteSpace(value) ? null : value;
    }

    /// <summary>The identity of the series whose point or bar it is about; null for every panel's, and no point's.</summary>
    public string? Series { get; init; }

    /// <summary>Its tone, or null for none.</summary>
    public ReferenceTone? Tone { get; init; }
}

/// <summary>An Event Mark the chart shows, and its place across (ADR-0815).</summary>
/// <param name="Event">Its index among the definition's Event Marks.</param>
/// <param name="X">Its place across, in pixels.</param>
public sealed record ShownEvent(int Event, double X);

/// <summary>A dot of the strip (ADR-0815), in pixels: one Event Mark, or several closer than a dot is wide.</summary>
/// <param name="X">The dot's centre across.</param>
/// <param name="Y">Its centre's height.</param>
/// <param name="Events">The Event Marks it stands for, left to right.</param>
/// <param name="Tone">Their tone, or null where they have none or differ.</param>
/// <param name="Label">Their name, or null where it found no place.</param>
/// <param name="Pole">The height the line from the dot to a name above it ends at, or null for a name beside it.</param>
public sealed record PlacedEventMark(double X, double Y, EquatableList<ShownEvent> Events, ReferenceTone? Tone, ReferenceLabel? Label, double? Pole);

/// <summary>The strip above the plots that names what happened (ADR-0815).</summary>
/// <param name="Box">Its box, as wide as the plots.</param>
/// <param name="Marks">Its dots, left to right.</param>
public sealed record EventStrip(Box Box, EquatableList<PlacedEventMark> Marks);

/// <summary>The line a named dot of the strip draws down through a panel, in pixels (ADR-0815).</summary>
/// <param name="X">Its place across.</param>
/// <param name="Y1">Its upper end's height.</param>
/// <param name="Y2">Its lower end's: the panel's foot, or the point or the bar of the series its mark is about.</param>
/// <param name="Tone">Its mark's tone, or null.</param>
public sealed record EventStem(double X, double Y1, double Y2, ReferenceTone? Tone);

/// <summary>The ring around the point of a series an Event Mark is about, in pixels (ADR-0815).</summary>
/// <param name="X">Its centre across.</param>
/// <param name="Y">Its centre's height.</param>
/// <param name="Tone">Its mark's tone, or null.</param>
public sealed record EventRing(double X, double Y, ReferenceTone? Tone);

/// <summary>The frame around the bar of a series an Event Mark is about, in pixels (ADR-0815).</summary>
/// <param name="Box">Its box, clear of the bar's own.</param>
/// <param name="Tone">Its mark's tone, or null.</param>
public sealed record EventFrame(Box Box, ReferenceTone? Tone);
