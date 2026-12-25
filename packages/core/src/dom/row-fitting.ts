// The lines of a grid's wrapped cells (ADR-0872): counted for a row nobody has painted, and broken for the cell that is
// painted, by the same arithmetic over the same widths, so a row its source fits is exactly as tall as what it paints.
// A cell wraps by its column's word, or by its own where the Consumer lays cells out one by one (ADR-0873): a Sheet's
// column A holds cells that wrap and cells that do not.

import type { CellTextMetrics } from '../columns/cell-text-metrics';
import type { MeasuredFont } from '../columns/measured-font';
import { hashesWhenOverflowing } from '../columns/overflow-rules';
import { lineCount, paintedLines, type PaintedLines, type WrapGeometry } from '../columns/wrapped-text';
import { drawnRoomPx } from '../cells/cell-drawing';
import { textOf } from '../cells/display-text';
import type { GridRowFit, GridRowFitTerms } from '../source/row-fit';
import { textGeometryOf } from '../text-geometry';
import { finitePositive } from '../viewport/checks';
import { indentWithin, type CellPaint, type GridVerticalAlign } from './cell-paint';
import type { CellWidths } from './cell-widths';
import type { GridColumn, ResolvedColumn } from './grid-column';

/** Widths a line is broken by, and the font they were measured in, where one was. */
export interface LineWidths {
    readonly metrics: CellTextMetrics;
    readonly font: MeasuredFont | undefined;
}

/**
 * The widths wrapped text is broken by, measured when the first cell that wraps is asked about: a grid whose cells may each
 * wrap (ADR-0873), as every Sheet's may, measures no font while none does.
 */
export class LineMetrics {
    readonly #of: string | undefined;
    readonly #read: () => LineWidths;
    #value: LineWidths | undefined;

    private constructor(of: string | undefined, read: () => LineWidths, value: LineWidths | undefined) {
        this.#of = of;
        this.#read = read;
        this.#value = value;
    }

    /** Widths there are already, and the font they were measured in where they were. */
    static known(metrics: CellTextMetrics, font: MeasuredFont | undefined): LineMetrics {
        const widths = { metrics, font };
        return new LineMetrics(undefined, () => widths, widths);
    }

    /** Widths `read` measures; `of` names everything they are measured by. */
    static measured(of: string, read: () => LineWidths): LineMetrics {
        return new LineMetrics(of, read, undefined);
    }

    #widths(): LineWidths {
        this.#value ??= this.#read();
        return this.#value;
    }

    get value(): CellTextMetrics {
        return this.read();
    }

    /** Reads them now, which a font that cannot be read by refuses. */
    read(): CellTextMetrics {
        return this.#widths().metrics;
    }

    /** How wide `text` stands on screen on one line, as near as the widths say: {@link value} never charges it less, and
     * charges it more. */
    paintedWidthPx(text: string, bold: boolean): number {
        const { metrics, font } = this.#widths();
        return font === undefined ? (bold ? metrics.bold : metrics).textWidthPx(text) : font.paintedWidthPx(text, bold);
    }

    /** Whether any cell was laid out by these, so that their font has been read. */
    get isRead(): boolean {
        return this.#value !== undefined;
    }

    /** Whether whatever was laid out by these is laid out the same by `next`: where nothing was, whether it will be. */
    answersAs(next: LineMetrics): boolean {
        const read = this.#value;
        if (read === undefined) return next.#value === undefined && next.#of === this.#of;
        const { metrics, font } = next.#widths();
        return read.metrics.equals(metrics) && (read.font === undefined || font === undefined ? read.font === font : read.font.equals(font));
    }
}

/** What a grid's wrapped cells are laid out by. */
export interface RowFittingTerms<Row> {
    readonly rowHeightPx: number;
    /** The widths of the grid's cells, whose padding a column's text is laid out inside: known before any font is read. */
    readonly cellMetrics: CellTextMetrics;
    /** The widths each cell's text is broken by, in its own font where it has one (ADR-0875). */
    readonly widths: CellWidths;
    /** The grid's columns: the same list while none of them moved. */
    readonly columns: readonly ResolvedColumn<Row>[];
    /** What a row's toggle takes of the column it stands in (ADR-0710), more the deeper its row stands (ADR-0860). */
    readonly toggle: RowToggleRoom<Row> | undefined;
    readonly cellPaint: CellPaint<Row>;
    /** What a Cell Button takes of a cell that carries one (ADR-0734). */
    readonly buttonPx: number;
    /** What a Cell Icon takes of a cell that shows one (ADR-0771). */
    readonly iconPx: number;
}

/** The room a row's toggle keeps in its column's cells. */
export interface RowToggleRoom<Row> {
    readonly column: string;
    /** What a row at the top level keeps, and one more of for each level below it. */
    readonly levelPx: number;
    readonly depthOf: (row: Row) => number;
    /** The Consumer's own function the depths are read from, where it declares one: another one may be another answer. */
    readonly from: unknown;
}

interface WrappedColumn<Row> {
    readonly column: GridColumn<Row>;
    /** The width its lines are broken in; NaN for an Auto column, which has none until its texts are read. */
    readonly roomPx: number;
    readonly maxLines: number | undefined;
    /** Whether the column's own word is that its text wraps. */
    readonly wraps: boolean;
}

/** A cell that wraps. One that shows nothing is one line of nothing, and asks for no width: a Sheet whose empty column wraps
 * reads no font. */
type WrappedCell = { readonly vertical: GridVerticalAlign } & (
    | { readonly text: ''; readonly metrics: undefined; readonly lines: WrapGeometry }
    | { readonly text: string; readonly roomPx: number; readonly metrics: CellTextMetrics; readonly lines: WrapGeometry });

const nothingShown: PaintedLines = Object.freeze({ lines: Object.freeze(['']), cut: false });

// A column's edges are put on Device Pixels, so it may be painted up to one narrower than it declares (ADR-0090): its
// lines are broken a pixel short of it, and no line is ever wider than the cell it stands in.
export const edgePx = 1;

/** The wrapped cells of one grid under one set of widths: immutable, and the same object while none of them moved. */
export class RowFitting<Row> implements GridRowFit<Row> {
    readonly terms: GridRowFitTerms;
    readonly #given: RowFittingTerms<Row>;
    readonly #geometry: WrapGeometry;
    readonly #widths: CellWidths;
    // The columns whose own word is that they wrap, in the grid's order.
    readonly #wrapped: readonly WrappedColumn<Row>[];
    // Those and, where cells are laid out one by one, any other column once a cell of it is asked about.
    readonly #byName: Map<string, WrappedColumn<Row>>;
    // Every column by its name, read once a cell of one that does not wrap by its own word is asked about.
    #resolved: ReadonlyMap<string, ResolvedColumn<Row>> | undefined;
    readonly #cellPaint: CellPaint<Row>;
    readonly #buttonPx: number;
    readonly #iconPx: number;
    readonly #toggle: RowToggleRoom<Row> | undefined;

    private constructor(terms: RowFittingTerms<Row>, wrapped: readonly WrappedColumn<Row>[]) {
        this.#given = terms;
        this.#geometry = terms.widths.plain.lines;
        this.#widths = terms.widths;
        this.#wrapped = wrapped;
        this.#byName = new Map(wrapped.map(each => [each.column.name, each]));
        this.#cellPaint = terms.cellPaint;
        this.#buttonPx = terms.buttonPx;
        this.#iconPx = terms.iconPx;
        this.#toggle = terms.toggle;
        this.terms = Object.freeze({
            rowHeightPx: terms.rowHeightPx, linePitchPx: this.#geometry.linePitchPx, linesInRow: this.#geometry.linesInRow,
            columns: Object.freeze(wrapped.map(({ column, roomPx, maxLines }) =>
                Object.freeze({ column: column.name, roomPx: roomPx - (terms.toggle?.column === column.name ? terms.toggle.levelPx : 0), ...(maxLines === undefined ? {} : { maxLines }) }))),
            get text() { return textGeometryOf(terms.widths.plain.lineMetrics); },
            get boldText() { return textGeometryOf(terms.widths.of({ bold: true }).lineMetrics); },
        });
    }

    /** The wrapped cells under `terms`, `undefined` where none can wrap, and `previous` again where nothing it answers by
     * moved: its identity is what a source and a painted row go by. */
    static of<Row>(terms: RowFittingTerms<Row>, previous: RowFitting<Row> | undefined): RowFitting<Row> | undefined {
        const wrapped: WrappedColumn<Row>[] = [];
        for (const resolved of terms.columns) {
            if (resolved.wrap !== undefined) wrapped.push(wrappedColumn(terms, resolved));
        }
        if (wrapped.length === 0 && terms.cellPaint.cellLayout === undefined) return undefined;
        return previous !== undefined && previous.#answersFor(terms, wrapped) ? previous : new RowFitting(terms, wrapped);
    }

    #answersFor(terms: RowFittingTerms<Row>, wrapped: readonly WrappedColumn<Row>[]): boolean {
        const given = this.#given;
        const held = this.#wrapped;
        return given.rowHeightPx === terms.rowHeightPx && this.#widths === terms.widths
            && this.#cellPaint === terms.cellPaint && this.#buttonPx === terms.buttonPx && this.#iconPx === terms.iconPx
            && this.#toggle?.column === terms.toggle?.column && this.#toggle?.levelPx === terms.toggle?.levelPx && this.#toggle?.from === terms.toggle?.from
            // Where any cell may wrap by its own word, any column's width counts. The lists are not walked: a Sheet's is
            // thousands long, and it asks at every update.
            && (terms.cellPaint.cellLayout === undefined || given.columns === terms.columns)
            && held.length === wrapped.length && wrapped.every(({ column, roomPx, maxLines }, i) => {
                const was = held[i];
                return was !== undefined && was.column.name === column.name && was.column.value === column.value && was.column.format === column.format
                    && was.column.type === column.type && was.roomPx === roomPx && was.maxLines === maxLines;
            });
    }

    /** How far apart the lines stand. */
    get linePitchPx(): number {
        return this.#geometry.linePitchPx;
    }

    /** The tallest a row that shows whole lines stands within `heightPx`; the grid's height where that is all there is. */
    heightPxWithin(heightPx: number): number {
        // A row holds a line a 64th of a pixel short of it, and rows this tall may not be that much taller all together.
        const lines = this.#geometry.linesIn(Math.max(heightPx - (1 / 64), this.terms.rowHeightPx));
        return this.#geometry.heightPxFor(lines);
    }

    readonly heightOf = (row: Row, columns?: Iterable<string>): number | undefined => {
        const { rowHeightPx } = this.terms;
        const { cellAppearance } = this.#cellPaint;
        let heightPx = rowHeightPx;
        for (const wrapped of this.#asked(columns)) {
            const { maxLines = Number.POSITIVE_INFINITY } = wrapped;
            const cell = this.#cellOf(row, wrapped);
            if (cell?.metrics !== undefined) {
                heightPx = Math.max(heightPx, cell.lines.heightPxFor(Math.min(maxLines, lineCount(cell.text, cell.roomPx, cell.metrics, maxLines))));
            } else if (cellAppearance !== undefined) {
                // One line of a font of the cell's own, whatever stands on it (ADR-0875 section 4).
                heightPx = Math.max(heightPx, this.#widths.of(cellAppearance(row, wrapped.column)).lines.heightPxFor(1));
            }
        }
        return heightPx <= rowHeightPx ? undefined : heightPx;
    };

    readonly heightPxForFont = (sizePx: number): number | undefined => {
        finitePositive(sizePx, 'sizePx', 'A font size is a finite, positive number of pixels (ADR-0875).');
        const heightPx = this.#widths.linesOf(sizePx).heightPxFor(1);
        return heightPx <= this.terms.rowHeightPx ? undefined : heightPx;
    };

    /** The width a cell that wraps needs to show its text on the lines the text itself breaks into, for Size to fit
     * (ADR-0016), what stands beside the text not counted; `undefined` for a cell that does not wrap. */
    widthPxFor(row: Row, column: string): number | undefined {
        const wrapped = this.#column(column);
        const cell = wrapped === undefined ? undefined : this.#cellOf(row, wrapped);
        if (cell === undefined) return undefined;
        const { metrics } = cell;
        if (metrics === undefined) return edgePx;
        return cell.text.split(/\r\n|\r|\n/u).reduce((widest, line) => Math.max(widest, metrics.estimatePx(line)), 0) + edgePx;
    }

    /** The lines a cell that wraps paints in a row of `heightPx`, how far apart they stand, how far down they start, and how
     * much of that is by the cell's own word (ADR-0873); `undefined` for a cell that does not wrap: a number among text is
     * shown whole or as `####` (ADR-0016). `widthPx` is the width a Merged Cell stands in, over its column's (ADR-0877). */
    linesOf(row: Row, column: string, heightPx: number, widthPx?: number): (PaintedLines & { readonly pitchPx: number; readonly topPx: number; readonly shiftPx: number }) | undefined {
        // A row lower than the grid's is lower by its user's or its source's word, and shows one line as its other cells do.
        if (heightPx < this.terms.rowHeightPx) return undefined;
        const known = this.#column(column);
        const wrapped = known === undefined || widthPx === undefined ? known : { ...known, roomPx: this.#given.cellMetrics.contentWidthPx(widthPx) - edgePx };
        const cell = wrapped === undefined ? undefined : this.#cellOf(row, wrapped);
        if (cell === undefined) return undefined;
        const { lines } = cell;
        const painted = cell.metrics === undefined ? nothingShown : paintedLines(cell.text, cell.roomPx, cell.metrics, lines.linesIn(heightPx));
        // A text cut short is read from its first line, wherever a text with room stands (ADR-0873).
        const count = painted.lines.length;
        const topPx = lines.topPxFor(count, heightPx, painted.cut ? 'top' : cell.vertical);
        return { ...painted, pitchPx: lines.linePitchPx, topPx, shiftPx: topPx - lines.topPxFor(count) };
    }

    /** Whether the row's cell of `column` wraps. */
    wrapsCell(row: Row, column: string): boolean {
        const wrapped = this.#column(column);
        return wrapped !== undefined && this.#cellOf(row, wrapped) !== undefined;
    }

    // The columns a row's height is asked for: those named, or every one a cell of which may wrap.
    #asked(columns: Iterable<string> | undefined): readonly WrappedColumn<Row>[] {
        if (columns === undefined && this.#cellPaint.cellLayout === undefined) return this.#wrapped;
        const names = columns ?? this.#given.columns.filter(({ paintsValue }) => paintsValue).map(({ column }) => column.name);
        return Array.from(names, name => this.#column(name)).filter(column => column !== undefined);
    }

    // The column a cell of which may wrap, `undefined` where none of its cells can.
    #column(name: string): WrappedColumn<Row> | undefined {
        const known = this.#byName.get(name);
        if (known !== undefined || this.#cellPaint.cellLayout === undefined) return known;
        this.#resolved ??= new Map(this.#given.columns.map(resolved => [resolved.column.name, resolved]));
        const resolved = this.#resolved.get(name);
        if (resolved?.paintsValue !== true) return undefined;
        const made = wrappedColumn(this.#given, resolved);
        this.#byName.set(name, made);
        return made;
    }

    #cellOf(row: Row, { column, roomPx: columnRoomPx, wraps }: WrappedColumn<Row>): WrappedCell | undefined {
        const { cellType, cellAppearance, cellButton, paintedText } = this.#cellPaint;
        const layout = this.#cellPaint.layoutOf(row, column);
        if (!(layout.wrap ?? wraps)) return undefined;
        if (Number.isNaN(columnRoomPx)) {
            throw new TypeError(`cellLayout answers that a cell of column '${column.name}' wraps, and the column declares no width: an Auto width is taken from the text, `
                + 'which leaves nothing to wrap at. Give it a width in pixels (ADR-0872, ADR-0873).');
        }
        if (cellType === undefined ? hashesWhenOverflowing(column.type) : hashesWhenOverflowing(cellType(row, column))) return undefined;
        const { vertical } = layout;
        const plain = textOf(column, row);
        const appearance = cellAppearance?.(row, column);
        const widths = appearance === undefined ? this.#widths.plain : this.#widths.of(appearance);
        const { lines } = widths;
        if (plain === '') return { text: '', metrics: undefined, vertical, lines };
        const metrics = widths.lineMetrics;
        const button = cellButton?.(row, column);
        const togglePx = this.#toggle?.column === column.name ? this.#toggle.levelPx * (1 + this.#toggle.depthOf(row)) : 0;
        // A Cell Button beside its cell takes no room of it (ADR-0774).
        const unindentedPx = columnRoomPx - togglePx - (button === undefined || button.atFocus === true ? 0 : this.#buttonPx)
            - drawnRoomPx(appearance, this.#iconPx);
        const roomPx = unindentedPx - indentWithin(this.#cellPaint.indentPxOf(row, column, layout), unindentedPx + edgePx, this.#given.cellMetrics.fullWidthPx);
        const text = paintedText?.(row, column, roomPx, metrics) ?? plain;
        // A text that fills its cell from edge to edge is one line (ADR-0830).
        return typeof text === 'string' ? { text, roomPx, metrics, vertical, lines } : undefined;
    }
}

function wrappedColumn<Row>(terms: RowFittingTerms<Row>, { column, spec, wrap }: ResolvedColumn<Row>): WrappedColumn<Row> {
    const { width } = spec;
    return {
        column, roomPx: width.isAuto ? Number.NaN : terms.cellMetrics.contentWidthPx(width.fixedPx) - edgePx,
        maxLines: wrap?.maxLines, wraps: wrap !== undefined,
    };
}

/** How far below its place in a row of `linePx`, the least that holds it whole, the one line of a cell stands in a row of
 * `heightPx` (ADR-0873): nothing at the top, nor in a row no taller. */
export function textShiftPx(vertical: GridVerticalAlign, heightPx: number, linePx: number): number {
    const roomPx = Math.max(0, heightPx - linePx);
    return vertical === 'top' ? 0 : vertical === 'bottom' ? roomPx : roomPx / 2;
}
