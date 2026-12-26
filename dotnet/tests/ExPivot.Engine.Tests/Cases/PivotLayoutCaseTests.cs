using System.Text.Json.Nodes;
using ExPivot.Engine;
using Xunit;

namespace ExPivot.Engine.Tests.Cases;

/// <summary>
/// The layout cases (<c>tests/cases/pivot</c>; ADR-0370 sections 2 and 5). Kind <c>pivotLayoutEdits</c>:
/// a layout and the Field List gestures and Layout menu choices made on it (ADR-0061), each answered by the
/// layout it makes, <c>same</c> where it hands back the layout it was given, the refusal of an edit that
/// may be refused, or what it throws; a step may also read the Layout menu's current and enabled choices
/// (<c>menu</c>) and the report its layout lays out over the case's data (<c>report</c>). A step makes its
/// edit on the case's layout, or on the step before's with <c>"on": "previous"</c>. Kind
/// <c>pivotLayoutJson</c>: a saved layout read and written again (ADR-0059), or what refuses it. The
/// Script Core's runner is <c>packages/pivot-engine/test/layout.test.ts</c>.
/// </summary>
public class PivotLayoutCaseTests
{
    public static TheoryData<string, string> Edits() => PivotTheories.Of("pivotLayoutEdits");

    public static TheoryData<string, string> Json() => PivotTheories.Of("pivotLayoutJson");

    [Theory, MemberData(nameof(Edits))] // ADR-0370, ADR-0061: a gesture means one layout on both engines
    public void Edit(string file, string name) => Hold(file, name, EditAnswer);

    [Theory, MemberData(nameof(Json))] // ADR-0370, ADR-0059: a saved layout reads alike on both engines
    public void LayoutJson(string file, string name) => Hold(file, name, (_, entry) =>
    {
        try
        {
            return JsonValue.Create(PivotLayoutJson.Write(PivotLayoutJson.Read((string)PivotCases.Must(entry, "read")!)));
        }
        catch (Exception thrown) when (thrown is FormatException or NotSupportedException or ArgumentException or InvalidOperationException)
        {
            return PivotCases.Refusal(thrown);
        }
    });

    private static JsonNode EditAnswer(JsonObject document, JsonObject entry)
    {
        var data = PivotCases.Data(document, entry);
        var options = PivotCases.Options(document, entry);
        var start = PivotCases.Layout(PivotCases.Must(entry, "layout"));
        var previous = start;
        var steps = new JsonArray();
        foreach (var node in PivotCases.Must(entry, "edits").AsArray())
        {
            var step = node!.AsObject();
            var on = (string?)step["on"] == "previous" ? previous : start;
            var answer = new JsonObject();
            try
            {
                var (made, result) = Apply(on, step, data.Fields, options);
                if (result is { IsRefused: true })
                {
                    answer["refused"] = PivotCases.Name(result.Refusal!.Value);
                    answer["word"] = PivotWords.EnglishFor(result.RefusalWord!);
                }
                else if (ReferenceEquals(made, on))
                {
                    answer["same"] = true;
                }
                else
                {
                    answer["layout"] = PivotCases.LayoutJson(made);
                }
                if (step["menu"] is not null)
                {
                    var choices = Enum.GetValues<PivotLayoutChoice>();
                    answer["chosen"] = new JsonArray([.. choices.Where(c => PivotLayoutEdits.IsChosen(made, c)).Select(c => JsonValue.Create(PivotCases.Name(c)))]);
                    answer["enabled"] = new JsonArray([.. choices.Where(c => PivotLayoutEdits.Changes(made, c)).Select(c => JsonValue.Create(PivotCases.Name(c)))]);
                }
                if (step["opens"] is { } opens)
                    answer["grouping"] = Written(PivotLayoutEdits.GroupingOf(made, (string)opens!));
                if (step["report"] is not null)
                {
                    var report = PivotEngine.Compute(data.Records, data.Fields, made, options);
                    answer["report"] = PivotReadings.Read(report, ["captions"], data);
                }
                previous = made;
            }
            catch (Exception thrown) when (thrown is ArgumentException or InvalidOperationException)
            {
                answer = PivotCases.Refusal(thrown);
            }
            steps.Add(answer);
        }
        return steps;
    }

    // An edit as a step writes it: its gesture's name, the field or entry it is made on, and its arguments.
    private static (PivotLayout Made, PivotEditResult? Result) Apply(
        PivotLayout layout, JsonObject step, IReadOnlyList<PivotField> fields, PivotOptions options)
    {
        var infos = fields.ToDictionary(f => f.Name, f => f.Info, StringComparer.Ordinal);
        // A group with a name of its own is placed as a field is (ADR-0783).
        PivotFieldInfo Info(JsonNode? field) => layout.FieldsOf(fields).FirstOrDefault(f => f.Name == (string)field! && (f.Group is not null || f.Calculated is not null))?.Info ?? infos[(string)field!];
        PivotArea Area(string key) => PivotCases.Member<PivotArea>((string)PivotCases.Must(step, key)!);
        int Index(string key) => (int)PivotCases.Must(step, key);
        PivotEntry Entry(JsonNode written) => written is JsonValue
            ? PivotEntry.ValuesPseudoField(layout.ValuesAxis)
            : new PivotEntry(PivotCases.Member<PivotArea>((string)written["area"]!), (int)written["index"]!);
        if (step["tick"] is { } tick)
            return (PivotLayoutEdits.Tick(layout, Info(tick)), null);
        if (step["untick"] is { } untick)
            return (PivotLayoutEdits.Untick(layout, (string)untick!), null);
        if (step["place"] is { } place)
            return (PivotLayoutEdits.Place(layout, Info(place), Area("area"), Index("index")), null);
        if (step["move"] is { } move)
            return (PivotLayoutEdits.Move(layout, Entry(move), Area("to"), Index("index"), step["field"] is { } f ? Info(f) : null), null);
        if (step["remove"] is { } remove)
            return (PivotLayoutEdits.Remove(layout, Entry(remove)), null);
        if (step["setHiddenItems"] is { } hide)
        {
            var result = PivotLayoutEdits.SetHiddenItems(layout, (string)hide!,
                PivotCases.Must(step, "hidden").AsArray().Select(k => PivotCases.ItemKeyOf(k!)),
                [.. PivotCases.Must(step, "items").AsArray().Select(k => PivotCases.ItemKeyOf(k!))]);
            return (result.Layout, result);
        }
        if (step["setLabelFilter"] is { } labelled)
        {
            // The filter as a layout's JSON writes one, or null to clear it (ADR-0641).
            var filter = step["filter"] is { } written
                ? PivotCases.Layout(new JsonObject { ["rows"] = new JsonArray(new JsonObject { ["field"] = "f", ["labelFilter"] = written.DeepClone() }) }).Rows[0].LabelFilter
                : null;
            return (PivotLayoutEdits.SetLabelFilter(layout, (string)labelled!, filter), null);
        }
        if (step["setDateFilter"] is { } dated)
        {
            // The filter as a layout's JSON writes one, or null to clear it (ADR-0882).
            var filter = step["filter"] is { } written
                ? PivotCases.Layout(new JsonObject { ["rows"] = new JsonArray(new JsonObject { ["field"] = "f", ["dateFilter"] = written.DeepClone() }) }).Rows[0].DateFilter
                : null;
            return (PivotLayoutEdits.SetDateFilter(layout, (string)dated!, filter), null);
        }
        if (step["clearFilters"] is { } cleared)
            return (PivotLayoutEdits.ClearFilters(layout, (string)cleared!), null);
        if (step["setEmptyCells"] is { } emptyCells)
            return (PivotLayoutEdits.SetEmptyCells(layout, emptyCells.GetValue<string>()), null);
        if (step["setShowItemsWithNoData"] is { } noData)
            return (PivotLayoutEdits.SetShowItemsWithNoData(layout, noData.GetValue<string>(), step["show"]!.GetValue<bool>()), null);
        if (step["setMultipleFilters"] is { } several)
            return (PivotLayoutEdits.SetMultipleFilters(layout, (bool)several!), null);
        if (step["setSlicer"] is { } sliced)
            return (PivotLayoutEdits.SetSlicer(layout, (string)sliced!, (string?)step["slicer"] is { } kind ? Enum.Parse<PivotSlicer>(kind, ignoreCase: true) : null), null);
        if (step["setValueFilter"] is { } valued)
        {
            // The filter as a layout's JSON writes one, or null to clear it (ADR-0641).
            var filter = step["filter"] is { } written
                ? PivotCases.Layout(new JsonObject { ["rows"] = new JsonArray(new JsonObject { ["field"] = "f", ["valueFilter"] = written.DeepClone() }) }).Rows[0].ValueFilter
                : null;
            return (PivotLayoutEdits.SetValueFilter(layout, (string)valued!, filter), null);
        }
        if (step["setSort"] is { } sort)
        {
            var sorted = PivotCases.Layout(new JsonObject { ["rows"] = new JsonArray(new JsonObject { ["field"] = "f", ["sort"] = PivotCases.Must(step, "sort").DeepClone() }) });
            return (PivotLayoutEdits.SetSort(layout, (string)sort!, sorted.Rows[0].Sort), null);
        }
        if (step["setSubtotals"] is { } subtotals)
            return (PivotLayoutEdits.SetSubtotals(layout, (string)subtotals!, (bool)PivotCases.Must(step, "subtotals")), null);
        if (step["setCollapsed"] is { } collapse)
            return (PivotLayoutEdits.SetCollapsed(layout, (string)collapse!, PivotCases.ItemKeyOf(PivotCases.Must(step, "item")), (bool)PivotCases.Must(step, "collapsed")), null);
        if (step["setFieldCollapsed"] is { } field)
            return (PivotLayoutEdits.SetFieldCollapsed(layout, (string)field!, (bool)PivotCases.Must(step, "collapsed")), null);
        if (step["setValueField"] is { } index)
        {
            var value = PivotCases.Layout(new JsonObject { ["values"] = new JsonArray(PivotCases.Must(step, "value").DeepClone()) }).Values[0];
            var result = PivotLayoutEdits.SetValueField(layout, (int)index, value, infos, options);
            return (result.Layout, result);
        }
        if (step["setGrouping"] is { } grouped)
            return (PivotLayoutEdits.SetGrouping(layout, (string)grouped!, Grouping(step["grouping"], (string)grouped!), fields, options), null);
        if (step["choose"] is { } choice)
            return (PivotLayoutEdits.Choose(layout, PivotCases.Member<PivotLayoutChoice>((string)choice!)), null);
        throw new InvalidOperationException($"{step.ToJsonString()} names no edit the cases make.");
    }

    // What Group… is given, as a case writes it: {"kind": "range", "width": 10, "start": 0}, {"kind": "date", "units": ["month"]};
    // null ungroups.
    private static PivotGrouping? Grouping(JsonNode? written, string field)
    {
        if (written is null)
            return null;
        if ((string)written["kind"]! == "range")
            return new PivotRangeGrouping((double)written["width"]!, (double?)written["start"], (double?)written["end"]);
        return new PivotDateGrouping(
            [.. written["units"]!.AsArray().Select(unit => PivotCases.Member<PivotDateUnit>((string)unit!))], (int?)written["days"],
            written["start"] is { } start ? PivotDateGroup.DateOf((string)start!, "The start", field) : null,
            written["end"] is { } end ? PivotDateGroup.DateOf((string)end!, "The end", field) : null);
    }

    // The same, as Group… opens with it: null for a field in no groups.
    private static JsonObject? Written(PivotGrouping? grouping)
    {
        if (grouping is null)
            return null;
        var written = new JsonObject();
        if (grouping is PivotRangeGrouping range)
        {
            written["kind"] = "range";
            written["width"] = range.Width;
            if (range.Start is { } from)
                written["start"] = from;
            if (range.End is { } to)
                written["end"] = to;
            return written;
        }
        var date = (PivotDateGrouping)grouping;
        written["kind"] = "date";
        written["units"] = new JsonArray([.. date.Units.Select(unit => JsonValue.Create(PivotCases.Name(unit)))]);
        if (date.Days is { } days)
            written["days"] = days;
        if (date.Start is { } start)
            written["start"] = PivotDateGroup.DateText(start);
        if (date.End is { } end)
            written["end"] = PivotDateGroup.DateText(end);
        return written;
    }

    // Holds the case to the engine's answer, or writes the answer into it.
    private static void Hold(string file, string name, Func<JsonObject, JsonObject, JsonNode> answer)
    {
        var (document, entry) = PivotCases.Find(file, name);
        var answered = answer(document, entry);
        if (PivotCases.Writing)
        {
            PivotCases.Write(file, name, "expect", answered);
            return;
        }
        Assert.Equal(PivotCases.Must(entry, "expect").ToJsonString(), answered.ToJsonString());
    }
}
