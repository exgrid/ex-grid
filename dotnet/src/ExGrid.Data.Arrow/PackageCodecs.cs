using Apache.Arrow.Ipc;
using ExGrid.Compression;

namespace ExGrid.Data.Arrow;

/// <summary>
/// The codecs a read takes when the Consumer hands in none (ADR-1000): this package's own unpacking of LZ4 frame and
/// ZSTD, the two Arrow's format names. Arrow asks a factory for a codec only when a message's buffers are compressed.
/// They only unpack: a Snapshot is written uncompressed (ADR-0065).
/// </summary>
internal sealed class PackageCodecs : ICompressionCodecFactory
{
    public static readonly PackageCodecs Instance = new();

    public ICompressionCodec CreateCodec(CompressionCodecType compressionCodecType) => compressionCodecType switch
    {
        CompressionCodecType.Lz4Frame => new Codec("LZ4 frame (LZ4_FRAME)", Lz4.UnpackFrames),
        CompressionCodecType.Zstd => new Codec("ZSTD", Zstd.UnpackFrames),
        _ => throw new SnapshotException(
            $"The Arrow stream's buffers are compressed in a way this reader does not know ({compressionCodecType}); write it with LZ4 frame, with ZSTD or uncompressed."),
    };

    public ICompressionCodec CreateCodec(CompressionCodecType compressionCodecType, int? compressionLevel) => CreateCodec(compressionCodecType);

    private delegate void Unpack(ReadOnlySpan<byte> packed, Span<byte> content);

    private sealed class Codec(string name, Unpack unpack) : ICompressionCodec
    {
        public int Decompress(ReadOnlyMemory<byte> source, Memory<byte> destination)
        {
            try
            {
                unpack(source.Span, destination.Span);
            }
            catch (BrokenCompressionException e)
            {
                throw new SnapshotException($"The Arrow stream is malformed: a buffer compressed with {name} cannot be unpacked: {e.Message}.", e);
            }
            return destination.Length;
        }

        public void Compress(ReadOnlyMemory<byte> source, Stream destination)
            => throw new NotSupportedException("A Snapshot is written uncompressed (ADR-0065).");

        public void Dispose()
        {
        }
    }
}
