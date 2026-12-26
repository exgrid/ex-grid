namespace ExChart.Engine;

/// <summary>How a chart of Profiles is drawn (ADR-0949).</summary>
public enum ProfileShape
{
    /// <summary>A line a row, across a scale for each column.</summary>
    Lines,

    /// <summary>A plot for every two columns, a dot a row in each.</summary>
    Matrix,
}

/// <summary>A column of a chart of Profiles: how its values are written, and which way its scale runs (ADR-0949).</summary>
public sealed record ProfileColumn
{
    /// <summary>The Excel format code its values and its ticks are written with; as they are by default.</summary>
    public string? FormatCode { get; init; }

    /// <summary>What the column holds where it holds no quantity but one of these, in this order, such as a rating's grades: a value is then a place among them, from 0.</summary>
    public IReadOnlyList<string>? Names { get; init; }

    /// <summary>Whether its scale runs the other way, its least value at the top and at the right: for a column of which less is better.</summary>
    public bool Reversed { get; init; }
}

/// <summary>How the Profiles of a chart are drawn, and what is said of their columns (ADR-0949).</summary>
public sealed record ProfileDrawing
{
    /// <summary>The form; lines by default.</summary>
    public ProfileShape As { get; init; }

    /// <summary>What is said of each column, one for each name of the axis, in their order; nothing by default.</summary>
    public IReadOnlyList<ProfileColumn> Columns { get; init; } = [];
}

/// <summary>A row of a Profile series: a value for each name of the chart's axis (ADR-0949).</summary>
/// <param name="Values">Its values, one for each column in the axis' order; null where it has none.</param>
/// <param name="Name">What it is called in the tooltip and the files; its Row Key, or its place among the rows, by default.</param>
/// <param name="Row">Its Row Key, which a click and a selection carry; null for a row known by its place alone.</param>
public sealed record ChartProfile(IReadOnlyList<ChartValue?> Values, string? Name = null, object? Row = null);

/// <summary>The scale a column has in a chart of Profiles (ADR-0949).</summary>
/// <param name="Name">The column's name, whole.</param>
/// <param name="From">The value at the scale's start: the left, or the foot.</param>
/// <param name="To">The value at its end, less than <paramref name="From"/> where the scale is reversed.</param>
/// <param name="Ticks">Its ticks, each a value and its label.</param>
public sealed record ProfileScale(string Name, double From, double To, EquatableList<(double Value, string Label)> Ticks)
{
    // How far along it a value stands, from 0 at its start to 1 at its end.
    internal double ShareOf(double value) => (value - From) / (To - From);
}

/// <summary>A scale as drawn: where it stands, and where its ticks do (ADR-0949).</summary>
/// <param name="Column">The column, by its place among the axis' names.</param>
/// <param name="Lies">Whether it lies along the foot of the matrix; it stands up otherwise.</param>
/// <param name="At">Where it stands across, or down where it lies, in CSS pixels.</param>
/// <param name="Start">Where its first value is along it.</param>
/// <param name="End">Where its last value is.</param>
/// <param name="Ticks">Its ticks: each a value, where it is along the scale, and its label, or null where that would touch another.</param>
public sealed record PlacedScale(int Column, bool Lies, double At, double Start, double End, EquatableList<(double Value, double At, string? Label)> Ticks);

/// <summary>A column's name as written: over its scale, or in the matrix' diagonal (ADR-0949).</summary>
/// <param name="Lines">Its lines.</param>
/// <param name="X">The middle of each of them across, in CSS pixels.</param>
/// <param name="Y">The middle of the first of them down.</param>
public sealed record ProfileTitle(EquatableList<string> Lines, double X, double Y);

/// <summary>A row drawn as a line across the scales, or several that lie on the same pixels (ADR-0949).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="Point">The row's place among the series' own.</param>
/// <param name="Count">How many rows the line stands for.</param>
/// <param name="Band">The band of its colour's scale, or null for the series' own colour, and for a row that has no value to colour it by.</param>
/// <param name="Uncoloured">Whether its series takes its colour from a column and this row has no value there.</param>
/// <param name="Heights">Its height at each scale, or null where it has no value.</param>
public sealed record PlacedProfile(string SeriesId, int Point, int Count, int? Band, bool Uncoloured, EquatableList<double?> Heights);

/// <summary>What the colours of a series' rows run over: the values of every series coloured by the same column (ADR-0949).</summary>
/// <param name="SeriesId">The series.</param>
/// <param name="From">The value the lowest band begins at.</param>
/// <param name="To">The value the highest band ends at.</param>
public sealed record ProfileColours(string SeriesId, double From, double To);

/// <summary>A chart of Profiles, laid out (ADR-0949).</summary>
/// <param name="As">The form.</param>
/// <param name="Scales">The columns' scales, in the order of the axis' names.</param>
/// <param name="Placed">The scales as drawn: one a column as lines; as a matrix, those that stand at its left and then those that lie at its foot. None where they do not fit.</param>
/// <param name="Titles">The columns' names.</param>
/// <param name="Colours">What the colours of each series coloured from a column run over.</param>
/// <param name="Lines">The rows as lines, in drawing order; none in a matrix, whose rows are its panels' markers.</param>
/// <param name="Pairs">The columns each panel of a matrix reads: across, and up. None for lines.</param>
public sealed record PlacedProfiles(ProfileShape As, EquatableList<ProfileScale> Scales, EquatableList<PlacedScale> Placed, EquatableList<ProfileTitle> Titles, EquatableList<ProfileColours> Colours,
    EquatableList<PlacedProfile> Lines, EquatableList<(int Across, int Up)> Pairs);
