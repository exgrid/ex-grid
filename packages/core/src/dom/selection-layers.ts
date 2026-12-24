// What the selection layers hold (ADR-0008, ADR-0206), as the C# core's markup composes them: the pinned
// shade layer, emitted only while it holds a pinned band or tint — the hover band, the Focus band, then each
// tint; the pinned selection layer, each range's box, then the Focus, then the Copied Range's dashes; and the
// scrollable layer, the hover band, the Focus band, every tint, then every box, then the Focus, then the
// dashes, and the fill handle and a fill drag's target outline (ADR-0050, item 5); then, in both, the Reference
// Outlines of the open edit's text and the columns a Consumer asks to be outlined (ADR-0057). No row learns the
// Selection: it is painted over them, so every row still skips its paint when the Selection moves (ADR-0003).

import type { ColumnBand, ColumnGeometry } from '../columns/column-geometry';
import {
    box, buttonBesideCell, copied as copiedStyle, focusStyle, handle as handleStyle, part, reaches, gripResizes, referenceGrips, referenceSquareMarginPx,
    selectionActions as selectionActionsStyle, selectionHandle as selectionHandleStyle, tint,
    tinted, whole, type OutlineCover, type ReadableEdge, type ReferenceGripKind,
} from '../paint/selection-styles';
import type { ReferenceColour } from '../cells/reference-colouring';
import { defined } from '../must';
import type { OutlinedRange } from './reference-outlines';
import type { FillHandleCorner } from '../selection/fill-rules';
import type { SelectionHandleCorner } from '../selection/selection-handle';
import type { GridCellButton } from './cell-paint';
import type { CellPosition } from '../selection/cell';
import { selectionRange, type SelectionRange } from '../selection/range';
import type { Selection } from '../selection/selection';
import type { RowPlacement } from '../viewport/row-heights';
import type { RowRange } from '../viewport/row-range';

/** One rectangle of a layer: its classes and its inline style, and for a Reference Outline's grip (ADR-0480) which
 * outline and which grip it is, and where its box stands in the layer, so a press on it is read without the layout;
 * the Selection Handle's box likewise (ADR-0700). */
export interface LayerPiece {
    readonly className: string;
    readonly style: string;
    readonly grip?: LayerGrip | undefined;
    readonly selectionHandle?: { readonly leftPx: number; readonly topPx: number } | undefined;
    /** The Selection's actions button (ADR-0700 section 14), which a tap on opens the Context Menu. */
    readonly selectionActions?: true | undefined;
    /** The Cell Button beside the Focus (ADR-0774), as its cell declares it. */
    readonly cellButton?: GridCellButton | undefined;
}

/** A grip as its layer drew it (ADR-0480): the outline's place among the open edit's outlines, its kind, and the
 * top-left of its box in the layer's coordinates. */
export interface LayerGrip {
    readonly outline: number;
    readonly kind: ReferenceGripKind;
    readonly leftPx: number;
    readonly topPx: number;
}

/** The three layers' rectangles; `shade` is undefined when the pinned shade layer holds nothing. */
export interface SelectionLayers {
    readonly shade: readonly LayerPiece[] | undefined;
    readonly pinned: readonly LayerPiece[];
    readonly scrollable: readonly LayerPiece[];
}

// The bands the two layers held with the Pinned Columns paint (ADR-0857): the leading block always, so a pinned
// layer with nothing pinned is asked and answers nothing as it did, and the trailing block only while there is one.
const leadingAlone: readonly ColumnBand[] = Object.freeze(['leading']);
const bothBlocks: readonly ColumnBand[] = Object.freeze(['leading', 'trailing']);
const heldBands = (columns: ColumnGeometry): readonly ColumnBand[] => (columns.pinnedTrailingCount > 0 ? bothBlocks : leadingAlone);

const pieceOf = (className: string, style: string | undefined): readonly LayerPiece[] =>
    (style === undefined ? [] : [{ className, style }]);

// The Selection Handle's box in one layer, or nothing (ADR-0700).
function selectionHandlePieces(fill: FillPaint, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand): readonly LayerPiece[] {
    const shown = fill.selectionHandle;
    const drawn = shown === undefined ? undefined
        : selectionHandleStyle(shown.range, shown.corner, columns, placement, painted, shown.grabPx, shown.dotPx, band, shown.readable);
    return drawn === undefined ? [] : [{ className: 'ex-selection-handle', style: drawn.style, selectionHandle: { leftPx: drawn.leftPx, topPx: drawn.topPx } }];
}

// The Selection's actions button in one layer, or nothing (ADR-0700 section 14).
function selectionActionsPieces(fill: FillPaint, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand): readonly LayerPiece[] {
    const shown = fill.selectionActions;
    const drawn = shown === undefined ? undefined
        : selectionActionsStyle(shown.range, shown.corner, columns, placement, painted, shown.grabPx, band, shown.readable);
    return drawn === undefined ? [] : [{ className: 'ex-selection-actions', style: drawn.style, selectionActions: true }];
}

const nothing: SelectionLayers = Object.freeze({ shade: undefined, pinned: Object.freeze([]), scrollable: Object.freeze([]) });

/** The bands painted beneath the Selection (ADR-0008, ADR-0029): the row under the pointer, whether the
 * Focus's row and the Focus's column are banded, and the grid's row count, the column band's height. */
export interface Bands {
    readonly hoverRow: number | undefined;
    readonly focusRow: boolean;
    readonly focusColumn: boolean;
    readonly rowCount: number;
}

const noBands: Bands = Object.freeze({ hoverRow: undefined, focusRow: false, focusColumn: false, rowCount: 0 });

/** The fill handle where it is painted, and a running fill drag's outline, the source and what it has reached
 * as one rectangle (ADR-0050, item 5). */
export interface FillPaint {
    readonly outline: SelectionRange | undefined;
    readonly handle: {
        readonly range: SelectionRange;
        readonly corner: FillHandleCorner;
        readonly sizePx: number;
        readonly readable: ReadableEdge;
    } | undefined;
    /** The Selection Handle, painted in place of the fill handle while touch is the presentation (ADR-0045 Q9). */
    readonly selectionHandle?: {
        readonly range: SelectionRange;
        readonly corner: SelectionHandleCorner;
        readonly grabPx: number;
        readonly dotPx: number;
        readonly readable: ReadableEdge;
    } | undefined;
    /** The Selection's actions button, beside the Selection Handle where nothing else is under way (ADR-0700 section 14). */
    readonly selectionActions?: {
        readonly range: SelectionRange;
        readonly corner: SelectionHandleCorner;
        readonly grabPx: number;
        readonly readable: ReadableEdge;
    } | undefined;
}

/** The Cell Button that stands beside the Focus (ADR-0774): as its cell declares it, its side, and where the readable area
 * ends in each layer's coordinates. */
export interface CellButtonPaint {
    readonly declared: GridCellButton;
    readonly sizePx: number;
    readonly pinnedRightPx: number;
    readonly scrollableRightPx: number;
}

const noFill: FillPaint = Object.freeze({ outline: undefined, handle: undefined });

/** Point's outline (ADR-0051): the range pointed at, and its look. */
export interface PointPaint {
    readonly range: SelectionRange;
    readonly className: string;
}

/** The Reference Outlines (ADR-0057): one per range the open edit's text names, cut to the grid, in the order they
 * stand in the text, and one per column a Consumer asks for, over its body; Point's outline over them; and the
 * dashes a Consumer pointing from outside asks for, over a cell or a column's body (ADR-0058). */
export interface OutlinePaint {
    readonly references: readonly OutlinedRange[];
    readonly columns: readonly OutlinedRange[];
    readonly point: PointPaint | undefined;
    readonly pointDashes?: SelectionRange | undefined;
    readonly grips?: GripPaint | undefined;
}

/** The grips of the Reference Outlines (ADR-0480), drawn while a Reference can be dragged: the outlines that carry
 * them, by their place among the open edit's outlines, as drawn and in their colours, the grips' sizes, and the
 * left edge of what each layer leaves readable. */
export interface GripPaint {
    readonly outlines: readonly GrippedOutline[];
    readonly gripPx: number;
    readonly squarePx: number;
    readonly pinnedLeftPx: number;
    readonly scrollableLeftPx: number;
}

/** One outline that carries grips. */
export interface GrippedOutline {
    readonly outline: number;
    /** The range as drawn, cut to the grid's extent. */
    readonly range: SelectionRange;
    /** The range the Reference names, which may reach past the extent: only its own edges carry grips. */
    readonly named: SelectionRange;
    readonly colour: ReferenceColour;
}

const noOutlines: OutlinePaint = Object.freeze({ references: Object.freeze([]), columns: Object.freeze([]), point: undefined, pointDashes: undefined });

const outlineClass = ([, colour]: OutlinedRange): string => `ex-reference-outline ex-reference-${String(colour)}`;

/** The rectangles the layers hold over the painted rows `painted`, the Copied Range's `copied` among them. */
export function selectionLayers(
    selection: Selection, copied: readonly SelectionRange[], columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    cover: OutlineCover, bands: Bands = noBands, fill: FillPaint = noFill,
    outlines: OutlinePaint = noOutlines, cellButton?: CellButtonPaint,
): SelectionLayers {
    // The Copied Range's dashes (ADR-0170) come after the Focus, so they lie over the Selection's outline
    // that a copy usually shares.
    const dashes = (band: ColumnBand): readonly LayerPiece[] =>
        copied.flatMap(range => pieceOf('ex-copied-range', copiedStyle(range, columns, placement, painted, band, cover)));
    // A band is a row across every column, one rectangle per layer, beneath every tint so each range stays
    // readable over it; no row learns of it (ADR-0008, ADR-0029).
    const bandOf = (row: number): SelectionRange => ({ topRow: row, leftColumn: 0, rowCount: 1, columnCount: columns.count });
    // The fill handle and its target outline, painted last so they stand over the ranges and the dashes; the
    // handle sits in whichever layer its corner does.
    const fillPieces = (band: ColumnBand): readonly LayerPiece[] => [
        ...(fill.outline === undefined ? []
            : pieceOf('ex-fill-target', part(fill.outline, columns, placement, painted, band))),
        ...(fill.handle === undefined ? []
            : pieceOf('ex-fill-handle', handleStyle(fill.handle.range, fill.handle.corner, columns, placement, painted, fill.handle.sizePx, band, fill.handle.readable))),
        ...selectionHandlePieces(fill, columns, placement, painted, band),
        ...selectionActionsPieces(fill, columns, placement, painted, band),
    ];
    // A Reference Outline is drawn whole in each layer it reaches, as a range's box is, over the ranges; a column's
    // is cut at the boundary, as a whole-column range is. Selection or none, as a Linked Table's grid has none.
    const outlinePieces = (band: ColumnBand, withReferences: boolean): readonly LayerPiece[] => [
        ...(withReferences ? outlines.references : []).flatMap(named => pieceOf(outlineClass(named), whole(named[0], columns, placement, painted, band))),
        ...outlines.columns.flatMap(named => pieceOf(outlineClass(named),
            part(named[0], columns, placement, painted, band))),
        // Point's outline is one more rectangle over them; the Selection and the Focus beneath it do not move.
        ...(withReferences && outlines.point !== undefined ? pieceOf(outlines.point.className, part(outlines.point.range, columns, placement, painted, band)) : []),
        // What a press outside the grid wrote for is dashed, Selection or none, cut at the boundary as a column is.
        ...(outlines.pointDashes === undefined ? [] : pieceOf('ex-point-dashes', part(outlines.pointDashes, columns, placement, painted, band))),
        // The grips last, over everything a layer holds, a later outline's over an earlier's (ADR-0480).
        ...(withReferences && outlines.grips !== undefined ? gripPieces(outlines.grips, band) : []),
    ];
    const gripPieces = (grips: GripPaint, band: ColumnBand): readonly LayerPiece[] => grips.outlines.flatMap(({ outline, range, named, colour }) =>
        referenceGrips(range, columns, placement, painted, band, grips.gripPx, grips.squarePx, band === 'scrollable' ? grips.scrollableLeftPx : grips.pinnedLeftPx, named)
            .map(({ kind, leftPx, topPx, widthPx, heightPx }): LayerPiece => ({
                className: `ex-reference-grip ex-reference-grip-${kind}${gripResizes(kind) ? ' ex-reference-square' : ''} ex-reference-${String(colour)}`,
                style: `left: ${String(leftPx)}px; top: ${String(topPx)}px; width: ${String(widthPx)}px; height: ${String(heightPx)}px${
                    gripResizes(kind) ? `; border-width: ${String(referenceSquareMarginPx)}px` : ''}`,
                grip: { outline, kind, leftPx, topPx },
            })));
    const focus = selection.focus;
    // The Focus's column down every row, cut to the painted rows as every rectangle is (ADR-0053); with the
    // Focus's row banded as well it leaves that row out, so the crossing is tinted once (ADR-0008, 2026-11-03).
    const columnBandsOf = (at: CellPosition): readonly SelectionRange[] => (!bands.focusRow
        ? [selectionRange(0, at.column, bands.rowCount, 1)]
        : [
            ...(at.row > 0 ? [selectionRange(0, at.column, at.row, 1)] : []),
            ...(at.row + 1 < bands.rowCount ? [selectionRange(at.row + 1, at.column, bands.rowCount - at.row - 1, 1)] : []),
        ]);
    // With no column there is no row to band, and with no row no column.
    const rowBands = columns.count === 0 ? [] : [
        ...(bands.hoverRow === undefined ? [] : [{ className: 'ex-hover-row', range: bandOf(bands.hoverRow) }]),
        ...(bands.focusRow && focus !== undefined ? [{ className: 'ex-focus-row', range: bandOf(focus.row) }] : []),
        ...(bands.focusColumn && focus !== undefined && bands.rowCount > 0
            ? columnBandsOf(focus).map(range => ({ className: 'ex-focus-column', range })) : []),
    ];
    const bandsIn = (band: ColumnBand): readonly LayerPiece[] =>
        rowBands.flatMap(({ className, range }) => pieceOf(className, part(range, columns, placement, painted, band)));
    const held = heldBands(columns);
    const pinnedBands = held.flatMap(bandsIn);
    const scrollableBands = bandsIn('scrollable');
    const bandShade = held.some(band => rowBands.some(({ range }) => reaches(range, columns, painted, band)));
    if (focus === undefined) {
        if (rowBands.length === 0 && copied.length === 0 && outlines.columns.length === 0 && outlines.pointDashes === undefined) return nothing;
        return {
            shade: bandShade ? pinnedBands : undefined,
            pinned: held.flatMap(band => [...dashes(band), ...outlinePieces(band, false)]),
            scrollable: [...scrollableBands, ...dashes('scrollable'), ...outlinePieces('scrollable', false)],
        };
    }
    const { ranges } = selection;
    // What the Focus takes of the grid: its cell, or the Merged Cell it is on (ADR-0877).
    const taken = defined(selection.focusSpan, 'the cells the Focus of a Selection takes');
    // Over everything else in its layer, the Selection Handle's box included, so that a press on it is its own.
    const buttonPieces = (band: ColumnBand): readonly LayerPiece[] => {
        const style = cellButton === undefined ? undefined
            : buttonBesideCell(taken, columns, placement, painted, cellButton.sizePx, band, band === 'scrollable' ? cellButton.scrollableRightPx : cellButton.pinnedRightPx);
        return style === undefined ? [] : [{ className: 'ex-cell-button ex-cell-button-at-focus', style, cellButton: cellButton?.declared }];
    };
    // A single range is outlined; among several the Focus is marked instead, where no range carries an
    // outline (ADR-0008, 2026-09-29 and 2026-10-12). Decided by the Selection, not the layer.
    const rangeClass = ranges.length === 1 ? 'ex-range ex-range-single' : 'ex-range';
    const focusClass = ranges.length > 1 ? 'ex-focus ex-focus-among-ranges' : 'ex-focus';
    const shadeHolds = bandShade || held.some(band => ranges.some(range => tinted(range, taken, columns, painted, band)));
    const shade = shadeHolds
        ? [...pinnedBands, ...held.flatMap(band => ranges.flatMap(range => pieceOf('ex-range-tint', tint(range, taken, columns, placement, painted, band))))]
        : undefined;
    // One layer's rectangles over its tints, for one band of the columns.
    const over = (band: ColumnBand): readonly LayerPiece[] => [
        ...ranges.flatMap(range => pieceOf(rangeClass, box(range, taken, columns, placement, painted, band, cover))),
        ...pieceOf(focusClass, focusStyle(taken, columns, placement, painted, band, cover)),
        ...dashes(band),
        ...fillPieces(band),
        ...outlinePieces(band, true),
        ...buttonPieces(band),
    ];
    const pinned = held.flatMap(over);
    const scrollable = [
        ...scrollableBands,
        ...ranges.flatMap(range => pieceOf('ex-range-tint', tint(range, taken, columns, placement, painted, 'scrollable'))),
        ...over('scrollable'),
    ];
    return { shade, pinned, scrollable };
}
