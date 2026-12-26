namespace ExChart;

/// <summary>
/// Charts read and narrowed together (ADR-0932): make one, keep it in a field, and hand the same one to each chart that belongs together, as its
/// <c>Sync</c>. What is read on one, by the pointer, a key or a tap, is shown on the others at the same position, and a range narrowed on one narrows the
/// others. The reading stays in the browser: nothing of it reaches .NET.
/// </summary>
public sealed class ChartSync
{
    // The name the charts' browser halves find one another by, which no other Chart Sync has.
    internal string Id { get; } = Guid.NewGuid().ToString("N");
}
