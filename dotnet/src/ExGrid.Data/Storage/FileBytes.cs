using System.Buffers.Binary;

namespace ExGrid.Data;

/// <summary>
/// The bytes of the file a load reads (ADR-1001), which it may look at the first of before it reads them. It
/// counts what it has handed over, for the load's progress, and remembers the last four bytes, which are the
/// length a file packed with gzip unpacks to.
/// </summary>
internal sealed class FileBytes(Stream stream) : ReadOnlyStream
{
    private readonly byte[] head = new byte[3];
    private readonly byte[] last = new byte[4];
    private int headEnd;
    private int headAt;

    /// <summary>The bytes handed over so far.</summary>
    public long Count { get; private set; }

    /// <summary>The last four bytes handed over, as a number written lowest byte first.</summary>
    public uint LastFour => BinaryPrimitives.ReadUInt32LittleEndian(last);

    /// <summary>The first three bytes that are left, fewer where the file has fewer. They are still to be read.</summary>
    public async ValueTask<ReadOnlyMemory<byte>> PeekAsync(CancellationToken cancellationToken)
    {
        while (headEnd < head.Length)
        {
            var read = await stream.ReadAsync(head.AsMemory(headEnd), cancellationToken).ConfigureAwait(false);
            if (read == 0)
                break;
            headEnd += read;
        }
        return head.AsMemory(headAt, headEnd - headAt);
    }

    /// <summary>Passes over <paramref name="count"/> of the bytes looked at.</summary>
    public void Skip(int count)
    {
        Handed(head.AsSpan(headAt, count));
        headAt += count;
    }

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        int read;
        if (headAt < headEnd)
        {
            read = Math.Min(buffer.Length, headEnd - headAt);
            head.AsMemory(headAt, read).CopyTo(buffer);
            headAt += read;
        }
        else
        {
            read = await stream.ReadAsync(buffer, cancellationToken).ConfigureAwait(false);
        }
        Handed(buffer.Span[..read]);
        return read;
    }

    private void Handed(ReadOnlySpan<byte> bytes)
    {
        Count += bytes.Length;
        if (bytes.Length >= last.Length)
        {
            bytes[^last.Length..].CopyTo(last);
            return;
        }
        last.AsSpan(bytes.Length).CopyTo(last);
        bytes.CopyTo(last.AsSpan(last.Length - bytes.Length));
    }
}
