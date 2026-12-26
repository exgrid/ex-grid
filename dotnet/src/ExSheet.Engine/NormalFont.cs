using System.Globalization;

namespace ExSheet.Engine;

/// <summary>
/// The typeface and the size of text whose Font names neither (<c>CONTEXT.md</c>, Normal Font; ADR-0875): a Workbook has
/// one, Calibri 11 unless its document or its file says otherwise.
/// </summary>
public sealed record NormalFont
{
    /// <summary>A Workbook's Normal Font: the typeface named <paramref name="name"/>, in <paramref name="size"/> points.</summary>
    /// <exception cref="ArgumentException">The name is blank, is longer than 31 characters or holds a character a name cannot.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The size is not from 1 to 409 points.</exception>
    public NormalFont(string name, double size)
    {
        ArgumentNullException.ThrowIfNull(name);
        Name = FontParts.CheckName(name)!;
        Size = FontParts.CheckSize(size)!.Value;
    }

    /// <summary>Excel's own: Calibri 11.</summary>
    public static NormalFont Default { get; } = new("Calibri", 11);

    /// <summary>The typeface's name.</summary>
    public string Name { get; }

    /// <summary>The size, in points.</summary>
    public double Size { get; }

    /// <summary>Whether <paramref name="other"/> is the same typeface, named without regard to case, in the same size.</summary>
    public bool Equals(NormalFont? other) => other is not null && Size == other.Size && string.Equals(Name, other.Name, StringComparison.OrdinalIgnoreCase);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(Size, StringComparer.OrdinalIgnoreCase.GetHashCode(Name));
}

/// <summary>What a Font's name and size may be, and the sizes Excel steps along (ADR-0875).</summary>
internal static class FontParts
{
    /// <summary>The smallest size a Font has, in points, as in Excel.</summary>
    internal const int LeastSize = 1;

    /// <summary>The largest size a Font has, in points, as in Excel.</summary>
    internal const int LargestSize = 409;

    /// <summary>The longest name a Font has, as in Excel.</summary>
    internal const int LongestName = 31;

    /// <summary>The sizes Excel's Font Size box lists, in points.</summary>
    internal static readonly IReadOnlyList<double> ListedSizes = Array.AsReadOnly<double>([8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72]);

    /// <summary>Why <paramref name="name"/> is not a typeface's name, or <see langword="null"/> where it is one.</summary>
    internal static string? WhyNotAName(string name)
    {
        if (name.AsSpan().IndexOfAnyExcept(' ', '\u3000') < 0) return "it is blank.";
        if (name.Length > LongestName) return $"it is longer than {LongestName} characters.";
        for (var i = 0; i < name.Length; i++)
        {
            if (char.IsControl(name[i])) return "it holds a character a name cannot.";
            if (!char.IsSurrogate(name[i])) continue;
            // Half of a character is no character.
            if (i + 1 == name.Length || !char.IsSurrogatePair(name[i], name[i + 1])) return "it holds a character a name cannot.";
            i++;
        }
        return null;
    }

    /// <summary>Whether <paramref name="size"/> is a size a Font has, in points.</summary>
    internal static bool IsSize(double size) => size is >= LeastSize and <= LargestSize;

    internal static string? CheckName(string? name) =>
        name is not null && WhyNotAName(name) is { } why ? throw new ArgumentException($"'{name}' is not a typeface's name: {why}", nameof(name)) : name;

    internal static double? CheckSize(double? size) => size is not { } points || IsSize(points)
        ? size
        : throw new ArgumentOutOfRangeException(nameof(size), size, $"A Font's size is from {LeastSize} to {LargestSize} points, not {points.ToString(CultureInfo.InvariantCulture)}.");

    /// <summary>
    /// <paramref name="size"/> stepped <paramref name="steps"/> times along the sizes Excel lists, up, or down where it is negative:
    /// to the next whole number below 8 and to the next ten above 72, never past 1 or 409.
    /// </summary>
    internal static double Stepped(double size, int steps)
    {
        for (var i = 0; i < Math.Abs(steps); i++) size = steps > 0 ? Next(size) : Previous(size);
        return size;
    }

    private static double Next(double size)
    {
        if (size < 8) return Math.Floor(size) + 1;
        foreach (var listed in ListedSizes)
        {
            if (listed > size) return listed;
        }
        return Math.Min(LargestSize, (Math.Floor(size / 10) + 1) * 10);
    }

    private static double Previous(double size)
    {
        if (size > 80) return (Math.Ceiling(size / 10) - 1) * 10;
        for (var i = ListedSizes.Count - 1; i >= 0; i--)
        {
            if (ListedSizes[i] < size) return ListedSizes[i];
        }
        return Math.Max(LeastSize, Math.Ceiling(size) - 1);
    }
}
