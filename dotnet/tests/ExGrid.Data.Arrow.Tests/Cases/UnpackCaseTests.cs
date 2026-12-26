using System.Security.Cryptography;
using System.Text.Json;
using ExGrid.Compression;
using Xunit;

namespace ExGrid.Data.Arrow.Tests.Cases;

/// <summary>
/// The shared unpacking cases (<c>tests/cases/compression</c>; ADR-1000, ADR-1008): what the codecs' own libraries packed is
/// unpacked to the bytes it was, or refused with its reason. The Script Core's runner is
/// <c>packages/data/test/unpack-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file holds.
/// </summary>
public class UnpackCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "compression");

    private static readonly Dictionary<string, JsonElement> All =
        JsonDocument.Parse(File.ReadAllBytes(Path.Combine(Root, "unpack.json"))).RootElement.GetProperty("cases").EnumerateArray()
            .ToDictionary(entry => entry.GetProperty("name").GetString()!);

    public static TheoryData<string> Cases() => [.. All.Keys];

    [Theory, MemberData(nameof(Cases))] // ADR-1000: an unpacking case holds on the .NET packages
    public void Case(string name)
    {
        var entry = All[name];
        var packed = Packed(entry);
        if (entry.TryGetProperty("refused", out var reason))
        {
            var refusal = Assert.Throws<BrokenCompressionException>(() => Unpack(entry, packed));
            Assert.Equal(reason.GetString(), refusal.Message);
            return;
        }
        var content = Unpack(entry, packed);
        Assert.Equal(entry.GetProperty("sha256").GetString(), Convert.ToHexStringLower(SHA256.HashData(content)));
    }

    [Fact] // ADR-1000, ADR-1008: bytes changed on the way are refused with a reason or unpacked, and never read outside
    public void Changed_bytes_are_refused_or_unpacked()
    {
        var random = new Random(1);
        var whole = All.Values.Where(entry => !entry.TryGetProperty("refused", out _) && Packed(entry).Length is > 0 and < 4000).ToList();
        Assert.True(whole.Count > 7);
        var refused = 0;
        foreach (var entry in whole)
        {
            for (var i = 0; i < 400; i++)
            {
                var changed = Packed(entry);
                if (i % 3 == 0)
                    changed = changed[..random.Next(changed.Length)];
                for (var c = i % 3; c > 0; c--)
                    changed[random.Next(changed.Length)] = (byte)random.Next(256);
                try
                {
                    Assert.Equal(entry.GetProperty("size").GetInt32(), Unpack(entry, changed).Length);
                }
                catch (BrokenCompressionException)
                {
                    refused++;
                }
            }
        }
        Assert.True(refused > whole.Count * 200, $"{refused} refused of {whole.Count * 400}.");
    }

    private static byte[] Packed(JsonElement entry) => File.ReadAllBytes(Path.Combine(Root, entry.GetProperty("packed").GetString()!));

    private static byte[] Unpack(JsonElement entry, byte[] packed)
    {
        var size = entry.GetProperty("size").GetInt32();
        return entry.GetProperty("codec").GetString() switch
        {
            "zstd" => Zstd.UnpackFrames(packed, size),
            "lz4Frame" => Lz4.UnpackFrames(packed, size),
            "lz4Raw" => Lz4.UnpackRaw(packed, size),
            "snappy" => Snappy.Unpack(packed, size),
            "gzip" => GZip.Unpack(packed, size),
            var codec => throw new InvalidOperationException($"No codec is called {codec}."),
        };
    }
}
