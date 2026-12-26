// Painting one cell. A value is painted as its column's text where that fits, or as `####` where a number does not (ADR-0016); with it
// its look (ADR-0050), its lines (ADR-0872), its place in its row (ADR-0873), the pieces of a text that runs over cells (ADR-0874) and
// of a Merged Cell (ADR-0877), its drawings (ADR-0771) and its controls. An Action, Mark or Template cell paints no value.

import { markLabelIds } from '../chrome/mark-words';
import type { ColumnRange } from '../columns/column-geometry';
import { hashesWhenOverflowing, decideOverflow, type OverflowDecision } from '../columns/overflow-rules';
import { changeHighlightShowingUntil } from '../cells/change-highlight';
import { textFor } from '../cells/display-text';
import type { CellAppearance, FilledText, CellTextMeasure } from '../cells/cell-appearance';
import { defined, itemAt } from '../must';
import { cellClasses, type CellTone, type MatchMark } from '../paint/cell-classes';
import { isFirstOf, mergedClasses, type MergedPiece } from './merged-paint';
import type { OverhangPiece } from './overhang';
import type { TextWidths } from './cell-widths';
import { textShiftPx } from './row-fitting';
import { rowMarkBox } from './grid-marks';
import type { GridColumn } from './grid-column';
import { drawnRoomPx } from '../cells/cell-drawing';
import { barElements, iconElement, markElement, sparklineElement } from './cell-drawing';
import { indentWithin, type CellLayout, type GridCellButton } from './cell-paint';
import type { ColumnType } from '../query/columns';
import type { CellDrawing, RowAppearance } from '../paint/row-appearances';
import { writeStyle } from './own-styles';
import type { GridHost } from './grid-host';
import type { MatchMarks } from './find-and-replace';
import { markKey, type RowPaint } from './row-paint';

/** What painting a cell asks of the grid. */
export type CellPainterHost<Row> = Pick<GridHost<Row>,
    'appearances' | 'buttons' | 'columnWidths' | 'ids' | 'labelOf' | 'markPresses' | 'options' | 'popovers' | 'root'
    | 'templateCells' | 'textFit'>;

// The column a row's current match is judged at in the column `c`: a merge's is its first (ADR-0877), so that every cell of it
// wears the mark.
const currentIn = (merged: MergedPiece | undefined, c: number, current: number): number =>
    (merged !== undefined && merged.range.leftColumn === current ? c : current);

// What stands beside a cell's text, summed once for its Auto width and for whether it fits: a toggle's place (ADR-0710), the
// band of a Cell Button (ADR-0734 section 2), the room of a Cell Icon and a Cell Sparkline (ADR-0771 section 3, ADR-0956) and
// the indent (ADR-0873).
export const besideTextPx = ({ togglePx, buttonPx, drawnPx, indentPx }: { readonly togglePx: number; readonly buttonPx: number; readonly drawnPx: number; readonly indentPx: number }): number =>
    togglePx + buttonPx + drawnPx + indentPx;

/** What a cell that paints its value holds, and how it fits (ADR-0016). */
interface CellFit {
    readonly value: unknown;
    /** The value as text: its accessible name. */
    readonly text: string;
    /** What it paints where that fits: the text, or what the Consumer paints in its place (ADR-0050). */
    readonly painted: string;
    /** What it paints in two parts, with a character repeated between them (ADR-0830). */
    readonly filled: FilledText | undefined;
    readonly numeric: boolean;
    readonly toggles: boolean;
    readonly button: GridCellButton | undefined;
    readonly layout: CellLayout;
    /** The indent it is painted at. */
    readonly indentPx: number;
    /** The widths of the font its text is painted in (ADR-0875). */
    readonly widths: TextWidths;
    /** The width its column declares, or its Merged Cell's columns do. */
    readonly columnPx: number;
    /** What stands beside its text there. */
    readonly besidePx: number;
    /** The one less the other. */
    readonly widthPx: number;
    readonly decision: OverflowDecision;
}

/** A column's tone rule's answer about a value, refused by the column's name where it is no tone (ADR-0006). */
function toneOf<Row>(column: GridColumn<Row>, value: unknown): CellTone {
    const tone: unknown = defined(column.tone, 'a tone rule')(value);
    if (tone !== 'none' && tone !== 'positive' && tone !== 'negative') {
        throw new RangeError(`Column '${column.name}': its tone rule answered ${JSON.stringify(tone)} for ${JSON.stringify(value)}; a tone is none, positive or negative (ADR-0006).`);
    }
    return tone;
}

const columnTypes: ReadonlySet<string> = new Set(['text', 'number', 'date', 'boolean']);

/** A cell's kind as `cellType` answered it, checked where it arrives: one that is not a kind is refused by name
 * rather than painted as some other (ADR-0050, item 6). */
function checkedType(type: ColumnType): ColumnType {
    const given: unknown = type;
    if (typeof given !== 'string' || !columnTypes.has(given)) {
        throw new TypeError(`cellType answers text, number, date or boolean, not ${String(given)} (ADR-0050, item 6).`);
    }
    return type;
}

/** Paints the cells of a row: a value's text judged against its column's width, or a control. */
export class CellPainter<Row> {
    readonly #grid: CellPainterHost<Row>;

    constructor(grid: CellPainterHost<Row>) {
        this.#grid = grid;
    }

    // The Match Mark a painted cell wears (ADR-0332 §4): only on a cell Find can land on, which a column with
    // no value of its own to search is not, judged by its displayed text where the caller has it.
    // An Action or Mark cell carries no value and is never marked. The reference rule skips a column that is not
    // queryable, as `GridSource.from` finds in none; a Consumer's rule is asked about every other cell, since the
    // Consumer's own Find says where a step lands (ExPivot's report columns are not queryable, and are searched).
    #markOf(row: Row, c: number, marks: MatchMarks<Row> | undefined, current: number, shown?: string): MatchMark {
        const { column, actions, mark } = itemAt(this.#grid.options.columns, c);
        if (marks === undefined || actions.length > 0 || mark || (marks.rule === undefined && column.queryable === false)
            || !marks.matches(row, column, shown)) return 'none';
        return c === current ? 'current' : 'match';
    }

    /** The marks a row's painted cells wear, written as they are gathered while a row is painted. */
    matchedIn(row: Row, scrollable: ColumnRange | undefined, marks: MatchMarks<Row> | undefined, current: number,
        merged: ReadonlyMap<number, MergedPiece>): string {
        let matched = '';
        const holds = (c: number): number => currentIn(merged.get(c), c, current);
        for (let c = 0; c < this.#grid.columnWidths.styles.geometry.pinnedCount; c++) matched += markKey(c, this.#markOf(row, c, marks, holds(c)));
        if (scrollable !== undefined) {
            for (let c = scrollable.start; c < scrollable.start + scrollable.count; c++) matched += markKey(c, this.#markOf(row, c, marks, holds(c)));
        }
        for (let c = this.#grid.columnWidths.styles.geometry.firstTrailing; c < this.#grid.columnWidths.styles.geometry.count; c++) matched += markKey(c, this.#markOf(row, c, marks, current));
        return matched;
    }

    // The piece of a text that a cell shows (ADR-0874): the text itself in its own cell, and in another's an attribute the
    // stylesheet paints, so that a cell that holds nothing holds no text, to a script or to a screen reader.
    #overhangElement(piece: OverhangPiece, own: boolean, row: Row, heightPx: number): HTMLElement {
        const element = this.#grid.root.ownerDocument.createElement('span');
        const appearance = this.#grid.options.cellPaint.appearanceOf(row, itemAt(this.#grid.options.columns, piece.of).column);
        const font = appearance === undefined ? undefined : this.#grid.appearances.styles.overhangClassFor(appearance);
        element.className = font === undefined ? 'ex-overhang' : `ex-overhang ${font}`;
        const linePx = this.#grid.textFit.widths.of(appearance).lines.heightPxFor(1);
        const shiftPx = textShiftPx(piece.vertical, heightPx, linePx);
        writeStyle(element, `left: ${String(piece.leftPx)}px; width: ${String(piece.widthPx)}px; text-align: ${piece.align}${shiftPx === 0 ? '' : `; top: ${String(shiftPx)}px`}`
            + (linePx > this.#grid.options.metrics.rowHeightPx ? `; line-height: ${String(Math.min(linePx, heightPx))}px` : ''));
        if (own) {
            element.textContent = piece.text;
        } else {
            element.setAttribute('aria-hidden', 'true');
            element.setAttribute('data-ex-text', piece.text);
        }
        return element;
    }

    /** What a cell that paints its value holds, and whether that fits the room its column gives it. */
    fitOf(row: Row, c: number, appearance: RowAppearance | undefined, merged: MergedPiece | undefined): CellFit {
        const { column, numeric: columnNumeric } = itemAt(this.#grid.options.columns, c);
        const cellPaint = this.#grid.options.cellPaint;
        const value = column.value(row);
        const text = textFor(column, value);
        // A cell's own kind and alignment, where the Consumer declares them, over its column's (ADR-0050, items 6
        // and 7); a bold cell is judged by the bold widths (ADR-0016), and one in a font of its own by that font's (ADR-0875).
        const type = cellPaint.cellType === undefined ? column.type : checkedType(cellPaint.cellType(row, column));
        const numeric = cellPaint.cellType === undefined ? columnNumeric : hashesWhenOverflowing(type);
        const widths = this.#grid.textFit.widths.of(appearance?.fontOf(c));
        const { measure } = widths;
        // The declared width, not the one put on Device Pixels: an Auto column is exactly as wide as its
        // widest estimate, and rounding it must not hash the value it grew for (ADR-0090).
        const columnPx = merged === undefined ? this.#grid.columnWidths.styles.geometry.declaredWidthPxOf(c) : merged.declaredWidthPx;
        const toggles = this.#grid.options.rowToggle?.column === column.name;
        const button = this.#grid.buttons.cellButtonOf(row, itemAt(this.#grid.options.columns, c));
        const layout = cellPaint.layoutOf(row, column);
        const beside = {
            togglePx: toggles ? this.#grid.columnWidths.toggleRoomPx(column.name, row) : 0, buttonPx: button === undefined || button.atFocus === true ? 0 : this.#grid.options.metrics.menuButtonBandPx,
            drawnPx: drawnRoomPx(appearance?.drawingOf(c), this.#grid.options.metrics.cellIconRoomPx), indentPx: 0,
        };
        // A number is judged with its whole indent, and a text's gives way to its column (ADR-0873's note of 2026-12-25).
        const declaredIndentPx = cellPaint.indentPxOf(row, column, layout);
        const indentPx = numeric || declaredIndentPx === 0 ? declaredIndentPx
            : indentWithin(declaredIndentPx, this.#grid.options.metrics.cellMetrics.contentWidthPx(columnPx - besideTextPx(beside)), this.#grid.options.metrics.cellMetrics.fullWidthPx);
        // The same sum an Auto width adds to its estimate (besideTextPx), so the value it grew for fits it whatever fractions
        // its glyphs are charged.
        const besidePx = besideTextPx({ ...beside, indentPx });
        const widthPx = columnPx - besidePx;
        const given = cellPaint.paintedText?.(row, column, measure.contentWidthPx(widthPx), measure) ?? text;
        const filled = typeof given === 'string' ? undefined : given;
        const painted = typeof given === 'string' ? given : given.before + given.after;
        // A text is never hashed, and its font is not read to say so.
        const decision = numeric ? decideOverflow(type, painted, columnPx, widths.metrics, besidePx) : { isHashed: false, displayText: painted };
        // `####` says nothing of where its number would stand, so it has the indent's room too.
        return { value, text, painted, filled, numeric, toggles, button, layout, indentPx: decision.isHashed ? 0 : indentPx, widths, columnPx, besidePx, widthPx, decision };
    }

    /** A cell of a row being painted, and the Match Mark it wears. */
    paint(c: number, pinned: boolean, paint: RowPaint<Row>): { readonly element: HTMLElement; readonly mark: MatchMark } {
        const { row, index, appearance, open, depth, toggleName } = paint.look;
        const { marks, current } = paint;
        const resolved = itemAt(this.#grid.options.columns, c);
        const { column } = resolved;
        if (!resolved.paintsValue) {
            const mark = this.#markOf(row, c, marks, current);
            return { element: this.#contentCell(c, pinned, mark, paint), mark };
        }
        const { cellPaint, metrics: { rowHeightPx, cellIconRoomPx, menuButtonBandPx } } = this.#grid.options;
        const merged = paint.merged.get(c);
        const { value, text, filled, numeric, toggles, button, layout, indentPx, widths, widthPx, decision: alone } = this.fitOf(row, c, appearance, merged);
        const drawing = appearance?.drawingOf(c);
        const mark = this.#markOf(row, c, marks, currentIn(merged, c, current), text);
        // A text that runs over the cells beside it, or is centred across them, has the room of all of them (ADR-0874).
        const piece = paint.pieces.get(c);
        const ownPiece = piece?.of === c ? piece : undefined;
        const decision = ownPiece === undefined ? alone : { isHashed: false, displayText: ownPiece.text };
        const cell = this.#grid.root.ownerDocument.createElement('div');
        const align = cellPaint.alignOf(row, column);
        const state = cellPaint.cellState === undefined ? 'normal' : cellPaint.cellState(row, column);
        // A null value means nothing, and its rule is not asked (ADR-0006).
        const tone = column.tone === undefined || value === null || value === undefined ? 'none' : toneOf(column, value);
        const changed = this.#changed(row, column, paint);
        const base = cellClasses({ numeric, pinned, state, align, tone, changed, mark });
        // A cell another's text runs over holds none of its own, and its Font would reach that text.
        const all = appearance?.classOf(c);
        const own = piece === undefined || ownPiece !== undefined ? all : all?.split(' ').filter(name => !name.startsWith('ex-font-') && !name.startsWith('ex-face-')).join(' ');
        cell.className = own === undefined || own === '' ? base : `${base} ${own}`;
        if (piece !== undefined) cell.classList.add('ex-overhung', ...(piece.runsOn ? ['ex-overhung-on'] : []));
        if (merged !== undefined) cell.classList.add(...mergedClasses(merged, index, c));
        writeStyle(cell, pinned ? this.#grid.columnWidths.styles.pinnedCell(c) : this.#grid.columnWidths.styles.cell(c));
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('id', `${this.#grid.ids}r${index}c${c}`);
        cell.setAttribute('aria-colindex', String(c + 1));
        // A wrapped cell paints the lines its row has room for, broken by the arithmetic its row was fitted by (ADR-0872).
        const heightPx = merged === undefined ? paint.heightPx : merged.heightPx;
        // One of a Value Run whose value stands in another says it only where it has something of its own to say (ADR-0878).
        const repeated = merged === undefined ? paint.repeated.get(c) : undefined;
        const hides = repeated?.shows === false && state === 'normal' && mark === 'none' && !changed && drawing === undefined && !(toggles && open !== undefined);
        if (repeated !== undefined) cell.classList.add('ex-repeated', ...(repeated.runsOn ? ['ex-repeated-on'] : []));
        const wrapped = piece === undefined ? this.#grid.textFit.fitting?.linesOf(row, column.name, heightPx, merged?.declaredWidthPx) : undefined;
        // Lines, and text placed anywhere but at the top, follow the row's height, so a row holding either paints again
        // when that alone changes. One lower than the others may hold lines it shows one of.
        const linePx = widths.lines.heightPxFor(1);
        if (wrapped !== undefined || layout.vertical !== 'top' || piece !== undefined || linePx > rowHeightPx || (this.#grid.textFit.fitting !== undefined && paint.heightPx < rowHeightPx)) paint.followsHeight = true;
        const shown = wrapped === undefined ? decision.displayText : wrapped.lines.join('\n');
        // The accessible name is the value wherever what is painted is not (ADR-0016, ADR-0033).
        if (decision.isHashed || shown !== text || filled !== undefined || hides) cell.setAttribute('aria-label', text);
        if (merged !== undefined) {
            this.#paintMerged(cell, merged, index, c, {
                shown, text, filled, isHashed: decision.isHashed, linePx, wrapped, indentPx, contentPx: widths.metrics.contentWidthPx(widthPx), metrics: widths.metrics, alignsRight: align === 'right' || (align === 'auto' && numeric),
                shiftPx: textShiftPx(layout.vertical, heightPx, linePx), appearance: this.#grid.options.cellPaint.appearanceOf(row, column),
                drawnRoomPx: drawnRoomPx(drawing, cellIconRoomPx),
            });
        } else if (wrapped !== undefined) {
            cell.classList.add('ex-wrapped');
            cell.style.setProperty('--ex-lines-top', `${String(wrapped.topPx)}px`);
            if (widths.own !== undefined) cell.style.setProperty('--ex-line-pitch', `${String(wrapped.pitchPx)}px`);
        } else if (linePx > rowHeightPx) {
            // A text larger than a row of the grid's height holds (ADR-0875): its line as tall as it asks for, or as its row
            // is, where it is cut above and below.
            cell.style.lineHeight = `${String(Math.min(linePx, paint.heightPx))}px`;
        }
        // What stands beside the text stands by the middle of its first line.
        if (linePx > rowHeightPx) cell.style.setProperty('--ex-cell-line', `${String(Math.min(linePx, paint.heightPx))}px`);
        // How far below its place in a row of the grid's height the text's line stands, its button with it (ADR-0873). A
        // wrapped cell's lines are placed already, and its button stands by the first of them.
        const shiftPx = wrapped === undefined ? textShiftPx(layout.vertical, paint.heightPx, linePx) : wrapped.shiftPx;
        if (shiftPx !== 0 && merged === undefined) {
            cell.classList.add('ex-placed');
            cell.style.setProperty('--ex-cell-shift', `${String(shiftPx)}px`);
        }
        if (indentPx > 0 && merged === undefined) {
            const right = align === 'right' || (align === 'auto' && numeric);
            cell.style.setProperty(right ? '--ex-indent-right' : '--ex-indent-left', `${String(indentPx)}px`);
        }
        if (piece !== undefined) {
            cell.append(this.#overhangElement(piece, ownPiece !== undefined, row, paint.heightPx));
            if (ownPiece === undefined) paint.overhung.push({ element: cell, of: piece.of });
        } else if (merged === undefined && !hides && decision.isHashed) {
            const hashes = this.#grid.root.ownerDocument.createElement('span');
            hashes.className = 'ex-hashes';
            hashes.textContent = decision.displayText;
            cell.append(hashes);
        } else if (filled !== undefined && merged === undefined && !hides) {
            cell.append(this.#filledText(filled, widths.metrics.contentWidthPx(widthPx), widths.metrics));
        } else if (merged === undefined && !hides) {
            cell.textContent = shown;
        }
        if (resolved.editor?.kind === 'checkbox' && paint.kind === 'detail' && (value === null || value === undefined || typeof value === 'boolean')) {
            // The box stands for the text, which names the cell; a value that is no boolean is painted as its text (ADR-0850).
            cell.setAttribute('aria-label', text);
            cell.classList.add('ex-check-cell');
            cell.replaceChildren(this.#grid.buttons.checkBox(resolved, row, value, resolved.header));
        }
        if (toggles) {
            cell.classList.add('ex-row-toggle-cell');
            if (depth > 0) cell.style.setProperty('--ex-row-depth', String(depth));
            if (open !== undefined) {
                // The cell says its row's state, since it is what the reader is told of as the Focus stands in it, and is
                // named by its value alone, not by the button's words before it (ADR-0710, ADR-0033).
                cell.setAttribute('aria-expanded', String(open));
                cell.setAttribute('aria-label', text);
                cell.prepend(this.#grid.buttons.rowToggleButton(resolved, open, toggleName ?? text));
            }
        }
        // One beside the Focus is drawn in no cell: its cell says what Alt+↓ opens (ADR-0774).
        if (button?.atFocus === true) {
            cell.setAttribute('aria-haspopup', 'dialog');
        } else if (button !== undefined) {
            // Named by its value alone, not by the button's words after it (ADR-0033, ADR-0734 section 7).
            cell.classList.add('ex-cell-button-cell');
            cell.setAttribute('aria-label', text);
            cell.append(this.#grid.buttons.cellButtonElement(resolved, button, this.#grid.popovers.standsUnder(row, column.name)));
        }
        if (drawing !== undefined) {
            const over = merged === undefined ? undefined
                : this.#mergedDrawingBox(merged, c, align === 'auto' ? 'left' : align, wrapped === undefined ? textShiftPx(layout.vertical, heightPx, linePx) : wrapped.shiftPx, linePx);
            if (over !== undefined) cell.append(over);
            this.#draw(cell, over ?? cell, drawing, text, decision.displayText);
        }
        this.#keepWidth(cell, c, {
            leftPx: (toggles ? this.#grid.columnWidths.toggleRoomPx(column.name, row) : 0) + (merged === undefined ? drawnRoomPx(drawing, cellIconRoomPx) : 0),
            rightPx: button === undefined || button.atFocus === true ? 0 : menuButtonBandPx, indentPx: merged === undefined ? indentPx : 0,
        });
        return { element: cell, mark };
    }

    // A box grows to hold its own padding, and one in a row pushes every cell after it out from under its header. So a cell
    // narrower than what stands beside its text has its padding cut to its width (ADR-0016's note of 2026-12-25).
    #keepWidth(cell: HTMLElement, c: number, { leftPx, rightPx, indentPx }: { readonly leftPx: number; readonly rightPx: number; readonly indentPx: number }): void {
        if (leftPx + rightPx + indentPx === 0) return;
        const widthPx = this.#grid.columnWidths.styles.geometry.widthPxOf(c);
        const { cellPaddingXPx } = this.#grid.options.metrics;
        if (leftPx + rightPx + indentPx + (2 * cellPaddingXPx) <= widthPx) return;
        const keptPx = Math.min(rightPx + cellPaddingXPx, widthPx);
        cell.style.paddingRight = `${String(keptPx)}px`;
        cell.style.paddingLeft = `${String(widthPx - keptPx)}px`;
    }

    // A cell's bar and icon (ADR-0771): the bar beneath the text, the icon at its left, or where the text would stand when
    // none is painted; its small chart, over the bar and beneath the text, or in a width of its own after the icon (ADR-0956); and
    // its mark, in the corner beneath the text (ADR-0775). A cell with an icon, a small chart or a mark is named by its value and
    // their words, since a reader is told no drawing.
    // `over` is what they are placed in: the cell, or the box of the whole Merged Cell it is one cell of (ADR-0877).
    #draw(cell: HTMLElement, over: HTMLElement, { bar, icon, mark, sparkline }: CellDrawing, text: string, shown: string): void {
        const document = this.#grid.root.ownerDocument;
        const { cellIconRoomPx } = this.#grid.options.metrics;
        if (bar !== undefined) {
            cell.classList.add('ex-cell-bar-cell');
            over.append(...barElements(document, bar));
        }
        if (sparkline !== undefined) {
            cell.classList.add('ex-cell-bar-cell');
            over.append(sparklineElement(document, sparkline, drawnRoomPx({ icon }, cellIconRoomPx)));
            if (sparkline.widthPx !== undefined) {
                over.classList.add('ex-cell-icon-cell');
                over.style.setProperty('--ex-cell-drawn-room', `${String(drawnRoomPx({ icon, sparkline }, cellIconRoomPx))}px`);
            }
        }
        if (icon !== undefined) {
            over.classList.add(shown === '' && sparkline?.widthPx === undefined ? 'ex-cell-icon-alone' : 'ex-cell-icon-cell');
            over.append(iconElement(document, icon));
        }
        if (mark !== undefined) {
            cell.classList.add('ex-cell-mark-cell');
            over.append(markElement(document, mark));
        }
        if (icon !== undefined || mark !== undefined || sparkline !== undefined) {
            cell.setAttribute('aria-label', [text, icon?.label, sparkline?.label, mark?.label].filter(word => word !== undefined && word !== '').join(', '));
        }
    }

    // A text that fills its cell (ADR-0830): its two parts at the cell's two edges, and between them the repeated
    // character as many whole times as fit. How many that is the browser finds as it breaks the line, and the style
    // sheet shows the first line alone, so nothing is measured: the widths the cell was judged by are the most a glyph
    // takes, and three times what they leave room for reaches the edge in any face. A space needs none written: the
    // room between the two parts is what it would paint. Parts not `held` are painted from attributes, as a Merged Cell's
    // are in every cell of it but the first (ADR-0877).
    #filledText(text: FilledText, contentWidthPx: number, metrics: CellTextMeasure, held = true): HTMLElement {
        const make = (className: string, content: string): HTMLElement => {
            const element = this.#grid.root.ownerDocument.createElement('span');
            element.className = className;
            if (held) element.textContent = content;
            else element.setAttribute('data-ex-text', content);
            return element;
        };
        const room = contentWidthPx - metrics.textWidthPx(text.before + text.after);
        const each = text.repeated === ' ' ? 0 : metrics.textWidthPx(text.repeated);
        const element = this.#grid.root.ownerDocument.createElement('span');
        element.className = 'ex-filled';
        element.append(make('ex-filled-text', text.before), make('ex-filled-run', each > 0 && room > 0 ? text.repeated.repeat(Math.ceil(room / each) * 3) : ''),
            make('ex-filled-text', text.after));
        return element;
    }

    // What the drawings of a Merged Cell are placed in: the whole of it, as each of its painted cells sees it (ADR-0877 section 5).
    #mergedDrawingBox({ range, topPx, heightPx, widthPx }: MergedPiece, c: number, align: string, shiftPx: number, linePx: number): HTMLElement {
        const { geometry } = this.#grid.columnWidths.styles;
        const box = this.#grid.root.ownerDocument.createElement('span');
        box.className = 'ex-merged-drawing ex-placed';
        writeStyle(box, `left: ${String(geometry.offsetPxOf(range.leftColumn) - geometry.offsetPxOf(c))}px; top: ${String(topPx)}px; width: ${String(widthPx)}px; height: ${String(heightPx)}px; `
            + `text-align: ${align}; padding-top: ${String(shiftPx)}px; --ex-cell-shift: ${String(shiftPx)}px; --ex-cell-line: ${String(Math.min(Math.max(linePx, this.#grid.options.metrics.rowHeightPx), heightPx))}px`);
        return box;
    }

    // One painted cell of a merge (ADR-0877 section 5): the merge's text in its whole box, moved by the distance between the two,
    // of which the cell shows the part inside itself. The merge's first cell holds the text and says how far it reaches; in any
    // other it is an attribute the stylesheet paints, as a text that runs over cells is.
    #paintMerged(cell: HTMLElement, merged: MergedPiece, index: number, c: number, look: {
        readonly shown: string; readonly text: string; readonly filled: FilledText | undefined; readonly isHashed: boolean; readonly linePx: number; readonly shiftPx: number;
        readonly indentPx: number; readonly contentPx: number; readonly metrics: CellTextMeasure;
        readonly alignsRight: boolean; readonly drawnRoomPx: number; readonly wrapped: { readonly pitchPx: number; readonly topPx: number } | undefined; readonly appearance: CellAppearance | undefined;
    }): void {
        const { range, topPx, heightPx, widthPx } = merged;
        const { rowHeightPx, cellPaddingXPx } = this.#grid.options.metrics;
        const { wrapped, linePx, indentPx, alignsRight } = look;
        const leftPx = look.drawnRoomPx + (alignsRight ? 0 : indentPx);
        const { geometry } = this.#grid.columnWidths.styles;
        const box = this.#grid.root.ownerDocument.createElement('span');
        const font = look.appearance === undefined ? undefined : this.#grid.appearances.styles.overhangClassFor(look.appearance);
        box.className = `ex-overhang ex-merged-text${wrapped === undefined ? '' : ' ex-merged-lines'}${look.isHashed ? ' ex-hashes' : ''}${font === undefined ? '' : ` ${font}`}`;
        // One line stands in its own height, so that nothing past it shows; lines have all the room below their first.
        const onePx = linePx > rowHeightPx ? Math.min(linePx, heightPx) : rowHeightPx;
        const downPx = wrapped === undefined ? look.shiftPx : wrapped.topPx;
        writeStyle(box, `left: ${String(geometry.offsetPxOf(range.leftColumn) - geometry.offsetPxOf(c))}px; top: ${String(topPx + downPx)}px; width: ${String(widthPx)}px; `
            + `height: ${String(wrapped === undefined ? onePx : heightPx - downPx)}px; line-height: ${String(wrapped === undefined ? onePx : wrapped.pitchPx)}px`
            + (leftPx > 0 ? `; padding-left: ${String(cellPaddingXPx + leftPx)}px` : '') + (alignsRight && indentPx > 0 ? `; padding-right: ${String(cellPaddingXPx + indentPx)}px` : ''));
        const isFirst = isFirstOf(merged, index, c);
        if (look.filled !== undefined && !look.isHashed) box.append(this.#filledText(look.filled, look.contentPx, look.metrics, isFirst));
        else if (isFirst) box.textContent = look.shown;
        else box.setAttribute('data-ex-text', look.shown);
        if (isFirst) {
            if (range.columnCount > 1) cell.setAttribute('aria-colspan', String(range.columnCount));
            if (range.rowCount > 1) cell.setAttribute('aria-rowspan', String(range.rowCount));
        } else {
            cell.setAttribute('aria-hidden', 'true');
            cell.setAttribute('aria-label', look.text);
        }
        cell.append(box);
    }

    // Whether a value cell wears the Change Highlight at the pass's time (ADR-0068): one question to the Consumer per
    // painted value cell, and none without the declaration. A mark it shows joins the row's earliest end. Keyed by the
    // row and the column painted, never by the element, so a row painted afresh asks again for what it now paints.
    #changed(row: Row, column: GridColumn<Row>, paint: RowPaint<Row>): boolean {
        const { cellChangedAt, changeHighlightDuration } = this.#grid.options.cellPaint;
        if (cellChangedAt === undefined) return false;
        const end = changeHighlightShowingUntil(cellChangedAt(row, column.name), changeHighlightDuration, defined(paint.now, 'the pass\'s time'));
        if (end === undefined) return false;
        if (paint.highlightEnd === undefined || end < paint.highlightEnd) paint.highlightEnd = end;
        return true;
    }

    // An Action or Template cell (ADR-0020): the grid's own buttons, or the Consumer's content in a slot kept
    // across the row's rebuilds. It paints no text, so nothing of it is hashed or named by a value.
    #contentCell(c: number, pinned: boolean, mark: MatchMark, paint: RowPaint<Row>): HTMLElement {
        const { row, index, marked } = paint.look;
        const resolved = itemAt(this.#grid.options.columns, c);
        const { column, numeric, actions, template } = resolved;
        const mounted = template === undefined ? undefined : this.#grid.templateCells.slotFor(row, resolved, template, paint);
        const cell = mounted === undefined ? this.#grid.root.ownerDocument.createElement('div') : mounted.slot;
        const state = this.#grid.options.cellPaint.cellState === undefined ? 'normal' : this.#grid.options.cellPaint.cellState(row, column);
        cell.className = cellClasses({ numeric, pinned, state, align: column.align ?? 'auto', mark }); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0006: a column that declares no alignment aligns by its type
        writeStyle(cell, pinned ? this.#grid.columnWidths.styles.pinnedCell(c) : this.#grid.columnWidths.styles.cell(c));
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('id', `${this.#grid.ids}r${index}c${c}`);
        cell.setAttribute('aria-colindex', String(c + 1));
        // What the row withholds has no button (ADR-0020's note of 2026-12-10). A cell whose row carries none of the
        // actions paints nothing; where it carries some, each withheld one keeps its place, so an action stands at
        // one place down the column and a press aimed where it stood on the row above never lands on another.
        const offered = resolved.withholds ? actions.map(action => resolved.offers(row, action)) : undefined;
        if (offered === undefined || offered.includes(true)) {
            actions.forEach((action, a) => {
                cell.append(offered === undefined || itemAt(offered, a)
                    ? this.#grid.buttons.actionButton(resolved, action, paint.chosen?.column === c && paint.chosen.action === a ? `${this.#grid.ids}r${index}c${c}a${a}` : undefined)
                    : this.#grid.buttons.withheldPlace(action));
            });
        }
        // A group or total row is no target of a mark, so it has no checkbox to press (ADR-0043, ADR-0024).
        if (resolved.mark && paint.kind === 'detail') {
            const box = rowMarkBox(this.#grid.root.ownerDocument, marked, this.#grid.labelOf(markLabelIds.markRow));
            this.#grid.markPresses.note(box, marked);
            cell.append(box);
        }
        return cell;
    }
}
