// A Sheet's `highlight` (ADR-0896 section 3): each entry a Conditional Format, judged by the engine and changed by the user as any
// other is. C#'s SheetHighlighting, held to the same words by the shared cases.

import { BoardRefusedError, isJsonArray, isJsonObject, jsonMember, type JsonValue } from '@ex-grid/data';
import {
    CellColour, CellFill, ConditionalFormat, ConditionalLook, DataBar, formulaReferences, SheetEdit, type CellRange, type Entry, type FormatCondition, type Sheet, type Workbook,
} from '@ex-grid/sheet-engine';
import type { BoundSheetView } from './bound-sheet';
import { barColours, lookNamed, lookPaint, painted, paintNamed, scales, type GridLook, type GridPaint } from './grid-highlight';
import { members } from './json-members';
import { defined } from './must';
import { rangeName, usedIn, waits } from './sheet-cells';
import { count, grouped, told } from './words';

/** One entry of a Sheet's `highlight` (ADR-0896): a look on the cells its Formula holds on, or a paint of every number of its range. */
export interface SheetSpecHighlight {
    /** The look, or undefined for a paint. */
    readonly look: GridLook | undefined;
    /** The paint, or undefined for a look. */
    readonly paint: GridPaint | undefined;
    /** The Formula a look falls by, written for the first cell of its range; undefined for a paint. */
    readonly when: string | undefined;
    /** What it is in the Sheet: a Conditional Format over its range. */
    readonly rule: ConditionalFormat;
}

/** How what an entry names is read, refused under the path given: as a format's range and a cell's Formula are. */
interface Readers {
    readonly rangeOf: (text: string, path: string) => CellRange;
    readonly formulaOf: (text: string, path: string) => Entry;
}

const keys = ['range', 'when', 'look', 'paint'];

/** The entries of `list`, a Sheet's `highlight` standing at `path`; none where it writes none. */
export function readSheetHighlight(list: JsonValue | undefined, sheet: string, path: string, readers: Readers): readonly SheetSpecHighlight[] {
    if (list === undefined) return Object.freeze([]);
    if (!isJsonArray(list)) throw new BoardRefusedError(path, "A Sheet lists what it highlights in 'highlight', the first look that holds deciding.");
    return Object.freeze(list.map((entry, i) => readEntry(entry, sheet, `${path}[${i}]`, readers)));
}

function readEntry(entry: JsonValue, sheet: string, path: string, { rangeOf, formulaOf }: Readers): SheetSpecHighlight {
    if (!isJsonObject(entry)) throw new BoardRefusedError(path, "An entry of 'highlight' is an object.");
    members(entry, keys, path, "An entry of a Sheet's 'highlight'");
    const written = jsonMember(entry, 'range');
    if (typeof written !== 'string') throw new BoardRefusedError(`${path}.range`, "A highlight names its cells in 'range', such as D2:D9.");
    const range = rangeOf(written, `${path}.range`);
    const [look, paint, when] = [jsonMember(entry, 'look'), jsonMember(entry, 'paint'), jsonMember(entry, 'when')];
    if ((look === undefined) === (paint === undefined)) {
        throw new BoardRefusedError(path, "An entry of 'highlight' has a 'look', for the cells its 'when' holds on, or a 'paint', of every number of its range.");
    }
    if (paint !== undefined) {
        const named = paintNamed(paint, path);
        if (when !== undefined) throw new BoardRefusedError(`${path}.when`, "A paint shows every number against the others, so it takes no 'when'; a 'look' does.");
        return Object.freeze({ look: undefined, paint: named, when: undefined, rule: ConditionalFormat.of([range], paintCondition(named)) });
    }
    const named = lookNamed(look, path, 'cell');
    if (typeof when !== 'string' || !when.startsWith('=')) {
        throw new BoardRefusedError(`${path}.when`, `A look says which cells it falls on in 'when', a Formula written for the range's first cell, such as "=${range.first.toString()}<0".`);
    }
    const formula = defined(formulaOf(when, `${path}.when`).formula, 'a Formula');
    const read = formulaReferences(formula, sheet).find(({ linkedColumn }) => linkedColumn !== undefined)?.linkedColumn;
    if (read !== undefined) throw new BoardRefusedError(`${path}.when`, `The Formula ${formula} reads input '${read.table}', which a highlight cannot; write that in a cell and read the cell.`);
    const { fontColour, fill } = lookPaint[named];
    return Object.freeze({
        look: named, paint: undefined, when: formula,
        rule: ConditionalFormat.of([range], { kind: 'formula', formula }, { look: new ConditionalLook({ fontColour: CellColour.fromRgb(fontColour), fill: CellFill.solid(CellColour.fromRgb(fill)) }) }),
    });
}

function paintCondition(paint: GridPaint): FormatCondition {
    if (paint === 'bar') {
        const { above, below, axis } = barColours;
        return { kind: 'dataBar', bar: new DataBar({ colour: CellColour.fromRgb(above), negativeColour: CellColour.fromRgb(below), axisColour: CellColour.fromRgb(axis) }) };
    }
    const colours = scales[paint].map(colour => CellColour.fromRgb(colour));
    const [first, last] = [defined(colours[0], 'the lowest number\'s colour'), defined(colours.at(-1), 'the highest number\'s colour')];
    const middle = colours.length === 3 ? colours[1] : undefined;
    return { kind: 'colourScale', points: [{ at: 'min', colour: first }, ...(middle === undefined ? [] : [{ at: 'percentile' as const, value: 50, colour: middle }]), { at: 'max', colour: last }] };
}

/** The Conditional Formats of `highlight`, in their precedence: the looks first, since a look stands over the ground a paint gives. */
export function highlightRules(highlight: readonly SheetSpecHighlight[]): readonly ConditionalFormat[] {
    return [...highlight.filter(entry => entry.look !== undefined), ...highlight.filter(entry => entry.look === undefined)].map(entry => entry.rule);
}

/** What the Board's highlights of `view` do, in words, each look with how many cells it falls on now; one the user has changed since
 * is theirs, and not told. Empty where there is none. */
export function saySheetHighlight(view: BoundSheetView): string {
    const shown = view.computed();
    const entries = view.view.sheet.sheets.flatMap(({ name, highlight }) => {
        const sheet = shown.find(name);
        return sheet === undefined ? [] : highlight.filter(({ rule }) => sheet.conditionalFormats.some(one => one.equals(rule))).map(entry => ({ sheet, entry }));
    });
    if (entries.length === 0) return '';
    // Each rule is asked alone, of a Workbook of its own.
    const judged = entries.some(({ entry }) => entry.look !== undefined) ? view.toWorkbook() : undefined;
    return ` Highlighted: ${told(entries, ({ sheet, entry }) => {
        const range = rangeName(shown, sheet, defined(entry.rule.ranges[0], 'the range'));
        if (entry.paint !== undefined) return `${range} ${painted[entry.paint]}`;
        const when = defined(entry.when, 'a look\'s Formula');
        return `${range} marked ${String(entry.look)} where ${when}${held(defined(judged, 'a Workbook to judge in'), sheet.name, entry.rule, when)}`;
    })}.`;
}

/** How many cells of a range that ends are asked for a look on an empty one. */
const cellsAsked = 100_000;

// A look on no cell, one on nearly all and one on empty cells is how a Formula written the wrong way round, or for another cell, is seen.
function held(workbook: Workbook, name: string, rule: ConditionalFormat, when: string): string {
    const sheet: Sheet = defined(workbook.find(name), `Sheet '${name}'`);
    const range = defined(rule.ranges[0], 'the range');
    const used = usedIn(sheet, range);
    // What waits for the day is judged on the screen.
    if (/\b(?:TODAY|NOW)\(/iu.test(when) || used.some(address => waits({ sheet, address }))) return '';
    workbook.do(name, SheetEdit.setConditionalFormats([rule]));
    const marked = used.filter(address => !sheet.getLook(address).isEmpty).length;
    const filled = new Set(used.map(String));
    let empty = 0;
    if (!range.isWholeColumns && !range.isWholeRows && range.cellCount <= cellsAsked) {
        for (const address of range.cells()) if (!filled.has(address.toString()) && !sheet.getLook(address).isEmpty) empty++;
    }
    const cells = marked === 0 ? `none of ${count(used.length, 'cell')}` : `${grouped(marked)} of ${count(used.length, 'cell')}`;
    return ` (${cells}${empty === 0 ? '' : `, and ${count(empty, 'empty one')}`})`;
}
