// Runs a shared case of tests/cases/sheet/ (ADR-0370 sections 2 and 5) against the ported engine, as
// dotnet/tests/ExSheet.Engine.Tests/Cases/SheetCases.cs runs it against ExSheet.Engine: a Workbook made under a culture,
// steps taken on it in turn, and what each step reads back. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CellAddress } from '../src/cell-address';
import { BorderLine, CellColour, CellFill, type BorderLineStyle, type CellFormat, type CellBorders, type CellFont, type HorizontalAlignment, type VerticalAlignment } from '../src/cell-format';
import { BorderChange, CellFormatChange } from '../src/cell-format-change';
import { CellRange } from '../src/cell-range';
import type { AutoFilterCriterion } from '../src/auto-filter';
import type { ConditionalLook } from '../src/conditional-format';
import type { ShownDrawing } from '../src/conditional-judge';
import { Culture } from '../src/culture';
import { formatRoundTrip } from '../src/dotnet';
import { Entry } from '../src/entry';
import { FormatError } from '../src/format-error';
import { FormulaSyntaxError } from '../src/formula-syntax-error';
import { NumberFormat } from '../src/number-format';
import type { OutlineLevels } from '../src/outline-levels';
import type { Sheet, SheetCopy } from '../src/sheet';
import { RepeatedKeyError, SheetRefusedError, type SheetChange, type SheetRefusal } from '../src/sheet-change';
import { SheetDocumentError, type SheetDocumentAxisFormat } from '../src/sheet-document-parts';
import { SheetDocument } from '../src/sheet-document';
import { SheetEdit } from '../src/sheet-edit';
import { readLinkedRows, readSheetEdit, writeCellFormat, writeLinkedRows, writeRepeatedKey } from '../src/sheet-wire';
import { parseWrittenError, Value } from '../src/value';
import { Workbook, type WorkbookChange, type WorkbookStep } from '../src/workbook';
import { WorkbookDocument } from '../src/workbook-document';

/** Where the shared cases of the engine live. */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/sheet');

/** A value of a case, as JSON holds it. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
/** An object of a case. */
export type JsonObject = { readonly [key: string]: Json };

export function isObject(value: Json | undefined): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function object(value: Json | undefined, what: string): JsonObject {
    if (!isObject(value)) throw new CaseError(`${what} is not an object.`);
    return value;
}

export function text(value: Json | undefined, what: string): string {
    if (typeof value !== 'string') throw new CaseError(`${what} is not text.`);
    return value;
}

export function list(value: Json | undefined, what: string): readonly Json[] {
    if (!Array.isArray(value)) throw new CaseError(`${what} is not a list.`);
    return value as readonly Json[];
}

function integer(value: Json | undefined, what: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value)) throw new CaseError(`${what} is not a whole number.`);
    return value;
}

/** Reads a file of the shared cases. */
export function readFile(file: string): JsonObject {
    return object(JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as Json, file);
}

/** Every case of every file of the kind, as [file, name] pairs. */
export function casesOf(kind: string): [string, string][] {
    const rows: [string, string][] = [];
    for (const file of fs.readdirSync(root).filter(f => f.endsWith('.json')).toSorted()) {
        const document = readFile(file);
        if (document['kind'] !== kind) continue;
        const names = new Set<string>();
        for (const entry of list(document['cases'], `${file}'s cases`)) {
            const name = text(object(entry, 'a case')['name'], 'a case name');
            if (names.has(name)) throw new CaseError(`sheet/${file} holds two cases named "${name}".`);
            names.add(name);
            rows.push([file, name]);
        }
    }
    return rows;
}

/** The case of the file named so, and the file it is in. */
export function findCase(file: string, name: string): { file: JsonObject; entry: JsonObject } {
    const document = readFile(file);
    for (const entry of list(document['cases'], `${file}'s cases`)) {
        if (object(entry, 'a case')['name'] === name) return { file: document, entry: object(entry, 'a case') };
    }
    throw new CaseError(`sheet/${file} holds no case named "${name}".`);
}

/** A number a case writes: a JSON number, or `"Infinity"`, `"-Infinity"`, `"NaN"`. */
export function caseNumber(value: Json | undefined, what: string): number {
    if (typeof value === 'number') return value;
    if (value === 'Infinity') return Infinity;
    if (value === '-Infinity') return -Infinity;
    if (value === 'NaN') return NaN;
    throw new CaseError(`${what} is no number.`);
}

/** A Value as a case writes one: a number, text, a Boolean, `null` for a blank, and an Error Value as `{"error": "#N/A"}`. */
export function encode(value: Value | undefined): Json {
    if (value === undefined) return null;
    switch (value.kind) {
        case 'number':
            return value.number;
        case 'text':
            return value.text;
        case 'boolean':
            return value.boolean;
        case 'error':
            return value.isRefused ? { error: value.error, refused: true } : { error: value.error };
        default:
            throw new CaseError('Internal: no kind of Value.');
    }
}

/** A Value a case writes, read back; the inverse of `encode`. */
export function decode(node: Json | undefined): Value | undefined {
    if (node === null || node === undefined) return undefined;
    if (typeof node === 'string') return Value.fromText(node);
    if (typeof node === 'boolean') return Value.fromBoolean(node);
    if (typeof node === 'number') return Value.fromNumber(node);
    if (isObject(node) && Object.keys(node).length === 2 && node['refused'] === true) {
        // A refusal, as a Consumer holds one read from a refused cell.
        if (node['error'] === '#VALUE!') return Value.refusal;
        if (node['error'] === '#NAME?') return Value.refusedName;
        throw new CaseError(`${JSON.stringify(node)} is no refusal: a refusal is #VALUE! or #NAME?.`);
    }
    if (isObject(node)) {
        // The two states of a computation are no Error Value typed, but a case may give one to be refused.
        const written = node['error'];
        const error = written === '#CIRC!' || written === '#GETTING_DATA' ? written : typeof written === 'string' ? parseWrittenError(written) : undefined;
        if (error === undefined || Object.keys(node).length !== 1) throw new CaseError(`${JSON.stringify(node)} is no Error Value a case gives.`);
        return Value.fromError(error);
    }
    throw new CaseError(`${JSON.stringify(node)} is no Value.`);
}

function colourOf(node: Json | undefined): CellColour {
    const written = text(node, 'a colour');
    if (written === 'Automatic') return CellColour.automatic;
    const colour = CellColour.fromHex(written);
    if (colour === undefined) throw new CaseError(`'${written}' is no colour.`);
    return colour;
}

function font(of: CellFont): JsonObject {
    return { colour: of.colour.toString(), bold: of.bold, italic: of.italic, underline: of.underline, strikethrough: of.strikethrough,
        ...(of.name === undefined ? {} : { name: of.name }), ...(of.size === undefined ? {} : { size: of.size }) };
}

function fill(of: CellFill): Json {
    return of.colour === undefined ? 'none' : of.colour.toString();
}

function fillOf(node: Json | undefined): CellFill {
    return node === 'none' ? CellFill.none : CellFill.solid(colourOf(node));
}

function line(of: BorderLine): Json {
    return of.isNone ? 'none' : { style: of.style, colour: of.colour.toString() };
}

function lineOf(node: Json | undefined): BorderLine {
    if (node === 'none') return BorderLine.none;
    const written = object(node, 'a line');
    return new BorderLine(text(written['style'], 'style') as BorderLineStyle, written['colour'] === undefined ? CellColour.automatic : colourOf(written['colour']));
}

function borders(of: CellBorders): JsonObject {
    return { top: line(of.top), bottom: line(of.bottom), left: line(of.left), right: line(of.right) };
}

function lineOrNull(given: BorderLine | undefined): Json {
    return given === undefined ? null : line(given);
}

/** The parts a Conditional Look sets, by the names a Cell Format change has; null where it sets none (ADR-0770). */
function lookJson(of: ConditionalLook): Json {
    return of.isEmpty ? null : {
        numberFormat: orNull(of.numberFormat?.code), fontColour: orNull(of.fontColour?.toString()), bold: orNull(of.bold), italic: orNull(of.italic),
        underline: orNull(of.underline), strikethrough: orNull(of.strikethrough), fill: of.fill === undefined ? null : fill(of.fill),
        top: lineOrNull(of.top), bottom: lineOrNull(of.bottom), left: lineOrNull(of.left), right: lineOrNull(of.right),
    };
}

// The shares to twelve digits: a third of a cell has no end.
const share = (value: number): number => {
    // Read before it is rounded: the grid refuses a share past the cell's edge by any amount (ADR-0771).
    if (!(value >= 0 && value <= 1)) throw new Error(`A bar's end or axis at ${String(value)} is no share of a cell, 0 to 1.`);
    return Math.round(value * 1e12) / 1e12;
};

function drawingJson(of: ShownDrawing | undefined): Json {
    if (of === undefined) return null;
    const { bar, icon } = of;
    return {
        bar: bar === undefined ? null : {
            from: share(bar.from), to: share(bar.to), color: bar.colour.toString(), fade: orNull(bar.fade), border: orNull(bar.borderColour?.toString()),
            axis: bar.axis === undefined ? null : { at: share(bar.axis.at), color: bar.axis.colour.toString() },
        },
        icon: icon === undefined ? null : { set: icon.set, index: icon.index },
        value: of.showsValue,
    };
}

/** A Cell Format as Blazor's adapter hands one to .NET (ADR-0370 section 1), so every case holds that writer to the shape. */
export function cellFormatJson(of: CellFormat): JsonObject {
    return object(JSON.parse(writeCellFormat(of)) as Json, 'a Cell Format');
}

/** Nodes in the code-unit order of their JSON's text, so that a set reads the same from both runners. */
function sorted(nodes: readonly Json[]): Json[] {
    return nodes.map(n => [JSON.stringify(n), n] as const).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, n]) => n);
}

/** Text a case types: a string, or `{"parts": [...]}`, each part a string or `[string, times]`, for a Formula too long to write out. */
function typedText(node: Json | undefined, what: string): string {
    if (typeof node === 'string') return node;
    if (!isObject(node) || Object.keys(node).length !== 1 || !Array.isArray(node['parts'])) {
        throw new CaseError(`${what}: '${JSON.stringify(node)}' is no text to type: a string, or {"parts": [...]}.`);
    }
    return list(node['parts'], 'parts').map(part => {
        if (typeof part === 'string') return part;
        const [piece, times] = list(part, 'a part');
        if (typeof piece !== 'string' || typeof times !== 'number' || !Number.isSafeInteger(times) || times < 0 || list(part, 'a part').length !== 2) {
            throw new CaseError(`${what}: '${JSON.stringify(part)}' is no part of a text: a string, or [string, times] with times a whole number, 0 or more.`);
        }
        return piece.repeat(times);
    }).join('');
}

/** A per-cell reading of texts with each built text (`typedText`) written out; a `null` stays one. */
function texts(expected: Json, what: string): JsonObject {
    return Object.fromEntries(Object.entries(object(expected, what)).map(([a, t]) => [a, isObject(t) ? typedText(t, a) : t]));
}

function entryJson(entry: Entry | undefined): Json {
    if (entry === undefined) return null;
    return entry.formula === undefined ? { constant: encode(entry.constant) } : { formula: entry.formula };
}

const changeParts = new Set(['numberFormat', 'alignment', 'fontColour', 'bold', 'italic', 'underline', 'strikethrough', 'fontName', 'fontSize', 'fontSizeBy', 'fill', 'borders', 'locked', 'verticalAlignment', 'wrap', 'indent', 'indentBy']);
const edges = new Set(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical']);

function flag(node: Json | undefined, what: string): boolean | undefined {
    if (node === undefined) return undefined;
    if (typeof node !== 'boolean') throw new CaseError(`${what} is not true or false.`);
    return node;
}

/** A Cell Format change as a case writes one: each part it sets, by the Script Core's name. */
function changeOf(node: Json | undefined): CellFormatChange {
    const parts = object(node, 'a Cell Format change');
    for (const key of Object.keys(parts)) {
        if (!changeParts.has(key)) throw new CaseError(`'${key}' is no part of a Cell Format change.`);
    }
    return new CellFormatChange({
        numberFormat: parts['numberFormat'] === undefined ? undefined : NumberFormat.parse(text(parts['numberFormat'], 'numberFormat')),
        // A number is a value cast in from outside the vocabulary, given to be refused.
        alignment: parts['alignment'] === undefined ? undefined
            : typeof parts['alignment'] === 'number' ? parts['alignment'] as unknown as HorizontalAlignment
            : text(parts['alignment'], 'alignment') as HorizontalAlignment,
        fontColour: parts['fontColour'] === undefined ? undefined : colourOf(parts['fontColour']),
        bold: flag(parts['bold'], 'bold'),
        italic: flag(parts['italic'], 'italic'),
        underline: flag(parts['underline'], 'underline'),
        strikethrough: flag(parts['strikethrough'], 'strikethrough'),
        fontName: parts['fontName'] === undefined ? undefined : text(parts['fontName'], 'fontName'),
        fontSize: parts['fontSize'] === undefined ? undefined : caseNumber(parts['fontSize'], 'fontSize'),
        fontSizeBy: parts['fontSizeBy'] === undefined ? undefined : caseNumber(parts['fontSizeBy'], 'fontSizeBy'),
        fill: parts['fill'] === undefined ? undefined : fillOf(parts['fill']),
        borders: parts['borders'] === undefined ? undefined : borderChangeOf(parts['borders']),
        locked: flag(parts['locked'], 'locked'),
        verticalAlignment: parts['verticalAlignment'] === undefined ? undefined : text(parts['verticalAlignment'], 'verticalAlignment') as VerticalAlignment,
        wrap: flag(parts['wrap'], 'wrap'),
        indent: parts['indent'] === undefined ? undefined : caseNumber(parts['indent'], 'indent'),
        indentBy: parts['indentBy'] === undefined ? undefined : caseNumber(parts['indentBy'], 'indentBy'),
    });
}

function borderChangeOf(node: Json): BorderChange {
    if (node === 'none') return BorderChange.none;
    const given = object(node, 'a Border change');
    const keys = Object.keys(given);
    if (keys.length === 1 && given['outline'] !== undefined) return BorderChange.outline(lineOf(given['outline']));
    if (keys.length === 1 && given['inside'] !== undefined) return BorderChange.inside(lineOf(given['inside']));
    for (const key of keys) {
        if (!edges.has(key)) throw new CaseError(`'${key}' is no edge of a Border change.`);
    }
    const edge = (key: string): BorderLine | undefined => given[key] === undefined ? undefined : lineOf(given[key]);
    return new BorderChange({
        top: edge('top'), bottom: edge('bottom'), left: edge('left'), right: edge('right'),
        insideHorizontal: edge('insideHorizontal'), insideVertical: edge('insideVertical'),
    });
}

/** A run of columns or rows formatted alike, as a case reads one. */
function axisFormatJson(of: SheetDocumentAxisFormat): JsonObject {
    return {
        first: of.first,
        last: of.last,
        numberFormat: orNull(of.numberFormat?.code),
        alignment: orNull(of.alignment),
        font: of.font === undefined ? null : font(of.font),
        fill: of.fill === undefined ? null : fill(of.fill),
        borders: of.borders === undefined ? null : borders(of.borders),
    };
}

/** A Sheet Document as a case reads one: its cells, its column and row formats and its column widths. */
function documentJson(document: SheetDocument): JsonObject {
    return {
        cells: document.cells.map(c => ({
            address: c.address.toString(),
            entry: entryJson(c.entry),
            numberFormat: orNull(c.numberFormat?.code),
            alignment: orNull(c.alignment),
            font: c.font === undefined ? null : font(c.font),
            fill: c.fill === undefined ? null : fill(c.fill),
            borders: c.borders === undefined ? null : borders(c.borders),
        })),
        cellAddresses: document.cells.map(c => c.address.toString()),
        columns: document.columns.map(axisFormatJson),
        rows: document.rows.map(axisFormatJson),
        columnWidths: document.columnWidths.map(w => ({ first: w.first, last: w.last, width: w.width, kind: w.kind, isCustom: w.isCustom })),
    };
}

/** What a case writes for a reading the engine leaves out: `null`, as the C# runner reads a missing key. */
function orNull<T extends Json>(value: T | undefined): T | null {
    return value === undefined ? null : value;
}

function show(node: Json | undefined): string {
    if (node === undefined) return 'null';
    if (typeof node === 'number') return formatRoundTrip(node);
    return JSON.stringify(node);
}

/**
 * Whether `actual` is what `expected` says, and where not, how: an object is compared by the keys the case writes,
 * a key the engine leaves out reading as `null`; a list, element by element; a number, exactly, or within
 * `{"near": n, "within": e}`.
 */
export function compare(where: string, expected: Json | undefined, actual: Json | undefined, differences: string[]): void {
    if (isObject(expected) && 'near' in expected && 'within' in expected && Object.keys(expected).length === 2) {
        const centre = caseNumber(expected['near'], 'near');
        const within = caseNumber(expected['within'], 'within');
        if (typeof actual !== 'number' || Math.abs(actual - centre) > within) {
            differences.push(`${where}: expected ${formatRoundTrip(centre)} within ${formatRoundTrip(within)}, got ${show(actual)}`);
        }
        return;
    }
    // An Error Value compares in full: one written without "refused" is Excel's own, and a refusal is not it.
    if (isObject(expected) && isObject(actual) && 'error' in expected && 'error' in actual
        && Object.keys(expected).length !== Object.keys(actual).length) {
        differences.push(`${where}: expected ${show(expected)}, got ${show(actual)}`);
        return;
    }
    if (isObject(expected) && isObject(actual)) {
        for (const [key, value] of Object.entries(expected)) compare(`${where}.${key}`, value, orNull(actual[key]), differences);
        return;
    }
    if (Array.isArray(expected) && Array.isArray(actual)) {
        const e = expected as readonly Json[];
        const a = actual as readonly Json[];
        if (e.length !== a.length) {
            differences.push(`${where}: expected ${JSON.stringify(e)}, got ${JSON.stringify(a)}`);
            return;
        }
        for (let i = 0; i < e.length; i++) compare(`${where}[${String(i)}]`, e[i], a[i], differences);
        return;
    }
    if (typeof expected === 'number' && typeof actual === 'number') {
        if (!Object.is(expected, actual) && !(expected === actual && expected !== 0)) {
            differences.push(`${where}: expected ${show(expected)}, got ${show(actual)}`);
        }
        return;
    }
    if (JSON.stringify(orNull(expected)) !== JSON.stringify(orNull(actual))) {
        differences.push(`${where}: expected ${show(expected)}, got ${show(actual)}`);
    }
}

export function cultureOf(name: string): Culture {
    return name === 'invariant' ? Culture.invariant : Culture.of(name);
}

/** The groups of rows or columns as a case reads them: each run as `2:4 level 1`, `5:5 collapsed`, or both. */
function outlineSaid(levels: OutlineLevels, at: (position: number) => string): Json {
    return levels.runs.map(run => `${at(run.first)}:${at(run.last)}${run.level > 0 ? ` level ${String(run.level)}` : ''}${run.collapsed ? ' collapsed' : ''}`);
}

const verbs = new Set([
    'enter', 'enterAll', 'enterRun', 'do', 'doWire', 'check', 'undo', 'redo', 'reopen', 'remember', 'read', 'copy',
    'setNumberFormat', 'setAlignment', 'declareTable', 'pushTable', 'setToday', 'setSeed', 'setClock', 'recalculateVolatile', 'getDisplay', 'setCellFormat', 'show',
    'doAll', 'readTable', 'setColumnWidth', 'setAutomaticColumnWidth', 'rename', 'retype', 'protect', 'freeze',
    'hideRows', 'unhideRows', 'hideColumns', 'unhideColumns', 'autoFilter', 'filterColumn', 'reapplyAutoFilter',
    'tabColour', 'hideSheet',
]);
const modifiers = new Set(['on', 'expect', 'note']);

/** What a step did, for its readings: the change it reported, the refusal it was checked for, its step. */
/** A Linked Table's columns, as `linkedTableColumns` answers them. */
type Columns = readonly (readonly (Value | undefined)[])[];

function columnsJson(columns: Columns | undefined): Json {
    return columns === undefined ? null : columns.map(c => c.map(encode));
}

interface Outcome {
    sheet: Sheet;
    change: SheetChange | undefined;
    checked: boolean;
    refusal: SheetRefusal | undefined;
    step: WorkbookStep | undefined;
    /** How many times the case's clock had been read before the step. */
    clockReadsBefore: number;
    /** What a step, an undo or a redo changed across the Workbook. */
    workbookChange: WorkbookChange | undefined;
    /** A Linked Table's columns as `readTable` read them (`undefined` while it waits), or `false` when no table was read. */
    tableColumns: Columns | undefined | false;
    /** Whether `protect` changed the Sheet's protection, or `freeze` its panes, or `undefined` when the step was another. */
    switched?: boolean;
}

function padded(n: number, width: number): string {
    return String(n).padStart(width, '0');
}

function addresses(of: Iterable<CellAddress>): string[] {
    return [...of].map(a => a.toString());
}

/** A Sheet's change as a case reads one. */
function changeJson(change: SheetChange): JsonObject {
    return {
        valueChanges: addresses(change.valueChanges),
        recalculated: addresses(change.recalculated),
        recalculatedCount: change.recalculated.length,
        rows: [...change.rows],
        columns: [...change.columns],
        reformatsUnnamedRows: change.reformatsUnnamedRows,
        resizesRows: change.resizesRows,
        mergesCells: change.mergesCells,
    };
}

/** A case the runner cannot read: the case's defect, never a refusal it can expect. */
export class CaseError extends Error {}

/**
 * A refusal as a case expects it, in the words the C# runner uses for .NET's exception types. What is not the
 * engine refusing is thrown on: the runner's own `CaseError`, an engine defect (`Internal: …`), and what
 * JavaScript throws by itself (a plain `TypeError`, the call stack running out).
 */
export function thrown(e: unknown): JsonObject {
    if (e instanceof CaseError) throw e;
    if (e instanceof FormulaSyntaxError) return { refusal: 'formulaSyntax', reason: e.reason, beyondLimit: e.isBeyondLimit, saying: e.message };
    if (e instanceof SheetRefusedError) return { refusal: 'refused', reason: e.refusal.reason, saying: e.refusal.message, cell: orNull(e.refusal.cell?.toString()) };
    if (e instanceof RepeatedKeyError) {
        // Read as Blazor's adapter hands it to .NET (ADR-0370 section 1), so every case holds that writer to what it says.
        const handed = object(JSON.parse(writeRepeatedKey(e)) as Json, 'a refused snapshot');
        const keys = list(handed['keys'], 'keys');
        return {
            refusal: 'repeatedKey', saying: e.message, table: orNull(handed['table']), keyColumn: e.keyColumn, key: orNull(keys[0]),
            keyColumns: orNull(handed['keyColumns']), keys, firstRow: orNull(handed['firstRow']), secondRow: orNull(handed['secondRow']),
            valueChanges: orNull(object(handed['change'], 'a change')['valueChanges']),
        };
    }
    if (e instanceof SheetDocumentError) return { refusal: 'document', saying: e.message, documentVersion: orNull(e.documentVersion) };
    if (e instanceof FormatError) return { refusal: 'format', saying: e.message };
    if (e instanceof RangeError && e.message !== 'Maximum call stack size exceeded') return { refusal: 'argument', saying: e.message };
    if (e instanceof TypeError || e instanceof RangeError) throw e;
    if (e instanceof Error && !e.message.startsWith('Internal')) return { refusal: 'invalidOperation', saying: e.message };
    throw e;
}

/** One case being run: its Workbook, the steps it has done, and what it remembered. */
export class Run {
    readonly culture: Culture;
    workbook: Workbook;
    readonly differences: string[] = [];
    readonly #done: WorkbookStep[] = [];
    readonly #pictures = new Map<string, string>();
    readonly #copies = new Map<string, SheetCopy>();
    readonly #tables = new Map<string, Columns | undefined>();
    #clockReads = 0;

    constructor(culture: Culture) {
        this.culture = culture;
        this.workbook = new Workbook(culture);
    }

    take(step: JsonObject, where: string): void {
        for (const key of Object.keys(step)) {
            if (!verbs.has(key) && !modifiers.has(key)) throw new CaseError(`${where}: '${key}' is no step or modifier.`);
        }
        const named = Object.keys(step).filter(k => verbs.has(k));
        const verb = named[0];
        if (named.length !== 1 || verb === undefined) throw new CaseError(`${where}: a step takes one verb, not ${String(named.length)}.`);
        const argument = orNull(step[verb]);
        const on = step['on'];
        let sheet = this.workbook.shown;
        if (on !== undefined) {
            const found = this.workbook.find(text(on, 'on'));
            if (found === undefined) throw new CaseError(`${where}: the Workbook has no Sheet '${JSON.stringify(on)}'.`);
            sheet = found;
        }
        const expect = step['expect'] === undefined ? undefined : object(step['expect'], 'expect');
        const outcome: Outcome = { sheet, change: undefined, checked: false, refusal: undefined, step: undefined, clockReadsBefore: this.#clockReads, workbookChange: undefined, tableColumns: false };
        try {
            this.#act(verb, argument, sheet, outcome);
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a refusal a case expects is read, not rethrown
            if (!(e instanceof Error) || e.message.startsWith('Internal')) throw e;
            const throws = expect?.['throws'];
            if (throws === undefined) {
                this.differences.push(`${where} (${verb}) threw ${e.name}: ${e.message}`);
                return;
            }
            compare(`${where}.throws`, throws, thrown(e), this.differences);
            for (const [key, value] of Object.entries(expect === undefined ? {} : expect)) {
                if (key !== 'throws') this.#read(where, key, value, outcome);
            }
            return;
        }
        if (expect === undefined) return;
        if (expect['throws'] !== undefined) {
            this.differences.push(`${where} (${verb}): expected it to throw ${JSON.stringify(expect['throws'])}, but it did not`);
            return;
        }
        for (const [key, value] of Object.entries(expect)) this.#read(where, key, value, outcome);
    }

    /** A Workbook opened from one Sheet saved as a Sheet Document, or from a document's JSON as the case writes it. */
    #reopened(argument: JsonObject): Workbook {
        const keys = Object.keys(argument);
        // One Sheet saved as a Sheet Document's JSON, read back, and opened as a Workbook of that one Sheet.
        if (keys.length === 1 && argument['sheet'] !== undefined) {
            return Workbook.open(SheetDocument.fromJson(this.workbook.toSheetDocument(text(argument['sheet'], 'reopen.sheet')).toJson()));
        }
        if (keys.length === 1 && argument['sheetJson'] !== undefined) return Workbook.open(SheetDocument.fromJson(text(argument['sheetJson'], 'reopen.sheetJson')));
        if (keys.length === 1 && argument['workbookJson'] !== undefined) return Workbook.open(WorkbookDocument.fromJson(text(argument['workbookJson'], 'reopen.workbookJson')));
        throw new CaseError(`${JSON.stringify(argument)} is no way to reopen a Workbook.`);
    }

    #act(verb: string, argument: Json, sheet: Sheet, outcome: Outcome): void {
        switch (verb) {
            case 'enter':
                for (const [address, typed] of Object.entries(object(argument, 'enter'))) {
                    outcome.change = sheet.enter(CellAddress.parse(address), typedText(typed, address));
                }
                break;
            case 'enterAll':
                outcome.change = sheet.enterMany(Object.entries(object(argument, 'enterAll')).map(([a, t]) => [CellAddress.parse(a), typedText(t, a)] as const));
                break;
            case 'enterRun': {
                // One batch over a range, each cell typed from a template naming its row: {row} or {row-1}.
                const run = object(argument, 'enterRun');
                const typed = text(run['typed'], 'enterRun.typed');
                outcome.change = sheet.enterMany([...CellRange.parse(text(run['range'], 'enterRun.range')).cells()].map(a =>
                    [a, typed.replaceAll('{row-1}', String(a.row)).replaceAll('{row}', String(a.row + 1))] as const));
                break;
            }
            case 'do':
            case 'doWire': {
                // An edit's text exactly as .NET's SheetWire writes it, read as Blazor's adapter reads it (ADR-0370 section 1).
                const step = this.workbook.do(sheet.name, verb === 'do' ? this.#edit(argument) : readSheetEdit(text(argument, 'doWire')));
                this.#done.push(step);
                outcome.step = step;
                outcome.sheet = step.sheet;
                outcome.workbookChange = step.change;
                outcome.change = step.change.changesSheets && !this.workbook.sheets.includes(step.sheet) ? undefined : step.change.for(step.sheet);
                break;
            }
            case 'doAll': {
                // Several edits, each on the Sheet it names, as one operation.
                const all = this.workbook.doAll(list(argument, 'doAll').map(pair => {
                    const [on, edit] = list(pair, 'an edit on a Sheet');
                    return [text(on, 'a Sheet'), this.#edit(orNull(edit))] as const;
                }));
                this.#done.push(all);
                outcome.step = all;
                outcome.sheet = all.sheet;
                outcome.workbookChange = all.change;
                outcome.change = all.change.for(all.sheet);
                break;
            }
            case 'readTable':
            {
                // A table's name, or {"name", "as"}, which also holds the snapshot read under that label.
                const named = isObject(argument) ? argument : undefined;
                const columns = this.workbook.linkedTableColumns(text(named === undefined ? argument : named['name'], 'readTable'));
                outcome.tableColumns = columns;
                if (named !== undefined) this.#tables.set(text(named['as'], 'as'), columns);
                break;
            }
            case 'check':
                outcome.checked = true;
                outcome.refusal = this.workbook.check(sheet.name, this.#edit(argument));
                break;
            case 'undo':
            case 'redo': {
                const done = this.#stepOf(argument);
                outcome.step = done;
                const change = verb === 'undo' ? done.undo() : done.redo();
                outcome.workbookChange = change;
                outcome.change = this.workbook.sheets.includes(done.sheet) ? change.for(done.sheet) : undefined;
                break;
            }
            case 'reopen':
                // One Sheet saved as a Sheet Document, opened as a Workbook of that one Sheet.
                if (isObject(argument)) this.workbook = this.#reopened(argument);
                else if (argument === 'document') this.workbook = Workbook.open(this.workbook.toDocument());
                else if (argument === 'json') this.workbook = Workbook.open(WorkbookDocument.fromJson(this.workbook.toDocument().toJson()));
                else throw new CaseError(`'${JSON.stringify(argument)}' is no way to reopen a Workbook.`);
                outcome.sheet = this.workbook.shown;
                break;
            case 'remember':
                this.#pictures.set(text(argument, 'remember'), this.#picture());
                break;
            case 'read':
                if (argument !== true) throw new CaseError("'read' takes true.");
                break;
            case 'copy': {
                const copy = object(argument, 'copy');
                this.#copies.set(text(copy['as'], 'as'), sheet.copy(CellRange.parse(text(copy['range'], 'range'))));
                break;
            }
            case 'setNumberFormat':
                for (const [at, code] of Object.entries(object(argument, 'setNumberFormat'))) {
                    outcome.change = sheet.setNumberFormat(CellRange.parse(at), code === null ? undefined : NumberFormat.parse(text(code, at)));
                }
                break;
            case 'setAlignment':
                for (const [at, alignment] of Object.entries(object(argument, 'setAlignment'))) {
                    outcome.change = sheet.setAlignment(CellRange.parse(at), text(alignment, at) as HorizontalAlignment);
                }
                break;
            case 'setColumnWidth': {
                // The Sheet's own forms, outside any step.
                const width = object(argument, 'setColumnWidth')['width'];
                if (width === undefined) throw new CaseError('setColumnWidth names no width: write null for the default.');
                outcome.change = sheet.setColumnWidth(CellRange.parse(text(object(argument, 'setColumnWidth')['columns'], 'columns')),
                    width === null ? undefined : caseNumber(width, 'width'));
                break;
            }
            case 'setAutomaticColumnWidth':
                outcome.change = sheet.setAutomaticColumnWidth(CellRange.parse(text(object(argument, 'setAutomaticColumnWidth')['columns'], 'columns')),
                    caseNumber(object(argument, 'setAutomaticColumnWidth')['width'], 'width'));
                break;
            case 'protect':
                // The Workbook's switch (ADR-0650): true protects the Sheet, false unprotects it; whether it changed anything is read as "switched".
                if (typeof argument !== 'boolean') throw new CaseError("'protect' takes true or false.");
                outcome.switched = argument ? this.workbook.protect(sheet.name) : this.workbook.unprotect(sheet.name);
                break;
            case 'hideRows':
            case 'unhideRows':
            case 'hideColumns':
            case 'unhideColumns': {
                // Hide and Unhide (ADR-0731): the rows ("5:6") or columns ("C:D") as a range; the change is read as any other.
                const range = CellRange.parse(text(argument, verb));
                const rows = verb === 'hideRows' || verb === 'unhideRows';
                const [start, count] = rows ? [range.first.row, range.rowCount] : [range.first.column, range.columnCount];
                const change = verb === 'hideRows' ? this.workbook.hideRows(sheet.name, start, count)
                    : verb === 'unhideRows' ? this.workbook.unhideRows(sheet.name, start, count)
                    : verb === 'hideColumns' ? this.workbook.hideColumns(sheet.name, start, count)
                    : this.workbook.unhideColumns(sheet.name, start, count);
                outcome.change = change.for(sheet);
                break;
            }
            case 'autoFilter':
                // The Workbook's AutoFilter (ADR-0733): its range ("A1:D10"), or null to take it away.
                outcome.change = this.workbook.setAutoFilter(sheet.name, argument === null ? undefined : CellRange.parse(text(argument, verb))).for(sheet);
                break;
            case 'filterColumn': {
                // A column's criterion (ADR-0733): {"column": "B", "criterion": {...}}, or a criterion of null to clear it.
                const given = object(argument, "'filterColumn'");
                const column = CellRange.parse(`${text(given['column'], 'column')}1`).first.column;
                const criterion = given['criterion'] === null || given['criterion'] === undefined ? undefined : (given['criterion'] as unknown as AutoFilterCriterion);
                outcome.change = this.workbook.filterColumn(sheet.name, column, criterion).for(sheet);
                break;
            }
            case 'reapplyAutoFilter':
                outcome.change = this.workbook.reapplyAutoFilter(sheet.name).for(sheet);
                break;
            case 'tabColour':
                // The tab's colour (ADR-0735): "#RRGGBB", or null to take it away; whether it changed anything is read as "switched".
                outcome.switched = this.workbook.setTabColour(sheet.name, argument === null ? undefined : text(argument, verb));
                break;
            case 'hideSheet':
                // Hide (true) or Unhide (false) the Sheet (ADR-0735); whether it changed anything is read as "switched".
                if (typeof argument !== 'boolean') throw new CaseError("'hideSheet' takes true or false.");
                outcome.switched = argument ? this.workbook.hideSheet(sheet.name) : this.workbook.showSheet(sheet.name);
                break;
            case 'freeze': {
                // The Workbook's Freeze Panes (ADR-0730): [rows, columns]; whether it changed anything is read as "switched".
                const counts = list(argument, "'freeze'");
                if (counts.length !== 2) throw new CaseError("'freeze' takes [rows, columns].");
                outcome.switched = this.workbook.freezePanes(sheet.name, caseNumber(counts[0], 'rows'), caseNumber(counts[1], 'columns'));
                break;
            }
            case 'rename':
                // The Sheet's own rename, outside any step.
                outcome.change = sheet.rename(text(argument, 'rename'));
                break;
            case 'retype':
                // Each cell's Entry text, as the Cell Editor opens it, typed back into the cell.
                for (const cell of list(argument, 'retype')) {
                    const address = CellAddress.parse(text(cell, 'retype'));
                    outcome.change = sheet.enter(address, sheet.getEntryText(address));
                }
                break;
            case 'setCellFormat': {
                // The Sheet's own form, outside any step.
                const format = object(argument, 'setCellFormat');
                outcome.change = sheet.setCellFormat(list(format['ranges'], 'setCellFormat.ranges').map(r => CellRange.parse(text(r, 'range'))), changeOf(format['change']));
                break;
            }
            case 'declareTable': {
                const table = object(argument, 'declareTable');
                const stray = Object.keys(table).find(part => !['name', 'columns', 'key'].includes(part));
                if (stray !== undefined) throw new CaseError(`'${stray}' is no part of a Linked Table declared: name, columns and key.`);
                const columns = list(table['columns'], 'columns').map(c => text(c, 'a column'));
                const key = table['key'];
                const name = text(table['name'], 'name');
                const change = key === undefined || key === null
                    ? this.workbook.declareLinkedTable(name, columns)
                    : this.workbook.declareLinkedTable(name, columns, Array.isArray(key) ? list(key, 'key').map(k => text(k, 'a key column')) : text(key, 'key'));
                outcome.change = change.for(sheet);
                break;
            }
            case 'pushTable': {
                const table = object(argument, 'pushTable');
                const rows = list(table['rows'], 'rows').map(r => list(r, 'a row').map(decode));
                // The rows as an adapter's wire carries them (ADR-0370 section 1): the case's own text read by
                // readLinkedRows, which must read what the case means and write what it reads.
                const wired = readLinkedRows(JSON.stringify(table['rows']));
                if (writeLinkedRows(wired) !== writeLinkedRows(rows)) {
                    throw new CaseError(`readLinkedRows reads the rows ${JSON.stringify(table['rows'])} as ${writeLinkedRows(wired)}.`);
                }
                outcome.workbookChange = this.workbook.pushLinkedTable(text(table['name'], 'name'), wired);
                outcome.change = outcome.workbookChange.for(sheet);
                break;
            }
            case 'setToday': {
                if (argument === null) {
                    outcome.change = this.workbook.setToday(undefined).for(sheet);
                    break;
                }
                const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(argument, 'setToday'));
                if (match === null) throw new CaseError(`'${JSON.stringify(argument)}' is no day.`);
                outcome.change = this.workbook.setToday({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }).for(sheet);
                break;
            }
            case 'setSeed': {
                // A seed, or {"seed", "changes"}: the seed and the count of changes together.
                const seedOf = (node: Json | undefined): bigint | undefined =>
                    node === null || node === undefined ? undefined : BigInt(typeof node === 'number' ? node : text(node, 'setSeed'));
                if (isObject(argument) && argument['seed'] === undefined) throw new CaseError('setSeed names no seed: write null for none.');
                outcome.change = (isObject(argument)
                    ? this.workbook.setSeed(seedOf(argument['seed']), integer(argument['changes'], 'changes'))
                    : this.workbook.setSeed(seedOf(argument))).for(sheet);
                break;
            }
            case 'getDisplay': {
                // A display asked for, so that a width refused is a refusal the step can expect.
                const asked = object(argument, 'getDisplay');
                sheet.getDisplay(CellAddress.parse(text(asked['at'], 'getDisplay.at')), caseNumber(asked['width'], 'getDisplay.width'));
                break;
            }
            case 'setClock': {
                // A clock that moves on `step` seconds each time it is read, and counts its reads.
                const clock = object(argument, 'setClock');
                const from = text(clock['from'], 'setClock.from');
                // Exactly yyyy-MM-ddTHH:mm:ss, as the C# runner reads it.
                if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/u.test(from)) throw new CaseError(`'${from}' is no moment written yyyy-MM-ddTHH:mm:ss.`);
                let at = Date.parse(`${from}Z`);
                if (Number.isNaN(at)) throw new CaseError(`'${from}' is no moment.`);
                const step = clock['step'];
                if (typeof step !== 'number' || !Number.isFinite(step)) throw new CaseError('setClock.step is a number of seconds.');
                this.workbook.nowSource = () => {
                    this.#clockReads++;
                    at += step * 1000;
                    const d = new Date(at);
                    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(), millisecond: d.getUTCMilliseconds() };
                };
                break;
            }
            case 'recalculateVolatile':
                outcome.change = this.workbook.recalculateVolatile().for(sheet);
                break;
            case 'show': {
                // The Sheet shown, by its name.
                const shown = this.workbook.find(text(argument, 'show'));
                if (shown === undefined) throw new CaseError(`The Workbook has no Sheet '${text(argument, 'show')}' to show.`);
                this.workbook.shown = shown;
                outcome.sheet = shown;
                break;
            }
            default:
                throw new CaseError(`'${verb}' is no step.`);
        }
    }

    #stepOf(argument: Json): WorkbookStep {
        if (argument === 'last') {
            const last = this.#done.at(-1);
            if (last === undefined) throw new CaseError('No step has been done.');
            return last;
        }
        const step = this.#done[integer(argument, 'a step')];
        if (step === undefined) throw new CaseError(`No step ${JSON.stringify(argument)} has been done.`);
        return step;
    }

    /**
     * A Sheet Edit as a case writes one: an object of one key, the factory, and its arguments. It is read by the reader
     * Blazor's adapter reads .NET's edits with (ADR-0370 section 1), so every case holds that reader to the vocabulary;
     * only what a case alone writes is read here: a paste of a `copy` the case took, a text built from `parts`, and an
     * alignment cast in from outside the vocabulary to be refused.
     */
    #edit(node: Json): SheetEdit {
        const edit = object(node, 'an edit');
        const keys = Object.keys(edit);
        const name = keys[0];
        if (keys.length !== 1 || name === undefined) throw new CaseError(`An edit names one operation: ${JSON.stringify(edit)}.`);
        const argument = orNull(edit[name]);
        if (name === 'paste' && isObject(argument) && argument['copy'] !== undefined) {
            const copy = this.#copies.get(text(argument['copy'], 'copy'));
            const block = copy?.block;
            if (block === undefined) throw new CaseError('The copy pasted was refused, or never taken.');
            const at = argument['at'];
            if (Array.isArray(at)) return SheetEdit.paste(block, list(at, 'at').map(t => CellRange.parse(text(t, 'a target'))));
            const target = text(at, 'at');
            return SheetEdit.paste(block, target.includes(':') ? CellRange.parse(target) : CellAddress.parse(target));
        }
        if (name === 'setCellFormat' && isObject(argument) && isObject(argument['change']) && typeof argument['change']['alignment'] === 'number') {
            return SheetEdit.setCellFormat(list(argument['ranges'], 'ranges').map(r => CellRange.parse(text(r, 'a range'))), changeOf(argument['change']));
        }
        return readSheetEdit(JSON.stringify({ [name]: withTexts(name, argument) }));
    }
    /** Everything the Workbook records and shows: its document, and every held cell's Value on every Sheet. */
    #picture(): string {
        const values = this.workbook.sheets.flatMap(s => s.entryAddresses.map(a => `${s.name}!${a.toString()}=${valueText(s.getValue(a))}`));
        return `${this.workbook.toDocument().toJson()}\n${values.join('\n')}`;
    }

    #read(where: string, key: string, written: Json, outcome: Outcome): void {
        const expected = key === 'formulas' || key === 'entryTexts' ? texts(written, key) : written;
        const sheet = outcome.sheet;
        const perCell = (read: (address: CellAddress) => Json): JsonObject =>
            Object.fromEntries(Object.keys(object(expected, key)).map(a => [a, read(CellAddress.parse(a))]));
        const perRange = (read: (range: CellRange) => Json): JsonObject =>
            Object.fromEntries(Object.keys(object(expected, key)).map(r => [r, read(CellRange.parse(r))]));
        let actual: Json;
        switch (key) {
            case 'values':
                actual = perCell(a => encode(sheet.getValue(a)));
                break;
            case 'displays':
                actual = Object.fromEntries(Object.entries(object(expected, key)).map(([address, wanted]) => {
                    const width = isObject(wanted) ? wanted['width'] : undefined;
                    const at = CellAddress.parse(address);
                    const display = width === undefined || width === null ? sheet.getDisplay(at) : sheet.getDisplay(at, caseNumber(width, 'width'));
                    return [address, {
                        width: orNull(width),
                        text: display.text,
                        cannotShow: display.cannotShow,
                        alignment: display.alignment,
                        colour: orNull(display.colour),
                        isNumber: display.isNumber,
                        fill: display.fill === undefined ? null : { at: display.fill.at, character: display.fill.character },
                    }];
                }));
                break;
            case 'texts':
                actual = perCell(a => sheet.getDisplay(a).text);
                break;
            case 'fonts':
                actual = perCell(a => font(sheet.getFont(a)));
                break;
            case 'fills':
                actual = perCell(a => fill(sheet.getFill(a)));
                break;
            case 'borders':
                actual = perCell(a => borders(sheet.getBorders(a)));
                break;
            case 'cellFormats':
                // The Cell Formats a range shows, each once, in the order of their JSON's text, as the C# runner orders them.
                actual = perRange(r => sorted(sheet.getCellFormats(r).map(cellFormatJson)));
                break;
            case 'edgeLines': {
                // The lines along each of a range's outer edges, each once, in the order of their JSON's text.
                actual = perRange(r => {
                    const lines = sheet.getEdgeLines(r);
                    return { top: sorted(lines.top.map(line)), bottom: sorted(lines.bottom.map(line)), left: sorted(lines.left.map(line)), right: sorted(lines.right.map(line)) };
                });
                break;
            }
            case 'workbookJson':
                // The Workbook Document's JSON as written, which the two engines write alike.
                actual = this.workbook.toDocument().toJson();
                break;
            case 'documentJson':
                // The Sheet Document's JSON as written, which the two engines write alike.
                actual = this.workbook.toSheetDocument(sheet.name).toJson();
                break;
            case 'document':
                actual = documentJson(this.workbook.toSheetDocument(sheet.name));
                break;
            case 'formulas':
                actual = perCell(a => orNull(sheet.getEntry(a)?.formula));
                break;
            case 'entryTexts':
                actual = perCell(a => sheet.getEntryText(a));
                break;
            case 'entries':
                actual = perCell(a => entryJson(sheet.getEntry(a)));
                break;
            case 'numberFormats':
                actual = perCell(a => sheet.getNumberFormat(a).code);
                break;
            case 'alignments':
                actual = perCell(a => sheet.getAlignment(a));
                break;
            case 'widthOnEntry':
                actual = perCell(a => orNull(sheet.getWidthOnEntry(a)));
                break;
            case 'entryAddressesIn':
                // The cells of each range that hold an Entry, in row order and then column order.
                actual = perRange(r => addresses(sheet.entryAddressesIn(r).toSorted((a, b) => a.compareTo(b))));
                break;
            case 'spilledFrom':
                actual = perCell(a => orNull(sheet.spilledFrom(a)?.toString()));
                break;
            case 'unreadMarks':
                // The mark of each cell that shows what the engine did not compute, or null (ADR-0835).
                actual = perCell(a => {
                    const mark = sheet.unreadMark(a);
                    return mark === undefined ? null : { ...mark };
                });
                break;
            case 'completions':
                actual = completionsOf(sheet, object(expected, key), undefined);
                break;
            case 'completionsAt':
                // As completions, per cell the Formula is typed in, whose table it may read with no name (ADR-0833).
                actual = perCell(a => completionsOf(sheet, object(orNull(object(expected, key)[a.toString()]), key), a));
                break;
            case 'references':
                actual = referencesOf(sheet, object(expected, key), undefined);
                break;
            case 'referencesAt':
                actual = perCell(a => referencesOf(sheet, object(orNull(object(expected, key)[a.toString()]), key), a));
                break;
            case 'tables':
                // The Sheet Tables, Sheet by Sheet (ADR-0833); "headers" and "totals" where they are not what most tables have.
                actual = this.workbook.sheets.flatMap(s => s.tables.map(t => ({
                    sheet: s.name, name: t.name, range: t.range.toString(), columns: [...t.columns], ...(t.hasHeaders ? {} : { headers: false }), ...(t.hasTotals ? { totals: true } : {}),
                    ...(t.style === undefined ? {} : { style: orNull(t.style.name) }),
                })));
                break;
            case 'columnWidths':
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(column => {
                    const index = CellAddress.tryParseColumn(column);
                    if (index === undefined) throw new CaseError(`'${column}' is no column.`);
                    const width = sheet.getColumnWidth(index);
                    return [column, width === undefined ? null : { width: width.width, kind: width.kind, isCustom: width.isCustom, isSetByUser: width.isSetByUser }];
                }));
                break;
            case 'change':
                actual = outcome.change === undefined ? null : changeJson(outcome.change);
                break;
            case 'changes': {
                // What a step, an undo or a redo changed on each Sheet it reached, by the Sheet's name.
                const changes = outcome.workbookChange;
                if (changes === undefined) throw new CaseError(`${where}: only a step, an undo or a redo reads its changes.`);
                actual = Object.fromEntries(changes.sheets.map(reached => [reached.name, changeJson(changes.for(reached))]));
                break;
            }
            case 'refusal':
                if (!outcome.checked) throw new CaseError(`${where}: only a check reads a refusal.`);
                actual = outcome.refusal === undefined ? null : { reason: outcome.refusal.reason, saying: outcome.refusal.message, cell: orNull(outcome.refusal.cell?.toString()) };
                break;
            case 'refusalCell':
                // The first Locked cell a refusal names (ADR-0650), or null.
                if (!outcome.checked) throw new CaseError(`${where}: only a check reads a refusal.`);
                actual = orNull(outcome.refusal?.cell?.toString());
                break;
            case 'locked':
                actual = perCell(a => sheet.getLocked(a));
                break;
            case 'placements':
                // Each cell's Text Placement (ADR-0873).
                actual = perCell(a => {
                    const placement = sheet.getTextPlacement(a);
                    return { verticalAlignment: placement.verticalAlignment, wrap: placement.wrap, indent: placement.indent };
                });
                break;
            case 'wrappedTexts': {
                // The cells that wrap and the text of each, all of them (ADR-0873), read whole and row by row.
                const whole = [...sheet.wrappedTexts()].toSorted((a, b) => a.address.compareTo(b.address)).map(({ address, text: shown }) => [address.toString(), shown] as const);
                const byRow = [...new Set(sheet.valueAddresses.map(a => a.row))].flatMap(row => [...sheet.wrappedTexts(new Set([row]))]);
                if (byRow.length !== whole.length) throw new CaseError(`${where}: ${String(whole.length)} cells wrap, and ${String(byRow.length)} read row by row.`);
                actual = Object.fromEntries(whole);
                break;
            }
            case 'largestFontSizes': {
                // The largest size on each row that has one larger than the Normal Font's (ADR-0875), read whole and row by row: {"3": 20}.
                const whole = [...sheet.largestFontSizes()].toSorted(([a], [b]) => a - b);
                const byRow = whole.flatMap(([row]) => [...sheet.largestFontSizes(new Set([row]))]);
                if (JSON.stringify(byRow) !== JSON.stringify(whole)) throw new CaseError(`${where}: the largest sizes read row by row are not those read whole.`);
                actual = Object.fromEntries(whole.map(([row, size]) => [String(row + 1), size]));
                break;
            }
            case 'normalFont':
                // The Workbook's Normal Font (ADR-0875).
                actual = { name: this.workbook.normalFont.name, size: this.workbook.normalFont.size };
                break;
            case 'rowHeights':
                // The heights set by hand as runs (ADR-0873): {"5:6": 30}.
                actual = Object.fromEntries(sheet.rowHeights.runs.map(run => [`${String(run.first + 1)}:${String(run.last + 1)}`, run.height]));
                break;
            case 'mergedCells':
                // The Merged Cells in reading order (ADR-0877): ["A1:C1"].
                actual = sheet.mergedCells.ranges.map(String);
                break;
            case 'firstLocked':
                actual = perRange(r => orNull(sheet.firstLockedIn(r)?.toString()));
                break;
            case 'protected':
                actual = sheet.isProtected;
                break;
            case 'hidden':
                // The hidden rows and columns as runs (ADR-0731): {"rows": ["5:6"], "columns": ["C:D"]}.
                actual = {
                    rows: sheet.hiddenRows.runs.map(run => `${String(run.first + 1)}:${String(run.last + 1)}`),
                    columns: sheet.hiddenColumns.runs.map(run => `${CellAddress.columnName(run.first)}:${CellAddress.columnName(run.last)}`),
                };
                break;
            case 'outline': {
                // The groups (ADR-0820): {"rows": ["2:4 level 1", "5:5 collapsed"], "columns": [], "summary": ["below", "right"]}.
                actual = {
                    rows: outlineSaid(sheet.rowOutline, row => String(row + 1)),
                    columns: outlineSaid(sheet.columnOutline, column => CellAddress.columnName(column)),
                    summary: [sheet.rowOutline.summaryBefore ? 'above' : 'below', sheet.columnOutline.summaryBefore ? 'left' : 'right'],
                };
                break;
            }
            case 'autoFilter': {
                // The AutoFilter (ADR-0733): null, or its range, its criteria by column letter and the rows it leaves out.
                const filter = sheet.autoFilter;
                actual = filter === undefined ? null : {
                    range: filter.range.toString(),
                    columns: Object.fromEntries([...filter.criteria].map(([column, criterion]) => [CellAddress.columnName(column), criterion as unknown as Json])),
                    filtered: sheet.filteredRows.runs.map(run => `${String(run.first + 1)}:${String(run.last + 1)}`),
                };
                break;
            }
            case 'filterValues':
                // Per column letter, its value list (ADR-0733): {"B": {"values": [...], "blanks": false}}.
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(letter => {
                    const listed = this.workbook.autoFilterValues(sheet.name, CellRange.parse(`${letter}1`).first.column);
                    return [letter, { values: [...listed.values], blanks: listed.blanks }];
                }));
                break;
            case 'conditionalFormats': {
                // The Sheet's Conditional Formats, as its document records them: none is written as no list (ADR-0770).
                const { conditionalFormats } = JSON.parse(this.workbook.toSheetDocument(sheet.name).toJson()) as JsonObject;
                actual = conditionalFormats === undefined ? [] : conditionalFormats;
                break;
            }
            case 'judgedBy':
                // The Formula each Conditional Format is judged by at the corner of its ranges; null for one that reads them all (ADR-0770).
                actual = sheet.conditionalFormats.map(rule => orNull(rule.judgedBy));
                break;
            case 'looks':
                // What the Conditional Formats show on each cell: the parts set, or null for none (ADR-0770).
                actual = perCell(a => lookJson(sheet.getLook(a)));
                break;
            case 'looked':
                // The cells of each range a Conditional Format shows something on (ADR-0770).
                actual = perRange(r => addresses([...r.cells()].filter(a => !sheet.getLook(a).isEmpty)));
                break;
            case 'drawings':
                // What the Conditional Formats draw in each cell beside its text, or null for nothing (ADR-0772).
                actual = perCell(a => drawingJson(sheet.getShownDrawing(a)));
                break;
            case 'shownFormats':
                // The Cell Format each cell is painted with, its Conditional Formats' looks over it (ADR-0770).
                actual = perCell(a => cellFormatJson(sheet.getShownFormat(a)));
                break;
            case 'dataValidations': {
                // The Sheet's Data Validations, as its document records them: none is written as no list (ADR-0773).
                const { dataValidations } = JSON.parse(this.workbook.toSheetDocument(sheet.name).toJson()) as JsonObject;
                actual = dataValidations === undefined ? [] : dataValidations;
                break;
            }
            case 'annotations': {
                // The Sheet's Annotations, as its document records them: none is written as no list (ADR-0776).
                const { annotations } = JSON.parse(this.workbook.toSheetDocument(sheet.name).toJson()) as JsonObject;
                actual = annotations === undefined ? [] : annotations;
                break;
            }
            case 'validatedBy':
                // The Formula each Data Validation is judged by at the corner of its ranges; null for a list, and for any value (ADR-0773).
                actual = sheet.dataValidations.map(each => orNull(each.judgedBy));
                break;
            case 'invalid':
                // The cells of each range whose Value breaks their Data Validation (ADR-0773).
                actual = perRange(r => addresses([...r.cells()].filter(a => sheet.breaksValidation(a))));
                break;
            case 'entryBreaks': {
                // Per cell, whether each text typed there would break its Data Validation (ADR-0773): judged, and nothing changed.
                const before = this.#picture();
                actual = Object.fromEntries(Object.entries(object(expected, key)).map(([address, typed]) => [address,
                    Object.fromEntries(Object.keys(object(typed, address)).map(entry =>
                        [entry, this.workbook.judgeEntry(sheet.name, CellAddress.parse(address), entry) !== undefined]))]));
                if (this.#picture() !== before) this.differences.push(`${where}.${key}: judging an entry changed the Workbook`);
                break;
            }
            case 'choices':
                // What each cell's drop-down offers, [text, value, format] each, or null for no list (ADR-0773).
                actual = perCell(a => orNull(sheet.validationChoices(a)?.map(choice => [choice.text, encode(choice.value), choice.format.code])));
                break;
            case 'frozen':
                // The Frozen Panes as [rows, columns] (ADR-0730).
                actual = [sheet.frozenRows, sheet.frozenColumns];
                break;
            case 'switched':
                if (outcome.switched === undefined) throw new CaseError(`${where}: only 'protect', 'freeze', 'tabColour' and 'hideSheet' read whether they switched.`);
                actual = outcome.switched;
                break;
            case 'clockReads':
                actual = this.#clockReads - outcome.clockReadsBefore;
                break;
            case 'stepSheet':
                // The Sheet a step was done on, or made: an inserted or copied Sheet is its step's.
                if (outcome.step === undefined) throw new CaseError(`${where}: no step to read.`);
                actual = outcome.step.sheet.name;
                break;
            case 'changesSheets':
                if (outcome.workbookChange === undefined) throw new CaseError(`${where}: only a step, an undo or a redo reads whether it changed the Sheets.`);
                actual = outcome.workbookChange.changesSheets;
                break;
            case 'isUndone':
                if (outcome.step === undefined) throw new CaseError(`${where}: no step to read.`);
                actual = outcome.step.isUndone;
                break;
            case 'ranges':
                if (outcome.step === undefined) throw new CaseError(`${where}: no step to read.`);
                actual = outcome.step.ranges.map(r => r.toString());
                break;
            case 'picture':
                actual = this.#pictures.get(text(expected, key)) === this.#picture() ? expected : 'a different picture';
                break;
            case 'pictureNot': {
                const remembered = this.#pictures.get(text(expected, key));
                actual = remembered !== undefined && remembered !== this.#picture() ? expected : 'the same picture';
                break;
            }
            case 'entryAddresses':
                actual = addresses(sheet.entryAddresses);
                break;
            case 'valueAddresses':
                actual = addresses(sheet.valueAddresses);
                break;
            case 'alike':
                // Groups of cells whose Values are one another's, a refusal alike only to a refusal.
                actual = list(expected, 'alike').map(group => {
                    const values = list(group, 'a group of alike cells').map(c => JSON.stringify(encode(sheet.getValue(CellAddress.parse(text(c, 'a cell'))))));
                    return new Set(values).size === 1 ? group : `unlike: ${values.join(', ')}`;
                });
                break;
            case 'recalculationPasses':
                actual = sheet.recalculationPasses;
                break;
            case 'names':
                // The Defined Names, as {"name", "refersTo"} with "sheet" for a Sheet's own (ADR-0832).
                actual = this.workbook.names.map(n => ({ name: n.name, ...(n.sheet === undefined ? {} : { sheet: n.sheet }), refersTo: n.refersTo, ...(n.hidden === true ? { hidden: true } : {}) }));
                break;
            case 'nameRanges':
                // Per name, the place it stands for as this Sheet reads it, or null (ADR-0832).
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(name => {
                    const place = this.workbook.rangeOfName(name, sheet.name);
                    return [name, place === undefined ? null : `${place.sheet.name}!${place.range.toString()}`];
                }));
                break;
            case 'sheets':
                actual = this.workbook.sheets.map(s => s.name);
                break;
            case 'shown':
                actual = this.workbook.shown.name;
                break;
            case 'hiddenSheets':
                // The Sheets hidden, in tab order (ADR-0735).
                actual = this.workbook.sheets.filter(s => s.isHidden).map(s => s.name);
                break;
            case 'tabColours':
                // Per Sheet named, its tab's colour or null (ADR-0735).
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(name => {
                    const found = this.workbook.find(name);
                    if (found === undefined) throw new CaseError(`${where}: the Workbook has no Sheet '${name}'.`);
                    return [name, found.tabColour === undefined ? null : found.tabColour];
                }));
                break;
            case 'sheetsReached':
                if (outcome.workbookChange === undefined) throw new CaseError(`${where}: only a step, an undo, a redo or a push reads the Sheets it reached.`);
                actual = outcome.workbookChange.sheets.map(s => s.name);
                break;
            case 'tableColumns': {
                const columns = outcome.tableColumns;
                if (columns === false) throw new CaseError(`${where}: only readTable reads a Linked Table's columns.`);
                actual = columnsJson(columns);
                break;
            }
            case 'heldTables':
                // Each snapshot readTable held, as it stands now.
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(label => {
                    if (!this.#tables.has(label)) throw new CaseError(`${where}: no snapshot was held as '${label}'.`);
                    return [label, columnsJson(this.#tables.get(label))];
                }));
                break;
            case 'copies':
                actual = Object.fromEntries(Object.keys(object(expected, key)).map(name => {
                    const copy = this.#copies.get(name);
                    if (copy === undefined) throw new CaseError(`${where}: no copy was taken as '${name}'.`);
                    const block = copy.block;
                    return [name, {
                        refusal: copy.refusal === undefined ? null : copy.refusal.reason,
                        saying: copy.refusal === undefined ? null : copy.refusal.message,
                        text: copy.text === undefined ? null : copy.text,
                        html: copy.html === undefined ? null : copy.html,
                        block: block === undefined
                            ? null
                            : Array.from({ length: block.rowCount }, (_, r) => Array.from({ length: block.columnCount }, (_unused, c) => entryJson(block.entryAt(r, c)))),
                    }];
                }));
                break;
            case 'workbook': {
                const today = this.workbook.today;
                actual = {
                    culture: this.workbook.culture.name,
                    today: today === undefined ? null : `${padded(today.year, 4)}-${padded(today.month, 2)}-${padded(today.day, 2)}`,
                    hasVolatileFormulas: this.workbook.hasVolatileFormulas,
                    changes: this.workbook.changes,
                    seed: this.workbook.seed === undefined ? null : this.workbook.seed.toString(),
                    linkedTables: this.workbook.linkedTables.map(t => ({
                        name: t.name, columns: [...t.columns], keyColumns: [...t.keyColumns], key: orNull(t.key), isWaiting: t.isWaiting, rowCount: t.rowCount,
                    })),
                };
                break;
            }
            default:
                throw new CaseError(`${where}: '${key}' is no reading.`);
        }
        compare(`${where}.${key}`, expected, actual, this.differences);
    }
}

/** A Value as C#'s Value.ToString writes it, for a picture. */
function valueText(value: Value | undefined): string {
    return value === undefined ? '' : value.toString();
}

/** An edit's argument with each text a case builds from `parts` written out, as .NET sends the text itself. */
function withTexts(name: string, argument: Json): Json {
    const typedCells = (cells: Json | undefined): Json =>
        Object.fromEntries(Object.entries(object(cells, 'typed cells')).map(([a, t]) => [a, typedText(t, a)]));
    switch (name) {
        case 'enter':
            return typedCells(argument);
        case 'pasteFields':
            return { ...object(argument, name), typed: typedCells(object(argument, name)['typed']) };
        case 'enterInto':
            return { ...object(argument, name), typed: typedText(object(argument, name)['typed'], 'typed') };
        default:
            return argument;
    }
}

/** Runs the case, and answers every way the engine differs from what it expects; empty when it agrees. */
export function runSheetCase(file: JsonObject, entry: JsonObject): string[] {
    const culture = entry['culture'] ?? file['culture'];
    if (culture === undefined) throw new CaseError('Neither the case nor its file names a culture.');
    const run = new Run(cultureOf(text(culture, 'culture')));
    const sheets = entry['sheets'];
    if (sheets !== undefined) run.workbook = new Workbook(run.culture, list(sheets, 'sheets').map(s => text(s, 'a Sheet name')));
    const setup = entry['setup'];
    if (setup !== undefined) {
        const setups = file['setups'];
        const named = isObject(setups) ? setups[text(setup, 'setup')] : undefined;
        if (named === undefined) throw new CaseError(`The file names no setup '${JSON.stringify(setup)}'.`);
        list(named, 'a setup').forEach((step, i) => {
            run.take(object(step, 'a step'), `setup step ${String(i + 1)}`);
        });
    }
    const steps = list(entry['steps'], 'steps');
    if (steps.length === 0) throw new CaseError('The case takes no steps.');
    steps.forEach((step, i) => {
        run.take(object(step, 'a step'), `step ${String(i + 1)}`);
    });
    return run.differences;
}

/** Per text being typed, its caret marked |, the Sheet's completion there: what it replaces and each candidate. */
function completionsOf(sheet: Sheet, expected: JsonObject, at: CellAddress | undefined): Json {
    return Object.fromEntries(Object.keys(expected).map(marked => {
        const caret = marked.indexOf('|');
        if (caret < 0 || marked.includes('|', caret + 1)) throw new CaseError(`'${marked}' marks no caret: one | is the caret.`);
        const completion = sheet.complete(marked.slice(0, caret) + marked.slice(caret + 1), caret, at);
        return [marked, completion === undefined ? null : {
            start: completion.start,
            length: completion.length,
            candidates: completion.candidates.map(c => ({ name: c.name, kind: c.kind, insertText: c.insertText, description: orNull(c.description) })),
        }];
    }));
}

/** Per text being edited, the References the Sheet answers in it: each span, and its cells or its Linked Table's column. */
function referencesOf(sheet: Sheet, expected: JsonObject, at: CellAddress | undefined): Json {
    return Object.fromEntries(Object.keys(expected).map(t => [t, sheet.references(t, at).map(r => ({
        start: r.start,
        length: r.length,
        cells: orNull(r.cells?.toString()),
        linkedColumn: r.linkedColumn === undefined ? null : { table: r.linkedColumn.table, column: r.linkedColumn.column },
    }))]));
}
