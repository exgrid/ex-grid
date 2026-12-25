// The Cell Editor over its cell (ADR-0010). One field floats over the rows, never inside one, and takes the cell's box, the place of
// its text (ADR-0873) and its look, so that what is typed stands where the cell shows it. All of it is counted from the grid's own
// geometry and the fonts it has read; nothing is measured.

import { gridLabelIds } from '../chrome/command-ids';
import { hashesWhenOverflowing } from '../columns/overflow-rules';
import type { CellAppearance } from '../cells/cell-appearance';
import { defined, itemAt } from '../must';
import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { bottomRow, type SelectionRange } from '../selection/range';
import type { RowRange } from '../viewport/row-range';
import { cellBox, editorAway } from './cell-editing';
import { declaredWidthPxOf } from './merged-paint';
import type { TextWidths } from './cell-widths';
import { edgePx, textShiftPx } from './row-fitting';
import { lineCount } from '../columns/wrapped-text';
import type { GridColumn } from './grid-column';
import { indentWithin, type CellLayout, type GridVerticalAlign } from './cell-paint';
import { checkedAppearance } from '../paint/row-appearances';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import { editorModeLabelIds, type OpenEdit } from './open-edit';
import type { RowBand } from './row-bands';
import { spanOf } from '../selection/selection';

/** What placing the Cell Editor asks of the grid. */
export type EditorPlaceHost<Row> = Pick<GridHost<Row>,
    'appearances' | 'bandHeightPx' | 'bands' | 'colouredText' | 'columnWidths' | 'editedRow' | 'editor' | 'editText'
    | 'entries' | 'extent' | 'inHand' | 'labelOf' | 'message' | 'options' | 'pager' | 'root' | 'rowHeadings' | 'scroll'
    | 'state' | 'textFit'>;

/** Lays the Cell Editor over its cell: its box, its text's place in it, its look, and what it is called. */
export class EditorPlace<Row> {
    readonly #grid: EditorPlaceHost<Row>;
    /** The sticky anchor an editor over a Pinned Column rides, as the pinned selection layer does. */
    readonly pinned: HTMLElement;
    // The band of Pinned Rows the editor stands in this pass, or none among the scrolling rows (ADR-0600).
    #band: RowBand | undefined;

    constructor(grid: EditorPlaceHost<Row>) {
        this.#grid = grid;
        this.pinned = grid.root.ownerDocument.createElement('div');
        this.pinned.className = 'ex-editor-pinned';
    }

    get band(): RowBand | undefined {
        return this.#band;
    }

    // The Cell Editor's Font and Fill (ADR-0050, item 15): the Consumer's editor appearance where it declares one,
    // the cell's own otherwise, so the editor reads like the cell it covers. The Borders stay the cell's.
    #lookOf(edit: OpenEdit<Row>): string | undefined {
        const appearance = this.#appearanceOf(edit);
        return appearance === undefined ? undefined : this.#grid.appearances.styles.editorClassFor(appearance);
    }

    #appearanceOf(edit: OpenEdit<Row>): CellAppearance | undefined {
        const declared = this.#grid.options.cellPaint.editorAppearance ?? this.#grid.options.cellPaint.cellAppearance;
        if (declared === undefined) return undefined;
        const { cell } = edit;
        // Away, the rows shown are another set's: the look is the edit's own row's (ADR-0331 §5).
        const row = this.#grid.editedRow.away(edit) ? edit.awayRow ?? edit.openedOn : this.#grid.inHand.at(cell.row)?.row ?? edit.openedOn;
        return checkedAppearance(declared(row, itemAt(this.#grid.options.columns, cell.column).column));
    }

    /** The Cell Editor (ADR-0010): one input floated over its cell, never inside a row, which would break the
     * rows' skipping (ADR-0003). Over a Pinned Column it rides a sticky anchor as the pinned layer does. A
     * row it followed out of view leaves it open and unseen on the first painted row (ADR-0011). */
    paint(): readonly HTMLElement[] {
        const edit = this.#grid.editor.open;
        this.#band = undefined;
        if (edit === undefined) return [];
        const { element } = edit;
        const layer = this.#grid.colouredText.layerUnder(edit);
        // Over a Pinned Row the editor stands in its band, laid out against the rows the band holds (ADR-0600).
        const band = edit.dialog !== undefined || this.#grid.editedRow.away(edit) ? undefined : this.#grid.bands.bandOf(edit.cell.row);
        this.#band = band;
        const visible = band === undefined ? this.#grid.scroll.visible : this.#grid.bands.rowsOf(band);
        if (edit.dialog !== undefined) {
            // In the editing dialog the field takes the dialog's width, wherever its cell has scrolled (ADR-0700 section 9).
            const look = this.#lookOf(edit);
            const base = edit.lines ? 'ex-editor ex-editor-framed ex-editor-lines' : 'ex-editor ex-editor-framed';
            writeAttribute(element, 'class', look === undefined ? base : `${base} ${look}`);
            writeAttribute(element, 'style', undefined);
            writeAttribute(element, 'data-ex-cell', `${edit.cell.row} ${edit.cell.column}`);
            if (element.parentNode !== edit.dialog.field) edit.dialog.field.append(element);
        } else if (visible !== undefined) {
            // Away, it takes its column's box on the first painted row, where it holds the keyboard but is neither
            // seen nor pressed (ADR-0011's note of 2026-10-07).
            const away = band === undefined && this.isAway(edit.cell, visible);
            const at = away ? cellPosition(visible.start, edit.cell.column) : edit.cell;
            const linePx = Math.max(this.#grid.options.metrics.rowHeightPx, this.#widthsOf(edit).lines.heightPxFor(1));
            const box = defined(cellBox(away ? at : this.spanUnder(at), this.#grid.columnWidths.styles.geometry, this.#grid.scroll.placement, visible, linePx), 'the box of a cell among the painted rows');
            const look = this.#lookOf(edit);
            // The coloured text's mark is its own (ColouredText), and is kept here.
            const shown = element.classList.contains('ex-reference-text-shown') ? ' ex-reference-text-shown' : '';
            const base = (away ? 'ex-editor ex-editor-away' : 'ex-editor') + (edit.lines ? ' ex-editor-lines' : '');
            writeAttribute(element, 'class', `${look === undefined ? base : `${base} ${look}`}${shown}`);
            const style = away ? box.style : box.style
                + (edit.lines ? this.#linesStyle(edit, band === undefined) : this.#lineStyle(edit, band === undefined));
            writeAttribute(element, 'style', style);
            writeAttribute(element, 'data-ex-cell', `${at.row} ${at.column}`);
            if (layer !== undefined) {
                // The coloured text takes the editor's box and look, so its characters stand where the field's do.
                const under = `ex-reference-text ex-reference-text-cell${edit.lines ? ' ex-reference-text-lines' : ''}${away ? ' ex-editor-away' : ''}`;
                writeAttribute(layer, 'class', look === undefined ? under : `${under} ${look}`);
                writeAttribute(layer, 'style', style);
            }
        }
        // A checkbox's write shows no field unless it is held: its text is the grid's own words for a boolean (ADR-0850).
        element.classList.toggle('ex-editor-unseen', edit.error === undefined && !this.#grid.entries.typesInto(edit.cell));
        // A Reject or a refusal is said at the editor's field, which the message describes (ADR-0034). The field is
        // named by the cell it edits, which it stands outside the rows of, and described by its mode (ADR-0580): a
        // Chrome's field as the core's own, the Chrome's words resolved by id.
        const field = this.#grid.editText.field(edit);
        if (field !== undefined) {
            writeAttribute(field, 'aria-invalid', edit.error === undefined ? undefined : 'true');
            writeAttribute(field, 'aria-describedby', edit.error === undefined ? undefined : this.#grid.message.element.id);
            writeAttribute(field, 'aria-label', this.#grid.labelOf(gridLabelIds.cellEditor)
                .replaceAll('{column}', itemAt(this.#grid.options.columns, edit.cell.column).header).replaceAll('{row}', this.#grid.rowHeadings.numbered(edit.cell.row)));
            writeAttribute(field, 'aria-description', this.#grid.labelOf(editorModeLabelIds[edit.mode]));
        }
        edit.slot?.review();
        if (edit.dialog !== undefined) return [];
        if (this.#grid.columnWidths.styles.geometry.isHeld(edit.cell.column)) {
            const anchor = band === undefined ? this.pinned : band.editorPinned;
            if (element.parentNode !== anchor) anchor.append(element);
            if (layer !== undefined && layer.nextSibling !== element) anchor.insertBefore(layer, element);
            return [anchor];
        }
        return layer === undefined ? [element] : [layer, element];
    }

    /** What the place of a cell's text adds to the box of a field laid over it (ADR-0873), so that its one line stands where
     * the cell's does: how far down it is in a row taller than the others, and its indent. A field's text is aligned to
     * the left whatever its cell's is, so an indent from the right moves nothing in it. */
    textStyle(row: Row, column: GridColumn<Row>, heightPx: number, linePx: number, widthPx: number): string {
        if (this.#grid.options.cellPaint.cellLayout === undefined) return '';
        const layout = this.#grid.options.cellPaint.layoutOf(row, column);
        const shiftPx = textShiftPx(this.#verticalOf(layout, heightPx), heightPx, linePx);
        const indentPx = this.#indentPxOf(row, column, layout, widthPx);
        return (shiftPx === 0 ? '' : `; padding-top: ${shiftPx}px; padding-bottom: ${heightPx - linePx - shiftPx}px`)
            + (indentPx === 0 ? '' : `; padding-left: ${this.#grid.options.metrics.cellPaddingXPx + indentPx}px`);
    }

    // What a cell's text adds to the box of the editor of one line over it. One in a font larger than its row holds is as
    // tall as a line of it, over the rows beside its own (ADR-0875 section 6).
    #lineStyle(edit: OpenEdit<Row>, grows: boolean): string {
        const linePx = this.#widthsOf(edit).lines.heightPxFor(1);
        const { heightPx, style } = this.#heightOf(edit, linePx, grows);
        const row = this.#grid.inHand.at(edit.cell.row)?.row ?? edit.openedOn;
        return (linePx > this.#grid.options.metrics.rowHeightPx ? `; line-height: ${Math.min(linePx, heightPx)}px` : '')
            + this.textStyle(row, itemAt(this.#grid.options.columns, edit.cell.column).column, heightPx, linePx, this.widthPxUnder(edit.cell)) + style;
    }

    // The widths the editor's text is laid out by: those of the font it is shown in, its cell's own where that has one.
    #widthsOf(edit: OpenEdit<Row>): TextWidths {
        return this.#grid.textFit.widths.of(this.#appearanceOf(edit));
    }

    // How tall an editor whose text asks for `neededPx` stands: its cell's height, or that much where it grows over the rows
    // below and, past the Viewport's bottom edge, up. It is counted, as a row's height is, never measured. In a band of
    // Pinned Rows, which clips, it keeps its cell's height.
    #heightOf(edit: OpenEdit<Row>, neededPx: number, grows: boolean): { readonly heightPx: number; readonly style: string } {
        const span = this.spanUnder(edit.cell);
        const cellPx = this.#grid.scroll.placement.throughPx(span.topRow, bottomRow(span));
        const geometry = this.#grid.scroll.geometry;
        if (!grows || geometry === undefined) return { heightPx: cellPx, style: '' };
        const cellTopPx = geometry.viewportTopPxOf(edit.cell.row, this.#grid.scroll.topPx);
        const roomPx = this.#grid.scroll.visibleHeightPx - this.#grid.bandHeightPx;
        const heightPx = Math.max(cellPx, Math.min(neededPx, roomPx));
        if (heightPx === cellPx) return { heightPx, style: '' };
        const raisedPx = Math.max(0, Math.min(cellTopPx + heightPx - roomPx, cellTopPx));
        return { heightPx, style: `; height: ${heightPx}px${raisedPx > 0 ? `; margin-top: ${-raisedPx}px` : ''}` };
    }

    /** The cells a field over the cell `at` covers: its own, or its Merged Cell's (ADR-0877). One that runs on below the Pinned
     * Rows is covered in their band alone, which clips the field, so that what is typed never scrolls away from it. */
    spanUnder(at: CellPosition): SelectionRange {
        const span = spanOf(at, this.#grid.extent);
        const band = this.#grid.bands.bandOf(at.row);
        const rows = band === undefined ? undefined : this.#grid.bands.rowsOf(band);
        if (rows === undefined) return span;
        const rowCount = Math.min(span.rowCount, rows.start + rows.count - span.topRow);
        return rowCount === span.rowCount ? span : { ...span, rowCount };
    }

    // Where a field's text stands down a cell `heightPx` tall: where its cell's does, and at the top of a Merged Cell taller
    // than the room there is, whose middle and bottom are out of sight (ADR-0877).
    #verticalOf(layout: CellLayout, heightPx: number): GridVerticalAlign {
        return heightPx > this.#grid.scroll.visibleHeightPx - this.#grid.bandHeightPx ? 'top' : layout.vertical;
    }

    /** The width declared for the cell a field lies over, or for its Merged Cell (ADR-0877). */
    widthPxUnder(at: CellPosition): number {
        const span = this.#grid.state.mergedCells?.at(at);
        return span === undefined ? itemAt(this.#grid.options.columns, at.column).spec.resolveWidthPx(itemAt(this.#grid.columnWidths.autoWidths, at.column)) : declaredWidthPxOf(span, this.#grid.columnWidths.styles.geometry);
    }

    // The indent a field over a cell `widthPx` wide keeps at its left: its cell's, where the cell's text is aligned there.
    #indentPxOf(row: Row, column: GridColumn<Row>, layout: CellLayout, widthPx: number): number {
        const { cellType } = this.#grid.options.cellPaint;
        const align = this.#grid.options.cellPaint.alignOf(row, column);
        const numeric = hashesWhenOverflowing(cellType === undefined ? column.type : cellType(row, column));
        if (align !== 'left' && (align !== 'auto' || numeric)) return 0;
        return indentWithin(this.#grid.options.cellPaint.indentPxOf(row, column, layout), this.#grid.options.metrics.cellMetrics.contentWidthPx(widthPx), this.#grid.options.metrics.cellMetrics.fullWidthPx);
    }

    // What an editor of lines adds to its cell's box (ADR-0879): its lines a pitch apart from where the cell's first stands,
    // and room for all of them; past the room there is, it scrolls.
    #linesStyle(edit: OpenEdit<Row>, grows: boolean): string {
        const { lines, lineMetrics } = this.#widthsOf(edit);
        const { column } = itemAt(this.#grid.options.columns, edit.cell.column);
        const widthPx = this.widthPxUnder(edit.cell);
        const row = this.#grid.inHand.at(edit.cell.row)?.row ?? edit.openedOn;
        const layout = this.#grid.options.cellPaint.layoutOf(row, column);
        const indentPx = this.#indentPxOf(row, column, layout, widthPx);
        const count = lineCount(this.#grid.editText.of(edit), lineMetrics.contentWidthPx(widthPx) - indentPx - edgePx, lineMetrics, Number.POSITIVE_INFINITY);
        const neededPx = lines.heightPxFor(count);
        const { heightPx, style } = this.#heightOf(edit, neededPx, grows);
        // Where its cell's lines stand (ADR-0873), and at the top where there is no room for all of them.
        const topPx = lines.topPxFor(count, heightPx, neededPx > heightPx ? 'top' : this.#verticalOf(layout, heightPx));
        return `; --ex-line-pitch: ${lines.linePitchPx}px; --ex-lines-top: ${topPx}px; padding-bottom: 0px`
            + (indentPx === 0 ? '' : `; padding-left: ${this.#grid.options.metrics.cellPaddingXPx + indentPx}px`) + style;
    }

    /** Whether the editor, or a message, is away from the rows painted (ADR-0011), or under a pager from the page: the
     * row just before a page is on the page before, and never scrolls into this one (ADR-0015). */
    isAway(at: CellPosition, painted: RowRange): boolean {
        // Away among another set's rows, its cell is none of the rows painted (ADR-0331 §5).
        const edit = this.#grid.editor.open;
        if (edit !== undefined && this.#grid.editedRow.away(edit)) return true;
        // A Pinned Row stands in its band wherever the rows have scrolled (ADR-0600).
        if (this.#grid.bands.bandOf(at.row) !== undefined) return false;
        const page = this.#grid.pager.rows();
        return editorAway(at, painted) || (page !== undefined && (at.row < page.start || at.row >= page.start + page.count));
    }
}
