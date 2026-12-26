using Apache.Arrow;
using Apache.Arrow.Ipc;
using Apache.Arrow.Types;
using ExGrid.Data;
using Xunit;
using static ExGrid.Data.Arrow.Tests.Fixtures;

namespace ExGrid.Data.Arrow.Tests;

/// <summary>
/// A compressed stream from another producer is read by the package's own unpacking, and by a codec the Consumer hands
/// in, alike; a buffer that cannot be unpacked is refused, naming its codec (DA-19, ADR-1000).
/// </summary>
public class CompressionTests
{
    public static TheoryData<string> Codecs => ["LZ4 frame (LZ4_FRAME)", "ZSTD"];

    [Theory] // ADR-1000: a buffer that cannot be unpacked is refused whole, naming its codec and why
    [InlineData("LZ4 frame (LZ4_FRAME)", new byte[] { 0x04, 0x22, 0x4D, 0x18 }, "it does not begin as an LZ4 frame does")]
    [InlineData("ZSTD", new byte[] { 0x28, 0xB5, 0x2F, 0xFD }, "it does not begin as a ZSTD frame does")]
    public async Task A_buffer_that_cannot_be_unpacked_is_refused_naming_its_codec(string codec, byte[] magic, string reason)
    {
        var stream = Stream(Compressed(codec), Parts());
        stream[stream.AsSpan().IndexOf(magic)] = 0;

        var refusal = await RefusalAsync(stream);

        Assert.Equal($"The Arrow stream is malformed: a buffer compressed with {codec} cannot be unpacked: {reason}.", refusal.Message);
        Assert.Null(refusal.Row);
        Assert.Null(refusal.Column);
    }

    [Theory] // ADR-1000: a compressed stream is read, every batch and its shared dictionary, as the same stream uncompressed is, with a codec handed in and without
    [MemberData(nameof(Codecs))]
    public async Task A_compressed_stream_is_read(string codec)
    {
        var plain = await ReadEveryWayAsync(Stream(Parts()));

        var compressed = await ReadEveryWayAsync(Stream(Compressed(codec), Parts()));

        AssertSame(plain, compressed);
        AssertSame(plain, await ReadEveryWayAsync(Stream(Compressed(codec), Parts()), Fixtures.Codecs));
        Assert.Equal(9 + 1_200 + 3, compressed.RowCount);
        // The dictionary's null entry and the null indices are Blanks; amer and AMER are two values;
        // the entries the first batch does not use are read from the dictionary by the batches after it.
        Assert.Equal(Shown("AMER", "amer", null, "amer", "AMER", "amer", "AMER", "amer", "AMER"), Values(compressed, "Region").Take(9));
        Assert.Equal(Shown("AMER", "amer", null, "emea"), Values(compressed, "Region").Skip(9).Take(4));
        Assert.Equal(["AMER", "amer", "emea"], Dictionary(compressed, "Region"));
    }

    [Theory] // ADR-1000: a compressed Arrow file is read, with a codec handed in and without
    [MemberData(nameof(Codecs))]
    public async Task A_compressed_file_is_read(string codec)
    {
        var file = File(Compressed(codec), Parts());

        var plain = await ReadEveryWayAsync(Stream(Parts()));

        AssertSame(plain, await ReadEveryWayAsync(file));
        AssertSame(plain, await ReadEveryWayAsync(file, Fixtures.Codecs));
    }

    private static IpcOptions Compressed(string codec) => new()
    {
        CompressionCodec = codec == "ZSTD" ? CompressionCodecType.Zstd : CompressionCodecType.Lz4Frame,
        CompressionCodecFactory = Fixtures.Codecs,
    };

    /// <summary>Three record batches sharing one dictionary — out of order, amer beside AMER, a null
    /// entry — the first using only two of its entries, with text, money and numbers that compress.</summary>
    private static RecordBatch[] Parts() => [Part(9, [1, 3]), Part(1_200, [1, 3, 2, 0]), Part(3, [0])];

    private static readonly string?[] Entries = ["emea", "AMER", null, "amer"];

    /// <summary><paramref name="rows"/> rows, whose indices cycle through <paramref name="codes"/>,
    /// every seventh a null index.</summary>
    private static RecordBatch Part(int rows, int[] codes)
    {
        var indices = Enumerable.Range(0, rows).Select(i => i % 7 == 2 ? (int?)null : codes[i % codes.Length]).ToArray();
        var dictionary = Utf8(Entries);
        var region = new DictionaryArray(new DictionaryType(Int32Type.Default, StringType.Default, ordered: false), Raw(Int32Type.Default, indices), dictionary);
        var desk = Utf8([.. Enumerable.Range(0, rows).Select(i => i % 5 == 0 ? null : "desk " + (i % 3))]);
        var pnl = Decimals(new Decimal128Type(18, 2), [.. Enumerable.Range(0, rows).Select(i => i % 6 == 0 ? null : Words((i * 1_234) - 50_000))]);
        var quantity = Raw(Int64Type.Default, [.. Enumerable.Range(0, rows).Select(i => i % 4 == 0 ? (long?)null : i)]);
        return Batch(("Region", region), ("Desk", desk), ("Pnl", pnl), ("Quantity", quantity));
    }
}
