using System.Globalization;
using System.Text.Json;

namespace ExSheet.Engine;

/// <summary>The parts of a Cell Format a Sheet Document writes the same wherever one stands: a colour and a line (ADR-0071, ADR-0770).</summary>
internal static class CellFormatJson
{
    /// <summary>A cell's line on <paramref name="side"/>, by its style in Excel's file's name for it, and its colour where it is not Automatic; nothing for no line.</summary>
    public static void WriteSide(Utf8JsonWriter json, string side, BorderLine line)
    {
        if (line.IsNone) return;
        json.WriteStartObject(side);
        json.WriteString("style", LineStyleName(line.Style));
        if (!line.Colour.IsAutomatic) json.WriteString("color", ColourText(line.Colour));
        json.WriteEndObject();
    }

    /// <summary>A colour as <c>#RRGGBB</c>.</summary>
    public static string ColourText(CellColour colour) => "#" + colour.Rgb.ToString("X6", CultureInfo.InvariantCulture);

    /// <summary>A number format's code, as a document records one.</summary>
    public static NumberFormat ReadFormat(JsonElement value) =>
        value.ValueKind == JsonValueKind.String && NumberFormat.TryParse(value.GetString()!, out var parsed, out _)
            ? parsed
            : throw new SheetDocumentException($"'{value}' is not a number format this version reads.");

    /// <summary>
    /// A colour as version 8 records it: <c>"automatic"</c> or <c>"#RRGGBB"</c>. Any other kind —
    /// an <c>.xlsx</c> theme colour, a colour's name — is refused by name, never guessed at
    /// (ADR-0048, 2026-09-30).
    /// </summary>
    public static CellColour ReadColour(JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.String)
        {
            var text = value.GetString();
            if (text == "automatic") return CellColour.Automatic;
            if (CellColour.FromHex(text) is { } rgb) return rgb;
        }
        throw new SheetDocumentException($"'{value}' is not a colour a Sheet Document records: a colour is \"automatic\" or \"#RRGGBB\", and no other kind is read.");
    }

    /// <summary>Reads what <see cref="WriteSide"/> writes.</summary>
    public static BorderLine ReadSide(string side, JsonElement line)
    {
        if (line.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{line}' is not the line on a cell's {side} side.");
        BorderLineStyle? style = null;
        var colour = CellColour.Automatic;
        foreach (var property in line.EnumerateObject())
        {
            switch (property.Name)
            {
                case "style":
                    style = property.Value.ValueKind == JsonValueKind.String && LineStyleOf(property.Value.GetString()!) is { } named
                        ? named
                        : throw new SheetDocumentException($"'{property.Value}' is not one of Excel's thirteen line styles.");
                    break;
                case "color":
                    colour = ReadColour(property.Value);
                    break;
                default:
                    throw new SheetDocumentException($"'{property.Name}' is not part of a Border: its line style and its colour.");
            }
        }
        if (style is not { } recorded) throw new SheetDocumentException($"The line on a cell's {side} side says no line style.");
        return new BorderLine(recorded, colour);
    }

    /// <summary>The names Excel's own file gives the thirteen line styles (<c>ST_BorderStyle</c>).</summary>
    private static readonly (BorderLineStyle Style, string Name)[] LineStyleNames =
    [
        (BorderLineStyle.Hair, "hair"),
        (BorderLineStyle.Thin, "thin"),
        (BorderLineStyle.Medium, "medium"),
        (BorderLineStyle.Thick, "thick"),
        (BorderLineStyle.Double, "double"),
        (BorderLineStyle.Dotted, "dotted"),
        (BorderLineStyle.Dashed, "dashed"),
        (BorderLineStyle.DashDot, "dashDot"),
        (BorderLineStyle.DashDotDot, "dashDotDot"),
        (BorderLineStyle.MediumDashed, "mediumDashed"),
        (BorderLineStyle.MediumDashDot, "mediumDashDot"),
        (BorderLineStyle.MediumDashDotDot, "mediumDashDotDot"),
        (BorderLineStyle.SlantedDashDot, "slantDashDot"),
    ];

    private static string LineStyleName(BorderLineStyle style) => LineStyleNames.First(n => n.Style == style).Name;

    private static BorderLineStyle? LineStyleOf(string name) =>
        LineStyleNames.FirstOrDefault(n => string.Equals(n.Name, name, StringComparison.Ordinal)) is { Name: not null } found ? found.Style : null;
}
