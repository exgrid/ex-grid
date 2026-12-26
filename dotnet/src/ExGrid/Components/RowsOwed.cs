using System.Buffers;
using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace ExGrid.Components;

/// <summary>
/// The rows a question of the browser's was answered with, sent a part at a time (ADR-0980). A message may hold no more
/// than its serializer writes, 166,666,666 characters, and past that a question was never answered at all: a copy of a
/// million rows ended nowhere and said nothing. So a part ends once it has written <see cref="PartBytes"/>, and the browser
/// asks for the next. It ends too once it has taken <see cref="PartTime"/>, because on WebAssembly .NET writes on the thread
/// the browser paints with, and on a circuit on the one that answers the user's other input.
/// </summary>
/// <remarks>The rows, the columns and the Row Key are the ones the question was answered under, held to the last part: what
/// moves meanwhile is the browser's to notice, by the columns' number each part carries.</remarks>
internal sealed class RowsOwed<TRow>(
    IReadOnlyList<TRow> rows, IReadOnlyList<GridColumn<TRow>> columns, int columnsVersion, int[]? copied, Func<TRow, object>? rowKey)
    where TRow : class
{
    private const int PartBytes = 1 << 20;
    private static readonly TimeSpan PartTime = TimeSpan.FromMilliseconds(40);
    private int _next;

    /// <summary>Whether every row has been sent.</summary>
    public bool Sent => _next >= rows.Count;

    /// <summary>Writes the next part: rows whole, numbered as a message that carries rows, or, for a copy, the values of
    /// its columns alone, one row after another, each formatted column's value followed by its text.</summary>
    public string Next(ScriptRows<TRow> sent, Func<TRow, string>? tableRow)
    {
        if (copied is not null)
            return Part(null, json => ScriptRows<TRow>.WriteCopied(json, rows[_next], columns, copied));
        // Read for a chart or a write, never painted: what a row paints is not asked.
        return sent.Sending(sequence => Part(sequence, json => sent.Write(json, rows[_next], columns, rowKey, paint: null, tableRow)));
    }

    /// <summary>The answer to a question whose columns were replaced before it was read: no rows, and the columns' number
    /// of now, by which the browser knows to ask again.</summary>
    public string Moved() => Part(null, _ => throw new InvalidOperationException("Internal: an answer that says the columns moved carries no rows."));

    private string Part(long? sequence, Action<Utf8JsonWriter> writeRow)
    {
        var from = _next;
        var began = Stopwatch.GetTimestamp();
        var buffer = new ArrayBufferWriter<byte>();
        try
        {
            using (var json = new Utf8JsonWriter(buffer))
            {
                json.WriteStartObject();
                if (sequence is { } number)
                    json.WriteNumber("seq", number);
                json.WriteNumber("cv", columnsVersion);
                json.WriteNumber("of", rows.Count);
                json.WriteStartArray(sequence is null ? "cells" : "rows");
                while (_next < rows.Count)
                {
                    writeRow(json);
                    _next++;
                    if (json.BytesCommitted + json.BytesPending >= PartBytes || Stopwatch.GetElapsedTime(began) >= PartTime)
                        break;
                }
                json.WriteEndArray();
                json.WriteEndObject();
            }
        }
        catch
        {
            // Refused half written, as a value that cannot cross is: nothing of the part was sent.
            _next = from;
            throw;
        }
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }
}
