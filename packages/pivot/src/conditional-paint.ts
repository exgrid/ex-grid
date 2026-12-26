// What a Value Field's Conditional Formats paint (ADR-0913). The report source gathered the numbers each rule turns on, over
// the whole report; a cell's look is a function of its Value Field's rules, those numbers and its own figure, so a cell on screen
// is judged from what the browser already holds. Both platforms paint by it.

import { cellIconDrawings, cellIconSets, type CellAppearance, type CellBar, type CellIcon } from '@ex-grid/core';
import {
    pivotIsTotalColumn, pivotIsTotalRow, type PivotConditionalFormat, type PivotConditionalLook, type PivotDataBarRule, type PivotDisplayRow, type PivotIconSetName, type PivotIconSetRule,
    type PivotReportMetadata, type PivotScalePoint, type PivotValue,
} from '@ex-grid/pivot-engine';
import { elementAt, unreachable } from './must';

type Changing<T> = { -readonly [K in keyof T]: T[K] };

/** What a cell paints: its look, and whether its text stands beside it. */
interface Painted {
    readonly look: CellAppearance;
    readonly hidesText: boolean;
}

const plain: Painted = Object.freeze({ look: Object.freeze({}), hidesText: false });

const atFifteenDigits = (number: number): number => Number(number.toPrecision(15));

/** Whether two figures are one number to a reader: Excel's, and a Sheet's, fifteen digits. */
const equal = (a: number, b: number): boolean => a === b || atFifteenDigits(a) === atFifteenDigits(b);

/** `#RRGGBB` as the grid takes a colour. */
export const rgbOf = (colour: string): number => Number.parseInt(colour.slice(1), 16);

const channel = (rgb: number, shift: number): number => (rgb >> shift) & 0xFF;

/** Black or white, whichever reads better on `fill` (WCAG's relative luminance): a rule's Fill is the same in the light and the
 * dark scheme, where the grid's own text is not. */
export function readableOn(fill: number): number {
    const linear = (shift: number): number => {
        const share = channel(fill, shift) / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * linear(16) + 0.7152 * linear(8) + 0.0722 * linear(0);
    return (luminance + 0.05) ** 2 > 1.05 * 0.05 ? 0x000000 : 0xFFFFFF;
}

function comparisonHolds(rule: Extract<PivotConditionalFormat, { readonly kind: 'cell' }>, figure: number): boolean {
    const { operand, operand2 } = rule;
    const within = (): boolean => {
        if (operand2 === undefined) throw new Error(`Internal: '${rule.comparison}' has two numbers.`);
        const [low, high] = operand <= operand2 ? [operand, operand2] : [operand2, operand];
        return (figure >= low || equal(figure, low)) && (figure <= high || equal(figure, high));
    };
    switch (rule.comparison) {
        case 'equals': return equal(figure, operand);
        case 'doesNotEqual': return !equal(figure, operand);
        case 'greaterThan': return figure > operand && !equal(figure, operand);
        case 'greaterThanOrEqual': return figure >= operand || equal(figure, operand);
        case 'lessThan': return figure < operand && !equal(figure, operand);
        case 'lessThanOrEqual': return figure <= operand || equal(figure, operand);
        case 'between': return within();
        case 'notBetween': return !within();
        default: return unreachable(rule.comparison);
    }
}

// The colour of a figure on a scale whose points stand at `places`: the first point's at it or below it, the last's at it or above
// it, and between two points as far between their colours as the figure is between them.
function colourOn(points: readonly PivotScalePoint[], places: readonly number[], figure: number): number {
    const last = points.length - 1;
    if (figure <= elementAt(places, 0)) return rgbOf(elementAt(points, 0).colour);
    if (figure >= elementAt(places, last)) return rgbOf(elementAt(points, last).colour);
    const i = places.findIndex((place, at) => at > 0 && (figure <= place || at === last));
    const low = elementAt(places, i - 1);
    const high = elementAt(places, i);
    const from = rgbOf(elementAt(points, i - 1).colour);
    const to = rgbOf(elementAt(points, i).colour);
    if (high <= low) return to;
    const share = Math.min(1, Math.max(0, (figure - low) / (high - low)));
    const part = (shift: number): number => Math.floor(channel(from, shift) + (channel(to, shift) - channel(from, shift)) * share + 0.5) << shift;
    return part(16) | part(8) | part(0);
}

// How far `figure` is from `from` to `to`, 0 to 1. Where the two are one number it is the whole way, and 0 none of it.
function shareOf(figure: number, from: number, to: number): number {
    if (to <= from) return figure === 0 ? 0 : 1;
    return Math.min(1, Math.max(0, (figure - from) / (to - from)));
}

const axisColour = 0x000000;

// The bar a figure has between a rule's ends, as a Sheet's Data Bar with Excel's automatic axis is placed (ADR-0772 section 2): from
// the axis where the ends stand on both sides of 0, and otherwise from the end nearest to it. None where the ends stand the wrong
// way round.
function barOf(rule: PivotDataBarRule, figure: number, low: number, high: number): CellBar | undefined {
    if (low > high) return undefined;
    const hasAxis = low < 0 && high > 0;
    const isLeft = hasAxis ? figure < 0 : low < 0;
    const axis = hasAxis ? -low / (high - low) : isLeft ? 1 : 0;
    const share = hasAxis ? (isLeft ? shareOf(-figure, 0, -low) : shareOf(figure, 0, high)) : isLeft ? shareOf(-figure, -high, -low) : shareOf(figure, low, high);
    const length = (isLeft ? axis : 1 - axis) * share;
    return Object.freeze({
        from: isLeft ? axis - length : axis,
        to: isLeft ? axis : axis + length,
        colour: rgbOf(figure < 0 && rule.negativeColour !== undefined ? rule.negativeColour : rule.colour),
        ...(rule.gradient === false ? {} : { fade: isLeft ? 'left' as const : 'right' as const }),
        ...(hasAxis ? { axis: Object.freeze({ at: axis, colour: axisColour }) } : {}),
    });
}

/** The words an icon is told by: "Icon 3 of 5", the lowest figures' first. */
export type IconWords = (step: number, count: number) => string;

const iconsMade = new WeakMap<IconWords, Map<string, CellIcon>>();

/** The Cell Icon at `step` of a set, 0 for the lowest figures': one object while the words are the same. */
export function pivotIcon(set: PivotIconSetName, step: number, reversed: boolean, says: IconWords): CellIcon {
    const names = cellIconSets[set];
    const drawing = elementAt(names, reversed ? names.length - 1 - step : step);
    let made = iconsMade.get(says);
    if (made === undefined) iconsMade.set(says, made = new Map<string, CellIcon>());
    const key = `${step}/${names.length}:${drawing}`;
    let icon = made.get(key);
    if (icon === undefined) made.set(key, icon = Object.freeze({ label: says(step + 1, names.length), paths: cellIconDrawings[drawing] }));
    return icon;
}

function stepOf(rule: PivotIconSetRule, places: readonly number[], figure: number): number {
    // The last icon whose place the figure reached: steps out of order leave the ones between with no figure.
    return rule.steps.findLastIndex(({ orEqual }, i) => {
        const place = elementAt(places, i);
        return equal(figure, place) ? orEqual !== false : figure > place;
    }) + 1;
}

function setParts(look: Changing<CellAppearance>, { fontColour, bold, italic, underline, strikethrough, fill }: PivotConditionalLook): void {
    if (fontColour !== undefined) look.fontColour ??= rgbOf(fontColour);
    if (bold === true) look.bold = true;
    if (italic === true) look.italic = true;
    if (underline === true) look.underline = true;
    if (strikethrough === true) look.strikethrough = true;
    if (fill !== undefined) look.fill ??= rgbOf(fill);
}

/** A rule as a cell is judged by it: its numbers beside it. */
interface Judged {
    readonly rule: PivotConditionalFormat;
    readonly numbers: readonly number[];
}

// A cell's paint: each part of the look from the first rule that sets it, as a Sheet's rules' (ADR-0770).
function paintOf(rules: readonly Judged[], value: PivotValue, isTotal: boolean, says: IconWords): Painted {
    const look: Changing<CellAppearance> = {};
    let hidesText = false;
    const figure = value.error === undefined ? value.number : undefined;
    for (const { rule, numbers } of rules) {
        if (isTotal && rule.cells !== 'all') continue;
        if (rule.kind === 'error') {
            if (figure === undefined) setParts(look, rule.look);
            continue;
        }
        if (figure === undefined) continue;
        if (rule.kind === 'cell') {
            if (comparisonHolds(rule, figure)) setParts(look, rule.look);
            continue;
        }
        // The report has no figure for the rule: no cell it is over holds one.
        if (numbers.length === 0) continue;
        switch (rule.kind) {
            case 'top': {
                const last = elementAt(numbers, 0);
                if (equal(figure, last) || (rule.bottom === true ? figure < last : figure > last)) setParts(look, rule.look);
                break;
            }
            case 'average': {
                const average = elementAt(numbers, 0);
                if (equal(figure, average) ? rule.orEqual === true : rule.below === true ? figure < average : figure > average) setParts(look, rule.look);
                break;
            }
            case 'colourScale':
                look.fill ??= colourOn(rule.points, numbers, figure);
                break;
            case 'dataBar': {
                if (look.bar !== undefined) break;
                const bar = barOf(rule, figure, elementAt(numbers, 0), elementAt(numbers, 1));
                if (bar === undefined) break;
                look.bar = bar;
                hidesText ||= rule.showsValue === false;
                break;
            }
            case 'iconSet':
                if (look.icon !== undefined) break;
                look.icon = pivotIcon(rule.set, stepOf(rule, numbers, figure), rule.reversed === true, says);
                hidesText ||= rule.showsValue === false;
                break;
            default: unreachable(rule);
        }
    }
    if (Object.keys(look).length === 0) return plain;
    if (look.fill !== undefined) look.fontColour ??= readableOn(look.fill);
    return Object.freeze({ look: Object.freeze(look), hidesText });
}

/** What one report's Conditional Formats paint, asked for a row and a value column's index. */
export interface ReportFormats {
    /** The cell's look; one without a part where no rule holds. */
    readonly look: (row: PivotDisplayRow, valueColumn: number) => CellAppearance;
    /** Whether a bar or an icon stands on the cell without its figure. */
    readonly hidesText: (row: PivotDisplayRow, valueColumn: number) => boolean;
    /** How many rules the source could not judge, since it answered only some of the rows. */
    readonly unjudged: number;
}

/** What the Conditional Formats of a report's layout paint, or `undefined` where it has none. Each cell is judged once while its row is held. */
export function reportFormats(metadata: PivotReportMetadata, says: IconWords): ReportFormats | undefined {
    const { layout, valueColumns, conditionalScales } = metadata;
    if (layout.values.every(value => value.conditionalFormats === undefined)) return undefined;
    // A source of another make may answer a report without them: its rules are then said to be unjudged, never judged by nothing.
    const rules = layout.values.map(({ conditionalFormats = [] }, valueField) => conditionalFormats.map((rule, i) => ({
        rule, numbers: rule.kind === 'cell' || rule.kind === 'error' ? [] : conditionalScales?.find(scale => scale.valueField === valueField && scale.rule === i)?.numbers,
    })));
    const judged = rules.map(own => own.filter((rule): rule is Judged => rule.numbers !== undefined));
    const hasColumns = layout.columns.length > 0;
    const totals = valueColumns.map(({ role }) => pivotIsTotalColumn(role, hasColumns));
    const painted = new WeakMap<PivotDisplayRow, (Painted | undefined)[]>();
    const at = (row: PivotDisplayRow, column: number): Painted => {
        const value = row.values[column];
        if (value === undefined) return plain;
        let cells = painted.get(row);
        if (cells === undefined) painted.set(row, cells = []);
        const held = cells[column];
        if (held !== undefined) return held;
        // The Value Field a cell shows: its row's, its column's, or the one there is.
        const inColumn = elementAt(valueColumns, column).valueField;
        const valueField = row.valueField >= 0 ? row.valueField : inColumn >= 0 ? inColumn : 0;
        const made = paintOf(elementAt(judged, valueField), value, elementAt(totals, column) || pivotIsTotalRow(row.role, row.labels, layout.form), says);
        cells[column] = made;
        return made;
    };
    return Object.freeze({
        look: (row: PivotDisplayRow, column: number) => at(row, column).look,
        hidesText: (row: PivotDisplayRow, column: number) => at(row, column).hidesText,
        unjudged: rules.flat().length - judged.flat().length,
    });
}
