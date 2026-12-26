using System.Globalization;
using System.Text;
using System.Text.Json;
using ExGrid.Data.Csv;
using ExGrid.Data.Storage;

namespace ExGrid.Data.JsonTables;

/// <summary>
/// Reads a JSON file of rows under a Schema into a <see cref="SnapshotColumnsBuilder"/> (ADR-1007): the bytes are read
/// into a buffer, their tokens by <see cref="Utf8JsonReader"/>, and each declared member's value straight into its
/// column. The load works in batches of rows, checking in with the builder between them.
/// </summary>
internal static class JsonLoad
{
    public static async ValueTask<Snapshot> ReadAsync(JsonTableSchema schema, Stream stream, SnapshotLoadOptions? options, CancellationToken cancellationToken, int bufferSize)
    {
        var plan = JsonPlan.Of(schema);
        cancellationToken.ThrowIfCancellationRequested();
        var builder = new SnapshotColumnsBuilder(options, cancellationToken);
        var read = new JsonRead(plan, builder);
        var total = CsvLoad.Remaining(stream);
        using var file = await CsvBytes.OpenAsync(stream, CsvEncoding.Utf8, total, options?.MaxUnpackedBytes ?? SnapshotLoadOptions.DefaultMaxUnpackedBytes, cancellationToken).ConfigureAwait(false);

        var size = file.IsAsItIs && total is { } known && known < bufferSize ? (int)known + 1 : bufferSize;
        var buffer = new byte[Math.Max(4, size)];
        var consumed = file.Read;
        var (end, eof) = await CsvLoad.FillAsync(file.Text, buffer, 0, cancellationToken).ConfigureAwait(false);
        var start = 0;
        while (true)
        {
            var status = read.Parse(buffer.AsSpan(start, end - start), eof, out var used);
            start += used;
            consumed = file.IsAsItIs ? consumed + used : file.Read;
            await builder.CheckpointAsync(consumed, total).ConfigureAwait(false);
            if (status == ParseStatus.Done)
                break;
            if (status == ParseStatus.NeedMore)
            {
                if (start > 0)
                {
                    Buffer.BlockCopy(buffer, start, buffer, 0, end - start);
                    end -= start;
                    start = 0;
                }
                if (end == buffer.Length)
                {
                    if (buffer.Length >= CsvLoad.MaxRecordBytes)
                        throw read.TooLong();
                    Array.Resize(ref buffer, (int)Math.Min(CsvLoad.MaxRecordBytes, buffer.Length * 2L));
                }
                (end, eof) = await CsvLoad.FillAsync(file.Text, buffer, end, cancellationToken).ConfigureAwait(false);
            }
        }
        var rows = read.Finish();
        builder.TotalRows = rows;
        builder.Report(new SnapshotProgress(rows, rows, consumed, total ?? consumed));
        return await builder.BuildAsync().ConfigureAwait(false);
    }
}

/// <summary>One load of a JSON file: its layout walked, and each declared member's values read into its column.</summary>
internal sealed class JsonRead
{
    internal const int Batch = 1024;

    /// <summary>What a load of <see cref="JsonTableLayout.Columns"/> reads next.</summary>
    private enum Next
    {
        /// <summary>A member's name, or the end of the object.</summary>
        Member,

        /// <summary>The list of a declared column's values, whose name has been read.</summary>
        List,

        /// <summary>The values of <see cref="column"/>.</summary>
        Values,

        /// <summary>The value of a member no column reads.</summary>
        Skipped,

        /// <summary>The rest of one that is an object or a list.</summary>
        SkippedInside,
    }

    private readonly JsonPlan plan;
    private readonly SnapshotColumnsBuilder builder;
    private readonly JsonColumnReader[] readers;
    private readonly Dictionary<string, int> columnOf = new(StringComparer.Ordinal);
    private readonly Dictionary<string, int>.AlternateLookup<ReadOnlySpan<char>> columnOfSpan;

    /// <summary>The names an object's members had where they stand, by their place in it, and the column each is: most
    /// rows write their members in one order, and a name is then told by its bytes.</summary>
    private readonly List<(byte[] Name, int Column)> places = [];

    /// <summary>The attempt at a row in which each column was last given a value, and whether it ever was.</summary>
    private readonly long[] seenAt;
    private readonly bool[] seen;
    private long attempt;

    private JsonReaderState state;
    private char[] chars = new char[64];
    private bool begun;
    private bool ended;
    private long rows;

    /// <summary>The line of the row at hand, from one, where rows are lines.</summary>
    private long line = 1;

    private Next next = Next.Member;
    private int column;
    private long columnRows;
    private (string Name, long Rows)? counted;

    public JsonRead(JsonPlan plan, SnapshotColumnsBuilder builder)
    {
        this.plan = plan;
        this.builder = builder;
        readers = new JsonColumnReader[plan.Columns.Length];
        for (var c = 0; c < readers.Length; c++)
        {
            readers[c] = JsonColumnReader.Create(plan.Columns[c], plan.DateFormats[c], builder);
            columnOf.Add(plan.Columns[c].MatchedMember, c);
        }
        columnOfSpan = columnOf.GetAlternateLookup<ReadOnlySpan<char>>();
        if (plan.RecordKey is { } key)
            builder.Key(key);
        seenAt = new long[readers.Length];
        seen = new bool[readers.Length];
    }

    /// <summary>Reads a batch of rows from <paramref name="data"/>; <paramref name="final"/> when the file ends where
    /// it does.</summary>
    public ParseStatus Parse(ReadOnlySpan<byte> data, bool final, out int consumed)
    {
        try
        {
            if (plan.Layout == JsonTableLayout.Lines)
                return Lines(data, final, out consumed);
            var reader = new Utf8JsonReader(data, final, state);
            if (!begun && !Begin(data, final, ref reader))
            {
                consumed = 0;
                return ParseStatus.NeedMore;
            }
            var status = ended ? End(ref reader, final) : plan.Layout == JsonTableLayout.Rows ? List(data, ref reader, final) : Columns(data, ref reader, final);
            consumed = this.consumed;
            this.consumed = 0;
            return status;
        }
        catch (JsonException e)
        {
            throw Malformed(plan.Layout == JsonTableLayout.Lines ? line : (e.LineNumber ?? 0) + 1);
        }
    }

    /// <summary>Ends the load once the file has, and answers how many rows it holds.</summary>
    public long Finish()
    {
        for (var c = 0; c < readers.Length; c++)
        {
            var declared = plan.Columns[c];
            if (seen[c] || declared.Optional)
                continue;
            if (plan.Layout == JsonTableLayout.Columns)
                throw new SnapshotException(null, declared.Name, $"the file has no member '{declared.MatchedMember}'.");
            if (rows > 0)
                throw new SnapshotException(null, declared.Name, $"no row has a member '{declared.MatchedMember}'.");
        }
        foreach (var each in builder.Columns)
            each.AppendBlanks((int)(rows - each.Count));
        return rows;
    }

    /// <summary>The refusal of a row, or a value, longer than <see cref="CsvLoad.MaxRecordBytes"/>.</summary>
    public SnapshotException TooLong()
    {
        var most = $"is longer than {CsvLoad.MaxRecordBytes >> 20} MiB";
        return next == Next.Values
            ? new SnapshotException(columnRows + 1, plan.Columns[column].Name, $"the value {most}.")
            : Refuse(rows, null, $"the row {most}");
    }

    // The bytes the call at hand is done with, up to which the state stands.
    private int consumed;

    private void Save(ref Utf8JsonReader reader)
    {
        state = reader.CurrentState;
        consumed = (int)reader.BytesConsumed;
    }

    /// <summary>Takes the token the document begins with, saying what the file is where it is another layout's.</summary>
    private bool Begin(ReadOnlySpan<byte> data, bool final, ref Utf8JsonReader reader)
    {
        var at = data.IndexOfAnyExcept(" \t\r\n"u8);
        if (at < 0)
        {
            if (final)
                throw new SnapshotException(null, null, "The file is empty.");
            return false;
        }
        var first = data[at];
        var wanted = plan.Layout == JsonTableLayout.Rows ? (byte)'[' : (byte)'{';
        if (first != wanted)
        {
            if (!"{[\"-0123456789ntf"u8.Contains(first))
                throw Malformed(data[..at].Count((byte)'\n') + 1);
            throw new SnapshotException(null, null, plan.Layout == JsonTableLayout.Rows
                ? "The file is not a list of rows, which is the layout the Schema declares; declare 'lines' for an object on each line, or 'columns' for a list for each column."
                : "The file is not an object that holds a list for each column, which is the layout the Schema declares; declare 'rows' for a list of rows.");
        }
        reader.Read();
        Save(ref reader);
        begun = true;
        return true;
    }

    /// <summary>Nothing follows the document but white space.</summary>
    private ParseStatus End(ref Utf8JsonReader reader, bool final)
    {
        ended = true;
        reader.Read();
        Save(ref reader);
        return final ? ParseStatus.Done : ParseStatus.NeedMore;
    }

    private ParseStatus List(ReadOnlySpan<byte> data, ref Utf8JsonReader reader, bool final)
    {
        for (var r = 0; r < Batch; r++)
        {
            var whole = reader.Read();
            if (whole && reader.TokenType == JsonTokenType.EndArray)
            {
                Append(r);
                Save(ref reader);
                return End(ref reader, final);
            }
            if (!whole || !Row(data, ref reader, r))
            {
                Append(r);
                return ParseStatus.NeedMore;
            }
            Save(ref reader);
        }
        Append(Batch);
        return ParseStatus.Paused;
    }

    private ParseStatus Lines(ReadOnlySpan<byte> data, bool final, out int consumed)
    {
        consumed = 0;
        var r = 0;
        var status = ParseStatus.Paused;
        while (r < Batch)
        {
            var rest = data[consumed..];
            var ends = rest.IndexOf((byte)'\n');
            if (ends < 0 && (!final || rest.IsEmpty))
            {
                status = final ? ParseStatus.Done : ParseStatus.NeedMore;
                break;
            }
            var text = ends < 0 ? rest : rest[..ends];
            if (text.ContainsAnyExcept(" \t\r"u8))
            {
                var reader = new Utf8JsonReader(text);
                reader.Read();
                Row(text, ref reader, r);
                reader.Read();
                r++;
            }
            consumed += ends < 0 ? rest.Length : ends + 1;
            line++;
        }
        Append(r);
        return status;
    }

    /// <summary>Reads the row whose first token the reader has read as the batch's row <paramref name="r"/>; false when
    /// the bytes at hand end inside it.</summary>
    private bool Row(ReadOnlySpan<byte> data, ref Utf8JsonReader reader, int r)
    {
        if (reader.TokenType != JsonTokenType.StartObject)
            return reader.TrySkip() ? throw Refuse(rows + r, null, "the row is not an object") : false;
        attempt++;
        for (var place = 0; ; place++)
        {
            if (!reader.Read())
                return false;
            if (reader.TokenType == JsonTokenType.EndObject)
                return true;
            var c = Named(ref reader, place);
            if (!reader.Read())
                return false;
            var from = (int)reader.TokenStartIndex;
            if (!reader.TrySkip())
                return false;
            if (c < 0)
                continue;
            var declared = plan.Columns[c];
            if (seenAt[c] == attempt)
                throw Refuse(rows + r, declared.Name, $"the member '{declared.MatchedMember}' is written twice");
            seenAt[c] = attempt;
            seen[c] = true;
            if (readers[c].Read(ref reader, data[from..(int)reader.BytesConsumed], r) is { } refused)
                throw Refuse(rows + r, declared.Name, refused);
        }
    }

    private ParseStatus Columns(ReadOnlySpan<byte> data, ref Utf8JsonReader reader, bool final)
    {
        // The values read of the column at hand since it was last appended to, and the tokens passed over.
        var r = 0;
        var passed = 0;
        while (true)
        {
            switch (next)
            {
                case Next.Member:
                    if (!reader.Read())
                        return ParseStatus.NeedMore;
                    if (reader.TokenType == JsonTokenType.EndObject)
                    {
                        Save(ref reader);
                        return End(ref reader, final);
                    }
                    column = Named(ref reader, -1);
                    if (column >= 0 && seen[column])
                        throw new SnapshotException(null, plan.Columns[column].Name, $"the member '{plan.Columns[column].MatchedMember}' is written twice.");
                    next = column < 0 ? Next.Skipped : Next.List;
                    break;

                case Next.Skipped:
                    if (!reader.Read())
                        return ParseStatus.NeedMore;
                    next = reader.TokenType is JsonTokenType.StartObject or JsonTokenType.StartArray ? Next.SkippedInside : Next.Member;
                    break;

                case Next.SkippedInside:
                    if (!reader.Read())
                        return ParseStatus.NeedMore;
                    if (reader.TokenType is JsonTokenType.EndObject or JsonTokenType.EndArray && reader.CurrentDepth == 1)
                        next = Next.Member;
                    if (++passed == Batch)
                    {
                        Save(ref reader);
                        return ParseStatus.Paused;
                    }
                    break;

                case Next.List:
                    if (!reader.Read())
                        return ParseStatus.NeedMore;
                    if (reader.TokenType != JsonTokenType.StartArray)
                    {
                        if (!reader.TrySkip())
                            return ParseStatus.NeedMore;
                        throw new SnapshotException(null, plan.Columns[column].Name, $"the member '{plan.Columns[column].MatchedMember}' is not a list of values.");
                    }
                    seen[column] = true;
                    columnRows = 0;
                    next = Next.Values;
                    break;

                default:
                    if (!reader.Read())
                    {
                        AppendColumn(r);
                        return ParseStatus.NeedMore;
                    }
                    if (reader.TokenType == JsonTokenType.EndArray)
                    {
                        AppendColumn(r);
                        r = 0;
                        Counted();
                        next = Next.Member;
                        break;
                    }
                    var from = (int)reader.TokenStartIndex;
                    if (!reader.TrySkip())
                    {
                        AppendColumn(r);
                        return ParseStatus.NeedMore;
                    }
                    if (readers[column].Read(ref reader, data[from..(int)reader.BytesConsumed], r) is { } refused)
                        throw new SnapshotException(columnRows + r + 1, plan.Columns[column].Name, refused + ".");
                    if (++r == Batch)
                    {
                        AppendColumn(r);
                        Save(ref reader);
                        return ParseStatus.Paused;
                    }
                    break;
            }
            Save(ref reader);
        }
    }

    /// <summary>Holds the column whose list has ended to as many values as the first held.</summary>
    private void Counted()
    {
        var name = plan.Columns[column].Name;
        if (counted is not { } first)
            counted = (name, columnRows);
        else if (first.Rows != columnRows)
            throw new SnapshotException(null, name, string.Create(CultureInfo.InvariantCulture, $"it holds {columnRows:N0} {(columnRows == 1 ? "value" : "values")} where column '{first.Name}' holds {first.Rows:N0}."));
    }

    private void Append(int count)
    {
        foreach (var reader in readers)
            reader.Append(count);
        rows += count;
    }

    private void AppendColumn(int count)
    {
        readers[column].Append(count);
        columnRows += count;
        rows = Math.Max(rows, columnRows);
    }

    /// <summary>The column the member whose name the reader has read is read into, or -1; the member is its object's
    /// <paramref name="place"/>th, or -1 where that says nothing.</summary>
    private int Named(ref Utf8JsonReader reader, int place)
    {
        var name = reader.ValueSpan;
        if (place >= 0 && place < places.Count && name.SequenceEqual(places[place].Name))
            return places[place].Column;
        var c = JsonColumnReader.TryText(ref reader, ref chars, out var length) && columnOfSpan.TryGetValue(chars.AsSpan(0, length), out var found) ? found : -1;
        // Past the members a table has, a name is looked up each time.
        if (place == places.Count && place < 4096)
            places.Add((name.ToArray(), c));
        return c;
    }

    private SnapshotException Refuse(long row, string? name, string reason)
        => new(row + 1, name, plan.Layout == JsonTableLayout.Lines ? string.Create(CultureInfo.InvariantCulture, $"{reason} (line {line:N0}).") : reason + ".");

    private static SnapshotException Malformed(long line)
        => new(null, null, string.Create(CultureInfo.InvariantCulture, $"The file is not JSON that can be read (line {line:N0}): it is cut short or malformed, or nests more than 64 deep."));
}
