using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;
using Microsoft.AspNetCore.Components.Web;
using Icons = MudBlazor.Icons;

namespace ExGrid.MudBlazor;

/// <summary>
/// A <c>MudCheckBox</c>'s markup, written without the component, for a list that holds one for each value of the data
/// (ADR-0451, the hunt of 2026-12-30; ADR-0003's reason). A component for each cost WebAssembly 1.7 s to open a list of
/// 600 values, and this 0.5 s. The change of a value is the adapter's script's to hear, in the browser (ADR-0410 section
/// 2), so nothing is lost with the component's own handlers. It is dense and small, as the family's lists draw it, and a
/// layer-2 test holds it to what <c>MudCheckBox</c> writes for the same parameters, whichever MudBlazor is restored.
/// Compiled into each Wrapper that draws such a list.
/// </summary>
internal static class MudCheckBoxMarkup
{
    private const string Icon = "<svg class=\"mud-icon-root mud-svg-icon mud-icon-size-small\" focusable=\"false\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" role=\"img\">";
    private static readonly MarkupString Ticked = new(Icon + Icons.Material.Filled.CheckBox + "</svg>");
    private static readonly MarkupString Clear = new(Icon + Icons.Material.Filled.CheckBoxOutlineBlank + "</svg>");

    /// <summary>
    /// The classes of the control's outermost element, which the list writes itself, with its own class beside them and the
    /// value's <c>@key</c> where the list moves: a key inside a fragment would key nothing. The component writes it as a
    /// <c>div</c>. A list writes a <c>section</c>, which looks the same and, without a name, is read the same: MudBlazor's stylesheet asks of
    /// every <c>div</c> whether a drawer stands anywhere before it among its siblings (<c>.mud-drawer… ~ div:not(.mud-main-content)</c>),
    /// so a run of <c>div</c>s costs the browser the square of its length: 10,000 Items took it 25 s (ADR-0451).
    /// </summary>
    internal const string Control = "mud-input-control mud-input-control-boolean-input";

    /// <summary>What stands in that element for one value: <c>MudCheckBox</c> with <c>Dense</c>, <c>Size.Small</c>, this value, label and colour.</summary>
    /// <param name="ticked">Whether it is ticked.</param>
    /// <param name="label">The value's words.</param>
    /// <param name="primary">Whether it is drawn in <c>Color.Primary</c>, or else in the default colour.</param>
    /// <param name="mark">The attribute the adapter's script finds it by.</param>
    /// <param name="index">The place of the value the mark names.</param>
    internal static RenderFragment Of(bool ticked, string label, bool primary, string mark, int index) => builder =>
    {
        builder.OpenElement(0, "div");
        builder.AddAttribute(1, "class", "mud-input-control-input-container");
        builder.OpenElement(2, "label");
        builder.AddAttribute(3, "class", "mud-checkbox mud-input-content-placement-end");
        // As the component: a press on a value is no click of the Consumer's markup round the grid.
        builder.AddEventStopPropagationAttribute(4, "onclick", true);
        builder.OpenElement(5, "span");
        builder.AddAttribute(6, "class", (primary, ticked) switch
        {
            (true, true) => "mud-button-root mud-icon-button mud-primary-text hover:mud-primary-hover mud-checkbox-dense mud-ripple mud-ripple-checkbox mud-checkbox-true",
            (true, false) => "mud-button-root mud-icon-button mud-primary-text hover:mud-primary-hover mud-checkbox-dense mud-ripple mud-ripple-checkbox mud-checkbox-false",
            (false, true) => "mud-button-root mud-icon-button mud-default-text hover:mud-default-hover mud-checkbox-dense mud-ripple mud-ripple-checkbox mud-checkbox-true",
            (false, false) => "mud-button-root mud-icon-button mud-default-text hover:mud-default-hover mud-checkbox-dense mud-ripple mud-ripple-checkbox mud-checkbox-false",
        });
        builder.OpenElement(7, "input");
        builder.AddAttribute(8, "tabindex", "0");
        builder.AddAttribute(9, mark, index);
        builder.AddAttribute(10, "type", "checkbox");
        builder.AddAttribute(11, "class", "mud-checkbox-input");
        builder.AddAttribute(12, "checked", ticked);
        builder.CloseElement();
        builder.AddContent(13, ticked ? Ticked : Clear);
        builder.CloseElement();
        builder.OpenElement(14, "span");
        builder.AddAttribute(15, "class", "mud-typography mud-typography-body1");
        builder.AddContent(16, label);
        builder.CloseElement();
        builder.CloseElement();
        builder.CloseElement();
    };
}
