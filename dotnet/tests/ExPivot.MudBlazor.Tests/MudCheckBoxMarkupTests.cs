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

    [Theory] // ADR-0451 / ADR-0062: an Item's checkbox is MudCheckBox's own markup, ticked and clear
    [InlineData(true)]
    [InlineData(false)]
    public void ADR0451_an_Items_checkbox_is_written_as_MudCheckBox_writes_it(bool ticked)
    {
        var drawn = Panel(new PivotItemChoiceView("a", "Rates & Credit <1>", ticked)).Find(".mud-ex-pivot-item");
        var component = Render<MudCheckBox<bool>>(ps => ps
            .Add(p => p.Value, ticked)
            .Add(p => p.Label, "Rates & Credit <1>")
            .Add(p => p.Dense, true)
            .Add(p => p.Size, Size.Small)
            .Add(p => p.Color, Color.Primary)
            .Add(p => p.Class, "mud-ex-pivot-item")
            .Add(p => p.UserAttributes, new Dictionary<string, object?> { [PivotScriptSlotAttributes.Item] = 0 }));

        Assert.Equal(MarkupShape.Of(component.Find(".mud-ex-pivot-item")), MarkupShape.Of(drawn));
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
}
