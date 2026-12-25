using System.Text.Json;

namespace ExSheet.Engine;

/// <summary>
/// A Sheet's Data Validations as JSON (ADR-0773): what a Sheet Document records from version 17, and what an edit and a copied
/// block carry to the browser, one form for all three. A validation is <c>"ranges"</c>, <c>"allow"</c> (its rule, by its
/// <c>"kind"</c>), and each setting that is not Excel's default.
/// </summary>
internal static class DataValidationJson
{
    /// <summary>Writes <paramref name="validations"/> as the array <paramref name="name"/> of the object being written.</summary>
    public static void Write(Utf8JsonWriter json, string name, IEnumerable<DataValidation> validations)
    {
        json.WriteStartArray(name);
        foreach (var validation in validations) Write(json, validation);
        json.WriteEndArray();
    }

    /// <summary>Writes one validation as a value.</summary>
    public static void Write(Utf8JsonWriter json, DataValidation validation)
    {
        json.WriteStartObject();
        SheetWire.WriteRanges(json, "ranges", validation.Ranges);
        json.WriteStartObject("allow");
        WriteRule(json, validation.Rule);
        json.WriteEndObject();
        if (!validation.IgnoreBlank) json.WriteBoolean("ignoreBlank", false);
        if (!validation.DropDown) json.WriteBoolean("dropDown", false);
        if (!validation.InputMessage.IsEmpty)
        {
            json.WriteStartObject("inputMessage");
            WriteMessage(json, validation.InputMessage.Title, validation.InputMessage.Text);
            json.WriteEndObject();
        }
        if (!validation.ShowsInputMessage) json.WriteBoolean("showsInputMessage", false);
        if (validation.ErrorAlert != ValidationAlert.Default)
        {
            json.WriteStartObject("errorAlert");
            json.WriteString("style", SheetWire.Camel(validation.ErrorAlert.Style));
            WriteMessage(json, validation.ErrorAlert.Title, validation.ErrorAlert.Text);
            json.WriteEndObject();
        }
        if (!validation.RaisesErrorAlert) json.WriteBoolean("raisesErrorAlert", false);
        json.WriteEndObject();
    }

    private static void WriteMessage(Utf8JsonWriter json, string title, string text)
    {
        if (title.Length > 0) json.WriteString("title", title);
        if (text.Length > 0) json.WriteString("text", text);
    }

    private static void WriteRule(Utf8JsonWriter json, ValidationRule rule)
    {
        json.WriteString("kind", rule.Kind);
        switch (rule)
        {
            case NumberRule number:
                json.WriteString("operator", SheetWire.Camel(number.Operator));
                json.WriteString("first", number.First);
                if (number.Second is { } second) json.WriteString("second", second);
                break;
            case ListRule list:
                json.WriteStartArray("items");
                foreach (var item in list.Items) json.WriteStringValue(item);
                json.WriteEndArray();
                break;
            case ListFromRule list:
                json.WriteString("source", list.Source);
                break;
            case CustomRule custom:
                json.WriteString("formula", custom.Formula);
                break;
        }
    }

    /// <summary>Reads what <see cref="Write(Utf8JsonWriter, string, IEnumerable{DataValidation})"/> writes.</summary>
    /// <exception cref="SheetDocumentException">It holds anything that does not write.</exception>
    public static IReadOnlyList<DataValidation> Read(JsonElement array) =>
        array.ValueKind == JsonValueKind.Array ? [.. array.EnumerateArray().Select(ReadOne)] : throw new SheetDocumentException("The Data Validations are not an array.");

    /// <summary>Reads one validation.</summary>
    public static DataValidation ReadOne(JsonElement element)
    {
        var parts = new JsonParts(element, "a Data Validation");
        var ranges = parts.Ranges();
        return JsonParts.Made(() =>
        {
            var allow = new JsonParts(parts.Required("allow"), "what a Data Validation allows");
            var rule = ReadRule(allow);
            allow.End();
            var input = parts.Optional("inputMessage");
            var alert = parts.Optional("errorAlert");
            var validation = new DataValidation(ranges, rule)
            {
                IgnoreBlank = parts.Flag("ignoreBlank", usual: true),
                DropDown = parts.Flag("dropDown", usual: true),
                InputMessage = input is { } message ? ReadMessage(new JsonParts(message, "an Input Message")) : ValidationMessage.None,
                ShowsInputMessage = parts.Flag("showsInputMessage", usual: true),
                ErrorAlert = alert is { } given ? ReadAlert(new JsonParts(given, "an Error Alert")) : ValidationAlert.Default,
                RaisesErrorAlert = parts.Flag("raisesErrorAlert", usual: true),
            };
            parts.End();
            return validation;
        });
    }

    private static ValidationRule ReadRule(JsonParts parts)
    {
        var kind = parts.Text("kind");
        foreach (var compared in Enum.GetValues<ValidationNumberKind>())
        {
            if (SheetWire.Camel(compared) != kind) continue;
            return new NumberRule(compared, parts.OneOf<ConditionOperator>("operator"), parts.Text("first"), parts.Optional("second") is null ? null : parts.Text("second"));
        }
        return kind switch
        {
            "any" => new AnyValueRule(),
            "list" => new ListRule(parts.Items("items").Select(item => item.ValueKind == JsonValueKind.String
                ? item.GetString()! : throw new SheetDocumentException("An item of a Data Validation's list is not a text."))),
            "listFrom" => new ListFromRule(parts.Text("source")),
            "custom" => new CustomRule(parts.Text("formula")),
            _ => throw new SheetDocumentException($"'{kind}' is not a kind of Data Validation."),
        };
    }

    private static ValidationMessage ReadMessage(JsonParts parts)
    {
        var message = new ValidationMessage(TextIfGiven(parts, "title"), TextIfGiven(parts, "text"));
        parts.End();
        return message;
    }

    private static ValidationAlert ReadAlert(JsonParts parts)
    {
        var alert = new ValidationAlert(parts.OneOf<ValidationAlertStyle>("style"), TextIfGiven(parts, "title"), TextIfGiven(parts, "text"));
        parts.End();
        return alert;
    }

    // A title or a text not written is none.
    private static string TextIfGiven(JsonParts parts, string name) => parts.Optional(name) is null ? "" : parts.Text(name);
}
