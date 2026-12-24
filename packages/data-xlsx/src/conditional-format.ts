// A worksheet's conditional formats as its file writes them (ECMA-376 Part 1, §18.3.1.18 and §18.3.1.10), as
// ExGrid.Data.Xlsx's records hold them: a rule's type, its operands as stored Formulas, and the differential format it
// paints with. Nothing here judges a cell.

import { maxColumns, maxRows, parseCell } from './cell-reference';
import type { XlsxBorder, XlsxColor, XlsxFill, XlsxUnderline } from './styles';

/** What a conditional format's rule judges by (ECMA-376 `ST_CfType`). */
export type XlsxConditionalFormatType =
    /** The cell's value against one operand, or two, by `operator`. */
    | 'cellIs'
    /** A Formula that is true. */
    | 'expression'
    /** A colour between the points of `colorScale`. */
    | 'colorScale'
    /** A bar as long as the value is large, by `dataBar`. */
    | 'dataBar'
    /** The icon of the step the value has reached, by `iconSet`. */
    | 'iconSet'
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

/** What an end of a data bar, or an icon, stands at (`<cfvo>`): as a colour scale's point does, and a data bar's end
 * automatically too, at the lowest (highest) value or 0, whichever is lower (higher), which Excel 2010 added. */
export type XlsxConditionalValueType = XlsxColorScalePointType | 'autoMin' | 'autoMax';

/** Where an end of a data bar stands, or an icon begins (`<cfvo>`). */
export interface XlsxConditionalValue {
    /** What it stands at. */
    readonly type: XlsxConditionalValueType;
    /** The number, or the Formula, it stands at, as `XlsxColorScalePoint` holds one; left out for a type that needs none. */
    readonly value?: string;
    /** Whether an icon begins at it, rather than only above it; true when left out. A data bar's end does not say. */
    readonly greaterOrEqual?: boolean;
}

/** Where a data bar's axis stands (MS-XLSX `ST_DataBarAxisPosition`). */
export type XlsxDataBarAxisPosition = 'automatic' | 'middle' | 'none';

/** Which way a data bar's positive values run (MS-XLSX `ST_DataBarDirection`). */
export type XlsxDataBarDirection = 'context' | 'leftToRight' | 'rightToLeft';

/**
 * A data bar (`<dataBar>`), with what Excel 2010 added to it in the worksheet's extension list (MS-XLSX `CT_DataBar`). A rule
 * Excel 2007 wrote, which has no such part, is read as what it shows: a gradient of no outline, no axis, and lengths of 10
 * and 90 percent unless it gives others.
 */
export interface XlsxDataBar {
    /** What the shortest bar stands for. */
    readonly min: XlsxConditionalValue;
    /** What the longest bar stands for. */
    readonly max: XlsxConditionalValue;
    /** Its colour. */
    readonly color: XlsxColor;
    /** The shortest bar in percent of the cell, a whole number; 0 when left out. */
    readonly minLength?: number;
    /** The longest bar in percent of the cell, a whole number; 100 when left out. */
    readonly maxLength?: number;
    /** Whether the value is shown beside the bar; true when left out. */
    readonly showValue?: boolean;
    /** Whether the colour is a gradient, rather than solid; true when left out. */
    readonly gradient?: boolean;
    /** The outline's colour; no outline when left out. */
    readonly borderColor?: XlsxColor;
    /** The colour of a negative value's bar; the positive one's when left out. */
    readonly negativeColor?: XlsxColor;
    /** The outline's colour on a negative value's bar; the positive one's when left out. */
    readonly negativeBorderColor?: XlsxColor;
    /** Where the axis stands; `automatic` when left out. */
    readonly axisPosition?: XlsxDataBarAxisPosition;
    /** The axis's colour; black when left out. */
    readonly axisColor?: XlsxColor;
    /** Which way positive values run; `context` when left out. */
    readonly direction?: XlsxDataBarDirection;
}

/** An icon set's name (ECMA-376 `ST_IconSetType`, and MS-XLSX's `3Stars`, `3Triangles` and `5Boxes`): it begins with how many icons it has. */
export type XlsxIconSetType =
    | '3Arrows' | '3ArrowsGray' | '3Flags' | '3TrafficLights1' | '3TrafficLights2' | '3Signs' | '3Symbols' | '3Symbols2'
    | '4Arrows' | '4ArrowsGray' | '4RedToBlack' | '4Rating' | '4TrafficLights'
    | '5Arrows' | '5ArrowsGray' | '5Rating' | '5Quarters'
    | '3Stars' | '3Triangles' | '5Boxes';

/** One icon of an icon set (MS-XLSX `CT_CfIcon`). */
export interface XlsxIcon {
    /** The set it is of. */
    readonly set: XlsxIconSetType;
    /** Which of its icons, from 0, the lowest values'. */
    readonly index: number;
}

/** An icon set (`<iconSet>`). One with `icons` of its own, or of a set Excel 2010 added, is written in the worksheet's extension list. */
export interface XlsxIconSet {
    /** The set. */
    readonly set: XlsxIconSetType;
    /** Where each of its icons begins, the lowest values' first, which Excel writes and does not read. */
    readonly values: readonly XlsxConditionalValue[];
    /** Whether the highest values take the set's first icon; false when left out. */
    readonly reverse?: boolean;
    /** Whether the value is shown beside the icon; true when left out. */
    readonly showValue?: boolean;
    /** The icons in place of the set's own, one for each, null for none; the set's own when left out. */
    readonly icons?: readonly (XlsxIcon | null)[];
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
    /** A `dataBar` rule's data bar. */
    readonly dataBar?: XlsxDataBar;
    /** An `iconSet` rule's icon set. */
    readonly iconSet?: XlsxIconSet;
    /** What it paints a cell with where it holds; none when left out, as a rule that only stops the ones after it has. */
    readonly format?: XlsxDifferentialFormat;
    /** Whether it stands in the worksheet's extension list (`extLst`), where Excel writes a rule whose Formula reads another
     * sheet; false when left out. */
    readonly isExtension?: boolean;
}

/**
 * A worksheet's conditional formats as read (`XlsxSheetReader.conditionalFormats`): the rules the model holds, in the file's
 * order, and the names of what else the file holds, each once: `dataBar` and `iconSet` (a rule of that type whose ends, steps,
 * colours or lengths are not ones the model has), `dxf` (a rule whose differential format the styles do not hold, or hold a part of that cannot be read), and `cfRule` (a rule whose type,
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
    'cellIs', 'expression', 'colorScale', 'dataBar', 'iconSet', 'top10', 'aboveAverage', 'uniqueValues', 'duplicateValues', 'containsText', 'notContainsText',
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

/** @internal */
export const conditionalValueTypes: readonly XlsxConditionalValueType[] = [...colorScalePointTypes, 'autoMin', 'autoMax'];

/** @internal */
export const dataBarAxisPositions: readonly XlsxDataBarAxisPosition[] = ['automatic', 'middle', 'none'];

/** @internal */
export const dataBarDirections: readonly XlsxDataBarDirection[] = ['context', 'leftToRight', 'rightToLeft'];

/** The sets Excel 2007 has. @internal */
export const iconSetTypes2007: readonly XlsxIconSetType[] = [
    '3Arrows', '3ArrowsGray', '3Flags', '3TrafficLights1', '3TrafficLights2', '3Signs', '3Symbols', '3Symbols2',
    '4Arrows', '4ArrowsGray', '4RedToBlack', '4Rating', '4TrafficLights', '5Arrows', '5ArrowsGray', '5Rating', '5Quarters',
];

/** @internal */
export const iconSetTypes: readonly XlsxIconSetType[] = [...iconSetTypes2007, '3Stars', '3Triangles', '5Boxes'];

/** Whether a rule is written in the worksheet's extension list: one marked so, and an icon set Excel 2007 does not have. @internal */
export function standsInExtension({ isExtension, iconSet }: XlsxConditionalFormat): boolean {
    return isExtension === true || (iconSet !== undefined && (iconSet.icons !== undefined || !iconSetTypes2007.includes(iconSet.set)));
}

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
        case 'dataBar':
            return format.dataBar === undefined ? 'has no data bar' : whyNotADataBar(format.dataBar);
        case 'iconSet':
            return format.iconSet === undefined ? 'has no icon set' : whyNotAnIconSet(format.iconSet);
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

/** Whether a place stands somewhere: every type but these four holds a number or a Formula. */
function stands(value: XlsxConditionalValue): boolean {
    const isAlone = value.type === 'min' || value.type === 'max' || value.type === 'autoMin' || value.type === 'autoMax';
    return conditionalValueTypes.includes(value.type) && (isAlone || value.value !== undefined);
}

function whyNotADataBar(bar: XlsxDataBar): string | undefined {
    if (!stands(bar.min) || !stands(bar.max) || bar.min.type === 'max' || bar.min.type === 'autoMax' || bar.max.type === 'min' || bar.max.type === 'autoMin') {
        return 'has a data bar with an end that stands nowhere';
    }
    const { minLength = 0, maxLength = 100 } = bar;
    if (!Number.isInteger(minLength) || !Number.isInteger(maxLength) || minLength < 0 || maxLength > 100 || minLength > maxLength) {
        return 'has a data bar whose lengths are not percents from 0 to 100, the shortest first';
    }
    if (bar.axisPosition !== undefined && !dataBarAxisPositions.includes(bar.axisPosition)) return 'has a data bar whose axis stands nowhere a file knows';
    return bar.direction === undefined || dataBarDirections.includes(bar.direction) ? undefined : 'has a data bar that runs no way a file knows';
}

function whyNotAnIconSet({ set, values, icons }: XlsxIconSet): string | undefined {
    if (!iconSetTypes.includes(set)) return 'has an icon set no file knows';
    const count = Number(set.charAt(0));
    if (values.length !== count) return `has ${String(values.length)} steps where its icon set takes ${String(count)}`;
    if (!values.every((value, i) => conditionalValueTypes.includes(value.type) && (i === 0 || (value.value !== undefined && stepTypes.includes(value.type))))) {
        return 'has an icon that begins nowhere';
    }
    if (icons === undefined) return undefined;
    const isKnown = (icon: XlsxIcon | null): boolean => icon === null
        || (iconSetTypes.includes(icon.set) && Number.isInteger(icon.index) && icon.index >= 0 && icon.index < Number(icon.set.charAt(0)));
    return icons.length === count && icons.every(isKnown) ? undefined : 'has icons no file knows';
}

const stepTypes: readonly XlsxConditionalValueType[] = ['num', 'percent', 'formula', 'percentile'];
