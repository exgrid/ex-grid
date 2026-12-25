// A Value Field's Conditional Formats (ADR-0913): rules that give a figure of the report a look by what it is, held in the
// Pivot Layout as plain data, numbers and never a Formula. This is the model and its checks; the numbers a rule turns on are
// gathered over the whole report in report/conditional-scales.ts. The C# engine's PivotConditionalFormat.

import { elementAt } from '../must';
import { pivotValueComparisons, type PivotValueComparison } from './pivot-enums';

/** How a `cell` rule compares a figure with its numbers: Excel's eight (ADR-0913). */
export type PivotCellComparison = Exclude<PivotValueComparison, 'top' | 'bottom'>;

/** The comparisons a `cell` rule offers, in the C# engine's order. */
export const pivotCellComparisons: readonly PivotCellComparison[] = Object.freeze(
    pivotValueComparisons.filter((comparison): comparison is PivotCellComparison => comparison !== 'top' && comparison !== 'bottom'));

/** What a rule sets on a cell where it holds (ADR-0913), at least one part. A colour is written `#RRGGBB`. */
export interface PivotConditionalLook {
    /** The text's colour. */
    readonly fontColour?: string;
    /** Bold text. */
    readonly bold?: true;
    /** Italic text. */
    readonly italic?: true;
    /** A single underline. */
    readonly underline?: true;
    /** A line through the text. */
    readonly strikethrough?: true;
    /** The colour behind the text. */
    readonly fill?: string;
}

/** A place among a rule's figures (ADR-0913): the lowest or the highest, a number, that many percent of the way from the lowest
 * to the highest, or a percentile as Excel's `PERCENTILE.INC` answers it. A percent and a percentile are 0 to 100. */
export type PivotScalePlace = { readonly at: 'min' | 'max' } | { readonly at: 'number' | 'percent' | 'percentile'; readonly value: number };

/** A point of a Colour Scale: a place, and the Fill of a figure there. */
export type PivotScalePoint = PivotScalePlace & {
    /** The Fill at the place, `#RRGGBB`. */
    readonly colour: string;
};

/** Where an icon after the first begins: a place that is a number, a percent or a percentile, reached at it, or only above it
 * where `orEqual` is `false`. */
export interface PivotIconStep {
    /** What `value` is. */
    readonly at: 'number' | 'percent' | 'percentile';
    /** The number, the percent or the percentile. */
    readonly value: number;
    /** `false` for an icon that begins above the place and not at it. */
    readonly orEqual?: false;
}

/** The icon sets, by the names Excel's file gives them; each begins with how many icons it has. */
export const pivotIconSets = Object.freeze([
    '3Arrows', '3ArrowsGray', '3Flags', '3TrafficLights1', '3TrafficLights2', '3Signs', '3Symbols', '3Symbols2',
    '4Arrows', '4ArrowsGray', '4RedToBlack', '4Rating', '4TrafficLights',
    '5Arrows', '5ArrowsGray', '5Rating', '5Quarters',
    '3Stars', '3Triangles', '5Boxes',
] as const);

/** One of Excel's icon sets. */
export type PivotIconSetName = typeof pivotIconSets[number];

/** Which figures a rule is over. */
export interface PivotConditionalCells {
    /** `all` for every cell of the Value Field, the totals too; the cells under no total when left out (ADR-0913). */
    readonly cells?: 'all';
}

/** Holds where the figure compares so with one number, or with two for `between` and `notBetween`. */
export interface PivotCellRule extends PivotConditionalCells {
    /** The figure compared. */
    readonly kind: 'cell';
    /** How it is compared. */
    readonly comparison: PivotCellComparison;
    /** The number it is compared with. */
    readonly operand: number;
    /** The second number, for `between` and `notBetween` alone. */
    readonly operand2?: number;
    /** The look where it holds. */
    readonly look: PivotConditionalLook;
}

/** Holds where the figure is among the highest of the rule's figures. */
export interface PivotTopRule extends PivotConditionalCells {
    /** The highest figures, or the lowest. */
    readonly kind: 'top';
    /** How many, 1 to 1000, or what percent of them, 1 to 100: a whole number. */
    readonly count: number;
    /** Whether `count` is a percent of the figures. */
    readonly percent?: true;
    /** Whether it is the lowest figures. */
    readonly bottom?: true;
    /** The look where it holds. */
    readonly look: PivotConditionalLook;
}

/** Holds where the figure is above the average of the rule's figures. */
export interface PivotAverageRule extends PivotConditionalCells {
    /** Above the average, or below it. */
    readonly kind: 'average';
    /** Whether it is the figures below the average. */
    readonly below?: true;
    /** Whether a figure equal to the average is one of them. */
    readonly orEqual?: true;
    /** The look where it holds. */
    readonly look: PivotConditionalLook;
}

/** Holds where the cell shows an Error Value. */
export interface PivotErrorRule extends PivotConditionalCells {
    /** An Error Value. */
    readonly kind: 'error';
    /** The look where it holds. */
    readonly look: PivotConditionalLook;
}

/** A Fill on every figure, between the colours of two or three points. */
export interface PivotColourScaleRule extends PivotConditionalCells {
    /** A Colour Scale. */
    readonly kind: 'colourScale';
    /** Two points or three, the lowest first. */
    readonly points: readonly PivotScalePoint[];
}

/** A bar on every figure, as long as it is large. */
export interface PivotDataBarRule extends PivotConditionalCells {
    /** A Data Bar. */
    readonly kind: 'dataBar';
    /** The colour of the bar. */
    readonly colour: string;
    /** The colour of a negative figure's bar; the positive one's when left out. */
    readonly negativeColour?: string;
    /** `false` for one solid colour, where a bar otherwise thins out towards its tip. */
    readonly gradient?: false;
    /** The end the shortest bar stands for; the lowest figure or 0, whichever is lower, when left out. Never `max`. */
    readonly min?: PivotScalePlace;
    /** The end the longest bar stands for; the highest figure or 0, whichever is higher, when left out. Never `min`. */
    readonly max?: PivotScalePlace;
    /** `false` where the bar stands without its figure. */
    readonly showsValue?: false;
}

/** An icon on every figure, by the step it has reached. */
export interface PivotIconSetRule extends PivotConditionalCells {
    /** An Icon Set. */
    readonly kind: 'iconSet';
    /** The icon set, which says how many icons there are. */
    readonly set: PivotIconSetName;
    /** Where each icon after the first begins, the second's first, the lowest figures having the first. */
    readonly steps: readonly PivotIconStep[];
    /** Whether the highest figures take the set's first icon. */
    readonly reversed?: true;
    /** `false` where the icon stands without its figure. */
    readonly showsValue?: false;
}

/** A Conditional Format of a Value Field (ADR-0913). */
export type PivotConditionalFormat = PivotCellRule | PivotTopRule | PivotAverageRule | PivotErrorRule | PivotColourScaleRule | PivotDataBarRule | PivotIconSetRule;

/** A Conditional Format as it may be given: an Icon Set's steps are equal parts of 100 percent when left out, as Excel starts. */
export type PivotConditionalFormatInput = Exclude<PivotConditionalFormat, PivotIconSetRule>
    | (Omit<PivotIconSetRule, 'steps'> & { readonly steps?: readonly PivotIconStep[] });

/** How many icons a set has: three, four or five. */
export function pivotIconCount(set: PivotIconSetName): number {
    return Number(set.charAt(0));
}

/** The steps a set of `count` icons starts with: equal parts of 100 percent, whole. */
export function pivotStartingSteps(set: PivotIconSetName): readonly PivotIconStep[] {
    const count = pivotIconCount(set);
    return Object.freeze(Array.from({ length: count - 1 }, (_step, i) => Object.freeze({ at: 'percent' as const, value: Math.round((100 * (i + 1)) / count) })));
}

// ---- Checks -------------------------------------------------------------------------------------

type Given = Readonly<Record<string, unknown>>;

const adr = '(ADR-0913)';

function object(value: unknown, what: string): Given {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${what} is an object ${adr}.`);
    return Object.fromEntries(Object.entries(value));
}

// A member nobody reads would be a rule quietly less than what was asked for.
function only(given: Given, names: readonly string[], what: string): void {
    const unknown = Object.keys(given).find(name => given[name] !== undefined && !names.includes(name));
    if (unknown !== undefined) throw new TypeError(`${what} has no '${unknown}' ${adr}.`);
}

function number(value: unknown, what: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${what} is a finite number ${adr}.`);
    return value === 0 ? 0 : value;
}

function colour(value: unknown, what: string): string {
    if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/u.test(value)) throw new TypeError(`${what} is a colour written #RRGGBB ${adr}.`);
    return value.toUpperCase();
}

// A member that is `usual` when left out, answered as `true` where it is the other.
function unusual(given: Given, name: string, usual: boolean): boolean {
    const value = given[name];
    if (value === undefined) return false;
    if (typeof value !== 'boolean') throw new TypeError(`'${name}' is true or false ${adr}.`);
    return value !== usual;
}

const lookParts = ['bold', 'italic', 'underline', 'strikethrough'] as const;

function look(value: unknown): PivotConditionalLook {
    const what = "A Conditional Format's 'look'";
    const given = object(value, what);
    only(given, ['fontColour', ...lookParts, 'fill'], what);
    const made: { -readonly [K in keyof PivotConditionalLook]: PivotConditionalLook[K] } = {};
    if (given['fontColour'] !== undefined) made.fontColour = colour(given['fontColour'], "'fontColour'");
    for (const part of lookParts) if (unusual(given, part, false)) made[part] = true;
    if (given['fill'] !== undefined) made.fill = colour(given['fill'], "'fill'");
    if (Object.keys(made).length === 0) throw new TypeError(`${what} sets a part at least: a colour, bold, italic, underline, strikethrough or a Fill ${adr}.`);
    return Object.freeze(made);
}

function place(given: Given, what: string): PivotScalePlace {
    const { at, value } = given;
    switch (at) {
        case 'min': case 'max':
            if (value !== undefined) throw new TypeError(`${what} at '${at}' has no 'value' ${adr}.`);
            return { at };
        case 'number': return { at, value: number(value, `${what}'s 'value'`) };
        case 'percent': case 'percentile': {
            const share = number(value, `${what}'s 'value'`);
            if (share < 0 || share > 100) throw new RangeError(`${what} at a ${at} is 0 to 100 ${adr}.`);
            return { at, value: share };
        }
        default: throw new TypeError(`${what} stands at min, max, a number, a percent or a percentile ${adr}.`);
    }
}

function point(value: unknown): PivotScalePoint {
    const what = "A Colour Scale's point";
    const given = object(value, what);
    only(given, ['at', 'value', 'colour'], what);
    return Object.freeze({ ...place(given, what), colour: colour(given['colour'], `${what}'s 'colour'`) });
}

function step(value: unknown): PivotIconStep {
    const what = "An Icon Set's step";
    const given = object(value, what);
    only(given, ['at', 'value', 'orEqual'], what);
    const at = place(given, what);
    if (!('value' in at)) throw new TypeError(`${what} stands at a number, a percent or a percentile ${adr}.`);
    return Object.freeze({ ...at, ...(unusual(given, 'orEqual', true) ? { orEqual: false as const } : {}) });
}

function end(value: unknown, never: 'min' | 'max'): PivotScalePlace | undefined {
    if (value === undefined) return undefined;
    const what = "A Data Bar's end";
    const given = object(value, what);
    only(given, ['at', 'value'], what);
    const at = place(given, what);
    if (at.at === never) throw new RangeError(`A Data Bar's shortest bar is not the highest figure's, nor its longest the lowest's ${adr}.`);
    return Object.freeze(at);
}

/** A Conditional Format, checked and frozen, its members in one order: two alike are written alike. Refuses a kind, a member or
 * a value that is none, since a rule less than what was asked for would look like one that holds nowhere. */
export function pivotConditionalFormat(input: PivotConditionalFormatInput): PivotConditionalFormat {
    const given = object(input, 'A Conditional Format');
    const { kind, cells } = given;
    if (cells !== undefined && cells !== 'all' && cells !== 'items') throw new TypeError(`A Conditional Format's 'cells' is 'items' or 'all' ${adr}.`);
    const over = cells === 'all' ? { cells } as const : {};
    const members = (...names: string[]): void => { only(given, ['kind', 'cells', ...names], `A Conditional Format of kind '${String(kind)}'`); };
    switch (kind) {
        case 'cell': {
            members('comparison', 'operand', 'operand2', 'look');
            const comparison = pivotCellComparisons.find(candidate => candidate === given['comparison']);
            if (comparison === undefined) throw new TypeError(`'${String(given['comparison'])}' is not a comparison of a Conditional Format ${adr}.`);
            const takesTwo = comparison === 'between' || comparison === 'notBetween';
            if (takesTwo !== (given['operand2'] !== undefined)) throw new TypeError(`'${comparison}' compares with ${takesTwo ? 'two numbers' : 'one number'} ${adr}.`);
            return Object.freeze({
                kind, comparison, operand: number(given['operand'], "'operand'"),
                ...(takesTwo ? { operand2: number(given['operand2'], "'operand2'") } : {}), look: look(given['look']), ...over,
            });
        }
        case 'top': {
            members('count', 'percent', 'bottom', 'look');
            const percent = unusual(given, 'percent', false);
            const count = number(given['count'], "'count'");
            const most = percent ? 100 : 1000;
            if (!Number.isInteger(count) || count < 1 || count > most) throw new RangeError(`'count' is a whole number from 1 to ${most} ${adr}.`);
            return Object.freeze({
                kind, count, ...(percent ? { percent } : {}), ...(unusual(given, 'bottom', false) ? { bottom: true as const } : {}), look: look(given['look']), ...over,
            });
        }
        case 'average':
            members('below', 'orEqual', 'look');
            return Object.freeze({
                kind, ...(unusual(given, 'below', false) ? { below: true as const } : {}), ...(unusual(given, 'orEqual', false) ? { orEqual: true as const } : {}),
                look: look(given['look']), ...over,
            });
        case 'error':
            members('look');
            return Object.freeze({ kind, look: look(given['look']), ...over });
        case 'colourScale': {
            members('points');
            const { points } = given;
            if (!Array.isArray(points) || points.length < 2 || points.length > 3) throw new TypeError(`A Colour Scale has two points or three ${adr}.`);
            const made = points.map(point);
            made.forEach(({ at }, i) => {
                if ((at === 'min' && i > 0) || (at === 'max' && i < made.length - 1)) throw new RangeError(`A Colour Scale's lowest figure is its first point, and its highest the last ${adr}.`);
            });
            return Object.freeze({ kind, points: Object.freeze(made), ...over });
        }
        case 'dataBar': {
            members('colour', 'negativeColour', 'gradient', 'min', 'max', 'showsValue');
            const min = end(given['min'], 'max');
            const max = end(given['max'], 'min');
            return Object.freeze({
                kind, colour: colour(given['colour'], "'colour'"),
                ...(given['negativeColour'] === undefined ? {} : { negativeColour: colour(given['negativeColour'], "'negativeColour'") }),
                ...(unusual(given, 'gradient', true) ? { gradient: false as const } : {}),
                ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }),
                ...(unusual(given, 'showsValue', true) ? { showsValue: false as const } : {}), ...over,
            });
        }
        case 'iconSet': {
            members('set', 'steps', 'reversed', 'showsValue');
            const set = pivotIconSets.find(candidate => candidate === given['set']);
            if (set === undefined) throw new TypeError(`'${String(given['set'])}' is not an icon set ${adr}.`);
            const count = pivotIconCount(set);
            const { steps } = given;
            if (steps !== undefined && (!Array.isArray(steps) || steps.length !== count - 1)) throw new TypeError(`An Icon Set of ${count} icons has ${count - 1} steps ${adr}.`);
            return Object.freeze({
                kind, set, steps: steps === undefined ? pivotStartingSteps(set) : Object.freeze(steps.map(step)),
                ...(unusual(given, 'reversed', false) ? { reversed: true as const } : {}), ...(unusual(given, 'showsValue', true) ? { showsValue: false as const } : {}), ...over,
            });
        }
        default: throw new TypeError(`'${String(kind)}' is not a kind of Conditional Format ${adr}.`);
    }
}

/** Whether two lists hold the same rules in the same order; two absent ones do. */
export function conditionalFormatsEqual(a: readonly PivotConditionalFormat[] | undefined, b: readonly PivotConditionalFormat[] | undefined): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined || a.length !== b.length) return false;
    // Checked rules have their members in one order, so two alike are one text.
    return a.every((rule, i) => JSON.stringify(rule) === JSON.stringify(elementAt(b, i)));
}
