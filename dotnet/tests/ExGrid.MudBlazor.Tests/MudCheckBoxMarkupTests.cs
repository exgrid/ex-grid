using Bunit;
using ExGrid.Chrome;
using ExGrid.Testing;
using global::MudBlazor;
using Microsoft.AspNetCore.Components;
using Xunit;

namespace ExGrid.MudBlazor.Tests;

/// <summary>
/// ADR-0451, the hunt of 2026-12-30: the filter panel draws each value in <c>MudCheckBox</c>'s markup without the
/// component. Held here: that the markup is what the restored MudBlazor's own component writes, so a version that changes
/// its checkbox fails by name rather than leaving the list looking like the last one's; and that the list holds no
/// component for each value.
/// </summary>
public class MudCheckBoxMarkupTests : MudTestContext
{
    private static readonly GridFilterWords Words = new("OK", "Cancel", "Search", "Add current selection to filter", "(Select All)",
        "(Select All Search Results)", "And", "Or", "(none)");

    private IRenderedComponent<MudExGridScriptFilterPanel> Panel(params GridFilterEntryView[] entries) => Render<MudExGridScriptFilterPanel>(ps => ps
        .Add(p => p.View, new GridFilterView("Book", ColumnType.Text, new GridFilterValueListView("", false, false, SelectAllState.Mixed, entries), null, true, false, Words))
        .Add(p => p.Chrome, MudGridChrome.Default));

    [Theory] // ADR-0451 / WR-1: a value's checkbox is MudCheckBox's own markup, ticked and clear, but for the outermost element's name
    [InlineData(true)]
    [InlineData(false)]
    public void ADR0451_a_values_checkbox_is_written_as_MudCheckBox_writes_it(bool ticked)
    {
        var drawn = Panel(new GridFilterEntryView("Rates & Credit <1>", false, ticked)).Find(".mud-ex-grid-filter-value");
        var component = Render<MudCheckBox<bool>>(ps => ps
            .Add(p => p.Value, ticked)
            .Add(p => p.Label, "Rates & Credit <1>")
            .Add(p => p.Dense, true)
            .Add(p => p.Size, Size.Small)
            .Add(p => p.Class, "mud-ex-grid-filter-value")
            .Add(p => p.UserAttributes, new Dictionary<string, object?> { [ScriptSlotAttributes.FilterValue] = 0 }));

        Assert.Equal(MarkupShape.Of(component.Find(".mud-ex-grid-filter-value"), named: "section"), MarkupShape.Of(drawn));
    }

    [Fact] // ADR-0451 / ADR-0003: a value of the list is markup, and a longer list holds no more components
    public void ADR0451_a_value_adds_no_component_to_the_panel()
    {
        int Components(int values) => Panel([.. Enumerable.Range(0, values).Select(i => new GridFilterEntryView($"Book {i}", false, i % 2 == 0))])
            .FindComponents<ComponentBase>().Count;

        var few = Components(1);
        Assert.True(few > 1, "the panel's own controls are components, and none was found");
        Assert.Equal(few, Components(50));
    }

    [Fact] // ADR-0451: MudBlazor's stylesheet costs a run of divs the square of its length, so a longer list holds no longer one
    public void ADR0451_a_value_adds_no_div_beside_the_others()
    {
        int Divs(int values) => Panel([.. Enumerable.Range(0, values).Select(i => new GridFilterEntryView($"Book {i}", false, true))])
            .Find(".mud-ex-grid-filter-values").Children.Count(child => child.LocalName == "div");

        Assert.Equal(Divs(1), Divs(50));
    }
}
