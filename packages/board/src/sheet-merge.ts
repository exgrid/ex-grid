// What a Board changes of its sheet, laid over what the user made of it (ADR-0804): three Workbook Documents merged cell by
// cell, by their JSON, so that whatever a Workbook Document comes to record is carried. C#'s SheetMerge.

import { WorkbookDocument } from '@ex-grid/sheet-engine';
import { elementAt } from './must';

/** Why something the user changed does not stand in the sheet a Board writes now. */
export type SheetConflict =
    /** The user and the Board set the cell each to its own. */
    | { readonly kind: 'both'; readonly sheet: string; readonly at: string }
    /** The Board writes the cell as before, beside or under another label. */
    | { readonly kind: 'label'; readonly sheet: string; readonly at: string; readonly place: 'beside' | 'under'; readonly was: string; readonly now: string }
    /** The user wrote a note or a comment on the cell, and the Board writes it on, beside or under another label (ADR-0776). */
    | {
        readonly kind: 'note'; readonly sheet: string; readonly at: string; readonly what: 'note' | 'comment';
        readonly place: 'on' | 'beside' | 'under'; readonly was: string; readonly now: string;
    }
    /** The Board leaves out a Sheet the user changed. */
    | { readonly kind: 'removed'; readonly sheet: string }
    /** The Board changes a Sheet the user deleted. */
    | { readonly kind: 'deleted'; readonly sheet: string };

/** Three documents merged: what is to be shown, and what of the user's it does not hold. */
export interface SheetMerged {
    readonly document: WorkbookDocument;
    readonly conflicts: readonly SheetConflict[];
}

type Json = Readonly<Record<string, unknown>>;
type Run = readonly [first: number, last: number, parts: Json];

/** The members that say what a cell holds; a cell has one of them, or none. */
const contentKeys = ['formula', 'number', 'text', 'boolean', 'error'] as const;
/** The members that say how what a cell holds looks, and so say nothing of an empty one. */
const unseenKeys = ['format', 'align', 'font'] as const;
const axisKeys = ['columns', 'rows', 'columnWidths'] as const;
const noParts: Json = Object.freeze({});

/** `user`, with what `sent` writes otherwise than `written` laid over it. Where both changed what a cell holds, or it no
 * longer stands by the same labels, it is `sent`'s, and named. */
export function mergeWorkbooks(written: WorkbookDocument, user: WorkbookDocument, sent: WorkbookDocument): SheetMerged {
    const [was, mine, now] = [parsed(written), parsed(user), parsed(sent)];
    const conflicts: SheetConflict[] = [];
    const [wasSheets, mySheets, nowSheets] = [sheetsOf(was), sheetsOf(mine), sheetsOf(now)];
    const sheets: Json[] = [];
    for (const [key, sheet] of nowSheets) {
        const [before, held] = [wasSheets.get(key), mySheets.get(key)];
        if (held === undefined && before !== undefined) {
            if (same(before, sheet)) continue;
            conflicts.push({ kind: 'deleted', sheet: nameOf(sheet) });
        }
        sheets.push(held === undefined ? sheet : mergedSheet(before === undefined ? { name: sheet['name'] } : before, held, sheet, conflicts));
    }
    for (const [key, sheet] of mySheets) {
        if (nowSheets.has(key)) continue;
        const before = wasSheets.get(key);
        if (before === undefined) sheets.push(sheet);
        else if (!same(contentsOf(before), contentsOf(sheet)) || !same(notesOf(before), notesOf(sheet))) conflicts.push({ kind: 'removed', sheet: nameOf(sheet) });
    }
    // Every Sheet the Board writes is one the user deleted: a Workbook holds one at least.
    if (sheets.length === 0) return { document: user, conflicts };
    const shown = sheets.find(sheet => sheet['name'] === mine['shown'] && sheet['sheetHidden'] !== true) ?? sheets.find(sheet => sheet['sheetHidden'] !== true);
    const visible = shown === undefined ? { ...elementAt(sheets, 0), sheetHidden: false } : shown;
    if (shown === undefined) sheets[0] = without(visible, 'sheetHidden');
    const merged = { ...others(was, mine, now, ['sheets', 'shown', 'culture']), culture: mine['culture'], shown: visible['name'], sheets };
    return { document: WorkbookDocument.fromJson(JSON.stringify(merged)), conflicts };
}

/** `user` with the cells `chosen` names as `written` has them: the user's changes to them dropped. */
export function revertCells(written: WorkbookDocument, user: WorkbookDocument, chosen: (sheet: string, row: number, column: number) => boolean): WorkbookDocument {
    const before = sheetsOf(parsed(written));
    const mine = parsed(user);
    const sheets = [...sheetsOf(mine)].map(([key, sheet]) => {
        const was = before.get(key);
        const picked = (cell: Json) => chosen(nameOf(sheet), ...placeOf(cell));
        const reverted = (of: (from: Json) => readonly Json[]) => inOrder([...of(sheet).filter(cell => !picked(cell)), ...(was === undefined ? [] : of(was).filter(picked))]);
        return withNotes({ ...sheet, cells: reverted(cellsOf) }, reverted(notesOf));
    });
    return WorkbookDocument.fromJson(JSON.stringify({ ...mine, sheets }));
}

/** The cells of `now` that look otherwise than in `was`, whatever they hold. One empty in both looks otherwise by its fill or its borders
 * alone: the format or the font of nothing is not seen. */
export function restyledCells(was: WorkbookDocument, now: WorkbookDocument): readonly { readonly sheet: string; readonly at: string }[] {
    const before = sheetsOf(parsed(was));
    return [...sheetsOf(parsed(now))].flatMap(([key, sheet]) => {
        const old = before.get(key);
        const [had, has] = [new Cells(old === undefined ? noParts : old), new Cells(sheet)];
        return [...new Set([...had.keys(), ...has.keys()])].filter(at => {
            const cells = [had.at(at), has.at(at)];
            const isEmpty = cells.every(cell => same(contentOf(cell), noParts));
            const [looked, looks] = cells.map(cell => others(noParts, cell, noParts, ['at', ...contentKeys, ...(isEmpty ? unseenKeys : [])]));
            return !same(looked, looks);
        }).map(at => ({ sheet: nameOf(sheet), at }));
    });
}

/** `before` as a document its cells can be laid back from, cell by cell, over `now`: the Sheets of `now` with the cells `before` holds of
 * each, and a Sheet `before` does not have as it is, since it is put back by its tab and not by its cells (ADR-0890). */
export function reviewBase(before: WorkbookDocument, now: WorkbookDocument): WorkbookDocument {
    const [was, root] = [sheetsOf(parsed(before)), parsed(now)];
    const sheets = [...sheetsOf(root)].map(([key, sheet]) => {
        const old = was.get(key);
        return old === undefined ? sheet : { ...sheet, cells: cellsOf(old) };
    });
    return WorkbookDocument.fromJson(JSON.stringify({ ...root, sheets }));
}

function mergedSheet(was: Json, mine: Json, now: Json, conflicts: SheetConflict[]): Json {
    const sheet = nameOf(now);
    const [before, held, sent] = [new Cells(was), new Cells(mine), new Cells(now)];
    const cells: Json[] = [];
    for (const at of new Set([...held.keys(), ...sent.keys()])) {
        const [w, u, n] = [before.at(at), held.at(at), sent.at(at)];
        const cell = others(w, u, n, ['at', ...contentKeys]);
        const [wrote, typed, writes] = [contentOf(w), contentOf(u), contentOf(n)];
        let content = same(wrote, writes) ? typed : writes;
        if (!same(typed, wrote) && !same(typed, writes)) {
            if (!same(wrote, writes)) conflicts.push({ kind: 'both', sheet, at });
            else {
                const moved = relabelled(before, sent, at);
                if (moved !== undefined) {
                    conflicts.push({ kind: 'label', sheet, at, ...moved });
                    content = writes;
                }
            }
        }
        const merged = { at, ...content, ...cell };
        if (Object.keys(merged).length > 1) cells.push(merged);
    }
    // What the user emptied and the Board writes under other labels, or otherwise, is met above: the Board holds the cell.
    const axes = Object.fromEntries(axisKeys.flatMap(key => {
        const runs = mergedRuns(runsOf(was, key), runsOf(mine, key), runsOf(now, key));
        return runs.length === 0 ? [] : [[key, runs.map(([first, last, parts]) => ({ at: key === 'rows' ? `${first}:${last}` : `${columnName(first)}:${columnName(last)}`, ...parts }))]];
    }));
    const merged = { ...others(was, mine, now, ['name', 'cells', 'conditionalFormats', ...axisKeys]), name: sheet, ...axes, ...mergedRules(was, mine, now), cells: inOrder(cells) };
    return withNotes(merged, notesOf(merged).filter(note => {
        const at = String(note['at']);
        const [wrote, writes] = [contentOf(before.at(at)), contentOf(sent.at(at))];
        // What is said of a label is of that one, and what is said of a figure is of the one that stands by its labels.
        const moved = 'text' in wrote && !same(wrote, writes) ? { place: 'on' as const, was: said(wrote), now: said(writes) } : relabelled(before, sent, at);
        if (moved === undefined) return true;
        conflicts.push({ kind: 'note', sheet, at, what: 'note' in note ? 'note' : 'comment', ...moved });
        return false;
    }));
}

// The Conditional Formats (ADR-0896): the user's own stand first, as one added in the Rules Manager does, then the Board's but those
// the user took away. One the user changed is their own, and the Board's it was made from one they took away.
function mergedRules(was: Json, mine: Json, now: Json): Json {
    const key = 'conditionalFormats';
    const [wrote, held, writes] = [objects(was[key]), objects(mine[key]), objects(now[key])];
    const among = (rules: readonly Json[], rule: Json): boolean => rules.some(one => same(one, rule));
    const rules = same(wrote, writes) ? held
        : [...held.filter(rule => !among(wrote, rule)), ...writes.filter(rule => among(held, rule) || !among(wrote, rule))];
    return rules.length === 0 ? noParts : { [key]: rules };
}

// Each member but `except`: the Board's where it writes it otherwise than before, else the user's.
function others(was: Json, mine: Json, now: Json, except: readonly string[]): Json {
    const merged: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(mine), ...Object.keys(now)])) {
        if (except.includes(key)) continue;
        const value = same(was[key], now[key]) ? mine[key] : now[key];
        if (value !== undefined) merged[key] = value;
    }
    return merged;
}

// The formats or widths of runs of rows or columns, each stretch between two ends of a run merged as one. A width has its
// kind with it: the two are one part.
function mergedRuns(was: readonly Run[], mine: readonly Run[], now: readonly Run[]): readonly Run[] {
    const starts = [...new Set([...was, ...mine, ...now].flatMap(([first, last]) => [first, last + 1]))].toSorted((a, b) => a - b);
    return starts.slice(0, -1).flatMap((first, i): readonly Run[] => {
        const over = (runs: readonly Run[]): Json => runs.find(([from, to]) => from <= first && first <= to)?.[2] ?? noParts;
        const [w, u, n] = [over(was), over(mine), over(now)];
        const parts = 'width' in w || 'width' in u || 'width' in n ? (same(w, n) ? u : n) : others(w, u, n, []);
        return Object.keys(parts).length === 0 ? [] : [[first, elementAt(starts, i + 1) - 1, parts]];
    });
}

function runsOf(sheet: Json, key: string): readonly Run[] {
    return objects(sheet[key]).map(run => {
        const [first = '', last = ''] = String(run['at']).split(':');
        const parts = without(run, 'at');
        return key === 'rows' ? [Number(first), Number(last), parts] as const : [columnNumber(first), columnNumber(last), parts] as const;
    });
}

/** The cells of one Sheet by address, and what stands before each in its row and its column. */
class Cells {
    readonly #byAddress = new Map<string, Json>();
    readonly #rows = new Map<number, Map<number, Json>>();
    readonly #columns = new Map<number, Map<number, Json>>();

    constructor(sheet: Json) {
        for (const cell of cellsOf(sheet)) {
            this.#byAddress.set(String(cell['at']), cell);
            const content = contentOf(cell);
            if (Object.keys(content).length === 0) continue;
            const [row, column] = placeOf(cell);
            into(this.#rows, row).set(column, content);
            into(this.#columns, column).set(row, content);
        }
    }

    keys(): Iterable<string> {
        return this.#byAddress.keys();
    }

    at(address: string): Json {
        return this.#byAddress.get(address) ?? noParts;
    }

    /** What the cell at `address` stands beside, or under: the first cell of the filled run before it, and the nearest text. */
    labels(address: string, place: 'beside' | 'under'): readonly Json[] {
        const [row, column] = placeOf({ at: address });
        const [line, end] = place === 'beside' ? [this.#rows.get(row), column] : [this.#columns.get(column), row];
        if (line === undefined) return [noParts, noParts];
        const before = [...line].filter(([at]) => at < end).toSorted(([a], [b]) => b - a);
        let start = 0;
        while (start + 1 < before.length && elementAt(before, start)[0] - elementAt(before, start + 1)[0] === 1) start++;
        const text = before.find(([, content]) => 'text' in content);
        return [before[start]?.[1] ?? noParts, text?.[1] ?? noParts];
    }
}

// What a cell the Board writes as before has come to stand beside, or under, or undefined where that is as it was.
function relabelled(was: Cells, now: Cells, at: string): { readonly place: 'beside' | 'under'; readonly was: string; readonly now: string } | undefined {
    for (const place of ['beside', 'under'] as const) {
        const [before, after] = [was.labels(at, place), now.labels(at, place)];
        const i = before.findIndex((label, k) => !same(label, after[k]));
        if (i >= 0) return { place, was: said(elementAt(before, i)), now: said(elementAt(after, i)) };
    }
    return undefined;
}

function said(content: Json): string {
    const [value] = Object.values(content);
    return value === undefined ? 'nothing' : JSON.stringify(value);
}

function into(lines: Map<number, Map<number, Json>>, line: number): Map<number, Json> {
    const held = lines.get(line);
    if (held !== undefined) return held;
    const made = new Map<number, Json>();
    lines.set(line, made);
    return made;
}

function contentsOf(sheet: Json): readonly Json[] {
    return cellsOf(sheet).flatMap(cell => {
        const content = contentOf(cell);
        return Object.keys(content).length === 0 ? [] : [{ at: cell['at'], ...content }];
    });
}

function contentOf(cell: Json): Json {
    const key = contentKeys.find(k => k in cell);
    return key === undefined ? noParts : { [key]: cell[key] };
}

function inOrder(cells: readonly Json[]): readonly Json[] {
    return cells.map(cell => ({ cell, place: placeOf(cell) }))
        .toSorted((a, b) => (a.place[0] === b.place[0] ? a.place[1] - b.place[1] : a.place[0] - b.place[0])).map(({ cell }) => cell);
}

function placeOf(cell: Json): readonly [row: number, column: number] {
    const read = /^([A-Z]+)(\d+)$/u.exec(String(cell['at']));
    if (read === null) throw new Error('Internal: a cell of a Workbook Document says where it is.');
    return [Number(read[2]), columnNumber(String(read[1]))];
}

// Columns from 1, as Excel's letters count them.
function columnNumber(name: string): number {
    let column = 0;
    for (let i = 0; i < name.length; i++) column = column * 26 + name.charCodeAt(i) - 64;
    return column;
}

function columnName(column: number): string {
    let name = '';
    for (let left = column; left > 0; left = Math.floor((left - 1) / 26)) name = String.fromCharCode(65 + (left - 1) % 26) + name;
    return name;
}

// The Sheets by name, without regard to case, as a Workbook tells them apart.
function sheetsOf(workbook: Json): ReadonlyMap<string, Json> {
    return new Map(objects(workbook['sheets']).map(sheet => [nameOf(sheet).toUpperCase(), sheet]));
}

function nameOf(sheet: Json): string {
    return String(sheet['name']);
}

function cellsOf(sheet: Json): readonly Json[] {
    return objects(sheet['cells']);
}

// The cells with a note or a comment thread (ADR-0776).
function notesOf(sheet: Json): readonly Json[] {
    return objects(sheet['annotations']);
}

function withNotes(sheet: Json, annotations: readonly Json[]): Json {
    return annotations.length === 0 ? without(sheet, 'annotations') : { ...sheet, annotations };
}

function without(object: Json, key: string): Json {
    return Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
}

// Two values of a document say the same where their JSON does: one writer wrote both, its members in one order.
function same(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function parsed(document: WorkbookDocument): Json {
    const root: unknown = JSON.parse(document.toJson());
    if (!isObject(root)) throw new Error('Internal: a Workbook Document is a JSON object.');
    return root;
}

function objects(value: unknown): readonly Json[] {
    return Array.isArray(value) ? value.filter(isObject) : [];
}

function isObject(value: unknown): value is Json {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
