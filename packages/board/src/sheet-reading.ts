// The read_sheet tool (ADR-0805): the cells of a sheet the user is looking at, told to the AI by what they hold and what
// they come from, so that it says why a figure is what it is and does not guess. C#'s BoardSpec.ReadSheet, held to the
// same words by the shared cases.

import { BoardRefusedError, isJsonObject, jsonMember, JsonTextError, readJsonText, type JsonValue } from '@ex-grid/data';
import { CellRange, Workbook, type Sheet } from '@ex-grid/sheet-engine';
import type { DescribeDataTool } from './describe-data';
import type { BoundBoard } from './bound-board';
import type { BoundSheetView } from './bound-sheet';
import { members } from './json-members';
import { unreachable } from './must';
import { errorSource, nameOf, rangeName, readsOf, shown, usedIn, waits, type CellPlace } from './sheet-cells';
import { checksOf } from './sheet-checks';
import { sayChecks } from './sheet-said';
import { cellJson } from './sheet-workbook';
import { and, count, grouped, oneLine } from './words';

/** The tool an AI calls to read a sheet's cells: the counterpart of C#'s `BoardSpec.ReadSheetTool`. */
export const readSheetTool: DescribeDataTool = Object.freeze({
    name: 'read_sheet',
    description: 'Reads cells of a sheet a Board shows, as they stand now with what the user has typed and what a selection narrows. One cell is told with '
        + 'where it comes from: its formula, the cells and inputs that reads, and what those read in turn; several, or a whole sheet, cell by cell. The answer names what the user '
        + 'changed, and what looks wrong, such as a total that leaves out a row or a number typed over a formula. Call it before you say why a cell shows what it shows, or '
        + 'whether a sheet is right: never answer from the call you drew it with. It changes nothing; to correct a cell, send the Board again with draw_board.',
    inputSchema: String.raw`{
  "type": "object",
  "required": ["cells"],
  "additionalProperties": false,
  "properties": {
    "cells": { "type": "string", "description": "The view's id and the cells: 'plan!D3', 'plan!A1:E8', 'plan!Costs!D3' where it holds several Sheets, or 'plan' for all of it." }
  }
}`,
});

/** What read_sheet answers the AI: the counterpart of C#'s `SheetReadingAnswer`. */
export interface SheetReadingAnswer {
    /** Whether the cells were read. */
    readonly accepted: boolean;
    /** The cells said in words; or the refusal, one sentence naming the path and the reason. */
    readonly text: string;
}

/** How many cells an answer tells, whether asked for or read by the one asked for. */
const cellsTold = 120;
/** How many cells a range a Formula reads is told cell by cell up to. */
const rangeTold = 12;
/** How many characters of what a cell holds are told, but for the one cell asked for. */
const longest = 200;

/**
 * Reads the tool's input, `{"cells": "plan!D3"}`, and answers with those cells of `bound`, the Board the user is looking
 * at: bound with the Diff they have made since, so that what they typed is in it. The counterpart of C#'s
 * `BoardSpec.ReadSheet`.
 */
export function answerReadSheet(json: string, bound: BoundBoard): SheetReadingAnswer {
    try {
        let root: JsonValue;
        try {
            root = readJsonText(json);
        } catch (error) {
            if (!(error instanceof JsonTextError)) throw error;
            throw new BoardRefusedError('', `The call is not JSON: ${error.message}`, { cause: error });
        }
        if (!isJsonObject(root)) throw new BoardRefusedError('', "The call is a JSON object of 'cells'.");
        members(root, ['cells'], '', 'The call');
        const text = jsonMember(root, 'cells');
        if (typeof text !== 'string' || text === '') throw new BoardRefusedError('cells', "The call names a sheet's cells, a string, in 'cells', such as 'plan!D3'.");
        return { accepted: true, text: read(text, bound) };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0805: a call that names no cells there are is the tool's answer, said to the AI; anything else is rethrown
        if (!(error instanceof BoardRefusedError)) throw error;
        return { accepted: false, text: error.path === '' ? error.message : `${error.path}: ${error.message}` };
    }
}

function read(text: string, bound: BoundBoard): string {
    const { view, sheets, range } = asked(text, bound);
    const workbook = view.computed();
    const one = range !== undefined && range.first.equals(range.last) ? sheets[0] : undefined;
    const [head, lines, places] = one === undefined || range === undefined ? listed(text, view, sheets, range) : traced(text, view, { sheet: one, address: range.first });
    const told = new Set(places.map(place => nameOf(workbook, place)));
    const checks = checksOf(view).filter(({ place }) => told.has(nameOf(workbook, place)));
    const moved = view.change?.moved === true ? '\nThe user has moved cells of this sheet, so which of them they typed is not told.' : '';
    return `${head}${lines.map(line => `\n- ${line}`).join('')}${moved}${checks.length === 0 ? '' : `\n${sayChecks(checks)}`}`;
}

interface Asked {
    readonly view: BoundSheetView;
    readonly sheets: readonly Sheet[];
    readonly range: CellRange | undefined;
}

// `plan`, `plan!D3`, `plan!A1:E8`, `plan!Costs` or `plan!Costs!D3`, against the Sheets there are now, the user's own among them.
function asked(text: string, bound: BoundBoard): Asked {
    const named = bound.views.filter(one => text === one.view.id || text.startsWith(`${one.view.id}!`)).toSorted((a, b) => b.view.id.length - a.view.id.length)[0];
    if (named === undefined) {
        const ids = bound.views.filter(one => one.kind === 'sheet').map(one => `'${one.view.id}'`);
        throw new BoardRefusedError('cells', `The Board has no view '${text}': ${ids.length === 0 ? 'none of its views is a sheet' : `its sheets are ${and(ids)}`}.`);
    }
    const { id } = named.view;
    if (named.kind !== 'sheet') throw new BoardRefusedError('cells', `View '${id}' is not a sheet, so it has no cells to read.`);
    const { sheets } = named.computed();
    if (text === id) return { view: named, sheets, range: undefined };
    const rest = text.slice(id.length + 1);
    const whole = sheets.find(sheet => sheet.name.toUpperCase() === rest.toUpperCase());
    if (whole !== undefined) return { view: named, sheets: [whole], range: undefined };
    const at = rest.lastIndexOf('!');
    const names = and(sheets.map(sheet => `'${sheet.name}'`));
    const [first] = sheets;
    const sheet = at < 0 ? first : sheets.find(one => one.name.toUpperCase() === rest.slice(0, at).toUpperCase());
    if (sheet === undefined || first === undefined) throw new BoardRefusedError('cells', `View '${id}' has no Sheet '${rest.slice(0, at)}': its Sheets are ${names}.`);
    if (at < 0 && sheets.length > 1) throw new BoardRefusedError('cells', `View '${id}' holds the Sheets ${names}: name the cells' own, as '${id}!${first.name}!${rest}'.`);
    const range = CellRange.tryParse(rest.slice(at + 1));
    if (range === undefined) throw new BoardRefusedError('cells', `'${rest.slice(at + 1)}' is not a cell or a range of cells.`);
    return { view: named, sheets: [sheet], range };
}

type Told = readonly [head: string, lines: readonly string[], places: readonly CellPlace[]];

// Several cells: each in use, in the order they are read.
function listed(text: string, view: BoundSheetView, sheets: readonly Sheet[], range: CellRange | undefined): Told {
    const places = sheets.flatMap(sheet => usedIn(sheet, range).map(address => ({ sheet, address })));
    if (places.length === 0) return [`${text} is empty.`, [], []];
    const cells = places.slice(0, cellsTold);
    const say = sayer(view);
    const more = places.length - cells.length;
    return [`${text}, ${count(places.length, 'cell')} in use:`,
        [...cells.map(place => say(place, longest)), ...(more > 0 ? [`and ${grouped(more)} more: name fewer cells to read them`] : [])], cells];
}

// One cell, then what its Formula reads, then what that reads, the nearest first.
function traced(text: string, view: BoundSheetView, start: CellPlace): Told {
    const workbook = view.computed();
    const say = sayer(view);
    const spilled = start.sheet.spilledFrom(start.address);
    const lines: string[] = [];
    const places: CellPlace[] = [start];
    const seen = new Set([nameOf(workbook, start)]);
    const once = (key: string, line: () => string) => {
        if (seen.has(key)) return;
        seen.add(key);
        lines.push(line());
    };
    const add = (place: CellPlace) => {
        const key = nameOf(workbook, place);
        if (seen.has(key)) return;
        seen.add(key);
        places.push(place);
    };
    if (spilled !== undefined) add({ sheet: start.sheet, address: spilled });
    lines.push(say(start, Number.POSITIVE_INFINITY));
    let more = false;
    // `places` grows as it is read: each cell is said, then what it reads is put after what is there.
    for (let i = 0; i < places.length; i++) {
        const place = places[i];
        if (place === undefined) break;
        if (lines.length >= cellsTold) {
            more = true;
            places.length = i;
            break;
        }
        if (i > 0) lines.push(say(place, longest));
        for (const one of readsOf(workbook, place)) {
            switch (one.kind) {
                case 'cells': {
                    const { sheet, range } = one;
                    if (range.cellCount <= rangeTold) for (const address of range.cells()) add({ sheet, address });
                    else once(rangeName(workbook, sheet, range), () => `${rangeName(workbook, sheet, range)} holds ${contents(sheet, range)}`);
                    break;
                }
                case 'column': once(one.text.toUpperCase(), () => `${one.text} is ${count(rowsOf(view, one.table), 'row')}${view.isNarrowed ? ', those a selection on the Board lets through' : ''}`); break;
                case 'span': once(one.text, () => `${one.text} is a span of Sheets`); break;
                default: unreachable(one);
            }
        }
    }
    // An error is said with where it began, which may lie past the cells told.
    const source = nameOf(workbook, errorSource(workbook, start));
    const isError = start.sheet.getValue(start.address)?.isError === true && !waits(start);
    if (isError && source !== nameOf(workbook, start)) lines.push(`the error began in ${source}`);
    if (more) lines.push('and more cells before these: read one of them for its own');
    return [`${text}${places.length === 1 && lines.length === 1 ? '' : ' and what it comes from'}:`, lines, places];
}

function rowsOf(view: BoundSheetView, table: string): number {
    const found = [...view.tables].find(([name]) => name.toUpperCase() === table.toUpperCase());
    return found === undefined ? 0 : found[1].length;
}

function contents(sheet: Sheet, range: CellRange): string {
    const kinds = new Map<string, number>();
    for (const address of usedIn(sheet, range)) {
        const value = sheet.getValue(address);
        if (value !== undefined) kinds.set(value.kind, (kinds.get(value.kind) ?? 0) + 1); // oxlint-disable-line ex-grid/no-stand-in-default -- a kind not met before has been counted no times
    }
    const parts = (['number', 'text', 'boolean', 'error'] as const).flatMap(kind => {
        const many = kinds.get(kind);
        return many === undefined ? [] : [count(many, kind)];
    });
    return parts.length === 0 ? 'nothing' : and(parts);
}

function cut(text: string, length: number): string {
    return text.length > length ? `${text.slice(0, length)}...` : text;
}

// How a cell is said: what it holds, what it shows where that differs, and what the Board wrote where the user set it.
function sayer(view: BoundSheetView): (place: CellPlace, length: number) => string {
    const workbook = view.computed();
    const { change } = view;
    const written = change === undefined || change.moved ? undefined : Workbook.open(change.written);
    return (place, length) => {
        const { sheet, address } = place;
        const entry = sheet.getEntry(address);
        let text = nameOf(workbook, place);
        const spilled = entry === undefined ? sheet.spilledFrom(address) : undefined;
        if (entry?.formula !== undefined) text += ` ${cut(oneLine(entry.formula), length)}${waits(place) ? ' ' : ' is '}${shown(place)}`;
        else if (spilled !== undefined) text += `, filled by ${nameOf(workbook, { sheet, address: spilled })}, is ${shown(place)}`;
        else if (entry === undefined) text += ' is empty';
        else {
            const holds = cellJson(sheet, address);
            const shows = shown(place);
            text += ` ${cut(holds, length)}`;
            if (entry.constant?.kind === 'number' && shows !== holds) text += `, shown as ${shows}`;
        }
        if (written === undefined) return text;
        const before = written.find(sheet.name);
        const was = before?.getEntry(address);
        if (entry === undefined ? was === undefined : entry.equals(was)) return text;
        return `${text}, set by the user${before === undefined || was === undefined ? '' : ` where the Board wrote ${cut(cellJson(before, address), longest)}`}`;
    };
}
