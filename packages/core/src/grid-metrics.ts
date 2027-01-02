import { CellTextMetrics } from './columns/cell-text-metrics';
import { defaultGlyphWidthsAt } from './columns/default-glyph-widths';
import { checkedFontFamily } from './columns/measured-font';
import type { GridPresentationDefaults } from './grid-presentation-defaults';
import { unreachable } from './must';
import { roundHalfToEven } from '../../shared/src/rounding';
import { ViewportGeometry } from './viewport/viewport-geometry';

/**
 * A named preset resolving into a complete Grid Metrics, so its numbers are consistent with each
 * other (ADR-0028). `compact` is the default, the numbers an untouched grid always had; `excel` names what
 * it reproduces, Excel's default row. No design system's density word is the grid's; a Wrapper maps its
 * own onto these (ADR-0030).
 */
export type GridDensity = 'compact' | 'comfortable' | 'standard' | 'excel';

/** What {@link GridMetrics.resolve} takes: a preset, and the values that beat it. */
export interface GridMetricsOptions {
    /** The preset every value not given comes from. */
    readonly density: GridDensity;
    /** The row height, beating the preset's; the header follows it unless given itself. */
    readonly rowHeightPx?: number;
    /** The header height, beating the preset's and the row height's. */
    readonly headerHeightPx?: number;
    /** The Cell Metrics, beating a Wrapper's defaults and the preset's. */
    readonly cellMetrics?: CellTextMetrics;
    /** A Wrapper's cascaded widths (ADR-0030), beating the preset's. */
    readonly defaults?: GridPresentationDefaults;
    /** The cell text's size, beating the preset's (ADR-0630). A size given is held to the row and the header: its
     * line, the size times 1.2, fits both or is refused. */
    readonly fontSizePx?: number;
    /** The family a grid given a `font` paints and measures, written as `--ex-font-family` (ADR-0630). */
    readonly fontFamily?: string;
    /**
     * The font's widths as the browser laid them out (ADR-0630), at {@link GridMetricsOptions.fontSizePx}: beaten by
     * explicit Cell Metrics only.
     *
     * @internal
     */
    readonly measuredFont?: { readonly key: { readonly sizePx: number }; cellMetrics(cellHorizontalPaddingPx: number): CellTextMetrics };
}

/** The line-height a cell's text is laid out at, as a multiple of its size (ADR-0013). */
const cellLineHeight = 1.2;

/**
 * How a header lays out what stands beside its label (ADR-0500). `standard` gives the column-menu button a band
 * of its own and the sort mark a box of its own, as an untouched grid always did. `compact` gives both one Header
 * Box, inside the cell's right padding and a button's width past it: the ▾ while the column has neither a Sort
 * nor a filter, and the mark of what it has while it has one. Neither word is a {@link GridDensity}: the rows'
 * height and the cells' padding are chosen apart from it.
 */
export type GridHeaderDisplay = 'standard' | 'compact';

/** What {@link GridMetrics.headerRequiredPx} takes: a label, and what stands beside it in the header. */
export interface HeaderOptions {
    /** The header's text. */
    readonly label: string;
    /** Whether the header shows the column-menu button. */
    readonly menuButton: boolean;
    /** Whether the column can be sorted, sorted now or not. */
    readonly sortable: boolean;
    /** How the header lays the two out (ADR-0500); `standard` unless given. */
    readonly display?: GridHeaderDisplay;
    /**
     * Whether the Filter holds a spec for the column now; false unless given. It is charged only where the header
     * has no box the funnel can stand in (ADR-0502): a standard header without the menu button takes the button's
     * band while it is filtered, and a compact one with neither the button nor a Sort takes its Header Box.
     */
    readonly filtered?: boolean;
}

interface Preset {
    readonly row: number;
    readonly header: number;
    readonly font: 14 | 12;
    readonly wide: number;
    readonly digit: number;
    readonly narrow: number;
    readonly other: number;
    readonly padding: number;
    readonly actionPad: number;
    readonly actionBorder: number;
    readonly actionGap: number;
    readonly menuWidth: number;
    readonly menuInset: number;
    readonly sortMark: number;
    readonly groupToggle: number;
    readonly boldWide: number;
    readonly boldDigit: number;
    readonly boldNarrow: number;
    readonly boldOther: number;
}

// The preset table (ADR-0028), with the character-class widths of ADR-0016: each the widest glyph of its
// class measured on any supported platform at the stylesheet's system-ui, at every weight the grid paints
// regular text in (400 to 600), declared a shade over; the bold ones the same at 700. Measured on
// 2026-10-01 (ticket 83, tests/GlyphWidths); Excel's 12px set is measured at 12px, not scaled, because SF
// is optically sized. The C# core's GridMetrics.Resolve holds the same table and says each number's origin.
const fourteen = { font: 14, wide: 14.04, digit: 9.75, narrow: 6.41, other: 15.46, boldWide: 14.36, boldDigit: 9.75, boldNarrow: 6.41, boldOther: 15.46 } as const;
const chrome = { actionPad: 6, actionBorder: 1, actionGap: 4, menuWidth: 16, menuInset: 6, sortMark: 20, groupToggle: 20 } as const;

const densities: ReadonlySet<string> = new Set<GridDensity>(['compact', 'comfortable', 'standard', 'excel']);
/** `display` as a Header Display, `'standard'` where none is given: anything else is refused by name (ADR-0500). */
export function checkedHeaderDisplay(display: unknown): GridHeaderDisplay {
    if (display === undefined || display === 'standard') return 'standard';
    if (display === 'compact') return 'compact';
    throw new RangeError(`A header display is 'standard' or 'compact', not ${JSON.stringify(display)} (ADR-0500).`);
}

function presetOf(density: GridDensity): Preset {
    switch (density) {
        case 'comfortable': return { row: 40, header: 40, padding: 12, ...fourteen, ...chrome };
        case 'standard': return { row: 32, header: 32, padding: 8, ...fourteen, ...chrome };
        case 'compact': return { row: 28, header: 28, padding: 8, ...fourteen, ...chrome };
        case 'excel': return {
            row: 20, header: 20, font: 12, wide: 12.04, digit: 8.36, narrow: 5.49, other: 13.26, padding: 4,
            actionPad: 4, actionBorder: 1, actionGap: 2, menuWidth: 14, menuInset: 4, sortMark: 16, groupToggle: 16,
            boldWide: 12.44, boldDigit: 8.36, boldNarrow: 5.49, boldOther: 13.26,
        };
        default: return unreachable(density);
    }
}

/**
 * The single resolved geometry of an instance (ADR-0028): every number the virtualisation arithmetic, the
 * overlays, the editor placement or the width estimates read, resolved once, and the Geometry Tokens the
 * DOM lays out with are emitted from the same object, so arithmetic and paint cannot disagree.
 *
 * Precedence is per value: an explicit value beats the {@link GridDensity} preset, which beats the core
 * default. The preset numbers are declared, not measured.
 */
export class GridMetrics {
    /** The fixed height of every row (ADR-0013). */
    readonly rowHeightPx: number;
    /** One header tier's height, no longer tied to the row height (ADR-0028, ADR-0032). */
    readonly headerHeightPx: number;
    /** The size {@link GridMetrics.cellMetrics}' widths are true at. */
    readonly fontSizePx: number;
    /** The family written on the root as `--ex-font-family`, where a grid was given a `font` (ADR-0630); `undefined`
     * leaves the stylesheet's, or its Wrapper's. */
    readonly fontFamily: string | undefined;
    /** The widths the width and overflow estimates read (ADR-0016). */
    readonly cellMetrics: CellTextMetrics;
    /** One action button's own horizontal padding, per side (ADR-0020). */
    readonly actionPaddingXPx: number;
    /** One action button's border, per side. */
    readonly actionBorderPx: number;
    /** The gap between neighbouring action buttons. */
    readonly actionGapPx: number;
    /** The column-menu button's own width in the header cell (ADR-0010). */
    readonly menuButtonWidthPx: number;
    /** The gap between the menu button and the header cell's right edge. */
    readonly menuButtonInsetPx: number;
    /** The box the sort mark stands in at the end of a sorted header: an em and a gap (ADR-0016/0029). */
    readonly sortMarkWidthPx: number;
    /** A Header Group's toggle's box at the rectangle's left, which the label's room is the rectangle less (ADR-0400
     * section 7). As tall as the tier. */
    readonly headerGroupToggleWidthPx: number;
    /** The resize grip's hit width in a header cell's right edge (ADR-0016; UX-1). */
    readonly resizeGripWidthPx: number;
    /** The painted width of the resize line and the reorder drop indicator (ADR-0016, ADR-0011; UX-1). */
    readonly columnGuideWidthPx: number;

    private constructor(preset: Preset, rowHeightPx: number, headerHeightPx: number, font: { readonly sizePx: number; readonly family: string | undefined },
        cellMetrics: CellTextMetrics) {
        this.rowHeightPx = rowHeightPx;
        this.headerHeightPx = headerHeightPx;
        this.fontSizePx = font.sizePx;
        this.fontFamily = font.family;
        this.cellMetrics = cellMetrics;
        this.actionPaddingXPx = preset.actionPad;
        this.actionBorderPx = preset.actionBorder;
        this.actionGapPx = preset.actionGap;
        this.menuButtonWidthPx = preset.menuWidth;
        this.menuButtonInsetPx = preset.menuInset;
        this.sortMarkWidthPx = preset.sortMark;
        this.headerGroupToggleWidthPx = preset.groupToggle;
        // Neither is read by any arithmetic, but no pixel is only a stylesheet value (ADR-0027).
        this.resizeGripWidthPx = 5;
        this.columnGuideWidthPx = 2;
    }

    /**
     * Resolution, once (ADR-0028): a value not given leaves the preset's in place, and a value given wins.
     * An explicit row height moves the header with it unless the header is given too: an untouched grid's
     * header always matched its rows. A Wrapper's defaults sit between the two for the widths (ADR-0030).
     */
    static resolve(options: GridMetricsOptions): GridMetrics {
        // An untyped caller's unknown density is its argument refused, as C#'s ArgumentOutOfRangeException
        // says, not the switch's defect.
        if (!densities.has(options.density)) {
            throw new RangeError(`Unknown density preset '${options.density}' (ADR-0028).`);
        }
        const preset = presetOf(options.density);
        const rowHeightPx = options.rowHeightPx ?? preset.row;
        const headerHeightPx = options.headerHeightPx ?? options.rowHeightPx ?? preset.header;
        if (!Number.isFinite(rowHeightPx) || rowHeightPx <= 0) {
            throw new RangeError(`RowHeight is a finite, positive number of pixels (ADR-0013). (rowHeightPx: ${rowHeightPx})`);
        }
        if (!Number.isFinite(headerHeightPx) || headerHeightPx <= 0) {
            throw new RangeError(`HeaderHeight is a finite, positive number of pixels (ADR-0028). (headerHeightPx: ${headerHeightPx})`);
        }
        const { measuredFont } = options;
        if (measuredFont !== undefined && options.fontSizePx !== measuredFont.key.sizePx) {
            throw new Error(`Internal: a font measured at ${String(measuredFont.key.sizePx)}px for a grid resolving ${String(options.fontSizePx)}px.`);
        }
        const font = options.fontSizePx ?? preset.font;
        if (options.fontSizePx !== undefined) {
            if (!Number.isFinite(font) || font <= 0) {
                throw new RangeError(`A font size is a finite, positive number of pixels (ADR-0630). (fontSizePx: ${String(font)})`);
            }
            const line = font * cellLineHeight;
            if (line > rowHeightPx || line > headerHeightPx) {
                throw new RangeError(`Text of ${String(font)}px is laid out ${String(line)}px tall, taller than the ${line > rowHeightPx ? `row (${String(rowHeightPx)}px)` : `header (${String(headerHeightPx)}px)`}: `
                    + 'give a taller row and header, or a smaller font (ADR-0630).');
            }
        }
        // The offline widths hold at the preset's size, which is all they were recorded for: another size is the
        // browser's to measure, as a grid given a `font` has it do, or the Consumer's to state (ADR-0630).
        if (font !== preset.font && options.cellMetrics === undefined && measuredFont === undefined) {
            throw new RangeError(`A font of ${String(font)}px has no widths: the recorded ones hold at the preset's ${String(preset.font)}px. `
                + 'Give the grid a `font`, which the browser measures, or `cellMetrics` measured at that size (ADR-0630).');
        }
        if (options.fontFamily !== undefined) checkedFontFamily(options.fontFamily, 'fontFamily');
        const scale = font / preset.font;
        const metrics = options.cellMetrics
            ?? measuredFont?.cellMetrics(preset.padding)
            ?? options.defaults?.cellMetricsAt(font, preset.padding)
            ?? new CellTextMetrics({
                wideWidthPx: preset.wide * scale, digitWidthPx: preset.digit * scale, narrowWidthPx: preset.narrow * scale, fullWidthPx: font,
                cellHorizontalPaddingPx: preset.padding,
                boldWideWidthPx: preset.boldWide * scale, boldDigitWidthPx: preset.boldDigit * scale, boldNarrowWidthPx: preset.boldNarrow * scale,
                otherWidthPx: preset.other * scale, boldOtherWidthPx: preset.boldOther * scale,
            }).withGlyphWidths(defaultGlyphWidthsAt(preset.font), font);
        // A full-width character is an em whatever the family, and the em is the font size this grid
        // emits, so explicit metrics too are charged at least that for it (ADR-0016).
        return new GridMetrics(preset, rowHeightPx, headerHeightPx, { sizePx: font, family: options.fontFamily }, metrics.withFullWidthAtLeast(font));
    }

    /** The size the cells paint at under `density`, where nothing gives one (ADR-0028, ADR-0630). @internal */
    static presetFontSizePx(density: GridDensity): number {
        if (!densities.has(density)) throw new RangeError(`Unknown density preset '${density}' (ADR-0028).`);
        return presetOf(density).font;
    }

    /**
     * The tallest row a result of `totalRowCount` rows can carry under the browser's scroll ceiling
     * (ADR-0013/0028): what a Consumer offering a density menu greys choices out with.
     */
    static largestRowHeightFor(totalRowCount: number, headerHeightPx: number): number {
        if (!Number.isSafeInteger(totalRowCount) || totalRowCount < 1) {
            throw new RangeError(`A row count is a whole number of at least 1. (totalRowCount: ${totalRowCount})`);
        }
        if (!(headerHeightPx >= 0)) {
            throw new RangeError(`A header height is not negative. (headerHeightPx: ${headerHeightPx})`);
        }
        return (ViewportGeometry.maxScrollHeightPx - headerHeightPx) / totalRowCount;
    }

    /**
     * Whether `other` resolves to the same numbers, as C#'s record equality says: a push that resolves the
     * same metrics again is no change, and keeps every Auto width it carries (ADR-0016, ADR-0028).
     */
    equals(other: GridMetrics): boolean {
        return other === this || (other instanceof GridMetrics
            && this.rowHeightPx === other.rowHeightPx
            && this.headerHeightPx === other.headerHeightPx
            && this.fontSizePx === other.fontSizePx
            && this.fontFamily === other.fontFamily
            && this.cellMetrics.equals(other.cellMetrics)
            && this.actionPaddingXPx === other.actionPaddingXPx
            && this.actionBorderPx === other.actionBorderPx
            && this.actionGapPx === other.actionGapPx
            && this.menuButtonWidthPx === other.menuButtonWidthPx
            && this.menuButtonInsetPx === other.menuButtonInsetPx
            && this.sortMarkWidthPx === other.sortMarkWidthPx
            && this.headerGroupToggleWidthPx === other.headerGroupToggleWidthPx
            && this.resizeGripWidthPx === other.resizeGripWidthPx
            && this.columnGuideWidthPx === other.columnGuideWidthPx);
    }

    /** The Formula Bar's height: the header's, so the bar reads as one more band of the frame (ADR-0051). */
    get formulaBarHeightPx(): number {
        return this.headerHeightPx;
    }

    /** The Name Box's width (ADR-0051): `XFD1048576`, the longest address a Sheet has, estimated as text. */
    get nameBoxWidthPx(): number {
        return this.cellMetrics.for('text').estimatePx('XFD1048576');
    }

    /** The fill handle's side (ADR-0050, item 5): a little under a third of a row, and at least 5px. */
    get fillHandleSizePx(): number {
        return Math.max(5, roundHalfToEven(this.rowHeightPx * 0.3));
    }

    /** The side of a Reference Outline's corner square (ADR-0480): 5px, as Excel draws it, in the Reference's colour
     * with a 1px margin of the ground, centred on the outline's corner. */
    get referenceHandleSizePx(): number {
        return 5;
    }

    /** How wide the strip along a Reference Outline's line is that a press grabs it by (ADR-0480): 5px, centred on
     * the line, wider than the line so that it can be pressed. */
    get referenceGripPx(): number {
        return 5;
    }

    /** A cell's horizontal padding on one side; a cell pays it twice. */
    get cellPaddingXPx(): number {
        return this.cellMetrics.cellHorizontalPaddingPx;
    }

    /** The width of one digit: the unit `####` is counted in (ADR-0016). */
    get digitWidthPx(): number {
        return this.cellMetrics.digitWidthPx;
    }

    /** One action button's box beside its text: padding and border both sides, and the gap to the next
     * (ADR-0016/0020). */
    get actionButtonChromePx(): number {
        return (this.actionPaddingXPx * 2) + (this.actionBorderPx * 2) + this.actionGapPx;
    }

    /** What the menu button takes off the header text's room: its width and inset (ADR-0016/0028). */
    get menuButtonBandPx(): number {
        return this.menuButtonWidthPx + this.menuButtonInsetPx;
    }

    /** How wide and tall a Cell Icon is (ADR-0771): as tall as the text's line, 16px at the comfortable density's 14px font, and
     * never taller than its row less a Device Pixel or two at each edge. */
    get cellIconSizePx(): number {
        return Math.max(0, Math.min(Math.round(this.fontSizePx * 8 / 7), this.rowHeightPx - 4));
    }

    /** What a Cell Icon takes off its cell's text (ADR-0771): its size and half the cell's padding between the two. */
    get cellIconRoomPx(): number {
        return this.cellIconSizePx + (this.cellPaddingXPx / 2);
    }

    /**
     * What the Header Box takes off a compact header's label, past the cell's own right padding (ADR-0500): the
     * box stands inside that padding, so only what the menu button's band is wider than it is charged.
     */
    get headerBoxRoomPx(): number {
        return Math.max(0, this.menuButtonBandPx - this.cellPaddingXPx);
    }

    /**
     * The full cell width a header needs (ADR-0016, 2026-09-25): its label charged as text, one full-width
     * em of slack (a label is proportional letters no per-class charge can bound), the menu button's band
     * when there is one, and the sort mark's box when the column can be sorted, sorted now or not, so a
     * header click never chops its label nor moves the columns to its right.
     *
     * A `compact` header (ADR-0500) is charged its label, the same em of slack, and the Header Box's room where
     * the header has a menu button or can be sorted: one box for the ▾ and for the marks, whichever it shows, so
     * nothing a column comes to hold moves its label either.
     *
     * A header that has no box for a Filter's funnel is charged one while its column is `filtered`, and only then
     * (ADR-0502): the menu button's band under `standard` where there is no button, and the Header Box under
     * `compact` where there is neither a button nor a Sort. A header that has the box already is charged nothing
     * more, so there a Filter moves no column.
     */
    headerRequiredPx(header: HeaderOptions): number {
        const display = checkedHeaderDisplay(header.display);
        const filtered = header.filtered === true;
        const label = this.cellMetrics.for('text').estimatePx(header.label) + this.cellMetrics.fullWidthPx;
        if (display === 'compact') return label + (header.menuButton || header.sortable || filtered ? this.headerBoxRoomPx : 0);
        return label
            + (header.menuButton || filtered ? this.menuButtonBandPx : 0)
            + (header.sortable ? this.sortMarkWidthPx : 0);
    }
}
