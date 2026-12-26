using ExChart.Engine;

namespace ExChart.Components;

/// <summary>What a drawing is made from, as it crosses to the browser (ADR-0370 section 1). Another one is another instance.</summary>
internal abstract class Drawn
{
    /// <summary>All of it, as JSON.</summary>
    public abstract string Whole { get; }

    /// <summary>The outlines of the map it is on, which cross beside it and not again for the next one on the same map (ADR-0961); null where it is on none.</summary>
    public virtual IReadOnlyList<MapOutline>? Outlines => null;

    /// <summary>What came since <paramref name="held"/>, which the browser has, as JSON; null where it is sent whole.</summary>
    public virtual string? Since(Drawn held) => null;
}

/// <summary>A Surface Definition as it crosses: whole each time.</summary>
internal sealed class DrawnSurface(string json) : Drawn
{
    /// <inheritdoc />
    public override string Whole => json;
}

/// <summary>
/// A Chart Definition as it crosses: whole, or, to a browser that has one it was updated from, what came since alone (ADR-0938). One hundred thousand points
/// are not sent again for the one that came.
/// </summary>
internal sealed class DrawnChart : Drawn
{
    private readonly Run _run;
    // Whether what the browser holds of values let go of has come to be the most of it: it is sent what is left with the update.
    private readonly bool _trims;
    private string? _whole;

    private DrawnChart(ChartDefinition definition, Run run, string? whole, bool trims) => (Definition, _run, _whole, _trims) = (definition, run, whole, trims);

    /// <summary>The definition.</summary>
    public ChartDefinition Definition { get; }

    /// <summary>The Row Keys its points carry, and those of points let go of lately.</summary>
    public RowKeys Rows => _run.Held.Rows;

    /// <summary>The number of the first definition this one has come of by nothing but updates; its own where it was handed whole.</summary>
    public int Began => _run.Began;

    /// <summary>The definition numbered <paramref name="generation"/>, handed after <paramref name="before"/>.</summary>
    /// <exception cref="NotSupportedException">The definition holds what the chart in the browser cannot be handed.</exception>
    public static DrawnChart Of(ChartDefinition definition, DrawnChart? before, int generation)
    {
        if (ChartWire.Refusal(definition) is { } refused)
            throw new NotSupportedException(refused);
        if (before is not null && definition.UpdatesSince(before.Definition) is { } updates && before._run.Takes(definition, updates, out var trims))
            return new(definition, before._run, null, trims);
        var held = ChartHeld.Of(definition);
        return new(definition, new Run(held, generation), ChartWire.Definition(definition, held), false);
    }

    /// <inheritdoc />
    public override string Whole => _whole ??= ChartWire.Definition(Definition, Held);

    /// <inheritdoc />
    public override IReadOnlyList<MapOutline>? Outlines => Definition.Map is { Outlines: { Count: > 0 } outlines } ? outlines : null;

    // What this one holds and no other of its run, which may have gone on.
    private ChartHeld Held => ChartHeld.Of(Definition, _run.Held.Written)
        ?? throw new InvalidOperationException("Internal: an updated chart writes a series by texts the browser was not told of.");

    /// <inheritdoc />
    public override string? Since(Drawn held) => held is DrawnChart chart && chart._run == _run && Definition.UpdatesSince(chart.Definition) is { } updates
        ? ChartWire.Updates(Definition, updates, _run.Held.Written, _trims ? Held : null) : null;

    /// <summary>Whether a point of the series may still stand at <paramref name="position"/>: false where the updates let go of everything up to it.</summary>
    public bool Reaches(string series, double position) => Definition.Series.FirstOrDefault(s => s.Id == series) is { } own && own.Points.Any(p => p.X <= position);

    // Charts each updated from the last, and what the browser holds of them all.
    private sealed class Run(ChartHeld held, int began)
    {
        public ChartHeld Held { get; private set; } = held;

        public int Began { get; } = began;

        // False where the browser would need to be told of a series, as it is of a whole chart, before it could write what came.
        public bool Takes(ChartDefinition definition, IReadOnlyList<ChartUpdate> updates, out bool trims)
        {
            trims = false;
            if (Held.Takes(definition, updates))
                return true;
            // Two values or two rows apart that the browser would hold as one, or more let go of than is held: read again from what is left, which refuses the first
            // by name where both are still there.
            if (ChartHeld.Of(definition, Held.Written) is not { } again)
                return false;
            (Held, trims) = (again, true);
            return true;
        }
    }
}
