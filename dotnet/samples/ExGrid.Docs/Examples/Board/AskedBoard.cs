namespace ExGrid.Docs.Examples.Board;

using System.Globalization;
using System.Text.Json;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grid has two columns an AI fills in, row by row: the team a complaint goes to, one of
/// three, and what the customer wants in a few words. A pivot counts the teams, and the rows are handed on once confirmed.</summary>
public static class AskedBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Complaints to route",
          "inputs": {"complaints": {"columns": [
              {"name": "id", "type": "text"}, {"name": "product", "type": "text"}, {"name": "comment", "type": "text"}],
            "key": ["id"],
            "entered": [
              {"name": "team", "type": "text", "choices": ["Billing", "Delivery", "Product"],
               "ask": "Which team should handle this complaint?", "reads": ["product", "comment"]},
              {"name": "gist", "type": "text", "ask": "What does the customer want, in five words at most?", "reads": ["comment"]}]}},
          "views": [
            {"id": "list", "title": "Complaints", "grid": {"data": "complaints",
              "columns": [{"column": "id", "header": "No.", "width": 70}, {"column": "product", "header": "Product", "width": 100},
                          {"column": "comment", "header": "Comment", "width": 400},
                          {"column": "team", "header": "Team", "width": 110}, {"column": "gist", "header": "Request", "width": 230}]}},
            {"id": "teams", "title": "By team", "pivot": {"data": "complaints", "layout": {"version": 1,
              "rows": [{"field": "team"}], "values": [{"field": "id", "caption": "Complaints", "aggregation": "count"}]}}}],
          "layout": [{"views": ["list"], "height": 340}, {"views": ["teams"], "height": 180}],
          "outputs": {"routed": {"from": "list", "entered": true, "confirm": "Send to the teams"}}},
         "data": {"complaints": "h-88d2"}}
        """;

    // The table behind the handle, and beside each row what the stand-in below answers for it.
    private static readonly (string Product, string Comment, string? Team, string Gist)[] Rows =
    [
        ("Kettle", "I was charged twice for the same order.", "Billing", "Refund the second charge"),
        ("Lamp", "It arrived a week late and the box was open.", "Delivery", "Explain a late, open parcel"),
        ("Kettle", "The handle came off after two days.", "Product", "Replace a broken handle"),
        ("Radio", "No sound from the left speaker.", "Product", "Repair a silent speaker"),
        ("Lamp", "The invoice still shows my old address.", "Billing", "Correct the invoice address"),
        ("Radio", "The driver left it out in the rain.", "Delivery", "Replace a wet parcel"),
        ("Kettle", "Please call me back.", null, "Call back"),
        ("Fan", "The voucher I was promised was not taken off.", "Billing", "Apply the promised voucher"),
        ("Fan", "It rattles at full speed.", "Product", "Fix a rattle"),
        ("Radio", "Tracking has said out for delivery since Monday.", "Delivery", "Find a missing parcel"),
        ("Fan", "You sent a white one, I ordered black.", "Delivery", "Send the black one"),
        ("Lamp", "It flickers whenever the fridge starts.", "Product", "Fix a flicker"),
        ("Kettle", "My refund has not come after three weeks.", "Billing", "Pay the late refund"),
        ("Radio", "The manual is only in German.", "Product", "Get a manual in English"),
    ];

    private static readonly Snapshot Complaints = Build();

    private static Snapshot Build()
    {
        var builder = new SnapshotColumnsBuilder();
        var (id, product, comment) = (builder.Text("id"), builder.Text("product"), builder.Text("comment"));
        for (var i = 0; i < Rows.Length; i++)
        {
            id.Append(string.Create(CultureInfo.InvariantCulture, $"C-{101 + i}"));
            product.Append(Rows[i].Product);
            comment.Append(Rows[i].Comment);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model, for a Board drawn with an AI (<c>asks</c>): without one, the call is refused.</summary>
    public static BoardSpecAnswer Answer(string call)
        => BoardSpec.Answer(call, handle => handle == "h-88d2" ? Complaints : null, null, null, null, figures: true, width: 940, asks: true);

    /// <summary>The AI that fills the columns in. An application calls a small model of its own here, with <c>ask.Prompt</c> as the
    /// message and <c>ask.Schema</c> as the form of its answer. This page has no model: a stand-in looks each comment up.</summary>
    public static BoardAi Ai { get; } = new(async (ask, stop) =>
    {
        await Task.Delay(700, stop);
        var rows = ask.Prompt.Split('\n').Where(line => line.StartsWith("{\"row\":", StringComparison.Ordinal));
        return JsonSerializer.Serialize(new { answers = rows.Select(row => Look(row, ask.Column)) });
    })
    { Batch = 4, Parallel = 1 };

    private static object Look(string line, string column)
    {
        using var row = JsonDocument.Parse(line);
        var comment = row.RootElement.GetProperty("values").GetProperty("comment").GetString();
        var found = Array.Find(Rows, one => one.Comment == comment);
        return new { row = row.RootElement.GetProperty("row").GetInt32(), value = column == "team" ? found.Team : found.Gist };
    }
}
