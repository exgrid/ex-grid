using System.Globalization;
using System.IO.Compression;

namespace ExGrid.Data;

/// <summary>
/// What a file packed with gzip (RFC 1952) unpacks to (ADR-1001). The framework holds it to its checksum, and
/// reads a file cut short as if it ended there, so its end is held here to the length the file says it unpacks to.
/// </summary>
internal sealed class UnpackedStream(FileBytes file, long max) : ReadOnlyStream
{
    private const string Damaged = "The file is packed with gzip, and cannot be unpacked: it is cut short or damaged, or holds more than one packed file.";

    // The framework reads eight KiB at a time, and each read of a browser's file is a call into JavaScript.
    private readonly GZipStream unpacking = new(new BufferedStream(file, 1 << 20), CompressionMode.Decompress, leaveOpen: true);
    private long length;
    private bool ended;

    /// <summary>Whether a file that begins with <paramref name="head"/> is packed with gzip: no text file begins so.</summary>
    public static bool Is(ReadOnlySpan<byte> head) => head.StartsWith((ReadOnlySpan<byte>)[0x1F, 0x8B]);

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (ended || buffer.IsEmpty)
            return 0;
        int read;
        try
        {
            read = await unpacking.ReadAsync(buffer, cancellationToken).ConfigureAwait(false);
        }
        catch (InvalidDataException damage)
        {
            throw new SnapshotException(null, null, Damaged, damage);
        }
        if (read > 0)
        {
            length += read;
            if (length > max)
                throw new SnapshotException(null, null, string.Create(CultureInfo.InvariantCulture, $"The file is packed with gzip, and unpacks to more than the {max:N0} bytes the read allows."));
            return read;
        }
        ended = true;
        var rest = new byte[1 << 12];
        while (await file.ReadAsync(rest, cancellationToken).ConfigureAwait(false) > 0)
        {
        }
        if (file.LastFour != unchecked((uint)length))
            throw new SnapshotException(null, null, Damaged);
        return 0;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
            unpacking.Dispose();
        base.Dispose(disposing);
    }
}
