using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// What the shares of a Stack are of (ADR-0901): every series the definition has in it, the hidden ones included, and what they come to. Held to the
/// Script Core's <c>shares.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal sealed class Shares(Stack of)
{
    /// <summary>Why a Stack has no shares at a position.</summary>
    public enum Lack
    {
        /// <summary>One of its series has no value there.</summary>
        Missing,

        /// <summary>Values of both signs stand there.</summary>
        Mixed,

        /// <summary>Its values come to zero.</summary>
        Zero,
    }

    private Dictionary<double, double>? _wholes;

    /// <summary>The Stack with every series the definition has in it.</summary>
    public Stack Of { get; } = of;

    /// <summary>What they come to, by position: only where every one has a value, no two on different sides of zero, and they do not come to zero.</summary>
    public IReadOnlyDictionary<double, double> Wholes => _wholes ??= Along();

    /// <summary>What they come to at <paramref name="x"/>, as <see cref="Wholes"/> has it, without the other positions; null where there are no shares.</summary>
    public double? WholeAt(double x)
    {
        if (Bars.At(Of, x) is not { } at || LackAt(at) is not null)
            return null;
        var whole = 0d;
        foreach (var s in Of.Members)
            whole += Held.ValueAt(s, x)!.Value.ToDouble();
        return whole;
    }

    // Added up in the definition's order, as what is drawn is, so that the last one ends at the whole and not a rounding from it.
    private Dictionary<double, double> Along()
    {
        if (Of.Holds)
            return Of.Positions.Select(x => (X: x, Whole: WholeAt(x))).Where(at => at.Whole is not null).ToDictionary(at => at.X, at => at.Whole!.Value);
        var sums = new Dictionary<double, double>();
        foreach (var p in Of.Members.SelectMany(s => s.Points))
            sums[p.X] = sums.GetValueOrDefault(p.X) + (p.Y?.ToDouble() ?? 0);
        return Bars.Along(Of).Where(at => LackAt(at) is null).ToDictionary(at => at.X, at => sums[at.X]);
    }

    /// <summary>Why a Stack that holds <paramref name="at"/> has no shares there, or null.</summary>
    public static Lack? LackAt(StackAt at) =>
        at.Total is not { } total ? Lack.Missing : at.Mixed ? Lack.Mixed : total.ToDouble() == 0 ? Lack.Zero : null;

    /// <summary>A share as it is written: with one decimal at most, and never as nothing or as the whole where it is neither.</summary>
    public static string Write(double share) => share is > 0 and < 0.0005 ? "<0.1%"
        : share is < 1 and >= 0.9995 ? ">99.9%"
        : (share * 100).ToString("0.#", CultureInfo.InvariantCulture) + "%";
}
