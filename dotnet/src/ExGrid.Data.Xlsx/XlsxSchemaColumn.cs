namespace ExGrid.Data.Xlsx;

/// <summary>
/// One column of a worksheet's Schema (ADR-1002): which column of the cells read it is, the Snapshot column it becomes, and the
/// kind every one of its cells holds. An empty cell is a Blank in every kind, and so are an empty text and each declared
/// <see cref="BlankText"/>.
/// <para>
/// Text takes text as written, a boolean as <c>TRUE</c> or <c>FALSE</c>, and a number only where its number format shows the number
/// itself (<c>General</c>, <c>0</c>, <c>@</c>): one in <c>000000</c> shows <c>004417</c>, which the number 4417 is not, and is
/// refused. Decimal and Double take numbers, Decimal to Excel's fifteen significant digits; Integer takes numbers with no
/// fraction; none of the three takes a date or a number held as text. Date takes a number a date format shows, to the
/// millisecond, whichever of Excel's two date systems the workbook counts in. Boolean takes booleans.
/// </para>
/// </summary>
/// <param name="Name">The Snapshot column's name, unique within the Schema. It is also the header the column matches, unless
/// <see cref="Header"/> says otherwise.</param>
/// <param name="Kind">The kind every value of the column is read as.</param>
public sealed record XlsxSchemaColumn(string Name, SnapshotKind Kind)
{
    /// <summary>
    /// The header the column matches, exactly, when there is a header row and the column declares no <see cref="Position"/>;
    /// <see cref="Name"/> when <see langword="null"/>. A declared column missing from the header fails the read by name; a column
    /// of the worksheet the Schema does not declare is skipped.
    /// </summary>
    public string? Header { get; init; }

    /// <summary>
    /// The column's place, counted from zero at the first column read: column A, or where the <see cref="XlsxSchema.Range"/> or the
    /// <see cref="XlsxSchema.Table"/> begins. It is how a column is matched where there is no header row, where it defaults to the
    /// column's place among <see cref="XlsxSchema.Columns"/>. Where there is one, a declared position is matched instead of the header.
    /// </summary>
    public int? Position { get; init; }

    /// <summary>The Snapshot column's caption; <see cref="Name"/> when <see langword="null"/>.</summary>
    public string? Caption { get; init; }

    /// <summary>
    /// The texts that are a Blank in this column besides the empty cell and the empty text: <c>n/a</c>, or an Error Value as
    /// <c>#N/A</c>, matched exactly. When <see langword="null"/>, the Schema's <see cref="XlsxSchema.BlankText"/>; a declared list,
    /// the empty one included, replaces it.
    /// </summary>
    public IReadOnlyList<string>? BlankText { get; init; }

    /// <summary>Whether two columns are declared alike, their lists compared item by item.</summary>
    public bool Equals(XlsxSchemaColumn? other)
        => other is not null
            && Name == other.Name
            && Kind == other.Kind
            && Header == other.Header
            && Position == other.Position
            && Caption == other.Caption
            && Same(BlankText, other.BlankText);

    /// <summary>A hash of what <see cref="Equals(XlsxSchemaColumn?)"/> compares.</summary>
    public override int GetHashCode() => HashCode.Combine(Name, Kind, Header, Position, Caption);

    /// <summary>The header the column matches when it is matched by header.</summary>
    internal string MatchedHeader => Header ?? Name;

    internal static bool Same(IReadOnlyList<string>? first, IReadOnlyList<string>? second)
        => ReferenceEquals(first, second)
            || (first is not null && second is not null && first.SequenceEqual(second, StringComparer.Ordinal));
}
