namespace ExSheet.Engine;

/// <summary>What one structured reference of a Formula names (<see cref="Entry.TableReferences"/>, ADR-0833).</summary>
/// <param name="Table">The table's name as written; empty for one that names none and reads the table its cell stands in.</param>
/// <param name="Columns">Its column, or the first and the last of a range of them; empty for every column.</param>
/// <param name="IsOwnRow">Whether it reads the row its cell stands in (<c>[@Revenue]</c>).</param>
/// <param name="IsColumnAlone">Whether it is <c>Table[Column]</c>, the only form that reads a Linked Table (ADR-0049).</param>
public sealed record TableReference(string Table, IReadOnlyList<string> Columns, bool IsOwnRow, bool IsColumnAlone);
