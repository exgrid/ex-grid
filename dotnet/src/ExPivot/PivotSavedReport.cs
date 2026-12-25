using ExPivot.Engine;

namespace ExPivot;

/// <summary>
/// A Pivot Layout under a name (ADR-0887): one line of the list the Pivot Toolbar's Reports ▾ shows. The list is the
/// application's to keep; <see cref="PivotLayoutJson"/> writes a layout as text for wherever that is.
/// </summary>
/// <param name="Name">The name the list shows; not blank, and no two of a list are alike.</param>
/// <param name="Layout">What the report shows once opened.</param>
public sealed record PivotSavedReport(string Name, PivotLayout Layout);
