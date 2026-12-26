using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>The names the package and its parts are read by (ECMA-376 Part 1 and Part 2, transitional).</summary>
internal static class Names
{
    public const string Main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    public const string Relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    public const string PackageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
    public const string ContentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
    public const string Drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
    public const string StrictPrefix = "http://purl.oclc.org/ooxml/";

    public const string OfficeDocumentType = Relationships + "/officeDocument";
    public const string WorksheetType = Relationships + "/worksheet";
    public const string SharedStringsType = Relationships + "/sharedStrings";
    public const string StylesType = Relationships + "/styles";
    public const string ThemeType = Relationships + "/theme";
    public const string SheetMetadataType = Relationships + "/sheetMetadata";
    public const string TableType = Relationships + "/table";
    public const string CommentsType = Relationships + "/comments";
    public const string VmlDrawingType = Relationships + "/vmlDrawing";
    public const string ThreadedCommentType = "http://schemas.microsoft.com/office/2017/10/relationships/threadedComment";
    public const string PersonType = "http://schemas.microsoft.com/office/2017/10/relationships/person";
    public const string PivotTableType = Relationships + "/pivotTable";
    public const string PivotCacheType = Relationships + "/pivotCacheDefinition";

    public const string WorkbookContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
    public const string TemplateContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml";
    /// <summary>A workbook that may hold macros (<c>.xlsm</c>): its other parts are a plain workbook's (ADR-1005).</summary>
    public const string MacroWorkbookContent = "application/vnd.ms-excel.sheet.macroEnabled.main+xml";

    /// <summary>A template that may hold macros (<c>.xltm</c>).</summary>
    public const string MacroTemplateContent = "application/vnd.ms-excel.template.macroEnabled.main+xml";

    /// <summary>An Excel add-in (<c>.xlam</c>).</summary>
    public const string AddInContent = "application/vnd.ms-excel.addin.macroEnabled.main+xml";

    public const string BinaryContent = "application/vnd.ms-excel.sheet.binary.macroEnabled.main";
    public const string WorksheetContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
    public const string SharedStringsContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml";
    public const string StylesContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml";
    public const string SheetMetadataContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml";
    public const string TableContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml";
    public const string CommentsContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml";
    public const string VmlDrawingContent = "application/vnd.openxmlformats-officedocument.vmlDrawing";
    public const string ThreadedCommentsContent = "application/vnd.ms-excel.threadedcomments+xml";
    public const string PersonContent = "application/vnd.ms-excel.person+xml";
    public const string PivotTableContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml";
    public const string PivotCacheContent = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml";
    public const string RelationshipsContent = "application/vnd.openxmlformats-package.relationships+xml";
    public const string VbaProjectContent = "application/vnd.ms-office.vbaProject";

    /// <summary>The threaded comments and persons of Excel 365.</summary>
    public const string ThreadedComments = "http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments";

    /// <summary>The revision ids Excel gives what it writes.</summary>
    public const string Revision = "http://schemas.microsoft.com/office/spreadsheetml/2014/revision";

    /// <summary>What says which of a part's namespaces a reader that does not know them may leave out.</summary>
    public const string Compatibility = "http://schemas.openxmlformats.org/markup-compatibility/2006";

    /// <summary>What Excel 2010 added to a worksheet, in its extension list.</summary>
    public const string Spreadsheet2009 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main";

    /// <summary>The Formulas and ranges of what a worksheet's extension list holds.</summary>
    public const string SpreadsheetFormula = "http://schemas.microsoft.com/office/excel/2006/main";

    /// <summary>The worksheet extension that holds the conditional formats Excel 2007 does not read.</summary>
    public const string ConditionalFormatsExtension = "{78C0D931-6437-407d-A8EE-F0AAD7539E65}";

    /// <summary>The worksheet extension that holds the data validations whose Formulas read another sheet.</summary>
    public const string DataValidationsExtension = "{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}";

    /// <summary>The extension of a rule of the worksheet's own that names its part of the worksheet's extension list.</summary>
    public const string ConditionalFormatIdExtension = "{B025F937-C7B1-47D3-B67F-A62EFF666E3E}";

    /// <summary>The future-metadata extension that marks a dynamic array (Excel 365).</summary>
    public const string DynamicArrayExtension = "{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}";
}

/// <summary>
/// The zip under a workbook: its parts by name, each opened through a stream that refuses a part that inflates past what
/// the zip declares, or whose compressed bytes cannot be inflated; and the XML of a part read with DTDs prohibited
/// (ADR-0330 §9).
/// </summary>
internal sealed class Package : IDisposable
{
    private readonly ZipArchive zip;
    private readonly Dictionary<string, ZipArchiveEntry> entries = new(StringComparer.OrdinalIgnoreCase);

    private Package(ZipArchive zip)
    {
        this.zip = zip;
        foreach (var entry in zip.Entries)
        {
            if (entry.FullName.EndsWith('/'))
                continue;
            entries.TryAdd(entry.FullName.TrimStart('/'), entry);
        }
    }

    public IEnumerable<string> PartNames => entries.Keys;

    public static Package Open(Stream stream, long maxUncompressedBytes)
    {
        ZipArchive zip;
        try
        {
            zip = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: false);
        }
        catch (InvalidDataException e)
        {
            throw new XlsxException(XlsxRefusal.NotAZip, "The file is not a zip package that can be read: " + e.Message, innerException: e);
        }
        var package = new Package(zip);
        try
        {
            long total = 0;
            foreach (var entry in package.entries.Values)
            {
                total += entry.Length;
                if (total > maxUncompressedBytes || entry.Length < 0)
                {
                    throw new XlsxException(XlsxRefusal.TooLarge, string.Create(CultureInfo.InvariantCulture,
                        $"The file holds more than the {maxUncompressedBytes:N0} uncompressed bytes a read is allowed (XlsxReadOptions.MaxUncompressedBytes)."));
                }
            }
        }
        catch
        {
            package.Dispose();
            throw;
        }
        return package;
    }

    public bool Has(string part) => entries.ContainsKey(part);

    public long LengthOf(string part) => entries.TryGetValue(part, out var e) ? e.Length : 0;

    /// <summary>The part's bytes as they inflate, or null when the package has no such part.</summary>
    /// <param name="part">The part's name.</param>
    /// <param name="sheet">The Sheet the part is, named by a refusal the read meets.</param>
    public Stream? OpenPart(string part, string? sheet = null)
    {
        if (!entries.TryGetValue(part, out var entry))
            return null;
        Stream inner;
        try
        {
            inner = entry.Open();
        }
        catch (InvalidDataException e)
        {
            throw new XlsxException(XlsxRefusal.NotAZip, "The part cannot be inflated: " + e.Message, part, sheet, innerException: e);
        }
        var declared = entry.Length;
        // ZipArchive exposes the stored entry as a length-bearing stream, even though it cannot seek.
        // Newer .NET patches cap that stream at Length; the extra stored bytes are no longer observable
        // by PartStream. Deflate and Deflate64 streams do not expose Length, and their compressed size
        // can legitimately exceed their uncompressed size.
        if (entry.CompressedLength > declared && ReportsLength(inner, declared, entry.CompressedLength))
        {
            inner.Dispose();
            throw PartTooLarge(declared, part, sheet);
        }
        return new PartStream(inner, declared, part, sheet);
    }

    private static bool ReportsLength(Stream stream, long declared, long stored)
    {
        try
        {
            var length = stream.Length;
            return length == declared || length == stored;
        }
        catch (NotSupportedException)
        {
            return false;
        }
    }

    private static XlsxException PartTooLarge(long declared, string part, string? sheet)
        => new(XlsxRefusal.TooLarge, string.Create(CultureInfo.InvariantCulture,
            $"The part inflates to more than the {declared:N0} bytes the zip declares for it."), part, sheet);

    /// <summary>A reader over the part's XML, DTDs prohibited, or null when the package has no such part.</summary>
    public XmlReader? OpenXml(string part)
    {
        var stream = OpenPart(part);
        return stream is null ? null : XmlReader.Create(stream, Settings);
    }

    public static readonly XmlReaderSettings Settings = new()
    {
        DtdProcessing = DtdProcessing.Prohibit,
        XmlResolver = null,
        IgnoreComments = true,
        IgnoreProcessingInstructions = true,
        CloseInput = true,
    };

    /// <summary>
    /// The refusal an <see cref="XmlException"/> met in <paramref name="part"/> stands for: a part that declares a
    /// document type, one that nests its elements too deep, or one that is not well-formed.
    /// </summary>
    public XlsxException Refuse(XmlException e, string part, string? sheet = null)
    {
        if (DeclaresDoctype(part))
            return new XlsxException(XlsxRefusal.Dtd, "The part declares a document type (<!DOCTYPE), which a workbook never needs; it is not read.", part, sheet, innerException: e);
        return new XlsxException(XlsxRefusal.Malformed, e is XmlTooDeepException ? e.Message : "The part is not well-formed XML: " + e.Message, part, sheet, innerException: e);
    }

    private bool DeclaresDoctype(string part)
    {
        // The prolog comes first: a declaration, comments and processing instructions, then the document type
        // before the root element. The first 64 KiB hold any prolog a real part has.
        using var stream = OpenPart(part);
        if (stream is null)
            return false;
        var buffer = new byte[64 * 1024];
        var read = 0;
        while (read < buffer.Length)
        {
            int n;
            try
            {
                n = stream.Read(buffer, read, buffer.Length - read);
            }
            catch (Exception e) when (e is InvalidDataException or XlsxException)
            {
                break;
            }
            if (n == 0)
                break;
            read += n;
        }
        var text = Encoding.UTF8.GetString(buffer, 0, read);
        return text.Contains("<!DOCTYPE", StringComparison.Ordinal);
    }

    public void Dispose() => zip.Dispose();

    /// <summary>
    /// A part's inflated bytes, counted, and refused past what the zip declared: a zip bomb's headers may lie, and the
    /// sizes <see cref="Open"/> checked against <see cref="XlsxReadOptions.MaxUncompressedBytes"/> are the declared ones.
    /// Keep the read bound as a backstop, independently of any limit the platform's stream already applies.
    /// Bytes that cannot be inflated — a damaged deflate stream — are refused as malformed, naming the part, not left to
    /// escape as an <see cref="InvalidDataException"/>.
    /// </summary>
    private sealed class PartStream(Stream inner, long declared, string part, string? sheet) : Stream
    {
        private long read;

        public override int Read(byte[] buffer, int offset, int count)
        {
            try
            {
                return Count(inner.Read(buffer, offset, count));
            }
            catch (InvalidDataException e)
            {
                throw Damaged(e);
            }
        }

        public override int Read(Span<byte> buffer)
        {
            try
            {
                return Count(inner.Read(buffer));
            }
            catch (InvalidDataException e)
            {
                throw Damaged(e);
            }
        }

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            try
            {
                return Count(await inner.ReadAsync(buffer, cancellationToken).ConfigureAwait(false));
            }
            catch (InvalidDataException e)
            {
                throw Damaged(e);
            }
        }

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
            => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

        private XlsxException Damaged(InvalidDataException e)
            => new(XlsxRefusal.Malformed, "The part's compressed bytes cannot be inflated: " + e.Message, part, sheet, innerException: e);

        private int Count(int n)
        {
            read += n;
            if (read > declared)
                throw PartTooLarge(declared, part, sheet);
            return n;
        }

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => declared;
        public override long Position { get => read; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
                inner.Dispose();
            base.Dispose(disposing);
        }
    }
}

/// <summary>What the first bytes of a file say it is, before any zip is read.</summary>
internal static class Sniff
{
    private static ReadOnlySpan<byte> Ole => [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

    public static bool IsOle(ReadOnlySpan<byte> head) => head.StartsWith(Ole);

    public static bool IsZip(ReadOnlySpan<byte> head)
        => head.Length >= 4 && head[0] == (byte)'P' && head[1] == (byte)'K'
           && ((head[2] == 3 && head[3] == 4) || (head[2] == 5 && head[3] == 6) || (head[2] == 7 && head[3] == 8));
}
