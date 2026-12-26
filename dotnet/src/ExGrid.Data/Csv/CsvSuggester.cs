using System.Globalization;
using System.Text;

namespace ExGrid.Data.Csv;

/// <summary>
/// Suggests a Schema from a file's first rows (ADR-0064, Q33). It reads only the sample, proposes a
/// kind and a reading for each column under which the whole sample reads, and marks every column
/// whose reading is not clear — the account number <c>00123</c>, a comma that could be the decimal
/// point, a date that could be the first of February or the second of January — rather than settle
/// it quietly. Each reading is checked with the reader's own parsers, so the sample reads under it.
/// </summary>
internal static class CsvSuggester
{
    private const int Chunk = 1 << 16;
    private const int MaxSampleBytes = 64 << 20;
    private const int MaxExamples = 5;
    private const int MaxNamed = 3;

    /// <summary>Texts that stand for a value that is not there, which a suggestion proposes as Blanks
    /// in a column of another kind.</summary>
    private static readonly string[] BlankWords = ["NULL", "N/A", "NA", "#N/A", "-", "--", "nil", "None", "(null)", "(blank)"];

    /// <summary>The readings of a number a suggestion tries, simplest first: the decimal point, then
    /// the thousands separator.</summary>
    private static readonly (string Point, string Thousands)[] ReadingTexts =
    [
        (".", ""),
        (",", ""),
        (".", ","),
        (",", "."),
        (",", " "),
        (",", " "),
    ];

    private static readonly NumberReading[] Readings = [.. ReadingTexts.Select(r => new NumberReading(
        new CsvColumn("n", SnapshotKind.Decimal) { DecimalPoint = r.Point, ThousandsSeparator = r.Thousands },
        CsvEncoding.Utf8))];

    /// <summary>The date formats a suggestion tries: ISO 8601, then year first, day first and month
    /// first, as spreadsheets write them.</summary>
    private static readonly string[] DateTexts =
    [
        "yyyy-MM-dd",
        "yyyy-MM-ddTHH:mm:ss",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-ddTHH:mm:ss.FFFFFFF",
        "yyyy-MM-dd HH:mm:ss.FFFFFFF",
        "yyyy-MM-ddTHH:mm",
        "yyyy-MM-dd HH:mm",
        "yyyy-MM-ddTHH:mm:ss.FFFFFFFK",
        "yyyy/M/d",
        "yyyy/M/d H:mm",
        "yyyy/M/d H:mm:ss",
        "d/M/yyyy",
        "d/M/yyyy H:mm",
        "d/M/yyyy H:mm:ss",
        "M/d/yyyy",
        "M/d/yyyy H:mm",
        "M/d/yyyy H:mm:ss",
        "M/d/yyyy h:mm tt",
        "M/d/yyyy h:mm:ss tt",
        "d.M.yyyy",
        "d.M.yyyy H:mm",
        "d.M.yyyy H:mm:ss",
    ];

    private static readonly DateFormat[] DateFormats = [.. DateTexts.Select(f => new DateFormat(f, CultureInfo.InvariantCulture))];

    private static readonly CsvSeparator[] Separators = [CsvSeparator.Comma, CsvSeparator.Tab, CsvSeparator.Semicolon, CsvSeparator.Pipe];

    public static async ValueTask<CsvSuggestion> SuggestAsync(Stream stream, CsvSuggestionOptions options, CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(options.Rows, 1, nameof(options));
        if (options.Encoding is null)
            throw new ArgumentException("The suggestion's options declare no encoding.", nameof(options));
        if (options.Separator is { } declared && !Enum.IsDefined(declared))
            throw new ArgumentException($"The separator {(int)declared} is not one a CSV is read with: a comma, a tab, a semicolon or a pipe.", nameof(options));
        if (!Enum.IsDefined(options.Quote))
            throw new ArgumentException($"The quote {(int)options.Quote} is not one a CSV is read with: a double quote, a single one or none.", nameof(options));
        if (CsvForm.CommentRefusal(options.Comment, options.Separator) is { } comment)
            throw new ArgumentException(comment, nameof(options));
        if (options.SkipLines < 0)
            throw new ArgumentException($"The lines skipped at the top of the file are counted from 0, not {options.SkipLines}.", nameof(options));
        cancellationToken.ThrowIfCancellationRequested();

        var known = options.SkipLines ?? 0;
        using var file = await CsvBytes.OpenAsync(stream, options.Encoding, null, SnapshotLoadOptions.DefaultMaxUnpackedBytes, cancellationToken).ConfigureAwait(false);
        var encoding = file.Encoding;
        var (sample, eof) = await SampleAsync(file.Text, options.Rows + 1L + MaxLead + known, cancellationToken).ConfigureAwait(false);
        ReadOnlyMemory<byte> bytes = sample;
        var culture = HeldCulture.Of(options.Culture ?? CultureInfo.InvariantCulture);
        var fileMarks = new List<CsvMark>();

        CsvForm FormOf(CsvSeparator each, bool skipEmptyLines) => CsvForm.Of(each, options.Quote, options.Comment, skipEmptyLines);
        var from = 0;
        for (var i = 0; i < known && from < bytes.Length; i++)
            from = CsvTokenizer.LineAfter(bytes.Span, from, final: true, out var after) ? after : from;
        var tried = options.Separator is { } separated ? [separated] : Separators.Where(each => CsvForm.SeparatorByte(each) != options.Comment).ToArray();
        var cuttings = new List<Cutting>();
        foreach (var each in tried)
        {
            if (Cut(bytes.Span, from, each, FormOf(each, false), eof, options.Rows + 1, encoding, leads: options.SkipLines is null) is { } cutting)
                cuttings.Add(cutting);
        }
        var chosen = options.Separator is null ? Detect(cuttings, culture, fileMarks) : cuttings.FirstOrDefault();
        var separator = options.Separator ?? chosen?.Separator ?? CsvSeparator.Comma;
        var lead = chosen is { Lead: > 0 } ? chosen.Table[0].Line : 0;
        if (lead > 0)
        {
            var end = bytes.Span.IndexOfAny(CsvTokenizer.Cr, CsvTokenizer.Lf);
            var line = CsvText.Show(encoding, bytes.Span[..(end < 0 ? bytes.Length : end)]);
            fileMarks.Add(new CsvMark(CsvDoubt.SkippedLines, lead == 1
                ? $"The first line holds fewer fields than the table after it, so it is skipped: {line}."
                : string.Create(CultureInfo.InvariantCulture, $"The first {lead:N0} lines hold fewer fields than the table after them, so they are skipped; the first is {line}.")));
        }
        var empties = chosen is null ? [] : chosen.Empties.Select(e => e.Line + 1 + known).ToList();
        if (empties.Count > 0)
            fileMarks.Add(new CsvMark(CsvDoubt.EmptyLines, $"{Places("Line", empties)} {(empties.Count == 1 ? "is empty, and is" : "are empty, and are")} skipped."));
        var skipLines = options.SkipLines ?? lead;
        var records = Records(bytes.Span, lead > 0 ? chosen!.Table[0].At : from, skipLines + 1L, FormOf(separator, empties.Count > 0), eof, options.Rows + 1, encoding);
        if (records.Count == 0)
            throw new SnapshotException("The file is empty, so no Schema can be suggested.");
        var hasHeader = options.HasHeader ?? HeaderRow(records, separator, culture, fileMarks);
        var data = (hasHeader ? records.Skip(1) : records).Take(options.Rows).ToList();
        var headers = hasHeader && records.Count > 0 ? records[0] : [];
        var width = hasHeader ? headers.Length : Modal([.. data.Select(r => r.Length)]);

        var other = data.Select((r, i) => (Row: i + 1, r.Length)).Where(r => r.Length != width).Select(r => r.Row).ToList();
        if (other.Count > 0)
        {
            fileMarks.Add(new CsvMark(CsvDoubt.FieldCount, string.Create(CultureInfo.InvariantCulture,
                $"{Rows(other)} {(other.Count == 1 ? "has" : "have")} other than the {width:N0} fields {(hasHeader ? "the header has" : "the first record has")}; reading the file under this Schema refuses {(other.Count == 1 ? "it" : "them")}.")));
        }

        var names = new HashSet<string>(StringComparer.Ordinal);
        var repeated = headers.GroupBy(h => h, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet(StringComparer.Ordinal);
        var columns = new List<CsvColumn>();
        var suggestions = new List<CsvColumnSuggestion>();
        for (var i = 0; i < width; i++)
        {
            var marks = new List<CsvMark>();
            var values = Column(data, i);
            var proposal = Propose(values, separator, culture, marks);

            string name;
            int? position = null;
            var text = i < headers.Length ? headers[i] : "";
            if (hasHeader && text.Length > 0 && !repeated.Contains(text) && names.Add(text))
            {
                name = text;
            }
            else
            {
                name = Unique(names, $"Column{i + 1}");
                if (hasHeader)
                {
                    position = i;
                    marks.Add(new CsvMark(CsvDoubt.HeaderName, text.Length == 0
                        ? $"The header is empty here, so the column is matched by its position, {i}, and named '{name}'."
                        : $"The header '{text}' stands more than once, so the column is matched by its position, {i}, and named '{name}'."));
                }
            }

            var column = new CsvColumn(name, proposal.Kind)
            {
                Position = position,
                DecimalPoint = proposal.Point,
                ThousandsSeparator = proposal.Thousands,
                DateFormats = proposal.DateFormats,
                BlankText = proposal.BlankText,
            };
            columns.Add(column);
            var examples = values.Select(v => v.Text).Distinct(StringComparer.Ordinal).Take(MaxExamples).ToArray();
            suggestions.Add(new CsvColumnSuggestion(column, marks.AsReadOnly(), Array.AsReadOnly(examples)));
        }

        var schema = new CsvSchema(columns.AsReadOnly())
        {
            Separator = separator,
            HasHeader = hasHeader,
            Encoding = encoding,
            Quote = options.Quote,
            SkipLines = skipLines,
            Comment = options.Comment,
            SkipEmptyLines = empties.Count > 0,
        };
        return new CsvSuggestion(schema, suggestions.AsReadOnly(), fileMarks.AsReadOnly(), data.Count);
    }

    /// <summary>The records a separator nobody declared is looked for in.</summary>
    private const int SeparatorRecords = 1000;

    /// <summary>The separator that parts the first records of <paramref name="bytes"/> best, as a suggestion finds it
    /// (ADR-1003); a comma where none parts any.</summary>
    public static CsvSeparator SeparatorFound(ReadOnlySpan<byte> bytes, CsvEncoding encoding, bool eof, CsvQuote quote, char? comment, CultureInfo? culture)
    {
        var cuttings = new List<Cutting>();
        foreach (var each in Separators)
        {
            if (CsvForm.SeparatorByte(each) != comment && Cut(bytes, 0, each, CsvForm.Of(each, quote, comment, false), eof, SeparatorRecords, encoding, leads: true) is { } cutting)
                cuttings.Add(cutting);
        }
        return Detect(cuttings, HeldCulture.Of(culture ?? CultureInfo.InvariantCulture), [])?.Separator ?? CsvSeparator.Comma;
    }

    /// <summary>Reads from the start of the stream until it holds more line breaks than twice
    /// <paramref name="records"/> — a CR LF counts twice, and a quoted field may hold breaks — or ends.</summary>
    private static async ValueTask<(byte[] Sample, bool Eof)> SampleAsync(Stream stream, long records, CancellationToken cancellationToken)
    {
        var buffer = new byte[Chunk];
        var length = 0;
        long breaks = 0;
        while (true)
        {
            if (length == buffer.Length)
            {
                if (buffer.Length >= MaxSampleBytes)
                    return (buffer[..length], false);
                Array.Resize(ref buffer, Math.Min(MaxSampleBytes, buffer.Length * 2));
            }
            var read = await stream.ReadAsync(buffer.AsMemory(length), cancellationToken).ConfigureAwait(false);
            if (read == 0)
                return (buffer[..length], true);
            var fresh = buffer.AsSpan(length, read);
            breaks += fresh.Count((byte)'\n') + fresh.Count((byte)'\r');
            length += read;
            if (breaks > (2 * records) + 2)
                return (buffer[..length], false);
        }
    }

    /// <summary>A record of the sample, cut but not read: its fields, the line it begins on, from zero, and
    /// where, whether it is a line with nothing in it, and its fields that read as a number, a date or a
    /// Boolean.</summary>
    private readonly record struct CutRecord(int Width, int Line, int At, bool IsEmpty, int Typed);

    /// <summary>How the sample is cut at one separator.</summary>
    /// <param name="Separator">The separator.</param>
    /// <param name="Lead">The records before the table's first, which hold fewer fields.</param>
    /// <param name="Table">The table's records, empty lines left out.</param>
    /// <param name="Empties">The empty lines among them.</param>
    /// <param name="Most">The number of fields most of the table's records have.</param>
    private sealed record Cutting(CsvSeparator Separator, int Lead, List<CutRecord> Table, List<CutRecord> Empties, int Most)
    {
        /// <summary>Whether every record of the table has as many fields, two or more.</summary>
        public bool IsEven { get; } = Most > 1 && Table.TrueForAll(r => r.Width == Most);

        /// <summary>The table's records of as many fields as most have.</summary>
        public int Alike { get; } = Table.Count(r => r.Width == Most);

        /// <summary>The fields after the first record that read as a number, a date or a Boolean.</summary>
        public int Typed { get; } = Table.Skip(1).Sum(r => r.Typed);
    }

    /// <summary>The most records passed over to find where a table begins.</summary>
    private const int MaxLead = 20;

    /// <summary>The separator that splits every record of the sample into the same number of fields,
    /// two or more. When several do, the one whose fields read best as numbers and dates is suggested,
    /// then the culture's list separator, and the file is marked. Only where none does is a separator looked
    /// for that splits every record after the file's first lines alike, a report's title say; those lines are
    /// then skipped, and the file marked.</summary>
    private static Cutting? Detect(List<Cutting> cuttings, CultureInfo culture, List<CsvMark> marks)
    {
        var even = cuttings.Where(c => c.IsEven && c.Lead == 0).ToList();
        if (even.Count == 0)
            even = cuttings.Where(c => c.IsEven).ToList();
        if (even.Count == 1)
            return even[0];
        if (even.Count > 1)
        {
            var listSeparator = culture.TextInfo.ListSeparator;
            var ordered = even
                .OrderByDescending(e => e.Typed)
                .ThenByDescending(e => Character(e.Separator) == listSeparator)
                .ToList();
            var chosen = ordered[0];
            // The note says what chose it: the fields, else the culture, else only the order they are tried in.
            var reason = ordered[0].Typed > ordered[1].Typed
                ? "since its fields read best as numbers and dates"
                : Character(chosen.Separator) == listSeparator
                    ? "since the fields read alike under each and it is the culture's list separator"
                    : "though the fields read alike under each and the culture's list separator is none of them";
            marks.Add(new CsvMark(CsvDoubt.Separator,
                $"Every record splits evenly at {string.Join(" and at ", even.Select(e => Shown(e.Separator)))}; {Shown(chosen.Separator)} is suggested, {reason}."));
            return chosen;
        }
        var best = cuttings.Where(c => c.Most > 1).OrderByDescending(c => c.Alike).FirstOrDefault();
        if (best is not null)
        {
            marks.Add(new CsvMark(CsvDoubt.Separator,
                $"No separator splits every record into the same number of fields; {Shown(best.Separator)} is suggested, since it splits the most records alike."));
        }
        return best;
    }

    /// <summary>The sample cut at <paramref name="separator"/>; <see langword="null"/> when a record breaks
    /// RFC 4180 under it, or there is none.</summary>
    private static Cutting? Cut(ReadOnlySpan<byte> bytes, int start, CsvSeparator separator, CsvForm form, bool eof, int records, CsvEncoding encoding, bool leads)
    {
        var tokenizer = new CsvTokenizer(form, encoding);
        var cuts = new List<CutRecord>();
        var ended = false;
        var pos = start;
        var line = 0;
        while (cuts.Count < (long)records + MaxLead)
        {
            if (!tokenizer.Skip(bytes, pos, eof, out pos, out var skipped))
                break;
            line += skipped;
            var cut = tokenizer.Cut(bytes, pos, eof, out var next);
            if (cut is CutResult.NeedMore or CutResult.End)
            {
                ended = cut == CutResult.End;
                break;
            }
            if (cut == CutResult.Malformed)
            {
                if (cuts.Count >= records)
                    break;
                return null;
            }
            var typed = 0;
            for (var f = 0; f < tokenizer.FieldCount; f++)
            {
                var field = bytes.Slice(tokenizer.Start(f), tokenizer.Length(f));
                if (field.Length > 0 && Typed(Encoding.UTF8.GetString(field)))
                    typed++;
            }
            cuts.Add(new CutRecord(tokenizer.FieldCount, line, pos, tokenizer.IsEmptyLine, typed));
            line += 1 + tokenizer.Breaks;
            pos = next;
        }
        // Where records have more than one field an empty line is none, and those at the file's end are not even skipped.
        if (ended && cuts.Exists(c => c.Width > 1))
        {
            while (cuts[^1].IsEmpty)
                cuts.RemoveAt(cuts.Count - 1);
        }
        if (cuts.Count == 0)
            return null;
        var lead = leads ? Lead(cuts) : 0;
        var sampled = cuts.Skip(lead).Take(records).ToList();
        var several = sampled.Exists(c => c.Width > 1);
        var table = sampled.Where(c => !several || !c.IsEmpty).ToList();
        return new Cutting(separator, lead, table, several ? sampled.Where(c => c.IsEmpty).ToList() : [], Modal([.. table.Select(c => c.Width)]));
    }

    /// <summary>The records before the sample's table: those of fewer fields before a run of records of as many
    /// fields each, two or more, that reaches the sample's end; none when there is no such run, or it is not
    /// told from what is before it.</summary>
    private static int Lead(List<CutRecord> cuts)
    {
        var records = cuts.Where(c => !c.IsEmpty).ToList();
        if (records.Count == 0 || records[^1].Width < 2)
            return 0;
        var width = records[^1].Width;
        var from = records.Count;
        while (from > 0 && records[from - 1].Width == width)
            from--;
        if (from == 0 || records.Count - from < 2 || records.Take(from).Any(r => r.Width >= width))
            return 0;
        var lead = cuts.IndexOf(records[from]);
        return lead > MaxLead ? 0 : lead;
    }

    /// <summary>The sample's records from <paramref name="start"/>, which is on the line numbered
    /// <paramref name="line"/>, each field decoded strictly; a record cut short by the end of the sample is left
    /// out, and so are the empty lines after the last.</summary>
    private static List<string[]> Records(ReadOnlySpan<byte> bytes, int start, long line, CsvForm form, bool eof, int records, CsvEncoding encoding)
    {
        var tokenizer = new CsvTokenizer(form, encoding);
        var result = new List<string[]>();
        var pos = start;
        // The empty lines at the end of the records so far.
        var empties = 0;
        while (result.Count < records)
        {
            if (!tokenizer.Skip(bytes, pos, eof, out pos, out var skipped))
                break;
            line += skipped;
            var cut = tokenizer.Cut(bytes, pos, eof, out var next);
            if (cut == CutResult.End && result.Exists(r => r.Length > 1))
                result.RemoveRange(result.Count - empties, empties);
            if (cut is CutResult.NeedMore or CutResult.End)
                break;
            if (cut == CutResult.Malformed)
            {
                var reason = tokenizer.Error switch
                {
                    CsvFault.Unclosed => "a quoted field is not closed before the sample ends",
                    CsvFault.QuoteInside => "a quote stands inside a field that does not begin with one",
                    _ => "a quoted field's closing quote is followed by something other than a separator or a line end",
                };
                throw new SnapshotException(null, null, string.Create(CultureInfo.InvariantCulture, $"Line {line:N0}: {reason}, so no Schema can be suggested."));
            }
            var fields = new string[tokenizer.FieldCount];
            for (var f = 0; f < fields.Length; f++)
            {
                var content = Unescape(form, bytes.Slice(tokenizer.Start(f), tokenizer.Length(f)), tokenizer.Flags(f));
                fields[f] = CsvText.Decode(encoding, content)
                    ?? throw new SnapshotException(null, null, string.Create(CultureInfo.InvariantCulture,
                        $"Line {line:N0}: the text is not valid {encoding.Name}; if the file is in another encoding, say which in the suggestion's options."));
            }
            empties = tokenizer.IsEmptyLine ? empties + 1 : 0;
            result.Add(fields);
            line += 1 + tokenizer.Breaks;
            pos = next;
        }
        return result;
    }

    /// <summary>Whether the first record is a header row: it is, unless every column whose other
    /// values are numbers, dates or Booleans reads its first value as one of them too.</summary>
    private static bool HeaderRow(List<string[]> records, CsvSeparator separator, CultureInfo culture, List<CsvMark> marks)
    {
        if (records.Count < 2)
        {
            marks.Add(new CsvMark(CsvDoubt.Header, "The sample holds one record at most, which is taken as the header row."));
            return true;
        }
        var first = records[0];
        var typedColumns = 0;
        var fitting = 0;
        for (var i = 0; i < first.Length; i++)
        {
            var values = Column(records.Skip(1).ToList(), i);
            if (Propose(values, separator, culture, []).Kind == SnapshotKind.Text)
                continue;
            typedColumns++;
            if (first[i].Length == 0 || Propose([(first[i], 0), .. values], separator, culture, []).Kind != SnapshotKind.Text)
                fitting++;
        }
        if (typedColumns == 0)
        {
            marks.Add(new CsvMark(CsvDoubt.Header, "Every column holds text, so whether the first record is a header row cannot be told; it is taken as one."));
            return true;
        }
        return fitting < typedColumns;
    }

    /// <summary>The kind and reading suggested for a column's non-empty values, with their rows, and
    /// its marks.</summary>
    private static Proposal Propose(List<(string Text, int Row)> values, CsvSeparator separator, CultureInfo culture, List<CsvMark> marks)
    {
        if (values.Count == 0)
        {
            marks.Add(new CsvMark(CsvDoubt.Empty, "The column is empty in every sampled row; it is suggested as Text."));
            return new Proposal(SnapshotKind.Text);
        }
        var blanks = values.Where(v => IsBlankWord(v.Text)).Select(v => v.Text).Distinct(StringComparer.Ordinal).ToArray();
        var rest = blanks.Length == 0 ? values : values.Where(v => !IsBlankWord(v.Text)).ToList();
        if (rest.Count == 0)
        {
            marks.Add(new CsvMark(CsvDoubt.Empty, $"The column holds nothing but {List(blanks)} in the sampled rows; it is suggested as Text."));
            return new Proposal(SnapshotKind.Text);
        }

        var proposal = Booleans(rest) ?? Numbers(rest, separator, culture, marks) ?? Dates(rest, culture, marks);
        if (proposal is null)
        {
            var spellings = rest.Select(v => v.Text.Trim(' ')).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (spellings.TrueForAll(s => s.ToUpperInvariant() is "YES" or "NO" or "Y" or "N"))
                marks.Add(new CsvMark(CsvDoubt.CouldBeBoolean, $"The column holds only {List(spellings)}; it could be a Boolean, with those spellings declared."));
            else
                Mixed(rest, separator, culture, marks);
            return new Proposal(SnapshotKind.Text);
        }
        if (proposal.Kind != SnapshotKind.Text && blanks.Length > 0)
        {
            proposal = proposal with { BlankText = blanks };
            marks.Add(new CsvMark(CsvDoubt.BlankText,
                $"{List(blanks)} {(blanks.Length == 1 ? "stands" : "stand")} among the {Describe(proposal.Kind)} and {(blanks.Length == 1 ? "is" : "are")} read as {(blanks.Length == 1 ? "a Blank" : "Blanks")}."));
        }
        return proposal;
    }

    private static Proposal? Booleans(List<(string Text, int Row)> values)
        => values.TrueForAll(v => v.Text.Trim(' ').ToUpperInvariant() is "TRUE" or "FALSE") ? new Proposal(SnapshotKind.Boolean) : null;

    /// <summary>The simplest reading of a number under which every value reads, or none.</summary>
    private static Proposal? Numbers(List<(string Text, int Row)> values, CsvSeparator separator, CultureInfo culture, List<CsvMark> marks)
    {
        var bytes = values.Select(v => Encoding.UTF8.GetBytes(v.Text.Trim(' '))).ToArray();
        var passing = new List<(int Reading, decimal[] Values, bool AnyPoint)>();
        List<int>? tooLong = null;
        for (var r = 0; r < Readings.Length; r++)
        {
            var read = new decimal[bytes.Length];
            var anyPoint = false;
            var numbers = true;
            var longOnes = new List<int>();
            for (var i = 0; i < bytes.Length && numbers; i++)
            {
                var status = NumberText.Parse(bytes[i], Readings[r], out var number);
                if (status == NumberStatus.NotANumber)
                    numbers = false;
                else if (status == NumberStatus.TooLong || !number.TryDecimal(out read[i]))
                    longOnes.Add(i);
                else
                    anyPoint |= number.HasPoint;
            }
            if (!numbers)
                continue;
            if (longOnes.Count > 0)
            {
                tooLong ??= longOnes;
                continue;
            }
            passing.Add((r, read, anyPoint));
        }

        if (passing.Count == 0)
        {
            if (tooLong is null)
                return Floating(bytes);
            marks.Add(new CsvMark(CsvDoubt.TooLong,
                $"{Named(tooLong.Select(i => values[i]))} {(tooLong.Count == 1 ? "has" : "have")} more digits than a Decimal holds; the column is suggested as Text."));
            return new Proposal(SnapshotKind.Text);
        }

        // Readings that read every value alike are one reading. When two read some value apart, the
        // culture decides which is suggested, and the column is marked.
        var chosen = passing[0];
        if (passing.Exists(p => !p.Values.AsSpan().SequenceEqual(chosen.Values)))
        {
            var comma = separator == CsvSeparator.Semicolon || culture.NumberFormat.NumberDecimalSeparator == ",";
            var preferred = passing.FindIndex(p => ReadingTexts[p.Reading].Point == (comma ? "," : "."));
            if (preferred >= 0)
                chosen = passing[preferred];
            var apart = Enumerable.Range(0, values.Count).First(i => passing.Exists(p => p.Values[i] != chosen.Values[i]));
            var otherwise = passing.First(p => p.Values[apart] != chosen.Values[apart]);
            marks.Add(new CsvMark(CsvDoubt.AmbiguousSeparator, string.Create(CultureInfo.InvariantCulture,
                $"'{values[apart].Text}' (row {values[apart].Row}) reads as {chosen.Values[apart]} with '{ReadingTexts[chosen.Reading].Point}' as the decimal point, and as {otherwise.Values[apart]} with '{ReadingTexts[otherwise.Reading].Point}'; '{ReadingTexts[chosen.Reading].Point}' is suggested.")));
        }
        var (point, thousands) = ReadingTexts[chosen.Reading];
        var both = values.FindIndex(v => v.Text.Contains(',', StringComparison.Ordinal) && v.Text.Contains('.', StringComparison.Ordinal));
        if (both >= 0)
        {
            marks.Add(new CsvMark(CsvDoubt.BothSeparators,
                $"'{values[both].Text}' (row {values[both].Row}) is written with both ',' and '.'; '{point}' is read as the decimal point and '{thousands}' as the thousands separator."));
        }

        var zeros = values.Where(v => LeadingZero(v.Text, point, thousands)).ToList();
        if (zeros.Count > 0)
        {
            marks.Add(new CsvMark(CsvDoubt.LeadingZeros,
                $"{Named(zeros)} {(zeros.Count == 1 ? "has a leading zero" : "have leading zeros")}, so the column could be an identifier rather than a number; it is suggested as Text, kept exactly."));
            return new Proposal(SnapshotKind.Text);
        }

        var integer = !chosen.AnyPoint && Array.TrueForAll(chosen.Values, v => v is >= long.MinValue and <= long.MaxValue);
        if (integer && Array.TrueForAll(chosen.Values, v => v is 0 or 1) && Array.IndexOf(chosen.Values, 0m) >= 0 && Array.IndexOf(chosen.Values, 1m) >= 0)
            marks.Add(new CsvMark(CsvDoubt.CouldBeBoolean, "The column holds only 0 and 1; it could be a Boolean, with those spellings declared."));
        return new Proposal(integer ? SnapshotKind.Integer : SnapshotKind.Decimal)
        {
            Point = point == "." ? null : point,
            Thousands = thousands.Length == 0 ? null : thousands,
        };
    }

    /// <summary>Numbers that read only as floating point — with an exponent, or NaN and Infinity — as a
    /// Double.</summary>
    private static Proposal? Floating(byte[][] bytes)
    {
        for (var r = 0; r < 2; r++)
        {
            var all = true;
            for (var i = 0; i < bytes.Length && all; i++)
            {
                var scratch = new byte[bytes[i].Length + 1];
                all = NumberText.Normalize(bytes[i], Readings[r], scratch, out var written)
                    ? double.TryParse(scratch.AsSpan(0, written), NumberText.DoubleStyle, CultureInfo.InvariantCulture, out var number) && double.IsFinite(number)
                    : double.TryParse(bytes[i], NumberText.DoubleStyle, CultureInfo.InvariantCulture, out var symbol) && !double.IsFinite(symbol);
            }
            if (all)
                return new Proposal(SnapshotKind.Double) { Point = r == 0 ? null : "," };
        }
        return null;
    }

    /// <summary>The fewest formats under which every value reads as a date, or none.</summary>
    private static Proposal? Dates(List<(string Text, int Row)> values, CultureInfo culture, List<CsvMark> marks)
    {
        var ticks = new long?[DateFormats.Length][];
        for (var f = 0; f < DateFormats.Length; f++)
        {
            ticks[f] = new long?[values.Count];
            for (var i = 0; i < values.Count; i++)
                ticks[f][i] = DateFormats[f].TryRead(values[i].Text.Trim(' ').AsSpan(), out var t) ? t : null;
        }
        var whole = Enumerable.Range(0, DateFormats.Length).Where(f => Array.TrueForAll(ticks[f], t => t.HasValue)).ToList();
        if (whole.Count > 0)
        {
            var chosen = whole[0];
            if (whole.Exists(f => !ticks[f].AsSpan().SequenceEqual(ticks[chosen])))
            {
                var first = DayFirst(culture) ? 'd' : 'M';
                var preferred = whole.FindIndex(f => DateTexts[f][0] == first);
                if (preferred >= 0)
                    chosen = whole[preferred];
                var apart = Enumerable.Range(0, values.Count).First(i => whole.Exists(f => ticks[f][i] != ticks[chosen][i]));
                marks.Add(new CsvMark(CsvDoubt.DayOrMonth,
                    $"'{values[apart].Text}' (row {values[apart].Row}) could have its day or its month first; '{DateTexts[chosen]}' is suggested."));
            }
            return new Proposal(SnapshotKind.Date) { DateFormats = [DateTexts[chosen]] };
        }

        var uncovered = Enumerable.Range(0, values.Count).ToHashSet();
        var cover = new List<int>();
        while (uncovered.Count > 0)
        {
            var (best, count) = Enumerable.Range(0, DateFormats.Length)
                .Select(f => (f, uncovered.Count(i => ticks[f][i].HasValue)))
                .MaxBy(x => x.Item2);
            if (count == 0)
                return null;
            cover.Add(best);
            uncovered.RemoveWhere(i => ticks[best][i].HasValue);
        }
        var formats = cover.Select(f => DateTexts[f]).ToArray();
        var examples = cover.Select(f => values[Array.FindIndex(ticks[f], t => t.HasValue)]).ToArray();
        marks.Add(new CsvMark(CsvDoubt.MixedDateFormats,
            $"The dates are written in {formats.Length} formats: {string.Join(", ", formats.Zip(examples, (f, e) => $"'{f}', as '{e.Text}' (row {e.Row})"))}; all of them are suggested."));
        if (formats.Any(f => f[0] == 'd') && formats.Any(f => f[0] == 'M'))
            marks.Add(new CsvMark(CsvDoubt.DayOrMonth, "Some dates have the day first and others the month first; which is which cannot be told."));
        return new Proposal(SnapshotKind.Date) { DateFormats = formats };
    }

    /// <summary>Marks a column suggested as Text whose values are, all but a few, numbers or dates.</summary>
    private static void Mixed(List<(string Text, int Row)> values, CsvSeparator separator, CultureInfo culture, List<CsvMark> marks)
    {
        if (values.Count < 10)
            return;
        var misfits = values.Where(v => !Typed(v.Text)).ToList();
        if (misfits.Count == 0 || misfits.Count * 10 > values.Count)
            return;
        var kind = Propose(values.Where(v => Typed(v.Text)).ToList(), separator, culture, []).Kind;
        if (kind == SnapshotKind.Text)
            return;
        marks.Add(new CsvMark(CsvDoubt.MixedKinds,
            $"Most values are {Describe(kind)}, but {Named(misfits)} {(misfits.Count == 1 ? "is" : "are")} not; the column is suggested as Text."));
    }

    /// <summary>Whether a field reads as a number, a date or a Boolean under some reading.</summary>
    private static bool Typed(string text)
    {
        var trimmed = text.Trim(' ');
        if (trimmed.ToUpperInvariant() is "TRUE" or "FALSE")
            return true;
        var bytes = Encoding.UTF8.GetBytes(trimmed);
        foreach (var reading in Readings)
        {
            if (NumberText.Parse(bytes, reading, out _) == NumberStatus.Ok)
                return true;
        }
        foreach (var format in DateFormats)
        {
            if (format.TryRead(trimmed.AsSpan(), out _))
                return true;
        }
        return false;
    }

    private static List<(string Text, int Row)> Column(List<string[]> records, int index)
    {
        var values = new List<(string Text, int Row)>();
        for (var r = 0; r < records.Count; r++)
        {
            if (index < records[r].Length && records[r][index].Length > 0)
                values.Add((records[r][index], r + 1));
        }
        return values;
    }

    /// <summary>Whether the digits before the decimal point begin with a zero that is not the only digit.</summary>
    private static bool LeadingZero(string text, string point, string thousands)
    {
        var digits = text.Trim(' ').TrimStart('-', '+');
        var end = digits.IndexOf(point, StringComparison.Ordinal);
        var whole = end < 0 ? digits : digits[..end];
        if (thousands.Length > 0)
            whole = whole.Replace(thousands, "", StringComparison.Ordinal);
        return whole.Length >= 2 && whole[0] == '0';
    }

    private static bool IsBlankWord(string text)
        => Array.Exists(BlankWords, w => w.Equals(text.Trim(' '), StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether the culture writes a date with its day before its month.</summary>
    private static bool DayFirst(CultureInfo culture)
    {
        foreach (var c in culture.DateTimeFormat.ShortDatePattern)
        {
            if (c == 'd')
                return true;
            if (c is 'M' or 'y')
                return false;
        }
        return false;
    }

    private static int Modal(List<int> counts)
        => counts.Count == 0 ? 0 : counts.GroupBy(c => c).OrderByDescending(g => g.Count()).ThenByDescending(g => g.Key).First().Key;

    private static ReadOnlySpan<byte> Unescape(CsvForm form, ReadOnlySpan<byte> content, byte flags)
    {
        if ((flags & CsvTokenizer.Doubled) == 0)
            return content;
        var copy = new byte[content.Length];
        return copy.AsSpan(0, form.Undouble(content, copy));
    }

    private static string Character(CsvSeparator separator) => separator switch
    {
        CsvSeparator.Comma => ",",
        CsvSeparator.Tab => "\t",
        CsvSeparator.Semicolon => ";",
        _ => "|",
    };

    private static string Shown(CsvSeparator separator) => separator switch
    {
        CsvSeparator.Comma => "a comma",
        CsvSeparator.Tab => "a tab",
        CsvSeparator.Semicolon => "a semicolon",
        _ => "a pipe",
    };

    private static string Describe(SnapshotKind kind) => kind switch
    {
        SnapshotKind.Decimal or SnapshotKind.Double or SnapshotKind.Integer => "numbers",
        SnapshotKind.Date => "dates",
        SnapshotKind.Boolean => "true or false",
        _ => "text",
    };

    private static string Unique(HashSet<string> names, string name)
    {
        var unique = name;
        for (var n = 2; !names.Add(unique); n++)
            unique = string.Create(CultureInfo.InvariantCulture, $"{name}_{n}");
        return unique;
    }

    private static string List(IEnumerable<string> texts)
    {
        var quoted = texts.Select(t => $"'{t}'").ToList();
        return quoted.Count <= 1 ? string.Concat(quoted) : $"{string.Join(", ", quoted.SkipLast(1))} and {quoted[^1]}";
    }

    /// <summary>A few values with their rows, for a mark: <c>'00123' (row 3) and '007' (row 9)</c>.</summary>
    private static string Named(IEnumerable<(string Text, int Row)> values)
    {
        var all = values.ToList();
        var named = all.Take(MaxNamed).Select(v => $"'{v.Text}' (row {v.Row})").ToList();
        if (all.Count > MaxNamed)
            named.Add(string.Create(CultureInfo.InvariantCulture, $"{all.Count - MaxNamed:N0} more"));
        return named.Count <= 1 ? string.Concat(named) : $"{string.Join(", ", named.SkipLast(1))} and {named[^1]}";
    }

    private static string Rows(List<int> rows) => Places("Row", rows);

    private static string Places(string what, List<int> places)
    {
        var named = places.Take(MaxNamed).Select(r => r.ToString(CultureInfo.InvariantCulture)).ToList();
        if (places.Count > MaxNamed)
            named.Add(string.Create(CultureInfo.InvariantCulture, $"{places.Count - MaxNamed:N0} more"));
        var list = named.Count <= 1 ? string.Concat(named) : $"{string.Join(", ", named.SkipLast(1))} and {named[^1]}";
        return $"{what}{(places.Count == 1 ? "" : "s")} {list}";
    }

    /// <summary>What is suggested for a column.</summary>
    private sealed record Proposal(SnapshotKind Kind)
    {
        public string? Point { get; init; }

        public string? Thousands { get; init; }

        public IReadOnlyList<string>? DateFormats { get; init; }

        public IReadOnlyList<string>? BlankText { get; init; }
    }
}
