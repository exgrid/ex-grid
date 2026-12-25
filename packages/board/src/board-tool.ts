// The tool an AI calls with a Board (ADR-0340, in ADR-0320's form), as ExBoard's BoardSpec answers it: the Board read
// and bound to the tables its Data Handles name, then said in words, or refused with one sentence naming the path and
// the reason, in the words C# uses. And a Chart Spec as a Board of one view, as draw_chart draws it while an AI
// composes. A host in TypeScript answers the model as a .NET host does (ADR-0370 section 3).

import { sameGridFilter } from '@ex-grid/core';
import { buildScene, chartSummary, ChartRefusedError, ChartSpecRefusedError, readChartSpec, type ChartScene } from '@ex-grid/chart';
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
import { boardInput, boardVersion, readBoard, type BoardReading, type BoardSheetView } from './board-spec';
import { declarationOf, surfaceRefusal } from './chart-view';
import { members } from './json-members';
import {
    figureName, keptText, measureName, trendAxis, whereText, type DifferenceTone, type FigureMeasure, type FigurePart,
} from './figure-spec';
import { saySight } from './board-sight';
import { sayHighlight } from './grid-highlight';
import { specColumn, type GridViewSpecReading } from './grid-view-spec';
import { plainHeader } from './entered-text';
import { defined, elementAt, unreachable } from './must';
import { revertCells, type SheetConflict } from './sheet-merge';
import { revisedCells, sayRevisions, type BoardCellRevision } from './sheet-revision';
import { sayConflicts, saySheet, saySheetChange } from './sheet-said';
import { sameWorkbook, sheetOver, writtenBy } from './sheet-workbook';
import { and, count, grouped, oneLine } from './words';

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
    let root: JsonValue | undefined;
    try {
        root = readJsonText(chartSpec);
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- not JSON: the Chart Spec's reader says so below, in its own words, as C#'s
        if (!(error instanceof JsonTextError)) throw error;
    }
    if (isJsonObject(root) && jsonMember(root, 'surface') !== undefined) throw new BoardRefusedError('surface', surfaceRefusal);
    // Each handle the spec names, in the order first named, with the shape the host gave for it then.
    const named = new Map<string, DataShape>();
    try {
        readChartSpec(chartSpec, handle => {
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
function summarized(value: PivotValueField): string {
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
            const highlighted = sayHighlight(view.view.highlight, name => headerOf(view.view.grid, name), view.snapshot);
            return `${named} is a grid of ${rows} over ${view.view.grid.data}, showing ${and(headers)}${tones.length === 0 ? '' : `; ${and(tones)}`}${highlighted.length === 0 ? '' : `; ${highlighted.join('; ')}`}${openedOn(view.view.grid)}${gathered(view)}.`;
        }
        case 'pivot': {
            const layout = view.layout;
            const parts: string[] = [];
            if (layout.rows.length > 0) parts.push(`rows ${and(layout.rows.map(f => placedAs(layout, f.field)))}`);
            if (layout.columns.length > 0) parts.push(`columns ${and(layout.columns.map(f => placedAs(layout, f.field)))}`);
            if (layout.filters.length > 0) parts.push(`filtered by ${and(layout.filters.map(f => placedAs(layout, f.field)))}`);
            parts.push(layout.values.length === 0 ? 'no values' : `values ${and(layout.values.map(summarized))}`);
            const rows = view.snapshot === undefined ? 'a report' : count(view.snapshot.rowCount, 'row');
            return `${named} is a pivot of ${rows} of ${view.view.input}: ${parts.join('; ')}.`;
        }
        case 'chart': {
            const reading = view.reading;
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
            return [`${named} is a chart.`, chartSummary(reading.definition, scene, titled), ...reading.remarks, ...opens, ...reading.periodsInWords(view.thinned)].join(' ');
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
    name: 'draw_board',
    description: 'Draws a Board: grids, pivots, charts, spreadsheets and single figures laid out in rows over data capabilities already made, with links that '
        + 'narrow one view by what is selected in another, and outputs the user hands on with a confirm. Declare each input\'s '
        + 'columns and types as the capability or describe_data said its shape; a column its data does not hold, such as a variance or a margin, is computed by a formula beside them, never by you, and one the user is to fill in, such as a decision or a note, is entered. In \'data\', bind each input to the Data Handle the capability '
        + 'returned, which costs no tokens whatever the data\'s size; only a small table you made yourself is written as its '
        + 'rows, each an array of its values in the declared order. The Board, not the data, is what is saved and run again '
        + 'without you. A Board that cannot be drawn is refused with the path and the reason; an accepted one is answered with the '
        + 'Board said in words, to check against what was meant, and with the figures its views show: a figure, a pivot\'s report, a grid\'s sums and its groups\', what a sheet\'s formulas come to and a '
        + 'chart\'s first, last, least and greatest values. Answer the user from those figures, and never state one you worked out yourself; a large pivot or grouped grid is told by its first ten items, '
        + 'so sort it by its value to be told the greatest. Where it finds cells of a sheet worth checking, correct what is a mistake of yours before you answer. You cannot see the screen: where it says that something is cut or out of sight, make the column, the row or the view larger and send the Board again before you answer. To change a Board you drew, send it again whole: what the user changed since is kept where you set nothing anew, '
        + 'and the answer says what was kept and dropped; name views or a sheet\'s cells in \'reset\' to drop the user\'s changes on them.',
    inputSchema: String.raw`{
  "type": "object",
  "required": ["board", "data"],
  "additionalProperties": false,
  "properties": {
    "board": {
      "type": "object",
      "description": "The Board, as it is saved and run again.",
      "required": ["version", "inputs", "views", "layout"],
      "additionalProperties": false,
      "properties": {
        "version": { "const": 1 },
        "title": { "type": "string" },
        "inputs": {
          "type": "object",
          "description": "Each input by name, its columns declared as the capability said its shape; {} for a Board of sheets that read none.",
          "additionalProperties": {
            "type": "object",
            "required": ["columns"],
            "additionalProperties": false,
            "properties": {
              "columns": {
                "type": "array",
                "minItems": 1,
                "items": {
                  "type": "object",
                  "required": ["name", "type"],
                  "additionalProperties": false,
                  "properties": {
                    "name": { "type": "string" },
                    "type": { "enum": ["text", "decimal", "double", "integer", "date", "boolean"] }
                  }
                }
              },
              "key": { "type": "array", "items": { "type": "string" }, "description": "With 'entered': the columns whose values together name one row, which what the user types belongs to; no two rows may share them." },
              "entered": {
                "type": "array",
                "description": "Columns the user fills in on any grid that shows them: a decision, a note, another budget to try. Each is a column of the input to every view and to 'computed', which follow as the user types; never written in 'data'. Hand them on by an output with 'entered'.",
                "items": {
                  "type": "object",
                  "required": ["name", "type"],
                  "additionalProperties": false,
                  "properties": {
                    "name": { "type": "string" },
                    "type": { "enum": ["text", "decimal", "double", "integer", "date", "boolean"] },
                    "choices": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "For text: the only values it takes." },
                    "startsAs": { "type": "string", "description": "A column of 'columns', of the same type, whose value stands in each row until the user types another: how a user tries other values of a column, which is itself never changed. Left out, each row starts empty." },
                    "ask": { "type": "string", "description": "A question about one row, which another AI answers for each: a class, a summary, a sentiment of a text no formula can read, never what a formula computes. You see none of the values: count them with a pivot, a figure or a chart by the column. Say in it what each choice means where that is not plain. Give 'choices' wherever the answer is one of a few." },
                    "reads": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "With 'ask': the columns of 'columns' that AI is shown of a row, no more than the question needs." }
                  }
                }
              },
              "computed": {
                "type": "array",
                "description": "Columns the Board computes from these, row by row, each a column of the input to every view and link; never written in 'data'. A column that divides by a column is a ratio, and no view sums it: a figure divides the sums, with 'per'.",
                "items": {
                  "type": "object",
                  "required": ["name", "formula"],
                  "additionalProperties": false,
                  "properties": {
                    "name": { "type": "string" },
                    "formula": { "type": "string", "description": "As in a column of an Excel table, over numbers: =([@pnl]-[@budget])/[@budget]. Takes + - * /, parentheses and plain numbers, no function; reads the columns above and those computed before it. A row with a value missing, or a divisor of 0, is Blank." }
                  }
                }
              }
            }
          }
        },
        "views": {
          "type": "array",
          "minItems": 1,
          "items": {
            "type": "object",
            "required": ["id"],
            "additionalProperties": false,
            "description": "One of grid, pivot, chart, figure and sheet.",
            "properties": {
              "id": { "type": "string" },
              "title": { "type": "string" },
              "grid": {
                "type": "object",
                "required": ["data", "columns"],
                "additionalProperties": false,
                "properties": {
                  "data": { "type": "string", "description": "The input it shows." },
                  "columns": {
                    "type": "array",
                    "minItems": 1,
                    "items": {
                      "type": "object",
                      "required": ["column"],
                      "additionalProperties": false,
                      "properties": {
                        "column": { "type": "string" },
                        "header": { "type": "string" },
                        "format": {
                          "type": "string",
                          "description": "An Excel format code; a decimal or double column always gives one, as its places are yours to choose."
                        },
                        "tone": {
                          "enum": ["sign", "negative"],
                          "description": "A number column toned by its sign: a gain and a loss each, or a loss alone; the colours are the host's theme's."
                        },
                        "aggregation": {
                          "enum": ["sum", "count", "average", "max", "min", "ratioOfSums"],
                          "description": "The figure each group and the grand total show in this column; a text, date or boolean column takes count alone. A computed column that divides by a column takes ratioOfSums, the sums divided: a margin's total, never a sum of margins."
                        },
                        "width": { "type": "number" },
                        "pinned": { "type": "boolean" }
                      }
                    }
                  },
                  "sorts": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": { "column": { "type": "string" }, "direction": { "enum": ["Ascending", "Descending"] } }
                    }
                  },
                  "where": { "$ref": "#/$defs/figureWhere", "description": "The rows it opens with, as a figure's where; the user can lift it. Left out, every row." },
                  "highlight": {
                    "type": "array",
                    "description": "What stands out by value: each entry a look on the rows its 'when' holds on, or a paint of whole number columns. The first look that holds on a cell decides.",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "properties": {
                        "look": { "enum": ["bad", "warning", "good"], "description": "What the row is, and never a colour." },
                        "when": { "$ref": "#/$defs/figureWhere", "description": "The rows a look falls on, by any column of the input, every one holding; to compare two columns, compute one of their difference." },
                        "paint": { "enum": ["bar", "highGood", "lowGood", "strength"], "description": "In place of a look: a bar as long as the number, or the cell's ground, red up to green, green up to red, or white up to blue; not over an input held on a server." },
                        "columns": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "The columns shown that take it; a look without them takes the whole row, a paint needs them." }
                      }
                    }
                  },
                  "filter": { "type": "object", "description": "In place of 'where', a saved view's filter as it was handed to you; never written by you." },
                  "groupBy": {
                    "type": "array",
                    "minItems": 1,
                    "items": { "type": "string" },
                    "description": "The columns to group by, outermost first, each listed in 'columns' as well: use it when the rows are wanted under each group's figures, and a pivot when the figures alone are."
                  },
                  "openLevels": { "type": "integer", "minimum": 0, "description": "How many levels of groups are open at first; left out, every group is closed." },
                  "grandTotalRow": { "type": "boolean", "description": "A last row of every row's figures, there once a column has an aggregation; false where the groups are not to be added, as currencies are not." }
                }
              },
              "pivot": {
                "type": "object",
                "required": ["data", "layout"],
                "additionalProperties": false,
                "properties": {
                  "data": { "type": "string", "description": "The input it pivots." },
                  "layout": { "$ref": "#/$defs/pivotLayout" }
                }
              },
              "chart": {
                "anyOf": [
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["version", "axis", "series"],
                    "description": "A Chart Spec of an axis across and series on it; where it says Data Handle, name a Board input. Each series says its kind, which decides how its rows are read: level, a quantity at an instant, a point a row joined by a line, never for categories with no order, such as desks; amount, a quantity that belongs whole to one position, such as a desk's P&L or a cash flow on its date, a bar a row from zero, which is how categories are compared, each against its own limit or budget where target names one, or, on an axis with bins, how many of its rows each bin holds, a histogram, and with mirrored two of them back to back; change, what a position adds to the ones before it, such as what each risk factor added to a book's value between two days, a bar a row from where the last one ended to where it takes the running value, a waterfall; observation, one thing measured on two quantities, a marker a row, never joined; priceRange, one period's open, high, low and close a row; distribution, how the values at each position are spread, such as each desk's daily P&L over a year, a box plot, or with outline a violin plot and with dots every value: its rows are the values themselves, one a row and many a position, never quartiles worked out before; span, the two values a position lies between, such as a day's low and high, or what a result comes to at an input's low and at its high, a tornado chart, a bar from the one to the other, or one quantity at two moments, such as each desk's exposure last year and this, two circles and the line between them; profile, one thing measured on several quantities, such as a trade's delta, gamma, vega and rating, which columns names in place of x and y: each row is a line across a scale for each column, or with matrix a dot in the plot of every two of them, for which quantities go together and what some rows have in common; part, a quantity that adds up, with the names of what it is in, such as a market value by asset class, desk and issuer, which levels names in place of x: rectangles within rectangles, a treemap, or rings round a total with parts at sunburst, for which of many parts make up a whole, each with its share; never a quantity that does not add up, such as a VaR or a rate, and never one of both signs, such as a P&L, which is given in colour over a size that has one; flow, a quantity that goes from one name to another and adds up, such as what each business earns, what that is spent on and what is kept, or notional from region through product to desk, which from and to name in place of x, or levels where each row runs through several: a Sankey diagram, bands as wide as their values running left to right between the names, for where a total comes from and where it goes, or with flows chord, where they run both ways, such as who lends to whom, a ring of the names with an arrow each way across it; never of both signs; stage, how much of something got as far as each step it goes through, such as requests asked, quoted, traded and settled, a row a step in their order, what reached one being counted at every step before it too: a funnel, or a pyramid with stages at pyramid, a bar a step as wide as its value with its share of the step before, for how many get through and where they are lost; node, a name that others are joined to, which the chart places: who reports to whom or what owns what, where under names the column of the one above each row, or which counterparties deal with each other, where from and to are the two names a row joins, or edges is a table of what joins them: a tree of boxes, an org chart, or a network of dots, each as large as its y where it has one, for who is under whom and what hangs together; never for a quantity that runs from one name to another and adds up, which is a flow; rateOverInterval, a rate constant over an interval, and amountPerPeriod, a total over an interval drawn as a step of its amount per year, whose rows bound their intervals: with step preceding (the default) a row's y holds from the previous row's x to its own, so the first row only opens the first interval and its y is null; with step following, from its own x to the next row's, so the last row's y is null. An amount has one row a position, or, where the axis' drill names the columns under it, any number, which each bar adds up and a click opens: rows of a longer table are otherwise added up before they are handed in, or drawn as a pivot. For the largest or the smallest few give the axis an order, and for a Pareto chart the amount a cumulative as well. A panel's amounts stand side by side, and those naming one stack on top of one another. Levels naming one stack are drawn as areas on top of one another, for what a total is made of over time, such as balances by desk: never rates or prices, which do not add up; one level alone in a stack is a filled area. Where one series of such a stack has no value the stack is not drawn, and the chart says at how many positions, so give every series a row at every position. A change's totals are the rows its total column marks, or the one bar it names in sum; where the rows between two totals come to another figure than the second, the chart says both.",
                    "properties": {
                      "version": { "const": 1, "description": "The version of the Chart Spec." },
                      "title": { "type": "string", "description": "The chart's title." },
                      "axis": { "$ref": "#/$defs/axis" },
                      "series": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/series" } },
                      "referenceLines": {
                        "type": "array",
                        "items": { "$ref": "#/$defs/referenceLine" },
                        "description": "What the values are read against: a limit, a target, an average, a quarter. Never a series of equal points."
                      },
                      "axisBreaks": {
                        "type": "array",
                        "description": "Leaves out of a vertical axis a stretch no value stands in: [{\"axis\": \"left\"}] where one value is many times the others and they could not be read beside it. The chart finds the stretch, cuts across it and says what is left out. Heights across it do not compare, so not where the point is how much larger the one is.",
                        "items": {
                          "type": "object",
                          "additionalProperties": false,
                          "properties": {
                            "axis": { "enum": ["left", "right"], "description": "By default left. No series may read on the other axis of its panel." },
                            "panel": { "type": "string", "description": "The panel of the series it is for, if they name one." },
                            "from": { "type": "number", "description": "Where it starts, with to where it ends: only where the user says so." },
                            "to": { "type": "number" }
                          }
                        }
                      },
                      "eventMarks": {
                        "type": "array",
                        "items": { "$ref": "#/$defs/eventMark" },
                        "description": "What happened along the axis, named above the chart: a rate cut, a limit raised, two trades booked twice."
                      },
                      "stackLabels": {
                        "$ref": "#/$defs/pointLabels",
                        "description": "What each stack comes to, written past its end; its series is the stack's name."
                      },
                      "round": {
                        "enum": ["pie", "donut"],
                        "description": "Draws a stack of shares as circles, for the few parts of a whole: every series gives stack and share, split names the column whose values are the slices, and x the column whose values are a circle each, left out for one circle. Bars compare parts better."
                      },
                      "heatMap": {
                        "type": "object",
                        "additionalProperties": false,
                        "description": "Reads the chart by colour: each series a row, first at the top, and each value a cell at its x, as P&L by desk and month or a correlation matrix. One series of kind amount or level whose split names the column of the rows. {} runs from low to high in one hue; give centre where the values part at one, as 0 for a P&L or a correlation. pointLabels at all writes the values in the cells.",
                        "properties": {
                          "centre": { "type": "number" },
                          "title": { "type": "string", "description": "What the colours are; the split series' name where left out." }
                        }
                      },
                      "matrix": {
                        "type": "boolean",
                        "description": "true draws profile series as a scatter plot of every two of their columns, and not as lines: for up to some six columns."
                      },
                      "parts": {
                        "enum": ["treemap", "sunburst"],
                        "description": "How a part series is drawn: a treemap by default, which has room for hundreds of parts, or a sunburst, whose rings show the levels, for some tens."
                      },
                      "flows": {
                        "enum": ["sankey", "chord"],
                        "description": "How a flow series is drawn: a Sankey diagram by default, whose names stand in columns from where the flows begin to where they end, so that none may come back; or a chord diagram, whose names stand around a ring, for flows both ways between some three to twenty names, given by from and to, with the column in from as the split too for a colour each."
                      },
                      "stages": {
                        "enum": ["funnel", "pyramid"],
                        "description": "How stage series are drawn: a funnel by default, the first stage at the top, or a pyramid, the first at its foot."
                      },
                      "nodes": {
                        "enum": ["tree", "network"],
                        "description": "How a node series is drawn: with under a tree by default, boxes under the one above them, else a network, dots placed so that what is joined stands together. Give tree beside from and to where each name has one above it at the most, such as owners and what they own."
                      },
                      "directed": { "type": "boolean", "description": "true where a network's edges run one way, such as from who lends to who borrows: each ends in an arrow." },
                      "across": { "type": "boolean", "description": "true runs a tree across the page, from left to right, and false down it; left out, it takes the one with room for its words." },
                      "notes": {
                        "type": "array",
                        "items": { "type": "string" },
                        "description": "Lines said under the chart, such as the data's source."
                      }
                    }
                  },
                  {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["pivot"],
                    "description": "The chart of a pivot of this Board, beside it or anywhere on it: its rows across, its columns and values as series, its own figures. It follows the pivot as the user lays it out, filters it or narrows it, so use it whenever a chart shows what a pivot adds up, and write no Chart Spec for it.",
                    "properties": {
                      "pivot": { "type": "string", "description": "The id of the pivot's view." },
                      "kind": { "enum": ["amount", "level"], "description": "amount, bars from zero, when left out; level, lines, only where the rows are in an order, as dates are." },
                      "stack": { "type": "boolean", "description": "The pivot's columns on top of one another, for sums and counts." },
                      "down": { "type": "boolean", "description": "Bars laid across with their names beside them, for long names or many." },
                      "across": { "enum": ["names", "values"], "description": "values places a single row field of dates or numbers in proportion; names when left out." }
                    }
                  }
                ]
              },
              "figure": {
                "type": "object",
                "required": ["data", "column"],
                "additionalProperties": false,
                "description": "One number shown large: an aggregation of a column over the rows it keeps, with, as wanted, what it is divided by, what it is compared with and a small line of its history. For a question one number answers, and for a row of headline numbers above their detail, each a view of its own.",
                "properties": {
                  "data": { "type": "string", "description": "The input it reads." },
                  "column": { "type": "string", "description": "The column it summarises; one that is not a number takes count alone." },
                  "aggregation": { "$ref": "#/$defs/figureAggregation" },
                  "format": {
                    "type": "string",
                    "description": "An Excel format code for the figure and what it is compared with; left out only for a count and for the sum, max, min or product of an integer column, none of them divided."
                  },
                  "where": { "$ref": "#/$defs/figureWhere" },
                  "tone": { "enum": ["sign", "negative"], "description": "The figure toned by its sign: a gain and a loss each, or a loss alone." },
                  "per": { "$ref": "#/$defs/figurePer" },
                  "compare": {
                    "anyOf": [
                      { "$ref": "#/$defs/figureComparison" },
                      { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/figureComparison" } }
                    ],
                    "description": "Other figures shown under it, each with the difference and its share: a budget, a period before."
                  },
                  "trend": {
                    "type": "object",
                    "required": ["by"],
                    "additionalProperties": false,
                    "description": "The figure computed for each value of a column, drawn as a small line under it. It has no axis: a question about its points is a chart's.",
                    "properties": {
                      "by": { "type": "string", "description": "The column it runs along: a date, a number or text." },
                      "every": { "enum": ["day", "month", "quarter", "year"], "description": "Groups a date column; day when left out." },
                      "where": { "$ref": "#/$defs/figurePartWhere" }
                    }
                  }
                }
              },
              "sheet": {
                "type": "object",
                "required": ["sheets"],
                "additionalProperties": false,
                "description": "A spreadsheet the user works in and changes, with Excel's formulas: a budget, a plan, a what-if, a small model. Rows of data to read are a grid's, and a report of them a pivot's. Its title is the view's, not a cell's: a column is as wide as its longest text.",
                "properties": {
                  "data": {
                    "type": "array",
                    "items": { "type": "string" },
                    "description": "The inputs its formulas read, each a table of the input's name, all of its rows there without being written: =SUMIFS(trades[pnl],trades[desk],$A4)."
                  },
                  "sheets": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/sheet" } }
                }
              }
            }
          }
        },
        "layout": {
          "type": "array",
          "minItems": 1,
          "description": "Rows of views, each view placed once.",
          "items": {
            "type": "object",
            "required": ["views"],
            "additionalProperties": false,
            "properties": {
              "views": { "type": "array", "items": { "type": "string" } },
              "widths": { "type": "array", "items": { "type": "integer", "minimum": 1 }, "description": "The views' shares of the row's width, one each; equal by default. Give a view of more columns more." },
              "height": { "type": "number", "description": "In pixels, by default 320, which shows about eight rows of a sheet or a grid; a view of more scrolls. Allow 30 a row and 80 for its headers to show it whole." }
            }
          }
        },
        "links": {
          "type": "array",
          "description": "A selection of a grid's rows, a pivot's cells or a chart's points (each bar, slice, cell or dot the user clicks, and what was opened where its axis has a drill) narrows other views to the rows whose values in 'on' it selects. With \"by\": \"filters\", a pivot's own filters, its slicers and timelines among them, do instead, from the start and as the user changes them: put in 'on' the columns those filters are on.",
          "items": {
            "type": "object",
            "required": ["from", "to", "on"],
            "additionalProperties": false,
            "properties": {
              "from": { "type": "string" },
              "to": { "type": "array", "items": { "type": "string" } },
              "on": { "type": "array", "items": { "type": "string" } },
              "by": { "enum": ["selection", "filters"] }
            }
          }
        },
        "sync": {
          "type": "array",
          "description": "Charts, by their views' ids, read together, a list for each that belong together: what the reader points at in one is shown in the others at the same date, number or name, and a range narrowed in one narrows the others. Say it wherever two charts lie along the same axis, such as a P&L and a volatility by day. Their axes hold the same values and say the same shows, and none is of circles, profiles, parts, flows or stages.",
          "items": {
            "type": "array",
            "minItems": 2,
            "items": { "type": "string" }
          }
        },
        "outputs": {
          "type": "object",
          "description": "What the user hands on from a grid, only when they press its confirm: its selected rows, by 'on', or every row they filled in, by 'entered'.",
          "additionalProperties": {
            "type": "object",
            "required": ["from", "confirm"],
            "additionalProperties": false,
            "properties": {
              "from": { "type": "string" },
              "on": { "type": "array", "items": { "type": "string" }, "description": "The columns whose values name the selected rows." },
              "entered": { "const": true, "description": "Instead of 'on': hands on each row the user filled in, by the input's key, with what they typed." },
              "confirm": { "type": "string" }
            }
          }
        }
      }
    },
    "data": {
      "type": "object",
      "description": "Each input by name: the Data Handle it is bound to now, or its rows.",
      "additionalProperties": { "anyOf": [{ "type": "string" }, { "type": "array", "items": { "type": "array" } }] }
    },
    "reset": {
      "type": "array",
      "items": { "type": "string" },
      "description": "Views, by id, whose changes by the user are dropped as the Board is drawn again: to show again what the user hid, or undo their sort. Cells of a sheet, as plan!C3, plan!C3:C8 or, where it holds several Sheets, plan!Costs!C3: what the user typed there gives way to yours. An input, by name: what the user filled in on it is let go."
    }
  },
  "$defs": {
    "sheet": {
      "type": "object",
      "required": ["name", "cells"],
      "additionalProperties": false,
      "properties": {
        "name": { "type": "string", "description": "On its tab, and in a reference to it from another: Rates!B2, 'My plan'!B2." },
        "cells": {
          "type": "object",
          "description": "By address. A cell (B2) or a range (D4:D20) given one value holds it in every cell, a formula's relative references moving from the range's first cell as Excel's fill moves them. A cell given an array of rows is a block to the right and down from it, null leaving a cell empty. No cell is written twice. A figure that follows from others is a formula, never a number you worked out.",
          "additionalProperties": { "$ref": "#/$defs/sheetCell" }
        },
        "formats": {
          "type": "array",
          "description": "Applied in order, each setting what it names and leaving the rest.",
          "items": { "$ref": "#/$defs/sheetFormat" }
        },
        "highlight": {
          "type": "array",
          "description": "What stands out by value and keeps to it as the user types: each entry a look on the cells of its range its 'when' holds on, or a paint of the range's numbers. The first look that holds on a cell decides.",
          "items": {
            "type": "object",
            "required": ["range"],
            "additionalProperties": false,
            "properties": {
              "range": { "type": "string", "description": "D2:D9; A2:D9 for whole rows of a table. Leave its header and its total out." },
              "look": { "enum": ["bad", "warning", "good"], "description": "What the cell is, and never a colour." },
              "when": { "type": "string", "description": "For a look: a formula that is true or false, written for the range's first cell and moved for the others as a fill moves it: \"=D2<0\", or \"=$D2<0\" over A2:D9 to mark each row by its column D. It reads cells, never an input." },
              "paint": { "enum": ["bar", "highGood", "lowGood", "strength"], "description": "In place of a look: a bar as long as the number, or the cell's ground, red up to green, green up to red, or white up to blue." }
            }
          }
        },
        "widths": {
          "type": "object",
          "description": "In characters, by column (A) or columns (B:D); a column left out is as wide as what it shows.",
          "additionalProperties": { "type": "number", "exclusiveMinimum": 0, "maximum": 255 }
        },
        "frozen": {
          "type": "object",
          "additionalProperties": false,
          "description": "Leading rows and columns that stay in sight.",
          "properties": { "rows": { "type": "integer", "minimum": 0, "maximum": 20 }, "columns": { "type": "integer", "minimum": 0, "maximum": 10 } }
        }
      }
    },
    "sheetCell": {
      "description": "A number, true and false are themselves. Text beginning with = is a formula in Excel's English spelling; 2026-12-24 and 2026-12-24T09:30 are dates; {\"text\": \"0042\"} is text whatever it looks like; other text is text. A formula that spills, =SORT(UNIQUE(trades[desk])), needs empty cells below it; beside it, sum row by row: =IF($A4=\"\",\"\",SUMIFS(trades[pnl],trades[desk],$A4)).",
      "anyOf": [
        { "type": ["number", "boolean", "string"] },
        { "$ref": "#/$defs/sheetText" },
        { "type": "array", "minItems": 1, "items": { "type": "array", "items": { "anyOf": [{ "type": ["number", "boolean", "string", "null"] }, { "$ref": "#/$defs/sheetText" }] } } }
      ]
    },
    "sheetText": { "type": "object", "required": ["text"], "additionalProperties": false, "properties": { "text": { "type": "string" } } },
    "sheetFormat": {
      "type": "object",
      "required": ["range"],
      "additionalProperties": false,
      "properties": {
        "range": { "type": "string", "description": "A3:D3, a cell, whole columns (B:D) or whole rows (3:3)." },
        "number": { "type": "string", "description": "An Excel format code, such as #,##0 or 0.0%." },
        "align": { "enum": ["general", "left", "center", "right"] },
        "bold": { "type": "boolean" },
        "italic": { "type": "boolean" },
        "underline": { "type": "boolean" },
        "strikethrough": { "type": "boolean" },
        "colour": { "type": "string", "pattern": "^#[0-9A-Fa-f]{6}$", "description": "The text's." },
        "fill": { "type": "string", "pattern": "^#[0-9A-Fa-f]{6}$" },
        "borders": {
          "type": "object",
          "additionalProperties": false,
          "description": "The range's edges, and the lines inside it.",
          "properties": {
            "top": { "$ref": "#/$defs/sheetLine" },
            "bottom": { "$ref": "#/$defs/sheetLine" },
            "left": { "$ref": "#/$defs/sheetLine" },
            "right": { "$ref": "#/$defs/sheetLine" },
            "insideHorizontal": { "$ref": "#/$defs/sheetLine" },
            "insideVertical": { "$ref": "#/$defs/sheetLine" }
          }
        }
      }
    },
    "sheetLine": { "enum": ["thin", "medium", "thick", "double", "dotted", "dashed"] },
    "figureAggregation": {
      "enum": ["sum", "count", "average", "max", "min", "product", "countNumbers", "stdDev", "stdDevp", "var", "varp"],
      "description": "sum when left out."
    },
    "figurePer": {
      "type": "object",
      "additionalProperties": false,
      "description": "What the figure is divided by, each side aggregated first: a margin is the sum of profit per the sum of revenue, never an average of margins. Say what differs from the figure, one member at least; what is left out is the figure's own.",
      "properties": {
        "data": { "type": "string", "description": "Another input; the figure's where is then not its own." },
        "column": { "type": "string" },
        "aggregation": { "$ref": "#/$defs/figureAggregation" },
        "where": { "$ref": "#/$defs/figurePartWhere" }
      }
    },
    "figureComparison": {
      "type": "object",
      "required": ["label"],
      "additionalProperties": false,
      "description": "Say what differs from the figure, one of column, aggregation, per, where and data at least; what is left out is the figure's own. One that names a column or data is divided only by a per of its own. A target the user names is an input of its own, bound by its rows.",
      "properties": {
        "label": { "type": "string", "description": "What it is, shown beside it, such as Budget." },
        "data": { "type": "string", "description": "Another input; the figure's where is then not its own." },
        "column": { "type": "string" },
        "aggregation": { "$ref": "#/$defs/figureAggregation" },
        "per": { "$ref": "#/$defs/figurePer" },
        "where": { "$ref": "#/$defs/figurePartWhere" },
        "tone": { "enum": ["sign", "negative", "reversed"], "description": "The difference toned by its sign, or reversed where a rise is bad, as for a cost; left out, neither a rise nor a fall is said to be good." }
      }
    },
    "figurePartWhere": {
      "description": "As the figure's where, whose conditions it replaces column by column; null lifts the figure's condition on a column.",
      "type": "object",
      "additionalProperties": { "anyOf": [{ "$ref": "#/$defs/figureCondition" }, { "type": "null" }] }
    },
    "figureWhere": {
      "type": "object",
      "description": "The rows kept, by column, all of which must hold.",
      "additionalProperties": { "$ref": "#/$defs/figureCondition" }
    },
    "figureCondition": {
      "description": "A list of values, null for a Blank; or, for a number or a date, a range whose ends are both kept. A date takes a range alone, and one written without a time is its whole day.",
      "anyOf": [
        { "type": "array", "minItems": 1, "items": { "type": ["string", "number", "boolean", "null"] } },
        {
          "type": "object",
          "minProperties": 1,
          "additionalProperties": false,
          "properties": { "from": { "type": ["string", "number"] }, "to": { "type": ["string", "number"] } }
        }
      ]
    },
    "axis": {
      "type": "object",
      "additionalProperties": false,
      "required": ["values"],
      "properties": {
        "values": { "enum": ["dates", "numbers", "labels"], "description": "What the positions across are; a date may have its time of day." },
        "title": { "type": "string" },
        "scale": {
          "enum": ["proportional", "categories", "logarithmic"],
          "description": "How positions are placed; by default labels are categories and the rest proportional."
        },
        "packed": {
          "type": "boolean",
          "description": "A dates axis with a priceRange: one slot a session, the days nobody traded skipped. A form of bricks or columns packs it by itself."
        },
        "down": {
          "type": "boolean",
          "description": "Runs the positions down the left side, each name whole beside its row, so that amounts and changes lie as horizontal bars: for long names, or for more than about ten. Takes amount, change, level, distribution and span series. Stages run down unless this is false."
        },
        "format": {
          "type": "string",
          "description": "An Excel format code the positions are written by: a date code across dates, such as mmm yyyy or hh:mm, or a number code across numbers."
        },
        "groups": {
          "type": "array",
          "minItems": 1,
          "items": { "type": "string" },
          "description": "Columns that say which groups the labels stand in, outermost first, such as [\"Region\"] with x \"Country\": each group's positions stand together, its name said once under them; a change's rows keep their own order. Not x itself. Every series' table holds them, and a position is then named whole as \"Europe / Italy\"."
        },
        "bins": {
          "type": "object",
          "additionalProperties": false,
          "maxProperties": 1,
          "description": "Divides an axis of numbers into bins of one width, for how values spread, a histogram: an amount then names x and no y, and is how many of its rows each bin holds. {} takes the width the values ask for, which the answer says.",
          "properties": {
            "width": { "type": "number", "exclusiveMinimum": 0 },
            "count": { "type": "integer", "minimum": 1, "maximum": 1000, "description": "About how many bins; their width is round." }
          }
        },
        "order": {
          "type": "object",
          "additionalProperties": false,
          "description": "Stands the names of a labels axis in the order of a value, for the largest or the smallest few, and beside an amount's cumulative a Pareto chart: {} puts the largest first. Name it instead of sorting or cutting the rows yourself.",
          "properties": {
            "by": { "type": "string", "description": "The id of the series whose value it is; needed where there are several." },
            "first": { "enum": ["largest", "smallest"] },
            "most": {
              "type": "integer",
              "minimum": 1,
              "description": "How many names are kept, from the first; the answer says how many are left out and what they come to."
            }
          }
        },
        "drill": {
          "type": "array",
          "minItems": 1,
          "items": { "type": "string" },
          "description": "Columns a click on a bar goes into, in turn, such as [\"desk\", \"trader\"] with x \"region\": the chart opens on x, a click on a region's bar shows its desks, and names above the plot lead back. Each bar is the sum of the rows under it, so hand in the rows and add nothing up yourself. For amounts alone: a rate or a VaR does not add up. Not beside groups, a target, referenceLines or eventMarks."
        },
        "periods": {
          "type": "array",
          "minItems": 1,
          "items": { "type": "string" },
          "description": "Buttons over a chart of dates that show its last stretch, counted back from the end of the data: a number and minute, hour, day, week, month, quarter or year, or \"year to date\", or \"all\", such as [\"1 month\", \"3 months\", \"year to date\", \"all\"]. Hand in all the rows, and cut none yourself."
        },
        "shows": { "type": "string", "description": "The period the chart opens at, written as in periods, such as \"3 months\"; the whole without it." },
        "navigator": {
          "type": "boolean",
          "description": "Draws the whole small under the chart, with a frame round the part shown that the reader drags: for a long series. Hand in all the rows."
        },
        "crosshair": {
          "type": "boolean",
          "description": "Writes on the axes the value and the position under the pointer, with a line across at its height: where levels are compared, as of prices, rates and spreads."
        },
        "grouped": {
          "type": "boolean",
          "description": "On an axis of dates: each tick says its month or its day alone, and the year or the month it is in stands once under them. For a stretch of months or days whose dates in full would crowd or thin out."
        }
      }
    },
    "series": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "name", "kind", "data"],
      "properties": {
        "id": { "type": "string", "description": "Its identity, unique in the chart." },
        "name": { "type": "string", "description": "Its name in the legend and the tooltip." },
        "kind": { "enum": ["level", "rateOverInterval", "amountPerPeriod", "amount", "change", "observation", "priceRange", "distribution", "span", "profile", "part", "flow", "stage", "node"] },
        "data": { "type": "string", "description": "The Data Handle of the table its values are read from." },
        "x": { "type": "string", "description": "The column of its positions across, or of a node's names; left out only beside round, for one circle, and for a node with from and to." },
        "y": { "type": "string", "description": "The column of its values; every kind but priceRange, profile and a span with from and to, and left out for an amount on an axis with bins and for a node without a quantity. A part's is its size and a flow's how wide it is: name a magnitude, and for a part colour by a value of either sign." },
        "columns": {
          "type": "array",
          "minItems": 2,
          "items": {
            "anyOf": [
              { "type": "string" },
              { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" }, "format": { "type": "string" }, "reversed": { "type": "boolean", "description": "true where less is better: its least value stands at the top." }, "names": { "type": "array", "items": { "type": "string" }, "description": "The order of the names it holds, such as ratings, the first at the foot of its scale." } } }
            ]
          },
          "description": "A profile's columns, in the order their scales stand: each of numbers, or of a few names such as a rating. The axis is then {\"values\": \"labels\"} and says nothing else."
        },
        "levels": {
          "type": "array",
          "minItems": 1,
          "items": {
            "anyOf": [
              { "type": "string" },
              { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" } } }
            ]
          },
          "description": "The columns that hold what a part is in, outermost first and its own name last, such as [\"asset_class\", \"desk\", \"issuer\"]. Rows that have every name in common are added up into one part. A flow's are two or more, the columns each row runs through, first to last, in place of from and to, such as [\"region\", \"product\", \"desk\"]. A chart of parts or of flows has one series, and its axis is {\"values\": \"labels\"} and says nothing else."
        },
        "open": { "type": "string", "description": "A priceRange's open column, optional." },
        "high": { "type": "string", "description": "A priceRange's high column." },
        "low": { "type": "string", "description": "A priceRange's low column." },
        "close": { "type": "string", "description": "A priceRange's close column." },
        "volume": { "type": "string", "description": "A priceRange's volume column, optional." },
        "mergeTo": { "enum": ["minute", "fiveMinutes", "fifteenMinutes", "halfHour", "hour", "fourHours", "day", "week", "month", "quarter", "year"], "description": "A priceRange's candle period; else the finest that fits the width." },
        "label": { "type": "string", "description": "A column naming each point, for its tooltip." },
        "panel": { "type": "string", "description": "The panel it is drawn in; series naming the same panel share it." },
        "stack": { "type": "string", "description": "The stack of an amount or a level, for quantities that add up: a panel's series naming the same one stand on top of one another, amounts as bars and levels as areas, and their total is said under this name." },
        "share": { "type": "boolean", "description": "Whether a series of a stack is drawn as its share of the stack's total, on an axis from 0% to 100%: give it to every series of the stack. Leave it out where the total matters as well." },
        "mirrored": { "anyOf": [{ "type": "boolean" }, { "type": "array", "items": { "type": "string" }, "minItems": 1 }], "description": "On an amount, whether its bars run the other way from zero, so that a panel's two quantities stand back to back and each keeps its shape, as calls and puts by strike, bids and offers by price, or women and men by age, a population pyramid: true, or beside split a list of its values whose bars do, such as [\"Put\"]. Hand its values in as they are, never below zero for the picture's sake: every value is written as it is. Both sides share one axis of lengths, nothing is totalled between them, and that panel holds amounts alone, with no target and no reference line on its values." },
        "total": { "type": "string", "description": "A change's column of true and false, true where the row is a total the running value stands at, such as an opening or a closing value: y holds that total, and its bar is drawn from zero." },
        "sum": { "type": "string", "description": "On a labels axis, the name of a bar the chart adds after a change's last row for what its rows come to: name one instead of adding the rows up yourself." },
        "cumulative": {
          "type": "string",
          "description": "On an amount, the name of a line the chart adds on the other vertical axis, the share of the whole reached at each position, such as \"Cumulative share\": with the axis' order a Pareto chart, and as well over bins or months."
        },
        "indicators": {
          "type": "array",
          "minItems": 1,
          "description": "On a level, an amount or a priceRange, what the chart computes along it, names and explains in its notes: ask for one here, never work its values out. The averages, bollingerBands and volumeWeightedPrice are drawn over the series, every other in a panel of its own named as it is, such as \"RSI 14\". None has a value before it has rows enough, so hand in the rows before those to be shown, and open the chart on the last of them with axis.shows.",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind"],
            "properties": {
              "kind": {
                "enum": [
                  "simpleAverage",
                  "exponentialAverage",
                  "weightedAverage",
                  "triangularAverage",
                  "bollingerBands",
                  "rsi",
                  "macd",
                  "momentum",
                  "rateOfChange",
                  "stochastic",
                  "averageTrueRange",
                  "volumeWeightedPrice",
                  "onBalanceVolume",
                  "accumulationDistribution"
                ],
                "description": "What is computed. The last five read a priceRange's highs, lows and closes, and the last three its volume."
              },
              "periods": {
                "type": "integer",
                "minimum": 1,
                "description": "Over how many rows: an average says it; else 20 for bollingerBands, 14 for rsi, stochastic and averageTrueRange, 10 for momentum and rateOfChange."
              },
              "width": {
                "type": "number",
                "exclusiveMinimum": 0,
                "description": "The standard deviations bollingerBands reach on either side, 2 where left out."
              },
              "fast": { "type": "integer", "minimum": 2, "description": "macd's faster average, 12 where left out." },
              "slow": { "type": "integer", "minimum": 2, "description": "macd's slower average, 26 where left out." },
              "signal": { "type": "integer", "minimum": 1, "description": "The average drawn beside a macd, 9 where left out, or a stochastic, 3." },
              "smoothed": { "type": "integer", "minimum": 1, "description": "Over how many rows a stochastic is averaged, 3 where left out; 1 for a fast one." },
              "restarts": {
                "enum": ["daily", "never"],
                "description": "When a volumeWeightedPrice begins again: each day where left out, for rows within the day; never for rows of whole days."
              }
            }
          }
        },
        "form": {
          "type": "object",
          "additionalProperties": false,
          "required": ["kind"],
          "description": "On a priceRange or a level of prices over dates, another form the chart draws it in, made of its rows and explained in its notes: ask for one here, never make it yourself. Bricks and columns stand on a packed axis, one such series a chart, without indicators.",
          "properties": {
            "kind": {
              "enum": ["heikinAshi", "renko", "pointAndFigure"],
              "description": "heikinAshi: candles averaged with those before, to show a trend, of a priceRange with opens. renko: a brick for each whole box the closes move. pointAndFigure: columns of X for rises and O for falls."
            },
            "box": {
              "type": "number",
              "exclusiveMinimum": 0,
              "description": "How much of the price a brick, an X or an O is; left out, a round number chosen from the data, which the answer says."
            },
            "reversal": {
              "type": "integer",
              "minimum": 2,
              "maximum": 20,
              "description": "How many boxes turn a pointAndFigure into a new column, 3 where left out."
            },
            "read": { "enum": ["highLow", "close"], "description": "What a pointAndFigure reads; a priceRange's highs and lows where left out." }
          }
        },
        "depth": {
          "type": "object",
          "additionalProperties": false,
          "required": ["of"],
          "description": "On a level, the side of an order book its rows are, for a chart of market depth: x is the column of prices, on an axis of numbers, and y of the quantities, in any order, several at one price or none. The chart adds them up from the best price outwards, writes the best prices and the spread in its notes and draws the middle. Give one series for the bids and one for the asks.",
          "properties": {
            "of": { "enum": ["bids", "asks"] },
            "within": {
              "type": "number",
              "exclusiveMinimum": 0,
              "exclusiveMaximum": 1,
              "description": "How far from the best price a price may lie and be drawn, as a share of it: 0.02 for two percent, the same on both sides. The answer counts the prices left out."
            },
            "where": { "$ref": "#/$defs/where", "description": "The rows of this side, where one table holds both." }
          }
        },
        "noRow": {
          "enum": ["zero"],
          "description": "\"zero\" where a part of a stack or of a split that has no row at a position had nothing there, as trades or positions held do: otherwise it is missing, and its stack has no total. Never where a value may be unknown."
        },
        "whiskers": {
          "anyOf": [{ "enum": ["extremes"] }, { "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 }],
          "description": "What the whiskers of a distribution's boxes reach: \"extremes\" for the lowest and the highest value, or two percentiles, such as [5, 95]. Left out, the last value within 1.5 times the box's length, and each value past it is a circle."
        },
        "outline": {
          "anyOf": [
            { "type": "boolean" },
            {
              "type": "object",
              "properties": {
                "bandwidth": {
                  "type": "number",
                  "exclusiveMinimum": 0,
                  "description": "How far a value counts to either side of itself, in the values' units; left out, each box has its own, by Silverman's rule."
                },
                "widths": {
                  "enum": ["each", "shared"],
                  "description": "each, the default: every outline as wide as there is room. shared: one width is one density in all of them."
                }
              },
              "additionalProperties": false
            }
          ],
          "description": "true draws a distribution as violins: about each box of ten values or more the outline of how densely its values lie, which shows two peaks where a box shows none."
        },
        "dots": {
          "type": "boolean",
          "description": "true draws every value of a distribution as a dot beside those as high: for up to some hundreds of rows a position. With outline too, the outline stands on one side of the box and the dots on the other."
        },
        "from": { "type": "string", "description": "A span's column of where it begins: the lower value, or the first of two that ends names. A flow's, of the name it comes from. A node's, where a row is an edge, of the one name it joins, or the one above; the axis is then {\"values\": \"labels\"} and says nothing else, as for every node." },
        "to": { "type": "string", "description": "A span's column of where it ends. A flow's, of the name it goes to: where that is another flow's from, the one goes on into the other. A node's, of the other name." },
        "under": { "type": "string", "description": "A node's column of the one above it: its name, or its key where key is given; blank for one at the top." },
        "detail": { "type": "string", "description": "A node's column of a second line under its name, such as a job title." },
        "text": { "type": "string", "description": "The column of what is written beside each edge of a node, such as the share owned, where the rows say the edges in under or in from and to." },
        "ends": {
          "anyOf": [
            {
              "type": "array",
              "items": { "type": "string" },
              "minItems": 2,
              "maxItems": 2
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "values"],
              "properties": {
                "column": { "type": "string" },
                "values": {
                  "type": "array",
                  "items": { "type": ["string", "boolean"] },
                  "minItems": 2,
                  "maxItems": 2
                }
              }
            }
          ],
          "description": "What a span's two values are, for one quantity at two moments, or planned and actual: [\"2025\", \"2026\"] names from and to, which may then go either way. Where one column, y, holds both, a row each: {\"column\": \"year\", \"values\": [\"2025\", \"2026\"]} instead of from and to. Left out, a span is a range from the lower value to the higher."
        },
        "target": {
          "type": "object",
          "additionalProperties": false,
          "required": ["name"],
          "description": "What each bar of an amount is read against at its own position, such as each desk's limit or budget: a line across the bar, and the answer says where it is passed. Read from column, or written in values where the user said the numbers and no table holds them. One value for every bar is a line of referenceLines instead.",
          "properties": {
            "name": { "type": "string", "description": "What it is, such as Limit or Budget." },
            "column": { "type": "string", "description": "The column it is read from, of the series' own rows or of the table in data." },
            "data": {
              "type": "string",
              "description": "The Data Handle of another table that holds it, a row a position, such as a table of limits by desk."
            },
            "x": { "type": "string", "description": "That table's column of the positions; left out, it is named as the series' x." },
            "values": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["at", "value"],
                "properties": {
                  "at": { "type": ["string", "number"], "description": "The position: a name on the axis, a date or a number." },
                  "value": { "type": "number" }
                }
              },
              "description": "Its value at each position the user gave one for, which the chart says was written and not read."
            }
          }
        },
        "axis": { "enum": ["left", "right"], "description": "The vertical axis it reads on." },
        "fromZero": { "type": "boolean", "description": "Whether its axis reaches zero; false for a rate or a volatility." },
        "step": { "enum": ["preceding", "following"], "description": "Which interval a step's point stands for." },
        "held": {
          "enum": ["following", "preceding"],
          "description": "On a level that changes at once and stays as it is in between, such as a policy rate, a limit or an inventory: following where each row's value holds until the next, preceding where it holds since the one before. It is drawn as stairs. Leave it out for one that was only looked at now and then, such as a price."
        },
        "colour": { "$ref": "#/$defs/colour" },
        "size": { "$ref": "#/$defs/size" },
        "key": { "type": "string", "description": "An observation's or a node's column of keys, which its edges name; a node without one is known by its name, which no other may share." },
        "edges": { "$ref": "#/$defs/edges" },
        "tooltip": {
          "type": "array",
          "items": { "type": "string" },
          "description": "An observation's columns its tooltip says beside its values, such as a node's probability; no other column is said."
        },
        "interval": {
          "$ref": "#/$defs/interval",
          "description": "A level's or an observation's vertical interval: a lower and an upper bound a row, read from columns, never computed."
        },
        "xInterval": { "$ref": "#/$defs/interval", "description": "An observation's horizontal interval, its bounds in the units across." },
        "format": {
          "type": "string",
          "description": "An Excel number format code its values and its vertical axis are written by, such as 0.0% for shares held as 0.85; without one they are plain numbers."
        },
        "split": {
          "type": "string",
          "description": "A column whose values each become a series, such as desk in a table of date, desk and pnl: a line or a bar a desk, named and coloured by it, at most 50. Needed wherever rows share an x; not beside edges, colour or size. A flow's gives its bands their colours, such as by the kind of each row; without it they take those of the first of its levels. A node's colours its names, such as by office."
        },
        "line": { "enum": ["solid", "dashed", "dotted", "dashDotted"], "description": "The line's pattern, such as dashed for a plan; by default solid." },
        "marker": { "enum": ["circle", "square", "diamond", "triangle"], "description": "The markers' shape; by default a circle." },
        "colourAs": { "type": "string", "description": "The id of another series, whose colour this one takes, such as a plan dashed in its actual's colour. Never a colour's name." },
        "forecast": { "$ref": "#/$defs/forecast" },
        "pointLabels": { "$ref": "#/$defs/pointLabels" }
      }
    },
    "interval": {
      "type": "object",
      "additionalProperties": false,
      "required": ["lower", "upper", "meaning"],
      "properties": {
        "lower": { "type": "string", "description": "The column of each row's lower bound." },
        "upper": { "type": "string", "description": "The column of each row's upper bound." },
        "meaning": {
          "type": "string",
          "description": "What the bounds are, such as 95% CI, ±1σ or Bid–Ask; said in the legend and the tooltip."
        },
        "style": {
          "enum": ["whiskers", "band"],
          "description": "Whiskers at each point, or a level's band joining neighbours; by default whiskers."
        }
      }
    },
    "forecast": {
      "type": "object",
      "additionalProperties": false,
      "required": ["column", "values"],
      "description": "The rows of a level, a rateOverInterval, an amountPerPeriod, an amount or a change that are expected and not measured: its line changes its pattern there, its bars are paler, and the chart says so. One series holds both, never two.",
      "properties": {
        "column": { "type": "string", "description": "The column that says which rows they are, such as scenario." },
        "values": {
          "type": "array",
          "minItems": 1,
          "items": { "type": ["string", "boolean"] },
          "description": "Its values that mark such a row, such as [\"Forecast\"] or [true]."
        },
        "meaning": { "type": "string", "description": "What those rows are, such as Estimate; by default the column's own text, else Forecast." }
      }
    },
    "pointLabels": {
      "type": "object",
      "additionalProperties": false,
      "required": ["at"],
      "description": "Values written on the chart at a series' points or bars, to be read without a pointer: the last and the highest of a line, or all of a dozen points or bars. One that would lie over another is left out, and the chart says so.",
      "properties": {
        "at": {
          "type": "array",
          "minItems": 1,
          "items": { "enum": ["first", "last", "highest", "lowest", "all"] },
          "description": "The points that carry one, such as [\"last\", \"highest\"]; all where they are few. An observation has no first or last, a priceRange no all."
        },
        "text": {
          "type": "array",
          "minItems": 1,
          "items": { "enum": ["series", "name", "value"] },
          "description": "What each says, by default its value; name is the point's label column, or its position."
        }
      }
    },
    "referenceLine": {
      "type": "object",
      "additionalProperties": false,
      "required": ["name"],
      "description": "A line at one value, or a band between two or open on one side. The axis reaches it, and the chart writes the value after its name.",
      "properties": {
        "name": { "type": "string", "description": "What it is, without its value: Limit, Target, Quarter 3." },
        "at": {
          "anyOf": [
            { "$ref": "#/$defs/lineValue" },
            {
              "type": "object",
              "additionalProperties": false,
              "minProperties": 1,
              "maxProperties": 1,
              "description": "The mean or the median of the level, the amount or the observation of this id.",
              "properties": {
                "mean": { "type": "string" },
                "median": { "type": "string" }
              }
            }
          ]
        },
        "from": { "$ref": "#/$defs/lineValue", "description": "A band's lower end; left out, it is open there." },
        "to": { "$ref": "#/$defs/lineValue" },
        "axis": { "enum": ["left", "right", "positions"], "description": "By default left; positions for a date, a category or an x." },
        "panel": { "type": "string", "description": "The panel it is drawn in; on positions, every one by default." },
        "tone": { "enum": ["negative", "positive"], "description": "negative for a limit not to pass, positive for a target." },
        "reach": { "type": "boolean", "description": "false to leave the axis where the series put it; a line past its end is said, not drawn." }
      }
    },
    "lineValue": {
      "description": "Read from its column where a table holds it; a number only where none does, such as a limit the user said, which the chart then says was written. On positions a date as \"2026-07-01\" or \"2026-07-01 09:30\", or a category's name.",
      "anyOf": [
        { "type": ["number", "string"] },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["data", "column"],
          "properties": {
            "data": { "type": "string", "description": "The Data Handle of its table." },
            "column": { "type": "string" },
            "where": {
              "$ref": "#/$defs/where",
              "description": "The rows meant, which hold one value, such as one desk's."
            }
          }
        }
      ]
    },
    "eventMark": {
      "description": "The events of a table, one a row, or one the spec writes, which the chart then says was written.",
      "anyOf": [
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["data", "x", "label"],
          "properties": {
            "data": { "type": "string", "description": "The Data Handle of the table of events." },
            "x": { "type": "string", "description": "The column of their dates, categories or positions." },
            "label": { "type": "string", "description": "The column that says what happened, in a few words." },
            "text": { "type": "string", "description": "A column with the sentence behind it, read under the pointer." },
            "where": { "$ref": "#/$defs/where" },
            "series": { "type": "string", "description": "The id of the series whose points or bars they are about; left out, they are about no figure." },
            "tone": { "enum": ["negative", "positive"] }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["at", "name"],
          "description": "Only for what no table holds, such as what the user said.",
          "properties": {
            "at": { "type": ["number", "string"], "description": "A date as \"2026-07-01\" or \"2026-07-01 09:30\", a category's name, or a number." },
            "name": { "type": "string", "description": "What happened, in a few words: Rate cut, Limit raised." },
            "text": { "type": "string", "description": "The sentence behind it, read under the pointer." },
            "series": { "type": "string", "description": "The id of the series whose point or bar it is about." },
            "tone": { "enum": ["negative", "positive"] }
          }
        }
      ]
    },
    "where": {
      "type": "object",
      "additionalProperties": false,
      "required": ["column", "equals"],
      "description": "The rows meant, by what a column holds; every row by default.",
      "properties": {
        "column": { "type": "string" },
        "equals": { "type": ["string", "boolean"], "description": "A number or a date as its text." }
      }
    },
    "edges": {
      "type": "object",
      "additionalProperties": false,
      "required": ["data", "from", "to"],
      "description": "An observation's edges, from a table of its own: each a line between two nodes, which stand where their points do. Or a node's, which the chart places.",
      "properties": {
        "data": { "type": "string", "description": "The Data Handle of the edges' table." },
        "from": { "type": "string", "description": "Its column of the keys edges start at." },
        "to": { "type": "string", "description": "Its column of the keys edges end at." },
        "text": { "type": "string", "description": "Its column of what is written beside each, for a node's edges alone." }
      }
    },
    "colour": {
      "type": "object",
      "additionalProperties": false,
      "required": ["column", "scale"],
      "description": "An observation's, a profile's or a part's colour read from a column, in bands; its colour bar is always drawn. Never a colour value.",
      "properties": {
        "column": { "type": "string", "description": "The column of one value a point." },
        "scale": {
          "enum": ["sequential", "diverging"],
          "description": "sequential from the lowest to the highest; diverging from a centre."
        },
        "centre": { "type": "number", "description": "A diverging scale's value that means nothing, such as 0 for a P&L or 1 for a ratio." },
        "title": { "type": "string", "description": "What the values are; by default the column's name." },
        "adds": { "type": "boolean", "description": "A part's alone: true where the column's values add up as its size does, such as a P&L, and several rows are one part." }
      }
    },
    "size": {
      "type": "object",
      "additionalProperties": false,
      "required": ["column"],
      "description": "An observation's size read from a column, its area in proportion to the value; its key is always drawn.",
      "properties": {
        "column": { "type": "string", "description": "The column of one value a point, never negative." },
        "title": { "type": "string", "description": "What the values are; by default the column's name." }
      }
    },
    "pivotLayout": {
      "type": "object",
      "additionalProperties": false,
      "required": ["version"],
      "description": "A pivot layout, its fields named by the input's columns. Every member left out takes Excel's default.",
      "properties": {
        "version": { "enum": [1, 2, 3, 4, 5, 6, 7, 8], "description": "8 with conditionalFormats; else 7 with a customAggregation; else 6 with emptyCells or a showItemsWithNoData; else 5 with multipleFilters or a dateFilter; else 4 with groups; else 3 with a valuesPosition; else 2 where a field has a labelFilter or a valueFilter; else 1." },
        "form": { "enum": ["compact", "outline", "tabular"], "description": "How row labels are set out; by default compact." },
        "valuesAxis": { "enum": ["columns", "rows"], "description": "Where two or more values stand; by default across the columns." },
        "valuesPosition": { "type": "integer", "minimum": 0, "description": "How many of the valuesAxis' fields the values stand under: 0 divides the whole report into one block for each value. By default all of them, so the values stand side by side under each item." },
        "subtotalsAtTop": { "type": "boolean" },
        "grandTotalRow": { "type": "boolean" },
        "grandTotalColumn": { "type": "boolean" },
        "repeatItemLabels": { "type": "boolean" },
        "multipleFilters": { "const": true, "description": "Lets a field carry several of hiddenItems, labelFilter, dateFilter and valueFilter at once, such as last month and the top 10; without it a field carries one of them." },
        "emptyCells": { "type": "string", "description": "What a cell with no value shows, such as 0 or -, as text; by default nothing." },
        "filters": {
          "type": "array",
          "items": { "$ref": "#/$defs/pivotField" },
          "description": "Fields that narrow the whole report, by the items they hide."
        },
        "rows": { "type": "array", "items": { "$ref": "#/$defs/pivotField" }, "description": "Fields down the rows, outermost first." },
        "columns": {
          "type": "array",
          "items": { "$ref": "#/$defs/pivotField" },
          "description": "Fields across the columns, outermost first."
        },
        "values": { "type": "array", "items": { "$ref": "#/$defs/pivotValue" } },
        "groups": {
          "type": "array",
          "items": { "$ref": "#/$defs/pivotGroup" },
          "description": "Excel's Group…: a number column in ranges, or a date column by year, quarter, month and so on. A field placed under a group's name has the groups for its items."
        }
      }
    },
    "pivotGroup": {
      "type": "object",
      "additionalProperties": false,
      "required": ["name", "field", "kind"],
      "description": "A date column in two units is two groups with the same start and end: the smallest under the column's own name, each larger one under a name such as Years (date).",
      "properties": {
        "name": { "type": "string", "description": "What rows, columns and filters place it by; the column's own name puts its groups in its place." },
        "field": { "type": "string", "description": "The input column it groups." },
        "kind": { "enum": ["range", "date"], "description": "range for a column of numbers, date for a column of dates." },
        "width": { "type": "number", "exclusiveMinimum": 0, "description": "How wide a range is; range alone, and required there." },
        "unit": { "enum": ["year", "quarter", "month", "day", "hour", "minute", "second"], "description": "The unit; date alone, and required there." },
        "days": { "type": "integer", "minimum": 1, "maximum": 32767, "description": "How many days a group holds, 7 for weeks; for the unit day alone." },
        "start": {
          "anyOf": [{ "type": "number" }, { "type": "string" }],
          "description": "Where the first group starts, a number or a date such as 2026-01-01; what is before it is one item. By default no start."
        },
        "end": {
          "anyOf": [{ "type": "number" }, { "type": "string" }],
          "description": "Where the last group ends, itself in it; what is after it is one item. By default no end."
        }
      }
    },
    "pivotField": {
      "type": "object",
      "additionalProperties": false,
      "required": ["field"],
      "properties": {
        "field": { "type": "string", "description": "The input column it groups by." },
        "sort": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "direction": { "enum": ["ascending", "descending"] },
            "byValue": {
              "type": "integer",
              "minimum": 0,
              "description": "Sorts by this value field, counted from 0 in values; without it, by the labels."
            }
          }
        },
        "subtotals": { "type": "boolean", "description": "By default true." },
        "collapsed": { "type": "boolean", "description": "Its items shown closed; by default false." },
        "hiddenItems": { "type": "array", "items": { "$ref": "#/$defs/pivotItem" }, "description": "Items left out of the report." },
        "slicer": { "enum": ["buttons", "years", "quarters", "months", "days"], "description": "Draws the field's filter above the report for the reader to press: 'buttons', one for each item, or, on a field of dates, a timeline of its years, quarters, months or days. The figures are the same without it." },
        "showItemsWithNoData": { "type": "boolean", "description": "Every item of the field under each parent, those with no data too, such as months without a sale; by default false." },
        "labelFilter": {
          "type": "object",
          "additionalProperties": false,
          "required": ["comparison", "value"],
          "description": "Keeps the items whose labels compare so; the layout is then at least version 2.",
          "properties": {
            "comparison": {
              "enum": [
                "equals",
                "doesNotEqual",
                "beginsWith",
                "doesNotBeginWith",
                "endsWith",
                "doesNotEndWith",
                "contains",
                "doesNotContain",
                "greaterThan",
                "greaterThanOrEqual",
                "lessThan",
                "lessThanOrEqual",
                "between",
                "notBetween"
              ]
            },
            "value": { "type": "string" },
            "value2": { "type": "string", "description": "The second operand of between and notBetween alone." }
          }
        },
        "dateFilter": {
          "type": "object",
          "additionalProperties": false,
          "required": ["comparison"],
          "description": "Keeps the days of a date column that is in no groups, in filters, rows or columns; a period such as lastMonth is told from the day the board is read. The layout is then version 5.",
          "properties": {
            "comparison": {
              "enum": [
                "equals",
                "doesNotEqual",
                "before",
                "beforeOrEqual",
                "after",
                "afterOrEqual",
                "between",
                "notBetween",
                "tomorrow",
                "today",
                "yesterday",
                "nextWeek",
                "thisWeek",
                "lastWeek",
                "nextMonth",
                "thisMonth",
                "lastMonth",
                "nextQuarter",
                "thisQuarter",
                "lastQuarter",
                "nextYear",
                "thisYear",
                "lastYear",
                "yearToDate",
                "quarter1",
                "quarter2",
                "quarter3",
                "quarter4",
                "january",
                "february",
                "march",
                "april",
                "may",
                "june",
                "july",
                "august",
                "september",
                "october",
                "november",
                "december"
              ]
            },
            "value": { "type": "string", "description": "A day, yyyy-MM-dd: from equals to notBetween alone, and required there." },
            "value2": { "type": "string", "description": "The last day of between and notBetween alone, yyyy-MM-dd." }
          }
        },
        "valueFilter": {
          "type": "object",
          "additionalProperties": false,
          "required": ["value", "comparison", "operand"],
          "description": "Keeps the items whose figure of a value field compares so, or Top 10's top or bottom, judged after the field's other filters; the layout is then at least version 2.",
          "properties": {
            "value": { "type": "integer", "minimum": 0, "description": "The value field, counted from 0 in values." },
            "comparison": {
              "enum": [
                "equals",
                "doesNotEqual",
                "greaterThan",
                "greaterThanOrEqual",
                "lessThan",
                "lessThanOrEqual",
                "between",
                "notBetween",
                "top",
                "bottom"
              ]
            },
            "operand": { "type": "number", "description": "The figure compared with; for top and bottom, how many." },
            "operand2": { "type": "number", "description": "The second operand of between and notBetween alone." },
            "basis": { "enum": ["items", "percent", "sum"], "description": "What top and bottom count, which they need." }
          }
        }
      }
    },
    "pivotItem": {
      "type": "object",
      "additionalProperties": false,
      "required": ["kind"],
      "description": "One item: its kind and its value as invariant text, a date as yyyy-MM-ddTHH:mm:ss; (blank) has no value.",
      "properties": { "kind": { "enum": ["number", "date", "text", "boolean", "error", "blank"] }, "value": { "type": "string" } }
    },
    "pivotPlace": {
      "type": "object",
      "additionalProperties": false,
      "required": ["at"],
      "description": "A place among a rule's figures: the lowest, the highest, a number, that many percent of the way between them, or a percentile. The last three need value.",
      "properties": { "at": { "enum": ["min", "max", "number", "percent", "percentile"] }, "value": { "type": "number" } }
    },
    "pivotValue": {
      "type": "object",
      "additionalProperties": false,
      "required": ["field"],
      "properties": {
        "field": { "type": "string", "description": "The input column it summarises." },
        "aggregation": {
          "enum": ["sum", "count", "average", "max", "min", "product", "countNumbers", "stdDev", "stdDevp", "var", "varp", "distinctCount", "median"],
          "description": "By default sum. distinctCount counts each different value once; median is the middle number."
        },
        "customAggregation": {
          "type": "object",
          "additionalProperties": false,
          "required": ["name", "expression"],
          "description": "In place of aggregation, a ratio or other arithmetic over aggregations, computed again for every cell and total from its own rows; the layout is then version 7. A weighted average is {\"divide\":[{\"sum\":\"amount\"},{\"sum\":\"units\"}]}.",
          "properties": {
            "name": { "type": "string", "description": "What it is called, such as Average price; also its header unless caption says another." },
            "expression": { "type": ["number", "string", "object"], "description": "A number; an aggregation's name, such as \"max\", of this value field's own field; {\"sum\":\"units\"}, one of a named input column; or {op:[...]}, op one of add, subtract, multiply, divide, power, largest and smallest, or {op:expression}, op one of abs, sqrt, ln and exp. At most 32 levels deep." }
          }
        },
        "conditionalFormats": {
          "type": "array",
          "description": "Rules that give a figure a look by what it is, the first that sets a part of the look winning; the layout is then version 8. A rule is over the cells under no total unless cells is all. Its kind says which other members it takes. cell: comparison, operand, operand2 and look. top: count, percent, bottom and look. average: below, orEqual and look. error: look. colourScale: points. dataBar: colour, negativeColour, gradient, min, max and showsValue. iconSet: set, steps, reversed and showsValue.",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind"],
            "properties": {
              "kind": { "enum": ["cell", "top", "average", "error", "colourScale", "dataBar", "iconSet"] },
              "cells": { "enum": ["items", "all"], "description": "all for the subtotals and grand totals too; by default items." },
              "look": {
                "type": "object",
                "additionalProperties": false,
                "description": "What the rule sets, one part at least; a colour is #RRGGBB. Good is fill #C6EFCE with fontColour #006100, bad is fill #FFC7CE with fontColour #9C0006.",
                "properties": { "fontColour": { "type": "string" }, "fill": { "type": "string" }, "bold": { "type": "boolean" }, "italic": { "type": "boolean" }, "underline": { "type": "boolean" }, "strikethrough": { "type": "boolean" } }
              },
              "comparison": { "enum": ["equals", "doesNotEqual", "greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual", "between", "notBetween"] },
              "operand": { "type": "number", "description": "The number a figure is compared with; under a percentage showValuesAs, 0.5 is 50%." },
              "operand2": { "type": "number", "description": "The second number of between and notBetween alone." },
              "count": { "type": "integer", "description": "How many figures, 1 to 1000, or what percent of them, 1 to 100." },
              "percent": { "type": "boolean", "description": "Whether count is a percent; by default false." },
              "bottom": { "type": "boolean", "description": "The lowest figures instead of the highest." },
              "below": { "type": "boolean", "description": "Below the average instead of above it." },
              "orEqual": { "type": "boolean", "description": "Whether a figure equal to the average is taken too." },
              "points": {
                "type": "array",
                "minItems": 2,
                "maxItems": 3,
                "description": "The colours of the lowest place, of a middle one if there are three, and of the highest; min stands first only, max last only.",
                "items": { "type": "object", "additionalProperties": false, "required": ["at", "colour"], "properties": { "at": { "enum": ["min", "max", "number", "percent", "percentile"] }, "value": { "type": "number" }, "colour": { "type": "string", "description": "#RRGGBB." } } }
              },
              "colour": { "type": "string", "description": "The bar's colour, #RRGGBB." },
              "negativeColour": { "type": "string", "description": "A negative figure's bar's colour; by default colour." },
              "gradient": { "type": "boolean", "description": "Whether the bar fades towards its tip; by default true." },
              "min": { "$ref": "#/$defs/pivotPlace", "description": "What the shortest bar stands for; by default the lowest figure or 0, whichever is lower." },
              "max": { "$ref": "#/$defs/pivotPlace", "description": "What the longest bar stands for; by default the highest figure or 0, whichever is higher." },
              "set": { "enum": ["3Arrows", "3ArrowsGray", "3Flags", "3TrafficLights1", "3TrafficLights2", "3Signs", "3Symbols", "3Symbols2", "3Stars", "3Triangles", "4Arrows", "4ArrowsGray", "4RedToBlack", "4Rating", "4TrafficLights", "5Arrows", "5ArrowsGray", "5Rating", "5Quarters", "5Boxes"], "description": "The icons, the first digit saying how many." },
              "steps": {
                "type": "array",
                "description": "Where each icon after the lowest begins, one fewer than the icons; by default equal parts of 100 percent.",
                "items": { "type": "object", "additionalProperties": false, "required": ["at", "value"], "properties": { "at": { "enum": ["number", "percent", "percentile"] }, "value": { "type": "number" }, "orEqual": { "type": "boolean", "description": "false where the icon begins only above value." } } }
              },
              "reversed": { "type": "boolean", "description": "Whether the highest figures take the set's first icon." },
              "showsValue": { "type": "boolean", "description": "false for the bar or the icon without the figure." }
            }
          }
        },
        "caption": { "type": "string", "description": "Its header, never a column's name; by default Excel's, such as Sum of pnl." },
        "showValuesAs": {
          "enum": [
            "noCalculation", "percentOfGrandTotal", "percentOfColumnTotal", "percentOfRowTotal",
            "percentOf", "percentOfParentRowTotal", "percentOfParentColumnTotal", "percentOfParentTotal",
            "differenceFrom", "percentDifferenceFrom", "runningTotalIn", "percentRunningTotalIn",
            "rankSmallestToLargest", "rankLargestToSmallest", "index"
          ],
          "description": "What each figure is shown as; percentOf, percentOfParentTotal, differenceFrom, percentDifferenceFrom, runningTotalIn, percentRunningTotalIn and the two ranks need baseField."
        },
        "baseField": {
          "type": "string",
          "description": "The input column showValuesAs is calculated along, one in rows or columns; only for a showValuesAs that needs it."
        },
        "baseItem": {
          "description": "What percentOf, differenceFrom and percentDifferenceFrom compare with, and only for them: previous, next, or one item of baseField.",
          "anyOf": [{ "enum": ["previous", "next"] }, { "$ref": "#/$defs/pivotItem" }]
        },
        "numberFormat": { "type": "string", "description": "An Excel format code." }
      }
    }
  }
}`,
});
