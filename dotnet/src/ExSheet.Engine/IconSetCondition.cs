namespace ExSheet.Engine;

/// <summary>One of Excel's icon sets (<c>ST_IconSetType</c>), its lowest numbers' icon first (ADR-0772).</summary>
public enum IconSetName
{
    /// <summary>Three arrows: red down, yellow sideways, green up.</summary>
    ThreeArrows,

    /// <summary>Three grey arrows: down, sideways, up.</summary>
    ThreeArrowsGray,

    /// <summary>Three flags: red, yellow, green.</summary>
    ThreeFlags,

    /// <summary>Three traffic lights without a rim: red, yellow, green.</summary>
    ThreeTrafficLights1,

    /// <summary>Three traffic lights in a rim: red, yellow, green.</summary>
    ThreeTrafficLights2,

    /// <summary>Three signs: a red diamond, a yellow triangle, a green circle.</summary>
    ThreeSigns,

    /// <summary>Three symbols in circles: a red cross, a yellow exclamation mark, a green check mark.</summary>
    ThreeSymbols,

    /// <summary>Three symbols without circles: a red cross, a yellow exclamation mark, a green check mark.</summary>
    ThreeSymbols2,

    /// <summary>Four arrows: red down, yellow down aslant, yellow up aslant, green up.</summary>
    FourArrows,

    /// <summary>Four grey arrows: down, down aslant, up aslant, up.</summary>
    FourArrowsGray,

    /// <summary>Four circles: black, grey, pink, red.</summary>
    FourRedToBlack,

    /// <summary>Four ratings, one to four bars of a signal.</summary>
    FourRating,

    /// <summary>Four traffic lights: black, red, yellow, green.</summary>
    FourTrafficLights,

    /// <summary>Five arrows: red down, yellow down aslant, sideways and up aslant, green up.</summary>
    FiveArrows,

    /// <summary>Five grey arrows, from down to up.</summary>
    FiveArrowsGray,

    /// <summary>Five ratings, none to four bars of a signal.</summary>
    FiveRating,

    /// <summary>Five circles, from empty to full by quarters.</summary>
    FiveQuarters,

    /// <summary>Three stars: empty, half and full.</summary>
    ThreeStars,

    /// <summary>Three triangles: red down, a yellow bar, green up.</summary>
    ThreeTriangles,

    /// <summary>Five boxes of four squares, from none filled to all.</summary>
    FiveBoxes,
}

/// <summary>One icon of an icon set (ADR-0772).</summary>
/// <param name="Set">The set it is of.</param>
/// <param name="Index">Which of the set's icons, from 0, the icon of its lowest numbers.</param>
public readonly record struct SetIcon(IconSetName Set, int Index);

/// <summary>Where an icon after the first begins (ADR-0772).</summary>
/// <param name="Place">A number, a percent of the way from the lowest number to the highest, a percentile, or what a Formula answers.</param>
/// <param name="OrEqual">Whether it is reached at that number, and not only above it.</param>
public sealed record IconStep(ScalePlace Place, bool OrEqual = true);

/// <summary>Every number of the rule's ranges, the icon of the last step it has reached (CONTEXT.md, Icon Set; ADR-0772).</summary>
/// <param name="Set">The icon set, which says how many icons there are.</param>
public sealed record IconSetCondition(IconSetName Set) : FormatCondition
{
    /// <summary>Where each icon after the first begins, the second's first; equal parts of 100 percent unless given, as Excel starts.</summary>
    public IReadOnlyList<IconStep> Steps { get; init; } = StartingSteps(CountOf(Set));

    /// <summary>Whether the highest numbers take the set's first icon.</summary>
    public bool Reversed { get; init; }

    /// <summary>Whether the number is shown beside the icon.</summary>
    public bool ShowsValue { get; init; } = true;

    /// <summary>
    /// The icons in place of the set's own, the lowest numbers' first and one for each, <see langword="null"/> among them for
    /// none; <see langword="null"/> for the set's own. The order is then these icons', never reversed.
    /// </summary>
    public IReadOnlyList<SetIcon?>? Icons { get; init; }

    internal override string Kind => "iconSet";

    internal override bool ReadsItsRanges => true;

    internal override IEnumerable<ScalePlace> Places => Steps.Select(step => step.Place);

    /// <summary>How many icons a set has: three, four or five.</summary>
    public static int CountOf(IconSetName set) => NameOf(set)[0] - '0';

    /// <summary>The icon a number shows that has reached <paramref name="step"/> of the steps, 0 for one below them all; <see langword="null"/> for none.</summary>
    /// <exception cref="ArgumentOutOfRangeException">It has no such step.</exception>
    public SetIcon? IconAt(int step)
    {
        if (step < 0 || step > Steps.Count) throw new ArgumentOutOfRangeException(nameof(step), step, $"An Icon Set of {Steps.Count + 1} icons has no icon {step}.");
        return Icons is not null ? Icons[step] : new SetIcon(Set, Reversed ? Steps.Count - step : step);
    }

    /// <summary>The set's name in a file and in a Sheet Document: <c>3Arrows</c>.</summary>
    internal static string NameOf(IconSetName set)
    {
        var name = Defined(set, nameof(set)).ToString();
        foreach (var (word, count) in Counts)
        {
            if (name.StartsWith(word, StringComparison.Ordinal)) return count + name[word.Length..];
        }
        throw new InvalidOperationException($"Internal: '{name}' does not begin with how many icons it has.");
    }

    private static (string Word, string Count)[] Counts => [("Three", "3"), ("Four", "4"), ("Five", "5")];

    internal override FormatCondition MapFormulas(Func<string, string> map)
    {
        List<IconStep> steps = [.. Steps.Select(step => step.Place.MapFormula(map) is var place && ReferenceEquals(place, step.Place) ? step : step with { Place = place })];
        return steps.SequenceEqual(Steps, ReferenceEqualityComparer.Instance) ? this : this with { Steps = steps };
    }

    internal override FormatCondition Checked()
    {
        var count = CountOf(Set);
        ArgumentNullException.ThrowIfNull(Steps);
        if (Steps.Count != count - 1) throw new ArgumentException($"An Icon Set of {count} icons has {count - 1} steps.", nameof(Steps));
        foreach (var step in Steps)
        {
            if (step?.Place is null || step.Place.At is ScalePosition.Auto or ScalePosition.Min or ScalePosition.Max)
            {
                throw new ArgumentException("An Icon Set's step stands at a number, a percent, a percentile or a Formula.", nameof(Steps));
            }
        }
        if (Icons is not null)
        {
            if (Icons.Count != count) throw new ArgumentException($"An Icon Set of {count} icons exchanges {count}.", nameof(Icons));
            if (Reversed) throw new ArgumentException("An Icon Set with icons of its own has them in its own order.", nameof(Icons));
            foreach (var icon in Icons)
            {
                if (icon is { } given && (given.Index < 0 || given.Index >= CountOf(given.Set))) throw new ArgumentException($"'{given.Set}' has no icon {given.Index}.", nameof(Icons));
            }
        }
        // The set's own icons given one by one are the set.
        var isOwn = Icons is null || Icons.Select((icon, index) => icon == new SetIcon(Set, index)).All(own => own);
        return (this with { Steps = [.. Steps], Icons = isOwn ? null : [.. Icons!] }).MapFormulas(ConditionalFormat.CheckedFormula);
    }

    /// <summary>Whether two are the same in every part.</summary>
    public bool Equals(IconSetCondition? other) => other is not null && Set == other.Set && Reversed == other.Reversed && ShowsValue == other.ShowsValue
        && Steps.SequenceEqual(other.Steps) && (Icons is null || other.Icons is null ? Icons is null && other.Icons is null : Icons.SequenceEqual(other.Icons));

    /// <summary>A hash of the set and its steps.</summary>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(Set);
        foreach (var step in Steps) hash.Add(step);
        return hash.ToHashCode();
    }

    private static IReadOnlyList<IconStep> StartingSteps(int count) =>
        [.. Enumerable.Range(1, count - 1).Select(i => new IconStep(ScalePlace.Percent(Math.Round(100.0 * i / count))))];
}

/// <summary>What a Sheet's Conditional Formats draw in a cell besides its text (ADR-0772 section 4).</summary>
/// <param name="Bar">The bar of the first Data Bar that shows one on the cell, or <see langword="null"/>.</param>
/// <param name="Icon">The icon of the first Icon Set that decides the cell, or <see langword="null"/>, which that Icon Set may say too.</param>
/// <param name="ShowsValue">Whether the cell's number is shown: not where the Data Bar or the Icon Set that decides hides it.</param>
public sealed record ShownDrawing(ShownDataBar? Bar, SetIcon? Icon, bool ShowsValue);
