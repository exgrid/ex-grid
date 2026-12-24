using System.Text.Json;
using ExGrid.Data;

namespace ExBoard;

/// <summary>What an AI's answer was to (ADR-0893, section 4): a digest of the question and of the values the row was read by, so that an
/// answer to another question, or over a row that has changed, is known. 64-bit FNV-1a over the UTF-8 of a JSON text both sides
/// write alike; the Script Core's <c>rowDigests</c>.</summary>
internal static class RowDigest
{
    /// <summary>The digest of <paramref name="column"/>'s question over the row at <paramref name="row"/> of
    /// <paramref name="snapshot"/>.</summary>
    public static string Of(EnteredColumn column, Snapshot snapshot, int row)
    {
        using var stream = new MemoryStream();
        using (var json = new Utf8JsonWriter(stream))
        {
            json.WriteStartArray();
            json.WriteStringValue(column.Ask);
            json.WriteStringValue(BoardInput.NameOf(column.Kind));
            if (column.Choices is { } choices)
                Texts(json, choices);
            else
                json.WriteNullValue();
            Texts(json, column.Reads);
            json.WriteStartArray();
            foreach (var read in column.Reads)
            {
                // A decimal without the zeros it does not need, which say how it was stored.
                var value = snapshot.ValueAt(snapshot.Rows[row], snapshot[read]);
                BoardOutput.Write(json, value is decimal number ? number / 1.0000000000000000000000000000m : value);
            }
            json.WriteEndArray();
            json.WriteEndArray();
        }
        var hash = 0xcbf29ce484222325UL;
        foreach (var one in stream.GetBuffer().AsSpan(0, (int)stream.Length))
            hash = unchecked((hash ^ one) * 0x100000001b3UL);
        return hash.ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
    }

    private static void Texts(Utf8JsonWriter json, IEnumerable<string> texts)
    {
        json.WriteStartArray();
        foreach (var text in texts)
            json.WriteStringValue(text);
        json.WriteEndArray();
    }
}
