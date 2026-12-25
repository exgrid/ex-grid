namespace ExPivot;

/// <summary>
/// A folder of the Field List (ADR-0910): a name over Pivot Fields, and over folders. It says where a field is looked for
/// and nothing of what the field is, so no layout, report or source knows of one.
/// </summary>
/// <param name="Name">What it is called; no two folders beside each other are alike.</param>
/// <param name="Fields">The names of the fields in it, in the order it lists them, after its folders. A field stands in one
/// folder; one the source does not have is passed over, and a folder with none it has is not drawn.</param>
public sealed record PivotFieldFolder(string Name, params IReadOnlyList<string> Fields)
{
    /// <summary>The folders in it, in order; none unless set. Folders stand at most five deep.</summary>
    public IReadOnlyList<PivotFieldFolder> Folders { get; init; } = [];

    /// <summary>Whether it stands open until the user closes it; closed unless set.</summary>
    public bool Open { get; init; }
}
