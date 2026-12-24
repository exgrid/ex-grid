using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Data;

namespace ExGrid;

/// <summary>
/// A grid view's spec read (ADR-0342): the input it shows, the columns in display order, and the
/// View State it opens under.
/// </summary>
/// <param name="Data">The Board Input the view shows.</param>
/// <param name="Columns">The columns shown, in display order.</param>
/// <param name="ViewState">The widths, the pinning, the sort and the filter, in the View State's form (ADR-0207).</param>
public sealed record GridViewSpecReading(string Data, IReadOnlyList<ShapedColumn> Columns, GridViewState ViewState)
{
    /// <summary>The columns the rows are gathered by, outermost first (ADR-0801); empty for rows in no groups.</summary>
    public IReadOnlyList<string> GroupBy { get; init; } = [];

    /// <summary>How many levels of groups are open at first: 0, every group closed, unless the spec says otherwise.</summary>
    public int OpenLevels { get; init; }

    /// <summary>Whether a last row totals every row the grid holds: yes unless the spec leaves it out, once a column has an
    /// <see cref="ShapedColumn.Aggregation"/>.</summary>
    public bool GrandTotalRow { get; init; }
}

/// <summary>One column of a grid built from a source's shape (ADR-0342).</summary>
/// <param name="Column">The source's column it shows.</param>
/// <param name="Kind">The column's kind, as the input declares it.</param>
/// <param name="Header">The header; the column's name when the spec gives none.</param>
/// <param name="Format">The Excel format code the spec writes, in the invariant spelling (ADR-0120);
/// null where the kind's default applies: an integer <c>#,##0</c>, a date <c>yyyy-mm-dd</c>, text and
/// a boolean as they are. A decimal or a double column always carries one.</param>
public sealed record ShapedColumn(string Column, SnapshotKind Kind, string Header, string? Format)
{
    /// <summary>How a number column is toned by its value's sign (ADR-0721); null for no tone. The colours are the
    /// theme's, by the tone tokens (ADR-0006).</summary>
    public ShapedTone? Tone { get; init; }

    /// <summary>The figure each group and the grand total show in this column (ADR-0801): one of sum, count, average, max and
    /// min, or a ratio's own total (ADR-0802); null for none.</summary>
    public ShapedAggregation? Aggregation { get; init; }

    /// <summary>What the Board computes it by (ADR-0802); null for a column the source holds.</summary>
    public ComputedColumn? Computed { get; init; }
}

/// <summary>The figure a grid's column shows in each group and in the grand total (ADR-0801); the other Aggregations are a
/// pivot's.</summary>
public enum ShapedAggregation
{
    /// <summary>The values added.</summary>
    Sum,

    /// <summary>How many rows hold a value, whatever its kind.</summary>
    Count,

    /// <summary>The mean of the values.</summary>
    Average,

    /// <summary>The greatest value.</summary>
    Max,

    /// <summary>The least value.</summary>
    Min,

    /// <summary>The total of a column the Board computes by dividing by a column (ADR-0802): what is above the division,
    /// summed, by what is below it, summed over the same rows.</summary>
    RatioOfSums,
}

/// <summary>How a Board's number column is toned by its value's sign (ADR-0721).</summary>
public enum ShapedTone
{
    /// <summary>A gain is toned <see cref="CellTone.Positive"/> and a loss <see cref="CellTone.Negative"/>; zero, none. Written <c>"sign"</c>.</summary>
    Sign,

    /// <summary>A loss alone is toned <see cref="CellTone.Negative"/>. Written <c>"negative"</c>.</summary>
    Negative,
}

/// <summary>
/// The grid's view in a Board (ADR-0342), as an AI writes it:
/// <c>{"data": "trades", "columns": [{"column": "notional", "header": "Notional", "format": "#,##0.00",
/// "width": 120, "pinned": true}, …], "sorts": […], "filter": {…}}</c>. A column's <c>width</c> and
/// <c>pinned</c>, the <c>sorts</c> and the <c>filter</c> are the View State's JSON
/// (<see cref="GridViewStateJson"/>), read by the same reader.
/// <para>What reading refuses, with a <see cref="BoardRefusedException"/> naming the path: a member
/// the spec does not have; an input the Board does not declare; a column the input does not declare,
/// or one shown twice; a decimal or double column with no format — the places are the composer's to
/// choose, knowing whether it is yen, basis points or an FX rate, never guessed from the type; a format
/// outside the subset a grid shows, or a date format on a number and the reverse; a format on text or
/// a boolean; a tone other than <c>sign</c> or <c>negative</c>, or one on a column that is not a number; an
/// aggregation the column's kind does not take, or one nothing shows; groups by a column the grid does not show, or by one
/// twice; levels the groups do not have (ADR-0801); and whatever the View State's reader refuses.</para>
/// </summary>
public static class GridViewSpec
{
    private static readonly string[] SpecKeys = ["data", "columns", "sorts", "filter", "groupBy", "openLevels", "grandTotalRow"];
    private static readonly string[] ColumnKeys = ["column", "header", "format", "tone", "aggregation", "width", "pinned"];

    /// <summary>Reads <paramref name="json"/>, taking each input's shape from <paramref name="inputs"/>,
    /// which returns null for an input the Board does not declare.</summary>
    /// <exception cref="BoardRefusedException">The spec cannot be drawn; the message says where and why.</exception>
    public static GridViewSpecReading Read(string json, Func<string, DataShape?> inputs)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new BoardRefusedException("", $"The grid's spec is not JSON: {e.Message}");
        }
        using (document)
            return Read(document.RootElement, inputs, "");
    }

    /// <summary>Reads <paramref name="spec"/>, standing at <paramref name="path"/> in a Board, such as
    /// <c>views[0].grid</c>.</summary>
    /// <exception cref="BoardRefusedException">The spec cannot be drawn; the message says where and why.</exception>
    public static GridViewSpecReading Read(JsonElement spec, Func<string, DataShape?> inputs, string path)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        ArgumentNullException.ThrowIfNull(path);
        string At(string member) => path.Length == 0 ? member : $"{path}.{member}";
        if (spec.ValueKind != JsonValueKind.Object)
            throw new BoardRefusedException(path, "A grid's spec is an object.");
        foreach (var member in spec.EnumerateObject())
        {
            if (Array.IndexOf(SpecKeys, member.Name) < 0)
                throw new BoardRefusedException(At(member.Name), $"A grid's spec has no member '{member.Name}'.");
        }
        if (!spec.TryGetProperty("data", out var dataValue) || dataValue.ValueKind != JsonValueKind.String || dataValue.GetString() is not { Length: > 0 } data)
            throw new BoardRefusedException(At("data"), "A grid names the input it shows in 'data'.");
        var shape = inputs(data) ?? throw new BoardRefusedException(At("data"), $"The grid shows input '{data}', which the Board does not declare.");
        if (!spec.TryGetProperty("columns", out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
            throw new BoardRefusedException(At("columns"), "A grid lists the columns it shows, in order, in 'columns'.");

        var columns = new List<ShapedColumn>();
        var viewColumns = new JsonArray();
        var i = 0;
        foreach (var column in list.EnumerateArray())
        {
            var at = $"{At("columns")}[{i++}]";
            if (column.ValueKind != JsonValueKind.Object)
                throw new BoardRefusedException(at, "A grid's column is an object.");
            foreach (var member in column.EnumerateObject())
            {
                if (Array.IndexOf(ColumnKeys, member.Name) < 0)
                    throw new BoardRefusedException($"{at}.{member.Name}", $"A grid's column has no member '{member.Name}'.");
            }
            if (!column.TryGetProperty("column", out var nameValue) || nameValue.ValueKind != JsonValueKind.String || nameValue.GetString() is not { Length: > 0 } name)
                throw new BoardRefusedException($"{at}.column", "A grid's column names the input's column it shows in 'column'.");
            if (!shape.TryGetColumn(name, out var declared))
                throw new BoardRefusedException($"{at}.column", $"The grid shows column '{name}', which input '{data}' does not declare.");
            var header = name;
            if (column.TryGetProperty("header", out var headerValue))
            {
                if (headerValue.ValueKind != JsonValueKind.String || headerValue.GetString() is not { Length: > 0 } written)
                    throw new BoardRefusedException($"{at}.header", $"Column '{name}': a header is text.");
                header = written;
            }
            string? format = null;
            if (column.TryGetProperty("format", out var formatValue))
            {
                if (formatValue.ValueKind != JsonValueKind.String)
                    throw new BoardRefusedException($"{at}.format", $"Column '{name}': a format is an Excel format code, as text.");
                format = formatValue.GetString()!;
            }
            CheckFormat(name, declared.Kind, format, $"{at}.format");
            var tone = ToneOf(name, declared.Kind, column, $"{at}.tone");
            var aggregation = AggregationOf(declared, column, $"{at}.aggregation");
            if (aggregation == ShapedAggregation.Average && declared.Kind == SnapshotKind.Integer && format is null)
                throw new BoardRefusedException($"{at}.format", $"Column '{name}' is averaged and has no format; the places of an average are yours to choose.");
            columns.Add(new ShapedColumn(name, declared.Kind, header, format) { Tone = tone, Aggregation = aggregation, Computed = declared.Computed });
            viewColumns.Add(new JsonObject
            {
                ["column"] = name,
                ["width"] = column.TryGetProperty("width", out var width) ? JsonNode.Parse(width.GetRawText()) : "Auto",
                ["pinned"] = column.TryGetProperty("pinned", out var pinned) ? JsonNode.Parse(pinned.GetRawText()) : false,
            });
        }

        var (groupBy, openLevels, grandTotalRow) = Groups(spec, columns, At);

        // The rest is the View State's, read by its own reader, so that a Board's grid and a saved view
        // can never mean two things.
        var view = new JsonObject { ["version"] = GridViewStateJson.Version, ["columns"] = viewColumns };
        view["sorts"] = spec.TryGetProperty("sorts", out var sorts) ? JsonNode.Parse(sorts.GetRawText()) : new JsonArray();
        if (spec.TryGetProperty("filter", out var filter))
            view["filter"] = JsonNode.Parse(filter.GetRawText());
        GridViewState state;
        try
        {
            state = GridViewStateJson.Read(view.ToJsonString(), shape.Columns.Select(c => c.Name));
        }
        catch (JsonException e)
        {
            var where = e.Path is { Length: > 1 } jsonPath && jsonPath.StartsWith("$.", StringComparison.Ordinal) ? jsonPath[2..] : "";
            throw new BoardRefusedException(where.Length == 0 ? path : At(where), e.Message);
        }
        foreach (var shown in state.Columns)
        {
            if (!shown.Width.IsAuto && shown.Width.FixedPx < ColumnWidthSpec.DefaultMinWidthPx)
            {
                throw new BoardRefusedException(At("columns"), FormattableString.Invariant(
                    $"Column '{shown.Column}': a width of {shown.Width.FixedPx} is below the least a column is drawn at ({ColumnWidthSpec.DefaultMinWidthPx})."));
            }
        }
        return new GridViewSpecReading(data, columns, state) { GroupBy = groupBy, OpenLevels = openLevels, GrandTotalRow = grandTotalRow };
    }

    // How the grid gathers its rows and totals them (ADR-0801), over the columns it shows.
    private static (IReadOnlyList<string> GroupBy, int OpenLevels, bool GrandTotalRow) Groups(JsonElement spec, List<ShapedColumn> columns, Func<string, string> at)
    {
        var groupBy = new List<string>();
        if (spec.TryGetProperty("groupBy", out var list))
        {
            const string Listed = "A grid groups by a list of its columns, outermost first.";
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw new BoardRefusedException(at("groupBy"), Listed);
            foreach (var value in list.EnumerateArray())
            {
                var where = $"{at("groupBy")}[{groupBy.Count.ToString(CultureInfo.InvariantCulture)}]";
                if (value.ValueKind != JsonValueKind.String)
                    throw new BoardRefusedException(where, Listed);
                var name = value.GetString()!;
                if (columns.All(column => column.Column != name))
                    throw new BoardRefusedException(where, $"The grid groups by column '{name}', which it does not show.");
                if (groupBy.Contains(name, StringComparer.Ordinal))
                    throw new BoardRefusedException(where, $"The grid groups by column '{name}' twice.");
                groupBy.Add(name);
            }
        }
        for (var i = 0; i < columns.Count; i++)
        {
            if (columns[i].Aggregation is not null && groupBy.Contains(columns[i].Column, StringComparer.Ordinal))
                throw new BoardRefusedException(AggregationAt(i, at), $"Column '{columns[i].Column}' names the groups, so it shows no figure of its own.");
        }
        var openLevels = 0;
        if (spec.TryGetProperty("openLevels", out var levels))
        {
            if (groupBy.Count == 0)
                throw new BoardRefusedException(at("openLevels"), "The grid opens levels of groups, and groups by no column.");
            if (levels.ValueKind != JsonValueKind.Number || !levels.TryGetInt32(out openLevels) || openLevels < 0 || openLevels > groupBy.Count)
            {
                throw new BoardRefusedException(at("openLevels"), string.Create(CultureInfo.InvariantCulture,
                    $"The grid opens a number of its {groupBy.Count} level{(groupBy.Count == 1 ? "" : "s")}, 0 to {groupBy.Count}."));
            }
        }
        var totalled = columns.Exists(column => column.Aggregation is not null);
        var written = spec.TryGetProperty("grandTotalRow", out var total);
        if (written && total.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            throw new BoardRefusedException(at("grandTotalRow"), "'grandTotalRow' is true or false.");
        var leftOut = written && total.ValueKind == JsonValueKind.False;
        if (written && !leftOut && !totalled)
            throw new BoardRefusedException(at("grandTotalRow"), "The grid has a grand total row, and no column has an aggregation for it to show.");
        if (leftOut && totalled && groupBy.Count == 0)
            throw new BoardRefusedException(at("grandTotalRow"), "The grid's columns have aggregations, and nothing shows them: no groups, and no grand total row.");
        return (groupBy.AsReadOnly(), openLevels, totalled && !leftOut);
    }

    private static string AggregationAt(int column, Func<string, string> at) => $"{at("columns")}[{column.ToString(CultureInfo.InvariantCulture)}].aggregation";

    /// <summary>Refuses a grid that groups or totals the rows of an input held on a server, which it reads a page at a time
    /// (ADR-0801): a figure over them would be of what the user happened to have scrolled to.</summary>
    internal static void CheckUngathered(GridViewSpecReading spec)
    {
        var at = -1;
        for (var i = spec.Columns.Count - 1; i >= 0; i--)
        {
            if (spec.Columns[i].Aggregation is not null)
                at = i;
        }
        if (spec.GroupBy.Count == 0 && at < 0)
            return;
        throw new BoardRefusedException(spec.GroupBy.Count > 0 ? "groupBy" : AggregationAt(at, member => member),
            $"Input '{spec.Data}' is held on a server, whose rows a grid reads a page at a time and cannot group or total; a pivot over it asks the source for its figures.");
    }

    // A column's aggregation (ADR-0801): a value that is no number is counted, and never read as one (ADR-0060).
    private static ShapedAggregation? AggregationOf(DataShapeColumn declared, JsonElement column, string path)
    {
        var (name, kind, computed) = (declared.Name, declared.Kind, declared.Computed);
        if (!column.TryGetProperty("aggregation", out var value))
            return null;
        var aggregation = (value.ValueKind == JsonValueKind.String ? value.GetString() : null) switch
        {
            "sum" => ShapedAggregation.Sum,
            "count" => ShapedAggregation.Count,
            "average" => ShapedAggregation.Average,
            "max" => ShapedAggregation.Max,
            "min" => ShapedAggregation.Min,
            "ratioOfSums" => ShapedAggregation.RatioOfSums,
            _ => throw new BoardRefusedException(path, $"Column '{name}' is aggregated by sum, count, average, max, min or ratioOfSums."),
        };
        if (aggregation != ShapedAggregation.Count && !IsNumber(kind))
            throw new BoardRefusedException(path, $"Column '{name}' is {BoardInput.NameOf(kind)}, which a grid counts; its aggregation is count.");
        if (aggregation == ShapedAggregation.RatioOfSums)
        {
            if (computed is not { IsRatio: true })
                throw new BoardRefusedException(path, $"Column '{name}' divides by no column; \"ratioOfSums\" is for one that does.");
            if (computed.NoRatioOfSums is { } none)
                throw new BoardRefusedException(path, $"Column '{name}' {none}, so its ratio of sums has no one meaning.");
        }
        if (aggregation == ShapedAggregation.Sum && computed is { IsRatio: true })
            throw new BoardRefusedException(path, $"Column '{name}' divides by {Quoted(computed.DividesBy)}, and a sum of ratios is no figure; "
                + (computed.NoRatioOfSums is null ? "\"ratioOfSums\" divides the sums." : "its average, max and min are."));
        return aggregation;
    }

    // `'a'`, `'a' and 'b'`, `'a', 'b' and 'c'`: a list in words, as the Board writes one.
    private static string Quoted(IReadOnlyList<string> names)
    {
        var quoted = names.Select(name => $"'{name}'").ToList();
        return quoted.Count < 2 ? string.Concat(quoted) : $"{string.Join(", ", quoted.SkipLast(1))} and {quoted[^1]}";
    }

    private static bool IsNumber(SnapshotKind kind) => kind is SnapshotKind.Decimal or SnapshotKind.Integer or SnapshotKind.Double;

    // A column's tone (ADR-0721): a number column's alone, since only a number has a sign.
    private static ShapedTone? ToneOf(string name, SnapshotKind kind, JsonElement column, string path)
    {
        if (!column.TryGetProperty("tone", out var value))
            return null;
        var tone = value.ValueKind == JsonValueKind.String ? value.GetString() switch
        {
            "sign" => ShapedTone.Sign,
            "negative" => ShapedTone.Negative,
            _ => (ShapedTone?)null,
        } : null;
        if (tone is null)
            throw new BoardRefusedException(path, $"Column '{name}': a tone is \"sign\", a gain and a loss each toned, or \"negative\", a loss alone.");
        if (!IsNumber(kind))
            throw new BoardRefusedException(path, $"Column '{name}' is {BoardInput.NameOf(kind)}, and only a number has a sign to tone.");
        return tone;
    }

    private static void CheckFormat(string name, SnapshotKind kind, string? format, string path)
    {
        if (format is null)
        {
            if (kind is SnapshotKind.Decimal or SnapshotKind.Double)
            {
                throw new BoardRefusedException(path, $"Column '{name}' is a {BoardInput.NameOf(kind)} and needs a format, such as \"#,##0.00\", "
                    + "\"0.00%\" or \"0.00000\": its places are chosen for what it holds, never guessed from the type (ADR-0342).");
            }
            return;
        }
        if (kind is SnapshotKind.Text or SnapshotKind.Boolean)
            throw new BoardRefusedException(path, $"Column '{name}' is {BoardInput.NameOf(kind)} and shows as it is; it takes no format.");
        if (!FormatCode.TryParse(format, out var code, out var reason))
            throw new BoardRefusedException(path, $"Column '{name}': the format code \"{format}\" {reason}.");
        if (code.IsDate != (kind == SnapshotKind.Date))
        {
            throw new BoardRefusedException(path, code.IsDate
                ? $"Column '{name}' is a number, and \"{format}\" formats dates."
                : $"Column '{name}' is a date, and \"{format}\" formats numbers.");
        }
    }
}
