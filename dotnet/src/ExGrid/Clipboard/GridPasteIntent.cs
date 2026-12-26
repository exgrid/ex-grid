using ExGrid.Selection;

namespace ExGrid.Clipboard;

/// <summary>
/// The one Edit Intent a paste raises (ADR-0007/0014): the approved plan, the source
/// block's values, and the Row Sequence Version the target selection was made under.
/// One notification carrying all cells, never one per cell — a bulk paste is one
/// intent, so one Ctrl+Z (ADR-0007).
///
/// <para>Positional, like the selection: the Consumer resolves "rows N–M of the
/// current order, this column" itself, and rows that are off screen or not yet fetched
/// are included — that is intended (ADR-0014). A version that no longer matches the
/// Consumer's own means the order moved under the intent, and it must be discarded
/// rather than applied to different rows (ADR-0011).</para>
///
/// <para>After a spilled paste the Consumer accepts, the block is the Selection; a Consumer
/// that will not write it calls <see cref="Refuse"/> before its handler completes, and the
/// Selection stays where it was, as in Excel (ADR-0050, item 3).</para>
/// </summary>
public sealed class GridPasteIntent
{
    internal GridPasteIntent(
        PastePlan plan, IReadOnlyList<IReadOnlyList<string>> values, int rowSequenceVersion,
        IReadOnlyList<IReadOnlyList<PasteFieldOrigin>> origins, SelectionRange? fillSource = null,
        CellPosition? enteredAt = null, IReadOnlyList<IReadOnlyList<string?>>? marks = null)
    {
        Plan = plan;
        _marks = marks;
        Values = values;
        RowSequenceVersion = rowSequenceVersion;
        Origins = origins;
        FillSource = fillSource;
        EnteredAt = enteredAt;
    }

    /// <summary>The approved plan: the target ranges, and how the source block tiles
    /// onto them (ADR-0014).</summary>
    public PastePlan Plan { get; }

    /// <summary>The source block, <c>Plan.Source.Rows</c> × <c>Plan.Source.Columns</c>.
    /// Raw strings — Excel's HTML flavour supplies full precision where it was on the
    /// clipboard (ADR-0005); the Consumer parses per its own column types.</summary>
    public IReadOnlyList<IReadOnlyList<string>> Values { get; }

    /// <summary>Where each field of <see cref="Values"/> came from, at the same position
    /// (ADR-0050, item 10): <see cref="PasteFieldOrigin.Invariant"/> for Excel's <c>x:num</c>
    /// and ExGrid's own unformatted HTML, read under the invariant culture;
    /// <see cref="PasteFieldOrigin.ShownText"/> for everything else, read as typed. A block
    /// typed in the grid (Ctrl+Enter) is shown text throughout; a fill key's block, the raw
    /// values of the range it read, is invariant throughout.</summary>
    public IReadOnlyList<IReadOnlyList<PasteFieldOrigin>> Origins { get; }

    /// <summary>
    /// The range a fill key read <see cref="Values"/> from — Ctrl+D's top row, Ctrl+R's left
    /// column, or the row above (column to the left) of a range one cell deep (ADR-0035) — in
    /// positions of the same order as <see cref="Plan"/>. Null for a paste from the clipboard and
    /// for Ctrl+Enter's typed text, which <see cref="EnteredAt"/> names instead. A Consumer that holds more than values, such as ExSheet's
    /// Formulas, copies from this range instead of parsing <see cref="Values"/>, as Excel's fill
    /// keys do (ADR-0050, item 5, 2026-09-28).
    /// </summary>
    public SelectionRange? FillSource { get; }

    /// <summary>
    /// The cell Ctrl+Enter's typed text was entered in — the cell the editor was open on — in
    /// positions of the same order as <see cref="Plan"/>. Null for a paste from the clipboard and
    /// for a fill key. A Ctrl+Enter over a range and a clipboard paste of one field over the same
    /// range are otherwise the same intent, field for field; this is how a Consumer tells a typed
    /// Formula from a pasted one, reads the text as entered here, and shifts its relative
    /// References for every other target cell by that cell's offset from this one, as Excel does
    /// (ADR-0050, item 5, 2026-09-28).
    /// </summary>
    public CellPosition? EnteredAt { get; }

    /// <summary>The order these positions are written in (ADR-0011).</summary>
    public int RowSequenceVersion { get; }

    /// <summary>Cancelled when the user cancels the paste with Escape while the Consumer is answering it (ADR-0380
    /// section 3): nothing is pasted, and a handler that writes after the token is cancelled writes a paste the user
    /// took back.</summary>
    public CancellationToken CancellationToken { get; internal init; }

    /// <summary>Whether the Consumer refused the paste through <see cref="Refuse"/>.</summary>
    public bool IsRefused { get; private set; }

    /// <summary>
    /// The Consumer's answer that it does not write this paste (ADR-0050, item 3), the paste
    /// counterpart of <see cref="ExGrid.Selection.GridFillIntent.Refuse"/>. Called before the
    /// <c>OnPaste</c> handler completes, it leaves the Selection and the Focus where they were;
    /// a handler that completes without calling it has accepted, and a spilled block becomes
    /// the Selection. Telling the user why is the Consumer's: the grid knows only that it was
    /// refused, not the reason.
    /// </summary>
    public void Refuse() => IsRefused = true;

    /// <summary>How many cells the intent covers — the sum of the target areas, the
    /// same figure the status display shows (ADR-0014).</summary>
    public long CellCount
    {
        get
        {
            long sum = 0;
            foreach (var target in Plan.Targets)
                sum += target.CellCount;
            return sum;
        }
    }

    /// <summary>The value that lands on one target cell, through the plan's tiling.</summary>
    public string ValueFor(CellPosition target)
    {
        var source = Plan.SourceCellFor(target);
        return Values[source.Row][source.Column];
    }

    private readonly IReadOnlyList<IReadOnlyList<string?>>? _marks;

    /// <summary>
    /// The mark the value that lands on one target cell carried, through the plan's tiling: the
    /// <see cref="ClipboardData.MarkAttribute"/> of its cell in a table of the family's own HTML
    /// (<see cref="ClipboardData.InvariantMarker"/>), as written; null for a field that carried none,
    /// and for every field of another program's clipboard. The grid gives it no meaning; the Consumer
    /// that wrote it reads it.
    /// </summary>
    public string? MarkFor(CellPosition target)
    {
        if (_marks is null)
            return null;
        var source = Plan.SourceCellFor(target);
        return _marks[source.Row][source.Column];
    }

    /// <summary>Where the value that lands on one target cell came from, through the plan's
    /// tiling (ADR-0050, item 10).</summary>
    public PasteFieldOrigin OriginFor(CellPosition target)
    {
        var source = Plan.SourceCellFor(target);
        return Origins[source.Row][source.Column];
    }
}
