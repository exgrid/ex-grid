using System.Text.Json;
using ExGrid.Chrome;
using ExGrid.Components;
using ExPivot.Chrome;
using ExPivot.Engine;
using Microsoft.AspNetCore.Components;

namespace ExPivot.Components;

/// <summary>
/// ExPivot's Chrome slots filled with Razor (ADR-0410): the script's name of each of the pivot's slots, the view each
/// slot's data read as, and the fragment the Chrome draws for it; the report grid's slots are read and drawn as
/// ExGrid's adapter reads and draws them (<see cref="RazorSlot"/>). The holders and the numbers the script sent are the
/// shared <see cref="RazorSlotHolders"/>'.
/// </summary>
internal static class PivotRazorSlot
{
    /// <summary>The script's name of each of the pivot's slots, as <see cref="PivotScriptSlots"/> names it.</summary>
    private static readonly IReadOnlyList<(PivotScriptSlots Slot, string Name)> Names =
    [
        (PivotScriptSlots.Menu, "menu"),
        (PivotScriptSlots.Toolbar, "toolbar"),
        (PivotScriptSlots.StaleReport, "staleReport"),
        (PivotScriptSlots.ReportFilters, "reportFilters"),
        (PivotScriptSlots.ItemFilter, "itemFilter"),
        (PivotScriptSlots.FieldSettings, "fieldSettings"),
        (PivotScriptSlots.ValueFieldSettings, "valueFieldSettings"),
        (PivotScriptSlots.LabelFilter, "labelFilter"),
        (PivotScriptSlots.ValueFilter, "valueFilter"),
        (PivotScriptSlots.Group, "group"),
        (PivotScriptSlots.EmptyCells, "emptyCells"),
        (PivotScriptSlots.SaveReport, "saveReport"),
        (PivotScriptSlots.ConditionalFormats, "conditionalFormats"),
        (PivotScriptSlots.CalculatedField, "calculatedField"),
        (PivotScriptSlots.FieldList, "fieldList"),
        (PivotScriptSlots.DetailsTabs, "detailsTabs"),
        (PivotScriptSlots.DetailsDialog, "detailsDialog"),
    ];

    /// <summary>The script's names of the slots <paramref name="slots"/> names, refusing one this adapter does not fill.</summary>
    internal static IEnumerable<string> NamesOf(PivotScriptSlots slots)
    {
        var known = Names.Aggregate(PivotScriptSlots.None, (all, each) => all | each.Slot);
        if ((slots & ~known) != 0)
            throw new InvalidOperationException($"The Chrome names Script slots ({slots & ~known}) that ExPivot's Script adapter does not fill (ADR-0410).");
        return Names.Where(each => slots.HasFlag(each.Slot)).Select(each => each.Name);
    }

    /// <summary>The pivot's slot the script names, or none for one of the report grid's.</summary>
    private static PivotScriptSlots? NameOf(string name)
    {
        foreach (var (slot, each) in Names)
        {
            if (each == name)
                return slot;
        }
        return null;
    }

    /// <summary>The view the slot the script names <paramref name="slot"/> is drawn from: one of the pivot's, or one of
    /// the report grid's.</summary>
    internal static object ViewOf(string slot, string context)
    {
        if (NameOf(slot) is not { } name)
            return RazorSlot.ViewOf(slot, context);
        using var document = JsonDocument.Parse(context);
        var json = document.RootElement;
        return name switch
        {
            PivotScriptSlots.Menu => new PivotMenuView(
                ScriptJson.Text(json, "name"),
                [.. json.GetProperty("commands").EnumerateArray().Select(command => new PivotMenuItemView(
                    ScriptJson.Text(command, "id"),
                    ScriptJson.Text(command, "label"),
                    command.GetProperty("enabled").GetBoolean(),
                    command.GetProperty("checked") is { ValueKind: JsonValueKind.True or JsonValueKind.False } ticked ? ticked.GetBoolean() : null,
                    command.GetProperty("heading") is { ValueKind: JsonValueKind.String } heading ? heading.GetString() : null))]),
            PivotScriptSlots.Toolbar => ToolbarViewOf(json),
            PivotScriptSlots.StaleReport => new PivotStaleReportView(
                ScriptJson.Text(json, "message"),
                ScriptJson.Text(json, "asOfText"),
                ScriptJson.Text(json, "reason"),
                ScriptJson.Text(json.GetProperty("retry"), "label"),
                json.GetProperty("retry").GetProperty("enabled").GetBoolean()),
            PivotScriptSlots.ReportFilters => new PivotReportFiltersView(
                ScriptJson.Text(json, "name"),
                [.. json.GetProperty("filters").EnumerateArray().Select(filter => new PivotReportFiltersEntryView(
                    ScriptJson.Text(filter, "field"),
                    ScriptJson.Text(filter, "caption"),
                    ScriptJson.Text(filter, "summary"),
                    filter.GetProperty("filtered").GetBoolean(),
                    filter.GetProperty("open").GetBoolean(),
                    ScriptJson.Text(filter, "buttonLabel")))]),
            PivotScriptSlots.ItemFilter => ItemFilterViewOf(json),
            PivotScriptSlots.FieldSettings => FieldSettingsViewOf(json),
            PivotScriptSlots.ValueFieldSettings => ValueFieldSettingsViewOf(json),
            PivotScriptSlots.LabelFilter => LabelFilterViewOf(json),
            PivotScriptSlots.ValueFilter => ValueFilterViewOf(json),
            PivotScriptSlots.Group => GroupViewOf(json),
            PivotScriptSlots.EmptyCells => EmptyCellsViewOf(json),
            PivotScriptSlots.SaveReport => SaveReportViewOf(json),
            PivotScriptSlots.ConditionalFormats => ConditionalFormatsViewOf(json),
            PivotScriptSlots.CalculatedField => CalculatedFieldViewOf(json),
            PivotScriptSlots.FieldList => FieldListViewOf(json),
            PivotScriptSlots.DetailsTabs => new PivotDetailsTabsView(
                ScriptJson.Text(json, "name"),
                [.. json.GetProperty("tabs").EnumerateArray().Select(tab => new PivotDetailsTabView(
                    ScriptJson.Text(tab, "key"),
                    ScriptJson.Text(tab, "title"),
                    tab.GetProperty("selected").GetBoolean(),
                    TextOrNull(tab, "panelId"),
                    TextOrNull(tab, "closeLabel")))]),
            PivotScriptSlots.DetailsDialog => new PivotDetailsDialogView(ScriptJson.Text(json, "title"), ScriptJson.Text(json, "closeLabel")),
            _ => throw new InvalidOperationException($"Internal: a Razor slot named {name}."),
        };
    }

    private static PivotFieldListView FieldListViewOf(JsonElement json)
    {
        var defer = json.GetProperty("defer");
        var update = json.GetProperty("update");
        IReadOnlyList<PivotFieldListFieldView> fields = [.. json.GetProperty("fields").EnumerateArray().Select(field => new PivotFieldListFieldView(
            ScriptJson.Text(field, "name"),
            ScriptJson.Text(field, "key"),
            ScriptJson.Text(field, "caption"),
            field.GetProperty("placed").GetBoolean(),
            field.GetProperty("filtered").GetBoolean(),
            TextOrNull(field, "count"),
            TextOrNull(field, "countLabel"),
            field.GetProperty("dragging").GetBoolean()))];
        var byName = fields.ToDictionary(field => field.Name, StringComparer.Ordinal);
        return new PivotFieldListView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "hideLabel"),
            ScriptJson.Text(json, "chooseCaption"),
            ScriptJson.Text(json, "searchLabel"),
            ScriptJson.Text(json, "search"),
            fields,
            ScriptJson.Text(json, "dragCaption"),
            [.. json.GetProperty("areas").EnumerateArray().Select(area => new PivotFieldListAreaView(
                ScriptJson.Member<PivotArea>(area.GetProperty("area")),
                ScriptJson.Text(area, "area"),
                ScriptJson.Text(area, "title"),
                [.. area.GetProperty("entries").EnumerateArray().Select(entry => new PivotFieldListEntryView(
                    ScriptJson.Text(entry, "key"),
                    ScriptJson.Text(entry, "caption"),
                    ScriptJson.Text(entry, "menuLabel"),
                    entry.GetProperty("filtered").GetBoolean(),
                    entry.GetProperty("values").GetBoolean(),
                    entry.GetProperty("menuOpen").GetBoolean(),
                    entry.GetProperty("dragging").GetBoolean(),
                    entry.GetProperty("dropBefore").GetBoolean()))],
                area.GetProperty("dropTarget").GetBoolean(),
                TextOrNull(area, "overCap")))],
            json.GetProperty("dropRemoves").GetBoolean(),
            ScriptJson.Text(defer, "label"),
            defer.GetProperty("ticked").GetBoolean(),
            ScriptJson.Text(update, "label"),
            update.GetProperty("enabled").GetBoolean())
        {
            Rows = [.. json.GetProperty("rows").EnumerateArray().Select(row => new PivotFieldListRowView(
                row.GetProperty("level") is { ValueKind: JsonValueKind.Number } level ? level.GetInt32() : null,
                row.GetProperty("folder") is { ValueKind: JsonValueKind.Object } folder ? FolderViewOf(folder) : null,
                TextOrNull(row, "field") is { } field ? byName[field] : null))],
            CalculatedField = json.GetProperty("calculatedField") is { ValueKind: JsonValueKind.Object } calculated
                ? new PivotCalculatedFieldButtonView(ScriptJson.Text(calculated, "label"), calculated.GetProperty("open").GetBoolean()) : null,
        };
    }

    private static PivotFieldListFolderView FolderViewOf(JsonElement json) => new(
        ScriptJson.Text(json, "key"),
        ScriptJson.Text(json, "name"),
        json.GetProperty("open").GetBoolean(),
        json.GetProperty("toggles").GetBoolean(),
        json.GetProperty("inUse").GetBoolean(),
        ScriptJson.Text(json, "used"),
        ScriptJson.Text(json, "usedLabel"));

    private static PivotItemFilterView ItemFilterViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotItemFilterView(
            ScriptJson.Text(json, "caption"),
            ScriptJson.Text(json, "search"),
            [.. json.GetProperty("items").EnumerateArray().Select(item => new PivotItemChoiceView(ScriptJson.Text(item, "key"), ScriptJson.Text(item, "label"), item.GetProperty("ticked").GetBoolean()))],
            json.GetProperty("allTicked") is { ValueKind: JsonValueKind.Null } ? null : json.GetProperty("allTicked").GetBoolean(),
            json.GetProperty("loading").GetBoolean(),
            json.GetProperty("updating").GetBoolean(),
            TextOrNull(json, "unavailable"),
            TextOrNull(json, "note"),
            json.GetProperty("canApply").GetBoolean(),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "search"),
            ScriptJson.Text(words, "selectAll"),
            ScriptJson.Text(words, "loading"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotFieldSettingsView FieldSettingsViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotFieldSettingsView(
            ScriptJson.Text(json, "caption"),
            json.GetProperty("subtotals").GetBoolean(),
            [.. json.GetProperty("sorts").EnumerateArray().Select(sort => sort.GetString() ?? throw new InvalidOperationException("Internal: an order crossed with no words."))],
            json.GetProperty("sort").GetInt32(),
            ScriptJson.Text(words, "subtotals"),
            ScriptJson.Text(words, "automatic"),
            ScriptJson.Text(words, "none"),
            ScriptJson.Text(words, "sortOrder"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotValueFilterView ValueFilterViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        IReadOnlyList<string> Texts(string name) =>
            [.. json.GetProperty(name).EnumerateArray().Select(each => each.GetString() ?? throw new InvalidOperationException($"Internal: one of {name} crossed with no words."))];
        return new PivotValueFilterView(
            ScriptJson.Text(json, "title"),
            json.GetProperty("top").GetBoolean(),
            ScriptJson.Text(json, "show"),
            Texts("values"),
            json.GetProperty("value").GetInt32(),
            Texts("comparisons"),
            json.GetProperty("comparison").GetInt32(),
            ScriptJson.Text(json, "operand"),
            ScriptJson.Text(json, "operand2"),
            json.GetProperty("between").GetBoolean(),
            ScriptJson.Text(json, "and"),
            Texts("bases"),
            json.GetProperty("basis").GetInt32(),
            ScriptJson.Text(json, "by"),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "valueField"),
            ScriptJson.Text(words, "basisLabel"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotGroupView GroupViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotGroupView(
            ScriptJson.Text(json, "title"),
            json.GetProperty("dates").GetBoolean(),
            ScriptJson.Text(json, "boundType"),
            ScriptJson.Text(json, "startLabel"),
            ScriptJson.Text(json, "start"),
            ScriptJson.Text(json, "endLabel"),
            ScriptJson.Text(json, "end"),
            ScriptJson.Text(json, "byLabel"),
            ScriptJson.Text(json, "width"),
            [.. json.GetProperty("units").EnumerateArray().Select(unit => new PivotGroupUnitView(
                ScriptJson.Text(unit, "label"),
                unit.GetProperty("chosen").GetBoolean()))],
            ScriptJson.Text(json, "daysLabel"),
            ScriptJson.Text(json, "days"),
            json.GetProperty("daysEnabled").GetBoolean(),
            TextOrNull(json, "note"),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotSaveReportView SaveReportViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotSaveReportView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "nameLabel"),
            ScriptJson.Text(json, "name"),
            TextOrNull(json, "note"),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotConditionalFormatsView ConditionalFormatsViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotConditionalFormatsView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "rulesLabel"),
            [.. json.GetProperty("rules").EnumerateArray().Select(rule => new PivotFormatRuleView(
                ScriptJson.Text(rule, "key"), ScriptJson.Text(rule, "label"), rule.GetProperty("selected").GetBoolean()))],
            ScriptJson.Text(json, "none"),
            [.. json.GetProperty("commands").EnumerateArray().Select(command => new PivotFormatCommandView(
                ScriptJson.Text(command, "id"), ScriptJson.Text(command, "label"), command.GetProperty("enabled").GetBoolean()))],
            [.. json.GetProperty("rows").EnumerateArray().Select(row => new PivotFormatRowView(
                ScriptJson.Text(row, "id"), ScriptJson.Text(row, "label"), [.. row.GetProperty("controls").EnumerateArray().Select(FormatControlOf)]))],
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotCalculatedFieldView CalculatedFieldViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotCalculatedFieldView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "fieldsLabel"),
            [.. json.GetProperty("fields").EnumerateArray().Select(field => new PivotCalculatedFieldItemView(
                ScriptJson.Text(field, "name"), ScriptJson.Text(field, "formula"), field.GetProperty("selected").GetBoolean()))],
            ScriptJson.Text(json, "none"),
            ScriptJson.Text(json, "nameLabel"),
            ScriptJson.Text(json, "name"),
            ScriptJson.Text(json, "formulaLabel"),
            ScriptJson.Text(json, "formula"),
            ScriptJson.Text(json, "insertLabel"),
            [.. json.GetProperty("insertable").EnumerateArray().Select(field => new PivotCalculatedFieldInsertView(
                ScriptJson.Text(field, "name"), ScriptJson.Text(field, "label"), ScriptJson.Text(field, "insertLabel")))],
            ScriptJson.Text(json, "note"),
            [.. json.GetProperty("commands").EnumerateArray().Select(command => new PivotCalculatedFieldCommandView(
                ScriptJson.Text(command, "id"), ScriptJson.Text(command, "label"), command.GetProperty("enabled").GetBoolean()))],
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotFormatControlView FormatControlOf(JsonElement control)
    {
        var item = control.GetProperty("item");
        return new PivotFormatControlView(
            ScriptJson.Text(control, "id"),
            ScriptJson.Text(control, "label"),
            ScriptJson.Text(control, "kind") switch
            {
                "choice" => PivotFormatControlKind.Choice,
                "number" => PivotFormatControlKind.Number,
                "colour" => PivotFormatControlKind.Colour,
                "check" => PivotFormatControlKind.Check,
                var other => throw new InvalidOperationException($"Internal: Conditional Formatting… has no control of the kind '{other}'."),
            },
            TextOrNull(control, "value"),
            [.. control.GetProperty("choices").EnumerateArray().Select(choice => new PivotChoiceView(
                ScriptJson.Text(choice, "value"), ScriptJson.Text(choice, "label"), true, null))],
            item.ValueKind == JsonValueKind.Null ? null : item.GetInt32(),
            control.GetProperty("checked").GetBoolean());
    }

    private static PivotEmptyCellsView EmptyCellsViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotEmptyCellsView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "textLabel"),
            ScriptJson.Text(json, "text"),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"));
    }

    private static PivotLabelFilterView LabelFilterViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotLabelFilterView(
            ScriptJson.Text(json, "title"),
            ScriptJson.Text(json, "show"),
            [.. json.GetProperty("comparisons").EnumerateArray().Select(each => each.GetString() ?? throw new InvalidOperationException("Internal: a comparison crossed with no words."))],
            json.GetProperty("comparison").GetInt32(),
            ScriptJson.Text(json, "value"),
            ScriptJson.Text(json, "value2"),
            json.GetProperty("between").GetBoolean(),
            ScriptJson.Text(json, "and"),
            [.. json.GetProperty("hints").EnumerateArray().Select(each => each.GetString() ?? throw new InvalidOperationException("Internal: a hint crossed with no words."))],
            ScriptJson.Text(words, "label"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"))
        {
            Dates = ScriptJson.Text(json, "operandType") == "date",
            Operand = json.GetProperty("operand").GetBoolean(),
            Refusal = TextOrNull(json, "refusal"),
        };
    }

    private static PivotValueFieldSettingsView ValueFieldSettingsViewOf(JsonElement json)
    {
        var words = json.GetProperty("words");
        return new PivotValueFieldSettingsView(
            ScriptJson.Text(words, "title"),
            ScriptJson.Text(json, "sourceCaption"),
            ScriptJson.Text(json, "caption"),
            ScriptJson.Text(json, "aggregation"),
            ChoicesOf(json.GetProperty("aggregations")),
            ScriptJson.Text(json, "showValuesAs"),
            ChoicesOf(json.GetProperty("showValuesAsChoices")),
            ScriptJson.Text(json, "numberFormat"),
            ScriptJson.Text(json, "numberFormatPlaceholder"),
            ScriptJson.Text(json, "sample"),
            TextOrNull(json, "refusal"),
            ScriptJson.Text(words, "customName"),
            ScriptJson.Text(words, "summarizeBy"),
            ScriptJson.Text(words, "showValuesAs"),
            ScriptJson.Text(words, "numberFormat"),
            ScriptJson.Text(words, "ok"),
            ScriptJson.Text(words, "cancel"))
        {
            BaseField = BaseChoiceOf(json.GetProperty("baseField")),
            BaseItem = BaseChoiceOf(json.GetProperty("baseItem")),
        };
    }

    // What the calculation is made in or against: null where it takes none (ADR-0780).
    private static PivotBaseChoiceView? BaseChoiceOf(JsonElement json) => json.ValueKind == JsonValueKind.Null
        ? null
        : new PivotBaseChoiceView(ScriptJson.Text(json, "label"), ScriptJson.Text(json, "chosen"), ChoicesOf(json.GetProperty("choices")), TextOrNull(json, "note"));

    private static IReadOnlyList<PivotChoiceView> ChoicesOf(JsonElement choices) =>
        [.. choices.EnumerateArray().Select(choice => new PivotChoiceView(
            ScriptJson.Text(choice, "value"),
            ScriptJson.Text(choice, "label"),
            choice.GetProperty("enabled").GetBoolean(),
            TextOrNull(choice, "reason")))];

    // A text the script sends as null where there is none; anything but a text or null is refused.
    private static string? TextOrNull(JsonElement json, string name) => json.GetProperty(name).GetString();

    private static PivotToolbarView ToolbarViewOf(JsonElement json)
    {
        var reports = json.GetProperty("reports");
        var layout = json.GetProperty("layoutMenu");
        var fieldList = json.GetProperty("fieldList");
        return new PivotToolbarView(
            ScriptJson.Text(layout, "label"),
            layout.GetProperty("open").GetBoolean(),
            json.GetProperty("refresh") is { ValueKind: JsonValueKind.Object } refresh ? ScriptJson.Text(refresh, "label") : null,
            ScriptJson.Text(fieldList, "label"),
            fieldList.GetProperty("shown").GetBoolean(),
            json.GetProperty("reportFilters").GetBoolean(),
            json.GetProperty("refusal") is { ValueKind: JsonValueKind.String } refusal ? refusal.GetString() : null)
        {
            ReportsLabel = reports.ValueKind == JsonValueKind.Object ? ScriptJson.Text(reports, "label") : null,
            ReportsMenuOpen = reports.ValueKind == JsonValueKind.Object && reports.GetProperty("open").GetBoolean(),
        };
    }

    /// <summary>The fragment the Chrome draws for the view of the slot the script names <paramref name="slot"/>: the
    /// pivot Chrome's for one of the pivot's slots, the grid Chrome's for one of the report grid's; nothing where no
    /// Chrome fills the slot any longer.</summary>
    internal static RenderFragment? Fragment(IPivotChrome? chrome, IGridChrome? gridChrome, string slot, object view)
    {
        if (NameOf(slot) is not { } name)
            return RazorSlot.Fragment(gridChrome, slot, view);
        if (chrome is null || !chrome.ScriptSlots.HasFlag(name))
            return null;
        return (name, view) switch
        {
            (PivotScriptSlots.Menu, PivotMenuView menu) => chrome.Menu(menu),
            (PivotScriptSlots.Toolbar, PivotToolbarView toolbar) => chrome.Toolbar(toolbar),
            (PivotScriptSlots.StaleReport, PivotStaleReportView notice) => chrome.StaleReport(notice),
            (PivotScriptSlots.ReportFilters, PivotReportFiltersView band) => chrome.ReportFilters(band),
            (PivotScriptSlots.ItemFilter, PivotItemFilterView filter) => chrome.ItemFilter(filter),
            (PivotScriptSlots.FieldSettings, PivotFieldSettingsView settings) => chrome.FieldSettings(settings),
            (PivotScriptSlots.ValueFieldSettings, PivotValueFieldSettingsView settings) => chrome.ValueFieldSettings(settings),
            (PivotScriptSlots.LabelFilter, PivotLabelFilterView filter) => chrome.LabelFilter(filter),
            (PivotScriptSlots.ValueFilter, PivotValueFilterView filter) => chrome.ValueFilter(filter),
            (PivotScriptSlots.Group, PivotGroupView group) => chrome.Group(group),
            (PivotScriptSlots.EmptyCells, PivotEmptyCellsView empty) => chrome.EmptyCells(empty),
            (PivotScriptSlots.SaveReport, PivotSaveReportView save) => chrome.SaveReport(save),
            (PivotScriptSlots.CalculatedField, PivotCalculatedFieldView calculated) => chrome.CalculatedField(calculated),
            (PivotScriptSlots.ConditionalFormats, PivotConditionalFormatsView formats) => chrome.ConditionalFormats(formats),
            (PivotScriptSlots.FieldList, PivotFieldListView list) => chrome.FieldList(list),
            (PivotScriptSlots.DetailsTabs, PivotDetailsTabsView tabs) => chrome.DetailsTabs(tabs),
            (PivotScriptSlots.DetailsDialog, PivotDetailsDialogView dialog) => chrome.DetailsDialog(dialog),
            _ => throw new InvalidOperationException($"Internal: the slot {name} holds a view of another slot's."),
        };
    }
}
