using Microsoft.AspNetCore.Components;
using MudBlazor;

namespace ExGrid.MudBlazor;

/// <summary>
/// A <c>MudCheckBox</c> that is ticked as its <c>Value</c> says and never by itself, for a part the Script Core draws
/// (ADR-0410). Its change is the adapter's script's to hear, in the browser (section 2), and comes back as the
/// <c>Value</c> of the next render. The component's own handler ticks the box it draws as well, and it stays so where the
/// next <c>Value</c> is the one it had: with several changes drawn at once, on a circuit too slow for each, "(Select All)"
/// stood clear over a list with every value ticked. Dense and small, as the family's parts draw it. Compiled into each
/// Wrapper that draws such a part, and so drawn by <see cref="Of"/> and not as an element: Razor takes only a public
/// component for one, and this is no part of the contract (ADR-0201).
/// </summary>
internal sealed class MudDrawnCheckBox : MudCheckBox<bool?>
{
    /// <summary>The box, ticked, clear, or, for <see langword="null"/>, standing for some ticked and some not.</summary>
    /// <param name="ticked">What it says.</param>
    /// <param name="label">Its words.</param>
    /// <param name="color">MudBlazor's colour for it.</param>
    /// <param name="css">The part's own class for it.</param>
    /// <param name="attributes">The attributes on the control, the adapter's mark among them.</param>
    /// <param name="key">What it stands for, where another box can come to be drawn in its place.</param>
    internal static RenderFragment Of(bool? ticked, string label, Color color, string? css, Dictionary<string, object?> attributes, object? key = null) => builder =>
    {
        builder.OpenComponent<MudDrawnCheckBox>(0);
        builder.SetKey(key);
        builder.AddComponentParameter(1, nameof(Value), ticked);
        builder.AddComponentParameter(2, nameof(Label), label);
        builder.AddComponentParameter(3, nameof(Dense), true);
        builder.AddComponentParameter(4, nameof(Size), Size.Small);
        builder.AddComponentParameter(5, nameof(Color), color);
        builder.AddComponentParameter(6, nameof(Class), css);
        builder.AddComponentParameter(7, nameof(UserAttributes), attributes);
        builder.CloseComponent();
    };

    /// <inheritdoc />
    protected override Task OnChange(ChangeEventArgs args) => Task.CompletedTask;
}
