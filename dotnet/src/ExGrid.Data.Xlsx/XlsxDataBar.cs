namespace ExGrid.Data.Xlsx;

/// <summary>What an end of a data bar, or an icon, stands at (<c>&lt;cfvo&gt;</c>): as a colour scale's point does, and a data bar's
/// end automatically too, which Excel 2010 added.</summary>
public enum XlsxConditionalValueType
{
    /// <summary>A number.</summary>
    Num,
    /// <summary>A percentage of the way from the lowest value to the highest.</summary>
    Percent,
    /// <summary>The highest value.</summary>
    Max,
    /// <summary>The lowest value.</summary>
    Min,
    /// <summary>What a Formula gives.</summary>
    Formula,
    /// <summary>A percentile of the values.</summary>
    Percentile,
    /// <summary>The lowest value or 0, whichever is lower.</summary>
    AutoMin,
    /// <summary>The highest value or 0, whichever is higher.</summary>
    AutoMax,
}

/// <summary>Where an end of a data bar stands, or an icon begins (<c>&lt;cfvo&gt;</c>).</summary>
/// <param name="Type">What it stands at.</param>
/// <param name="Value">The number, or the Formula, it stands at, as <see cref="XlsxColorScalePoint"/> holds one; null for a type that
/// needs none.</param>
/// <param name="GreaterOrEqual">Whether an icon begins at it, rather than only above it. A data bar's end does not say.</param>
public sealed record XlsxConditionalValue(XlsxConditionalValueType Type, string? Value = null, bool GreaterOrEqual = true)
{
    /// <summary>Whether it stands somewhere: every type but the lowest and the highest holds a number or a Formula.</summary>
    internal bool Stands => Enum.IsDefined(Type) && (Value is not null
        || Type is XlsxConditionalValueType.Min or XlsxConditionalValueType.Max or XlsxConditionalValueType.AutoMin or XlsxConditionalValueType.AutoMax);
}

/// <summary>Where a data bar's axis stands (MS-XLSX <c>ST_DataBarAxisPosition</c>).</summary>
public enum XlsxDataBarAxisPosition
{
    /// <summary>Where 0 is among the values.</summary>
    Automatic,
    /// <summary>In the middle of the cell.</summary>
    Middle,
    /// <summary>Nowhere: negative values run as positive ones do.</summary>
    None,
}

/// <summary>Which way a data bar's positive values run (MS-XLSX <c>ST_DataBarDirection</c>).</summary>
public enum XlsxDataBarDirection
{
    /// <summary>As the sheet's own direction says.</summary>
    Context,
    /// <summary>From left to right.</summary>
    LeftToRight,
    /// <summary>From right to left.</summary>
    RightToLeft,
}

/// <summary>
/// A data bar (<c>&lt;dataBar&gt;</c>), with what Excel 2010 added to it in the worksheet's extension list (MS-XLSX
/// <c>CT_DataBar</c>). A rule Excel 2007 wrote, which has no such part, is read as what it shows: a gradient of no outline, no
/// axis, and lengths of 10 and 90 percent unless it gives others.
/// </summary>
/// <param name="Min">What the shortest bar stands for.</param>
/// <param name="Max">What the longest bar stands for.</param>
/// <param name="Color">Its colour.</param>
public sealed record XlsxDataBar(XlsxConditionalValue Min, XlsxConditionalValue Max, XlsxColor Color)
{
    /// <summary>The shortest bar in percent of the cell.</summary>
    public int MinLength { get; init; }

    /// <summary>The longest bar in percent of the cell.</summary>
    public int MaxLength { get; init; } = 100;

    /// <summary>Whether the value is shown beside the bar.</summary>
    public bool ShowValue { get; init; } = true;

    /// <summary>Whether the colour is a gradient, rather than solid.</summary>
    public bool Gradient { get; init; } = true;

    /// <summary>The outline's colour, or null for no outline.</summary>
    public XlsxColor? BorderColor { get; init; }

    /// <summary>The colour of a negative value's bar, or null for the positive one's.</summary>
    public XlsxColor? NegativeColor { get; init; }

    /// <summary>The outline's colour on a negative value's bar, or null for the positive one's.</summary>
    public XlsxColor? NegativeBorderColor { get; init; }

    /// <summary>Where the axis stands.</summary>
    public XlsxDataBarAxisPosition AxisPosition { get; init; }

    /// <summary>The axis's colour, or null for black.</summary>
    public XlsxColor? AxisColor { get; init; }

    /// <summary>Which way positive values run.</summary>
    public XlsxDataBarDirection Direction { get; init; }

    internal string? WhyNotOne()
    {
        if (Min is not { Stands: true, Type: not (XlsxConditionalValueType.Max or XlsxConditionalValueType.AutoMax) }
            || Max is not { Stands: true, Type: not (XlsxConditionalValueType.Min or XlsxConditionalValueType.AutoMin) })
            return "has a data bar with an end that stands nowhere";
        if (MinLength < 0 || MaxLength > 100 || MinLength > MaxLength)
            return "has a data bar whose lengths are not percents from 0 to 100, the shortest first";
        if (!Enum.IsDefined(AxisPosition))
            return "has a data bar whose axis stands nowhere a file knows";
        return Enum.IsDefined(Direction) ? null : "has a data bar that runs no way a file knows";
    }
}

/// <summary>An icon set's name (ECMA-376 <c>ST_IconSetType</c>, and MS-XLSX's <c>3Stars</c>, <c>3Triangles</c> and <c>5Boxes</c>, which
/// are the last three): it begins with how many icons the set has.</summary>
public enum XlsxIconSetType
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

/// <summary>One icon of an icon set (MS-XLSX <c>CT_CfIcon</c>).</summary>
/// <param name="Set">The set it is of.</param>
/// <param name="Index">Which of its icons, from 0, the lowest values'.</param>
public readonly record struct XlsxIcon(XlsxIconSetType Set, int Index);

/// <summary>An icon set (<c>&lt;iconSet&gt;</c>). One with <see cref="Icons"/> of its own, or of a set Excel 2010 added, is written in the
/// worksheet's extension list.</summary>
/// <param name="Set">The set.</param>
/// <param name="Values">Where each of its icons begins, the lowest values' first, which Excel writes and does not read.</param>
public sealed record XlsxIconSet(XlsxIconSetType Set, IReadOnlyList<XlsxConditionalValue> Values)
{
    /// <summary>Whether the highest values take the set's first icon.</summary>
    public bool Reverse { get; init; }

    /// <summary>Whether the value is shown beside the icon.</summary>
    public bool ShowValue { get; init; } = true;

    /// <summary>The icons in place of the set's own, one for each, null among them for none; null for the set's own.</summary>
    public IReadOnlyList<XlsxIcon?>? Icons { get; init; }

    /// <summary>Whether Excel 2007 has no such icon set, which stands in the worksheet's extension list.</summary>
    internal bool IsExtension => Icons is not null || Set >= XlsxIconSetType.ThreeStars;

    /// <summary>The set's name in a file: <c>3Arrows</c>.</summary>
    internal static string NameOf(XlsxIconSetType set)
    {
        var name = set.ToString();
        var count = name.StartsWith("Three", StringComparison.Ordinal) ? "Three" : name.StartsWith("Four", StringComparison.Ordinal) ? "Four" : "Five";
        return CountOf(set).ToString(System.Globalization.CultureInfo.InvariantCulture) + name[count.Length..];
    }

    private static int CountOf(XlsxIconSetType set) => set.ToString()[..2] switch { "Th" => 3, "Fo" => 4, _ => 5 };

    internal string? WhyNotOne()
    {
        if (!Enum.IsDefined(Set))
            return "has an icon set no file knows";
        var count = CountOf(Set);
        if (Values.Count != count)
            return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"has {Values.Count} steps where its icon set takes {count}");
        if (Values.Where((value, i) => value is null || !Enum.IsDefined(value.Type) || (i > 0 && (value.Value is null || !IsStep(value.Type)))).Any())
            return "has an icon that begins nowhere";
        return Icons is null || (Icons.Count == count && Icons.All(icon => icon is not { } known || (Enum.IsDefined(known.Set) && known.Index >= 0 && known.Index < CountOf(known.Set))))
            ? null : "has icons no file knows";
    }

    private static bool IsStep(XlsxConditionalValueType type) => type is XlsxConditionalValueType.Num or XlsxConditionalValueType.Percent
        or XlsxConditionalValueType.Formula or XlsxConditionalValueType.Percentile;
}
