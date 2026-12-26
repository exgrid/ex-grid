namespace ExGrid.Data;

/// <summary>How a JSON file lays its rows out (ADR-1007).</summary>
public enum JsonTableLayout
{
    /// <summary>A list of objects, one for each row: <c>[{"desk": "FX"}, …]</c>.</summary>
    Rows,

    /// <summary>An object on each line, which is NDJSON, or JSON Lines.</summary>
    Lines,

    /// <summary>One object whose members are the columns, each a list with a value for each row:
    /// <c>{"desk": ["FX", …]}</c>.</summary>
    Columns,
}

/// <summary>What a date written as a number counts, from 1970-01-01 00:00 (ADR-1007).</summary>
public enum JsonEpoch
{
    /// <summary>Seconds.</summary>
    Seconds,

    /// <summary>Milliseconds, as JavaScript's <c>Date</c> counts them.</summary>
    Milliseconds,

    /// <summary>Microseconds.</summary>
    Microseconds,

    /// <summary>Nanoseconds. A Date holds a hundred at a time, and a count between two is refused.</summary>
    Nanoseconds,
}
