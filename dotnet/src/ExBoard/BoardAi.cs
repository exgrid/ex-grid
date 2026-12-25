namespace ExBoard;

/// <summary>One batch of rows an AI Column is asked for (ADR-0893): hand <see cref="Prompt"/> to a model, held to
/// <see cref="Schema"/>, and answer the JSON it wrote.</summary>
/// <param name="Input">The input the column is of.</param>
/// <param name="Column">The AI Column.</param>
/// <param name="RowCount">How many rows are asked for.</param>
/// <param name="Prompt">The whole request in words: the question, how to answer it, and the rows, each numbered from 1 and holding the
/// columns the column reads, and nothing else of the data.</param>
/// <param name="Schema">The JSON Schema of the answer, <c>{"answers": [{"row": 1, "value": …}]}</c>: for a tool's input, or a
/// structured output.</param>
public sealed record BoardAsk(string Input, string Column, int RowCount, string Prompt, string Schema);

/// <summary>The application's own AI, which answers a Board's AI Columns (ADR-0893). ExBoard calls no model and holds no key.</summary>
public sealed class BoardAi
{
    private int _batch = 20;
    private int _parallel = 3;
    private int _upTo;

    /// <summary>An AI that answers with <paramref name="ask"/>.</summary>
    /// <param name="ask">Answers a batch with the JSON the model wrote, as <see cref="BoardAsk.Schema"/> describes it. A failure is said
    /// under the grid, and what was answered before it stays; the token is cancelled when the user stops it, or the Board is drawn anew.</param>
    public BoardAi(Func<BoardAsk, CancellationToken, Task<string>> ask)
    {
        ArgumentNullException.ThrowIfNull(ask);
        Ask = ask;
    }

    /// <summary>Answers a batch with the JSON the model wrote.</summary>
    public Func<BoardAsk, CancellationToken, Task<string>> Ask { get; }

    /// <summary>How many rows a batch holds, 20 unless set.</summary>
    public int Batch
    {
        get => _batch;
        init => _batch = value >= 1 ? value : throw new ArgumentOutOfRangeException(nameof(value), value, "A batch holds one row at least.");
    }

    /// <summary>How many batches are out at once, 3 unless set.</summary>
    public int Parallel
    {
        get => _parallel;
        init => _parallel = value >= 1 ? value : throw new ArgumentOutOfRangeException(nameof(value), value, "One batch at least is out at once.");
    }

    /// <summary>Up to how many unanswered rows of a column are asked for as the Board is drawn, without a press; none unless set,
    /// as an answer costs time and money.</summary>
    public int UpTo
    {
        get => _upTo;
        init => _upTo = value >= 0 ? value : throw new ArgumentOutOfRangeException(nameof(value), value, "How many rows are asked for without a press is 0 or more.");
    }
}
