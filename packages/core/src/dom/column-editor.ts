// How a column says its cells are written (ADR-0850): a list of choices, a number, a date, or a checkbox. The Cell Editor
// stays one text field (ADR-0010) and a commit still leaves as text; what the declaration adds is the list under the
// field, what the field opens holding, what a commit is judged by before the Consumer's verdict, and the value the
// text reads as, handed over with the Edit Intent so the Consumer parses nothing.

import { displayText } from '../cells/display-text';
import { filledWords } from '../chrome/filled-words';
import { columnEditorLabelIds } from '../chrome/column-editor-words';
import { operandText, readOperand, refusalText, type TemporalLike } from '../chrome/operand-reading';
import type { GridCulture } from '../chrome/grid-culture';
import { isThenable } from '../thenable';
import { elementAt } from '../must';
import type { ColumnType, DateType, QueryColumn } from '../query/columns';
import { isoDay, type IsoDay } from '../query/dates';
import { dayNamed, dayText } from './day-calendar';
import { decimalAdd, decimalCompare, decimalOf, decimalText, type ExactDecimal } from '../summary/exact-decimal';

/**
 * A list to choose from (ADR-0850): an edit opens with the choices listed under it, narrowed by what is typed, and a
 * commit writes the choice the list marks. For a Text or a Number column.
 */
export interface ChoiceEditor<Row> {
    /** Says the editor is a list of choices. */
    readonly kind: 'choice';
    /** The choices, as the texts the cell shows, in the order to list them: the same for every row, or answered for the
     * row the edit opens on, now or later. While an answer is on its way the edit is open with no list, and a commit
     * waits for it. */
    readonly choices: readonly string[] | ((row: Row) => readonly string[] | PromiseLike<readonly string[]>);
    /** Whether a text that is none of the choices may be written; `false` unless given. Where it may, the list marks
     * nothing until ↑ or ↓ marks it, so what was typed is what is written. */
    readonly allowOther?: boolean;
}

/**
 * A number (ADR-0850): the text is read in the grid's culture, and one that is no number, or lies outside the bounds,
 * is held in the editor with the reason. For a Number column.
 */
export interface NumberEditor {
    /** Says the editor is a number's. */
    readonly kind: 'number';
    /** The smallest number a commit may write; none unless given. */
    readonly min?: number;
    /** The largest number a commit may write; none unless given. */
    readonly max?: number;
    /** What ↑ adds and ↓ takes away in Edit mode (F2, a double click); neither does anything unless given. In Enter
     * mode the two commit and move, as they do in every cell. */
    readonly step?: number;
}

/**
 * A date (ADR-0851): an edit opens with a calendar under it, from which a press or Alt+↓ and the arrows choose a day, and
 * a date may be typed as ever, in ISO's form or in the culture's numeric order. For a Date column of days or of dates
 * and times; a time the cell holds is kept as another day is chosen.
 */
export interface DateEditor {
    /** Says the editor is a date's. */
    readonly kind: 'date';
    /** The first day a commit may write, as `yyyy-MM-dd`; none unless given. */
    readonly min?: string;
    /** The last day a commit may write, as `yyyy-MM-dd`; none unless given. */
    readonly max?: string;
}

/**
 * A checkbox (ADR-0850): each cell paints one in place of `true` and `false`, and a press on it, or Space, writes the
 * opposite, with no editor opened. A Blank is painted as neither, and becomes `true`. For a Boolean column.
 */
export interface CheckboxEditor {
    /** Says the cells are checkboxes. */
    readonly kind: 'checkbox';
}

/** How an Editable column's cells are written (ADR-0850): a list of choices, a number, a date or a checkbox. */
export type ColumnEditor<Row> = ChoiceEditor<Row> | NumberEditor | DateEditor | CheckboxEditor;

const typesOf: Readonly<Record<ColumnEditor<unknown>['kind'], readonly ColumnType[]>> = Object.freeze({
    choice: ['text', 'number'], number: ['number'], date: ['date'], checkbox: ['boolean'],
});

/** A column's editor, checked as an untyped caller may hand it (CONVENTIONS.md); none where it declares none. */
export function checkedColumnEditor<Row>(column: { readonly name: string; readonly type: ColumnType; readonly dateType?: DateType; readonly editor?: ColumnEditor<Row> }, editable: boolean): ColumnEditor<Row> | undefined {
    const { name, type } = column;
    const given: unknown = column.editor;
    if (given === undefined) return undefined;
    const kind: unknown = typeof given === 'object' && given !== null ? Reflect.get(given, 'kind') : undefined;
    if (kind !== 'choice' && kind !== 'number' && kind !== 'date' && kind !== 'checkbox') {
        throw new TypeError(`Column '${name}': an editor is { kind: 'choice' | 'number' | 'date' | 'checkbox' } (ADR-0850).`);
    }
    if (!editable) throw new TypeError(`Column '${name}' declares an editor and is not editable: no cell of it takes a write (ADR-0850).`);
    if (!typesOf[kind].includes(type)) {
        throw new TypeError(`Column '${name}' is a ${type} column: a ${kind} editor writes a ${typesOf[kind].join(' or a ')} column (ADR-0850).`);
    }
    const { choices, allowOther, min, max, step }: {
        readonly choices?: unknown; readonly allowOther?: unknown; readonly min?: unknown; readonly max?: unknown; readonly step?: unknown;
    } = given as object; // oxlint-disable-line typescript/no-unsafe-type-assertion -- an object, by the kind read off it
    if (kind === 'choice') {
        if (typeof choices !== 'function') checkedChoices(choices, name);
        if (allowOther !== undefined && typeof allowOther !== 'boolean') throw new TypeError(`Column '${name}': allowOther is true or false (ADR-0850).`);
    }
    if (kind === 'date') {
        // An instant's day depends on the zone it is read in, which a calendar would have to guess.
        if (column.dateType === 'dateTimeOffset') throw new TypeError(`Column '${name}' holds instants: a date editor writes days, or dates and times (ADR-0851).`);
        for (const [what, bound] of Object.entries({ min, max })) {
            if (bound !== undefined && (typeof bound !== 'string' || dayNamed(bound) === undefined)) throw new RangeError(`Column '${name}': an editor's ${what} is a day as 'yyyy-MM-dd' (ADR-0851).`);
        }
        if (typeof min === 'string' && typeof max === 'string' && min > max) throw new RangeError(`Column '${name}': an editor's min, ${min}, is after its max, ${max} (ADR-0851).`);
    }
    if (kind === 'number') {
        for (const [what, bound] of Object.entries({ min, max, step })) {
            if (bound !== undefined && (typeof bound !== 'number' || !Number.isFinite(bound) || (what === 'step' && bound <= 0))) {
                throw new RangeError(`Column '${name}': an editor's ${what} is a finite number${what === 'step' ? ' above zero' : ''} (ADR-0850).`);
            }
        }
        if (typeof min === 'number' && typeof max === 'number' && min > max) throw new RangeError(`Column '${name}': an editor's min, ${min}, is above its max, ${max} (ADR-0850).`);
    }
    return column.editor;
}

/** A list of choices, checked where it arrives, and frozen: texts, none empty, none twice. */
export function checkedChoices(given: unknown, column: string): readonly string[] {
    if (!Array.isArray(given)) throw new TypeError(`Column '${column}': its choices are an array of texts (ADR-0850).`);
    const seen = new Set<string>();
    for (const choice of given as readonly unknown[]) {
        if (typeof choice !== 'string' || choice === '') throw new TypeError(`Column '${column}': a choice is a text that is not empty: a Blank is written by clearing the cell (ADR-0850).`);
        if (seen.has(choice)) throw new TypeError(`Column '${column}': '${choice}' is among its choices twice (ADR-0850).`);
        seen.add(choice);
    }
    return Object.freeze([...seen]);
}

/** The choices of a row, checked: at once, or as the promise the Consumer answered with, whose answer the caller checks. */
export function choicesOf<Row>(editor: ChoiceEditor<Row>, row: Row, column: string): readonly string[] | PromiseLike<unknown> {
    const given = typeof editor.choices === 'function' ? editor.choices(row) : editor.choices;
    return isThenable(given) ? given : checkedChoices(given, column);
}

/** The most choices the list under the editor holds at once: past it, the list says how many there are and typing narrows it. */
export const mostChoicesListed = 200;

/** The choices a text narrows the list to: those that begin with it, then those that hold it, each in the order declared,
 * told apart from it by no letter's case. An empty text narrows nothing. */
export function choicesFor(choices: readonly string[], text: string): readonly string[] {
    const typed = folded(text);
    if (typed === '') return choices;
    const begin: string[] = [];
    const hold: string[] = [];
    for (const choice of choices) {
        const at = folded(choice).indexOf(typed);
        if (at === 0) begin.push(choice);
        else if (at > 0) hold.push(choice);
    }
    return [...begin, ...hold];
}

/** The choice a text names: itself, else the one choice that differs from it by letters' case alone. */
export function choiceNamed(choices: readonly string[], text: string): string | undefined {
    if (choices.includes(text)) return text;
    const alike = choices.filter(choice => folded(choice) === folded(text));
    return alike.length === 1 ? elementAt(alike, 0) : undefined;
}

function folded(text: string): string {
    return text.trim().toLowerCase();
}

/** What a commit's text reads as in a column that declares its editor: the value, or the sentence that refuses it. */
export type EntryReading =
    | { readonly kind: 'read'; readonly value: unknown }
    | { readonly kind: 'refused'; readonly message: string };

/** What reading an entry needs of the grid. */
export interface EntryContext {
    readonly culture: GridCulture;
    readonly temporal: TemporalLike | undefined;
    readonly words: (id: string) => string;
    /** The row's choices, for a list of them. */
    readonly choices: readonly string[] | undefined;
}

/**
 * Reads what a commit writes into a column that declares its editor (ADR-0850). An empty text is a Blank, `null`, which
 * no editor refuses: whether a cell may be Blank is the Consumer's to judge.
 */
export function readEntry<Row>(editor: ColumnEditor<Row>, column: Pick<QueryColumn<Row>, 'type' | 'dateType'>, text: string, context: EntryContext): EntryReading {
    const { culture, temporal, words } = context;
    const blank = text.trim() === '';
    if (blank) return { kind: 'read', value: null };
    if (editor.kind === 'choice') {
        if (editor.allowOther !== true && context.choices?.includes(text) !== true) {
            return { kind: 'refused', message: filledWords(words(columnEditorLabelIds.notAChoice), { text }) };
        }
        // A choice of a Number column is the Consumer's text for a number, which reads as one only where it is written as one.
        if (column.type === 'text') return { kind: 'read', value: text };
        const number = readOperand('number', text, culture);
        return { kind: 'read', value: number.refusal === 'none' ? number.value : text };
    }
    const reading = readOperand(column.type, text, culture, column.dateType, temporal);
    const refusal = refusalText(reading, text, culture, words);
    if (refusal !== undefined) return { kind: 'refused', message: refusal };
    if (editor.kind === 'number' && (typeof reading.value === 'number' || typeof reading.value === 'bigint')) {
        const { min, max } = editor;
        if (min !== undefined && reading.value < min) return { kind: 'refused', message: filledWords(words(columnEditorLabelIds.belowMin), { text, min: operandText(min, culture) }) };
        if (max !== undefined && reading.value > max) return { kind: 'refused', message: filledWords(words(columnEditorLabelIds.aboveMax), { text, max: operandText(max, culture) }) };
    }
    if (editor.kind === 'date' && typeof reading.value === 'object' && reading.value !== null) {
        const { min, max } = editor;
        const read = isoDay(reading.value);
        const day = read === undefined ? undefined : dayText(read);
        if (min !== undefined && day !== undefined && day < min) return { kind: 'refused', message: filledWords(words(columnEditorLabelIds.beforeMin), { text, min }) };
        if (max !== undefined && day !== undefined && day > max) return { kind: 'refused', message: filledWords(words(columnEditorLabelIds.afterMax), { text, max }) };
    }
    return { kind: 'read', value: reading.value };
}

/** The day a date editor's text reads as, whatever its bounds; `undefined` where it reads as none. */
export function dayOfEntry(column: { readonly dateType?: DateType }, text: string, context: EntryContext): IsoDay | undefined {
    const { value } = readOperand('date', text, context.culture, column.dateType, context.temporal);
    return typeof value === 'object' && value !== null ? isoDay(value) : undefined;
}

/** The text a date's editor holds once `day` is chosen over `text`: the day, with the time `text` read as, where it did. */
export function entryOfDay(column: { readonly dateType?: DateType }, text: string, day: IsoDay, context: EntryContext): string {
    const { value } = readOperand('date', text, context.culture, column.dateType, context.temporal);
    const entry = dateEntry(value, context.culture);
    return entry === undefined ? dayText(day) : `${dayText(day)}${entry.slice('yyyy-MM-dd'.length)}`;
}

const midnight = / 00:00:00$/u;

// A date as its editor holds it: ISO's form, and a midnight, which a day typed alone reads as, not written.
function dateEntry(value: unknown, culture: GridCulture): string | undefined {
    const tag = Object.prototype.toString.call(value);
    return tag === '[object Temporal.PlainDate]' || tag === '[object Temporal.PlainDateTime]' ? operandText(value, culture).replace(midnight, '') : undefined;
}

/** The text an edit opens on in a column that declares its editor: a number whole or a date in ISO's form, which {@link readEntry} reads
 * back, whatever the cell's format shows; `undefined` for the text any other cell opens on. */
export function openingEntry<Row>(editor: ColumnEditor<Row>, value: unknown, culture: GridCulture): string | undefined {
    if (editor.kind === 'number' && ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'bigint')) return operandText(value, culture);
    if (editor.kind === 'date') return dateEntry(value, culture);
    if (editor.kind === 'checkbox') return displayText(value);
    return undefined;
}

/**
 * The text ↑ (`up`) or ↓ writes over `text` in a number's editor with a step (ADR-0850): the number stepped exactly, in
 * decimal, and held within the bounds; an empty text steps from zero. `undefined` where there is no step, or the text
 * reads as no number: the key then does nothing rather than replace what was typed.
 */
export function steppedText<Row>(editor: ColumnEditor<Row>, text: string, up: boolean, culture: GridCulture): string | undefined {
    if (editor.kind !== 'number' || editor.step === undefined) return undefined;
    const reading = readOperand('number', text, culture);
    if (reading.refusal !== 'none') return undefined;
    const { value } = reading;
    const from = decimalOf(typeof value === 'number' || typeof value === 'bigint' ? value : 0);
    const step = decimalOf(editor.step);
    if (from === undefined || step === undefined) return undefined;
    let to: ExactDecimal | undefined = decimalAdd(from, up ? step : { mantissa: -step.mantissa, scale: step.scale });
    if (to === undefined) return undefined;
    const min = editor.min === undefined ? undefined : decimalOf(editor.min);
    const max = editor.max === undefined ? undefined : decimalOf(editor.max);
    if (min !== undefined && decimalCompare(to, min) < 0) to = min;
    if (max !== undefined && decimalCompare(to, max) > 0) to = max;
    const plain = decimalText(to);
    const negative = plain.startsWith('-');
    const digits = (negative ? plain.slice(1) : plain).replace('.', culture.decimal);
    return negative ? `${culture.negativeSign}${digits}` : digits;
}
