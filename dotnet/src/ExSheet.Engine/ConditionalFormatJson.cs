using System.Text.Json;

namespace ExSheet.Engine;

/// <summary>
/// A Sheet's Conditional Formats as JSON (ADR-0770): what a Sheet Document records from version 16, and what an edit and a
/// copied block carry to the browser, one form for all three. A rule is <c>"ranges"</c>, <c>"when"</c> (its condition, by its
/// <c>"kind"</c>), <c>"look"</c> (each part it sets, and none of it where it sets none) and <c>"stop"</c> where it stops.
/// </summary>
internal static class ConditionalFormatJson
{
    /// <summary>Writes <paramref name="rules"/> as the array <paramref name="name"/> of the object being written.</summary>
    public static void Write(Utf8JsonWriter json, string name, IEnumerable<ConditionalFormat> rules)
    {
        json.WriteStartArray(name);
        foreach (var rule in rules) Write(json, rule);
        json.WriteEndArray();
    }

    /// <summary>Writes one rule as a value.</summary>
    public static void Write(Utf8JsonWriter json, ConditionalFormat rule)
    {
        json.WriteStartObject();
        SheetWire.WriteRanges(json, "ranges", rule.Ranges);
        json.WriteStartObject("when");
        WriteCondition(json, rule.Condition);
        json.WriteEndObject();
        if (!rule.Look.IsEmpty) WriteLook(json, rule.Look);
        if (rule.StopIfTrue) json.WriteBoolean("stop", true);
        json.WriteEndObject();
    }

    private static void WriteLook(Utf8JsonWriter json, ConditionalLook look)
    {
        json.WriteStartObject("look");
        if (look.NumberFormat is { } format) json.WriteString("format", format.Code);
        if (look.FontColour is { } colour) json.WriteString("color", CellFormatJson.ColourText(colour));
        if (look.Bold is { } bold) json.WriteBoolean("bold", bold);
        if (look.Italic is { } italic) json.WriteBoolean("italic", italic);
        if (look.Underline is { } underline) json.WriteBoolean("underline", underline);
        if (look.Strikethrough is { } strikethrough) json.WriteBoolean("strikethrough", strikethrough);
        if (look.Fill?.Colour is { } fill) json.WriteString("fill", CellFormatJson.ColourText(fill));
        if (look.SetsBorders)
        {
            json.WriteStartObject("borders");
            CellFormatJson.WriteSide(json, "top", look.Top ?? BorderLine.None);
            CellFormatJson.WriteSide(json, "bottom", look.Bottom ?? BorderLine.None);
            CellFormatJson.WriteSide(json, "left", look.Left ?? BorderLine.None);
            CellFormatJson.WriteSide(json, "right", look.Right ?? BorderLine.None);
            json.WriteEndObject();
        }
        json.WriteEndObject();
    }

    private static void WriteCondition(Utf8JsonWriter json, FormatCondition condition)
    {
        json.WriteString("kind", condition.Kind);
        switch (condition)
        {
            case CellCondition cell:
                json.WriteString("operator", SheetWire.Camel(cell.Operator));
                json.WriteString("first", cell.First);
                if (cell.Second is { } second) json.WriteString("second", second);
                break;
            case TextCondition text:
                json.WriteString("operator", SheetWire.Camel(text.Operator));
                json.WriteString("text", text.Text);
                break;
            case DateCondition date:
                json.WriteString("period", SheetWire.Camel(date.Period));
                break;
            case TopCondition top:
                json.WriteNumber("rank", top.Rank);
                json.WriteBoolean("percent", top.Percent);
                json.WriteBoolean("bottom", top.Bottom);
                break;
            case AverageCondition average:
                json.WriteBoolean("below", average.Below);
                json.WriteBoolean("orEqual", average.OrEqual);
                break;
            case FormulaCondition formula:
                json.WriteString("formula", formula.Formula);
                break;
            case ColourScaleCondition scale:
                json.WriteStartArray("points");
                foreach (var point in scale.Points)
                {
                    json.WriteStartObject();
                    WritePlace(json, point.Place);
                    json.WriteString("color", CellFormatJson.ColourText(point.Colour));
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                break;
            case DataBarCondition bar:
                foreach (var (name, end) in new[] { ("min", bar.Min), ("max", bar.Max) })
                {
                    json.WriteStartObject(name);
                    WritePlace(json, end);
                    json.WriteEndObject();
                }
                json.WriteString("color", CellFormatJson.ColourText(bar.Colour));
                json.WriteBoolean("gradient", bar.Gradient);
                if (bar.BorderColour is { } border) json.WriteString("borderColor", CellFormatJson.ColourText(border));
                if (bar.NegativeColour is { } negative) json.WriteString("negativeColor", CellFormatJson.ColourText(negative));
                if (bar.NegativeBorderColour is { } outline) json.WriteString("negativeBorderColor", CellFormatJson.ColourText(outline));
                json.WriteString("axis", SheetWire.Camel(bar.Axis));
                json.WriteString("axisColor", CellFormatJson.ColourText(bar.AxisColour));
                json.WriteString("direction", SheetWire.Camel(bar.Direction));
                json.WriteBoolean("showsValue", bar.ShowsValue);
                json.WriteNumber("minLength", bar.MinLength);
                json.WriteNumber("maxLength", bar.MaxLength);
                break;
            case IconSetCondition icons:
                json.WriteString("set", IconSetCondition.NameOf(icons.Set));
                json.WriteStartArray("steps");
                foreach (var step in icons.Steps)
                {
                    json.WriteStartObject();
                    WritePlace(json, step.Place);
                    json.WriteBoolean("orEqual", step.OrEqual);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                json.WriteBoolean("reversed", icons.Reversed);
                json.WriteBoolean("showsValue", icons.ShowsValue);
                if (icons.Icons is null) break;
                // An icon exchanged for none is an object that names none.
                json.WriteStartArray("icons");
                foreach (var icon in icons.Icons)
                {
                    json.WriteStartObject();
                    if (icon is { } shown)
                    {
                        json.WriteString("set", IconSetCondition.NameOf(shown.Set));
                        json.WriteNumber("index", shown.Index);
                    }
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                break;
        }
    }

    /// <summary>Writes where a point, an end or a step stands into the object being written.</summary>
    private static void WritePlace(Utf8JsonWriter json, ScalePlace place)
    {
        json.WriteString("at", SheetWire.Camel(place.At));
        if (place.Formula is { } formula) json.WriteString("formula", formula);
        else if (place.At is ScalePosition.Number or ScalePosition.Percent or ScalePosition.Percentile) json.WriteNumber("value", place.Value);
    }

    /// <summary>Reads what <see cref="Write(Utf8JsonWriter, string, IEnumerable{ConditionalFormat})"/> writes.</summary>
    /// <exception cref="SheetDocumentException">It holds anything that does not write.</exception>
    public static IReadOnlyList<ConditionalFormat> Read(JsonElement array) =>
        array.ValueKind == JsonValueKind.Array ? [.. array.EnumerateArray().Select(ReadRule)] : throw new SheetDocumentException("The Conditional Formats are not an array.");

    /// <summary>Reads one rule.</summary>
    public static ConditionalFormat ReadRule(JsonElement element)
    {
        var parts = new JsonParts(element, "a Conditional Format");
        var ranges = parts.Ranges();
        return JsonParts.Made(() =>
        {
            var when = new JsonParts(parts.Required("when"), "a Conditional Format's condition");
            var condition = ReadCondition(when);
            when.End();
            var look = parts.Optional("look") is { } given ? ReadLook(new JsonParts(given, "a Conditional Format's look")) : null;
            var stop = parts.Flag("stop", usual: false);
            parts.End();
            return new ConditionalFormat(ranges, condition, look, stop);
        });
    }

    private static FormatCondition ReadCondition(JsonParts parts)
    {
        var kind = parts.Text("kind");
        return kind switch
        {
            "cell" => new CellCondition(parts.OneOf<ConditionOperator>("operator"), parts.Text("first"), parts.Optional("second") is null ? null : parts.Text("second")),
            "text" => new TextCondition(parts.OneOf<ConditionTextOperator>("operator"), parts.Text("text")),
            "date" => new DateCondition(parts.OneOf<ConditionPeriod>("period")),
            "blank" => new BlankCondition(),
            "notBlank" => new BlankCondition(Not: true),
            "error" => new ErrorCondition(),
            "notError" => new ErrorCondition(Not: true),
            "duplicate" => new DuplicateCondition(),
            "unique" => new DuplicateCondition(Unique: true),
            "top" => new TopCondition(parts.Whole("rank"), parts.Flag("percent"), parts.Flag("bottom")),
            "average" => new AverageCondition(parts.Flag("below"), parts.Flag("orEqual")),
            "formula" => new FormulaCondition(parts.Text("formula")),
            "colourScale" => new ColourScaleCondition([.. parts.Items("points").Select(ReadPoint)]),
            "dataBar" => new DataBarCondition(CellFormatJson.ReadColour(parts.Required("color")))
            {
                Min = ReadEnd(parts.Required("min")), Max = ReadEnd(parts.Required("max")), Gradient = parts.Flag("gradient"),
                BorderColour = ReadColourIfGiven(parts, "borderColor"), NegativeColour = ReadColourIfGiven(parts, "negativeColor"),
                NegativeBorderColour = ReadColourIfGiven(parts, "negativeBorderColor"), Axis = parts.OneOf<DataBarAxis>("axis"),
                AxisColour = CellFormatJson.ReadColour(parts.Required("axisColor")), Direction = parts.OneOf<DataBarDirection>("direction"),
                ShowsValue = parts.Flag("showsValue"), MinLength = parts.Whole("minLength"), MaxLength = parts.Whole("maxLength"),
            },
            "iconSet" => new IconSetCondition(ReadIconSet(parts))
            {
                Steps = [.. parts.Items("steps").Select(ReadStep)], Reversed = parts.Flag("reversed"), ShowsValue = parts.Flag("showsValue"),
                Icons = parts.Optional("icons") is null ? null : [.. parts.Items("icons").Select(ReadIcon)],
            },
            _ => throw new SheetDocumentException($"'{kind}' is not a kind of Conditional Format this version reads."),
        };
    }

    private static ColourScalePoint ReadPoint(JsonElement element)
    {
        var parts = new JsonParts(element, "a colour scale's point");
        var colour = CellFormatJson.ReadColour(parts.Required("color"));
        var point = ReadPlace(parts) switch
        {
            { At: ScalePosition.Auto } => throw new SheetDocumentException("A colour scale's point does not stand at 'auto'."),
            { At: ScalePosition.Min } => ColourScalePoint.Min(colour),
            { At: ScalePosition.Max } => ColourScalePoint.Max(colour),
            { At: ScalePosition.Number } number => ColourScalePoint.Number(number.Value, colour),
            { At: ScalePosition.Percent } percent => ColourScalePoint.Percent(percent.Value, colour),
            { At: ScalePosition.Percentile } percentile => ColourScalePoint.Percentile(percentile.Value, colour),
            var formula => ColourScalePoint.AtFormula(formula.Formula!, colour),
        };
        parts.End();
        return point;
    }

    private static ScalePlace ReadPlace(JsonParts parts) => parts.OneOf<ScalePosition>("at") switch
    {
        ScalePosition.Auto => ScalePlace.Auto,
        ScalePosition.Min => ScalePlace.Min,
        ScalePosition.Max => ScalePlace.Max,
        ScalePosition.Number => ScalePlace.Number(parts.Number("value")),
        ScalePosition.Percent => ScalePlace.Percent(parts.Number("value")),
        ScalePosition.Percentile => ScalePlace.Percentile(parts.Number("value")),
        _ => ScalePlace.AtFormula(parts.Text("formula")),
    };

    private static ScalePlace ReadEnd(JsonElement element)
    {
        var parts = new JsonParts(element, "an end of a Data Bar");
        var place = ReadPlace(parts);
        parts.End();
        return place;
    }

    private static IconStep ReadStep(JsonElement element)
    {
        var parts = new JsonParts(element, "a step of an Icon Set");
        var step = new IconStep(ReadPlace(parts), parts.Flag("orEqual"));
        parts.End();
        return step;
    }

    private static SetIcon? ReadIcon(JsonElement element)
    {
        var parts = new JsonParts(element, "an icon of an Icon Set");
        SetIcon? icon = element.EnumerateObject().Any() ? new SetIcon(ReadIconSet(parts), parts.Whole("index")) : null;
        parts.End();
        return icon;
    }

    private static IconSetName ReadIconSet(JsonParts parts)
    {
        var name = parts.Text("set");
        foreach (var set in Enum.GetValues<IconSetName>())
        {
            if (IconSetCondition.NameOf(set) == name) return set;
        }
        throw new SheetDocumentException($"'{name}' is no icon set.");
    }

    private static CellColour? ReadColourIfGiven(JsonParts parts, string name) => parts.Optional(name) is { } colour ? CellFormatJson.ReadColour(colour) : null;

    private static ConditionalLook ReadLook(JsonParts parts)
    {
        var borders = parts.Optional("borders") is { } lines ? new JsonParts(lines, "the lines of a Conditional Format's look") : null;
        var look = new ConditionalLook
        {
            NumberFormat = parts.Optional("format") is { } format ? CellFormatJson.ReadFormat(format) : null,
            FontColour = parts.Optional("color") is { } colour ? CellFormatJson.ReadColour(colour) : null,
            Bold = parts.FlagIfGiven("bold"),
            Italic = parts.FlagIfGiven("italic"),
            Underline = parts.FlagIfGiven("underline"),
            Strikethrough = parts.FlagIfGiven("strikethrough"),
            Fill = parts.Optional("fill") is { } fill ? CellFill.Solid(CellFormatJson.ReadColour(fill)) : null,
            Top = Side("top"),
            Bottom = Side("bottom"),
            Left = Side("left"),
            Right = Side("right"),
        };
        borders?.End();
        parts.End();
        return look;

        BorderLine? Side(string name) => borders?.Optional(name) is { } line ? CellFormatJson.ReadSide(name, line) : null;
    }
}
