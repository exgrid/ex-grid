// A worksheet's conditional formats as its file writes them (ECMA-376 Part 1, §18.3.1.18 and §18.3.1.10), as
// ExGrid.Data.Xlsx's records hold them: a rule's type, its operands as stored Formulas, and the differential format it
// paints with. Nothing here judges a cell.

import { maxColumns, maxRows, parseCell } from './cell-reference';
import type { XlsxBorder, XlsxColor, XlsxFill, XlsxUnderline } from './styles';

/** What a conditional format's rule judges by (ECMA-376 `ST_CfType`), of the types the file layer reads: every one but
 * data bars and icon sets. */
export type XlsxConditionalFormatType =
    /** The cell's value against one operand, or two, by `operator`. */
    | 'cellIs'
    /** A Formula that is true. */
    | 'expression'
    /** A colour between the points of `colorScale`. */
    | 'colorScale'
    /** The top (or `bottom`) `rank` values, or as many `percent` of them. */
    | 'top10'
    /** Above (or not `aboveAverage`) the average, or `stdDev` standard deviations from it. */
    | 'aboveAverage'
    /** A value no other cell of the ranges holds. */
    | 'uniqueValues'
    /** A value another cell of the ranges holds too. */
    | 'duplicateValues'
    /** Text that holds `text`. */
    | 'containsText'
    /** Text that does not hold `text`. */
    | 'notContainsText'
    /** Text that begins with `text`. */
    | 'beginsWith'
    /** Text that ends with `text`. */
    | 'endsWith'
    /** A blank cell, or one of spaces. */
    | 'containsBlanks'
    /** A cell not blank. */
    | 'notContainsBlanks'
    /** An Error Value. */
    | 'containsErrors'
    /** No Error Value. */
    | 'notContainsErrors'
    /** A date in `timePeriod`. */
    | 'timePeriod';

/** What a `cellIs` rule compares by (ECMA-376 `ST_ConditionalFormattingOperator`); `between` and `notBetween` take two operands. */
export type XlsxConditionalOperator =
    | 'lessThan' | 'lessThanOrEqual' | 'equal' | 'notEqual' | 'greaterThanOrEqual' | 'greaterThan' | 'between' | 'notBetween';

/** The dates a `timePeriod` rule names, relative to the day (ECMA-376 `ST_TimePeriod`). */
export type XlsxTimePeriod =
    | 'today' | 'yesterday' | 'tomorrow' | 'last7Days' | 'thisMonth' | 'lastMonth' | 'nextMonth' | 'thisWeek' | 'lastWeek' | 'nextWeek';

/** What a colour scale's point stands at (ECMA-376 `ST_CfvoType`). */
export type XlsxColorScalePointType = 'num' | 'percent' | 'max' | 'min' | 'formula' | 'percentile';

/** One point of a colour scale (`<cfvo>` and its `<color>`): where it stands, and the colour there. */
export interface XlsxColorScalePoint {
    /** What it stands at. */
    readonly type: XlsxColorScalePointType;
    /** The number, or the Formula, it stands at, as the file writes it; left out for `min` and `max`. A `num`, `percent` or
     * `percentile` may hold a Formula too, which Excel writes where a Reference is typed for one. */
    readonly value?: string;
    /** The colour at it. */
    readonly color: XlsxColor;
}

/** What of a font a differential format changes (`<font>` of a `<dxf>`), each part left out where it changes none. A
 * typeface and a size, which Excel does not let a conditional format change, are not read. */
export interface XlsxDifferentialFont {
    /** Whether it is bold. */
    readonly bold?: boolean;
    /** Whether it is italic. */
    readonly italic?: boolean;
    /** How it is underlined; `none` takes an underline away. */
    readonly underline?: XlsxUnderline;
    /** Whether it is struck through. */
    readonly strike?: boolean;
    /** Its colour. */
    readonly color?: XlsxColor;
}

/** A differential format (`<dxf>`; ECMA-376 Part 1, §18.8.14): the parts of a cell's format a conditional format changes, each
 * left out where it changes none. */
export interface XlsxDifferentialFormat {
    /** The Number Format's code. */
    readonly numberFormat?: string;
    /** The font's parts. */
    readonly font?: XlsxDifferentialFont;
    /** The fill, as the file writes it: Excel paints a solid one, or one whose `pattern` is null because the file names none,
     * in its `background`, not in its `foreground` as a cell format's. */
    readonly fill?: XlsxFill;
    /** The borders; an edge of no style changes none. */
    readonly border?: XlsxBorder;
}

/**
 * One rule of a worksheet's conditional formatting (`<cfRule>`), as a sheet's reader gives it and a sheet writer's
 * `addConditionalFormat` writes it. What a rule of its `type` does not take is left out.
 */
export interface XlsxConditionalFormat {
    /** The ranges it covers, as `sqref` writes them: `A1:B7 D4`. */
    readonly reference: string;
    /** What it judges by. */
    readonly type: XlsxConditionalFormatType;
    /** Its place in the order the sheet's rules are judged, from 1: where two rules set one part, the lower number's stands. */
    readonly priority: number;
    /** Whether the rules after it are not judged for a cell it holds on; false when left out. */
    readonly stopIfTrue?: boolean;
    /** What a `cellIs` rule compares by. */
    readonly operator?: XlsxConditionalOperator;
    /** Its Formulas as stored, without the leading `=`, written for the first cell of its ranges: a `cellIs` rule's operands,
     * an `expression`'s Formula, and the Formula Excel writes beside a rule about text, a date, a blank or an Error Value. */
    readonly formulas?: readonly string[];
    /** The text a rule about text looks for; left out where the file writes only its Formula. */
    readonly text?: string;
    /** The dates a `timePeriod` rule names. */
    readonly timePeriod?: XlsxTimePeriod;
    /** How many values, or how many percent of them, a `top10` rule takes. */
    readonly rank?: number;
    /** Whether a `top10` rule's `rank` is a percentage; false when left out. */
    readonly percent?: boolean;
    /** Whether a `top10` rule takes the lowest values; false when left out. */
    readonly bottom?: boolean;
    /** Whether an `aboveAverage` rule holds above the average, rather than below it; true when left out. */
    readonly aboveAverage?: boolean;
    /** Whether an `aboveAverage` rule holds at the average too; false when left out. */
    readonly equalAverage?: boolean;
    /** How many standard deviations from the average an `aboveAverage` rule holds past; none when left out. */
    readonly stdDev?: number;
    /** A `colorScale` rule's points, two or three, from the lowest. */
    readonly colorScale?: readonly XlsxColorScalePoint[];
    /** What it paints a cell with where it holds; none when left out, as a rule that only stops the ones after it has. */
    readonly format?: XlsxDifferentialFormat;
    /** Whether it stands in the worksheet's extension list (`extLst`), where Excel writes a rule whose Formula reads another
     * sheet; false when left out. */
    readonly isExtension?: boolean;
}

/**
 * A worksheet's conditional formats as read (`XlsxSheetReader.conditionalFormats`): the rules the model holds, in the file's
 * order, and the names of what else the file holds, each once: `dataBar` and `iconSet` (a rule of that type), `dxf` (a rule
 * whose differential format the styles do not hold, or hold a part of that cannot be read), and `cfRule` (a rule whose type,
 * ranges, priority, operands or points are not ones the model has).
 */
export interface XlsxConditionalFormatsRead {
    /** The rules, in the file's order, those of the extension list last. */
    readonly formats: readonly XlsxConditionalFormat[];
    /** What the file holds that `formats` does not. */
    readonly notRead: readonly string[];
}

/** The types the file layer reads. @internal */
export const conditionalFormatTypes: readonly XlsxConditionalFormatType[] = [
    'cellIs', 'expression', 'colorScale', 'top10', 'aboveAverage', 'uniqueValues', 'duplicateValues', 'containsText', 'notContainsText',
    'beginsWith', 'endsWith', 'containsBlanks', 'notContainsBlanks', 'containsErrors', 'notContainsErrors', 'timePeriod',
];

/** @internal */
export const conditionalOperators: readonly XlsxConditionalOperator[] = [
    'lessThan', 'lessThanOrEqual', 'equal', 'notEqual', 'greaterThanOrEqual', 'greaterThan', 'between', 'notBetween',
];

/** @internal */
export const timePeriods: readonly XlsxTimePeriod[] = [
    'today', 'yesterday', 'tomorrow', 'last7Days', 'thisMonth', 'lastMonth', 'nextMonth', 'thisWeek', 'lastWeek', 'nextWeek',
];

/** @internal */
export const colorScalePointTypes: readonly XlsxColorScalePointType[] = ['num', 'percent', 'max', 'min', 'formula', 'percentile'];

/** Whether `reference` is ranges of a sheet as `sqref` writes them: `A1`, or `A1:B7 D4`. @internal */
export function isRanges(reference: string): boolean {
    return reference !== '' && reference.split(' ').every(range => {
        const corners = range.split(':').map(parseCell);
        const [first, last] = corners;
        if (first === undefined || corners.length > 2 || first.row >= maxRows || first.column >= maxColumns) return false;
        return corners.length === 1 || (last !== undefined && last.row >= first.row && last.column >= first.column && last.row < maxRows && last.column < maxColumns);
    });
}

/**
 * How a rule's shape is wrong for its type, or `undefined` where it is right: an operator and one operand, or two, for
 * `cellIs`; one Formula for `expression`; two or three points for `colorScale`, and so on. @internal
 */
export function whyNotAConditionalFormat(format: XlsxConditionalFormat): string | undefined {
    if (typeof format.reference !== 'string' || !isRanges(format.reference)) return 'covers no ranges of the sheet';
    if (!Number.isInteger(format.priority) || format.priority < 1) return 'has no priority from 1';
    const formulas = format.formulas === undefined ? 0 : format.formulas.length;
    switch (format.type) {
        case 'cellIs': {
            if (format.operator === undefined || !conditionalOperators.includes(format.operator)) return 'compares by no operator a file knows';
            const operands = format.operator === 'between' || format.operator === 'notBetween' ? 2 : 1;
            return formulas === operands ? undefined : `has ${String(formulas)} operands where its operator takes ${String(operands)}`;
        }
        case 'expression':
            return formulas === 1 ? undefined : 'has no one Formula';
        case 'colorScale': {
            const points = format.colorScale === undefined ? [] : format.colorScale;
            if (points.length < 2 || points.length > 3) return 'has not two points or three';
            return points.every(point => colorScalePointTypes.includes(point.type) && (point.type === 'min' || point.type === 'max' || point.value !== undefined))
                ? undefined : 'has a point that stands nowhere';
        }
        case 'top10':
            return format.rank !== undefined && Number.isInteger(format.rank) && format.rank >= 1 ? undefined : 'has no rank from 1';
        case 'aboveAverage':
            return format.stdDev === undefined || (Number.isInteger(format.stdDev) && format.stdDev >= 0) ? undefined : 'has no whole number of standard deviations';
        case 'containsText':
        case 'notContainsText':
        case 'beginsWith':
        case 'endsWith':
            return formulas > 0 || format.text !== undefined ? undefined : 'names no text';
        case 'timePeriod':
            return format.timePeriod !== undefined && timePeriods.includes(format.timePeriod) ? undefined : 'names no period a file knows';
        case 'uniqueValues':
        case 'duplicateValues':
        case 'containsBlanks':
        case 'notContainsBlanks':
        case 'containsErrors':
        case 'notContainsErrors':
            return undefined;
        default:
            return 'is of no type a file is written with';
    }
}
