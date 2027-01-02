using System.Text.Json;
using Microsoft.JSInterop;

namespace ExGrid.Components;

/// <summary>
/// The browser's half of a Blazor Script adapter, loaded and let go (ADR-0370 section 1). Compiled into each adapter, so
/// every one refuses and stops its module alike: what one of them takes a closing circuit to have said, the others do.
/// </summary>
internal static class ScriptModule
{
    /// <summary>
    /// Loads the script a build was made with, and answers null where it could not be had (ADR-0123): another version's,
    /// one older than the stamp, which has no <c>stamp</c> to call, one that does not load, or one whose load the circuit
    /// called off, as it does when it has waited a minute for the browser. Blazor lets a cancellation out of a
    /// component's own turn pass without a word, so that last one raised would leave the component busy and silent. What
    /// is refused is let go here: nothing of it is called.
    /// </summary>
    /// <param name="js">The browser.</param>
    /// <param name="address">The address the script is imported by (<see cref="PackageFile"/>).</param>
    /// <param name="stamp">The stamp of the script this build was made with.</param>
    /// <param name="loading">Told of the module as it arrives, before it is asked anything: a component disposed
    /// meanwhile lets it go.</param>
    public static async Task<IJSObjectReference?> LoadAsync(IJSRuntime js, string address, string stamp, Action<IJSObjectReference> loading)
    {
        IJSObjectReference? module = null;
        string? answered = null;
        try
        {
            module = await js.InvokeAsync<IJSObjectReference>("import", address);
            loading(module);
            answered = await module.InvokeAsync<string?>("stamp");
        }
        catch (Exception ex) when (ex is JSException or JsonException or JSDisconnectedException or ObjectDisposedException or OperationCanceledException)
        {
            // No stamp was had, and an answer that is not a string is no stamp of this family's: refused below.
        }
        if (module is not null && answered == stamp)
            return module;
        await ReleaseAsync(null, module);
        return null;
    }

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
