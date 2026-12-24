using ExGrid.Data;

namespace ExBoard.Tests;

/// <summary>A Board Input's AI Columns (ADR-0893), bound with what an AI answered: what the shared cases of
/// tests/cases/board/asked-*.json cannot reach, as packages/board/test/asked-columns.test.ts holds the Script Core to it.</summary>
public class AskedColumnTests
{
    private const string Json = """
        {"version": 1, "inputs": {"complaints": {"columns": [{"name": "id", "type": "text"}, {"name": "comment", "type": "text"}], "key": ["id"],
            "entered": [{"name": "team", "type": "text", "choices": ["Billing", "Delivery"], "ask": "Which team?", "reads": ["comment"]},
                {"name": "days", "type": "decimal", "ask": "How many days late?", "reads": ["comment"]}]}},
         "views": [{"id": "list", "grid": {"data": "complaints", "columns": [{"column": "id"}, {"column": "team"}, {"column": "days", "format": "0.0"}]}}],
         "layout": [{"views": ["list"]}], "outputs": {"sent": {"from": "list", "entered": true, "confirm": "Send"}}}
        """;

    // As the Script Core raises it: C-1 answered, C-2 answered and written over, C-4 said not to tell.
    private const string Diff = """
        {"version":1,"views":{},"inputs":{"complaints":{"key":["id"],"kinds":{"id":"text","team":"text"},"rows":[{"key":["C-2"],"values":{"team":"Billing"}}],
         "answered":{"team":[{"key":["C-1"],"value":"Billing","of":"0bffb7af3c0c515f"},{"key":["C-2"],"value":"Delivery","of":"ced4cecc2fb0ab59"},{"key":["C-4"],"value":null,"of":"66846e0567d997ed"}]}}}}
        """;

    private static BoundBoard Bind(string first = "Charged twice")
    {
        var board = BoardSpec.Read(Json);
        var rows = board.Input("complaints")!.FromJson($$"""
            [{"id": "C-1", "comment": "{{first}}"}, {"id": "C-2", "comment": "Never came"}, {"id": "C-3", "comment": null}, {"id": "C-4", "comment": "Late"}]
            """);
        return BoundBoard.Bind(board, new Dictionary<string, Snapshot> { ["complaints"] = rows }, null, BoardDiff.Read(Diff), board);
    }

    [Fact] // ADR-0893: an output hands on what an AI answered beside what the user filled in, and names it as the AI's
    public void An_output_names_what_an_ai_answered()
    {
        var bound = Bind();

        Assert.Empty(bound.Dropped);
        Assert.Equal([0, 1], bound.FilledRows("complaints"));
        Assert.Equal([1], bound.EnteredRows("complaints"));
        Assert.True(bound.IsFromAi("complaints", 0, "team"));
        Assert.False(bound.IsFromAi("complaints", 1, "team"));
        Assert.False(bound.IsFromAi("complaints", 3, "team"));
        Assert.Equal("""{"output":"sent","input":"complaints","version":0,"on":["id","team","days"],"entered":["team","days"],"values":[["C-1","Billing",null],["C-2","Billing",null]],"fromAi":[["team"],[]]}""",
            bound.Confirm("sent")!.ToJson());
    }

    [Fact] // ADR-0893: an answer over a row that has changed is dropped, and the row is unanswered again
    public void An_answer_over_a_changed_row_is_dropped()
    {
        var bound = Bind("Charged three times");

        Assert.False(bound.IsFromAi("complaints", 0, "team"));
        Assert.Equal(["inputs.complaints: 1 answer of an AI in column 'team' was to another question, or of a row that has changed or gone."], bound.Dropped);
    }

    [Fact] // ADR-0893: what the host says of its AI is held to what can be asked
    public void The_hosts_ai_asks_one_row_at_least()
    {
        static Task<string> Answer(BoardAsk ask, CancellationToken token) => Task.FromResult("");

        Assert.Equal((20, 3, 0), (new BoardAi(Answer).Batch, new BoardAi(Answer).Parallel, new BoardAi(Answer).UpTo));
        Assert.Throws<ArgumentOutOfRangeException>(() => new BoardAi(Answer) { Batch = 0 });
        Assert.Throws<ArgumentOutOfRangeException>(() => new BoardAi(Answer) { Parallel = 0 });
        Assert.Throws<ArgumentOutOfRangeException>(() => new BoardAi(Answer) { UpTo = -1 });
    }
}
