using Bunit;
using ExGrid.Testing;
using ExPivot.Chrome;
using global::MudBlazor;
using global::MudBlazor.Services;
using Microsoft.AspNetCore.Components;
using Xunit;

namespace ExPivot.MudBlazor.Tests;

/// <summary>
/// ADR-0451, the hunt of 2026-12-30: Filter… draws each Item in <c>MudCheckBox</c>'s markup without the component, as the
/// grid's filter panel draws a value. Held here: that the markup is what the restored MudBlazor's own component writes, and
/// that the list, which may hold 10,000 Items (ADR-0061), holds no component for each.
/// </summary>
public class MudCheckBoxMarkupTests : BunitContext
{
    public MudCheckBoxMarkupTests()
    {
        Services.AddMudServices();
        JSInterop.Mode = JSRuntimeMode.Loose;
    }

    private IRenderedComponent<MudPivotScriptItemFilter> Panel(params PivotItemChoiceView[] items) => Render<MudPivotScriptItemFilter>(ps => ps
        .Add(p => p.View, new PivotItemFilterView("Book", "", items, null, false, false, null, null, true, null, "Search", "(Select All)", "Loading", "OK", "Cancel")));

    [Theory] // ADR-0451 / ADR-0062: an Item's checkbox is MudCheckBox's own markup, ticked and clear, but for the outermost element's name
    [InlineData(true)]
    [InlineData(false)]
    public void ADR0451_an_Items_checkbox_is_written_as_MudCheckBox_writes_it(bool ticked)
    {
        var drawn = Panel(new PivotItemChoiceView("a", "Rates &amp; <b>Credit</b>", ticked)).Find(".mud-ex-pivot-item");
        var component = Render<MudCheckBox<bool>>(ps => ps
            .Add(p => p.Value, ticked)
            .Add(p => p.Label, "Rates &amp; <b>Credit</b>")
            .Add(p => p.Dense, true)
            .Add(p => p.Size, Size.Small)
            .Add(p => p.Color, Color.Primary)
            .Add(p => p.Class, "mud-ex-pivot-item")
            .Add(p => p.UserAttributes, new Dictionary<string, object?> { [PivotScriptSlotAttributes.Item] = 0 }));

        Assert.Equal(MarkupShape.Of(component.Find(".mud-ex-pivot-item"), named: "section"), MarkupShape.Of(drawn));
    }

    [Fact] // ADR-0410: a press names an Item by its place, so each row's mark, words and tick are one Item's
    public void ADR0410_each_row_is_marked_worded_and_ticked_for_its_own_Item()
    {
        var rows = Panel(new("a", "Rates", true), new("b", "Credit", false), new("c", "FX", true)).FindAll(".mud-ex-pivot-item");

        Assert.Equal(["0 Rates True", "1 Credit False", "2 FX True"], rows.Select(row =>
        {
            var box = row.QuerySelector("input")!;
            Assert.Equal(box.HasAttribute("checked"), row.QuerySelector(".mud-checkbox-true") is not null);
            return $"{box.GetAttribute(PivotScriptSlotAttributes.Item)} {row.TextContent.Trim()} {box.HasAttribute("checked")}";
        }));
    }

    [Fact] // ADR-0410 section 2: (Select All)'s change is the script's to hear, and it is ticked as the view says, never by itself
    public void ADR0410_Select_All_pressed_is_drawn_as_the_view_says_until_the_view_says_otherwise()
    {
        var panel = Panel(new("a", "Rates", true), new("b", "Credit", false));
        Assert.Contains("mud-checkbox-null", panel.Find(".mud-ex-pivot-select-all input").ParentElement!.ClassName);

        panel.Find(".mud-ex-pivot-select-all input").Change(true);

        Assert.Contains("mud-checkbox-null", panel.Find(".mud-ex-pivot-select-all input").ParentElement!.ClassName);
    }

    [Fact] // ADR-0451 / ADR-0003: an Item of the list is markup, and a longer list holds no more components
    public void ADR0451_an_Item_adds_no_component_to_the_panel()
    {
        int Components(int items) => Panel([.. Enumerable.Range(0, items).Select(i => new PivotItemChoiceView($"k{i}", $"Book {i}", i % 2 == 0))])
            .FindComponents<ComponentBase>().Count;

        var few = Components(1);
        Assert.True(few > 1, "the panel's own controls are components, and none was found");
        Assert.Equal(few, Components(50));
    }

    [Fact] // ADR-0451: MudBlazor's stylesheet costs a run of divs the square of its length, so a longer list holds no longer one
    public void ADR0451_an_Item_adds_no_div_beside_the_others()
    {
        int Divs(int items) => Panel([.. Enumerable.Range(0, items).Select(i => new PivotItemChoiceView($"k{i}", $"Book {i}", true))])
            .Find(".mud-ex-pivot-item-list").Children.Count(child => child.LocalName == "div");

        Assert.Equal(Divs(1), Divs(50));
    }
}
