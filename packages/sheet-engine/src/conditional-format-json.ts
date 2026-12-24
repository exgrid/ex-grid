// A Sheet's Conditional Formats as JSON (C#'s ConditionalFormatJson.cs; ADR-0770): what a Sheet Document records from
// version 15, and what an edit and a copied block carry between .NET and the browser, one form for all three.
import { CellFill } from './cell-format';
import { colourText, readColour, readSide, writeSide } from './cell-format-json';
import { CellRange } from './cell-range';
import {
    ConditionalFormat, ConditionalLook, conditionOperators, conditionPeriods, conditionTextOperators, type ColourScalePoint, type FormatCondition,
} from './conditional-format';
import { FormulaSyntaxError } from './formula-syntax-error';
import { jsonDouble, jsonInt32, jsonText, type JsonElement, type JsonWriter } from './json-element';
import { unreachable } from './must';
import { NumberFormat } from './number-format';
import { SheetDocumentError } from './sheet-document-parts';

/** Writes `rules` as the array `name` of the object being written, or as an element of the array being written. @internal */
export function writeConditionalFormats(json: JsonWriter, name: string | undefined, rules: readonly ConditionalFormat[]): void {
    json.startArray(name);
    for (const rule of rules) writeConditionalFormat(json, rule);
    json.endArray();
}

/**
 * Writes one rule: `"ranges"`, `"when"` (its condition, by its `"kind"`), `"look"` (each part it sets, a part it does not
 * set left out, and the whole where it sets none) and `"stop"` where it stops.
 */
function writeConditionalFormat(json: JsonWriter, rule: ConditionalFormat): void {
    json.startObject();
    json.startArray('ranges');
    for (const range of rule.ranges) json.string(undefined, range.toString());
    json.endArray();
    json.startObject('when');
    writeCondition(json, rule.condition);
    json.endObject();
    const { look } = rule;
    if (!look.isEmpty) {
        json.startObject('look');
        if (look.numberFormat !== undefined) json.string('format', look.numberFormat.code);
        if (look.fontColour !== undefined) json.string('color', colourText(look.fontColour));
        if (look.bold !== undefined) json.boolean('bold', look.bold);
        if (look.italic !== undefined) json.boolean('italic', look.italic);
        if (look.underline !== undefined) json.boolean('underline', look.underline);
        if (look.strikethrough !== undefined) json.boolean('strikethrough', look.strikethrough);
        if (look.fill?.colour !== undefined) json.string('fill', colourText(look.fill.colour));
        if (look.setsBorders) {
            json.startObject('borders');
            if (look.top !== undefined) writeSide(json, 'top', look.top);
            if (look.bottom !== undefined) writeSide(json, 'bottom', look.bottom);
            if (look.left !== undefined) writeSide(json, 'left', look.left);
            if (look.right !== undefined) writeSide(json, 'right', look.right);
            json.endObject();
        }
        json.endObject();
    }
    if (rule.stopIfTrue) json.boolean('stop', true);
    json.endObject();
}

function writeCondition(json: JsonWriter, condition: FormatCondition): void {
    json.string('kind', condition.kind);
    switch (condition.kind) {
        case 'cell':
            json.string('operator', condition.operator);
            json.string('first', condition.first);
            if (condition.second !== undefined) json.string('second', condition.second);
            return;
        case 'text':
            json.string('operator', condition.operator);
            json.string('text', condition.text);
            return;
        case 'date':
            json.string('period', condition.period);
            return;
        case 'top':
            json.number('rank', condition.rank);
            json.boolean('percent', condition.percent);
            json.boolean('bottom', condition.bottom);
            return;
        case 'average':
            json.boolean('below', condition.below);
            json.boolean('orEqual', condition.orEqual);
            return;
        case 'formula':
            json.string('formula', condition.formula);
            return;
        case 'colourScale':
            json.startArray('points');
            for (const point of condition.points) {
                json.startObject();
                json.string('at', point.at);
                if ('formula' in point) json.string('formula', point.formula);
                if ('value' in point) json.number('value', point.value);
                json.string('color', colourText(point.colour));
                json.endObject();
            }
            json.endArray();
            return;
        case 'blank':
        case 'notBlank':
        case 'error':
        case 'notError':
        case 'duplicate':
        case 'unique':
            return;
        default:
            unreachable(condition);
    }
}

/** Reads what `writeConditionalFormats` writes. Throws a SheetDocumentError for anything it does not. @internal */
export function readConditionalFormats(array: JsonElement): ConditionalFormat[] {
    if (array.kind !== 'array') throw new SheetDocumentError('The Conditional Formats are not an array.');
    return array.items.map(readConditionalFormat);
}

/** Reads one rule. @internal */
export function readConditionalFormat(element: JsonElement): ConditionalFormat {
    const parts = new Parts(element, 'a Conditional Format');
    const ranges = parts.items('ranges').map(range => {
        const read = range.kind === 'string' ? CellRange.tryParse(range.value) : undefined;
        if (read === undefined) throw new SheetDocumentError(`'${jsonText(range)}' is not a range a Conditional Format applies to.`);
        return read;
    });
    const condition = readCondition(new Parts(parts.required('when'), 'a Conditional Format\'s condition'));
    const lookGiven = parts.optional('look');
    const look = lookGiven === undefined ? undefined : readLook(new Parts(lookGiven, 'a Conditional Format\'s look'));
    const stopIfTrue = parts.flag('stop', false);
    parts.end();
    try {
        return ConditionalFormat.of(ranges, condition, { look, stopIfTrue });
    } catch (e) {
        // A rule that is not one is the document's fault, said as one.
        if (e instanceof RangeError || e instanceof FormulaSyntaxError || e instanceof TypeError) throw new SheetDocumentError(e.message, { cause: e });
        throw e;
    }
}

function readCondition(parts: Parts): FormatCondition {
    const kind = parts.text('kind');
    const condition = conditionOf(kind, parts);
    parts.end();
    return condition;
}

function conditionOf(kind: string, parts: Parts): FormatCondition {
    switch (kind) {
        case 'cell': {
            const second = parts.optional('second');
            return {
                kind, operator: parts.oneOf('operator', conditionOperators), first: parts.text('first'),
                ...(second === undefined ? {} : { second: parts.text('second') }),
            };
        }
        case 'text': return { kind, operator: parts.oneOf('operator', conditionTextOperators), text: parts.text('text') };
        case 'date': return { kind, period: parts.oneOf('period', conditionPeriods) };
        case 'blank':
        case 'notBlank':
        case 'error':
        case 'notError':
        case 'duplicate':
        case 'unique':
            return { kind };
        case 'top': return { kind, rank: parts.whole('rank'), percent: parts.flag('percent'), bottom: parts.flag('bottom') };
        case 'average': return { kind, below: parts.flag('below'), orEqual: parts.flag('orEqual') };
        case 'formula': return { kind, formula: parts.text('formula') };
        case 'colourScale': return { kind, points: parts.items('points').map(readPoint) };
        default: throw new SheetDocumentError(`'${kind}' is not a kind of Conditional Format this version reads.`);
    }
}

function readPoint(element: JsonElement): ColourScalePoint {
    const parts = new Parts(element, 'a colour scale\'s point');
    const at = parts.oneOf('at', ['min', 'max', 'number', 'percent', 'percentile', 'formula'] as const);
    const colour = readColour(parts.required('color'));
    const point: ColourScalePoint = at === 'formula' ? { at, formula: parts.text('formula'), colour }
        : at === 'min' || at === 'max' ? { at, colour }
        : { at, value: parts.number('value'), colour };
    parts.end();
    return point;
}

function readLook(parts: Parts): ConditionalLook {
    const colour = parts.optional('color');
    const fill = parts.optional('fill');
    const format = parts.optional('format');
    const borders = parts.optional('borders');
    const sides = borders === undefined ? undefined : new Parts(borders, 'the lines of a Conditional Format\'s look');
    const side = (name: string): ReturnType<typeof readSide> | undefined => {
        const line = sides?.optional(name);
        return line === undefined ? undefined : readSide(name, line);
    };
    const look = new ConditionalLook({
        numberFormat: format === undefined ? undefined : readFormat(format),
        fontColour: colour === undefined ? undefined : readColour(colour),
        bold: parts.flagIfGiven('bold'),
        italic: parts.flagIfGiven('italic'),
        underline: parts.flagIfGiven('underline'),
        strikethrough: parts.flagIfGiven('strikethrough'),
        fill: fill === undefined ? undefined : CellFill.solid(readColour(fill)),
        top: side('top'), bottom: side('bottom'), left: side('left'), right: side('right'),
    });
    sides?.end();
    parts.end();
    return look;
}

function readFormat(element: JsonElement): NumberFormat {
    const reading = element.kind === 'string' ? NumberFormat.tryParse(element.value) : undefined;
    if (reading?.format === undefined) throw new SheetDocumentError(`'${jsonText(element)}' is not a number format this version reads.`);
    return reading.format;
}

/** The properties of one object, each read by name once: one left unread when the reading ends is not part of it. */
class Parts {
    readonly #what: string;
    readonly #given = new Map<string, JsonElement>();
    readonly #read = new Set<string>();

    constructor(element: JsonElement, what: string) {
        if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' is not ${what}.`);
        this.#what = what;
        for (const [name, value] of element.properties) {
            if (this.#given.has(name)) throw new SheetDocumentError(`'${name}' is written twice in ${what}.`);
            this.#given.set(name, value);
        }
    }

    optional(name: string): JsonElement | undefined {
        this.#read.add(name);
        return this.#given.get(name);
    }

    required(name: string): JsonElement {
        const value = this.optional(name);
        if (value === undefined) throw new SheetDocumentError(`'${name}' is missing from ${this.#what}.`);
        return value;
    }

    text(name: string): string {
        const value = this.required(name);
        if (value.kind !== 'string') throw this.#not(name, value);
        return value.value;
    }

    items(name: string): readonly JsonElement[] {
        const value = this.required(name);
        if (value.kind !== 'array') throw this.#not(name, value);
        return value.items;
    }

    whole(name: string): number {
        const value = this.required(name);
        const number = jsonInt32(value);
        if (number === undefined) throw this.#not(name, value);
        return number;
    }

    number(name: string): number {
        const value = this.required(name);
        const number = jsonDouble(value);
        if (number === undefined) throw this.#not(name, value);
        return number;
    }

    flagIfGiven(name: string): boolean | undefined {
        const value = this.optional(name);
        if (value === undefined) return undefined;
        if (value.kind !== 'true' && value.kind !== 'false') throw this.#not(name, value);
        return value.kind === 'true';
    }

    flag(name: string, absent?: boolean): boolean {
        const value = this.flagIfGiven(name) ?? absent;
        if (value === undefined) throw new SheetDocumentError(`'${name}' is missing from ${this.#what}.`);
        return value;
    }

    oneOf<T extends string>(name: string, all: readonly T[]): T {
        const written = this.text(name);
        const found = all.find(each => each === written);
        if (found === undefined) throw new SheetDocumentError(`'${written}' is not the '${name}' of ${this.#what}.`);
        return found;
    }

    end(): void {
        for (const name of this.#given.keys()) if (!this.#read.has(name)) throw new SheetDocumentError(`'${name}' is not part of ${this.#what}.`);
    }

    #not(name: string, value: JsonElement): SheetDocumentError {
        return new SheetDocumentError(`'${jsonText(value)}' is not the '${name}' of ${this.#what}.`);
    }
}
