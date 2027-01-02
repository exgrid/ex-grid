using Microsoft.JSInterop;

namespace ExGrid.Components;

/// <summary>
/// The browser's half of a Blazor Script adapter, let go (ADR-0370 section 1). Compiled into each adapter, so every one
/// stops its module alike: what one of them takes a closing circuit to have said, the others do.
/// </summary>
internal static class ScriptModule
{
    /// <summary>Stops what the module attached, and lets go what .NET holds of the browser.</summary>
    /// <param name="attached">The handle the attach answered; null where nothing attached.</param>
    /// <param name="module">The module; null where it never loaded.</param>
    public static async Task ReleaseAsync(IJSObjectReference? attached, IJSObjectReference? module)
    {
        try
        {
            if (attached is not null)
            {
                await attached.InvokeVoidAsync("dispose");
                await attached.DisposeAsync();
            }
            if (module is not null)
                await module.DisposeAsync();
        }
        catch (Exception ex) when (ex is JSDisconnectedException or OperationCanceledException)
        {
            // The circuit is gone, or is closing and has called off what it had sent the browser, and the page goes with
            // it: nothing is left there to stop. Raised, the cancellation would stand in the host's log as an unhandled
            // exception, as a Board's did (the Hunt's widened Server runs, 2026-10-30 to 2026-11-02).
        }
    }
}
