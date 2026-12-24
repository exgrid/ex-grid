using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// What a Sheet's Conditional Formats show on each cell (ADR-0770 section 2): every rule judged against the Values one
/// recalculation left, a cell's when it is first asked for, a rule's ranges once. A Sheet that has changed is judged by a
/// new one.
/// </summary>
internal sealed class ConditionalJudge(Sheet sheet, IReadOnlyList<ConditionalFormat> rules)
{
    private readonly Dictionary<CellAddress, ConditionalLook> _looks = [];
    private readonly Dictionary<ConditionalFormat, Dictionary<string, int>> _counts = new(ReferenceEqualityComparer.Instance);
    private readonly Dictionary<ConditionalFormat, double?> _marks = new(ReferenceEqualityComparer.Instance);
    private readonly Dictionary<ConditionalFormat, IReadOnlyList<(double At, CellColour Colour)>?> _scales = new(ReferenceEqualityComparer.Instance);

    /// <summary>What the rules show on the cell at <paramref name="address"/>: each part from the first rule that holds and sets it, down to one that stops.</summary>
    public ConditionalLook LookAt(CellAddress address)
    {
        if (_looks.TryGetValue(address, out var known)) return known;
        var look = ConditionalLook.None;
        foreach (var rule in rules)
        {
            if (!rule.Covers(address) || Shown(rule, address) is not { } shown) continue;
            look = look.IsEmpty ? shown : look.Before(shown);
            if (rule.StopIfTrue) break;
        }
        return _looks[address] = look;
    }

    /// <summary>What one rule shows on a cell it covers, or <see langword="null"/> where its condition does not hold.</summary>
    private ConditionalLook? Shown(ConditionalFormat rule, CellAddress address)
    {
        switch (rule.Condition)
        {
            case ColourScaleCondition scale:
                return sheet.GetValue(address) is { Kind: ValueKind.Number } scaled && ScaleOf(rule, scale) is { } points
                    ? new ConditionalLook { Fill = CellFill.Solid(ColourOn(points, scaled.Number)) } : null;
            case DuplicateCondition duplicate:
                return KeyOf(sheet.GetValue(address)) is { } key && duplicate.Unique == (CountsOf(rule)[key] == 1) ? rule.Look : null;
            case TopCondition top:
            {
                if (sheet.GetValue(address) is not { Kind: ValueKind.Number } value) return null;
                var threshold = MarkOf(rule, numbers => ThresholdOf(top, numbers));
                return (top.Bottom ? value.Number <= threshold : value.Number >= threshold) ? rule.Look : null;
            }
            case AverageCondition average:
            {
                if (sheet.GetValue(address) is not { Kind: ValueKind.Number } value) return null;
                var mean = MarkOf(rule, MeanOf);
                return (Arithmetic.ApproximatelyEqual(value.Number, mean) ? average.OrEqual : average.Below ? value.Number < mean : value.Number > mean) ? rule.Look : null;
            }
            case ErrorCondition error:
                // Every Error Value the cell shows, #CIRC! and a refusal among them; one that waits is not one yet (ADR-0770 section 2).
                return sheet.GetValue(address) is not { IsError: true } shown ? (error.Not ? rule.Look : null)
                    : shown.Error == ErrorValue.GettingData || error.Not ? null
                    : rule.Look;
            default:
            {
                var answer = sheet.RuleAnswer(rule.Judged!, address, address.Row - rule.Corner.Row, address.Column - rule.Corner.Column);
                return answer switch
                {
                    { Kind: ValueKind.Boolean } boolean => boolean.Boolean,
                    { Kind: ValueKind.Number } number => number.Number != 0,
                    _ => false,
                } ? rule.Look : null;
            }
        }
    }

    private List<double> NumbersOf(ConditionalFormat rule) =>
        [.. sheet.ValuesIn(rule.Ranges).Where(value => value.Kind == ValueKind.Number).Select(value => value.Number)];

    /// <summary>The number a rule compares each cell with, worked out once from its ranges' numbers, one of them at least.</summary>
    private double MarkOf(ConditionalFormat rule, Func<List<double>, double> of)
    {
        if (!_marks.TryGetValue(rule, out var mark)) _marks[rule] = mark = of(NumbersOf(rule));
        return mark!.Value;
    }

    private static double MeanOf(List<double> numbers)
    {
        var sum = 0.0;
        foreach (var number in numbers) sum += number;
        return sum / numbers.Count;
    }

    private static double ThresholdOf(TopCondition top, List<double> numbers)
    {
        numbers.Sort();
        if (!top.Bottom) numbers.Reverse();
        // N percent is the whole part of that share of the numbers, and at least one.
        var rank = top.Percent ? Math.Max(1, (int)((long)numbers.Count * top.Rank / 100)) : top.Rank;
        return numbers[Math.Min(rank, numbers.Count) - 1];
    }

    private Dictionary<string, int> CountsOf(ConditionalFormat rule)
    {
        if (_counts.TryGetValue(rule, out var counts)) return counts;
        _counts[rule] = counts = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var value in sheet.ValuesIn(rule.Ranges))
        {
            if (KeyOf(value) is { } key) counts[key] = counts.GetValueOrDefault(key) + 1;
        }
        return counts;
    }

    /// <summary>
    /// What makes two Values the same to <c>COUNTIF</c>: numbers at Excel's fifteen digits, text without regard to case and as
    /// the number it reads as, booleans and Error Values as they are. None for a blank, or a cell that waits, is refused or is
    /// in a cycle.
    /// </summary>
    private string? KeyOf(Value? value)
    {
        if (value is not { IsRefused: false } held) return null;
        return held.Kind switch
        {
            ValueKind.Number => NumberKey(held.Number),
            ValueKind.Text => ConstantParser.TryParseNumber(held.Text, sheet.Culture, out var number) ? NumberKey(number) : "t" + TextOrder.EqualityKey(held.Text),
            ValueKind.Boolean => held.Boolean ? "true" : "false",
            _ => held.Error is ErrorValue.GettingData or ErrorValue.Circ ? null : held.Error.ToText(),
        };
    }

    private static string NumberKey(double number)
    {
        var rounded = Arithmetic.AtFifteenDigits(number);
        return "n" + (rounded == 0 ? 0.0 : rounded).ToString("R", System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>A colour scale's points with where each stands; <see langword="null"/> where a Formula answers no number, and the scale shows nothing.</summary>
    private IReadOnlyList<(double At, CellColour Colour)>? ScaleOf(ConditionalFormat rule, ColourScaleCondition scale)
    {
        if (_scales.TryGetValue(rule, out var known)) return known;
        var numbers = NumbersOf(rule);
        numbers.Sort();
        var (lowest, highest) = (numbers[0], numbers[^1]);
        List<(double, CellColour)>? points = [];
        foreach (var point in scale.Points)
        {
            double at;
            switch (point.At)
            {
                case ColourScalePosition.Min: at = lowest; break;
                case ColourScalePosition.Max: at = highest; break;
                case ColourScalePosition.Number: at = point.Value; break;
                case ColourScalePosition.Percent: at = lowest + ((highest - lowest) * point.Value / 100); break;
                case ColourScalePosition.Percentile: at = Percentile(numbers, point.Value); break;
                default:
                    if (sheet.RuleAnswer(rule.NodeOf(point.Formula!), rule.Corner, 0, 0) is not { Kind: ValueKind.Number } answer) return _scales[rule] = null;
                    at = answer.Number;
                    break;
            }
            points.Add((at, point.Colour));
        }
        return _scales[rule] = points;
    }

    /// <summary><c>PERCENTILE.INC</c> over ascending numbers, one of them at least.</summary>
    private static double Percentile(List<double> numbers, double percent)
    {
        var rank = percent / 100 * (numbers.Count - 1);
        var below = (int)Math.Floor(rank);
        var low = numbers[below];
        return below + 1 < numbers.Count ? low + ((numbers[below + 1] - low) * (rank - below)) : low;
    }

    /// <summary>
    /// The colour of a number on a scale: the first point's at it or below it, the last's at it or above it, and between two
    /// points as far between their colours as the number is between them, each of red, green and blue rounded.
    /// </summary>
    private static CellColour ColourOn(IReadOnlyList<(double At, CellColour Colour)> scale, double number)
    {
        if (number <= scale[0].At) return scale[0].Colour;
        if (number >= scale[^1].At) return scale[^1].Colour;
        for (var i = 1; i < scale.Count; i++)
        {
            var (from, to) = (scale[i - 1], scale[i]);
            if (number > to.At && i < scale.Count - 1) continue;
            if (to.At <= from.At) return to.Colour;
            var share = Math.Clamp((number - from.At) / (to.At - from.At), 0, 1);
            return CellColour.FromRgb(Part(16), Part(8), Part(0));

            byte Part(int shift)
            {
                var low = (from.Colour.Rgb >> shift) & 0xFF;
                var high = (to.Colour.Rgb >> shift) & 0xFF;
                return (byte)Math.Floor(low + ((high - low) * share) + 0.5);
            }
        }
        throw new InvalidOperationException("Internal: a number between a scale's points is between two of them.");
    }
}
