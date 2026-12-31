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
        .Add(p => p.View, View(entries))
        .Add(p => p.Chrome, MudGridChrome.Default));

    private static GridFilterView View(GridFilterEntryView[] entries, bool addOffered = false)
        => new("Book", ColumnType.Text, new GridFilterValueListView("", addOffered, false, SelectAllState.Mixed, entries), null, true, false, Words);

    [Theory] // ADR-0451 / WR-1: a value's checkbox is MudCheckBox's own markup, ticked and clear, but for the outermost element's name
    [InlineData(true)]
    [InlineData(false)]
    public void ADR0451_a_values_checkbox_is_written_as_MudCheckBox_writes_it(bool ticked)
    {
        var drawn = Panel(new GridFilterEntryView("Rates &amp; <b>Credit</b>", false, ticked)).Find(".mud-ex-grid-filter-value");
        var component = Render<MudCheckBox<bool>>(ps => ps
            .Add(p => p.Value, ticked)
            .Add(p => p.Label, "Rates &amp; <b>Credit</b>")
            .Add(p => p.Dense, true)
            .Add(p => p.Size, Size.Small)
            .Add(p => p.Class, "mud-ex-grid-filter-value")
            .Add(p => p.UserAttributes, new Dictionary<string, object?> { [ScriptSlotAttributes.FilterValue] = 0 }));

        Assert.Equal(MarkupShape.Of(component.Find(".mud-ex-grid-filter-value"), named: "section"), MarkupShape.Of(drawn));
    }

    [Fact] // ADR-0410: a press names a value by its place, so each row's mark, words and tick are one value's
    public void ADR0410_each_row_is_marked_worded_and_ticked_for_its_own_value()
    {
        var rows = Panel(new("Rates", false, true), new("Credit", false, false), new("(Blanks)", true, true), new("FX", false, false)).FindAll(".mud-ex-grid-filter-value");

        Assert.Equal(["0 Rates True", "1 Credit False", "2 (Blanks) True", "3 FX False"], rows.Select(row =>
        {
            var box = row.QuerySelector("input")!;
            Assert.Equal(box.HasAttribute("checked"), row.QuerySelector(".mud-checkbox-true") is not null);
            return $"{box.GetAttribute(ScriptSlotAttributes.FilterValue)} {row.TextContent.Trim()} {box.HasAttribute("checked")}";
        }));
    }

    [Fact] // ADR-0410: each row is keyed by its value, and two values can read the same (1.001 and 1.002 to two places)
    public void ADR0410_two_values_that_read_the_same_are_both_drawn_and_drawn_again()
    {
        GridFilterEntryView[] all = [new("1.00", false, true), new("1.00", false, false), new("2.00", false, true), new("(Blanks)", true, true), new("(Blanks)", false, false)];
        var panel = Panel(all);
        string[] Ticks() => [.. panel.FindAll(".mud-ex-grid-filter-value").Select(row => $"{row.TextContent.Trim()} {row.QuerySelector("input")!.HasAttribute("checked")}")];
        Assert.Equal(["1.00 True", "1.00 False", "2.00 True", "(Blanks) True", "(Blanks) False"], Ticks());

        panel.Render(ps => ps.Add(p => p.View, View([all[0], all[1] with { Checked = true }])));

        Assert.Equal(["1.00 True", "1.00 True"], Ticks());
    }

    [Theory] // ADR-0410 section 2: the box's change is the script's to hear, and it is ticked as the view says, never by itself
    [InlineData(".mud-ex-grid-filter-all input")]
    [InlineData(".mud-ex-grid-filter-add input")]
    public void ADR0410_a_box_pressed_is_drawn_as_the_view_says_until_the_view_says_otherwise(string control)
    {
        var panel = Render<MudExGridScriptFilterPanel>(ps => ps
            .Add(p => p.View, View([new("Rates", false, true)], addOffered: true))
            .Add(p => p.Chrome, MudGridChrome.Default));
        var before = panel.Find(control).ParentElement!.ClassName;

        panel.Find(control).Change(true);

        Assert.Equal(before, panel.Find(control).ParentElement!.ClassName);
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
