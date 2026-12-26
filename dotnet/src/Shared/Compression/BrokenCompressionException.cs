namespace ExGrid.Compression;

/// <summary>
/// Compressed bytes that do not hold what their format says (ADR-1000). Internal: a reader catches it where it
/// knows what was compressed, and refuses its file by name.
/// </summary>
internal sealed class BrokenCompressionException(string reason, Exception? innerException = null) : Exception(reason, innerException)
{
    public static BrokenCompressionException EndsEarly() => new("it ends early");

    /// <summary>What the bytes unpacked to is not as long as the file says it is.</summary>
    public static BrokenCompressionException OtherLength(int size) => new($"it does not hold the {size} bytes it is said to");

    /// <summary>The bytes unpack to more than the file says they do.</summary>
    public static BrokenCompressionException TooMuch() => new("it holds more than it is said to");

    public static BrokenCompressionException BeforeBeginning() => new("it repeats bytes from before its beginning");
}
