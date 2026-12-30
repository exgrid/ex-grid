using System.Globalization;
using System.Text.Json;
using ExGrid.Columns;

namespace ExGrid.Components;

/// <summary>
/// A column as it crosses to the Script Core (ADR-0350 section 16): its declaration, which the core reads as a
/// plain column of its own, and nothing of its behaviour, which stays in .NET. A column's values and its format
/// are read in .NET and sent with each row, as are its tones, and its verdict is asked of .NET as a commit is made (ADR-0380).
/// </summary>
internal static class ScriptColumns
{
    /// <summary>Whether any column formats its values in .NET, so each row carries its texts.</summary>
    internal static bool AnyFormatted<TRow>(IReadOnlyList<GridColumn<TRow>> columns)
    {
        foreach (var column in columns)
        {
            if (column.Format is not null)
                return true;
        }
        return false;
    }

    /// <summary>Refuses a list that holds no column where one should stand.</summary>
    internal static void Check<TRow>(IReadOnlyList<GridColumn<TRow>> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        foreach (var column in columns)
            ArgumentNullException.ThrowIfNull(column);
    }

    /// <summary>Writes the columns as the bridge reads them (<c>WireColumn</c>). A formatted column's <c>format</c>
    /// names its format and <paramref name="culture"/>: another format, or the same in another culture, writes
    /// other texts, and the bridge takes them as a new column's (ADR-0006).</summary>
    internal static void Write<TRow>(Utf8JsonWriter json, IReadOnlyList<GridColumn<TRow>> columns, FormatNames formats, string culture)
    {
        json.WriteStartArray();
        foreach (var column in columns)
        {
            json.WriteStartObject();
            json.WriteString("name", column.Name);
            json.WriteString("type", ScriptJson.Camel(column.Type));
            json.WriteString("header", column.Header);
            json.WritePropertyName("width");
            WriteWidth(json, column.Width);
            json.WriteBoolean("editable", column.Editable);
            // Each row carries the columns that answer no for it, as it carries its Cell States (ADR-0520 section 6).
            if (column.EditableWhen is not null)
                json.WriteBoolean("editableByRow", true);
            json.WriteString("align", ScriptJson.Camel(column.Align));
            json.WriteString("headerAlign", ScriptJson.Camel(column.HeaderAlign));
            json.WriteString("filterUi", ScriptJson.Camel(column.FilterUi));
            json.WriteString("dateType", ScriptJson.Camel(column.DateType));
            json.WriteBoolean("queryable", column.IsQueryable);
            if (!column.IsGroupable)
                json.WriteBoolean("groupable", false);
            if (column.HideColumnMenu)
                json.WriteBoolean("hideColumnMenu", true);
            if (column.Format is { } format)
                json.WriteString("format", FormattableString.Invariant($"{formats.NumberOf(format)} {culture}"));
            else
                json.WriteNull("format");
            // The browser asks .NET for the verdict, now or later alike: the commit is pending until it answers (ADR-0380).
            if (column.Validate is not null || column.ValidateAsync is not null)
                json.WriteBoolean("validates", true);
            if (column.Editor is { } editor)
                WriteEditor(json, editor);
            // Each cell's content is the column's fragment, drawn in .NET from the row it holds and moved into the cell
            // by the script (ADR-0020, ADR-0410 section 6).
            if (column.Template is not null)
                json.WriteBoolean("template", true);
            // Each row carries the tone of each toned value, as it carries a formatted value's text (ADR-0006).
            if (column.Tone is not null)
                json.WriteBoolean("tone", true);
            // What a Computed Column was made from, which the grid's form shows and changes; its values are computed here (ADR-0894).
            if (column.Computed is { } computed)
            {
                json.WriteStartObject("computed");
                json.WriteString("name", computed.Name);
                json.WriteString("header", computed.Header);
                json.WriteString("formula", computed.Formula);
                if (computed.Format is { } code)
                    json.WriteString("format", code);
                if (computed.After is { } after)
                    json.WriteString("after", after);
                json.WriteEndObject();
            }
            if (column.IsMarkColumn)
                json.WriteBoolean("mark", true);
            if (column.Wrap is { } wrap)
            {
                json.WriteStartObject("wrap");
                if (wrap.MaxLines is { } maxLines)
                    json.WriteNumber("maxLines", maxLines);
                json.WriteEndObject();
            }
            if (column.RepeatedValues == RepeatedValues.Once)
                json.WriteBoolean("repeatsOnce", true);
            if (column.Actions.Count > 0)
            {
                json.WriteStartArray("actions");
                foreach (var action in column.Actions)
                {
                    json.WriteStartObject();
                    json.WriteString("name", action.Name);
                    json.WriteString("label", action.Label);
                    if (action.CssClass is { } className)
                        json.WriteString("className", className);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                // Each row carries which of the actions it withholds, as it carries a cell's state (ADR-0020's note of
                // 2026-12-10).
                if (column.ActionAvailable is not null)
                    json.WriteBoolean("withholds", true);
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    // The column's editor as the core reads one (ADR-0850): choices a row answers are asked of .NET as an edit opens.
    private static void WriteEditor<TRow>(Utf8JsonWriter json, ColumnEditor<TRow> editor)
    {
        json.WriteStartObject("editor");
        json.WriteString("kind", ScriptJson.Camel(editor.Kind));
        if (editor.Choices is { } choices)
        {
            json.WriteStartArray("choices");
            foreach (var choice in choices)
                json.WriteStringValue(choice);
            json.WriteEndArray();
        }
        if (editor.AllowsOther)
            json.WriteBoolean("allowOther", true);
        if (editor.Min is { } min)
            json.WriteNumber("min", min);
        if (editor.Max is { } max)
            json.WriteNumber("max", max);
        if (editor.Step is { } step)
            json.WriteNumber("step", step);
        if (editor.FirstDay is { } first)
            json.WriteString("min", first.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        if (editor.LastDay is { } last)
            json.WriteString("max", last.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        json.WriteEndObject();
    }

    private static void WriteWidth(Utf8JsonWriter json, ColumnWidthSpec width)
    {
        json.WriteStartObject();
        if (width.Width.IsAuto)
            json.WriteBoolean("auto", true);
        else
            json.WriteNumber("px", width.Width.FixedPx);
        json.WriteNumber("minPx", width.MinWidthPx);
        json.WriteNumber("maxPx", width.MaxWidthPx);
        json.WriteEndObject();
    }
}

/// <summary>A number for each format a grid's columns have used, the same while the delegate is the same.</summary>
internal sealed class FormatNames
{
    private readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, object> _numbers = [];
    private int _last;

    internal int NumberOf(Delegate format) => (int)_numbers.GetValue(format, _ => ++_last);
}
