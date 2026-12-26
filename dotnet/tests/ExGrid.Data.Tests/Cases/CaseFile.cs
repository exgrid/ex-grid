using System.Text;
using System.Text.Json.Nodes;

namespace ExGrid.Data.Tests.Cases;

/// <summary>A file as the shared cases write one, for the runners that read a text file's bytes.</summary>
internal static class CaseFile
{
    /// <summary>The file, as the case writes it: a list of pieces, each UTF-8 text, <c>{"hex": "ef bb bf"}</c>
    /// bytes, <c>{"base64": "H4sI…"}</c> bytes, <c>{"utf-16le": "A,B\n"}</c> or <c>{"utf-16be": "A,B\n"}</c>
    /// text in UTF-16, or <c>{"repeat": "1\n", "times": 1024}</c> UTF-8 text written that many times.</summary>
    public static byte[] Bytes(JsonNode file)
    {
        var bytes = new List<byte>();
        foreach (var piece in file.AsArray())
        {
            switch (piece)
            {
                case JsonValue text:
                    bytes.AddRange(Encoding.UTF8.GetBytes((string)text!));
                    break;
                case JsonObject hex when hex["hex"] is { } written:
                    bytes.AddRange(Convert.FromHexString(((string)written!).Replace(" ", "", StringComparison.Ordinal)));
                    break;
                case JsonObject base64 when base64["base64"] is { } written:
                    bytes.AddRange(Convert.FromBase64String((string)written!));
                    break;
                case JsonObject low when low["utf-16le"] is { } written:
                    bytes.AddRange(Encoding.Unicode.GetBytes((string)written!));
                    break;
                case JsonObject high when high["utf-16be"] is { } written:
                    bytes.AddRange(Encoding.BigEndianUnicode.GetBytes((string)written!));
                    break;
                case JsonObject repeat:
                    var once = Encoding.UTF8.GetBytes((string)repeat["repeat"]!);
                    var times = (int)repeat["times"]!;
                    bytes.Capacity = bytes.Count + (once.Length * times);
                    for (var i = 0; i < times; i++)
                        bytes.AddRange(once);
                    break;
                default:
                    throw new InvalidOperationException($"{piece?.ToJsonString()} is not a piece of a file.");
            }
        }
        return [.. bytes];
    }
}
