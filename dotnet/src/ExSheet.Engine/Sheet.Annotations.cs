namespace ExSheet.Engine;

/// <summary>The Sheet's Notes and Comment Threads (ADR-0776).</summary>
public sealed partial class Sheet
{
    private Annotations _annotations = ExSheet.Engine.Annotations.None;

    /// <summary>The Sheet's Notes and Comment Threads, by row and then by column (ADR-0776). Change them through a <see cref="SheetEdit"/>.</summary>
    public IReadOnlyList<AnnotatedCell> Annotations => _annotations.List;

    /// <summary>The Note or the Comment Thread on the cell, or <see langword="null"/> for a cell with neither (ADR-0776).</summary>
    public CellAnnotation? AnnotationAt(CellAddress address) => _annotations.At(address);

    /// <summary>Puts <paramref name="annotations"/> in place of the Sheet's: whether any was another. No Value and no Cell Format changes; a mark may.</summary>
    internal SheetChange PutAnnotations(Annotations annotations)
    {
        if (_annotations.IsSameAs(annotations)) return SheetChange.None;
        _annotations = annotations;
        return SheetChange.None.ReformattingUnnamedRows();
    }
}
