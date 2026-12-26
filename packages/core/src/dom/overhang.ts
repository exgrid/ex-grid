// The Overhang (ADR-0874): the part of a cell's text that stands over the empty cells beside it, where the Consumer says
// which cells hold something. A text's box is worked out once per painted row, in the columns' own pixels, and every
// painted cell it lies over is handed the same box, moved by the distance between the two cells: each paints the part
// that is inside it. So the cell the text is of need not be painted, a frozen column's edge cuts nothing it should not,
// and each cell's Fill, Borders and Selection stay its own.

import type { ColumnGeometry, ColumnRange } from '../columns/column-geometry';
import { textOf } from '../cells/display-text';
import { itemAt } from '../must';
import type { CellPaint, GridVerticalAlign } from './cell-paint';
import type { CellWidths } from './cell-widths';
import type { ResolvedColumn } from './grid-column';

/** What one painted cell shows of a text that runs over cells. */
export interface OverhangPiece {
    /** The column of the cell the text is of. */
    readonly of: number;
    readonly text: string;
    /** The text's box, from this cell's left edge. */
    readonly leftPx: number;
    readonly widthPx: number;
    readonly align: 'left' | 'center' | 'right';
    /** Where the cell the text is of places it in its row's height (ADR-0873). */
    readonly vertical: GridVerticalAlign;
    /** Whether the text runs on over the next cell too, so that no gridline is drawn between the two. */
    readonly runsOn: boolean;
    /** Whether all the room it has shows no more than its beginning. */
    readonly isCut: boolean;
}

/** What a grid's texts run on by: the same for every row of one pass. */
export interface OverhangTerms<Row> {
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly geometry: ColumnGeometry;
    readonly cellPaint: CellPaint<Row>;
    /** The widths each cell is judged by, and those a text's end is worked out by, with every glyph at its own width where
     * the font was measured. */
    readonly widths: CellWidths;
    /** Whether the row's cell in the column wraps (ADR-0873), or holds more than its text: a toggle, a button, an icon, a
     * Cell State, or is merged with others (ADR-0877). The text of such a cell stays in it. */
    readonly staysIn: (row: Row, column: ResolvedColumn<Row>, at: number) => boolean;
}

interface Span {
    readonly fromPx: number;
    readonly toPx: number;
}

const noPieces: ReadonlyMap<number, OverhangPiece> = new Map();

/** Finds the columns the names a Consumer answers stand at, for one list of columns. */
export class ColumnPlaces<Row> {
    readonly #columns: readonly ResolvedColumn<Row>[];
    #byName: ReadonlyMap<string, number> | undefined;

    constructor(columns: readonly ResolvedColumn<Row>[]) {
        this.#columns = columns;
    }

    isOf(columns: readonly ResolvedColumn<Row>[]): boolean {
        return this.#columns === columns;
    }

    /** The place of the column `name`, which `asked` answered. */
    of(name: string, asked: string): number {
        this.#byName ??= new Map(this.#columns.map(({ column }, place) => [column.name, place]));
        const place = this.#byName.get(name);
        if (place === undefined) throw new RangeError(`${asked} answers the name of one of the grid's columns, and '${name}' is not one (ADR-0874).`);
        return place;
    }
}

/**
 * The pieces of the texts that run over cells in `row`, by the painted column each is shown in; none for a grid whose
 * Consumer does not say which cells hold something.
 */
export function overhangsOf<Row>(row: Row, scrollable: ColumnRange | undefined, places: ColumnPlaces<Row>, terms: OverhangTerms<Row>): ReadonlyMap<number, OverhangPiece> {
    const { columns, geometry, cellPaint } = terms;
    const { nearestHeldCell } = cellPaint;
    const count = columns.length;
    if (nearestHeldCell === undefined || count === 0) return noPieces;
    // The nearest held cell at `place` or beyond it, which the Consumer knows without the grid walking there.
    const held = (place: number, toward: 'left' | 'right'): number | undefined => {
        if (place < 0 || place >= count) return undefined;
        const answered: unknown = nearestHeldCell(row, itemAt(columns, place).column, toward);
        if (answered === undefined) return undefined;
        if (typeof answered !== 'string') throw new TypeError('nearestHeldCell answers a column\'s name, or undefined for none (ADR-0874).');
        const at = places.of(answered, 'nearestHeldCell');
        if (toward === 'left' ? at > place : at < place) {
            throw new RangeError(`nearestHeldCell answers a column at '${itemAt(columns, place).column.name}' or beyond it toward the ${toward}, not '${answered}' (ADR-0874).`);
        }
        return at;
    };
    const pieces = new Map<number, OverhangPiece>();
    const span = (first: number, end: number): void => {
        if (first >= end) return;
        // From the held cell left of the first painted one, whose text may reach it, to the one right of the last.
        const outside = held(first - 1, 'left');
        let at = outside ?? held(first, 'right');
        let before = outside === undefined ? undefined : held(outside - 1, 'left');
        while (at !== undefined) {
            const next = held(at + 1, 'right');
            // Between two cells that hold something there is nowhere to run to, which is every cell of a full table.
            if (next !== at + 1 || before !== at - 1) piecesOfCell(row, { at, before, next }, { first, end }, places, terms, pieces);
            if (at >= end) return;
            before = at;
            at = next;
        }
    };
    span(0, geometry.pinnedCount);
    if (scrollable !== undefined) span(scrollable.start, scrollable.start + scrollable.count);
    span(geometry.firstTrailing, count);
    return pieces;
}

// The pieces painted from `first` up to `end` of the text of the cell `at`, whose nearest cells holding something are
// `before` and `next`.
function piecesOfCell<Row>(
    row: Row, { at, before, next }: { readonly at: number; readonly before: number | undefined; readonly next: number | undefined },
    { first, end }: { readonly first: number; readonly end: number },
    places: ColumnPlaces<Row>, { columns, geometry, cellPaint, widths, staysIn }: OverhangTerms<Row>, pieces: Map<number, OverhangPiece>,
): void {
    const resolved = itemAt(columns, at);
    const { column } = resolved;
    if (!resolved.paintsValue) return;
    const layout = cellPaint.layoutOf(row, column);
    const across = layout.centerTo === undefined ? undefined : Math.min(places.of(layout.centerTo, 'cellLayout'), (next ?? columns.length) - 1); // the cells centred across stop before one that holds something
    if (across !== undefined && across < at) throw new RangeError(`cellLayout answers centerTo as a column at '${column.name}' or after it (ADR-0874).`);
    const last = across ?? at;
    const type = cellPaint.cellType === undefined ? column.type : cellPaint.cellType(row, column);
    // Only a text runs on. A number is whole or `####` in the room it has (ADR-0016), and like a boolean has more room only
    // where it is centred across several cells.
    if (type !== 'text' && last === at) return;
    const declared = cellPaint.alignOf(row, column);
    const align = across !== undefined ? 'center' : declared === 'auto' ? 'left' : declared;
    const free = (align !== 'right' && next !== at + 1 && at + 1 < columns.length) || (align !== 'left' && before !== at - 1 && at > 0);
    if (last === at && !free) return;
    if (staysIn(row, resolved, at)) return;

    const appearance = cellPaint.cellAppearance?.(row, column);
    const own = widths.of(appearance);
    const { cellHorizontalPaddingPx: paddingPx } = own.measure;
    const indentPx = across === undefined ? cellPaint.indentPxOf(row, column, layout) : 0;
    const leftOf = (place: number): number => geometry.offsetPxOf(place);
    const rightOf = (place: number): number => leftOf(place) + geometry.widthPxOf(place);
    const cell: Span = { fromPx: leftOf(at) + paddingPx + (align === 'left' ? indentPx : 0), toPx: rightOf(last) - paddingPx - (align === 'right' ? indentPx : 0) };
    const roomPx = Math.max(0, cell.toPx - cell.fromPx);
    const text = cellPaint.paintedText?.(row, column, roomPx, own.measure) ?? textOf(column, row);
    // One that fills its cell from edge to edge keeps to it (ADR-0830).
    if (typeof text !== 'string') return;
    // One line, its white space as the browser collapses it.
    const line = text.replaceAll(/[\t\n\f\r ]+/gu, ' ').trim();
    if (line === '') return;
    // What the text is charged, which is never less than it takes, and what it takes on screen as near as the widths say.
    let textPx = own.metrics.textWidthPx(line);
    let paintedPx = textPx;
    if (type !== 'text' && textPx > roomPx) return;
    if (textPx > roomPx) {
        // The preset's widths charge a text no less than it takes, so only one they find too long is worth a font read.
        textPx = own.lineMetrics.textWidthPx(line);
        paintedPx = own.paintedWidthPx(line);
    }
    const runsOver = textPx > roomPx;
    if (!runsOver && last === at) return;

    // How far it may go: to the next cell that holds something on the sides it runs to, or the grid's edge.
    const room: Span = !runsOver ? cell : {
        fromPx: align === 'left' ? cell.fromPx : before === undefined ? leftOf(0) + paddingPx : rightOf(before) + paddingPx,
        toPx: align === 'right' ? cell.toPx : next === undefined ? rightOf(columns.length - 1) - paddingPx : leftOf(next) - paddingPx,
    };
    const { box, side } = boxIn(room, align, (cell.fromPx + cell.toPx) / 2, paintedPx);
    // Every cell the text may reach has a piece of it; the gridlines that go are those it does reach.
    // An italic face is a little wider than the upright one its widths are read from (1.1% for Inter's), so a text in one that
    // is found to end just short of a gridline may stand on it.
    const takesPx = appearance?.italic === true ? paintedPx * italicWidening : paintedPx;
    const painted = standsIn(box, side, takesPx);
    const reached = standsIn(box, side, Math.max(textPx, takesPx));
    const covers = (place: number): boolean => (place >= at && place <= last) || (leftOf(place) < reached.toPx && rightOf(place) > reached.fromPx);
    const crosses = (edgePx: number): boolean => painted.fromPx < edgePx && painted.toPx > edgePx;
    const until = Math.min(end, next ?? columns.length);
    for (let place = Math.max(first, align === 'left' ? at : before === undefined ? 0 : before + 1); place < until; place++) {
        if (!covers(place)) continue;
        pieces.set(place, {
            of: at, text, leftPx: box.fromPx - leftOf(place), widthPx: box.toPx - box.fromPx, align: side, vertical: layout.vertical,
            runsOn: (place >= at && place < last) || crosses(rightOf(place)), isCut: textPx > box.toPx - box.fromPx,
        });
    }
}

// How much wider than its upright letters an italic text is taken to be painted, where a gridline is at stake.
const italicWidening = 1.02;

// What a text of `textPx` takes of its box, at the side it stands at.
function standsIn(box: Span, side: 'left' | 'center' | 'right', textPx: number): Span {
    const shownPx = Math.min(textPx, box.toPx - box.fromPx);
    const fromPx = side === 'left' ? box.fromPx : side === 'right' ? box.toPx - shownPx : (box.fromPx + box.toPx - shownPx) / 2;
    return { fromPx, toPx: fromPx + shownPx };
}

// Where a text of `textPx` stands in the room it has, and the side of its box it stands at. A centred text keeps its
// middle where both sides have room, and otherwise stands as near it as the room allows. One too long for all of it is
// read from its beginning, whatever its alignment.
function boxIn(room: Span, align: 'left' | 'center' | 'right', middlePx: number, textPx: number): { readonly box: Span; readonly side: 'left' | 'center' | 'right' } {
    if (textPx > room.toPx - room.fromPx) return { box: room, side: 'left' };
    if (align !== 'center') return { box: room, side: align };
    const beforePx = middlePx - room.fromPx;
    const afterPx = room.toPx - middlePx;
    const reachPx = Math.min(beforePx, afterPx);
    return reachPx >= textPx / 2 ? { box: { fromPx: middlePx - reachPx, toPx: middlePx + reachPx }, side: 'center' }
        : { box: room, side: beforePx < afterPx ? 'left' : 'right' };
}
