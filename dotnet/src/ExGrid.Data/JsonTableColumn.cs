namespace ExGrid.Data;

/// <summary>
/// One column of a <see cref="JsonTableSchema"/> (ADR-1007): the member it is read from, and the kind its values are
/// read as. A <c>null</c>, and a member a row does not have, is a Blank. A Decimal is a number, or its digits in a
/// string, read exactly; a Double a number, or <c>"NaN"</c>, <c>"Infinity"</c> or <c>"-Infinity"</c>; an Integer a
/// whole number, or its digits in a string; a Date a string, or a number under <see cref="Epoch"/>; Text a string,
/// and a Boolean <c>true</c> or <c>false</c>. A value its kind does not read is refused, never converted.
/// </summary>
/// <param name="Name">The Snapshot column's name, unique within the Schema. It is also the member the column is read
/// from, unless <see cref="Member"/> says otherwise.</param>
/// <param name="Kind">The kind every value of the column is read as.</param>
public sealed record JsonTableColumn(string Name, SnapshotKind Kind)
{
    /// <summary>
    /// The formats a Date column reads when it declares none: ISO 8601's date, or its date and time with a
    /// <c>T</c> or a space between them, to the minute or to seven decimal places of a second, with no offset.
    /// </summary>
    public static IReadOnlyList<string> IsoDateFormats { get; } = Array.AsReadOnly(
    [
        "yyyy-MM-dd",
        "yyyy-MM-ddTHH:mm",
        "yyyy-MM-dd HH:mm",
        "yyyy-MM-ddTHH:mm:ss",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-ddTHH:mm:ss.FFFFFFF",
        "yyyy-MM-dd HH:mm:ss.FFFFFFF",
    ]);

    /// <summary>The member the column is read from, matched exactly; <see cref="Name"/> when <see langword="null"/>.</summary>
    public string? Member { get; init; }

    /// <summary>The Snapshot column's caption; <see cref="Name"/> when <see langword="null"/>.</summary>
    public string? Caption { get; init; }

    /// <summary>
    /// The exact formats a Date column reads, tried in order, in .NET's custom format strings;
    /// <see cref="IsoDateFormats"/> when <see langword="null"/>. A value with an offset (<c>zzz</c>, <c>K</c>) or
    /// marked UTC (<c>Z</c>) is held as the clock it shows: <c>yyyy-MM-ddTHH:mm:ss.FFFK</c> reads what JavaScript's
    /// <c>JSON.stringify</c> writes of a <c>Date</c>.
    /// </summary>
    public IReadOnlyList<string>? DateFormats { get; init; }

    /// <summary>Reads a Date column from numbers, each counting so many of this from 1970-01-01 00:00, as the clock
    /// value that is in UTC. None by default.</summary>
    public JsonEpoch? Epoch { get; init; }

    /// <summary>Whether the member may be missing from the whole file, which leaves the column Blank. False by
    /// default: a member no row has is refused, since its name may be misspelt.</summary>
    public bool Optional { get; init; }

    /// <summary>Whether two columns are declared alike, their lists compared item by item.</summary>
    public bool Equals(JsonTableColumn? other)
        => other is not null
            && Name == other.Name
            && Kind == other.Kind
            && Member == other.Member
            && Caption == other.Caption
            && Epoch == other.Epoch
            && Optional == other.Optional
            && CsvColumn.Same(DateFormats, other.DateFormats);

    /// <summary>A hash of what <see cref="Equals(JsonTableColumn?)"/> compares.</summary>
    public override int GetHashCode() => HashCode.Combine(Name, Kind, Member, Caption, Epoch, Optional);

    /// <summary>The member the column is read from.</summary>
    internal string MatchedMember => Member ?? Name;
}
