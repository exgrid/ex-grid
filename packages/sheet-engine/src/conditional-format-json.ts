// A Sheet's Conditional Formats as JSON (C#'s ConditionalFormatJson.cs; ADR-0770): what a Sheet Document records from
// version 16, and what an edit and a copied block carry between .NET and the browser, one form for all three.
import { CellFill } from './cell-format';
import { colourText, readColour, readSide, writeSide } from './cell-format-json';
import { CellRange } from './cell-range';
import {
    ConditionalFormat, ConditionalLook, conditionOperators, conditionPeriods, conditionTextOperators, type ColourScalePoint, type FormatCondition,
} from './conditional-format';
import { DataBar, dataBarAxes, dataBarDirections, type DataBarEnd } from './data-bar';
import { FormulaSyntaxError } from './formula-syntax-error';
import { IconSet, iconSetNames, type IconStep, type SetIcon } from './icon-set';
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
                writePlace(json, point);
                json.string('color', colourText(point.colour));
                json.endObject();
            }
            json.endArray();
            return;
        case 'dataBar': {
            const { bar } = condition;
            for (const [name, end] of [['min', bar.min], ['max', bar.max]] as const) {
                json.startObject(name);
                writePlace(json, end);
                json.endObject();
            }
            json.string('color', colourText(bar.colour));
            json.boolean('gradient', bar.gradient);
            if (bar.borderColour !== undefined) json.string('borderColor', colourText(bar.borderColour));
            if (bar.negativeColour !== undefined) json.string('negativeColor', colourText(bar.negativeColour));
            if (bar.negativeBorderColour !== undefined) json.string('negativeBorderColor', colourText(bar.negativeBorderColour));
            json.string('axis', bar.axis);
            json.string('axisColor', colourText(bar.axisColour));
            json.string('direction', bar.direction);
            json.boolean('showsValue', bar.showsValue);
            json.number('minLength', bar.minLength);
            json.number('maxLength', bar.maxLength);
            return;
        }
        case 'iconSet': {
            const { icons } = condition;
            json.string('set', icons.set);
            json.startArray('steps');
            for (const step of icons.steps) {
                json.startObject();
                writePlace(json, step);
                json.boolean('orEqual', step.orEqual !== false);
                json.endObject();
            }
            json.endArray();
            json.boolean('reversed', icons.reversed);
            json.boolean('showsValue', icons.showsValue);
            if (icons.icons === undefined) return;
            // An icon exchanged for none is an object that names none.
            json.startArray('icons');
            for (const icon of icons.icons) {
                json.startObject();
                if (icon !== undefined) {
                    json.string('set', icon.set);
                    json.number('index', icon.index);
                }
                json.endObject();
            }
            json.endArray();
            return;
        }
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

/** Writes where a point, an end or a step stands into the object being written. */
function writePlace(json: JsonWriter, place: DataBarEnd): void {
    json.string('at', place.at);
    if ('formula' in place) json.string('formula', place.formula);
    if ('value' in place) json.number('value', place.value);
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
    return made(() => ConditionalFormat.of(ranges, condition, { look, stopIfTrue }));
}

// What `make` makes of the document's parts; a rule that is not one is the document's fault, said as one.
function made<T>(make: () => T): T {
    try {
        return make();
    } catch (e) {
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
        case 'dataBar': {
            const colour = (name: string): ReturnType<typeof readColour> | undefined => {
                const given = parts.optional(name);
                return given === undefined ? undefined : readColour(given);
            };
            return {
                kind,
                bar: made(() => new DataBar({
                    min: readEnd(parts.required('min')), max: readEnd(parts.required('max')), colour: readColour(parts.required('color')),
                    gradient: parts.flag('gradient'), borderColour: colour('borderColor'), negativeColour: colour('negativeColor'),
                    negativeBorderColour: colour('negativeBorderColor'), axis: parts.oneOf('axis', dataBarAxes),
                    axisColour: readColour(parts.required('axisColor')), direction: parts.oneOf('direction', dataBarDirections),
                    showsValue: parts.flag('showsValue'), minLength: parts.whole('minLength'), maxLength: parts.whole('maxLength'),
                })),
            };
        }
        case 'iconSet': {
            const exchanged = parts.optional('icons');
            return {
                kind,
                icons: made(() => new IconSet({
                    set: parts.oneOf('set', iconSetNames), steps: parts.items('steps').map(readStep), reversed: parts.flag('reversed'),
                    showsValue: parts.flag('showsValue'), icons: exchanged === undefined ? undefined : parts.items('icons').map(readIcon),
                })),
            };
        }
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

function readEnd(element: JsonElement): DataBarEnd {
    const parts = new Parts(element, 'an end of a Data Bar');
    const at = parts.oneOf('at', ['auto', 'min', 'max', 'number', 'percent', 'percentile', 'formula'] as const);
    const end: DataBarEnd = at === 'formula' ? { at, formula: parts.text('formula') }
        : at === 'auto' || at === 'min' || at === 'max' ? { at }
        : { at, value: parts.number('value') };
    parts.end();
    return end;
}

function readStep(element: JsonElement): IconStep {
    const parts = new Parts(element, 'a step of an Icon Set');
    const at = parts.oneOf('at', ['number', 'percent', 'percentile', 'formula'] as const);
    const orEqual = parts.flag('orEqual');
    const step: IconStep = at === 'formula' ? { at, formula: parts.text('formula'), orEqual } : { at, value: parts.number('value'), orEqual };
    parts.end();
    return step;
}

function readIcon(element: JsonElement): SetIcon | undefined {
    const parts = new Parts(element, 'an icon of an Icon Set');
    const icon = element.kind === 'object' && element.properties.length === 0 ? undefined : { set: parts.oneOf('set', iconSetNames), index: parts.whole('index') };
    parts.end();
    return icon;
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
