// The tool an AI calls with a Board (ADR-0340, in ADR-0320's form), as ExBoard's BoardSpec answers it: the Board read
// and bound to the tables its Data Handles name, then said in words, or refused with one sentence naming the path and
// the reason, in the words C# uses. And a Chart Spec as a Board of one view, as draw_chart draws it while an AI
// composes. A host in TypeScript answers the model as a .NET host does (ADR-0370 section 3).

import { sameGridFilter } from '@ex-grid/core';
import { buildScene, chartSummary, ChartRefusedError, ChartSpecRefusedError, checkChartSpec, surfaceSummary, type ChartScene } from '@ex-grid/chart';
import {
    BoardRefusedError, decimalAdd, decimalCanonical, decimalText, decimalZero, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonMemberNames,
    jsonRawText, jsonStringText, JsonTextError, readJsonText, type BoardInput, type DataShape, type EnteredColumn, type JsonValue, type Snapshot,
    type SnapshotDecimal,
} from '@ex-grid/data';
import { aggregationTitle, pivotReadsOwnField, type PivotLayout, type PivotValueField } from '@ex-grid/pivot-engine';
import { CellAddress, CellRange, Culture } from '@ex-grid/sheet-engine';
import { BoardDiff, BoardEnteredChange, BoardSheetChange, sameSorts } from './board-diff';
import { sayFigures } from './board-figures';
import { bindBoard, type BindBoardOptions, type BoundBoard, type BoundGridView, type BoundView } from './bound-board';
import { saySketchesChange } from './chart-sketches';
import { boardInput, boardVersion, readBoard, type BoardReading, type BoardSheetView } from './board-spec';
import { declarationOf } from './chart-view';
import { members } from './json-members';
import {
    figureName, keptText, measureName, trendAxis, whereText, type DifferenceTone, type FigureMeasure, type FigurePart,
} from './figure-spec';
import { saySight } from './board-sight';
import { sayHighlight } from './grid-highlight';
import { sayTrends } from './grid-trend';
import { specColumn, type GridViewSpecReading } from './grid-view-spec';
import { plainHeader } from './entered-text';
import { defined, elementAt, unreachable } from './must';
import { revertCells, type SheetConflict } from './sheet-merge';
import { revisedCells, sayRevisions, type BoardCellRevision } from './sheet-revision';
import { sayConflicts, saySheet, saySheetChange } from './sheet-said';
import { sameWorkbook, sheetOver, writtenBy } from './sheet-workbook';
import drawBoard from './tools/draw-board.json';
import { and, count, grouped, oneLine } from './words';
import chartSpecDefinitions from '../../shared/src/chart-spec-definitions.json';

/** The tool an AI calls with a Board, as a host hands it to a model: the counterpart of C#'s `BoardSpecTool`. */
export interface BoardSpecTool {
    /** The tool's name. */
    readonly name: string;
    /** What it does, for the model. */
    readonly description: string;
    /** The JSON Schema of its input. */
    readonly inputSchema: string;
}

/** What the tool answers the AI: the counterpart of C#'s `BoardSpecAnswer`. */
export type BoardSpecAnswer =
    | {
        /** The Board can be drawn. */
        readonly accepted: true;
        /** The Board said in words, to check against what was meant. */
        readonly text: string;
        /** The Board read: what a workflow saves and runs again. */
        readonly board: BoardReading;
        /** The Board bound to the tables its Data Handles name: what the host draws now. */
        readonly bound: BoundBoard;
        /** The cells of the sheets drawn before that the Board changes, of what the user had before them (ADR-0890), in their
         * order: for a host that keeps a record of what an AI did, or asks before it draws. Empty without `drawn`. */
        readonly revisions: readonly BoardCellRevision[];
    }
    | {
        /** The Board cannot be drawn. */
        readonly accepted: false;
        /** The refusal: one sentence naming the path and the reason, for the AI to act on. */
        readonly text: string;
        /** No reading: nothing was drawn. */
        readonly board: undefined;
        /** Nothing bound. */
        readonly bound: undefined;
        /** Nothing changed. */
        readonly revisions: undefined;
    };

/** How an accepted call is answered. */
export interface AnswerBoardOptions extends Pick<BindBoardOptions, 'locale' | 'diff' | 'drawn'> {
    /** Whether the answer ends with the key figures of what was drawn ({@link sayFigures}), so that the AI can say them
     * (ADR-0761); true by default. A host that has promised that no figure of its data reaches the model says false. */
    readonly figures?: boolean;
    /** The width the Board is drawn at, in CSS pixels, as `ExBoard`'s own `width` (ADR-0892). With it the answer says which columns of a
     * sheet lie past its right edge and how many of a chart's names are written; left out, it says nothing of them. */
    readonly width?: number;
    /** Whether the Board is drawn with an AI that answers its AI Columns, `ExBoard`'s own `ai` (ADR-0893); false unless said, and then a
     * call that asks for such a column is refused, as nobody would ever fill it in. */
    readonly asks?: boolean;
}

/** The id of the one view of a Board {@link boardOfChart} makes. */
export const boardChartViewId = 'chart';

const chartPath = 'views[0].chart';

/**
 * What the AI is told of a source while it composes (ADR-0340): its shape without its rows, in the form a Board
 * declares an input, `{"columns":[{"name":"desk","type":"text"},…]}`. The counterpart of C#'s `BoardSpec.DeclarationOf`.
 */
export function boardDeclarationOf(shape: DataShape): string {
    return `{"columns":[${shape.columns.map(column => `{"name":${jsonStringText(column.name)},"type":${jsonStringText(column.kind)}}`).join(',')}]}`;
}

/**
 * A Chart Spec as a Board of one view (ADR-0320 as rewritten by ADR-0340, Q4), as `draw_chart` draws it while an AI
 * composes: each Data Handle the spec names becomes an input declared with the shape `tables` gives for it, and the
 * spec is the Board's one view, {@link boardChartViewId}. Bind it with each handle's Snapshot under the handle's name.
 * The spec is read first as the tool reads it, so a handle `tables` does not know, or a spec the tool refuses, is
 * refused with a {@link @ex-grid/data#BoardRefusedError} in the spec's own path. The counterpart of C#'s `BoardSpec.OfChart`.
 */
export function boardOfChart(chartSpec: string, tables: (handle: string) => DataShape | undefined): BoardReading {
    // Each handle the spec names, in the order first named, with the shape the host gave for it then.
    const named = new Map<string, DataShape>();
    try {
        checkChartSpec(chartSpec, handle => {
            const shape = tables(handle);
            if (shape === undefined) return undefined;
            if (!named.has(handle)) named.set(handle, shape);
            return declarationOf(shape);
        });
    } catch (error) {
        if (!(error instanceof ChartSpecRefusedError)) throw error;
        throw new BoardRefusedError(error.path, error.message, { cause: error });
    }
    const inputs = [...named].map(([handle, shape]) => `${jsonStringText(handle)}:${boardDeclarationOf(shape)}`);
    const id = jsonStringText(boardChartViewId);
    const json = `{"version":${String(boardVersion)},"inputs":{${inputs.join(',')}},"views":[{"id":${id},"chart":${chartSpec}}],"layout":[{"views":[${id}]}]}`;
    try {
        return readBoard(json);
    } catch (error) {
        if (!(error instanceof BoardRefusedError)) throw error;
        // Anything else is in the inputs made from the host's tables, which the spec does not write, or the spec nested
        // past the reader's depth once it stands three levels down in the Board: said as C#'s OfChart says it.
        if (error.path.startsWith(chartPath)) throw new BoardRefusedError(error.path.slice(chartPath.length).replace(/^\.+/, ''), error.message, { cause: error });
        throw new BoardRefusedError('', `A table the spec names cannot be a Board Input: ${error.message}`, { cause: error });
    }
}

/**
 * Reads the tool's input, `{"board": {…}, "data": {"trades": "h-7f3a"}}`, and answers as the tool answers the AI: the
 * refusal, or the Board said in words, bound to the tables `tables` holds for its Data Handles (`undefined` for a
 * handle the host does not know), its grids' text written in `locale`, and ended with the key figures of what was drawn
 * unless `figures` is false (ADR-0761). Anything thrown but a refusal is thrown on.
 * The counterpart of C#'s `BoardSpec.Answer`.
 */
export function answerBoardSpec(
    json: string, tables: (handle: string) => Snapshot | undefined, options: AnswerBoardOptions = {},
): BoardSpecAnswer {
    try {
        const { board, data, byValue, reset } = readCall(json, tables);
        const { locale, diff, drawn, figures = true, width, asks = false } = options;
        if (!asks) checkNoneAsked(board);
        // The views the call resets lose the user's changes before anything is laid (ADR-0722); a view with none to
        // lose is not said.
        const resetting = diff === undefined ? [] : reset.views.filter(id => diff.has(id) || diff.inputs.has(id));
        const kept = diff?.without(reset.views);
        const laid = kept === undefined ? undefined : withoutCells(kept, reset.cells, resetting);
        if (laid !== undefined) {
            checkEnteredKept(board, laid);
            checkSheetsKept(board, laid);
        }
        let bound: BoundBoard;
        try {
            bound = bindBoard(board, data, {
                ...(locale === undefined ? {} : { locale }), ...(laid === undefined ? {} : { diff: laid }), ...(drawn === undefined ? {} : { drawn }),
            });
        } catch (error) {
            if (!(error instanceof BoardRefusedError)) throw error;
            // A table whose shape is not its input's is said of the binding the AI wrote; anything else the binding
            // refuses, of the Board.
            const input = error.path.startsWith('inputs.') ? error.path.slice('inputs.'.length) : error.path;
            if (boardInput(board, input) !== undefined) throw new BoardRefusedError(`data.${input}`, error.message, { cause: error });
            throw new BoardRefusedError(error.path === '' ? 'board' : `board.${error.path}`, error.message, { cause: error });
        }
        const reverted = resetting.length === 0 ? '' : ` The user's changes to ${and(resetting)} are dropped, as the call asks.`;
        const revisions = drawn === undefined ? [] : revisionsOf(bound, drawn, diff, locale);
        const revised = bound.views.flatMap(view => {
            const cells = revisions.filter(cell => cell.view === view.view.id);
            return view.kind !== 'sheet' || cells.length === 0 ? [] : [` ${sayRevisions(view.view.id, cells, view.document.sheets.length > 1)}`];
        }).join('');
        return { accepted: true, text: `${sayCall(sayBoard(bound), data, byValue)}${reverted}${revised}${saySight(bound, width)}${figures ? `\n${sayFigures(bound)}` : ''}`, board, bound, revisions };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0340: a refused Board is the tool's answer, said to the AI; anything else is rethrown
        if (!(error instanceof BoardRefusedError)) throw error;
        return { accepted: false, text: error.path === '' ? error.message : `${error.path}: ${error.message}`, board: undefined, bound: undefined, revisions: undefined };
    }
}

// What the Board changes of each sheet the Board before had, which the user had as `diff` says.
function revisionsOf(bound: BoundBoard, drawn: BoardReading, diff: BoardDiff | undefined, locale = 'invariant'): readonly BoardCellRevision[] {
    return bound.views.flatMap(view => {
        if (view.kind !== 'sheet') return [];
        const { id } = view.view;
        const was = drawn.views.find(one => one.id === id);
        if (was?.kind !== 'sheet') return [];
        const user = diff?.sheets.get(id)?.workbook;
        const inputs = new Map(drawn.inputs.map(input => [input.name, input]));
        return revisedCells(id, user === undefined ? writtenBy(was.sheet, inputs, Culture.of(locale)) : user, view.document);
    });
}

// The Diff without what the user changed in the cells a call resets (ADR-0804), each set of them that held a change named
// in `resetting`.
function withoutCells(diff: BoardDiff, cells: readonly ResetCells[], resetting: string[]): BoardDiff {
    const sheets = new Map(diff.sheets);
    for (const { view, sheet, range, text, path } of cells) {
        const change = sheets.get(view);
        if (change === undefined) continue;
        if (change.moved) {
            throw new BoardRefusedError(path, `The user has moved cells of '${view}', so its addresses no longer name the cells the call wrote: name '${view}' to drop all the user changed in it.`);
        }
        const workbook = revertCells(change.written, change.workbook,
            (name, row, column) => name.toUpperCase() === sheet.toUpperCase() && range.contains(new CellAddress(row - 1, column - 1)));
        if (sameWorkbook(workbook, change.workbook)) continue;
        resetting.push(text);
        sheets.set(view, new BoardSheetChange(change.written, workbook));
    }
    return new BoardDiff({ grids: diff.grids, pivots: diff.pivots, charts: diff.charts, sheets, inputs: diff.inputs });
}

// A host with no AI for a column has the call refused (ADR-0893): a column nobody will ever fill in is worse than none.
function checkNoneAsked(board: BoardReading): void {
    for (const { name, entered } of board.inputs) {
        entered.forEach(({ name: column, ask }, i) => {
            if (ask === undefined) return;
            throw new BoardRefusedError(`board.inputs.${name}.entered[${i}].ask`, `This application has no AI that answers a column row by row, so nobody would fill in '${column}'. `
                + "Leave 'ask' and 'reads' out for a column the user fills in, or leave the column out and say so.");
        });
    }
}

// What the user filled in is data too (ADR-0806): a call that would lose some of it by declaring the input otherwise is refused with
// what would go. An input it no longer declares goes with the views over it, and the answer says so.
function checkEnteredKept(board: BoardReading, diff: BoardDiff): void {
    for (const [name, change] of diff.inputs) {
        if (boardInput(board, name) === undefined) continue;
        // What an AI answered is asked again for what the call now asks (ADR-0893), and nobody typed it.
        const { dropped } = new BoardDiff({ inputs: new Map([[name, new BoardEnteredChange(change.key, change.kinds, change.rows)]]) }).fitTo(board);
        if (dropped.length === 0) continue;
        throw new BoardRefusedError(`board.inputs.${name}`, `The call would lose what the user has filled in: ${dropped.map(said => said.slice(`inputs.${name}: `.length)).join(' ')} `
            + `Declare the input's key and entered columns as they were, or name '${name}' in 'reset' to let it go.`);
    }
}

// What the user typed into a sheet is data, not a way of looking at it: a call that would write over some of it is refused
// with what it would lose, so that the AI writes it into the new one, says it is to go, or asks (ADR-0800, ADR-0804).
function checkSheetsKept(board: BoardReading, diff: BoardDiff): void {
    board.views.forEach((view, i) => {
        const change = view.kind === 'sheet' ? diff.sheets.get(view.id) : undefined;
        if (view.kind !== 'sheet' || change === undefined) return;
        const laid = sheetOver(board, view, change);
        if (laid !== undefined && laid.conflicts.length === 0) return;
        if (laid !== undefined) {
            throw new BoardRefusedError(`board.views[${i}].sheet`,
                `The user has changed cells of this sheet that the call would write over: ${sayConflicts(laid.change, change.workbook, laid.conflicts)}. `
                + `Write what the user set where it now belongs. ${laid.conflicts.some(({ kind }) => kind === 'note') ? notesAreKept : ''}${sayReset(view, laid.conflicts)}`);
        }
        throw new BoardRefusedError(`board.views[${i}].sheet`,
            `The user has moved cells of this sheet since it was drawn, and the call writes it anew: ${saySheetChange(change)}. `
            + `Write what is to stay into the new sheet and name '${view.id}' in 'reset', or send the sheet as it was drawn, which keeps the user's changes.`);
    });
}

const notesAreKept = 'A call writes no notes and no comments: leave the cell of one where it stood, or ask the user before \'reset\' drops it. ';

// How the call has its own way in what a refusal names: by the cell, the first of them as 'reset' names it, or by the view.
function sayReset(view: BoardSheetView, conflicts: readonly SheetConflict[]): string {
    const cell = conflicts.find(conflict => 'at' in conflict);
    const whole = `'${view.id}' in 'reset' drops all the user changed in the sheet.`;
    if (cell === undefined) return whole;
    return `To have the call's in a cell, name it in 'reset', such as '${view.id}!${view.sheet.sheets.length === 1 ? cell.at : `${cell.sheet}!${cell.at}`}'; ${whole}`;
}

/** Cells of a sheet view a call's `reset` names (ADR-0804), as `plan!C3:C8`. */
interface ResetCells {
    readonly view: string;
    readonly sheet: string;
    readonly range: CellRange;
    /** As the call wrote it. */
    readonly text: string;
    readonly path: string;
}

/** What a call's `reset` names: views, inputs the user fills in, and cells of sheet views. */
interface Reset {
    readonly views: readonly string[];
    readonly cells: readonly ResetCells[];
}

interface CallRead {
    readonly board: BoardReading;
    readonly data: Readonly<Record<string, Snapshot>>;
    /** The inputs the call bound by value, in the order it wrote them (ADR-0720). */
    readonly byValue: readonly string[];
    /** The views, and the cells of sheets, whose user changes the call drops (ADR-0722, ADR-0804), in the order it wrote them. */
    readonly reset: Reset;
}

function readCall(json: string, tables: (handle: string) => Snapshot | undefined): CallRead {
    let root: JsonValue;
    try {
        root = readJsonText(json);
    } catch (error) {
        if (!(error instanceof JsonTextError)) throw error;
        throw new BoardRefusedError('', `The call is not JSON: ${error.message}`, { cause: error });
    }
    if (!isJsonObject(root)) throw new BoardRefusedError('', "The call is a JSON object of 'board' and 'data'.");
    members(root, ['board', 'data', 'reset'], '', 'The call');
    const boardValue = jsonMember(root, 'board');
    if (boardValue === undefined) throw new BoardRefusedError('board', "The call holds the Board in 'board'.");
    let board: BoardReading;
    try {
        board = readBoard(jsonRawText(boardValue));
    } catch (error) {
        if (!(error instanceof BoardRefusedError)) throw error;
        throw new BoardRefusedError(error.path === '' ? 'board' : `board.${error.path}`, error.message, { cause: error });
    }
    const dataValue = jsonMember(root, 'data');
    if (!isJsonObject(dataValue)) throw new BoardRefusedError('data', "The call binds each input to a Data Handle or to its rows in 'data'.");
    // A Map, then own properties: an input may be named `__proto__`, which an assignment would take for the prototype.
    const data = new Map<string, Snapshot>();
    const byValue: string[] = [];
    for (const name of jsonMemberNames(dataValue)) {
        const input = boardInput(board, name);
        if (input === undefined) throw new BoardRefusedError(`data.${name}`, `The call binds input '${name}', which the Board does not declare.`);
        const bound = jsonMember(dataValue, name);
        if (isJsonArray(bound)) {
            data.set(name, rowsOf(input, bound));
            byValue.push(name);
            continue;
        }
        if (typeof bound !== 'string' || bound === '') {
            throw new BoardRefusedError(`data.${name}`, `Input '${name}' is bound to a Data Handle, a string, or to its rows, an array.`);
        }
        const table = tables(bound);
        if (table === undefined) throw new BoardRefusedError(`data.${name}`, `"${bound}" is not known: name a Data Handle a capability returned.`);
        data.set(name, table);
    }
    for (const input of board.inputs) {
        if (!data.has(input.name)) throw new BoardRefusedError('data', `Input '${input.name}' is bound to no Data Handle and to no rows.`);
    }
    return { board, data: Object.fromEntries(data), byValue, reset: resetOf(jsonMember(root, 'reset'), board) };
}

// The views a call's `reset` names (ADR-0722), and the cells of its sheets (ADR-0804): each of the Board's, named once.
function resetOf(node: JsonValue | undefined, board: BoardReading): Reset {
    const cells: ResetCells[] = [];
    if (node === undefined) return { views: [], cells };
    if (!isJsonArray(node)) throw new BoardRefusedError('reset', "'reset' is a list of the ids of the views whose changes by the user are dropped.");
    const ids: string[] = [];
    node.forEach((id, i) => {
        if (typeof id !== 'string') throw new BoardRefusedError(`reset[${String(i)}]`, 'A view to reset is named by its id, a string.');
        if (ids.includes(id)) throw new BoardRefusedError(`reset[${String(i)}]`, `View '${id}' is named twice.`);
        if (board.views.some(view => view.id === id) || board.inputs.some(input => input.name === id)) ids.push(id);
        else cells.push(cellsOf(id, board, `reset[${String(i)}]`));
    });
    return { views: ids, cells };
}

// `plan!C3`, `plan!C3:C8` or `plan!Costs!C3`: cells of a sheet view, whose id may hold a `!` too.
function cellsOf(text: string, board: BoardReading, path: string): ResetCells {
    const view = board.views.filter(one => text.startsWith(`${one.id}!`)).toSorted((a, b) => b.id.length - a.id.length)[0];
    if (view === undefined) throw new BoardRefusedError(path, `The Board has no view '${text}'.`);
    if (view.kind !== 'sheet') throw new BoardRefusedError(path, `View '${view.id}' is not a sheet, so it has no cells to name: name '${view.id}'.`);
    const rest = text.slice(view.id.length + 1);
    const { sheets } = view.sheet;
    const at = rest.lastIndexOf('!');
    const named = at < 0 ? undefined : rest.slice(0, at);
    if (named === undefined && sheets.length > 1) {
        throw new BoardRefusedError(path, `View '${view.id}' writes ${count(sheets.length, 'Sheet')}: name the cells' own, as '${view.id}!${elementAt(sheets, 0).name}!${rest}'.`);
    }
    const range = CellRange.tryParse(rest.slice(at + 1));
    if (range === undefined) throw new BoardRefusedError(path, `'${rest.slice(at + 1)}' is not a cell or a range of cells.`);
    return { view: view.id, sheet: named === undefined ? elementAt(sheets, 0).name : named, range, text, path };
}

/**
 * The rows an AI wrote for `input` (ADR-0720): each an array of its values in the order the input declares its
 * columns, read by the column's kind as data that arrives as JSON is read (ADR-0341). A row that is not an array, or
 * holds another number of values than the input has columns, is refused by its path, as is a value not of its kind.
 */
function rowsOf(input: BoardInput, rows: readonly JsonValue[]): Snapshot {
    const { name, columns } = input;
    const named = columns.map(column => column.name);
    const objects = rows.map((row, index) => {
        if (!isJsonArray(row)) {
            throw new BoardRefusedError(`data.${name}[${index}]`, `Input '${name}', row ${grouped(index + 1)}: is not an array of its values in the order ${and(named)}.`);
        }
        if (row.length !== columns.length) {
            throw new BoardRefusedError(`data.${name}[${index}]`,
                `Input '${name}', row ${grouped(index + 1)}: holds ${count(row.length, 'value')}, where the input has ${count(columns.length, 'column')}, ${and(named)}.`);
        }
        return `{${row.map((value, c) => `${jsonStringText(defined(named[c], `column ${String(c)}`))}:${jsonRawText(value)}`).join(',')}}`;
    });
    try {
        return input.fromJson(`[${objects.join(',')}]`);
    } catch (error) {
        // A value refused by its row and column is said at its place in the array the AI wrote (ADR-0720).
        if (!(error instanceof BoardRefusedError)) throw error;
        const at = /^(?:.*)\[(\d+)\]\.(.*)$/su.exec(error.path.slice(name.length));
        const column = at === null ? -1 : named.indexOf(defined(at[2], 'the column'));
        if (at === null || column < 0) throw error;
        throw new BoardRefusedError(`data.${name}[${defined(at[1], 'the row')}][${String(column)}]`, error.message, { cause: error });
    }
}

/**
 * The answer to an accepted call: the Board said in words, and after its first sentence what the call bound by value
 * (ADR-0720), each input's rows and the sum of each number column, so that the AI checks what was read against what it
 * meant to write.
 */
function sayCall(said: string, data: Readonly<Record<string, Snapshot>>, byValue: readonly string[]): string {
    if (byValue.length === 0) return said;
    const first = said.indexOf('. ') + 1;
    const read = byValue.map(name => sayRead(name, defined(data[name], `input '${name}'`)));
    return first === 0 ? `${said} ${read.join(' ')}` : `${said.slice(0, first)} ${read.join(' ')}${said.slice(first)}`;
}

function sayRead(name: string, snapshot: Snapshot): string {
    const parts = [`${name}, by value: ${count(snapshot.rowCount, 'row')}`];
    if (snapshot.rowCount === 0) return `${parts.join('; ')}.`;
    const blanks: string[] = [];
    for (const column of snapshot.columns) {
        let blank = 0;
        for (let row = 0; row < snapshot.rowCount; row++) if (column.isBlank(row)) blank++;
        if (blank > 0) blanks.push(`${column.name} ${grouped(blank)}`);
        switch (column.kind) {
            case 'decimal': {
                let sum: SnapshotDecimal | undefined = decimalZero;
                for (let row = 0; row < snapshot.rowCount && sum !== undefined; row++) {
                    const value = column.valueAt(row);
                    if (value !== null) sum = decimalAdd(sum, value);
                }
                parts.push(sum === undefined ? `${column.name} sums past a decimal's range` : `${column.name} sums to ${decimalText(decimalCanonical(sum))}`);
                break;
            }
            case 'integer': {
                let sum = 0n;
                for (let row = 0; row < snapshot.rowCount; row++) {
                    const value = column.valueAt(row);
                    if (value !== null) sum += value;
                }
                parts.push(`${column.name} sums to ${sum.toString()}`);
                break;
            }
            case 'double': {
                let sum = 0;
                for (let row = 0; row < snapshot.rowCount; row++) {
                    const value = column.valueAt(row);
                    if (value !== null) sum += value;
                }
                parts.push(Number.isFinite(sum) ? `${column.name} sums to about ${jsonDoubleText(sum)}` : `${column.name} sums to no finite number`);
                break;
            }
            case 'text': case 'date': case 'boolean':
                break;
            default:
                unreachable(column);
        }
    }
    if (blanks.length > 0) parts.push(`Blanks: ${blanks.join(', ')}`);
    return `${parts.join('; ')}.`;
}

/**
 * The Board said in words, as the tool answers an accepted one: what its inputs compute and how many of their rows are
 * Blank for it (ADR-0802), then its views in the layout's order, each with what it
 * shows, then its links, the charts read together and its outputs. The counterpart of C#'s `BoardSpec.Say`.
 */
export function sayBoard(bound: BoundBoard): string {
    const reading = bound.board;
    const cells = reading.layout.flatMap(row => row.cells);
    let text = `${reading.title === '' ? 'The Board' : `Board "${reading.title}"`}: ${count(cells.length, 'view')} in ${count(reading.layout.length, 'row')}.`;
    for (const input of reading.inputs) {
        if (input.entered.length > 0) text += ` ${sayEntered(input, bound)}`;
        if (input.computed.length > 0) text += ` ${sayComputed(input, bound)}`;
    }
    for (const cell of cells) text += ` ${sayView(bound.view(cell.view))}`;
    for (const link of reading.links) {
        text += link.by === 'filters'
            ? ` The filters of ${link.from} narrow ${and(link.to)} on ${and(link.on)}.`
            : ` A selection in ${link.from}${opensOf(bound.view(link.from)) ? ', or what is opened there,' : ''} narrows ${and(link.to)} on ${and(link.on)}.`;
    }
    for (const together of reading.sync) text += ` ${and(together)} are read at one position and narrowed to one range.`;
    for (const output of reading.outputs) {
        text += ` "${output.confirm}" hands on ${and(output.on)} of ${output.entered ? 'every row filled in' : `the rows selected in ${output.from}`}, as output ${output.name}.`;
    }
    if (reading.links.length === 0 && reading.outputs.length === 0) text += ' No view narrows another, and nothing is handed on.';
    // What the user changed and the Board keeps, then what it dropped (ADR-0722): the AI describes the Board the user
    // is looking at, not the one it wrote.
    const kept = cells.flatMap(cell => { const said = sayKept(bound, bound.view(cell.view)); return said === undefined ? [] : [said]; });
    if (kept.length > 0) text += ` Kept of the user's changes: ${kept.join('; ')}.`;
    if (bound.dropped.length > 0) text += ` Dropped of the user's changes: ${bound.dropped.join(' ')}`;
    return text;
}

// What the user fills in of `input`, and how far they are (ADR-0806). A column no grid shows is one nobody can fill in, which is said.
function sayEntered(input: BoardInput, bound: BoundBoard): string {
    const { name, key } = input;
    const answered = input.entered.filter(({ ask }) => ask !== undefined).map(column => sayAnswered(input, column, bound));
    const entered = input.entered.filter(({ ask }) => ask === undefined);
    if (entered.length === 0) return answered.join(' ');
    const columns = entered.map(({ name: column, kind, choices, startsAs }) => `${oneLine(column)} (${choices === undefined ? kind : `one of ${and(choices.map(oneLine))}`}`
        + `${startsAs === undefined ? '' : `, starting as ${oneLine(startsAs)}`})`);
    const grids = bound.board.views.filter(view => view.kind === 'grid').filter(view => view.grid.data === name);
    const unshown = entered.map(column => column.name).filter(column => !grids.some(view => view.grid.columns.some(shown => shown.column === column)));
    const rows = bound.enteredRows(name).length;
    return `The user fills in ${and(columns)} of ${oneLine(name)}, each row known by ${and(key.map(oneLine))}, and has filled in ${rows === 0 ? 'none' : count(rows, 'row')} so far`
        + `${unshown.length === 0 ? '' : `; no grid shows ${and(unshown.map(oneLine))}, so nobody can fill ${unshown.length === 1 ? 'it' : 'them'} in`}.${answered.map(said => ` ${said}`).join('')}`;
}

// How far an AI is with an AI Column (ADR-0893). Its values are not told: a view by the column counts them.
function sayAnswered({ name }: BoardInput, { name: column, kind, choices, reads }: EnteredColumn, bound: BoundBoard): string {
    const { rowCount } = defined(bound.data.get(name), `input '${name}'`);
    const done = bound.answeredCount(name, column);
    const shown = bound.board.views.some(view => view.kind === 'grid' && view.grid.data === name && view.grid.columns.some(one => one.column === column));
    return `Another AI answers ${oneLine(column)} (${choices === undefined ? kind : `one of ${and(choices.map(oneLine))}`}) of ${oneLine(name)} row by row, from ${and(reads.map(oneLine))}, and has answered `
        + `${done === 0 ? 'none' : grouped(done)} of ${count(rowCount, 'row')} so far; ${!shown ? 'no grid shows it, so nobody can have it answered' : done === rowCount ? 'the user may write over any answer' : 'the user has the rest answered from under the grid, and may write over any answer'}.`;
}

// What `input` computes, and how many of its rows have no answer and why (ADR-0802): an empty cell alone says neither.
function sayComputed({ name, computed }: BoardInput, bound: BoundBoard): string {
    const { rowCount } = defined(bound.data.get(name), `input '${name}'`);
    const formulas = computed.map(column => `${oneLine(column.name)} as ${oneLine(column.formula.slice(1).trim())}`);
    const blank = defined(bound.computed.get(name), `what input '${name}' computes`).blanks.filter(column => column.count > 0).map((column, i) => {
        const reasons = [
            ...(column.missingValue > 0 ? ['a value is missing'] : []),
            ...(column.zeroDivisor > 0 ? ['the divisor is 0'] : []),
            ...(column.notFinite > 0 ? ['the answer is no finite number'] : []),
        ];
        const rows = i === 0 ? `is Blank in ${grouped(column.count)} of ${count(rowCount, 'row')}` : `in ${grouped(column.count)}`;
        return `${oneLine(column.column)} ${rows}, where ${reasons.length === 1 ? '' : `${reasons.slice(0, -1).join(', ')} or `}${defined(reasons.at(-1), 'why a row is Blank')}`;
    });
    const last = blank.pop();
    const blanks = last === undefined ? '' : `; ${blank.length === 0 ? '' : `${blank.join(', ')}, and `}${last}`;
    return `${oneLine(name)} computes ${and(formulas)}${blanks}.`;
}

// What of the user's change to `view` the Board keeps, in what changes a figure the user reads: a grid's sort, filter
// and hidden columns, a pivot's layout, a chart's hidden series, range and scale. Undefined where there is none.
function sayKept(bound: BoundBoard, view: BoundView): string | undefined {
    const { id } = view.view;
    const diff = bound.diff;
    switch (view.kind) {
        case 'grid': {
            const change = diff.grids.get(id);
            if (change === undefined) return undefined;
            const spec = view.view.grid;
            const header = (name: string) => headerOf(spec, name);
            const parts: string[] = [];
            const { sorts, filter } = change.viewState;
            if (!sameSorts(sorts, spec.viewState.sorts)) {
                parts.push(sorts.length === 0 ? 'unsorted' : `sorted by ${sorts.map(sort => `${header(sort.column)} ${sort.direction}`).join(', then ')}`);
            }
            if (!sameGridFilter(filter, spec.viewState.filter)) {
                parts.push(filter === undefined ? 'unfiltered' : `filtered on ${and(Object.keys(filter.columns).map(header))}`);
            }
            if (change.hidden.length > 0) parts.push(`hiding ${and(change.hidden.map(header))}`);
            return parts.length === 0 ? undefined : `${id} ${and(parts)}`;
        }
        case 'pivot':
            return diff.pivots.has(id) ? `${id} laid out by the user` : undefined;
        case 'chart':
        case 'pivotChart': {
            const change = diff.charts.get(id);
            if (change === undefined) return undefined;
            const parts: string[] = [];
            if (change.hiddenSeries.length > 0) parts.push(`hiding series ${and(change.hiddenSeries)}`);
            if (change.range !== undefined) {
                // An empty range is the whole of a chart that opens at a period (ADR-0939).
                parts.push(change.range.period !== undefined ? `at the period "${change.range.period}"` : Object.keys(change.range).length === 0 ? 'returned to the whole' : 'narrowed to a range');
            }
            if (change.scale !== undefined) parts.push(`on a ${change.scale} axis`);
            if (change.opened.length > 0) parts.push(`opened to ${change.opened.join(' › ')}`);
            parts.push(...saySketchesChange({ sketches: change.sketches, removed: change.sketchesRemoved }));
            return parts.length === 0 ? undefined : `${id} ${and(parts)}`;
        }
        // The user changes nothing in a figure (ADR-0760, section 9).
        case 'figure':
            return undefined;
        case 'sheet': {
            const change = diff.sheets.get(id);
            return change === undefined ? undefined : `${id}, changed by the user: ${saySheetChange(change)}`;
        }
        default:
            return unreachable(view);
    }
}

// Whether a click goes into a view's bars, which narrows by its links as a selection does (ADR-0937).
const opensOf = (view: BoundView): boolean => view.kind === 'chart' && !view.thinned && view.whole.opensInto.length > 0;

// A column's header in a grid, or its own name where the grid narrows by one it does not show.
function headerOf(spec: GridViewSpecReading, name: string): string {
    const shown = spec.columns.find(column => column.column === name);
    return shown === undefined ? name : shown.header;
}

// What a grid opens filtered on (ADR-0807); its figures say how many rows that leaves.
function openedOn(spec: GridViewSpecReading): string {
    const { filter } = spec.viewState;
    return filter === undefined || Object.keys(filter.columns).length === 0 ? '' : `; opened filtered on ${and(Object.keys(filter.columns).map(name => headerOf(spec, name)))}`;
}

// What a Value Field shows, as the answer says it: a Custom Aggregation by its name, of its field where it reads it (ADR-0888).
function summarized(layout: PivotLayout, value: PivotValueField): string {
    if (layout.calculatedFields?.some(({ name }) => name === value.field) === true) return `the calculated field ${value.field}`;
    const custom = value.customAggregation;
    if (custom === undefined) return `${aggregationTitle(value.aggregation)} of ${value.field}`;
    return pivotReadsOwnField(custom.expression) ? `${custom.name} of ${value.field}` : custom.name;
}

// A field a pivot places, as the answer says it: a Field Group by the field it groups and how (ADR-0783).
function placedAs(layout: PivotLayout, name: string): string {
    const group = layout.groups?.find(each => each.name === name);
    if (group === undefined) return name;
    if (group.kind === 'range') return `${group.field} in ranges of ${jsonDoubleText(group.width)}`;
    return `${group.field} by ${group.days === undefined ? group.unit : `${group.days} days`}`;
}

function sayView(view: BoundView): string {
    const { id, title } = view.view;
    const named = title === '' ? id : `${id} ("${title}")`;
    switch (view.kind) {
        case 'grid': {
            const rows = view.snapshot === undefined ? 'rows fetched' : count(view.snapshot.rowCount, 'row');
            const headers = view.columns.map(column => plainHeader(defined(column.header, `the header of column '${column.name}'`)));
            // A tone is said, since a host whose theme sets no tone colour shows none (ADR-0721).
            const tones = view.view.grid.columns.flatMap(column => column.tone === undefined ? []
                : [`${column.header} ${toned(column.tone)}`]);
            const said = [
                ...sayTrends(view.view.trends, view.view.grid, name => headerOf(view.view.grid, name), view.snapshot),
                ...sayHighlight(view.view.highlight, name => headerOf(view.view.grid, name), view.snapshot),
            ];
            return `${named} is a grid of ${rows} over ${view.view.grid.data}, showing ${and(headers)}${tones.length === 0 ? '' : `; ${and(tones)}`}${said.length === 0 ? '' : `; ${said.join('; ')}`}${openedOn(view.view.grid)}${gathered(view)}.`;
        }
        case 'pivot': {
            const layout = view.layout;
            const parts: string[] = [];
            if (layout.rows.length > 0) parts.push(`rows ${and(layout.rows.map(f => placedAs(layout, f.field)))}`);
            if (layout.columns.length > 0) parts.push(`columns ${and(layout.columns.map(f => placedAs(layout, f.field)))}`);
            if (layout.filters.length > 0) parts.push(`filtered by ${and(layout.filters.map(f => placedAs(layout, f.field)))}`);
            parts.push(layout.values.length === 0 ? 'no values' : `values ${and(layout.values.map(value => summarized(layout, value)))}`);
            const rows = view.snapshot === undefined ? 'a report' : count(view.snapshot.rowCount, 'row');
            return `${named} is a pivot of ${rows} of ${view.view.input}: ${parts.join('; ')}.`;
        }
        case 'chart': {
            if (view.refusal !== undefined && view.waits !== undefined) {
                return `${named} is a chart, a 3D surface drawn once a selection narrows its rows, and until then in its place: ${view.waits.shown} Every row together is refused: ${view.waits.reason}`;
            }
            const reading = view.reading;
            if (reading.surface !== undefined) return `${named} is a chart. ${surfaceSummary(reading.surface, reading.title)}`;
            let scene: ChartScene;
            try {
                scene = buildScene(reading.definition, { width: 800, height: 400 });
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0340: a chart its definition refuses is said in the answer, as C#'s; anything else is rethrown
                if (!(error instanceof ChartRefusedError)) throw error;
                return `${named} is a chart that cannot be drawn: ${error.message}`;
            }
            // What reading its spec found to say is the AI's to act on: a value its forecast names that no row holds (ADR-0812).
            const titled = [reading.title, reading.opened.join(' › ')].filter(text => text !== '').join(': ');
            const opens = reading.opensInto.length === 0 ? [] : [`A click on a bar opens it into ${reading.opensInto.join(', then ')}.`];
            return [`${named} is a chart.`, chartSummary(reading.definition, scene, titled), ...reading.remarks, ...opens, ...reading.periodsInWords(view.thinned), ...reading.otherNamesInWords()].join(' ');
        }
        case 'pivotChart': {
            const { pivot, kind, stack, down, across } = view.view.chart;
            const drawn = [kind === 'level' ? 'lines' : `${stack ? 'stacked ' : ''}bars`, ...(down ? ['laid across'] : []), ...(across === 'values' ? ['placed by value'] : [])];
            return `${named} is the chart of pivot ${pivot}, in ${drawn.join(', ')}, and follows it.`;
        }
        case 'figure': {
            const { figure } = view.view;
            // What a part took from the figure is said with the rest of it, so that what the AI left out is seen.
            const parts = [`${sayPart(figure)}${figure.tone === undefined ? '' : `, ${toned(figure.tone)}`}`,
                ...figure.compare.map(one => `compared with ${one.label}, ${sayPart(one)}${one.tone === undefined ? '' : `, the difference ${toned(one.tone)}`}`),
                ...(figure.trend === undefined ? [] : [`its trend along ${trendAxis(figure.trend)}, ${sayPart(figure.trend)}`])];
            return `${named} is a figure: ${parts.join('; ')}.`;
        }
        case 'sheet':
            return `${named} is ${saySheet(view)}`;
        default:
            return unreachable(view);
    }
}

function sayPart(part: FigurePart): string {
    const { per } = part;
    if (per === undefined) return sayMeasure(part);
    // Two over the same rows are said once: `Sum of profit / Sum of revenue over trades (quarter: Q4)`.
    if (per.data !== part.data || keptText(part) !== whereText(part.where)) return `${sayMeasure(part)} / ${sayMeasure(per)}`;
    return `${figureName(part)}${overRows(part)}`;
}

function sayMeasure(measure: FigureMeasure): string {
    return `${measureName(measure)}${overRows(measure)}`;
}

function overRows({ data, where }: FigureMeasure): string {
    return ` over ${data}${where.length === 0 ? '' : ` (${whereText(where)})`}`;
}

// How a grid gathers its rows and what its groups and its total show (ADR-0801), of the columns shown: a figure the user
// hid is on no row.
function gathered(view: BoundGridView): string {
    const { grid } = view.view;
    const { groupBy, openLevels, grandTotalRow } = grid;
    const figures = view.columns.map(({ name }) => specColumn(grid, name))
        .flatMap(column => (column.aggregation === undefined ? [] : [`the ${column.aggregation === 'ratioOfSums' ? 'ratio of the sums' : column.aggregation} of ${column.header}`]));
    if (groupBy.length === 0) return grandTotalRow && figures.length > 0 ? `; with a total row showing ${and(figures)}` : '';
    const opened = openLevels === 0 ? 'closed' : openLevels === groupBy.length ? 'open' : `${String(openLevels)} of ${String(groupBy.length)} levels open`;
    return `; grouped by ${and(groupBy.map(name => specColumn(grid, name).header))}, ${opened}`
        + (figures.length === 0 ? '' : `, each group ${grandTotalRow ? 'and a total row ' : ''}showing ${and(figures)}`);
}

function toned(tone: DifferenceTone): string {
    return `toned ${tone === 'sign' ? 'by its sign' : tone === 'negative' ? 'below zero' : 'as a loss where it rises'}`;
}

/** The tool an AI calls to draw a Board: its name, what it does, and the JSON Schema of its input, which is the Board
 * (`board`) and the Data Handle each of its inputs is bound to now (`data`). The counterpart of C#'s `BoardSpec.Tool`. */
export const boardSpecTool: BoardSpecTool = Object.freeze({
    ...drawBoard,
    // A chart view is described by the Chart Spec's own definitions, the ones C#'s draw_chart says too (ADR-0723).
    inputSchema: JSON.stringify({ ...drawBoard.inputSchema, $defs: { ...drawBoard.inputSchema.$defs, ...chartSpecDefinitions } }),
});
