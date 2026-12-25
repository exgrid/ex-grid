// What a Consumer declares about each cell: its Cell State (ADR-0006), and, for one that holds every cell (ADR-0050,
// items 6, 7, 11 and 15; ADR-0051), a cell's own kind, alignment, painted text and appearance, and the text an edit opens on. A Sheet is the
// Consumer this is for: its column `A` holds numbers and text side by side, each formatted as its cell says.
// Each declaration is asked per painted cell, so it is cheap; its identity is the change signal (ADR-0003/0006),
// so a Consumer holds each in a field and hands over a new one when its answers change.

import type { CellAppearance, CellTextMeasure, EdgeBorderOf, FilledText } from '../cells/cell-appearance';
import { defaultChangeHighlightMs } from '../cells/change-highlight';
import type { CellChangedAt } from '../source/cell-change-times';
import type { CellAlign, CellState } from '../paint/cell-classes';
import type { GridDensity } from '../grid-metrics';
import { gridCellMetrics, type GridTextOptions } from '../text-geometry';
import type { ColumnType } from '../query/columns';
import type { GridColumn } from './grid-column';
import { checkedAppearance } from '../paint/row-appearances';

/**
 * A Cell Button (ADR-0734): what a Consumer declares a cell carries at its right edge, as Excel's AutoFilter draws a
 * drop-down in each cell of a table's header row. The grid draws it and notifies its press; what it opens is the
 * Consumer's.
 */
export interface GridCellButton {
    /** The button's accessible name, in the Consumer's words; never empty (ADR-0033). */
    readonly label: string;
    /** Whether what it opens holds a criterion: the button shows a funnel in place of its ▾ (ADR-0501's picture). */
    readonly filtered?: boolean;
    /** The order its column is sorted in, shown as an arrow, beside the funnel when both (ADR-0500's pictures). */
    readonly sorted?: 'ascending' | 'descending';
    /**
     * Whether it is drawn only while its cell is the Focus, and beside the cell in place of inside it, as Excel draws
     * a list's drop-down (ADR-0774): it takes no room from the cell's text. Alt+↓ on the cell presses it, drawn or
     * not. Drawn in every cell that declares one unless given.
     */
    readonly atFocus?: boolean;
}

/** Where a cell's text is placed in it (ADR-0873), in place of what its column and its row's height say. */
export interface GridCellLayout {
    /** Whether the cell's text wraps (ADR-0872), in place of its column's `wrap`. A Number or Date never does: it is shown
     * whole or as `####` (ADR-0016). */
    readonly wrap?: boolean;
    /** Where the text stands in a row taller than the grid's row height: `'top'`, level with where it stands in a row of
     * that height, unless given. In a row of the grid's height all three are one picture. */
    readonly verticalAlign?: GridVerticalAlign;
    /** The room kept clear beside the text, in CSS pixels, on the side it is aligned to; a centred text has none. It
     * narrows what the text is wrapped, cut and judged `####` by. */
    readonly indentPx?: number;
    /** The name of the last column the cell's content is centred across (ADR-0874), from its own on over the cells after
     * it that hold nothing: Excel's Center Across Selection. It is centred in all of them together, whatever its alignment
     * says, and a number is judged `####` by their width. A cell that wraps ignores it. Given only beside
     * `nearestHeldCell`. */
    readonly centerTo?: string;
}

/** Where a text stands between the top and the bottom of its cell (ADR-0873). */
export type GridVerticalAlign = 'top' | 'center' | 'bottom';

/** A cell's layout as the grid takes it: `wrap` is `undefined` where the cell leaves it to its column. */
export interface CellLayout {
    readonly wrap: boolean | undefined;
    readonly vertical: GridVerticalAlign;
    readonly indentPx: number;
    readonly centerTo: string | undefined;
}

/**
 * The indent a text is painted at where its column leaves it `roomPx`, whatever else stands beside it taken off (ADR-0873's note
 * of 2026-12-25): its own, or as much of it as leaves an em, `emPx`, where the sign that the text is cut can stand.
 */
export function indentWithin(indentPx: number, roomPx: number, emPx: number): number {
    return Math.max(0, Math.min(indentPx, roomPx - emPx));
}

const plainLayout: CellLayout = Object.freeze({ wrap: undefined, vertical: 'top', indentPx: 0, centerTo: undefined });

/** The per-cell declarations of a grid's options. */
export interface CellPaintOptions<Row> {
    /**
     * Cell Metadata (ADR-0006): asked for by (row, column) and answered as one of the five states the grid
     * understands, which it paints as a class and does not interpret further. The Consumer maps its own vocabulary
     * onto these five on the way in; a state nobody declared is refused rather than painted as an ordinary cell.
     * Its identity is the change signal, as a row's is (ADR-0003): hand a new function when the metadata changes,
     * because the same one answering otherwise leaves the states on screen where they are.
     */
    readonly cellState?: (row: Row, column: GridColumn<Row>) => CellState;
    /** A cell's kind (ADR-0050, item 6), in place of its column's: a Number or Date is right-aligned and becomes
     * `####` when it does not fit (ADR-0016); Text and Boolean show whole. */
    readonly cellType?: (row: Row, column: GridColumn<Row>) => ColumnType;
    /** A cell's alignment (ADR-0050, item 7), in place of its column's. */
    readonly cellAlign?: (row: Row, column: GridColumn<Row>) => CellAlign;
    /** Where a cell's text is placed in it (ADR-0873): whether it wraps, where it stands in a row taller than the
     * others, and how far it is indented; `undefined` for a cell that leaves all three to its column. Asked for each
     * painted value cell as `cellAlign` is. A row grows to the lines of the cells that wrap where the grid's source fits
     * its rows, as it does for a wrapped column (ADR-0872). Its identity is the change signal, as `cellState`'s is. */
    readonly cellLayout?: (row: Row, column: GridColumn<Row>) => GridCellLayout | undefined;
    /** The nearest cell of a row that holds something (ADR-0874): the name of the first column at `column`, or beyond it
     * `toward` the left or the right, whose cell does; `undefined` where none is. Declaring it lets a text too long for its
     * cell run on over the cells beside it that hold nothing, as a sheet's does; without it every text ends in its own cell.
     * A column that is hidden is none of the grid's, so it is never answered. Asked for each painted row, several times, so
     * it is cheap. Its identity is the change signal, as `cellState`'s is; a cell that came to hold something is a new row
     * instance. */
    readonly nearestHeldCell?: (row: Row, column: GridColumn<Row>, toward: 'left' | 'right') => string | undefined;
    /**
     * A cell's painted text (ADR-0050, item 11), or `undefined` for the value's own: asked with the column's
     * content width and the metrics the grid judges `####` by, so the Consumer can fit its text as Excel fits
     * General. A Number or Date still becomes `####` when what it answers does not fit. Only the painted cell
     * changes: copy, the editor and an Auto width read the value's own text, and where the two differ the
     * cell's accessible name is the value's text (ADR-0016, ADR-0033). A text that fills the column, as an
     * accounting format's does, is given in its two parts with the character repeated between them
     * ({@link FilledText}, ADR-0830).
     */
    readonly paintedText?: (row: Row, column: GridColumn<Row>, contentWidthPx: number, metrics: CellTextMeasure) => string | FilledText | undefined;
    /** A cell's Font, Fill and Borders (ADR-0050, item 15; ADR-0071), painted through generated classes. */
    readonly cellAppearance?: (row: Row, column: GridColumn<Row>) => CellAppearance;
    /** Which line is drawn where two cells record different lines on their shared edge; the upper (left)
     * cell's unless given. */
    readonly edgeBorder?: EdgeBorderOf;
    /** The Cell Editor's Font and Fill, where the editor looks unlike the cell (ADR-0050, item 15): a Sheet's
     * Number Format colour paints the formatted Value, not the Entry the editor shows (ADR-0071). The cell's
     * own `cellAppearance` unless given. */
    readonly editorAppearance?: (row: Row, column: GridColumn<Row>) => CellAppearance;
    /** The text an edit opens on (ADR-0051), or `undefined` for the value's: on a Sheet the Entry, so F2 on a
     * Formula's cell shows `=A1*2` rather than its Value. Typing still replaces the cell's text. */
    readonly editorText?: (row: Row, column: GridColumn<Row>) => string | undefined;
    /**
     * The Change Highlight (ADR-0068): when a value cell's shown value last changed, in milliseconds since the epoch
     * on the clock the grid reads, the page's `performance.timeOrigin + performance.now()` (the `GridClock` an
     * `InMemoryGridSource` stamps its changes with unless given another), asked by (row, column name) as `cellState` is, or `undefined` for a cell that did not
     * change. A value cell is painted with the class `ex-changed` while the time is before the answer plus
     * `changeHighlightDuration`, and the class is taken away in one step when that time comes: the grid keeps one
     * timer, for the earliest end among the marks it painted, and paints again only the rows whose marks end.
     * Nothing animates, and no live region announces a mark. An Action, Template or Mark cell is not asked. The grid
     * never compares values itself; a source with a Row Key offers one as its `cellChangedAt`. Its identity is the
     * change signal, as `cellState`'s is: hand a new one when the change times do.
     */
    readonly cellChangedAt?: CellChangedAt<Row>;
    /** How long a Change Highlight lasts after the change time `cellChangedAt` answers, in milliseconds: one second
     * unless given (ADR-0068). Zero marks only a change time still to come; a negative or endless one is refused. The
     * mark's colour is the Visual Token `--ex-change-highlight-background`, never an option (ADR-0027). */
    readonly changeHighlightDuration?: number;
    /**
     * A cell's Cell Button (ADR-0734), or `undefined` for none: asked for each painted value cell as `cellState` is,
     * never for an Action, Template or Mark cell. The button stands in the cell's right padding band, and the cell's
     * text keeps out from under it: `paintedText` is asked with, and `####` judged by, the room beside it. Its press
     * reaches `onCellButtonPress`. Its identity is the change signal, as `cellState`'s is: hand a new function when
     * the buttons, or what they show, change.
     */
    readonly cellButton?: (row: Row, column: GridColumn<Row>) => GridCellButton | undefined;
}

/** The per-cell declarations taken and checked, one instance while none of them changed. */
export class CellPaint<Row> {
    /** No declaration: every cell is painted by its column. */
    static empty<Row>(): CellPaint<Row> {
        return new CellPaint<Row>({}, defaultChangeHighlightMs);
    }

    readonly cellState: CellPaintOptions<Row>['cellState'];
    readonly cellType: CellPaintOptions<Row>['cellType'];
    readonly cellAlign: CellPaintOptions<Row>['cellAlign'];
    readonly cellLayout: CellPaintOptions<Row>['cellLayout'];
    readonly nearestHeldCell: CellPaintOptions<Row>['nearestHeldCell'];
    readonly paintedText: CellPaintOptions<Row>['paintedText'];
    readonly cellAppearance: CellPaintOptions<Row>['cellAppearance'];
    readonly edgeBorder: EdgeBorderOf | undefined;
    readonly editorAppearance: CellPaintOptions<Row>['editorAppearance'];
    readonly editorText: CellPaintOptions<Row>['editorText'];
    readonly cellChangedAt: CellPaintOptions<Row>['cellChangedAt'];
    readonly changeHighlightDuration: number;
    readonly cellButton: CellPaintOptions<Row>['cellButton'];

    private constructor(options: CellPaintOptions<Row>, changeHighlightDuration: number) {
        this.cellState = options.cellState;
        this.cellType = options.cellType;
        this.cellAlign = options.cellAlign;
        this.cellLayout = options.cellLayout;
        this.nearestHeldCell = options.nearestHeldCell;
        this.paintedText = options.paintedText;
        this.cellAppearance = options.cellAppearance;
        this.edgeBorder = options.edgeBorder;
        this.editorAppearance = options.editorAppearance;
        this.editorText = options.editorText;
        this.cellChangedAt = options.cellChangedAt;
        this.changeHighlightDuration = changeHighlightDuration;
        this.cellButton = options.cellButton;
    }

    /** The declarations in `options`, checked as an untyped caller may hand them; `previous` again while every
     * one is the same function, so nothing is painted again for a render that changed none of them. */
    static take<Row>(options: CellPaintOptions<Row>, previous: CellPaint<Row>): CellPaint<Row> {
        // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
        const { cellState, cellType, cellAlign, cellLayout, nearestHeldCell, paintedText, cellAppearance, edgeBorder, editorAppearance, editorText, cellChangedAt, changeHighlightDuration, cellButton }: {
            readonly cellState?: unknown; readonly cellType?: unknown; readonly cellAlign?: unknown; readonly cellLayout?: unknown; readonly nearestHeldCell?: unknown; readonly paintedText?: unknown; readonly cellAppearance?: unknown;
            readonly edgeBorder?: unknown; readonly editorAppearance?: unknown; readonly editorText?: unknown; readonly cellChangedAt?: unknown;
            readonly changeHighlightDuration?: unknown; readonly cellButton?: unknown;
        } = options;
        const given = { cellState, cellType, cellAlign, cellLayout, nearestHeldCell, paintedText, cellAppearance, edgeBorder, editorAppearance, editorText, cellChangedAt, cellButton };
        for (const [name, value] of Object.entries(given)) {
            if (value !== undefined && typeof value !== 'function') {
                throw new TypeError(`${name} is a function (${name === 'cellState' ? 'ADR-0006' : name === 'cellChangedAt' ? 'ADR-0068' : name === 'cellButton' ? 'ADR-0734' : name === 'cellLayout' ? 'ADR-0873' : name === 'nearestHeldCell' ? 'ADR-0874' : 'ADR-0050'}).`);
            }
        }
        if (changeHighlightDuration !== undefined && (typeof changeHighlightDuration !== 'number' || !Number.isFinite(changeHighlightDuration) || changeHighlightDuration < 0)) {
            throw new RangeError('changeHighlightDuration is a finite number of zero or more milliseconds: a mark cannot end before the change it '
                + `marks, and one that never ends would hide every later change (ADR-0068), not ${typeof changeHighlightDuration === 'number' ? String(changeHighlightDuration) : typeof changeHighlightDuration}.`);
        }
        const duration = changeHighlightDuration ?? defaultChangeHighlightMs;
        return previous.cellState === cellState && previous.cellType === cellType && previous.cellAlign === cellAlign && previous.cellLayout === cellLayout && previous.nearestHeldCell === nearestHeldCell && previous.paintedText === paintedText
            && previous.cellAppearance === cellAppearance && previous.edgeBorder === edgeBorder
            && previous.editorAppearance === editorAppearance && previous.editorText === editorText
            && previous.cellChangedAt === cellChangedAt && previous.changeHighlightDuration === duration
            && previous.cellButton === cellButton
            ? previous
            : new CellPaint(options, duration);
    }

    /** Whether rows painted under `other` paint as under these: only the declarations a row reads are compared, so
     * a new `editorText` or `editorAppearance` paints no row again (ADR-0003). */
    paintsRowsAs(other: CellPaint<Row>): boolean {
        return other === this || (other.cellState === this.cellState && other.cellType === this.cellType && other.cellAlign === this.cellAlign
            && other.cellLayout === this.cellLayout && other.nearestHeldCell === this.nearestHeldCell
            && other.paintedText === this.paintedText && other.cellAppearance === this.cellAppearance && other.edgeBorder === this.edgeBorder
            && other.cellChangedAt === this.cellChangedAt && other.cellButton === this.cellButton
            && (this.cellChangedAt === undefined || other.changeHighlightDuration === this.changeHighlightDuration));
    }

    /** Where the cell's text is placed, checked as an untyped caller may answer it. */
    layoutOf(row: Row, column: GridColumn<Row>): CellLayout {
        const declared: unknown = this.cellLayout?.(row, column);
        if (declared === undefined) return plainLayout;
        if (typeof declared !== 'object' || declared === null) {
            throw new TypeError(`cellLayout answers an object of wrap, verticalAlign, indentPx and centerTo, or undefined, not ${JSON.stringify(declared)} for column "${column.name}" (ADR-0873).`);
        }
        const { wrap, verticalAlign, indentPx, centerTo }: { readonly wrap?: unknown; readonly verticalAlign?: unknown; readonly indentPx?: unknown; readonly centerTo?: unknown } = declared;
        if (wrap !== undefined && typeof wrap !== 'boolean') throw new TypeError(`cellLayout answers wrap as true or false (column "${column.name}", ADR-0873).`);
        if (verticalAlign !== undefined && verticalAlign !== 'top' && verticalAlign !== 'center' && verticalAlign !== 'bottom') {
            throw new TypeError(`cellLayout answers verticalAlign as 'top', 'center' or 'bottom' (column "${column.name}", ADR-0873).`);
        }
        if (indentPx !== undefined && (typeof indentPx !== 'number' || !Number.isFinite(indentPx) || indentPx < 0)) {
            throw new RangeError(`cellLayout answers indentPx as a finite number of zero or more pixels (column "${column.name}", ADR-0873).`);
        }
        if (centerTo !== undefined && typeof centerTo !== 'string') throw new TypeError(`cellLayout answers centerTo as a column's name (column "${column.name}", ADR-0874).`);
        if (centerTo !== undefined && this.nearestHeldCell === undefined) {
            throw new TypeError(`cellLayout answers centerTo, and the grid declares no nearestHeldCell: it cannot know which cells hold nothing (column "${column.name}", ADR-0874).`);
        }
        return { wrap, vertical: verticalAlign ?? plainLayout.vertical, indentPx: indentPx ?? plainLayout.indentPx, centerTo };
    }

    /** What the indent of `layout` takes of the cell's width: nothing where the text is centred, which no indent moves
     * (ADR-0873). */
    indentPxOf(row: Row, column: GridColumn<Row>, layout: CellLayout): number {
        return layout.indentPx === 0 || this.alignOf(row, column) === 'center' ? 0 : layout.indentPx;
    }

    /** The cell's alignment as it is declared: its own, else its column's, `'auto'` where neither says. */
    alignOf(row: Row, column: GridColumn<Row>): CellAlign {
        return this.cellAlign === undefined ? column.align ?? 'auto' : this.cellAlign(row, column); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0006: a column that declares no alignment aligns by its type
    }

    /** The cell's appearance as the Consumer answers it, checked; none where it declares none. */
    appearanceOf(row: Row, column: GridColumn<Row>): CellAppearance | undefined {
        return this.cellAppearance === undefined ? undefined : checkedAppearance(this.cellAppearance(row, column));
    }

    /** Whether any cell is asked for an appearance. */
    get paintsAppearance(): boolean {
        return this.cellAppearance !== undefined || this.editorAppearance !== undefined;
    }
}

/** The Cell Metrics a grid of `density` judges its cells by (ADR-0016, ADR-0028), for a Consumer that sizes its
 * columns in the grid's digits before the grid is drawn, as a Sheet sizes Excel's 8.43 characters. A grid given a
 * `font` judges by that font's widths, read in its `document` (ADR-0630): give the two here and the measure is the
 * one that grid charges. */
export function cellTextMeasure(density: GridDensity, options: Pick<GridTextOptions, 'font' | 'document' | 'presentationDefaults'> = {}): CellTextMeasure {
    return gridCellMetrics({ ...options, density });
}
