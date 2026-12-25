using System.Text.Json;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;

namespace ExGrid.Components;

/// <summary>A Row Panel the script mounted (ADR-0876, ADR-0410 section 6): the row it is open under by the id the bridge knows
/// it by, which the grid's <c>RowPanel</c> is drawn from in .NET and moved into the panel.</summary>
/// <param name="Row">The row's id, which <c>ScriptRows</c> holds while the browser holds the row.</param>
internal sealed record RowPanelSlot(long Row)
{
    /// <summary>The slot's name, as the script names it.</summary>
    public const string Name = "rowPanel";

    /// <summary>The panel the script's data name.</summary>
    public static RowPanelSlot Of(string context)
    {
        using var document = JsonDocument.Parse(context);
        return new RowPanelSlot(document.RootElement.GetProperty("row").GetInt64());
    }
}

/// <summary>A Row Panel's contents in its slot: drawn with the grid, and drawn again on their own with each render of the page,
/// whose state they may read, so the grid's other slots are not drawn for it.</summary>
/// <typeparam name="TRow">The row type.</typeparam>
internal sealed class RowPanelContents<TRow> : ComponentBase, IDisposable
{
    /// <summary>The row the panel is open under, as the browser was last sent it.</summary>
    [Parameter]
    public TRow? Row { get; set; }

    /// <summary>What a row's panel shows, as the page now has it.</summary>
    [Parameter]
    public RenderFragment<TRow>? Draw { get; set; }

    /// <summary>Told the contents as they come (<c>true</c>) and go (<c>false</c>).</summary>
    [Parameter]
    public Action<RowPanelContents<TRow>, bool>? Standing { get; set; }

    /// <summary>The page rendered with <paramref name="draw"/>: the contents are drawn again.</summary>
    internal void Redraw(RenderFragment<TRow> draw)
    {
        Draw = draw;
        StateHasChanged();
    }

    /// <inheritdoc />
    protected override void OnInitialized()
        => (Standing ?? throw new InvalidOperationException("Internal: a Row Panel's contents drawn without the grid's Standing.")).Invoke(this, true);

    /// <inheritdoc />
    protected override void BuildRenderTree(RenderTreeBuilder builder)
        => builder.AddContent(0, (Draw ?? throw new InvalidOperationException("Internal: a Row Panel's contents drawn without the grid's RowPanel."))
            .Invoke(Row ?? throw new InvalidOperationException("Internal: a Row Panel's contents drawn without their row.")));

    /// <inheritdoc />
    public void Dispose() => Standing?.Invoke(this, false);
}
