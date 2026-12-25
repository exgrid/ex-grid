// Paints the Viewport (ADR-0003, ADR-0008, ADR-0600, ADR-0610). What stands in it is arranged in one order, and an element that stays is never touched, since moving
// one drops the click a press began on it, blurs what holds the keyboard and loses what is scrolled inside it.

import { itemAt } from '../must';
import { rowRange, type RowRange } from '../viewport/row-range';
import { isA } from './any-window';
import type { ColumnStyles } from './column-styles';
import type { GridHost } from './grid-host';
import type { RowBand } from './row-bands';

/** What the Viewport's painting asks of the grid. */
export type ViewportPainterHost<Row> = Pick<GridHost<Row>,
    'attributes' | 'bandHeightPx' | 'bands' | 'colouredText' | 'columnWidths' | 'editor' | 'editorPlace' | 'editText'
    | 'entries' | 'filterBands' | 'handedVersion' | 'header' | 'keyboard' | 'keyField' | 'keyFieldLayer' | 'layers'
    | 'options' | 'orderNow' | 'panelKeyboard' | 'pressedRows' | 'root' | 'rowHeadings' | 'rowPainter' | 'rowPanels'
    | 'rows' | 'scroll' | 'spacer' | 'table' | 'templateCells' | 'typing' | 'viewport'>;

/** A container, and what is to stand in it in that order. */
type Standing = readonly [container: HTMLElement, children: readonly HTMLElement[]];

/** What a pass stands in the Viewport and its bands: the Keyboard Field and the Cell Editor, where they stand, and each container's children. */
interface Standings {
    readonly field: readonly HTMLElement[];
    readonly editor: readonly HTMLElement[];
    readonly boxes: readonly Standing[];
}

/** Paints the Viewport: its place, its layers, the rows in it and in the bands, each moved only where it is out of place. */
export class ViewportPainter<Row> {
    readonly #grid: ViewportPainterHost<Row>;
    // The numbers a layout and a paint are known by on the Viewport, and the styles the last layout was of.
    #layoutId = 0;
    #paintId = 0;
    #layoutStyles: ColumnStyles | undefined;

    constructor(grid: ViewportPainterHost<Row>) {
        this.#grid = grid;
    }

    /** Paints what a pass resolved, and leaves the keyboard on what held it. */
    paint(): void {
        const { attributes, bands, editorPlace, keyField, viewport } = this.#grid;
        // The rows a band holds are painted there and not here, and keep their room in the slice, so the rows' layer
        // still spans the readable area and every press on it is read where it was made (ADR-0600).
        const topRows = bands.rowsOf(bands.top);
        const bottomRows = bands.rowsOf(bands.bottom);
        this.#placeRowsLayer(topRows, bottomRows);
        bands.place(topRows, bottomRows);
        this.#nameSlice();

        const heldBands = bands.heldNow;
        const { field, editor, boxes } = this.#standings(topRows, bottomRows);
        const slotHeld = this.#slotWithKeyboard();
        const rows = this.#grid.rowPainter.paint(topRows, bottomRows);
        if (field.length === 0) this.#letGoOfField();
        const editorHeld = this.#editorWithKeyboard();
        if (!editor.includes(editorPlace.pinned)) editorPlace.pinned.remove();
        for (const band of bands.all) if (!editor.includes(band.editorPinned)) band.editorPinned.remove();
        // The Keyboard Field moved into or out of a band keeps the keyboard, as the editor does (ADR-0600, ADR-0080).
        const doc = viewport.ownerDocument;
        const fieldHeld = doc.activeElement === keyField;

        // A row leaving a band for the scrolling rows, or the other way, is taken out of the one before it is put in
        // the other, so each container is arranged once.
        const rowBoxes: readonly Standing[] = [
            [bands.top.rows, rows.top], [bands.bottom.rows, rows.bottom],
            ...heldBands.map((band, place): Standing => [band.rows, itemAt(rows.held, place)]), [this.#grid.rows, rows.scrolling],
        ];
        let repainted = rows.changed;
        for (const [container, children] of [...rowBoxes, ...boxes]) if (arrange(container, children, this.#isLayer)) repainted = true;
        this.#nameOwned(heldBands);
        if (fieldHeld && field.length > 0 && doc.activeElement !== keyField) keyField.focus({ preventScroll: true });
        if (editorHeld !== undefined && doc.activeElement !== editorHeld) editorHeld.focus({ preventScroll: true });
        if (repainted) this.#paintId += 1;
        attributes.write(viewport, 'viewport', 'data-ex-paint', String(this.#paintId));

        this.#grid.pressedRows.paintingUnder(this.#grid.orderNow());
        this.#grid.templateCells.mountOwed(rows.used);
        this.#grid.rowPanels.settle();
        this.#grid.panelKeyboard.enterOwed();
        if (slotHeld !== undefined) this.#giveBack(slotHeld);
    }

    // The layer the scrolling rows ride: placed from the offset the slice is painted at, on the nearest Device Pixel (ADR-0053,
    // DC-59), with the room the held rows leave in the slice.
    #placeRowsLayer(topRows: RowRange | undefined, bottomRows: RowRange | undefined): void {
        const { attributes, bandHeightPx, options } = this.#grid;
        const { geometry, placement, topPx: scrollTopPx, visible } = this.#grid.scroll;
        const topPx = geometry === undefined || visible === undefined ? 0 : geometry.paintedTopPxOf(visible.start, scrollTopPx);
        // The stylesheet's default is one header tier; tiers move where the rows begin, so the band's height
        // travels inline (ADR-0032).
        const transform = `transform: translateY(round(nearest, ${topPx}px, var(--ex-dp, 1px)))`;
        const sliceEnd = visible === undefined ? 0 : visible.start + visible.count;
        const keptAbove = visible === undefined || topRows === undefined ? 0 : Math.max(0, Math.min(topRows.count, sliceEnd) - visible.start);
        const keptBelow = visible === undefined || bottomRows === undefined ? 0 : Math.max(0, sliceEnd - Math.max(bottomRows.start, visible.start));
        // The room above is the rows' own margin, not the Viewport's padding: the layers in the Viewport's flow before
        // the rows, sticky to its left edge (the Pinned Columns' selection layers, the pinned editor, the held Keyboard
        // Field), would stand below the padding, a band's height lower than the rows they are drawn over. The room
        // below stays the Viewport's, where nothing follows the rows.
        const room = keptBelow === 0 ? '' : `; padding-bottom: ${placement.spanPx(sliceEnd - keptBelow, sliceEnd)}px`;
        // A hidden header moves where the rows begin too (ADR-0050, item 1).
        attributes.write(this.#grid.viewport, 'viewport', 'style',
            (options.headerLayout.tierCount === 0 && !options.hideHeader && !options.showFilterRow ? transform : `top: ${bandHeightPx}px; ${transform}`) + room);
        attributes.write(this.#grid.rows, 'rows', 'style',
            keptAbove === 0 || visible === undefined ? undefined : `margin-top: ${placement.spanPx(visible.start, visible.start + keptAbove)}px`);
    }

    // What the slice painted is known by: its first row, the order it is of, and the columns' layout.
    #nameSlice(): void {
        const { attributes, columnWidths, viewport } = this.#grid;
        const { visible } = this.#grid.scroll;
        if (this.#layoutStyles !== columnWidths.styles) {
            this.#layoutStyles = columnWidths.styles;
            this.#layoutId += 1;
        }
        attributes.write(viewport, 'viewport', 'data-ex-first-row', visible === undefined ? undefined : String(visible.start));
        attributes.write(viewport, 'viewport', 'data-ex-sequence', String(this.#grid.handedVersion()));
        attributes.write(viewport, 'viewport', 'data-ex-layout', String(this.#layoutId));
    }

    // The Keyboard Field first, then the selection layers, then the Cell Editor, then the rows, as the C# core's markup
    // stands them (ADR-0080, ADR-0010). The field and the editor stand in the band of a Pinned Row they are over, and so
    // does each band's own selection layers and Heading Mark (ADR-0600). Each container holds its layers and then its rows'
    // box, which holds the rows and nothing else: the grid element owns the boxes, and so none of what stands beside the
    // rows (ADR-0610).
    #standings(topRows: RowRange | undefined, bottomRows: RowRange | undefined): Standings {
        const { bands, editorPlace, layers, typing } = this.#grid;
        const inViewport = layers.paint();
        const field = this.#grid.entries.canEdit ? [typing.paint()] : [];
        const editor = editorPlace.paint();
        const { band: fieldBand } = typing;
        const { band: editorBand } = editorPlace;
        // The Row Headings' Heading Mark stands above the layers and below the editor, as the C# core stands it.
        const rowMarks = layers.paintRowMarks();
        const inBand = (band: RowBand, held: RowRange | undefined): Standing => [band.element, held === undefined ? [] : [
            ...(fieldBand === band ? field : []), ...layers.paintBand(band, held), ...layers.paintBandRowMarks(band, held),
            ...(editorBand === band ? editor : []), band.rows,
        ]];
        return {
            field, editor,
            boxes: [
                inBand(bands.top, topRows), inBand(bands.bottom, bottomRows),
                ...bands.heldNow.map((band, place) => inBand(band, rowRange(itemAt(bands.heldRows, place), 1))),
                [this.#grid.viewport, [...(fieldBand === undefined ? field : []), ...inViewport, ...rowMarks, ...(editorBand === undefined ? editor : []), this.#grid.rows]],
            ],
        };
    }

    // What stands among the rows and is none: it comes and goes without a row being painted.
    readonly #isLayer = (node: ChildNode): boolean => {
        const { bands, editorPlace, rows } = this.#grid;
        return this.#grid.layers.isLayer(node) || node === this.#grid.keyFieldLayer || node === editorPlace.pinned || node === this.#grid.editor.open?.element
            || this.#grid.colouredText.isLayer(node) || node === rows || this.#grid.rowHeadings.isMarker(node)
            || bands.all.some(band => node === band.editorPinned || node === band.rows);
    };

    // What the grid element owns, in the order the rows are read: the header, then each box that stands (ADR-0610).
    // Only elements in the DOM are named, so the reference never points at a missing id (ADR-0033).
    #nameOwned(heldBands: readonly RowBand[]): void {
        const { attributes, bands, filterBands, header, rows, spacer, table } = this.#grid;
        const boxes = [header.element, filterBands.rowElement, bands.top.rows, ...heldBands.map(band => band.rows), rows, bands.bottom.rows];
        attributes.write(table, 'table', 'aria-owns', boxes.filter(box => box.isConnected && spacer.contains(box)).map(box => box.id).join(' '));
    }

    // A control of a Template cell's content that holds the keyboard: a row painted again moves its slot, which takes DOM
    // focus off it, so it is given back once the rows stand (ADR-0020).
    #slotWithKeyboard(): HTMLElement | undefined {
        const { bands, editText, keyField, viewport } = this.#grid;
        const active = viewport.ownerDocument.activeElement;
        const edit = this.#grid.editor.open;
        return isA(active, 'HTMLElement') && active !== keyField && (edit === undefined || !editText.holds(edit, active))
            && (viewport.contains(active) || bands.all.some(band => band.element.contains(active))) ? active : undefined;
    }

    // Given back once the content stands: a control mounted again in its place is a new one, and the keyboard
    // it held comes back to the grid rather than falling to the page.
    #giveBack(slot: HTMLElement): void {
        const { activeElement } = this.#grid.viewport.ownerDocument;
        if (activeElement === slot) return;
        if (slot.isConnected) slot.focus({ preventScroll: true });
        else if (!this.#grid.root.contains(activeElement)) this.#grid.keyboard.take();
    }

    // The field of the open edit that holds the keyboard. Moving a focused field blurs it: the editor taken into or out of
    // the pinned anchor keeps the keyboard.
    #editorWithKeyboard(): HTMLElement | undefined {
        const edit = this.#grid.editor.open;
        const { activeElement } = this.#grid.viewport.ownerDocument;
        return edit !== undefined && isA(activeElement, 'HTMLElement') && this.#grid.editText.holds(edit, activeElement) ? activeElement : undefined;
    }

    // A grid that stopped editing hands the keyboard to its grid element as the field goes, or DOM focus would fall to the
    // page (ADR-0080, ADR-0610). Taken once the field is gone, which the element's focus would hand on.
    #letGoOfField(): void {
        const { keyField, keyFieldLayer, table } = this.#grid;
        const held = keyField.ownerDocument.activeElement === keyField;
        keyFieldLayer.remove();
        // A composition the field took with it is over, whether or not the browser says so.
        this.#grid.typing.gone();
        if (held) table.focus({ preventScroll: true });
    }
}

/** Stands `children` in `container` in their order, moving only what is out of place, so a row that stays is not touched
 * (ADR-0003). Whether anything but a layer came, went or moved: a selection layer coming or going paints no cell. */
function arrange(container: HTMLElement, children: readonly HTMLElement[], isLayer: (node: ChildNode) => boolean): boolean {
    let repainted = false;
    const stays = (node: ChildNode): boolean => children.some(child => child === node);
    // Takes a node out of the container, and answers what followed it.
    const takeOut = (leaving: ChildNode): ChildNode | null => {
        const after = leaving.nextSibling;
        leaving.remove();
        if (!isLayer(leaving)) repainted = true;
        return after;
    };
    let at: ChildNode | null = container.firstChild;
    for (const child of children) {
        // What leaves goes before a row is put in front of it: a row that stays would be moved past it instead,
        // the browser drops the click of a press that began on a row since moved, and what is scrolled inside a
        // Row Panel would lose its place (ADR-0876).
        while (at !== null && at !== child && !stays(at)) at = takeOut(at);
        if (at === child) {
            at = at.nextSibling;
        } else {
            container.insertBefore(child, at);
            if (!isLayer(child)) repainted = true;
        }
    }
    while (at !== null) at = takeOut(at);
    return repainted;
}
