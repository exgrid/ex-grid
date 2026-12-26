using System.Security.Cryptography;
using ExGrid.Data.Xlsx.Tests.Cases;
using Xunit;
using static ExGrid.Data.Xlsx.Tests.Fixtures;

namespace ExGrid.Data.Xlsx.Tests;

/// <summary>
/// What the shared cases of a password-protected workbook cannot hold (ADR-1006; the cases are
/// <c>tests/cases/xlsx/protected.json</c>): the cipher written for a browser held to the platform's, a stream that cannot seek,
/// and the cancellation and the progress of the password's hashing.
/// </summary>
public class ProtectedFileTests
{
    private static readonly byte[] OneCell = Book(Sheet("""<row r="1"><c r="A1"><v>1</v></c></row>"""));

    private static byte[] Protected(int spinCount = 1000)
        => ProtectedFiles.Protect(OneCell, new Protection("Tiger 7", "agile", "SHA512", 256, spinCount, true, [], null, null, 512));

    [Theory] // ADR-1006: .NET has no AES in a browser, and the one written for it answers as the platform's does
    [InlineData(16)]
    [InlineData(24)]
    [InlineData(32)]
    public void The_cipher_written_for_a_browser_decrypts_as_the_platforms_does(int keyLength)
    {
        var random = new Random(keyLength);
        for (var round = 0; round < 50; round++)
        {
            var key = new byte[keyLength];
            var iv = new byte[16];
            var plain = new byte[16 * random.Next(1, 40)];
            random.NextBytes(key);
            random.NextBytes(iv);
            random.NextBytes(plain);
            using var aes = Aes.Create();
            aes.Key = key;
            foreach (var (encrypted, chained) in new[] { (aes.EncryptCbc(plain, iv, PaddingMode.None), true), (aes.EncryptEcb(plain, PaddingMode.None), false) })
            {
                foreach (var decryptor in new IAesDecryptor[] { new ManagedAes(key), new PlatformAes(key) })
                {
                    using (decryptor)
                    {
                        var data = encrypted.ToArray();
                        if (chained)
                            decryptor.Cbc(data, iv);
                        else
                            decryptor.Ecb(data);
                        Assert.Equal(plain, data);
                    }
                }
            }
        }
    }

    [Fact] // ADR-1006: a browser's file and a request body cannot seek, and open with a password as any stream does
    public async Task A_stream_that_cannot_seek_opens_with_its_password()
    {
        using var reader = await XlsxReader.OpenAsync(new Forward(Protected()), new XlsxReadOptions { Password = "Tiger 7" }, Token);

        Assert.Equal("1", Assert.Single(Assert.Single(await ReadAllAsync(reader))).Value);
    }

    [Fact] // ADR-1006: the hashing a file asks for is paced, reports no byte decrypted until the password is checked, and stops when it is cancelled
    public async Task Hashing_a_password_is_paced_and_cancelled()
    {
        using var cancel = new CancellationTokenSource();
        var reports = new List<XlsxProgress>();
        var yields = 0;
        var options = new XlsxReadOptions
        {
            Password = "Tiger 7",
            SliceBudget = TimeSpan.Zero,
            Progress = new Reports(reports.Add),
            Yield = () =>
            {
                if (++yields == 5)
                    cancel.Cancel();
                return ValueTask.CompletedTask;
            },
        };

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
            await XlsxReader.OpenAsync(new MemoryStream(Protected(spinCount: 20_000)), options, cancel.Token));

        Assert.Equal(5, reports.Count);
        Assert.All(reports, report => Assert.Equal((-1, 0, 0L, 0L), (report.Sheet, report.Sheets, report.Cells, report.Bytes)));
        Assert.All(reports, report => Assert.True(report.TotalBytes > 0));
    }

    private sealed class Reports(Action<XlsxProgress> report) : IProgress<XlsxProgress>
    {
        public void Report(XlsxProgress value) => report(value);
    }
}
