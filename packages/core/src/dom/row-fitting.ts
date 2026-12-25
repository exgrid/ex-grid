// The lines of a grid's wrapped columns (ADR-0872): counted for a row nobody has painted, and broken for the cell that is
// painted, by the same arithmetic over the same widths, so a row its source fits is exactly as tall as what it paints.

import type { CellTextMetrics } from '../columns/cell-text-metrics';
import { hashesWhenOverflowing } from '../columns/overflow-rules';
import { lineCount, paintedLines, type PaintedLines, WrapGeometry } from '../columns/wrapped-text';
import { textOf } from '../cells/display-text';
import { defined } from '../must';
import type { GridRowFit, GridRowFitTerms } from '../source/row-fit';
import { textGeometryOf } from '../text-geometry';
import type { CellPaint } from './cell-paint';
import type { GridColumn, ResolvedColumn } from './grid-column';

/** What a grid's wrapped columns are laid out by. */
export interface RowFittingTerms<Row> {
    readonly rowHeightPx: number;
    readonly fontSizePx: number;
    /** The widths its text is broken by, with every glyph at its own width where the font was measured. */
    readonly metrics: CellTextMetrics;
    /** The grid's columns, each with the width it declares. */
    readonly columns: readonly { readonly resolved: ResolvedColumn<Row>; readonly widthPx: number }[];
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
    readonly roomPx: number;
    readonly maxLines: number | undefined;
}

// A column's edges are put on Device Pixels, so it may be painted up to one narrower than it declares (ADR-0090): its
// lines are broken a pixel short of it, and no line is ever wider than the cell it stands in.
export const edgePx = 1;

/** The wrapped columns of one grid under one set of widths: immutable, and the same object while none of them moved. */
export class RowFitting<Row> implements GridRowFit<Row> {
    readonly terms: GridRowFitTerms;
    readonly #geometry: WrapGeometry;
    readonly #metrics: CellTextMetrics;
    readonly #wrapped: ReadonlyMap<string, WrappedColumn<Row>>;
    readonly #cellPaint: CellPaint<Row>;
    readonly #buttonPx: number;
    readonly #iconPx: number;
    readonly #toggle: RowToggleRoom<Row> | undefined;

    private constructor(terms: RowFittingTerms<Row>, wrapped: readonly WrappedColumn<Row>[]) {
        this.#geometry = new WrapGeometry(terms.rowHeightPx, terms.fontSizePx);
        this.#metrics = terms.metrics;
        this.#wrapped = new Map(wrapped.map(each => [each.column.name, each]));
        this.#cellPaint = terms.cellPaint;
        this.#buttonPx = terms.buttonPx;
        this.#iconPx = terms.iconPx;
        this.#toggle = terms.toggle;
        this.terms = Object.freeze({
            rowHeightPx: terms.rowHeightPx, linePitchPx: this.#geometry.linePitchPx, linesInRow: this.#geometry.linesInRow,
            columns: Object.freeze(wrapped.map(({ column, roomPx, maxLines }) =>
                Object.freeze({ column: column.name, roomPx: roomPx - (terms.toggle?.column === column.name ? terms.toggle.levelPx : 0), ...(maxLines === undefined ? {} : { maxLines }) }))),
            text: textGeometryOf(terms.metrics), boldText: textGeometryOf(terms.metrics.bold),
        });
    }

    /** The wrapped columns among `terms`, `undefined` where none wraps, and `previous` again where nothing it answers by
     * moved: its identity is what a source and a painted row go by. */
    static of<Row>(terms: RowFittingTerms<Row>, previous: RowFitting<Row> | undefined): RowFitting<Row> | undefined {
        const wrapped = terms.columns.flatMap(({ resolved: { column, wrap }, widthPx }): readonly WrappedColumn<Row>[] =>
            (wrap === undefined ? [] : [{ column, roomPx: terms.metrics.contentWidthPx(widthPx) - edgePx, maxLines: wrap.maxLines }]));
        if (wrapped.length === 0) return undefined;
        return previous?.answersFor(terms, wrapped) === true ? previous : new RowFitting(terms, wrapped);
    }

    private answersFor(terms: RowFittingTerms<Row>, wrapped: readonly WrappedColumn<Row>[]): boolean {
        const held = [...this.#wrapped.values()];
        return this.terms.rowHeightPx === terms.rowHeightPx && this.#geometry.linePitchPx === new WrapGeometry(terms.rowHeightPx, terms.fontSizePx).linePitchPx
            && this.#cellPaint === terms.cellPaint && this.#buttonPx === terms.buttonPx && this.#iconPx === terms.iconPx
            && this.#toggle?.column === terms.toggle?.column && this.#toggle?.levelPx === terms.toggle?.levelPx && this.#toggle?.from === terms.toggle?.from
            && this.#metrics.equals(terms.metrics)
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
        return this.#geometry.heightPxFor(this.#geometry.linesIn(Math.max(heightPx, this.terms.rowHeightPx)));
    }

    /** Whether the column's text wraps. */
    wraps(column: string): boolean {
        return this.#wrapped.has(column);
    }

    readonly heightOf = (row: Row): number | undefined => {
        let lines = 1;
        for (const { column, roomPx, maxLines = Number.POSITIVE_INFINITY } of this.#wrapped.values()) {
            const cell = this.#cellOf(row, column, roomPx);
            if (cell !== undefined) lines = Math.max(lines, Math.min(maxLines, lineCount(cell.text, cell.roomPx, cell.metrics, maxLines)));
        }
        return lines <= this.#geometry.linesInRow ? undefined : this.#geometry.heightPxFor(lines);
    };

    /** The width a row's text needs to stand on the lines it breaks into by itself, without what stands beside it, for Size
     * to fit (ADR-0016); 0 for a cell that does not wrap. */
    widthPxFor(row: Row, column: string): number {
        const { column: wrapped, roomPx } = defined(this.#wrapped.get(column), 'the wrapped column fitted');
        const cell = this.#cellOf(row, wrapped, roomPx);
        if (cell === undefined) return 0;
        const { metrics } = cell;
        return cell.text.split(/\r\n|\r|\n/u).reduce((widest, line) => Math.max(widest, metrics.estimatePx(line)), 0) + edgePx;
    }

    /** The lines a cell of a wrapped column paints in a row of `heightPx`, and how far down they start; `undefined` for a
     * cell that does not wrap: a number among text, which is shown whole or as `####` (ADR-0016). */
    linesOf(row: Row, column: string, heightPx: number): (PaintedLines & { readonly topPx: number }) | undefined {
        const wrapped = this.#wrapped.get(column);
        // A row lower than the grid's is lower by its user's or its source's word, and shows one line as its other cells do.
        const cell = wrapped === undefined || heightPx < this.terms.rowHeightPx ? undefined : this.#cellOf(row, wrapped.column, wrapped.roomPx);
        if (cell === undefined) return undefined;
        const painted = paintedLines(cell.text, cell.roomPx, cell.metrics, this.#geometry.linesIn(heightPx));
        return { ...painted, topPx: this.#geometry.topPxFor(painted.lines.length) };
    }

    /** Whether the row's cell of `column` wraps: every cell of a wrapped column but a number among text. */
    wrapsCell(row: Row, column: string): boolean {
        const wrapped = this.#wrapped.get(column);
        return wrapped !== undefined && this.#cellOf(row, wrapped.column, wrapped.roomPx) !== undefined;
    }

    #cellOf(row: Row, column: GridColumn<Row>, columnRoomPx: number): { readonly text: string; readonly roomPx: number; readonly metrics: CellTextMetrics } | undefined {
        const { cellType, cellAppearance, cellButton, paintedText } = this.#cellPaint;
        if (cellType !== undefined && hashesWhenOverflowing(cellType(row, column))) return undefined;
        const appearance = cellAppearance?.(row, column);
        const metrics = appearance?.bold === true ? this.#metrics.bold : this.#metrics;
        const button = cellButton?.(row, column);
        const togglePx = this.#toggle?.column === column.name ? this.#toggle.levelPx * (1 + this.#toggle.depthOf(row)) : 0;
        // A Cell Button beside its cell takes no room of it (ADR-0774).
        const roomPx = columnRoomPx - togglePx - (button === undefined || button.atFocus === true ? 0 : this.#buttonPx)
            - (appearance?.icon === undefined ? 0 : this.#iconPx);
        // A text that fills its cell from edge to edge is one line (ADR-0830).
        const text = paintedText?.(row, column, roomPx, metrics) ?? textOf(column, row);
        return typeof text === 'string' ? { text, roomPx, metrics } : undefined;
    }
}
