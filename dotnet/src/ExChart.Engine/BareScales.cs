namespace ExChart.Engine;

/// <summary>
/// A scale that is drawn along no axis: a dial's (ADR-0959), and the one read outward from a middle (ADR-0960). The ends asked for are the least it holds, and it says its
/// ends, the round numbers between them and the Reference Lines on it.
/// </summary>
internal static class BareScales
{
    /// <summary>A place on a bare scale that says its value.</summary>
    public readonly record struct Tick(double Value, string Text);

    /// <summary>A Reference Line on a bare scale: at one value, or from one to another as far as the scale goes.</summary>
    public readonly record struct Line(ReferenceLine Of, string Says, double From, double To);

    /// <summary>A bare scale.</summary>
    /// <param name="From">Where it begins.</param>
    /// <param name="To">Where it ends.</param>
    /// <param name="Ticks">Its two ends and the round numbers between them, in order.</param>
    /// <param name="Lines">The Reference Lines on it.</param>
    /// <param name="Notes">What the Notes say of it.</param>
    public sealed record Scale(double From, double To, IReadOnlyList<Tick> Ticks, IReadOnlyList<Line> Lines, IReadOnlyList<string> Notes);

    /// <summary>What a bare scale holds.</summary>
    /// <param name="Values">The values read on it, each with the name a Note says it by.</param>
    /// <param name="From">The end asked for that it begins at; null for zero.</param>
    /// <param name="To">The end asked for that it goes to; null for none.</param>
    /// <param name="Last">Where it ends at the least where no end was asked for.</param>
    /// <param name="Code">The Format Code its numbers are written with.</param>
    /// <param name="Lines">The Reference Lines it goes as far as.</param>
    public sealed record Held(IEnumerable<(double At, string Name)> Values, double? From, double? To, double Last, string? Code, IReadOnlyList<ReferenceLine> Lines);

    /// <summary>The scale that holds what is asked, in about <paramref name="steps"/> steps: the ends asked for, and a round number past either where something lies beyond it.</summary>
    public static Scale Of(Held asked, int steps = 5)
    {
        var (code, lines) = (asked.Code, asked.Lines);
        var held = asked.Values.Concat(lines.Where(l => l.Reach).SelectMany(l => ReferenceLines.Values(l).Select(at => (At: at, l.Name)))).ToList();
        var (first, last) = (asked.From ?? 0, asked.To ?? asked.Last);
        var (lowest, highest) = (held.Select(h => h.At).Append(first).Min(), held.Select(h => h.At).Append(last).Max());
        var (min, max) = lowest == highest ? (0, 1) : TickLayout.Nice(lowest, highest, steps) is var round ? (round.Min, round.Max) : default;
        var (from, to) = (lowest < first ? min : first, highest > last || last == first ? max : last);
        var step = TickLayout.Nice(from, to, steps).Step;
        var digits = TickWriting.OfStep(step, from, to);
        var ticks = new List<Tick> { Written(from) };
        for (var i = Math.Ceiling(from / step + 0.499); i * step < to - step * 0.499; i++)
        {
            // Never "-0".
            var value = Math.Round(i * step, 12) + 0;
            ticks.Add(new Tick(value, TickWriting.Write(value, digits, code)));
        }
        ticks.Add(Written(to));
        var placed = lines.Select(line =>
        {
            var (a, b) = ReferenceLines.Ends(line);
            return new Line(line, ReferenceLines.Say(line, v => ReferenceLines.Write(line, v, to - from, code)), a ?? from, b ?? to);
        }).ToList();
        bool IsSeen(Line l) => l.To >= from && l.From <= to;
        return new Scale(from, to, ticks, [.. placed.Where(IsSeen).Select(l => l with { From = Math.Max(l.From, from), To = Math.Min(l.To, to) })],
        [
            .. Beyond(ticks[0], asked.From, at => at < first, "begins at"), .. Beyond(ticks[^1], asked.To, at => at > last, "goes on to"),
            .. placed.Where(IsSeen).Select(l => $"{l.Says}."),
            .. ReferenceLines.Notes([.. placed.Where(l => !IsSeen(l)).Select(l => l.Says)], [], lines),
        ]);

        // An end that was asked for need stand on no step, and is written whole all the same.
        Tick Written(double value) => new(value, TickWriting.Write(value,
            Math.Abs(value / step - Math.Round(value / step)) < 1e-9 ? digits : digits with { Places = Math.Max(digits.Places, TickWriting.OfTick(value).Places) }, code));

        IEnumerable<string> Beyond(Tick end, double? own, Func<double, bool> past, string way)
        {
            var names = held.Where(h => past(h.At)).Select(h => h.Name).Distinct().ToList();
            return own is not { } was || names.Count == 0 ? [] : [$"The scale {way} {end.Text}, past the {Written(was).Text} asked for, to hold {Distributions.Listed(names)}."];
        }
    }
}
