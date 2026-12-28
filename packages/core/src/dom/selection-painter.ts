// The selection layers (ADR-0008, ADR-0206): the Selection's edges and tint, the copied outline, the hover and Focus bands, a fill's
// handle, the References of an edit and the Heading Mark, painted over the rows, so that no row learns of the Selection and every row
// still skips its render. The scrolling rows have a set of layers, and so has each band of held rows (ADR-0600).

import { touchParameters } from './touch-gestures';
import { rowMarkStyles } from '../paint/heading-mark-styles';
import type { SelectionRange } from '../selection/range';
import type { FillHandleCorner } from '../selection/fill-rules';
import { selectionHandleAt, touchFillHandleAt, type SelectionHandleCorner } from '../selection/selection-handle';
import type { ReadableEdge } from '../paint/selection-styles';
import { rowRange, type RowRange } from '../viewport/row-range';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import { sameItems } from '../same-items';
import { selectionLayers, type CellButtonPaint, type FillPaint, type LayerPiece, type SelectionLayers } from './selection-layers';
import { withinExtent } from './reference-outlines';
import { writeStyle } from './own-styles';
import type { GridHost } from './grid-host';
import { rowLayersOf, type RowBand, type RowLayers } from './row-bands';
import type { Selection } from '../selection/selection';
import type { GridExtent } from '../selection/cell';
import { markedRows, wholeRowRuns } from '../selection/heading-marks';

/** What painting the Selection asks of the grid. */
export type SelectionPainterHost<Row> = Pick<GridHost<Row>,
    'bands' | 'buttons' | 'colouring' | 'columnWidths' | 'copies' | 'editor' | 'extent' | 'fillHandle' | 'hover'
    | 'kept' | 'options' | 'pager' | 'places' | 'point' | 'pointed' | 'referenceDrag' | 'referenceOutlines' | 'root'
    | 'rowHeadings' | 'scroll' | 'state' | 'textFit' | 'totalRows' | 'touch'>;

/** Where the fill handle stands: the range it fills from and the corner it is drawn at (ADR-0050, item 5). */
type FillHandleAt = { readonly range: SelectionRange; readonly corner: FillHandleCorner };

/** The rows the Heading Mark marks over the Row Headings, and the Selection and extent they were made for. */
export interface RowHeadingMarks {
    readonly selection: Selection;
    readonly extent: GridExtent;
    readonly rows: readonly RowRange[];
    readonly whole: readonly RowRange[];
}

/** Paints the Selection and what stands beside it in layers over the rows, writing nothing in a pass that moved none of it. */
export class SelectionPainter<Row> {
    readonly #grid: SelectionPainterHost<Row>;
    // The scrolling rows' layers; a band holds its own.
    readonly #own: RowLayers;
    // What the scrolling rows' layers were last painted from.
    #inputs: Readonly<Record<string, unknown>> | undefined;
    #marks: RowHeadingMarks | undefined;

    constructor(grid: SelectionPainterHost<Row>) {
        this.#grid = grid;
        this.#own = rowLayersOf(grid.root.ownerDocument);
    }

    // What the layers paint of the fill: the handle where it stands, and a running drag's outline.
    #fillPaint(handle: FillHandleAt | undefined, readable: ReadableEdge | undefined): FillPaint {
        const selectionHandle = this.selectionHandle();
        return {
            outline: this.#grid.fillHandle.outline,
            handle: handle === undefined || readable === undefined ? undefined : { ...handle, sizePx: this.#grid.options.metrics.fillHandleSizePx, readable },
            selectionHandle: selectionHandle === undefined || readable === undefined ? undefined : {
                ...selectionHandle, grabPx: touchParameters.selectionHandleGrabPx, dotPx: touchParameters.selectionHandleDotPx, readable,
            },
            // The actions button stands beside the Selection's own handle only, not a Fill's or a Reference's (ADR-0700 s14).
            selectionActions: selectionHandle === undefined || readable === undefined || this.#grid.fillHandle.preview !== undefined || this.#grid.editor.open !== undefined
                ? undefined : { ...selectionHandle, grabPx: touchParameters.selectionHandleGrabPx, readable },
        };
    }

    /** The Selection Handle where it is painted (ADR-0045 Q6/Q17, ADR-0700): while touch is the presentation, with no edit
     * open, on a Selection of one range that is not every cell. */
    selectionHandle(): { readonly range: SelectionRange; readonly corner: SelectionHandleCorner } | undefined {
        // A Fill by touch stands its handle on the preview's far corner instead (ADR-0700 section 11).
        const fill = this.#grid.fillHandle.preview;
        if (fill !== undefined) return this.#grid.editor.open === undefined ? touchFillHandleAt(fill.source, fill.outline, this.#grid.extent) : undefined;
        // While cells are chosen for a Reference, on the outline pointed, which it extends (ADR-0700 section 12).
        const edit = this.#grid.editor.open;
        if (edit?.dialog?.stage !== undefined) {
            const pointer = this.#grid.point.outline;
            return pointer === undefined || !this.#grid.point.continues(edit) ? undefined : selectionHandleAt(pointer, this.#grid.extent);
        }
        return !this.#grid.touch.handles || this.#grid.editor.open !== undefined ? undefined : selectionHandleAt(this.#grid.kept.selection, this.#grid.extent);
    }

    /** The selection layers' rectangles over the painted rows, written only when they changed. The layers
     * the Viewport holds first, in order. */
    paint(): readonly HTMLElement[] {
        const visible = this.#grid.scroll.visible;
        const geometry = this.#grid.scroll.geometry;
        // What lies above the layer at its edges (ADR-0008, 2026-10-01): the first row whose top edge is below
        // the readable area's top, and the offset that takes a column under the pinned block. Under a band of Pinned
        // Rows the edge is the band's (ADR-0600).
        const firstOpenRow = visible === undefined || geometry === undefined ? -1 : this.#firstOpenRow(visible, geometry);
        // The fill handle, and where the readable area it is held at the edge of begins (ADR-0050, item 5).
        const handle = this.#grid.fillHandle.stands();
        const readable = this.#readableAt(handle);
        // Under a band the header's Heading Mark lies a band away, so it replaces no side here (ADR-0008, D2).
        const underHeader = geometry === undefined || (geometry.leadingBandPx === 0 && this.#grid.bands.heldRows.length === 0);
        const inputs = this.#inputsNow(visible, firstOpenRow, underHeader, handle, readable);
        const was = this.#inputs;
        // A pass that moved none of them, every scroll frame along an axis the layers ignore, writes nothing.
        if (was === undefined || Object.entries(inputs).some(([name, value]) => was[name] !== value)) {
            this.#inputs = inputs;
            this.#fill(this.#own, visible === undefined || geometry === undefined
                ? { shade: undefined, pinned: [], scrollable: [] }
                : this.#pieces(visible, firstOpenRow, underHeader, handle, readable));
        }
        return this.#standing(this.#own);
    }

    // The edge the handles are held at, while one of them stands.
    #readableAt(handle: FillHandleAt | undefined): ReadableEdge | undefined {
        const { visible, geometry } = this.#grid.scroll;
        if (visible === undefined || geometry === undefined || (handle === undefined && this.selectionHandle() === undefined)) return undefined;
        return this.#grid.places.readableEdge(visible, geometry);
    }

    /** Whether an element is one of the layers painted here, which come and go without any cell being painted. */
    isLayer(node: ChildNode): boolean {
        return [this.#own, ...this.#grid.bands.all].some(({ shadeLayer, pinnedLayer, selectionLayer, rowMarkLayer }) =>
            node === shadeLayer || node === pinnedLayer || node === selectionLayer || node === rowMarkLayer);
    }

    // The first row among the scrolling ones whose top edge nothing covers (ADR-0008, 2026-10-01): below the
    // readable area's top, or with a band of leading Pinned Rows below the band, whose edge covers a top side as the
    // header's does (ADR-0600).
    #firstOpenRow(visible: RowRange, geometry: ViewportGeometry): number {
        const band = geometry.leadingBandPx + geometry.heldGroupRowsPx(this.#grid.bands.heldRows);
        if (band > 0) {
            const under = geometry.rowAtReadable(band, this.#grid.scroll.topPx);
            return under === undefined ? visible.start : under + 1;
        }
        return geometry.scrolledTopPxOf(visible.start, this.#grid.scroll.topPx) > 0.01 ? visible.start : visible.start + 1;
    }

    // The row whose hover band is painted: one the source has since taken away has none, and the next movement finds the row there now.
    get #hoverRow(): number | undefined {
        const { row } = this.#grid.hover;
        return row !== undefined && row < this.#grid.totalRows ? row : undefined;
    }

    // What the selection layers are painted from, each held, so a pass that moved none of them writes nothing.
    #inputsNow(visible: RowRange | undefined, firstOpenRow: number, underHeader: boolean, handle: FillHandleAt | undefined,
        readable: ReadableEdge | undefined): Readonly<Record<string, unknown>> {
        const button = this.#grid.buttons.besideFocus();
        return {
            selection: this.#grid.kept.selection, merged: this.#grid.state.mergedCells, copied: this.#grid.copies.outline, start: visible?.start, count: visible?.count, styles: this.#grid.columnWidths.styles,
            rowHeightPx: this.#grid.options.metrics.rowHeightPx, rowHeights: this.#grid.textFit.rowHeights(), panelHeights: this.#grid.textFit.panelHeights(), scrollLeftPx: this.#grid.scroll.leftPx, firstOpenRow, underHeader,
            handleRange: handle?.range, handleCorner: handle?.corner, handleSizePx: this.#grid.options.metrics.fillHandleSizePx,
            readableTopPx: readable?.topPx, readableLeftPx: readable?.leftPx, fillOutline: this.#grid.fillHandle.outline,
            // The Selection Handle's presentation, and an edit that takes it away (ADR-0700).
            touchHandles: this.#grid.touch.handles, editing: this.#grid.editor.open !== undefined, touchFill: this.#grid.fillHandle.preview !== undefined,
            hoverRow: this.#hoverRow,
            focusRow: this.#grid.options.highlightFocusRow,
            focusColumn: this.#grid.options.highlightFocusColumn,
            // Each held, so a pass that changed neither text nor columns finds them the same.
            colouring: this.#grid.colouring(), extentRows: this.#grid.totalRows, lastRow: this.#grid.pager.lastRow, extentColumns: this.#grid.options.columns.length,
            pointer: this.#grid.point.outline,
            outlinedColumns: this.#grid.referenceOutlines.columns(this.#grid.pointed.outlinedColumns(), this.#grid.kept.columnNames, this.#grid.totalRows),
            pointDashes: this.#grid.pointed.dashes(),
            // The grips (ADR-0480): drawn while a Reference can be dragged, held at the edges of what covers them.
            grips: this.#grid.referenceDrag.gripsShown(), pinnedWidthPx: this.#grid.columnWidths.styles.geometry.pinnedWidthPx, leadWidthPx: this.#grid.columnWidths.styles.geometry.leadWidthPx,
            // The Cell Button beside the Focus (ADR-0774): the row and what it declares; the Focus is the Selection's.
            buttonRow: button?.row, buttonLabel: button?.declared.label, buttonFiltered: button?.declared.filtered, buttonSorted: button?.declared.sorted,
            buttonSizePx: this.#grid.options.metrics.menuButtonWidthPx,
        };
    }

    // The rectangles the selection layers hold over the rows `painted`: the scrolling rows, or a band's (ADR-0600).
    // `underHeader` is whether the rows begin at the header, whose Heading Mark then replaces a covered top side.
    #pieces(painted: RowRange, firstOpenRow: number, underHeader: boolean, handle: FillHandleAt | undefined,
        readable: ReadableEdge | undefined): SelectionLayers {
        const extentRows = this.#grid.totalRows;
        const extentColumns = this.#grid.options.columns.length;
        const colouring = this.#grid.colouring();
        const copied = this.#grid.copies.outline;
        return selectionLayers(this.#grid.kept.selection, copied === undefined ? [] : copied.rectangles, this.#grid.columnWidths.styles.geometry, this.#grid.scroll.placement, painted,
            { firstOpenRow, scrollLeftPx: this.#grid.scroll.leftPx, hasHeader: underHeader, lastRow: this.#grid.pager.lastRow },
            { hoverRow: this.#hoverRow, focusRow: this.#grid.options.highlightFocusRow, focusColumn: this.#grid.options.highlightFocusColumn, rowCount: extentRows },
            this.#fillPaint(handle, readable), {
                references: colouring.outlines.flatMap(([range, colour]) => {
                    const drawn = withinExtent(range, { rowCount: extentRows, columnCount: extentColumns });
                    return drawn === undefined ? [] : [[drawn, colour] as const];
                }),
                columns: this.#grid.referenceOutlines.columns(this.#grid.pointed.outlinedColumns(), this.#grid.kept.columnNames, extentRows),
                point: this.#grid.point.paint(colouring),
                pointDashes: this.#grid.pointed.dashes(),
                grips: this.#grid.referenceDrag.gripsShown() ? this.#grid.referenceDrag.paint(colouring, extentRows, extentColumns) : undefined,
            }, this.#cellButtonPaint());
    }

    #cellButtonPaint(): CellButtonPaint | undefined {
        const button = this.#grid.buttons.besideFocus();
        if (button === undefined) return undefined;
        const { geometry } = this.#grid.columnWidths.styles;
        const { focus } = this.#grid.kept.selection;
        // The trailing Pinned Columns stand over the readable area's right end (ADR-0857).
        const readablePx = geometry.viewportWidthPx - geometry.pinnedTrailingWidthPx;
        return {
            declared: button.declared, sizePx: this.#grid.options.metrics.menuButtonWidthPx, pinnedRightPx: focus !== undefined && geometry.bandOf(focus.column) === 'trailing' ? geometry.viewportWidthPx : readablePx,
            scrollableRightPx: Math.min(Math.max(this.#grid.scroll.leftPx, 0), geometry.maxScrollLeftPx) + readablePx,
        };
    }

    // Writes a set of layers' rectangles where they changed, a grip noted with the layer it stands in (ADR-0480).
    #fill(layers: RowLayers, pieces: SelectionLayers, band?: RowRange): void {
        const signature = JSON.stringify(pieces);
        if (signature === layers.painted) return;
        layers.painted = signature;
        const fill = (layer: HTMLElement, held: readonly LayerPiece[]): void => {
            const pinned = layer !== layers.selectionLayer;
            layer.replaceChildren(...held.map(({ className, style, grip, selectionHandle, selectionActions, cellButton }) => {
                const made = cellButton === undefined ? this.#grid.root.ownerDocument.createElement('div') : this.#grid.buttons.besideFocusElement(cellButton);
                made.className = className;
                writeStyle(made, style);
                if (grip !== undefined) {
                    made.setAttribute('data-ex-grip', grip.kind);
                    this.#grid.referenceDrag.noteDrawn(made, band === undefined ? { grip, pinned } : { grip, pinned, band });
                }
                if (selectionHandle !== undefined) {
                    this.#grid.touch.noteHandle(made, band === undefined ? { ...selectionHandle, pinned } : { ...selectionHandle, pinned, band });
                }
                if (selectionActions === true) {
                    made.setAttribute('aria-hidden', 'true');
                    this.#grid.touch.noteActions(made);
                }
                return made;
            }));
        };
        if (pieces.shade !== undefined) fill(layers.shadeLayer, pieces.shade);
        fill(layers.pinnedLayer, pieces.pinned);
        fill(layers.selectionLayer, pieces.scrollable);
        layers.shadeHolds = pieces.shade !== undefined;
    }

    // The layers of a set that stand now, in order. A shade layer that holds nothing is taken out before the rows are put in
    // place, or every row after it would be moved past it.
    #standing(layers: RowLayers): readonly HTMLElement[] {
        const { shadeLayer, pinnedLayer, selectionLayer } = layers;
        this.#grid.buttons.noteBesideFocus(pinnedLayer, selectionLayer);
        if (layers.shadeHolds) return [shadeLayer, pinnedLayer, selectionLayer];
        shadeLayer.remove();
        return [pinnedLayer, selectionLayer];
    }

    /** A band's selection layers (ADR-0600): the same rectangles over the rows it holds, cut to them by the band. Its
     * first row's top edge meets the header as the first row's does at the top of the result, a held row's under
     * another band meets that band (ADR-0711), and a bottom band's meets nothing. */
    paintBand(band: RowBand, held: RowRange): readonly HTMLElement[] {
        const geometry = this.#grid.scroll.geometry;
        const handle = this.#grid.fillHandle.stands();
        const readable = this.#readableAt(handle);
        const place = this.#grid.bands.placeOf(band);
        const underHeader = band.edge === 'top'
            || (place === 0 && (geometry === undefined || geometry.leadingBandPx === 0));
        // Under the held row just before it in the result, whose band draws this row's top side at its own edge.
        const followsHeld = place > 0 && this.#grid.bands.heldRows[place - 1] === held.start - 1;
        this.#fill(band, this.#pieces(held, band.edge === 'bottom' || followsHeld ? held.start : held.start + 1, underHeader, handle, readable), held);
        return this.#standing(band);
    }

    // The runs of marked rows cut after each painted row a panel is open under: the mark is the Row Headings', and none stands
    // beside a panel (ADR-0876).
    #withoutPanels(runs: readonly RowRange[], painted: RowRange): readonly RowRange[] {
        const panels = this.#grid.textFit.panelHeights();
        if (panels === undefined) return runs;
        const open: number[] = [];
        for (let row = painted.start; row < painted.start + painted.count; row++) if (panels.heightOf(row) !== undefined) open.push(row);
        return runs.flatMap(run => {
            const cut: RowRange[] = [];
            let { start } = run;
            for (const row of open) {
                if (row < start || row >= run.start + run.count - 1) continue;
                cut.push(rowRange(start, row + 1 - start));
                start = row + 1;
            }
            return [...cut, rowRange(start, run.start + run.count - start)];
        });
    }

    /** The rows the Heading Mark marks, made once per Selection and extent, or none while no Row Headings stand
     * (ADR-0008, 2026-10-13). */
    headingMarks(): RowHeadingMarks | undefined {
        if (this.#grid.rowHeadings.style === undefined) return undefined;
        const { extent } = this.#grid;
        const { selection } = this.#grid.kept;
        let marks = this.#marks;
        if (marks === undefined || marks.selection !== selection
            || marks.extent.rowCount !== extent.rowCount || marks.extent.columnCount !== extent.columnCount) {
            marks = { selection, extent, rows: markedRows(selection), whole: wholeRowRuns(selection, extent) };
            this.#marks = marks;
        }
        return marks;
    }

    /** The Heading Mark over the Row Headings of the scrolling rows. */
    paintRowMarks(): readonly HTMLElement[] {
        return this.#paintMarks(this.#own, this.#grid.scroll.visible);
    }

    /** A band's Heading Mark over its Row Headings (ADR-0600). */
    paintBandRowMarks(band: RowBand, held: RowRange): readonly HTMLElement[] {
        return this.#paintMarks(band, held);
    }

    // The Heading Mark over the Row Headings (ADR-0008, 2026-10-13): one rectangle per run of marked rows, cut to
    // the painted rows, on whose right edge the stylesheet draws the line. Over the Headings, as the header's part
    // is over the header cells, so no row learns the Selection and every row still skips its render (ADR-0003).
    // The layer is in the DOM only while it holds a rectangle: a Selection cleared would otherwise move every row past it.
    #paintMarks(layers: RowLayers, painted: RowRange | undefined): readonly HTMLElement[] {
        const runs = this.headingMarks();
        const styles = runs === undefined || painted === undefined ? []
            : rowMarkStyles(this.#withoutPanels(runs.rows, painted), painted, this.#grid.scroll.placement, this.#grid.columnWidths.styles.geometry.leadWidthPx);
        if (!sameItems(layers.paintedRowMarks, styles)) {
            layers.paintedRowMarks = styles;
            const doc = this.#grid.root.ownerDocument;
            layers.rowMarkLayer.replaceChildren(...styles.map(style => {
                const made = doc.createElement('div');
                made.className = 'ex-heading-mark ex-heading-mark-row';
                writeStyle(made, style);
                return made;
            }));
        }
        if (styles.length > 0) return [layers.rowMarkLayer];
        layers.rowMarkLayer.remove();
        return [];
    }
}
