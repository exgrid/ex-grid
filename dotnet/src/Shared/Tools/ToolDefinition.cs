using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ExGrid.Tools;

/// <summary>
/// What a host hands its model of a tool: its name, what it does, and the JSON Schema of its input, read from the JSON file
/// that writes them (ADR-0723). The file is embedded as the package is built, and an npm package that hands out the same
/// tool bundles the same file, so the two never tell a model different things.
/// </summary>
internal sealed record ToolDefinition(string Name, string Description, string InputSchema)
{
    // Nothing is escaped that JSON does not ask for, so the text is the one JSON.stringify writes of the same file.
    private static readonly JsonSerializerOptions Unescaped = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>
    /// The tool <paramref name="file"/> writes. The schema's own definitions are followed by those of
    /// <paramref name="definitions"/>, a file more than one tool takes them from, where it is given.
    /// </summary>
    internal static ToolDefinition Read(string file, string? definitions = null)
    {
        var tool = Embedded(file);
        var schema = tool["inputSchema"]!.AsObject();
        if (definitions is not null)
        {
            if (schema["$defs"] is not JsonObject own)
                schema["$defs"] = own = [];
            foreach (var (name, definition) in Embedded(definitions))
                own.Add(name, definition!.DeepClone());
        }
        return new ToolDefinition(tool["name"]!.GetValue<string>(), tool["description"]!.GetValue<string>(), schema.ToJsonString(Unescaped));
    }

    private static JsonObject Embedded(string file)
    {
        using var stream = typeof(ToolDefinition).Assembly.GetManifestResourceStream(file)
            ?? throw new InvalidOperationException($"Internal: {file} is not embedded in {typeof(ToolDefinition).Assembly.GetName().Name}.");
        return JsonNode.Parse(stream)!.AsObject();
    }
}
