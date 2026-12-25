// The functions that take a text apart (C#'s Functions.Splitting.cs; ADR-0842): TEXTSPLIT, TEXTBEFORE and TEXTAFTER,
// by delimiters, and REGEXTEST, REGEXEXTRACT and REGEXREPLACE, by a regular expression.
import { elementAt } from '../../must';
import { Value } from '../../value';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { foldsKnown, RegularExpression, RegularExpressionRefused } from '../regular-expression';
import { ValueArray } from '../value-array';
import { arrayArgument } from './arrays';
import { booleanResult, numberArgument, textArgument } from './shared';
import { textLimit } from './text';
import { flagOr } from './whole-numbers';

/** An option of 0 or 1; another number is refused. */
function choice(call: FunctionCall, index: number): boolean | Operand {
    if (!call.has(index)) return false;
    const number = numberArgument(call, index);
    if (number instanceof Operand) return number;
    return number === 0 || number === 1 ? number === 1 : call.evaluator.refuse();
}

function upperAscii(text: string): string {
    return text.replaceAll(/[a-z]/g, letter => letter.toUpperCase());
}

/** The delimiters an argument gives, one or an array of them. */
function delimiters(call: FunctionCall, index: number): readonly string[] | Operand {
    const array = arrayArgument(call, index);
    if (array instanceof Operand) return array;
    const texts: string[] = [];
    for (const value of array.all()) {
        if (value?.isError === true) return Operand.of(value);
        const text = call.evaluator.toText(value);
        texts.push(text);
    }
    return texts;
}

type Hit = readonly [at: number, length: number];

/**
 * Where delimiters stand in a text, one after another from its start. Refused, as `undefined`: two that begin
 * at one place, unless the first given is the longest; and, `fromEnd`, any that would stand elsewhere were they looked
 * for from the end.
 */
function hitsOf(text: string, wanted: readonly string[], fromEnd: boolean): readonly Hit[] | undefined {
    const hits: Hit[] = [];
    for (let at = 0; at < text.length;) {
        const found = wanted.filter(d => text.startsWith(d, at));
        const [first] = found;
        if (first === undefined) {
            at++;
            continue;
        }
        if (found.some(d => d.length > first.length)) return undefined;
        hits.push([at, first.length]);
        const end = at + first.length;
        const inside = fromEnd ? first.length - 1 : 0;
        for (let i = at + 1; i <= at + inside; i++) {
            if (wanted.some(d => text.startsWith(d, i) && i + d.length > end)) return undefined;
        }
        at = end;
    }
    return hits;
}

/** Both texts as they are compared: in upper case without regard to case, `undefined` where that has no one answer. */
function compared(text: string, wanted: readonly string[], ignoreCase: boolean): { readonly text: string; readonly wanted: readonly string[] } | undefined {
    if (!ignoreCase) return { text, wanted };
    return foldsKnown(text) && wanted.every(foldsKnown) ? { text: upperAscii(text), wanted: wanted.map(upperAscii) } : undefined;
}

/** TEXTBEFORE: the text before a delimiter's `instance_num`th place, counted from the end when negative. */
export function textBefore(call: FunctionCall): Operand {
    return besideDelimiter(call, true);
}

/** TEXTAFTER: the text after it. */
export function textAfter(call: FunctionCall): Operand {
    return besideDelimiter(call, false);
}

/**
 * Not found, or found fewer times, is `if_not_found`, `#N/A` when left out; an instance of 0, or above the text's
 * length, is `#VALUE!`. With `match_end` the end of the text is one delimiter more. Refused: an empty text, on
 * which Microsoft's page says two things; `match_end` counted from the end; an empty delimiter beside another, or
 * at another instance than the first or the last.
 */
function besideDelimiter(call: FunctionCall, before: boolean): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    const wanted = delimiters(call, 1);
    if (wanted instanceof Operand) return wanted;
    const given = call.has(2) ? numberArgument(call, 2) : 1;
    if (given instanceof Operand) return given;
    const ignoreCase = choice(call, 3);
    if (ignoreCase instanceof Operand) return ignoreCase;
    const matchEnd = choice(call, 4);
    if (matchEnd instanceof Operand) return matchEnd;
    const instance = Math.trunc(given);
    if (instance === 0) return Operand.ofError('#VALUE!');
    if (text === '' || (matchEnd && instance < 0)) return call.evaluator.refuse();
    if (Math.abs(instance) > text.length) return Operand.ofError('#VALUE!');
    if (wanted.includes('')) {
        if (wanted.length > 1 || Math.abs(instance) > 1) return call.evaluator.refuse();
        return Operand.of(Value.fromText(instance > 0 === before ? '' : text));
    }
    const folded = compared(text, wanted, ignoreCase);
    const hits = folded === undefined ? undefined : hitsOf(folded.text, folded.wanted, instance < 0);
    if (hits === undefined) return call.evaluator.refuse();
    const hit = instance > 0 ? hits[instance - 1] : hits[hits.length + instance];
    if (hit !== undefined) return Operand.of(Value.fromText(before ? text.slice(0, hit[0]) : text.slice(hit[0] + hit[1])));
    if (matchEnd && instance === hits.length + 1) return Operand.of(Value.fromText(before ? text : ''));
    return call.has(5) ? call.operand(5) : Operand.ofError('#N/A');
}

/**
 * TEXTSPLIT: a text cut into columns, into rows, or both, a short row filled with `pad_with`. Refused: no
 * delimiter at all or an empty one; an empty text; a row's delimiter that overlaps a column's; and, with the empty ones
 * left out, a row of which nothing is left.
 */
export function textSplit(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    const columns = call.has(1) ? delimiters(call, 1) : [];
    if (columns instanceof Operand) return columns;
    const rows = call.has(2) ? delimiters(call, 2) : [];
    if (rows instanceof Operand) return rows;
    const ignoreEmpty = flagOr(call, 3, false);
    if (ignoreEmpty instanceof Operand) return ignoreEmpty;
    const ignoreCase = choice(call, 4);
    if (ignoreCase instanceof Operand) return ignoreCase;
    if (text === '' || rows.length + columns.length === 0 || [...rows, ...columns].includes('')) return call.evaluator.refuse();
    const both = compared(text, [...rows, ...columns], ignoreCase);
    if (both === undefined) return call.evaluator.refuse();
    const folded = both.text;
    const [byRow, byColumn] = [both.wanted.slice(0, rows.length), both.wanted.slice(rows.length)];
    const rowHits = hitsOf(folded, byRow, false);
    if (rowHits === undefined) return call.evaluator.refuse();
    for (const [at, length] of rowHits) {
        if (byColumn.some(d => overlaps(folded, d, at, length))) return call.evaluator.refuse();
    }
    const cells: string[][] = [];
    for (const [from, to] of pieces(folded.length, rowHits)) {
        if (ignoreEmpty && from === to) continue;
        const hits = hitsOf(folded.slice(from, to), byColumn, false);
        if (hits === undefined) return call.evaluator.refuse();
        const row = pieces(to - from, hits).map(([a, b]) => text.slice(from + a, from + b)).filter(piece => !ignoreEmpty || piece !== '');
        if (row.length === 0) return call.evaluator.refuse();
        cells.push(row);
    }
    if (cells.length === 0) return call.evaluator.refuse();
    const width = cells.reduce((most, row) => Math.max(most, row.length), 0);
    if (width * cells.length > ValueArray.mostCells) return Operand.ofError('#NUM!');
    let pad: Value | undefined = Value.fromError('#N/A');
    if (call.has(5)) {
        const operand = call.operand(5);
        if (operand.kind === 'array' || (operand.kind === 'area' && !operand.area.isSingleCell)) return call.evaluator.refuse();
        pad = call.evaluator.scalarOf(operand);
    }
    const result = new ValueArray(cells.length, width);
    for (const [r, row] of cells.entries()) {
        for (let c = 0; c < width; c++) result.set(r, c, c < row.length ? Value.fromText(elementAt(row, c)) : pad);
    }
    return Operand.ofArray(result);
}

function overlaps(text: string, delimiter: string, at: number, length: number): boolean {
    for (let i = Math.max(0, at - delimiter.length + 1); i < at + length; i++) if (text.startsWith(delimiter, i)) return true;
    return false;
}

/** The pieces between the hits, the first and the last included. */
function pieces(length: number, hits: readonly Hit[]): readonly (readonly [number, number])[] {
    const starts = [0, ...hits.map(([at, size]) => at + size)];
    return starts.map((start, i) => [start, i < hits.length ? elementAt(hits, i)[0] : length]);
}

/** The text and the pattern of a call, matched by `answer`; a pattern not read, or that meets what has no one answer, is refused. */
function matching(call: FunctionCall, caseIndex: number, answer: (text: string, pattern: RegularExpression) => Operand): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    const pattern = textArgument(call, 1);
    if (pattern instanceof Operand) return pattern;
    const ignoreCase = choice(call, caseIndex);
    if (ignoreCase instanceof Operand) return ignoreCase;
    if (pattern === '') return call.evaluator.refuse();
    try {
        return answer(text, new RegularExpression(pattern, ignoreCase));
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refused pattern is the function's refusal, and anything else is thrown on
        if (error instanceof RegularExpressionRefused) return call.evaluator.refuse();
        throw error;
    }
}

/** REGEXTEST: whether any part of the text matches the pattern. */
export function regexTest(call: FunctionCall): Operand {
    return matching(call, 2, (text, pattern) => booleanResult(pattern.matches(text, 1).length > 0));
}

/**
 * REGEXEXTRACT: the first match, every match across a row (1), or the groups of the first match across a row (2); none
 * is `#N/A`. Refused: another mode, the groups of a pattern with none, a group that took no part, and every match where
 * one is of nothing.
 */
export function regexExtract(call: FunctionCall): Operand {
    const mode = call.has(2) ? numberArgument(call, 2) : 0;
    if (mode instanceof Operand) return mode;
    if (mode !== 0 && mode !== 1 && mode !== 2) return call.evaluator.refuse();
    return matching(call, 3, (text, pattern) => {
        const matches = pattern.matches(text, mode === 1 ? Infinity : 1);
        const [first] = matches;
        if (first === undefined) return Operand.ofError('#N/A');
        const spans = mode === 2 ? pairs(first.slice(2)) : matches.map(m => [elementAt(m, 0), elementAt(m, 1)] as const);
        if (mode === 0) return Operand.of(Value.fromText(text.slice(...elementAt(spans, 0))));
        if (spans.length === 0 || spans.some(([from, to]) => from < 0 || (mode === 1 && from === to))) return call.evaluator.refuse();
        if (spans.length > ValueArray.mostCells) return Operand.ofError('#NUM!');
        const result = new ValueArray(1, spans.length);
        for (const [i, [from, to]] of spans.entries()) result.set(0, i, Value.fromText(text.slice(from, to)));
        return Operand.ofArray(result);
    });
}

function pairs(slots: readonly number[]): readonly (readonly [number, number])[] {
    return Array.from({ length: slots.length / 2 }, (_, i) => [elementAt(slots, 2 * i), elementAt(slots, 2 * i + 1)]);
}

/**
 * REGEXREPLACE: every match replaced, or the `occurrence`th, counted from the end when negative; `$1` and `${name}`
 * in the replacement stand for a group. Refused: a match of nothing among those counted, a backslash in the
 * replacement, a `$` that names no group, and a group that took no part.
 */
export function regexReplace(call: FunctionCall): Operand {
    const replacement = textArgument(call, 2);
    if (replacement instanceof Operand) return replacement;
    const given = call.has(3) ? numberArgument(call, 3) : 0;
    if (given instanceof Operand) return given;
    const occurrence = Math.trunc(given);
    return matching(call, 4, (text, pattern) => {
        const parts = replacementParts(replacement, pattern);
        if (parts === undefined) return call.evaluator.refuse();
        const matches = pattern.matches(text, occurrence > 0 ? occurrence : Infinity);
        if (matches.some(m => m[0] === m[1])) return call.evaluator.refuse();
        const taken = occurrence === 0 ? matches : matches.slice(occurrence > 0 ? occurrence - 1 : occurrence).slice(0, 1);
        const chosen = occurrence < 0 && matches.length < -occurrence ? [] : taken;
        let result = '';
        let from = 0;
        for (const match of chosen) {
            result += text.slice(from, elementAt(match, 0));
            for (const part of parts) {
                if (typeof part === 'string') result += part;
                else {
                    const [start, end] = [elementAt(match, 2 * part), elementAt(match, 2 * part + 1)];
                    if (start < 0) return call.evaluator.refuse();
                    result += text.slice(start, end);
                }
            }
            from = elementAt(match, 1);
            if (result.length > textLimit) return Operand.ofError('#VALUE!');
        }
        result += text.slice(from);
        return result.length > textLimit ? Operand.ofError('#VALUE!') : Operand.of(Value.fromText(result));
    });
}

/** A replacement read as PCRE2 reads one: texts, and the numbers of groups. */
function replacementParts(replacement: string, pattern: RegularExpression): readonly (string | number)[] | undefined {
    if (replacement.includes('\\')) return undefined;
    const parts: (string | number)[] = [];
    let at = 0;
    while (at < replacement.length) {
        const dollar = replacement.indexOf('$', at);
        if (dollar !== at) {
            parts.push(replacement.slice(at, dollar < 0 ? undefined : dollar));
            if (dollar < 0) break;
        }
        const read = /^\$(?:(\$)|([0-9]+)|\{([0-9]+)\}|\{([A-Za-z_][A-Za-z0-9_]*)\})/.exec(replacement.slice(dollar));
        if (read === null) return undefined;
        const [whole, literal, plain, braced, name] = read;
        const number = plain ?? braced;
        const group = literal !== undefined ? '$' : number !== undefined ? Number(number) : pattern.names.get(String(name));
        if (group === undefined || (number !== undefined && number.length > 5) || (typeof group === 'number' && group > pattern.groups)) return undefined;
        parts.push(group);
        at = dollar + whole.length;
    }
    return parts;
}
