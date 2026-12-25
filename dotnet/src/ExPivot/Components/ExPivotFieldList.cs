using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;

namespace ExPivot.Components;

/// <summary>
/// The place on the page an <see cref="ExPivot"/>'s Field List stands in, instead of beside its report (ADR-0784): a side
/// panel, a drawer, another column of the page. Hand the same <see cref="PivotFieldListPlace"/> to this component and to
/// the pivot's <see cref="ExPivot.FieldListPlace"/>; either may render first, and this one may come and go. The Field List
/// fills the element this renders, and is drawn by the pivot's Chrome. Under ExPivot.MudBlazor, wrap this in a
/// MudExGridPaper, as the pivot is, for the theme's colours.
/// </summary>
public sealed class ExPivotFieldList : ComponentBase, IDisposable
{
    private ElementReference _element;
    private PivotFieldListPlace? _place;
    private bool _rendered;

    /// <summary>The place, which the pivot is handed too.</summary>
    [Parameter, EditorRequired] public PivotFieldListPlace Place { get; set; } = default!;

    /// <inheritdoc />
    protected override void OnParametersSet()
    {
        if (Place is null)
            throw new InvalidOperationException("ExPivotFieldList takes the Place its pivot is handed as FieldListPlace (ADR-0784).");
        if (ReferenceEquals(Place, _place))
            return;
        _place?.Leave(this);
        _place = Place;
        if (_rendered)
            Place.Take(this, _element);
    }

    /// <inheritdoc />
    protected override bool ShouldRender() => !_rendered;

    /// <inheritdoc />
    protected override void BuildRenderTree(RenderTreeBuilder builder)
    {
        builder.OpenElement(0, "div");
        builder.AddAttribute(1, "class", "ex-pivot-field-list-place");
        builder.AddElementReferenceCapture(2, element => _element = element);
        builder.CloseElement();
    }

    /// <inheritdoc />
    protected override void OnAfterRender(bool firstRender)
    {
        if (!firstRender)
            return;
        _rendered = true;
        _place?.Take(this, _element);
    }

    /// <summary>The place left the page: the Field List stands nowhere until another component renders it.</summary>
    public void Dispose() => _place?.Leave(this);
}

/// <summary>
/// A place on the page for one <see cref="ExPivot"/>'s Field List (ADR-0784). Make one per pivot, in the component that
/// renders both, and hand it to <see cref="ExPivot.FieldListPlace"/> and to the <see cref="ExPivotFieldList"/> that
/// renders it.
/// </summary>
public sealed class PivotFieldListPlace
{
    private ExPivotFieldList? _by;

    /// <summary>The element rendered for it, or null while none is.</summary>
    internal ElementReference? Element { get; private set; }

    /// <summary>Raised when <see cref="Element"/> changes.</summary>
    internal event Action? Moved;

    internal void Take(ExPivotFieldList by, ElementReference element)
    {
        _by = by;
        Element = element;
        Moved?.Invoke();
    }

    // Only the component that renders it now takes it away: one it replaced is disposed after.
    internal void Leave(ExPivotFieldList by)
    {
        if (!ReferenceEquals(_by, by))
            return;
        _by = null;
        Element = null;
        Moved?.Invoke();
    }
}
