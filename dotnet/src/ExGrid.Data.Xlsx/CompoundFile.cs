using System.Buffers.Binary;
using System.Text;

namespace ExGrid.Data.Xlsx;

/// <summary>A stream of a compound file, as its directory lists it.</summary>
/// <param name="Start">Its first sector.</param>
/// <param name="Size">Its length in bytes.</param>
internal readonly record struct CompoundStream(uint Start, ulong Size);

/// <summary>
/// The OLE compound file (MS-CFB) an Excel 97–2003 workbook is, and that a password-protected <c>.xlsx</c> is put in, read
/// where its bytes lie: the header, the FAT sectors a chain passes through, the directory, and, asked for, the two streams a
/// protected workbook has. A compound file is untrusted input: no stream is taken as longer than the file, so a chain that runs
/// in a circle ends, and one that leaves the file is a stream that cannot be read.
/// </summary>
internal sealed class CompoundFile
{
    private const uint LastSector = 0xFFFFFFFA;
    private const uint EndOfChain = 0xFFFFFFFE;

    /// <summary>The most sectors a chain of the file's own books is followed for.</summary>
    private const int Guard = 1 << 16;

    /// <summary>A stream shorter than this lies in the mini stream, 64 bytes to a sector.</summary>
    private const int MiniCutoff = 4096;
    private const int MiniSize = 64;

    /// <summary>The most bytes read at once.</summary>
    private const int Piece = 1 << 20;

    private readonly OleFile file;
    private readonly int sectorSize;

    /// <summary>The FAT's own sectors: the first 109 the header lists, the rest along the DIFAT chain, read only when a chain
    /// reaches that far.</summary>
    private readonly List<uint> fatSectors = [];
    private readonly Dictionary<uint, byte[]?> fat = [];
    private readonly CompoundStream miniFat;
    private uint difat;
    private int difatRead;
    private CompoundStream? root;

    private CompoundFile(OleFile file, ReadOnlySpan<byte> header, int sectorSize)
    {
        this.file = file;
        this.sectorSize = sectorSize;
        for (var i = 0; i < 109; i++)
        {
            var sector = U32(header, 76 + i * 4);
            if (sector < LastSector)
                fatSectors.Add(sector);
        }
        difat = U32(header, 68);
        miniFat = new CompoundStream(U32(header, 60), (ulong)U32(header, 64) * (ulong)sectorSize);
    }

    /// <summary>How the file is encrypted; null when its directory names no such stream.</summary>
    public CompoundStream? EncryptionInfo { get; private set; }

    /// <summary>The encrypted workbook; null when its directory names no such stream.</summary>
    public CompoundStream? EncryptedPackage { get; private set; }

    /// <summary>The file, its directory read as far as it can be followed; null when its header cannot be read.</summary>
    public static async ValueTask<CompoundFile?> OpenAsync(OleFile file, CancellationToken cancellationToken)
    {
        var header = new byte[512];
        if (!await file.ReadAsync(0, header, cancellationToken).ConfigureAwait(false))
            return null;
        var shift = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(30));
        if (shift is not (9 or 12))
            return null;
        var compound = new CompoundFile(file, header, 1 << shift);
        await compound.ReadDirectoryAsync(U32(header, 48), version3: shift == 9, cancellationToken).ConfigureAwait(false);
        return compound;
    }

    /// <summary>The stream's bytes, or null when they cannot all be followed to.</summary>
    public async ValueTask<byte[]?> ReadAsync(CompoundStream stream, CancellationToken cancellationToken)
    {
        var length = (ulong)await file.LengthAsync(cancellationToken).ConfigureAwait(false);
        if (stream.Size > length)
            return null;
        if (stream.Size >= MiniCutoff)
            return await ChainAsync(stream, length, cancellationToken).ConfigureAwait(false);
        if (root is not { } mini)
            return null;
        var container = await ChainAsync(mini, length, cancellationToken).ConfigureAwait(false);
        var table = await ChainAsync(miniFat, length, cancellationToken).ConfigureAwait(false);
        if (container is null || table is null)
            return null;
        var bytes = new byte[stream.Size];
        long sector = stream.Start;
        for (var at = 0; at < bytes.Length; at += MiniSize)
        {
            var take = Math.Min(MiniSize, bytes.Length - at);
            var from = sector * MiniSize;
            if (from + take > container.Length)
                return null;
            container.AsSpan((int)from, take).CopyTo(bytes.AsSpan(at));
            if (at + MiniSize >= bytes.Length)
                break;
            if (sector * 4 + 4 > table.Length)
                return null;
            sector = U32(table, (int)(sector * 4));
        }
        return bytes;
    }

    private static uint U32(ReadOnlySpan<byte> bytes, int at) => BinaryPrimitives.ReadUInt32LittleEndian(bytes[at..]);

    private long At(uint sector) => ((long)sector + 1) * sectorSize;

    /// <summary>The bytes along a chain of the file's sectors, neighbours read together.</summary>
    private async ValueTask<byte[]?> ChainAsync(CompoundStream stream, ulong length, CancellationToken cancellationToken)
    {
        if (stream.Size > length || stream.Size > (ulong)Array.MaxLength)
            return null;
        var bytes = new byte[stream.Size];
        var sector = stream.Start;
        var at = 0;
        while (at < bytes.Length)
        {
            if (sector >= LastSector)
                return null;
            uint count = 1;
            var next = await NextAsync(sector, cancellationToken).ConfigureAwait(false);
            while (next == sector + count && at + count * sectorSize < bytes.Length && count * sectorSize < Piece)
            {
                count++;
                next = await NextAsync(next, cancellationToken).ConfigureAwait(false);
            }
            var run = (int)Math.Min(count * sectorSize, bytes.Length - at);
            if (!await file.ReadAsync(At(sector), bytes.AsMemory(at, run), cancellationToken).ConfigureAwait(false))
                return null;
            at += run;
            sector = next;
        }
        return bytes;
    }

    /// <summary>The sector after <paramref name="sector"/>, as the FAT says; the end of the chain where the FAT cannot be read.</summary>
    private async ValueTask<uint> NextAsync(uint sector, CancellationToken cancellationToken)
    {
        var perSector = (uint)sectorSize / 4;
        var index = sector / perSector;
        while (index >= fatSectors.Count && difat < LastSector && difatRead++ < Guard)
        {
            var block = new byte[sectorSize];
            if (!await file.ReadAsync(At(difat), block, cancellationToken).ConfigureAwait(false))
                return EndOfChain;
            for (var i = 0; i < perSector - 1; i++)
            {
                var listed = U32(block, i * 4);
                if (listed < LastSector)
                    fatSectors.Add(listed);
            }
            difat = U32(block, sectorSize - 4);
        }
        if (index >= fatSectors.Count)
            return EndOfChain;
        if (!fat.TryGetValue(index, out var entries))
        {
            entries = new byte[sectorSize];
            if (!await file.ReadAsync(At(fatSectors[(int)index]), entries, cancellationToken).ConfigureAwait(false))
                entries = null;
            fat[index] = entries;
        }
        return entries is null ? EndOfChain : U32(entries, (int)(sector % perSector * 4));
    }

    /// <summary>The root entry, which holds the mini stream, and the two streams of a protected workbook.</summary>
    private async ValueTask ReadDirectoryAsync(uint first, bool version3, CancellationToken cancellationToken)
    {
        var directory = new byte[sectorSize];
        var sector = first;
        for (var step = 0; sector < LastSector && step < Guard; step++)
        {
            if (!await file.ReadAsync(At(sector), directory, cancellationToken).ConfigureAwait(false))
                return;
            for (var e = 0; e < sectorSize / 128; e++)
            {
                var entry = directory.AsSpan(e * 128, 128);
                // The high half of a size is meant only in a file of 4,096-byte sectors: an older writer leaves anything there.
                var stream = new CompoundStream(U32(entry, 116), U32(entry, 120) + (version3 ? 0 : (ulong)U32(entry, 124) << 32));
                if (step == 0 && e == 0)
                    root = stream;
                var length = BinaryPrimitives.ReadUInt16LittleEndian(entry[64..]);
                if (length is < 2 or > 64)
                    continue;
                switch (Encoding.Unicode.GetString(entry[..(length - 2)]))
                {
                    case "EncryptionInfo":
                        EncryptionInfo ??= stream;
                        break;
                    case "EncryptedPackage":
                        EncryptedPackage ??= stream;
                        break;
                }
            }
            if (EncryptionInfo is not null && EncryptedPackage is not null)
                return;
            sector = await NextAsync(sector, cancellationToken).ConfigureAwait(false);
        }
    }
}

/// <summary>
/// The bytes of an OLE compound file, read where they are asked for: a stream that seeks is read at each place, and one
/// that cannot is read forward only as far as the furthest byte asked for, and never past the size limit.
/// </summary>
internal abstract class OleFile
{
    /// <summary>Fills <paramref name="into"/> from <paramref name="offset"/>; false when the file ends first, or a stream
    /// that cannot seek would be read past the limit.</summary>
    public abstract ValueTask<bool> ReadAsync(long offset, Memory<byte> into, CancellationToken cancellationToken);

    /// <summary>The file's length: what is left of a stream that seeks, and what a stream that cannot holds, read to its end; a
    /// stream longer than the size limit is refused.</summary>
    public abstract ValueTask<long> LengthAsync(CancellationToken cancellationToken);

    /// <summary>A file in a stream that seeks, from <paramref name="start"/>.</summary>
    public static OleFile Seeking(Stream stream, long start) => new SeekingFile(stream, start);

    /// <summary>A file in a stream that cannot seek, whose first bytes, <paramref name="head"/>, are read already.</summary>
    public static OleFile Forward(Stream stream, ReadOnlyMemory<byte> head, long limit) => new ForwardFile(stream, head, limit);

    private sealed class SeekingFile(Stream stream, long start) : OleFile
    {
        public override ValueTask<long> LengthAsync(CancellationToken cancellationToken) => new(stream.Length - start);

        public override async ValueTask<bool> ReadAsync(long offset, Memory<byte> into, CancellationToken cancellationToken)
        {
            if (start + offset + into.Length > stream.Length)
                return false;
            stream.Position = start + offset;
            return await stream.ReadAtLeastAsync(into, into.Length, throwOnEndOfStream: false, cancellationToken).ConfigureAwait(false) == into.Length;
        }
    }

    private sealed class ForwardFile : OleFile
    {
        private readonly Stream stream;
        private readonly long limit;
        private readonly MemoryStream read = new();
        private bool ended;

        public ForwardFile(Stream stream, ReadOnlyMemory<byte> head, long limit)
        {
            this.stream = stream;
            this.limit = limit;
            read.Write(head.Span);
        }

        public override async ValueTask<long> LengthAsync(CancellationToken cancellationToken)
        {
            // One byte past the limit says that there is more.
            await FillAsync(limit == long.MaxValue ? limit : limit + 1, cancellationToken).ConfigureAwait(false);
            return read.Length <= limit ? read.Length : throw XlsxReader.LargerThan(limit);
        }

        public override async ValueTask<bool> ReadAsync(long offset, Memory<byte> into, CancellationToken cancellationToken)
        {
            var need = offset + into.Length;
            if (need > limit)
                return false;
            await FillAsync(need, cancellationToken).ConfigureAwait(false);
            if (need > read.Length)
                return false;
            read.GetBuffer().AsMemory((int)offset, into.Length).CopyTo(into);
            return true;
        }

        /// <summary>Reads the stream until <paramref name="need"/> bytes of it are held, or it ends.</summary>
        private async ValueTask FillAsync(long need, CancellationToken cancellationToken)
        {
            if (need <= read.Length || ended)
                return;
            var buffer = new byte[64 * 1024];
            while (read.Length < need)
            {
                var n = await stream.ReadAsync(buffer.AsMemory(0, (int)Math.Min(buffer.Length, need - read.Length)), cancellationToken).ConfigureAwait(false);
                if (n == 0)
                {
                    ended = true;
                    break;
                }
                read.Write(buffer, 0, n);
            }
        }
    }
}
