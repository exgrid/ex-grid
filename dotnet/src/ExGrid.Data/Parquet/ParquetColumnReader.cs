using System.Buffers.Binary;
using System.Globalization;
using System.Numerics;
using ExGrid.Data.Csv;
using ExGrid.Data.Storage;

namespace ExGrid.Data.Parquet;

/// <summary>
/// Reads one column of a Parquet file into its builder (ADR-1008), a run of rows at a time: what each type is read as, by
/// the table ADR-0065 reads Arrow by. An entry of the column's dictionary is read once, when a row first has it, so a
/// dictionary's order, and an entry no row has, are nothing to the Snapshot.
/// </summary>
internal abstract class ParquetColumnReader
{
    /// <summary>The rows of a column read at a time.</summary>
    public const int SliceRows = 1 << 15;

    /// <summary>Takes the dictionary of the pages that follow, or that they have none.</summary>
    public abstract void Adopt(ParquetValues? dictionary);

    /// <summary>Reads <paramref name="count"/> values from the <paramref name="first"/> on; why one is refused, the first
    /// that is, or <see langword="null"/>.</summary>
    public abstract string? Take(ParquetValues values, int first, int count, out int at);

    /// <summary>Appends <paramref name="rows"/> rows, of which those <paramref name="blanks"/> does not mark have the
    /// <paramref name="held"/> values taken last.</summary>
    public abstract void Append(int rows, ReadOnlySpan<byte> blanks, int held);

    /// <summary>What reads <paramref name="column"/> as a column of <paramref name="builder"/> called
    /// <paramref name="name"/>; <see langword="null"/> for a type a Snapshot does not read.</summary>
    public static ParquetColumnReader? For(string name, ParquetLeaf column, SnapshotColumnsBuilder builder)
    {
        var physical = column.Physical;
        var annotation = column.Annotation;
        var type = column.TypeName;
        return (annotation.Id, physical) switch
        {
            (AnnotationId.None, PhysicalType.BOOLEAN) => new Booleans(builder.Boolean(name)),
            (AnnotationId.None, PhysicalType.INT32) => new Integers(builder.Integer(name), signed: true),
            (AnnotationId.None, PhysicalType.INT64) => new Integers(builder.Integer(name), signed: true),
            (AnnotationId.None, PhysicalType.INT96) => new Int96Dates(builder.Date(name)),
            (AnnotationId.None, PhysicalType.FLOAT or PhysicalType.DOUBLE) => new Doubles(builder.Double(name)),
            (AnnotationId.String or AnnotationId.Enum or AnnotationId.Json, PhysicalType.BYTE_ARRAY) => new Texts(builder.Text(name)),
            (AnnotationId.Uuid, PhysicalType.FIXED_LEN_BYTE_ARRAY) when column.Length == 16 => new Uuids(builder.Text(name)),
            (AnnotationId.Date, PhysicalType.INT32) => new Days(builder.Date(name)),
            (AnnotationId.Integer, PhysicalType.INT32 or PhysicalType.INT64) => new Integers(builder.Integer(name), annotation.Signed),
            (AnnotationId.Timestamp, PhysicalType.INT64) => new Timestamps(builder.Date(name), annotation.Unit, type),
            (AnnotationId.Time, PhysicalType.INT32) when annotation.Unit == ParquetUnit.MILLIS => new Times(builder.Date(name), annotation.Unit, type),
            (AnnotationId.Time, PhysicalType.INT64) when annotation.Unit != ParquetUnit.MILLIS => new Times(builder.Date(name), annotation.Unit, type),
            (AnnotationId.Decimal, PhysicalType.INT32 or PhysicalType.INT64 or PhysicalType.BYTE_ARRAY or PhysicalType.FIXED_LEN_BYTE_ARRAY)
                => new Decimals(builder.Decimal(name), (int)Math.Min(annotation.Scale, int.MaxValue), type),
            _ => null,
        };
    }

    /// <summary>The values as <typeparamref name="T"/>, which the builder takes a run of.</summary>
    private abstract class Of<T> : ParquetColumnReader
        where T : unmanaged
    {
        private readonly T[] run = new T[SliceRows];
        private readonly ulong[] bits = new ulong[Bits.Words(SliceRows)];
        private ParquetValues? dictionary;
        private T[] entries = [];

        /// <summary>Whether each entry of the dictionary has been read.</summary>
        private bool[] known = [];

        /// <summary>What a Blank holds in its place.</summary>
        protected virtual T Blank => default;

        /// <summary>Reads value <paramref name="index"/>; why it is refused, or <see langword="null"/>.</summary>
        protected abstract string? Read(ParquetValues values, int index, out T value);

        protected abstract void Append(ReadOnlySpan<T> values, ReadOnlySpan<ulong> blanks);

        public override void Adopt(ParquetValues? dictionary)
        {
            if (ReferenceEquals(this.dictionary, dictionary))
                return;
            this.dictionary = dictionary;
            entries = new T[dictionary?.Count ?? 0];
            known = new bool[entries.Length];
        }

        public override string? Take(ParquetValues values, int first, int count, out int at)
        {
            if (values.Kind != ParquetValuesKind.Codes)
            {
                for (at = 0; at < count; at++)
                {
                    if (Read(values, first + at, out run[at]) is { } reason)
                        return reason;
                }
                return null;
            }
            var codes = values.Codes.AsSpan(first, count);
            for (at = 0; at < codes.Length; at++)
            {
                var code = codes[at];
                if ((uint)code >= (uint)known.Length)
                {
                    return string.Create(CultureInfo.InvariantCulture,
                        $"the Parquet file is malformed: the dictionary index {(uint)code} lies outside the dictionary's {known.Length:N0} entries.");
                }
                if (!known[code])
                {
                    if (Read(dictionary!, code, out entries[code]) is { } reason)
                        return reason;
                    known[code] = true;
                }
                run[at] = entries[code];
            }
            return null;
        }

        public override void Append(int rows, ReadOnlySpan<byte> blanks, int held)
        {
            if (blanks.IsEmpty)
            {
                Append(run.AsSpan(0, rows), default);
                return;
            }
            // The values are moved from the last to their rows, past the Blanks before them.
            Array.Clear(bits);
            for (int row = rows - 1, from = held; row >= 0; row--)
            {
                if (blanks[row] == 0)
                {
                    run[row] = run[--from];
                    continue;
                }
                run[row] = Blank;
                Bits.Set(bits, row);
            }
            Append(run.AsSpan(0, rows), bits.AsSpan(0, Bits.Words(rows)));
        }
    }

    private sealed class Booleans(BooleanColumnBuilder builder) : Of<bool>
    {
        protected override string? Read(ParquetValues values, int index, out bool value)
        {
            value = values.Flags[index] == 1;
            return null;
        }

        protected override void Append(ReadOnlySpan<bool> values, ReadOnlySpan<ulong> blanks) => builder.Append(values, blanks);
    }

    private sealed class Doubles(DoubleColumnBuilder builder) : Of<double>
    {
        protected override string? Read(ParquetValues values, int index, out double value)
        {
            var bytes = values[index];
            value = bytes.Length == 4 ? BinaryPrimitives.ReadSingleLittleEndian(bytes) : BinaryPrimitives.ReadDoubleLittleEndian(bytes);
            return null;
        }

        protected override void Append(ReadOnlySpan<double> values, ReadOnlySpan<ulong> blanks) => builder.Append(values, blanks);
    }

    private sealed class Integers(IntegerColumnBuilder builder, bool signed) : Of<long>
    {
        protected override string? Read(ParquetValues values, int index, out long value)
        {
            var bytes = values[index];
            if (bytes.Length == 4)
            {
                value = signed ? BinaryPrimitives.ReadInt32LittleEndian(bytes) : BinaryPrimitives.ReadUInt32LittleEndian(bytes);
                return null;
            }
            value = BinaryPrimitives.ReadInt64LittleEndian(bytes);
            return signed || value >= 0
                ? null
                : string.Create(CultureInfo.InvariantCulture, $"the UINT_64 value {unchecked((ulong)value)} lies beyond the range of a 64-bit integer.");
        }

        protected override void Append(ReadOnlySpan<long> values, ReadOnlySpan<ulong> blanks) => builder.Append(values, blanks);
    }

    // ---- Dates -------------------------------------------------------------------------------------

    private const string Outside = "lies outside the range of a date, 0001-01-01 to 9999-12-31.";

    /// <summary>The first second a date holds and the last, counted from 1970-01-01, which is where Parquet counts from.</summary>
    private const long FirstSecond = -EpochTicks / TimeSpan.TicksPerSecond;

    private const long EpochTicks = 621_355_968_000_000_000;

    private const long LastSecond = 253_402_300_799;

    private const long DaySeconds = 86_400;

    /// <summary>A date's ticks, <paramref name="seconds"/> after 1970 and <paramref name="ticks"/> past them.</summary>
    private static long TicksOf(long seconds, long ticks) => EpochTicks + (seconds * TimeSpan.TicksPerSecond) + ticks;

    private static (long PerSecond, string Name) Counted(ParquetUnit unit) => unit switch
    {
        ParquetUnit.MILLIS => (1_000, "milliseconds"),
        ParquetUnit.MICROS => (1_000_000, "microseconds"),
        _ => (1_000_000_000, "nanoseconds"),
    };

    /// <summary>Whole seconds, towards the past, and what is left.</summary>
    private static (long Seconds, long Left) Split(long value, long perSecond)
    {
        var (seconds, rest) = Math.DivRem(value, perSecond);
        return rest < 0 ? (seconds - 1, rest + perSecond) : (seconds, rest);
    }

    private static string Finer(string type, long value, string counted)
        => string.Create(CultureInfo.InvariantCulture, $"the {type} value {value}{counted} is finer than the 100 nanoseconds a date holds.");

    private abstract class Dates(DateColumnBuilder builder) : Of<long>
    {
        protected override void Append(ReadOnlySpan<long> values, ReadOnlySpan<ulong> blanks) => builder.AppendTicks(values, blanks);
    }

    private sealed class Days(DateColumnBuilder builder) : Dates(builder)
    {
        protected override string? Read(ParquetValues values, int index, out long value)
        {
            var days = BinaryPrimitives.ReadInt32LittleEndian(values[index]);
            var seconds = days * DaySeconds;
            value = 0;
            if (seconds is < FirstSecond or > LastSecond)
                return string.Create(CultureInfo.InvariantCulture, $"the DATE value {days} (days since 1970-01-01) {Outside}");
            value = TicksOf(seconds, 0);
            return null;
        }
    }

    /// <summary>A <c>TIMESTAMP</c>, the clock it shows: UTC's where it is adjusted to UTC, and the one written where it
    /// is not.</summary>
    private sealed class Timestamps(DateColumnBuilder builder, ParquetUnit unit, string type) : Dates(builder)
    {
        private readonly long perSecond = Counted(unit).PerSecond;

        protected override string? Read(ParquetValues values, int index, out long value)
        {
            var written = BinaryPrimitives.ReadInt64LittleEndian(values[index]);
            var (seconds, rest) = Split(written, perSecond);
            value = 0;
            if (seconds is < FirstSecond or > LastSecond)
                return string.Create(CultureInfo.InvariantCulture, $"the {type} value {written} ({Counted(unit).Name} since 1970-01-01) {Outside}");
            if (unit == ParquetUnit.NANOS && rest % 100 != 0)
                return Finer(type, written, "");
            value = TicksOf(seconds, unit == ParquetUnit.NANOS ? rest / 100 : rest * (TimeSpan.TicksPerSecond / perSecond));
            return null;
        }
    }

    /// <summary>A <c>TIME</c>, as the clock time on the first day a date holds, 0001-01-01.</summary>
    private sealed class Times(DateColumnBuilder builder, ParquetUnit unit, string type) : Dates(builder)
    {
        private readonly long perSecond = Counted(unit).PerSecond;

        protected override string? Read(ParquetValues values, int index, out long value)
        {
            var bytes = values[index];
            var written = bytes.Length == 4 ? BinaryPrimitives.ReadInt32LittleEndian(bytes) : BinaryPrimitives.ReadInt64LittleEndian(bytes);
            var (seconds, rest) = Split(written, perSecond);
            value = 0;
            if (seconds is < 0 or >= DaySeconds)
                return string.Create(CultureInfo.InvariantCulture, $"the {type} value {written} ({Counted(unit).Name} since midnight) lies outside a day, 00:00:00 to 23:59:59.9999999.");
            if (unit == ParquetUnit.NANOS && rest % 100 != 0)
                return Finer(type, written, "");
            value = (seconds * TimeSpan.TicksPerSecond) + (unit == ParquetUnit.NANOS ? rest / 100 : rest * (TimeSpan.TicksPerSecond / perSecond));
            return null;
        }
    }

    /// <summary>An <c>INT96</c>, which Impala and Spark wrote timestamps as: the nanoseconds into a day, and the Julian
    /// day.</summary>
    private sealed class Int96Dates(DateColumnBuilder builder) : Dates(builder)
    {
        /// <summary>The Julian day of 1970-01-01.</summary>
        private const long EpochJulianDay = 2_440_588;

        protected override string? Read(ParquetValues values, int index, out long value)
        {
            var bytes = values[index];
            var nanoseconds = BinaryPrimitives.ReadInt64LittleEndian(bytes);
            var (whole, rest) = Split(nanoseconds, 1_000_000_000);
            var seconds = ((BinaryPrimitives.ReadInt32LittleEndian(bytes[8..]) - EpochJulianDay) * DaySeconds) + whole;
            value = 0;
            if (seconds is < FirstSecond or > LastSecond)
                return $"the INT96 timestamp {Outside}";
            if (rest % 100 != 0)
                return Finer("INT96", nanoseconds, " (nanoseconds into its day)");
            value = TicksOf(seconds, rest / 100);
            return null;
        }
    }

    // ---- Decimals ----------------------------------------------------------------------------------

    private sealed class Decimals(DecimalColumnBuilder builder, int scale, string type) : Of<decimal>
    {
        private static readonly UInt128 Limit = UInt128.One << 96;

        protected override string? Read(ParquetValues values, int index, out decimal value)
        {
            var bytes = values[index];
            value = 0;
            if (values.Integers)
            {
                var whole = bytes.Length == 4 ? BinaryPrimitives.ReadInt32LittleEndian(bytes) : BinaryPrimitives.ReadInt64LittleEndian(bytes);
                return Exact(whole, out value);
            }
            if (bytes.IsEmpty)
                return "the Parquet file is malformed: the value holds no bytes.";
            // Highest byte first, each byte before the sixteenth from the end only the sign.
            var sign = (sbyte)bytes[0] < 0 ? byte.MaxValue : (byte)0;
            while (bytes.Length > 16 && bytes[0] == sign && (bytes[1] & 0x80) == (sign & 0x80))
                bytes = bytes[1..];
            if (bytes.Length > 16)
                return ExactBig(new BigInteger(bytes, isUnsigned: false, isBigEndian: true), out value);
            var digits = sign == 0 ? Int128.Zero : Int128.NegativeOne;
            foreach (var each in bytes)
                digits = (digits << 8) | each;
            return Exact(digits, out value);
        }

        private string? Exact(Int128 digits, out decimal value)
        {
            var negative = Int128.IsNegative(digits);
            var magnitude = negative ? (UInt128)(-(digits + 1)) + 1 : (UInt128)digits;
            if (scale > 28 || magnitude >= Limit)
                return Exact(digits, magnitude, negative, scale, out value);
            value = new decimal((int)(uint)magnitude, (int)(uint)(magnitude >> 32), (int)(uint)(magnitude >> 64), negative, (byte)scale);
            return null;
        }

        /// <summary>A value of more digits than 128 bits hold, less the zeros at its end until they do.</summary>
        private string? ExactBig(BigInteger digits, out decimal value)
        {
            var magnitude = BigInteger.Abs(digits);
            var places = scale;
            while (magnitude > UInt128.MaxValue)
            {
                magnitude = BigInteger.DivRem(magnitude, 10, out var rest);
                if (places == 0 || !rest.IsZero)
                {
                    value = 0;
                    return Refusal(digits, tooManyPlaces: false);
                }
                places--;
            }
            return Exact(digits, (UInt128)magnitude, digits.Sign < 0, places, out value);
        }

        private string? Exact(BigInteger digits, UInt128 magnitude, bool negative, int places, out decimal value)
        {
            value = 0;
            while (places > 28 || magnitude >= Limit)
            {
                var (quotient, rest) = UInt128.DivRem(magnitude, 10);
                if (places == 0 || rest != 0)
                    return Refusal(digits, places > 28 && magnitude < Limit);
                magnitude = quotient;
                places--;
            }
            value = new decimal((int)(uint)magnitude, (int)(uint)(magnitude >> 32), (int)(uint)(magnitude >> 64), negative && magnitude != 0, (byte)places);
            return null;
        }

        private string Refusal(BigInteger digits, bool tooManyPlaces)
        {
            var shown = Shown(digits.ToString(CultureInfo.InvariantCulture));
            return tooManyPlaces
                ? $"the {type} value {shown} has more decimal places than the 28 a decimal holds."
                : $"the {type} value {shown} lies beyond the range of a decimal.";
        }

        /// <summary>The digits with the decimal point put in.</summary>
        private string Shown(string unscaled)
        {
            if (scale == 0)
                return unscaled;
            var negative = unscaled.StartsWith('-');
            var digits = (negative ? unscaled[1..] : unscaled).PadLeft(scale + 1, '0');
            return $"{(negative ? "-" : "")}{digits[..^scale]}.{digits[^scale..]}";
        }

        protected override void Append(ReadOnlySpan<decimal> values, ReadOnlySpan<ulong> blanks) => builder.Append(values, blanks);
    }

    // ---- Text --------------------------------------------------------------------------------------

    /// <summary>Text as the column's own codes, -1 for a Blank.</summary>
    private abstract class Coded(TextColumnBuilder builder) : Of<int>
    {
        protected TextColumnBuilder Builder => builder;

        protected override int Blank => -1;

        protected override void Append(ReadOnlySpan<int> values, ReadOnlySpan<ulong> blanks) => builder.AppendCodes(values, mayHoldBlanks: !blanks.IsEmpty);
    }

    private sealed class Texts(TextColumnBuilder builder) : Coded(builder)
    {
        private readonly ByteTextCache cache = new();
        private char[] chars = new char[64];

        protected override string? Read(ParquetValues values, int index, out int value)
        {
            var bytes = values[index];
            if (cache.Enabled && cache.TryGet(bytes, out value))
                return null;
            value = -1;
            if (!Storage.Utf8Text.TryDecode(bytes, ref chars, out var length))
                return "the text is not valid UTF-8.";
            value = Builder.Interner.Intern(chars.AsSpan(0, length));
            if (cache.Enabled)
                cache.Add(bytes, value);
            return null;
        }
    }

    /// <summary>A UUID as it is written: 550e8400-e29b-41d4-a716-446655440000.</summary>
    private sealed class Uuids(TextColumnBuilder builder) : Coded(builder)
    {
        protected override string? Read(ParquetValues values, int index, out int value)
        {
            Span<char> text = stackalloc char[36];
            new Guid(values[index], bigEndian: true).TryFormat(text, out _);
            value = Builder.Interner.Intern(text);
            return null;
        }
    }
}
