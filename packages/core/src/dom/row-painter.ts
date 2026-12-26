// Painting the rows (ADR-0003). Every row painted before is judged by what it was painted by, its look, and stands as it is where that
// is the same: a scroll, a Selection or an edit paints no row again. A row is kept by its key, so one that moved is painted once and
// one that left and came back is painted afresh.

import { gridLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import type { ColumnRange } from '../columns/column-geometry';
import { textFor } from '../cells/display-text';
import { defined, itemAt } from '../must';
import { rowClasses } from '../paint/row-classes';
import { sameCell, type CellPosition } from '../selection/cell';
import { bottomRow, rightColumn, type SelectionRange } from '../selection/range';
import { distinctKeyOf, refuseRepeatedRow } from '../source/distinct-rows';
import type { RowKey, RowKeyOf } from '../source/row-key';
import type { RowRange } from '../viewport/row-range';
import type { RowHeights } from '../viewport/row-heights';
import { layLine } from './column-styles';
import { mergedRowOf } from './merged-paint';
import { noRepeats, RepeatedValues, type RepeatedRow } from './repeated-values';
import { ColumnPlaces, overhangsOf, type OverhangPiece } from './overhang';
import type { RoomEdges, RowPanelPass } from './row-panel-slots';
import { OwnStyleSheet, writeAttribute } from './own-styles';
import { depthOf, toggleNameOf } from './row-toggles';
import type { GridHost } from './grid-host';
import type { MatchMarks } from './find-and-replace';
import type { MountedTemplate } from './template-cells';
import type { RowHeadingMarks } from './selection-painter';
import { sameLook, markKey, type RowLook, type OverhungCell, type RowPaint } from './row-paint';
import { spanOf } from '../selection/selection';
import type { ChosenAction } from './row-buttons';

/** What painting the rows asks of the grid. */
export type RowPainterHost<Row> = Pick<GridHost<Row>,
    'appearances' | 'bands' | 'buttons' | 'cells' | 'columnWidths' | 'editedRow' | 'editor' | 'editorPlace' | 'extent'
    | 'find' | 'headerRowCount' | 'highlights' | 'inHand' | 'kept' | 'labelOf' | 'layers' | 'options' | 'pager'
    | 'painted' | 'panelKeyboard' | 'pressedRows' | 'reports' | 'root' | 'rowHeadings' | 'rowMarks' | 'rowPanels'
    | 'rowResize' | 'scroll' | 'source' | 'state' | 'textFit' | 'viewport'>;

// The key a painted row is kept by, its Row Key or without one the row itself. The painted rows are checked whether
// the Window was vouched for or not, so a broken promise is refused by name as soon as it reaches the screen
// (ADR-0141's note of 2026-10-07, LV-10): a null row, a null key, or a key one of this pass's rows already holds.
function paintedKey<Row>(row: Row, index: number, rowKey: RowKeyOf<Row> | undefined, painted: ReadonlyMap<unknown, { readonly look: { readonly index: number } }>): unknown {
    const key = distinctKeyOf(row, index, rowKey);
    const first = painted.get(key);
    if (first !== undefined) refuseRepeatedRow(first.look.index, index, key, rowKey !== undefined);
    return key;
}

// The pieces of a row no text runs over cells in (ADR-0874).
const noOverhangs: ReadonlyMap<number, OverhangPiece> = new Map();

/** A row as it was last painted. */
interface PaintedRow<Row> {
    readonly element: HTMLElement;
    readonly look: RowLook<Row>;
    /** What its cells' Match Marks were judged by, and the column of the current match in it, or -1. */
    readonly marks: MatchMarks<Row> | undefined;
    readonly current: number;
    /** The painted cells its marks fell on, so a new search repaints only the rows whose marks moved. */
    readonly matched: string;
    /** The Template slots it painted (ADR-0020). */
    readonly slots: readonly MountedTemplate<Row>[];
    /** The height it had, where what it paints is placed by it: its text is broken for the room it has (ADR-0872). */
    readonly laidOutAtPx: number | undefined;
    /** The earliest end among the Change Highlights it painted, or none (ADR-0068): the time that paints it again. */
    readonly highlightEnd: number | undefined;
    /** Its cells that hold a piece of another cell's text, and the column that text is of (ADR-0874). */
    readonly overhung: readonly OverhungCell[];
}

/** The rows of a pass, each in the order of the box it stands in, and whether any was painted anew. */
interface PaintedRows<Row> {
    readonly scrolling: readonly HTMLElement[];
    readonly top: readonly HTMLElement[];
    readonly bottom: readonly HTMLElement[];
    /** One box for each group row held under the header (ADR-0711). */
    readonly held: readonly (readonly HTMLElement[])[];
    readonly changed: boolean;
    /** The Template slots the pass painted; every other is taken away after it (ADR-0020). */
    readonly used: ReadonlySet<MountedTemplate<Row>>;
}

function noteHighlightEnd(pass: { earliestHighlight: number | undefined }, end: number | undefined): void {
    if (end !== undefined && (pass.earliestHighlight === undefined || end < pass.earliestHighlight)) pass.earliestHighlight = end;
}

/** What one pass over the rows paints them by, and what it gathers. */
interface RowsPass<Row> {
    readonly marks: MatchMarks<Row> | undefined;
    /** The cells of the current match, whose first wears its mark in each row (ADR-0332, ADR-0877). */
    readonly found: SelectionRange | undefined;
    /** Every row of one pass paints its Change Highlights by one time, read only while they are declared (ADR-0068): a row
     * whose earliest mark has ended by it paints again, and no other row does. */
    readonly now: number | undefined;
    /** The chosen action of the Interactive cell, or none (ADR-0037). */
    readonly choice: ChosenAction | undefined;
    readonly headings: RowHeadingMarks | undefined;
    readonly repeats: RepeatedValues<Row> | undefined;
    readonly panels: RowHeights | undefined;
    readonly panelPass: RowPanelPass<Row> | undefined;
    readonly painted: Map<unknown, PaintedRow<Row>>;
    readonly placeholders: Map<number, HTMLElement>;
    readonly markers: Map<number, HTMLElement>;
    readonly used: Set<MountedTemplate<Row>>;
    /** The earliest end among the Change Highlights the pass leaves painted, a row painted under a key met twice
     * included (ADR-0068). */
    earliestHighlight: number | undefined;
    changed: boolean;
}

/** Paints the rows of a pass, each anew only where what it shows has changed. */
export class RowPainter<Row> {
    readonly #grid: RowPainterHost<Row>;
    // The rows painted, each by the key it is kept by (ADR-0141).
    #painted = new Map<unknown, PaintedRow<Row>>();
    // The placeholder rows on screen, by position: a position still waiting keeps its element (ADR-0003).
    #placeholders = new Map<number, HTMLElement>();
    // How many rows of the tree the header stood for as the rows were last painted.
    #rowsPaintedUnder: number | undefined;
    // Where the columns a Consumer names stand, and the painted cells whose piece of an edited cell's text is not shown
    // (ADR-0874).
    #columnPlaces: ColumnPlaces<Row> | undefined;
    #overhangHidden: ReadonlySet<HTMLElement> = new Set();
    // The cell of a Merged Cell shown to assistive technology in place of its first, scrolled away (ADR-0877).
    #mergeNaming: HTMLElement | undefined;
    // Which rows are painted joined in the columns that show repeated values once (ADR-0878), for the columns they were read of.
    #repeats: RepeatedValues<Row> | undefined;
    // The stylesheet of the cells' appearance (ADR-0590), and the version of its rules last written.
    #appearanceStyle: OwnStyleSheet | undefined;
    #appearanceVersion = -1;
    // The rooms the held group rows leave among the scrolling rows, by place (ADR-0711).
    readonly #rowRooms: HTMLElement[] = [];

    constructor(grid: RowPainterHost<Row>) {
        this.#grid = grid;
    }

    /** The rows of this pass: the scrolling ones, the Pinned Rows and the group rows held, each painted anew only where what it
     * shows has changed (ADR-0003). */
    paint(topRows: RowRange | undefined, bottomRows: RowRange | undefined): PaintedRows<Row> {
        const visible = this.#grid.scroll.visible;
        const scrolling: HTMLElement[] = [];
        const top: HTMLElement[] = [];
        const bottom: HTMLElement[] = [];
        const held = this.#grid.bands.heldRows.map(() => new Array<HTMLElement>());
        const { cellPaint, rowKind } = this.#grid.options;
        const painting = visible !== undefined || topRows !== undefined || bottomRows !== undefined;
        const marks = painting ? this.#grid.find.marks() : undefined;
        const found = painting ? this.#grid.find.currentCell : undefined;
        const repeats = painting ? this.#repeatsNow() : undefined;
        const panels = painting ? this.#grid.textFit.panelHeights() : undefined;
        const pass: RowsPass<Row> = {
            marks, found: marks === undefined || found === undefined ? undefined : spanOf(found, this.#grid.extent),
            now: !painting || cellPaint.cellChangedAt === undefined ? undefined : this.#grid.reports.clock.now(),
            choice: this.#grid.buttons.choice(), headings: painting ? this.#grid.layers.headingMarks() : undefined, repeats, panels, panelPass: panels === undefined ? undefined : this.#rowPanelPass(),
            painted: new Map(), placeholders: new Map(), markers: new Map(), used: new Set(), earliestHighlight: undefined, changed: false,
        };
        if (painting) {
            this.#beginAppearances();
            repeats?.begin(rowKind);
            if (topRows !== undefined) this.#paintBandRows(pass, topRows, top);
            for (const [place, row] of this.#grid.bands.heldRows.entries()) this.#paintRow(pass, row, itemAt(held, place), true, row);
            if (visible !== undefined) this.#paintScrolling(pass, visible, topRows, bottomRows, scrolling);
            if (bottomRows !== undefined) this.#paintBandRows(pass, bottomRows, bottom);
            if (visible !== undefined) this.#keepRowPanel(this.#grid.viewport.ownerDocument.activeElement, visible, panels, scrolling);
        }
        this.#painted = pass.painted;
        this.#hideEditedOverhang();
        this.#showMergeNaming();
        this.#grid.highlights.arm(pass.earliestHighlight);
        this.#placeholders = pass.placeholders;
        this.#numberRows();
        this.#grid.rowHeadings.markersPainted(pass.markers);
        if (cellPaint.cellAppearance !== undefined) this.#grid.appearances.end();
        this.#paintAppearanceStyle();
        return { scrolling, top, bottom, held, changed: pass.changed, used: pass.used };
    }

    #beginAppearances(): void {
        const { cellPaint, columns } = this.#grid.options;
        const lookup = cellPaint.cellAppearance;
        if (lookup === undefined) return;
        const { pinnedCount, pinnedTrailingCount } = this.#grid.columnWidths.styles.geometry;
        this.#grid.appearances.begin((row, c) => lookup(row, itemAt(columns, c).column), lookup, cellPaint.edgeBorder, columns,
            columns.length, pinnedCount, this.#grid.scroll.placeholderMode ? undefined : this.#grid.scroll.scrollable, pinnedTrailingCount);
    }

    // A header that gained or lost a row moves every row's place in the tree, the rows painted before it did among them.
    #numberRows(): void {
        const headerRows = this.#grid.headerRowCount;
        if (this.#rowsPaintedUnder !== undefined && this.#rowsPaintedUnder !== headerRows) {
            for (const { element, look: { index } } of this.#painted.values()) writeAttribute(element, 'aria-rowindex', String(headerRows + index + 1));
            for (const [index, element] of this.#placeholders) writeAttribute(element, 'aria-rowindex', String(headerRows + index + 1));
        }
        this.#rowsPaintedUnder = headerRows;
    }

    #paintBandRows(pass: RowsPass<Row>, rows: RowRange, into: HTMLElement[]): void {
        for (let index = rows.start; index < rows.start + rows.count; index++) {
            this.#paintRow(pass, index, into, true, rows.start);
            this.#paintPanel(pass, index, into, true);
        }
    }

    #paintScrolling(pass: RowsPass<Row>, visible: RowRange, topRows: RowRange | undefined, bottomRows: RowRange | undefined, into: HTMLElement[]): void {
        const inSight = pass.repeats === undefined ? 0 : this.#firstRowInSight();
        const isPinned = (index: number): boolean =>
            (topRows !== undefined && index < topRows.count) || (bottomRows !== undefined && index >= bottomRows.start);
        for (let index = visible.start; index < visible.start + visible.count; index++) {
            const place = this.#grid.bands.heldRows.indexOf(index);
            // A group row held that has not left the slice yet leaves its room there, so the rows after it stand
            // where they were (ADR-0711).
            if (place !== -1) into.push(this.#rowRoom(place, this.#grid.scroll.placement.throughPx(index, index)));
            else if (isPinned(index)) continue;
            else this.#paintRow(pass, index, into, false, inSight);
            this.#paintPanel(pass, index, into, false);
        }
    }

    // A row at its place: among the scrolling rows, or held in a band, which a fling passes by (ADR-0600, ADR-0004):
    // a Pinned Row painted before keeps its paint through one, and one not yet painted waits as the rows do. `top` is the first
    // row in sight where it stands.
    #paintRow(pass: RowsPass<Row>, index: number, into: HTMLElement[], held: boolean, top: number): void {
        const handed = this.#grid.inHand.at(index);
        const heightPx = this.#grid.scroll.placement.throughPx(index, index);
        if (handed === undefined) {
            let placeholder = this.#placeholders.get(index);
            if (placeholder === undefined) {
                placeholder = this.#placeholderRow(index);
                pass.changed = true;
            }
            this.#sizeRow(placeholder, heightPx);
            pass.placeholders.set(index, placeholder);
            this.#stand(pass, index, placeholder, into);
            return;
        }
        const { row } = handed;
        const key: unknown = paintedKey(row, index, this.#grid.source.rowKey, pass.painted);
        const was = this.#painted.get(key);
        if (held && this.#grid.scroll.placeholderMode && was !== undefined && was.look.row === row && was.look.index === index && !was.look.placeholder) {
            this.#sizeRow(was.element, heightPx);
            this.#keepRow(pass, key, was, into);
            return;
        }
        const scrollable = this.#grid.scroll.placeholderMode ? undefined : this.#grid.scroll.scrollable;
        const { found, marks } = pass;
        const current = found === undefined || index < found.topRow || index > bottomRow(found) ? -1 : found.leftColumn;
        const appearance = this.#grid.options.cellPaint.cellAppearance === undefined ? undefined
            : this.#grid.appearances.at(index, row, this.#rowInWindowAt(index - 1), this.#rowInWindowAt(index + 1));
        const merged = mergedRowOf(this.#grid.state.mergedCells, index, scrollable, this.#grid.columnWidths.styles.geometry, this.#grid.scroll.placement);
        const repeated = this.#repeatsAt(pass.repeats, row, index, top);
        // Only the row of an Interactive cell is told its chosen action, so that no other row paints
        // again for the choice (ADR-0037, ADR-0003).
        const { choice } = pass;
        const chosen = choice === undefined || choice.cell.row !== index ? undefined : { column: choice.cell.column, action: choice.action };
        const look = this.#lookOf(row, index, { scrollable, appearance, chosen: chosen === undefined ? '' : `${chosen.column}:${chosen.action}`, merged: merged.key, repeats: repeated.key });
        if (was !== undefined && sameLook(was.look, look) && (was.laidOutAtPx === undefined || was.laidOutAtPx === heightPx)
            && (was.highlightEnd === undefined || (pass.now !== undefined && pass.now < was.highlightEnd))) {
            // A row whose height alone changed is made taller or shorter as it stands: no cell of it paints again
            // (ADR-0870, ADR-0003).
            this.#sizeRow(was.element, heightPx);
            // A new search judges the row's cells again, and paints the row again only where its marks
            // moved (ADR-0332 §4, ADR-0003).
            const judged = was.marks === marks && was.current === current;
            if (judged || this.#grid.cells.matchedIn(row, scrollable, marks, current, merged.pieces) === was.matched) {
                noteHighlightEnd(pass, was.highlightEnd);
                this.#keepRow(pass, key, judged ? was : { ...was, marks, current }, into);
                return;
            }
        }
        const rowPaint: RowPaint<Row> = {
            look, marks, current, key, used: pass.used, slots: [], chosen,
            kind: this.#grid.options.rowKind === undefined ? 'detail' : this.#grid.options.rowKind(row),
            now: pass.now, highlightEnd: undefined, heightPx, followsHeight: false,
            pieces: this.overhangs(row, index, scrollable), overhung: [], merged: merged.pieces, repeated: repeated.cells,
        };
        const { element, matched } = this.#rowElement(rowPaint);
        this.#sizeRow(element, heightPx);
        noteHighlightEnd(pass, rowPaint.highlightEnd);
        pass.changed = true;
        // A key met twice in one pass was refused above (`paintedKey`), so each painted row is kept by its own.
        pass.painted.set(key, {
            element, look, marks, current, matched, slots: rowPaint.slots, laidOutAtPx: rowPaint.followsHeight ? heightPx : undefined,
            highlightEnd: rowPaint.highlightEnd, overhung: rowPaint.overhung,
        });
        this.#stand(pass, index, element, into);
    }

    // What a row is painted by now. The Consumer is asked here for every row painted, whether it is painted again or not: whether it
    // is marked, whether its toggle shows it open, and what its Row Heading says.
    #lookOf(row: Row, index: number, judged: Pick<RowLook<Row>, 'scrollable' | 'appearance' | 'chosen' | 'merged' | 'repeats'>): RowLook<Row> {
        // Asked for every row painted while a Mark Column stands, and part of what decides whether the row
        // paints again, so a changed mark paints its row and no other (ADR-0043, MK-4).
        const marked = this.#grid.rowMarks.isMarked(row);
        // A row's toggle likewise (ADR-0710): asked for every row painted, and an answer that changed paints its row.
        const toggle = this.#grid.options.rowToggle;
        const open = toggle?.isOpen(row);
        const depth = depthOf(toggle, row);
        const toggleName = toggle === undefined || open === undefined ? undefined : toggleNameOf(toggle, row);
        const headingStyle = this.#grid.rowHeadings.style;
        const heading = this.#grid.rowHeadings.labelOf(index);
        return {
            ...judged, row, index, styles: this.#grid.columnWidths.styles, columns: this.#grid.options.columns, placeholder: this.#grid.scroll.placeholderMode,
            paint: this.#grid.options.cellPaint, marked, open, toggleColumn: toggle?.column, toggleName, depth,
            rowKind: this.#grid.options.rowKind, stripe: this.#stripeAt(index), heading, headingStyle,
            headingGap: headingStyle === undefined ? undefined : this.#grid.rowHeadings.gapAt(index),
            headingGrip: headingStyle !== undefined && this.#grid.options.onRowHeightChanged !== undefined,
            fitting: this.#grid.textFit.fitting, widths: this.#grid.textFit.widths,
        };
    }

    // A row painted before stands as it is, with the content of its Template cells (ADR-0020).
    #keepRow(pass: RowsPass<Row>, key: unknown, was: PaintedRow<Row>, into: HTMLElement[]): void {
        pass.painted.set(key, was);
        for (const slot of was.slots) pass.used.add(slot);
        this.#stand(pass, was.look.index, was.element, into);
    }

    // A row's element in its place, and after it its heading's marker while the Row Headings stand.
    #stand(pass: RowsPass<Row>, index: number, element: HTMLElement, into: HTMLElement[]): void {
        into.push(element);
        if (pass.headings === undefined) return;
        const marker = this.#grid.rowHeadings.markerAt(index, pass.headings);
        pass.markers.set(index, marker);
        into.push(marker);
    }

    // The panel open under a row, after it (ADR-0876): with its content once its row is in hand and the rows are not flung
    // past, unless it has it already or F6 asked the keyboard into it.
    #paintPanel({ panels, panelPass }: RowsPass<Row>, index: number, into: HTMLElement[], held: boolean): void {
        const heightPx = panels?.heightOf(index);
        if (panelPass === undefined || heightPx === undefined) return;
        const row = this.#grid.inHand.at(index)?.row;
        const key: unknown = row === undefined ? undefined : distinctKeyOf(row, index, this.#grid.source.rowKey);
        into.push(row === undefined || (this.#grid.scroll.placeholderMode && !held && index !== this.#grid.panelKeyboard.awaited && !this.#grid.rowPanels.isFilled(key))
            ? this.#grid.rowPanels.room(index, heightPx, panelPass) : this.#grid.rowPanels.paint(key, row, index, heightPx, panelPass));
    }

    // The row the Window holds at a position, or none where it does not reach.
    #rowInWindowAt(at: number): Row | undefined {
        const { window, windowStart } = this.#grid.state;
        const slice = at - windowStart;
        return slice < 0 || slice >= window.length ? undefined : itemAt(window, slice);
    }

    /** The grid's stylesheets are its own, and go with it (ADR-0590). */
    dispose(): void {
        this.#appearanceStyle?.remove();
    }

    /** The row painted at a position, or none. */
    at(index: number): PaintedRow<Row> | undefined {
        return Array.from(this.#painted.values()).find(({ look }) => look.index === index);
    }

    /** Every row is painted again in the next pass. */
    forget(): void {
        this.#painted = new Map();
        this.forgetPlaceholders();
    }

    forgetPlaceholders(): void {
        this.#placeholders = new Map();
    }

    // What this pass paints its Row Panels by (ADR-0876).
    #rowPanelPass(): RowPanelPass<Row> {
        const named = (this.#grid.options.rowToggle === undefined ? undefined : this.#grid.options.columns.find(({ column }) => column.name === this.#grid.options.rowToggle?.column))
            ?? this.#grid.options.columns.find(({ paintsValue }) => paintsValue);
        return {
            ...this.#rowPanelEdges(), columnCount: this.#grid.options.columns.length, headerRowCount: this.#grid.headerRowCount,
            labelOf: row => filledWords(this.#grid.labelOf(gridLabelIds.rowPanel), { label: named === undefined ? '' : textFor(named.column, named.column.value(row)) }),
        };
    }

    #rowPanelEdges(): RoomEdges {
        const { geometry } = this.#grid.columnWidths.styles;
        return { widthPx: geometry.viewportWidthPx, heldPx: geometry.pinnedWidthPx, heldEndPx: geometry.pinnedTrailingWidthPx };
    }

    // The panel the keyboard is in stays, wherever its row has been scrolled to, at its own place among the rows: what is
    // typed in it would otherwise be thrown away by a turn of the wheel, and nobody told (ADR-0876 section 4).
    #keepRowPanel(active: Element | null, visible: RowRange, panels: RowHeights | undefined, rows: HTMLElement[]): void {
        const placement = this.#grid.scroll.placement;
        const { rowKey } = this.#grid.source;
        const kept = this.#grid.rowPanels.keep(active, this.#rowPanelEdges(), (key, was) => {
            const held = this.#grid.inHand.at(was)?.row;
            const index = held !== undefined && distinctKeyOf(held, was, rowKey) === key ? was
                : rowKey === undefined ? undefined : this.#grid.editedRow.positionOfKey(key as RowKey, was); // oxlint-disable-line typescript/no-unsafe-type-assertion -- what a source with a Row Key keeps its rows by is that key
            const heightPx = index === undefined ? undefined : panels?.heightOf(index);
            if (index === undefined || heightPx === undefined) return undefined;
            const above = index < visible.start;
            const topPx = placement.throughPx(visible.start, index);
            // Under a compressed scroll the rows' places are the painted ones' alone (ADR-0053), so one below them stands
            // above instead, where nothing it does makes the content longer.
            return { index, above, heightPx, topPx: this.#grid.scroll.geometry?.isCompressed === true && !above ? -heightPx : topPx };
        });
        if (kept === undefined) return;
        if (kept.above) rows.unshift(kept.element);
        else rows.push(kept.element);
    }

    // The room a held group row leaves among the scrolling rows, a row's height of nothing (ADR-0711).
    #rowRoom(place: number, heightPx: number): HTMLElement {
        for (let at = this.#rowRooms.length; at <= place; at++) {
            const room = this.#grid.root.ownerDocument.createElement('div');
            room.className = 'ex-row-room';
            room.setAttribute('aria-hidden', 'true');
            this.#rowRooms.push(room);
        }
        const room = itemAt(this.#rowRooms, place);
        this.#sizeRow(room, heightPx);
        return room;
    }

    // A row's own height, written on its element where it is not the grid's (ADR-0870): the property itself and not a
    // Geometry Token, which a grid mounted inside one of the row's cells would inherit. Its first line stands where a row
    // of the grid's height has it, and in the middle of one shorter than that.
    #sizeRow(element: HTMLElement, heightPx: number): void {
        const basePx = this.#grid.options.metrics.rowHeightPx;
        const height = heightPx === basePx ? '' : `${String(heightPx)}px`;
        if (element.style.height === height) return;
        element.style.height = height;
        element.style.lineHeight = heightPx < basePx ? height : '';
    }

    // Whether the row at this position in the whole result wears a stripe: the second, the fourth, …, counted in the
    // result and never on the screen, so a stripe stays with its row however far the Viewport scrolls (ADR-0038).
    #stripeAt(index: number): boolean {
        return this.#grid.options.stripeRows && (index & 1) === 1;
    }

    // A position with no row behind it at all: not even a Pinned Column has anything to paint, and
    // aria-busy, because a value that has not arrived must not read as one (ADR-0004, ADR-0033).
    #placeholderRow(index: number): HTMLElement {
        const element = this.#grid.root.ownerDocument.createElement('div');
        element.className = rowClasses({ kind: 'detail', placeholder: true, stripe: this.#stripeAt(index) });
        element.setAttribute('role', 'row');
        element.setAttribute('aria-rowindex', String(this.#grid.headerRowCount + index + 1));
        element.setAttribute('aria-busy', 'true');
        // A Row Heading is a position's label, so a row that has not arrived still has one (ADR-0050).
        const style = this.#grid.rowHeadings.style;
        if (style !== undefined) element.append(this.#grid.rowHeadings.elementOf(this.#grid.rowHeadings.labelAt(index), style, this.#grid.rowHeadings.gapAt(index)));
        return element;
    }

    // The generated stylesheet of a per-cell appearance (ADR-0050, item 15; ADR-0071): one rule per Font, per Fill
    // colour and per line on each side, added the first time a cell asks for one. A stylesheet the root's document
    // adopts, not a `<style>` a Content Security Policy refuses, and after the document's own stylesheets as a `<style>`
    // last in the root was (ADR-0590). Written only when a rule was added.
    #paintAppearanceStyle(): void {
        if (!this.#grid.options.cellPaint.paintsAppearance) {
            this.#appearanceStyle?.detach();
            return;
        }
        const style = this.#appearanceStyle ?? new OwnStyleSheet(this.#grid.root);
        this.#appearanceStyle = style;
        // Rules are only ever added: the stylesheet is written again only when one was.
        const { version, css } = this.#grid.appearances.styles;
        if (version !== this.#appearanceVersion) {
            this.#appearanceVersion = version;
            style.replace(css);
        } else {
            style.follow();
        }
    }

    // A row: the Pinned Columns, then one gap for what is virtualised away to the left, then the scrollable
    // columns on screen (ADR-0004), then a gap for those to the right and the trailing Pinned Columns (ADR-0857). Mid-fling only the pinned cells are painted, and the row says it is busy.
    #rowElement(paint: RowPaint<Row>): { readonly element: HTMLElement; readonly matched: string } {
        const { look } = paint;
        const doc = this.#grid.root.ownerDocument;
        const element = doc.createElement('div');
        // A Placeholder keeps its Kind: a group row that blinked into a detail row mid-fling would be the landmark
        // lying about itself (ADR-0024, ADR-0004).
        element.className = rowClasses({ kind: paint.kind, placeholder: look.placeholder, stripe: look.stripe });
        element.setAttribute('role', 'row');
        element.setAttribute('aria-rowindex', String(this.#grid.headerRowCount + look.index + 1));
        if (this.#grid.options.rowToggle?.depth !== undefined) element.setAttribute('aria-level', String(look.depth + 1));
        if (look.placeholder) element.setAttribute('aria-busy', 'true');
        if (look.heading !== undefined && look.headingStyle !== undefined) {
            const heading = this.#grid.rowHeadings.elementOf(look.heading, look.headingStyle, look.headingGap);
            // Its lower edge is dragged where a height is heard (ADR-0871); a row that has not arrived has none.
            if (look.headingGrip) heading.append(this.#grid.rowResize.grip());
            element.append(heading);
        }
        this.#grid.pressedRows.note(element, look.row, look.index);
        let matched = '';
        const cell = (c: number, pinned: boolean): HTMLElement => {
            const painted = this.#grid.cells.paint(c, pinned, paint);
            matched += markKey(c, painted.mark);
            return painted.element;
        };
        layLine(doc, this.#grid.columnWidths.styles, look.scrollable, cell, part => { element.append(part); });
        return { element, matched };
    }

    // The columns that show repeated values once (ADR-0878), or none.
    #repeatsNow(): RepeatedValues<Row> | undefined {
        if (this.#repeats?.isOf(this.#grid.options.columns) !== true) this.#repeats = RepeatedValues.of(this.#grid.options.columns);
        return this.#repeats;
    }

    // What a painted row wears of its Value Runs, `top` being the first row in sight where it stands: the band's, or the rows'.
    #repeatsAt(repeats: RepeatedValues<Row> | undefined, row: Row, index: number, top: number): RepeatedRow {
        if (repeats === undefined) return noRepeats;
        // In a tree only from a row at the same depth: a parent's value may be a figure of its children, and would join theirs.
        const depth = depthOf(this.#grid.options.rowToggle, row);
        const beside = (at: number, crossed: number): Row | undefined => {
            const other = this.#runsAcross(crossed) ? this.#grid.inHand.at(at)?.row : undefined;
            return other === undefined || depthOf(this.#grid.options.rowToggle, other) !== depth ? undefined : other;
        };
        return repeats.of({ index, row, above: beside(index - 1, index - 1), below: beside(index + 1, index) }, top);
    }

    // Whether a Value Run may go on from the row at a position to the one after it (ADR-0878): not across an open Row Panel, an
    // edge of the Pinned Rows or a page's.
    #runsAcross(index: number): boolean {
        const geometry = defined(this.#grid.scroll.geometry, 'the geometry rows are painted by');
        const page = this.#grid.pager.rows();
        const next = index + 1;
        return index >= 0 && this.#grid.textFit.panelHeights()?.heightOf(index) === undefined && next !== geometry.leadingPinnedCount
            && (geometry.trailingPinnedCount === 0 || next !== geometry.firstTrailingRow) && next !== page?.start
            && (page === undefined || next !== page.start + page.count);
    }

    // The first scrolling row whose first line stands whole below the header, the Pinned Rows and the group rows held there: a row
    // with no more hidden than a quarter of a row of the grid's height, less than stands above a line of text in one (ADR-0878).
    #firstRowInSight(): number {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return 0;
        const whollyPastPx = geometry.leadingBandPx + geometry.heldGroupRowsPx(this.#grid.bands.heldRows) - (this.#grid.options.metrics.rowHeightPx / 4);
        let row = visible.start;
        while (row < visible.start + visible.count - 1 && geometry.scrolledTopPxOf(row, this.#grid.scroll.topPx) < whollyPastPx) row += 1;
        return row;
    }

    /** The pieces of the texts that run over the row's cells (ADR-0874). A cell that wraps, that holds a toggle, a Cell
     * Button, a Cell Icon or a checkbox beside its text or for it, or that is in a Cell State, keeps its text to itself, and so does a Merged Cell (ADR-0877). */
    overhangs(row: Row, index: number, scrollable: ColumnRange | undefined): ReadonlyMap<number, OverhangPiece> {
        const cellPaint = this.#grid.options.cellPaint;
        if (cellPaint.nearestHeldCell === undefined) return noOverhangs;
        const columns = this.#grid.options.columns;
        const places = this.#columnPlaces?.isOf(columns) === true ? this.#columnPlaces : new ColumnPlaces(columns);
        this.#columnPlaces = places;
        return overhangsOf(row, scrollable, places, {
            columns, geometry: this.#grid.columnWidths.styles.geometry, cellPaint, widths: this.#grid.textFit.widths,
            staysIn: (at, resolved, column) => this.#grid.state.mergedCells?.at({ row: index, column }) !== undefined
                || this.#grid.textFit.fitting?.wrapsCell(at, resolved.column.name) === true || this.#grid.options.rowToggle?.column === resolved.column.name
                || this.#grid.buttons.roomPx(at, resolved) > 0 || this.#grid.columnWidths.cellDrawnRoomPx(at, resolved.column) > 0 || resolved.editor?.kind === 'checkbox'
                || (cellPaint.cellState !== undefined && cellPaint.cellState(at, resolved.column) !== 'normal'),
        });
    }

    // Every cell of a Merged Cell but its first is hidden from assistive technology, save the one that stands for the Focus
    // while the first is scrolled away (ADR-0877 section 5). Told as it stands: no row paints again for it (ADR-0003).
    #showMergeNaming(): void {
        const focus = this.#grid.kept.selection.focus;
        const at = focus === undefined ? undefined : this.#grid.painted.naming(focus);
        const naming = focus === undefined || at === undefined || sameCell(at, focus) ? undefined
            : this.at(at.row)?.element.querySelector<HTMLElement>(`#${CSS.escape(this.#grid.painted.idOf(at))}`) ?? undefined; // oxlint-disable-line ex-grid/no-stand-in-default -- a querySelector's null is the absence itself
        if (naming === this.#mergeNaming) return;
        this.#mergeNaming?.setAttribute('aria-hidden', 'true');
        naming?.removeAttribute('aria-hidden');
        this.#mergeNaming = naming;
    }

    // While a cell is edited its editor holds its text, so the part of it over the cells beside it is not shown (ADR-0874).
    // The cells are told so as they stand: no row paints again for an edit (ADR-0003).
    #hideEditedOverhang(): void {
        const edit = this.#grid.editor.open;
        const hidden = new Set<HTMLElement>();
        if (edit !== undefined && !this.#grid.editedRow.away(edit)) {
            for (const { look, overhung } of this.#painted.values()) {
                if (look.index === edit.cell.row) for (const { element, of } of overhung) if (of === edit.cell.column) hidden.add(element);
            }
            for (const element of this.#mergedBelowField(edit.cell)) hidden.add(element);
        }
        for (const element of this.#overhangHidden) if (!hidden.has(element)) element.classList.remove('ex-overhang-edited');
        for (const element of hidden) element.classList.add('ex-overhang-edited');
        this.#overhangHidden = hidden;
    }

    // The painted cells of the Merged Cell at `at` that a field over it does not cover (EditorPlace).
    #mergedBelowField(at: CellPosition): readonly HTMLElement[] {
        const span = spanOf(at, this.#grid.extent);
        const first = span.topRow + this.#grid.editorPlace.spanUnder(at).rowCount;
        if (first > bottomRow(span)) return [];
        return Array.from(this.#painted.values()).filter(({ look }) => look.index >= first && look.index <= bottomRow(span))
            .flatMap(({ element }) => Array.from(element.querySelectorAll<HTMLElement>('.ex-merged')))
            .filter(cell => {
                const column = Number(cell.getAttribute('aria-colindex')) - 1;
                return column >= span.leftColumn && column <= rightColumn(span);
            });
    }
}
