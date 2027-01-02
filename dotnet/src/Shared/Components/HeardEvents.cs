namespace ExGrid.Components;

/// <summary>
/// The events the browser raised in a Blazor Script adapter, handed to the Consumer one at a time in the order raised
/// (ADR-0370 section 1): a handler that awaits finishes before the next is called, and what it throws fails the
/// component, as Blazor's own do. Compiled into each adapter but ExGrid's, whose events are answered, and may send the
/// browser state, in the turn they are handed in.
/// </summary>
/// <remarks>Used on the component's dispatcher only, as what it hands the Consumer is.</remarks>
internal sealed class HeardEvents
{
    private readonly Queue<Func<Task>> _waiting = new();
    private bool _handing;

    /// <summary>Hears one event: reads it now, and hands it once every event before it has been. Done once it waits behind
    /// one being handed, or, being first, once it and all that came meanwhile have been handed.</summary>
    /// <param name="read">What to hand the Consumer, read against the parameters as they stand as the event arrives; null
    /// for an event nobody hears. One it throws on fails the component in its turn, as a handler's exception does.</param>
    /// <param name="gone">Whether the component was disposed: what still waits is handed to nobody.</param>
    /// <param name="fail">The component's <c>DispatchExceptionAsync</c>.</param>
    /// <returns>Whether anybody hears the event.</returns>
    public async Task<bool> HearAsync(Func<Func<Task>?> read, Func<bool> gone, Func<Exception, Task> fail)
    {
        Func<Task>? hand;
        try
        {
            hand = read();
        }
        catch (Exception ex)
        {
            hand = () => Task.FromException(ex);
        }
        if (hand is null)
            return false;
        _waiting.Enqueue(hand);
        if (_handing)
            return true;
        _handing = true;
        try
        {
            while (_waiting.TryDequeue(out var next))
            {
                if (gone())
                    continue;
                try
                {
                    await next();
                }
                catch (Exception ex)
                {
                    await fail(ex);
                }
            }
        }
        finally
        {
            _handing = false;
        }
        return true;
    }
}
