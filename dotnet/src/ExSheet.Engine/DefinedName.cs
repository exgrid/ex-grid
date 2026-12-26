namespace ExSheet.Engine;

/// <summary>A Defined Name of a Workbook (CONTEXT.md, ADR-0832): a name that stands for a Formula in every Formula that reads it.</summary>
/// <param name="Name">The name, in the case it is defined in.</param>
/// <param name="Sheet">The name of the Sheet whose own name it is, or <see langword="null"/> for one every Sheet reads.</param>
/// <param name="RefersTo">The Formula it stands for, beginning with <c>=</c>: every Reference in it is absolute and names its Sheet.</param>
public sealed record DefinedName(string Name, string? Sheet, string RefersTo)
{
    /// <summary>Whether it is hidden, as Excel hides a name from Name Manager: Formulas read it, and nothing offers it.</summary>
    public bool IsHidden { get; init; }

    /// <summary>
    /// Why <paramref name="name"/> is not a name Excel lets a workbook define, or <see langword="null"/> when it is one:
    /// a letter of any script, <c>_</c> or <c>\</c>, then letters, digits, <c>_</c>, <c>.</c>, <c>\</c> and <c>?</c>, at
    /// most 255 characters, and nothing that reads as a Reference in A1 or R1C1 notation.
    /// </summary>
    /// <param name="name">The name.</param>
    public static string? WhyNotAName(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Formulas.DefinedNames.WhyNotAName(name);
    }

    /// <summary>
    /// Why <paramref name="refersTo"/> is nothing a Defined Name stands for: no Formula, or one with a Reference that is
    /// relative or names no Sheet; <see langword="null"/> when it is.
    /// </summary>
    /// <param name="name">The name, which the reason names.</param>
    /// <param name="refersTo">What it would stand for.</param>
    public static string? WhyNotStoodFor(string name, Entry refersTo)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(refersTo);
        return Formulas.DefinedNames.WhyNotStoodFor(name, refersTo);
    }
}
