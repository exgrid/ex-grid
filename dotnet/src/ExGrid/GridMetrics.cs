using ExGrid.Columns;

namespace ExGrid;

/// <summary>
/// The single resolved geometry of an instance (ADR-0028): every number the
/// virtualisation arithmetic, the overlays, the editor placement or the width
/// estimates read, resolved once — and the Geometry Tokens the DOM lays out with are
/// emitted from the same object, so arithmetic and paint cannot disagree.
///
/// <para>Precedence is per value, not all-or-nothing: an explicit parameter beats the
/// <see cref="GridDensity"/> preset, which beats the core default (Compact). The
/// preset numbers are declared, not measured — recorded so the first measurement knows
/// what it is changing.</para>
/// </summary>
public sealed record GridMetrics
{
    private GridMetrics(
        double rowHeightPx, double headerHeightPx, double fontSizePx,
        CellTextMetrics cellMetrics,
        double actionPaddingXPx, double actionBorderPx, double actionGapPx,
        double menuButtonWidthPx, double menuButtonInsetPx, double sortMarkWidthPx,
        double resizeGripWidthPx, double columnGuideWidthPx)
    {
        RowHeightPx = rowHeightPx;
        HeaderHeightPx = headerHeightPx;
        FontSizePx = fontSizePx;
        CellMetrics = cellMetrics;
        ActionPaddingXPx = actionPaddingXPx;
        ActionBorderPx = actionBorderPx;
        ActionGapPx = actionGapPx;
        MenuButtonWidthPx = menuButtonWidthPx;
        MenuButtonInsetPx = menuButtonInsetPx;
        SortMarkWidthPx = sortMarkWidthPx;
        ResizeGripWidthPx = resizeGripWidthPx;
        ColumnGuideWidthPx = columnGuideWidthPx;
    }

    /// <summary>The fixed height of every row (ADR-0013) — what the virtualisation
    /// arithmetic, the overlays and the editor box read.</summary>
    public double RowHeightPx { get; }

    /// <summary>No longer hard-wired to the row height (ADR-0028): the sticky header's
    /// cancellation holds for any header height, and a Dense body under a comfortable
    /// header is an ordinary design-system request. One tier's height under Header
    /// Groups (ADR-0032).</summary>
    public double HeaderHeightPx { get; }

    /// <summary>The Formula Bar's height (ADR-0051/0028): the header's, so the bar reads as
    /// one more band of the same frame — and like every number here it is resolved once,
    /// emitted inline, and read by the arithmetic that gives the rows what it leaves.</summary>
    public double FormulaBarHeightPx => HeaderHeightPx;

    /// <summary>The Name Box's width (ADR-0051): <c>XFD1048576</c>, the longest address a
    /// Sheet has, as the Cell Metrics estimate it with a cell's padding — as text, which
    /// never becomes <c>####</c> (<see cref="CellTextMetrics.For"/>). Emitted inline, never a
    /// stylesheet value.</summary>
    internal double NameBoxWidthPx => CellMetrics.For(ColumnType.Text).EstimatePx("XFD1048576");

    /// <summary>The fill handle's side (ADR-0050, item 5; ADR-0028): a square centred on
    /// the bottom-right corner of the Selection, a little under a third of a row. The
    /// press that grabs it is read against the same number, so the paint and the hit
    /// cannot disagree. Declared, not measured.</summary>
    internal double FillHandleSizePx => Math.Max(5, Math.Round(RowHeightPx * 0.3));

    /// <summary>States the size <see cref="CellMetrics"/>' digit width is true at.</summary>
    public double FontSizePx { get; }

    /// <summary>The measurement pair, as the pure width/overflow layer of ADR-0016
    /// reads it — <c>CellTextMetrics</c> is a projection of this object.</summary>
    public CellTextMetrics CellMetrics { get; }

    /// <summary>One action button's own horizontal padding, per side (ADR-0020).</summary>
    internal double ActionPaddingXPx { get; }

    /// <summary>One action button's border, per side.</summary>
    internal double ActionBorderPx { get; }

    /// <summary>The gap between neighbouring action buttons.</summary>
    internal double ActionGapPx { get; }

    /// <summary>A cell's horizontal padding on one side, read from
    /// <see cref="CellMetrics"/>; a cell pays it twice.</summary>
    internal double CellPaddingXPx => CellMetrics.CellHorizontalPaddingPx;

    /// <summary>The width of one digit, read from <see cref="CellMetrics"/> — the unit
    /// <c>####</c> is counted in (ADR-0016).</summary>
    public double DigitWidthPx => CellMetrics.DigitWidthPx;

    /// <summary>One action button's box beside its text: padding both sides, border
    /// both sides, and the gap to the next button — what an Auto Action Column's width
    /// is measured from (ADR-0016/0020).</summary>
    internal double ActionButtonChromePx => (ActionPaddingXPx * 2) + (ActionBorderPx * 2) + ActionGapPx;

    /// <summary>The column-menu button's own width in the header cell (ADR-0010).</summary>
    internal double MenuButtonWidthPx { get; }

    /// <summary>The gap between the menu button and the header cell's right edge.</summary>
    internal double MenuButtonInsetPx { get; }

    /// <summary>What the menu button takes off the header text's room — width plus the
    /// inset — which an Auto column's header estimate must include, or a short header
    /// stands with its label under the ▾ (ADR-0016/0028).</summary>
    internal double MenuButtonBandPx => MenuButtonWidthPx + MenuButtonInsetPx;

    /// <summary>The box the sort mark (▲ / ▼) stands in at the end of a sorted header —
    /// an em for the glyph and a gap before it. Emitted as a Geometry Token the stylesheet
    /// sizes the mark with, so the header estimate and the paint read one number, as the
    /// menu button's do (ADR-0016/0029).</summary>
    internal double SortMarkWidthPx { get; }

    /// <summary>The width of the resize grip in a header cell's right-hand edge (ADR-0016):
    /// a hit target, so a CSS pixel count, and emitted as a Geometry Token the stylesheet
    /// sizes the grip with (ADR-0027/0028; UX-1). Declared, not measured.</summary>
    internal double ResizeGripWidthPx { get; }

    /// <summary>The painted width of the line a resize drags (ADR-0016) and of the reorder
    /// drop indicator (ADR-0011). Emitted as a Geometry Token; the stylesheet draws it in
    /// whole Device Pixels — this width rounded down to the Device Pixel, never under one —
    /// as it draws a rule (ADR-0090; UX-1). Painted, never laid out. Declared, not
    /// measured.</summary>
    internal double ColumnGuideWidthPx { get; }

    /// <summary>
    /// The full cell width a header needs (ADR-0016, 2026-09-25): its label, one
    /// full-width em of slack, the menu button's band when there is one, and the sort
    /// mark's box when the column can be sorted — whether or not it is sorted now,
    /// so a header click never chops its label nor moves the columns to its right. The
    /// slack is there because a label is proportional letters no per-class charge can
    /// bound (<c>W</c> is 15.44px where <c>i</c> is 4), so the label is charged as text,
    /// its letters at the digit (<see cref="CellTextMetrics.For"/>). Auto and Size to fit
    /// both read this, so they agree on what a header needs.
    /// </summary>
    public double HeaderRequiredPx(string label, bool menuButton, bool sortable)
        => HeaderRequiredPx(label, menuButton, sortable, GridHeaderDisplay.Standard);

    /// <summary>
    /// The full cell width a header needs under <paramref name="display"/> (ADR-0500).
    /// <see cref="GridHeaderDisplay.Standard"/> is what the three-argument overload answers.
    /// A <see cref="GridHeaderDisplay.Compact"/> header is charged its label, the same em of
    /// slack, and the Header Box's room where it has a menu button or can be sorted: one box
    /// for the ▾ and for the marks, whichever it shows, so nothing a column comes to hold
    /// moves its label either.
    /// </summary>
    public double HeaderRequiredPx(string label, bool menuButton, bool sortable, GridHeaderDisplay display)
        => HeaderRequiredPx(label, menuButton, sortable, display, filtered: false);

    /// <summary>
    /// The full cell width a header needs under <paramref name="display"/> while its column is
    /// <paramref name="filtered"/> or not (ADR-0502). Not filtered, it is what the four-argument
    /// overload answers. A filtered column's header is charged a box for the funnel where it has
    /// none, and only there: the menu button's band under <see cref="GridHeaderDisplay.Standard"/>
    /// where there is no button, and the Header Box's room under
    /// <see cref="GridHeaderDisplay.Compact"/> where there is neither a button nor a Sort. A header
    /// that has the box already is charged nothing more, so there a Filter moves no column.
    /// </summary>
    public double HeaderRequiredPx(string label, bool menuButton, bool sortable, GridHeaderDisplay display, bool filtered)
    {
        ArgumentNullException.ThrowIfNull(label);
        var text = CellMetrics.For(ColumnType.Text).EstimatePx(label) + CellMetrics.FullWidthPx;
        return display switch
        {
            GridHeaderDisplay.Standard => text + (menuButton || filtered ? MenuButtonBandPx : 0) + (sortable ? SortMarkWidthPx : 0),
            GridHeaderDisplay.Compact => text + (menuButton || sortable || filtered ? HeaderBoxRoomPx : 0),
            _ => throw new ArgumentOutOfRangeException(nameof(display), display, "Unknown header display (ADR-0500)."),
        };
    }

    /// <summary>What the Header Box takes off a compact header's label, past the cell's own
    /// right padding (ADR-0500): the box stands inside that padding, so only what the menu
    /// button's band is wider than it is charged.</summary>
    internal double HeaderBoxRoomPx => Math.Max(0, MenuButtonBandPx - CellPaddingXPx);

    /// <summary>
    /// The tallest row a result of <paramref name="totalRowCount"/> rows can carry
    /// under the browser's scroll ceiling (ADR-0013/0028) — what a Consumer offering a
    /// density menu greys choices out with, instead of re-deriving the bound. The
    /// exception remains for the one who did not ask.
    /// </summary>
    public static double LargestRowHeightFor(int totalRowCount, double headerHeightPx)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(totalRowCount, 1);
        ArgumentOutOfRangeException.ThrowIfNegative(headerHeightPx);
        return (MaxScrollHeightPx - headerHeightPx) / totalRowCount;
    }

    /// <summary>
    /// The tallest true height a result may have, which the Script Core refuses past (VZ-8): the
    /// Layout Ceiling at a display scale and page zoom of 100%. Chromium clamps any layout
    /// length just under 2^25 zoomed pixels, which at scale 1 is 33,554,428 CSS px — four
    /// short of 2^25 (ADR-0053).
    /// </summary>
    private const double MaxScrollHeightPx = 33_554_428;

    /// <summary>
    /// Resolution, once, at parameter time (ADR-0028): a null means "not supplied", so
    /// the preset's value stands; a value wins over the preset. There is no way to hold
    /// two opinions. A Wrapper's cascaded <paramref name="defaults"/> sits between the
    /// two for the glyph widths (ADR-0030): explicit metrics beat it, it beats the
    /// preset's, and its widths are scaled to the preset's font size.
    /// </summary>
    public static GridMetrics Resolve(
        GridDensity density,
        double? rowHeightPx = null,
        double? headerHeightPx = null,
        CellTextMetrics? cellMetrics = null,
        GridPresentationDefaults? defaults = null)
    {
        // The preset table (ADR-0028), with the character-class widths of ADR-0016: each is
        // the widest glyph of its class measured on any supported platform at the stylesheet's
        // system-ui, at every weight the grid paints regular text in (400 to 600), declared a
        // shade over. Full-width is the em: the font size. The action chrome is the
        // 6px/1px/4px ex-grid.css always used, scaled down only where the whole preset is —
        // and the menu button's 16px/6px and the sort mark's box (an em and a 6px gap) travel
        // the same way, so the header estimate and the stylesheet read one number (the
        // pairing ADR-0027/0028 dissolved). The resize grip's hit width and the width of the
        // resize guide and the drop indicator are the 5px and 2px ex-grid.css always drew, in
        // every preset (UX-1): neither is read by any arithmetic, but no pixel is only a
        // stylesheet value (ADR-0027).
        // Measured on 2026-10-01 (ticket 83, tests/GlyphWidths): system-ui on macOS (SF) and
        // DejaVu Sans, which Linux paints for system-ui and paints Bold for 600 and 700. At
        // 14px: % 14.031 (DejaVu, 600), a digit 9.75, ( 6.406, and the other class's widest,
        // W and ₩, 15.453 (DejaVu Bold). The first declarations (14.028 / 9.742 / 6.398) were
        // run averages: a glyph alone is laid out to the next 1/64px, so a one-digit value
        // painted 0.008px past its estimate. Excel's 12px set is measured at 12px, not
        // scaled — % 12.031, a digit 8.359, ( 5.484, W 13.25 — because SF is optically
        // sized: its 12px % is 12.438 at 700 where the 14px one scales to 12.308.
        // The bold widths (ADR-0050, item 15) are the same measurement at weight 700: SF's %
        // is the widest wide glyph (14.359; 12.438 at 12px), and DejaVu Sans Bold the rest.
        // Letters and currency signs DejaVu Sans draws are charged their own widths from the
        // generated tables (DefaultGlyphWidths, at 14px and 12px), so the other class's 15.46 is
        // only the fallback for a glyph no table holds.
        var (row, header, font, wide, digit, narrow, other, padding, actionPad, actionBorder, actionGap, menuWidth, menuInset, sortMark)
            = density switch
        {
            GridDensity.Comfortable => (40d, 40d, 14d, 14.04, 9.75, 6.41, 15.46, 12d, 6d, 1d, 4d, 16d, 6d, 20d),
            GridDensity.Standard => (32d, 32d, 14d, 14.04, 9.75, 6.41, 15.46, 8d, 6d, 1d, 4d, 16d, 6d, 20d),
            GridDensity.Compact => (28d, 28d, 14d, 14.04, 9.75, 6.41, 15.46, 8d, 6d, 1d, 4d, 16d, 6d, 20d),
            GridDensity.Excel => (20d, 20d, 12d, 12.04, 8.36, 5.49, 13.26, 4d, 4d, 1d, 2d, 14d, 4d, 16d),
            _ => throw new ArgumentOutOfRangeException(nameof(density), density, "Unknown density preset."),
        };
        var (boldWide, boldDigit, boldNarrow, boldOther) = density == GridDensity.Excel
            ? (12.44, 8.36, 5.49, 13.26)
            : (14.36, 9.75, 6.41, 15.46);

        var resolvedRow = rowHeightPx ?? row;
        // An explicit RowHeight moves the header with it unless the header was set
        // itself: HeaderHeight = RowHeight is the default relationship an untouched
        // grid always had, and RowHeight="22" alone should not open a 28px header gap.
        var resolvedHeader = headerHeightPx ?? rowHeightPx ?? header;
        if (!double.IsFinite(resolvedRow) || resolvedRow <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(rowHeightPx), resolvedRow,
                "RowHeight is a finite, positive number of pixels (ADR-0013).");
        }
        if (!double.IsFinite(resolvedHeader) || resolvedHeader <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(headerHeightPx), resolvedHeader,
                "HeaderHeight is a finite, positive number of pixels (ADR-0028).");
        }

        return new GridMetrics(
            resolvedRow,
            resolvedHeader,
            font,
            // A full-width character is an em whatever the family, and the em is the font
            // size this grid emits, so explicit metrics too are charged at least that for
            // it — the uniform and three-class forms cannot know it (ADR-0016).
            (cellMetrics ?? defaults?.CellMetricsAt(font, padding)
                ?? new CellTextMetrics(wide, digit, narrow, font, padding, boldWide, boldDigit, boldNarrow, other, boldOther)
                    .WithGlyphWidths(density == GridDensity.Excel ? DefaultGlyphWidths.At12 : DefaultGlyphWidths.At14, font))
                .WithFullWidthAtLeast(font),
            actionPad, actionBorder, actionGap,
            menuWidth, menuInset, sortMark,
            resizeGripWidthPx: 5, columnGuideWidthPx: 2);
    }
}
