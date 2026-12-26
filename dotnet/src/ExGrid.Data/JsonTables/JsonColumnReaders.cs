using System.Globalization;
using System.Text;
using System.Text.Json;
using ExGrid.Data.Csv;
using ExGrid.Data.Storage;

namespace ExGrid.Data.JsonTables;

/// <summary>
/// Reads one declared column's values of a JSON file into its builder, a batch of rows at a time (ADR-1007). A row a
/// batch is given no value for is a Blank.
/// </summary>
internal abstract class JsonColumnReader(SnapshotKind kind)
{
    /// <summary>A bit for each row of the batch that has been given no value.</summary>
    protected ulong[] Blanks { get; } = AllBlank();

    public static JsonColumnReader Create(JsonTableColumn column, DateFormat[] formats, SnapshotColumnsBuilder builder) => column.Kind switch
    {
        SnapshotKind.Text => new TextReader(builder.Text(column.Name, column.Caption)),
        SnapshotKind.Decimal => new DecimalReader(builder.Decimal(column.Name, column.Caption)),
        SnapshotKind.Double => new DoubleReader(builder.Double(column.Name, column.Caption)),
        SnapshotKind.Integer => new IntegerReader(builder.Integer(column.Name, column.Caption)),
        SnapshotKind.Date when column.Epoch is { } epoch => new DateNumberReader(builder.Date(column.Name, column.Caption), epoch),
        SnapshotKind.Date => new DateTextReader(builder.Date(column.Name, column.Caption), formats),
        _ => new BooleanReader(builder.Boolean(column.Name, column.Caption)),
    };

    /// <summary>Reads the value the reader has read, written as <paramref name="raw"/>, as the batch's row
    /// <paramref name="row"/>; why it is refused, or <see langword="null"/>.</summary>
    public string? Read(ref Utf8JsonReader reader, ReadOnlySpan<byte> raw, int row)
    {
        if (reader.TokenType == JsonTokenType.Null)
            return null;
        if (!Take(ref reader, row, out var reason))
            return reason ?? $"{JsonValues.Shown(Encoding.UTF8.GetString(raw))} is not {JsonValues.Article(kind)}";
        Blanks[row >> 6] &= ~(1UL << row);
        return null;
    }

    /// <summary>Appends the batch's first <paramref name="rows"/> rows to the column, and begins the next batch.</summary>
    public void Append(int rows)
    {
        if (rows > 0)
            AppendRows(rows);
        Blanks.AsSpan().Fill(ulong.MaxValue);
    }

    /// <summary>Reads a value that is not null; false where the kind does not read it, with a reason where it is not
    /// that.</summary>
    protected abstract bool Take(ref Utf8JsonReader reader, int row, out string? reason);

    protected abstract void AppendRows(int rows);

    /// <summary>The text of the string the reader has read; false where it is not valid: bytes that are not UTF-8, or
    /// half of a surrogate pair written as an escape.</summary>
    public static bool TryText(ref Utf8JsonReader reader, ref char[] chars, out int length)
    {
        if (!reader.ValueIsEscaped)
            return Storage.Utf8Text.TryDecode(reader.ValueSpan, ref chars, out length);
        if (chars.Length < reader.ValueSpan.Length)
            chars = new char[reader.ValueSpan.Length * 2];
        try
        {
            length = reader.CopyString(chars);
            return true;
        }
        catch (InvalidOperationException)
        {
            length = 0;
            return false;
        }
    }

    private static ulong[] AllBlank()
    {
        var bits = new ulong[Bits.Words(JsonRead.Batch)];
        bits.AsSpan().Fill(ulong.MaxValue);
        return bits;
    }

    private sealed class TextReader(TextColumnBuilder builder) : JsonColumnReader(SnapshotKind.Text)
    {
        private readonly ByteTextCache cache = new();
        private readonly int[] codes = Filled();
        private char[] chars = new char[64];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            if (reader.TokenType != JsonTokenType.String)
                return false;
            var written = reader.ValueSpan;
            if (cache.Enabled && cache.TryGet(written, out var code))
            {
                codes[row] = code;
                return true;
            }
            if (!TryText(ref reader, ref chars, out var length))
            {
                reason = "the text is not valid Unicode";
                return false;
            }
            // Two spellings may be one text, one of them with an escape, so the bytes do not tell the texts apart.
            code = builder.Interner.Intern(chars.AsSpan(0, length));
            if (cache.Enabled)
                cache.Add(written, code);
            codes[row] = code;
            return true;
        }

        protected override void AppendRows(int rows)
        {
            builder.AppendCodes(codes.AsSpan(0, rows), mayHoldBlanks: true);
            codes.AsSpan().Fill(-1);
        }

        private static int[] Filled()
        {
            var none = new int[JsonRead.Batch];
            none.AsSpan().Fill(-1);
            return none;
        }
    }

    private sealed class DecimalReader(DecimalColumnBuilder builder) : JsonColumnReader(SnapshotKind.Decimal)
    {
        private const NumberStyles Digits = NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint;

        private readonly decimal[] values = new decimal[JsonRead.Batch];
        private char[] chars = new char[64];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            decimal value;
            if (reader.TokenType == JsonTokenType.Number)
            {
                // A decimal holds any twenty-eight digits, at any of as many places.
                var written = reader.ValueSpan;
                var plain = written.Length <= 28 && !written.ContainsAny((byte)'e', (byte)'E');
                if (!reader.TryGetDecimal(out value) || (!plain && !JsonValues.IsExact(Encoding.ASCII.GetString(written), value)))
                    return false;
            }
            else if (reader.TokenType != JsonTokenType.String
                || !TryText(ref reader, ref chars, out var length)
                || !decimal.TryParse(chars.AsSpan(0, length), Digits, CultureInfo.InvariantCulture, out value)
                || !JsonValues.IsExact(new string(chars, 0, length), value))
            {
                return false;
            }
            values[row] = value;
            return true;
        }

        protected override void AppendRows(int rows) => builder.Append(values.AsSpan(0, rows), Blanks);
    }

    private sealed class DoubleReader(DoubleColumnBuilder builder) : JsonColumnReader(SnapshotKind.Double)
    {
        private readonly double[] values = new double[JsonRead.Batch];
        private char[] chars = new char[64];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            double value;
            if (reader.TokenType == JsonTokenType.Number)
            {
                if (!reader.TryGetDouble(out value) || !double.IsFinite(value))
                    return false;
            }
            else if (reader.TokenType != JsonTokenType.String || !TryText(ref reader, ref chars, out var length))
            {
                return false;
            }
            else
            {
                switch (chars.AsSpan(0, length))
                {
                    case "NaN": value = double.NaN; break;
                    case "Infinity": value = double.PositiveInfinity; break;
                    case "-Infinity": value = double.NegativeInfinity; break;
                    default: return false;
                }
            }
            values[row] = value;
            return true;
        }

        protected override void AppendRows(int rows) => builder.Append(values.AsSpan(0, rows), Blanks);
    }

    private sealed class IntegerReader(IntegerColumnBuilder builder) : JsonColumnReader(SnapshotKind.Integer)
    {
        private readonly long[] values = new long[JsonRead.Batch];
        private char[] chars = new char[64];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            if (reader.TokenType == JsonTokenType.Number)
                return reader.TryGetInt64(out values[row]);
            return reader.TokenType == JsonTokenType.String
                && TryText(ref reader, ref chars, out var length)
                && long.TryParse(chars.AsSpan(0, length), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out values[row]);
        }

        protected override void AppendRows(int rows) => builder.Append(values.AsSpan(0, rows), Blanks);
    }

    /// <summary>A Date written as text, under the column's formats tried in order.</summary>
    private sealed class DateTextReader(DateColumnBuilder builder, DateFormat[] formats) : JsonColumnReader(SnapshotKind.Date)
    {
        private readonly long[] ticks = new long[JsonRead.Batch];
        private char[] chars = new char[64];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            if (reader.TokenType != JsonTokenType.String)
                return false;
            if (!reader.ValueIsEscaped)
            {
                foreach (var format in formats)
                {
                    if (format.ReadsBytes && format.TryRead(reader.ValueSpan, out ticks[row]))
                        return true;
                }
            }
            if (!TryText(ref reader, ref chars, out var length))
                return false;
            foreach (var format in formats)
            {
                if (format.TryRead(chars.AsSpan(0, length), out ticks[row]))
                    return true;
            }
            return false;
        }

        protected override void AppendRows(int rows) => builder.AppendTicks(ticks.AsSpan(0, rows), Blanks);
    }

    /// <summary>A Date written as a number, counted from 1970-01-01 00:00.</summary>
    private sealed class DateNumberReader(DateColumnBuilder builder, JsonEpoch epoch) : JsonColumnReader(SnapshotKind.Date)
    {
        private readonly long[] ticks = new long[JsonRead.Batch];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            if (reader.TokenType != JsonTokenType.Number || !reader.TryGetInt64(out var count))
                return false;
            if (epoch == JsonEpoch.Nanoseconds && count % 100 != 0)
                return false;
            var since = epoch switch
            {
                JsonEpoch.Seconds => (Int128)count * TimeSpan.TicksPerSecond,
                JsonEpoch.Milliseconds => (Int128)count * TimeSpan.TicksPerMillisecond,
                JsonEpoch.Microseconds => (Int128)count * TimeSpan.TicksPerMicrosecond,
                _ => count / 100,
            };
            var at = since + DateTime.UnixEpoch.Ticks;
            if (at < 0 || at > DateTime.MaxValue.Ticks)
                return false;
            ticks[row] = (long)at;
            return true;
        }

        protected override void AppendRows(int rows) => builder.AppendTicks(ticks.AsSpan(0, rows), Blanks);
    }

    private sealed class BooleanReader(BooleanColumnBuilder builder) : JsonColumnReader(SnapshotKind.Boolean)
    {
        private readonly bool[] values = new bool[JsonRead.Batch];

        protected override bool Take(ref Utf8JsonReader reader, int row, out string? reason)
        {
            reason = null;
            if (reader.TokenType is not (JsonTokenType.True or JsonTokenType.False))
                return false;
            values[row] = reader.TokenType == JsonTokenType.True;
            return true;
        }

        protected override void AppendRows(int rows) => builder.Append(values.AsSpan(0, rows), Blanks);
    }
}
