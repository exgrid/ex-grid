namespace ExGrid.Data.Xlsx;

/// <summary>
/// How a worksheet is read into a Snapshot (ADR-1002): which cells hold the records, and each column's header and kind. It is
/// declared, never guessed, as a CSV's <see cref="CsvSchema"/> is, and what the two share reads alike: the columns matched to a
/// header row or by position, a column the Schema does not declare skipped, the texts that are a Blank, and the Record Key.
/// <para>
/// A cell says more than a field of a CSV does, and is held to it. A number is a number, a date is a number a date format shows,
/// and text is text: a cell of another kind than its column's is refused rather than turned into it, so the text <c>1,234</c> is
/// no number and the number 2026 no date. A Formula gives the Value the file saved for it.
/// </para>
/// <para>
/// A read either yields a Snapshot or fails whole. What the records hold is refused as a <see cref="SnapshotException"/>, naming
/// the row, counted from one among the records, the column, and the cell; a file that cannot be read at all is refused as an
/// <see cref="XlsxException"/>.
/// </para>
/// </summary>
/// <param name="Columns">The columns to read, in the order the Snapshot holds them. A column of the worksheet that none of them
/// matches is skipped.</param>
public sealed record XlsxSchema(IReadOnlyList<XlsxSchemaColumn> Columns)
{
    /// <summary>
    /// The worksheet to read, by the name its tab shows. When <see langword="null"/>, the only one the workbook shows: a workbook
    /// that shows several is refused, naming them, because the first is not always the one that is meant. A hidden worksheet is
    /// read when it is named.
    /// </summary>
    public string? Sheet { get; init; }

    /// <summary>
    /// The Excel Table to read, by its name, on whichever worksheet it stands. Its columns are matched by the names it gives them,
    /// and its totals row is no record. It says which cells are read, so <see cref="Sheet"/> and <see cref="Range"/> are left out
    /// beside it. None by default.
    /// </summary>
    public string? Table { get; init; }

    /// <summary>
    /// The cells to read, header row included: <c>B3:F200</c>, or <c>B3</c> for that cell and everything right of it and below.
    /// When <see langword="null"/>, everything from column A and the first row that holds a value.
    /// </summary>
    public string? Range { get; init; }

    /// <summary>Whether the first row read is a header row, which names the columns. True by default.</summary>
    public bool HasHeader { get; init; } = true;

    /// <summary>
    /// The texts that are a Blank, besides the empty cell and the empty text, in every column that declares no
    /// <see cref="XlsxSchemaColumn.BlankText"/> of its own: <c>n/a</c>, <c>-</c>, or an Error Value as <c>#N/A</c>, matched exactly.
    /// None by default, and an Error Value that none of them names is refused.
    /// </summary>
    public IReadOnlyList<string>? BlankText { get; init; }

    /// <summary>
    /// The name of the column that is the Record Key: a Text or Integer column whose value tells each record from every other. A
    /// Blank key, and a key carried by two records, fail the read. None by default.
    /// </summary>
    public string? RecordKey { get; init; }

    /// <summary>
    /// Reads the workbook in <paramref name="stream"/>, from where it stands, into a Snapshot. The limits, the password, the
    /// progress and the pacing are <paramref name="options"/>', as for any workbook. A cancelled read throws
    /// <see cref="OperationCanceledException"/> and yields nothing. The stream is closed, as <see cref="XlsxReader.OpenAsync"/> closes it.
    /// </summary>
    /// <param name="stream">The file, readable from where it stands.</param>
    /// <param name="options">What the read may take, and how it paces itself; <see langword="null"/> for the defaults.</param>
    /// <param name="cancellationToken">Cancels the read.</param>
    /// <exception cref="ArgumentException">The Schema contradicts itself; the message says how.</exception>
    /// <exception cref="XlsxException">The file is refused, naming why.</exception>
    /// <exception cref="SnapshotException">What the worksheet holds is refused, naming the row, the column and the cell.</exception>
    public async ValueTask<Snapshot> ReadAsync(Stream stream, XlsxReadOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stream);
        var plan = SchemaPlan.Of(this);
        using var workbook = await XlsxReader.OpenAsync(stream, options, cancellationToken).ConfigureAwait(false);
        return await WorksheetLoad.ReadAsync(plan, workbook, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Reads a workbook already open into a Snapshot, as <see cref="ReadAsync(Stream, XlsxReadOptions?, CancellationToken)"/> reads a
    /// file: for an application that lists <see cref="XlsxReader.Sheets"/> first and lets its user choose one, or that takes several
    /// Snapshots from one workbook. The workbook is left open, and no worksheet of it may be open beside.
    /// </summary>
    /// <param name="workbook">The workbook, whose options the read keeps to.</param>
    /// <param name="cancellationToken">Cancels the read, beside the token the workbook was opened with.</param>
    /// <exception cref="ArgumentException">The Schema contradicts itself; the message says how.</exception>
    /// <exception cref="XlsxException">The worksheet is refused, naming why.</exception>
    /// <exception cref="SnapshotException">What the worksheet holds is refused, naming the row, the column and the cell.</exception>
    public ValueTask<Snapshot> ReadAsync(XlsxReader workbook, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(workbook);
        return WorksheetLoad.ReadAsync(SchemaPlan.Of(this), workbook, cancellationToken);
    }

    /// <summary>Whether two Schemas are declared alike, their columns compared one by one.</summary>
    public bool Equals(XlsxSchema? other)
        => other is not null
            && Sheet == other.Sheet
            && Table == other.Table
            && Range == other.Range
            && HasHeader == other.HasHeader
            && RecordKey == other.RecordKey
            && XlsxSchemaColumn.Same(BlankText, other.BlankText)
            && (ReferenceEquals(Columns, other.Columns)
                || (Columns is not null && other.Columns is not null && Columns.SequenceEqual(other.Columns)));

    /// <summary>A hash of what <see cref="Equals(XlsxSchema?)"/> compares.</summary>
    public override int GetHashCode() => HashCode.Combine(Sheet, Table, Range, HasHeader, RecordKey, Columns?.Count);
}
