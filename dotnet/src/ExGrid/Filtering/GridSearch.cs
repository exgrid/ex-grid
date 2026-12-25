namespace ExGrid;

/// <summary>
/// A text looked for over a row's cells (ADR-0852): the words of <paramref name="Text"/>, parted by white space of any
/// kind, each of which some column of <paramref name="Columns"/> shows. A word is matched as Find matches: in the
/// displayed text, the column's format applied, whatever the case. The reference implementation answers it
/// (<see cref="GridQueryEngine"/>), and a source of a server's is written to match.
/// </summary>
/// <param name="Text">The text searched for. One of no words is refused: a Filter without a Search leaves it null.</param>
/// <param name="Columns">The names of the columns searched. One the source is not told of, or that carries no value, is
/// skipped, as Find skips it.</param>
public sealed record GridSearch(string Text, IReadOnlyList<string> Columns)
{
    /// <summary>The words of <see cref="Text"/>, each once, in the order written.</summary>
    public IReadOnlyList<string> Words => [.. (Text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Distinct(StringComparer.Ordinal)];

    /// <summary>Whether <paramref name="other"/> looks for the same text in the same columns, in whatever order those are
    /// named: the order changes no answer, so columns reordered on screen are no new Query.</summary>
    /// <param name="other">The Search to compare with.</param>
    public bool Equals(GridSearch? other)
        => other is not null && (ReferenceEquals(this, other) || (Text == other.Text && new HashSet<string>(Columns, StringComparer.Ordinal).SetEquals(other.Columns)));

    /// <summary>A hash agreeing with <see cref="Equals(GridSearch?)"/>: of the text.</summary>
    public override int GetHashCode() => StringComparer.Ordinal.GetHashCode(Text ?? "");
}
