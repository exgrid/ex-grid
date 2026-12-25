// A worksheet's conditional formats and the differential formats they paint with, written as ExGrid.Data.Xlsx's
// ConditionalFormatWrite writes them: a `<conditionalFormatting>` a rule after the sheet's AutoFilter, and the rules
// Excel 2007 does not read in the worksheet's extension list.

import {
    isRanges, standsInExtension, whyNotAConditionalFormat,
    type XlsxConditionalFormat, type XlsxConditionalValue, type XlsxDataBar, type XlsxDifferentialFont, type XlsxDifferentialFormat, type XlsxIconSet,
} from './conditional-format';
import { conditionalFormatIdExtension, conditionalFormatsExtension, spreadsheet2009Namespace, spreadsheetFormulaNamespace } from './names';
import { rgbColor, type XlsxBorder, type XlsxFill } from './styles';
import { writeColor, writeEdge } from './styles-writer';
import { carries, encodeXString } from './x-string';
import type { XmlTextWriter } from './xml-writer';

/** The operator a rule about text names beside its type, as Excel writes both. */
const textOperators: ReadonlyMap<string, string> = new Map([
    ['containsText', 'containsText'], ['notContainsText', 'notContains'], ['beginsWith', 'beginsWith'], ['endsWith', 'endsWith'],
]);

/** A copy of `format` that a list the caller changes afterwards cannot change, checked for what the file could not carry. */
export function checkedConditionalFormat(format: XlsxConditionalFormat, sheet: string): XlsxConditionalFormat {
    const copy: XlsxConditionalFormat = Object.freeze({
        ...format,
        ...(format.formulas === undefined ? {} : { formulas: Object.freeze([...format.formulas]) }),
        ...(format.colorScale === undefined ? {} : { colorScale: Object.freeze(format.colorScale.map(point => Object.freeze({ ...point }))) }),
        ...(format.dataBar === undefined ? {} : {
            dataBar: Object.freeze({ ...format.dataBar, min: Object.freeze({ ...format.dataBar.min }), max: Object.freeze({ ...format.dataBar.max }) }),
        }),
        ...(format.iconSet === undefined ? {} : {
            iconSet: Object.freeze({
                ...format.iconSet, values: Object.freeze(format.iconSet.values.map(value => Object.freeze({ ...value }))),
                ...(format.iconSet.icons === undefined ? {} : { icons: Object.freeze(format.iconSet.icons.map(icon => (icon === null ? null : Object.freeze({ ...icon })))) }),
            }),
        }),
        ...(format.format === undefined ? {} : { format: Object.freeze({ ...format.format }) }),
    });
    const wrong = whyNotAConditionalFormat(copy);
    if (wrong !== undefined) {
        throw new TypeError(`A conditional format of the sheet '${sheet}'${isRanges(copy.reference) ? ` over ${copy.reference}` : ''} ${wrong}.`);
    }
    const texts = [
        ...(copy.formulas === undefined ? [] : copy.formulas),
        ...(copy.text === undefined ? [] : [copy.text]),
        ...(copy.colorScale === undefined ? [] : copy.colorScale.flatMap(point => (point.value === undefined ? [] : [point.value]))),
        ...[
            ...(copy.dataBar === undefined ? [] : [copy.dataBar.min, copy.dataBar.max]), ...(copy.iconSet === undefined ? [] : copy.iconSet.values),
        ].flatMap(value => (value.value === undefined ? [] : [value.value])),
        ...(copy.format?.numberFormat === undefined ? [] : [copy.format.numberFormat]),
    ];
    const pattern = copy.format?.fill?.pattern;
    if (texts.some(text => typeof text !== 'string' || !carries(text, true)) || (pattern !== undefined && pattern !== null && !carries(pattern, false))) {
        throw new TypeError(`A conditional format of the sheet '${sheet}' over ${copy.reference} holds a character XML cannot carry: half of a surrogate pair.`);
    }
    return copy;
}

/** A rule and the index its differential format has in the styles, `null` where it paints with none. */
export interface PlacedConditionalFormat {
    readonly format: XlsxConditionalFormat;
    readonly differential: number | null;
}

/** The rules that stand in the worksheet's extension list, whole or, for a data bar of the worksheet's own, in what Excel 2010
 * added to it, each with its identity: the same workbook written twice is the same text. */
function extended(sheet: number, placed: readonly PlacedConditionalFormat[]): ReadonlyMap<XlsxConditionalFormat, string> {
    const formats = placed.map(({ format }) => format).filter(format => standsInExtension(format) || format.dataBar !== undefined);
    return new Map(formats.map((format, i) => [format, `{00000000-0000-4000-8000-${hex(sheet + 1, 4)}${hex(i + 1, 8)}}`]));
}

/** The rules of the worksheet's own, each in a `<conditionalFormatting>` of its own. */
export function writeConditionalFormats(w: XmlTextWriter, sheet: number, placed: readonly PlacedConditionalFormat[]): void {
    const ids = extended(sheet, placed);
    for (const { format, differential } of placed) {
        if (standsInExtension(format)) continue;
        w.start('conditionalFormatting');
        w.attribute('sqref', format.reference);
        w.start('cfRule');
        writeRuleAttributes(w, format, differential);
        for (const formula of format.formulas === undefined ? [] : format.formulas) w.element('formula', encodeXString(formula));
        if (format.colorScale !== undefined) {
            w.start('colorScale');
            for (const point of format.colorScale) {
                w.start('cfvo');
                w.attribute('type', point.type);
                if (point.value !== undefined) w.attribute('val', encodeXString(point.value));
                w.end();
            }
            for (const point of format.colorScale) writeColor(w, 'color', point.color);
            w.end();
        }
        if (format.dataBar !== undefined) writeDataBar2007(w, format.dataBar);
        if (format.iconSet !== undefined) writeIconSet(w, '', format.iconSet);
        const id = ids.get(format);
        if (id !== undefined) {
            w.start('extLst');
            w.start('ext');
            w.attribute('uri', conditionalFormatIdExtension);
            w.attribute('xmlns:x14', spreadsheet2009Namespace);
            w.element('x14:id', id);
            w.end();
            w.end();
        }
        w.end();
        w.end();
    }
}

/** Where a `<cfvo>` stands: the worksheet's own as an attribute, the extension list's, whose `prefix` is `x14:`, as a Formula inside it. */
function writeValue(w: XmlTextWriter, prefix: '' | 'x14:', value: XlsxConditionalValue): void {
    w.start(`${prefix}cfvo`);
    w.attribute('type', value.type);
    if (value.value !== undefined && prefix === '') w.attribute('val', encodeXString(value.value));
    if (value.greaterOrEqual === false) w.attribute('gte', '0');
    if (value.value !== undefined && prefix !== '') w.element('xm:f', encodeXString(value.value));
    w.end();
}

/** A data bar as Excel 2007 reads it: an automatic end is the lowest, or the highest, value. */
function writeDataBar2007(w: XmlTextWriter, bar: XlsxDataBar): void {
    const { minLength = 0, maxLength = 100 } = bar;
    w.start('dataBar');
    // Beside the lengths Excel 2010 gives a new data bar, 0 and 100, the 2007 rule keeps its own, 10 and 90 (MS-XLSX, CT_DataBar).
    const isNew = minLength === 0 && maxLength === 100;
    if (!isNew && minLength !== 10) w.attribute('minLength', String(minLength));
    if (!isNew && maxLength !== 90) w.attribute('maxLength', String(maxLength));
    if (bar.showValue === false) w.attribute('showValue', '0');
    writeValue(w, '', bar.min.type === 'autoMin' ? { type: 'min' } : bar.min);
    writeValue(w, '', bar.max.type === 'autoMax' ? { type: 'max' } : bar.max);
    writeColor(w, 'color', bar.color);
    w.end();
}

/** A data bar whole, or the part of it Excel 2010 added, which leaves the colour to the worksheet's own rule. */
function writeExtendedDataBar(w: XmlTextWriter, bar: XlsxDataBar, isWhole: boolean): void {
    const { minLength = 0, maxLength = 100, axisPosition = 'automatic', borderColor, negativeColor } = bar;
    const negativeBorderColor = borderColor === undefined ? undefined : bar.negativeBorderColor;
    w.start('x14:dataBar');
    w.attribute('minLength', String(minLength));
    w.attribute('maxLength', String(maxLength));
    if (bar.showValue === false) w.attribute('showValue', '0');
    if (borderColor !== undefined) w.attribute('border', '1');
    if (bar.gradient === false) w.attribute('gradient', '0');
    if (bar.direction !== undefined && bar.direction !== 'context') w.attribute('direction', bar.direction);
    if (negativeColor === undefined) w.attribute('negativeBarColorSameAsPositive', '1');
    if (negativeBorderColor !== undefined) w.attribute('negativeBarBorderColorSameAsPositive', '0');
    if (axisPosition !== 'automatic') w.attribute('axisPosition', axisPosition);
    writeValue(w, 'x14:', bar.min);
    writeValue(w, 'x14:', bar.max);
    if (isWhole) writeColor(w, 'x14:fillColor', bar.color);
    if (borderColor !== undefined) writeColor(w, 'x14:borderColor', borderColor);
    if (negativeColor !== undefined) writeColor(w, 'x14:negativeFillColor', negativeColor);
    if (negativeBorderColor !== undefined) writeColor(w, 'x14:negativeBorderColor', negativeBorderColor);
    if (axisPosition !== 'none') writeColor(w, 'x14:axisColor', bar.axisColor ?? black);
    w.end();
}

const black = rgbColor(0xFF000000);

function writeIconSet(w: XmlTextWriter, prefix: '' | 'x14:', iconSet: XlsxIconSet): void {
    w.start(`${prefix}iconSet`);
    if (iconSet.set !== '3TrafficLights1') w.attribute('iconSet', iconSet.set);
    if (iconSet.showValue === false) w.attribute('showValue', '0');
    if (iconSet.reverse === true) w.attribute('reverse', '1');
    if (iconSet.icons !== undefined) w.attribute('custom', '1');
    for (const value of iconSet.values) writeValue(w, prefix, value);
    for (const icon of iconSet.icons === undefined ? [] : iconSet.icons) {
        w.start('x14:cfIcon');
        w.attribute('iconSet', icon === null ? 'NoIcons' : icon.set);
        w.attribute('iconId', icon === null ? '0' : String(icon.index));
        w.end();
    }
    w.end();
}

/** The rules that stand in the worksheet's extension list, in an `<ext>` of their own; nothing where there are none. */
export function writeExtensionConditionalFormats(w: XmlTextWriter, sheet: number, placed: readonly PlacedConditionalFormat[],
    numberFormatId: (code: string) => number): void {
    const extensions = extended(sheet, placed);
    if (extensions.size === 0) return;
    w.start('ext');
    w.attribute('uri', conditionalFormatsExtension);
    w.attribute('xmlns:x14', spreadsheet2009Namespace);
    w.start('x14:conditionalFormattings');
    for (const [format, id] of extensions) {
        const isWhole = standsInExtension(format);
        w.start('x14:conditionalFormatting');
        w.attribute('xmlns:xm', spreadsheetFormulaNamespace);
        w.start('x14:cfRule');
        // What a data bar of the worksheet's own adds has no priority: it is no rule, and joins its rule by its identity.
        if (isWhole) writeRuleAttributes(w, format, null);
        else w.attribute('type', format.type);
        w.attribute('id', id);
        for (const formula of format.formulas === undefined ? [] : format.formulas) w.element('xm:f', encodeXString(formula));
        if (format.colorScale !== undefined) {
            w.start('x14:colorScale');
            for (const point of format.colorScale) {
                w.start('x14:cfvo');
                w.attribute('type', point.type);
                if (point.value !== undefined) w.element('xm:f', encodeXString(point.value));
                w.end();
            }
            for (const point of format.colorScale) writeColor(w, 'x14:color', point.color);
            w.end();
        }
        if (format.dataBar !== undefined) writeExtendedDataBar(w, format.dataBar, isWhole);
        if (format.iconSet !== undefined) writeIconSet(w, 'x14:', format.iconSet);
        if (format.format !== undefined) writeDifferentialFormat(w, 'x14:dxf', format.format, numberFormatId);
        w.end();
        w.element('xm:sqref', format.reference);
        w.end();
    }
    w.end();
    w.end();
}

function hex(value: number, digits: number): string {
    return value.toString(16).toUpperCase().padStart(digits, '0');
}

/** A rule's attributes, in the schema's order (`CT_CfRule`), each where it is not the schema's default. */
function writeRuleAttributes(w: XmlTextWriter, format: XlsxConditionalFormat, differential: number | null): void {
    w.attribute('type', format.type);
    if (differential !== null) w.attribute('dxfId', String(differential));
    w.attribute('priority', String(format.priority));
    if (format.stopIfTrue === true) w.attribute('stopIfTrue', '1');
    if (format.aboveAverage === false) w.attribute('aboveAverage', '0');
    if (format.percent === true) w.attribute('percent', '1');
    if (format.bottom === true) w.attribute('bottom', '1');
    const operator = format.type === 'cellIs' ? format.operator : textOperators.get(format.type);
    if (operator !== undefined) w.attribute('operator', operator);
    if (format.text !== undefined) w.attribute('text', encodeXString(format.text));
    if (format.timePeriod !== undefined) w.attribute('timePeriod', format.timePeriod);
    if (format.rank !== undefined) w.attribute('rank', String(format.rank));
    if (format.stdDev !== undefined) w.attribute('stdDev', String(format.stdDev));
    if (format.equalAverage === true) w.attribute('equalAverage', '1');
}

/** A differential format as an element named `name`: `dxf` in the styles, `x14:dxf` in an extension's rule. Its Number Format
 * is written under the id `numberFormatId` gives its code. */
export function writeDifferentialFormat(w: XmlTextWriter, name: string, format: XlsxDifferentialFormat, numberFormatId: (code: string) => number): void {
    w.start(name);
    if (format.font !== undefined) writeFont(w, format.font);
    if (format.numberFormat !== undefined) {
        w.start('numFmt');
        w.attribute('numFmtId', String(numberFormatId(format.numberFormat)));
        w.attribute('formatCode', encodeXString(format.numberFormat));
        w.end();
    }
    if (format.fill !== undefined) writeFill(w, format.fill);
    if (format.border !== undefined) writeBorder(w, format.border);
    w.end();
}

function writeFont(w: XmlTextWriter, font: XlsxDifferentialFont): void {
    const flag = (name: string, value: boolean | undefined): void => {
        if (value === undefined) return;
        w.start(name);
        // Excel writes `<b val="0"/>` to take a cell's own bold away.
        if (!value) w.attribute('val', '0');
        w.end();
    };
    w.start('font');
    flag('b', font.bold);
    flag('i', font.italic);
    flag('strike', font.strike);
    if (font.underline !== undefined) {
        w.start('u');
        if (font.underline !== 'single') w.attribute('val', font.underline);
        w.end();
    }
    if (font.color !== undefined) writeColor(w, 'color', font.color);
    w.end();
}

function writeFill(w: XmlTextWriter, fill: XlsxFill): void {
    w.start('fill');
    if (fill.isGradient) {
        w.start('gradientFill');
    } else {
        w.start('patternFill');
        if (fill.pattern !== null) w.attribute('patternType', fill.pattern);
        if (fill.foreground !== null) writeColor(w, 'fgColor', fill.foreground);
        if (fill.background !== null) writeColor(w, 'bgColor', fill.background);
    }
    w.end();
    w.end();
}

function writeBorder(w: XmlTextWriter, border: XlsxBorder): void {
    w.start('border');
    if (border.diagonalUp) w.attribute('diagonalUp', '1');
    if (border.diagonalDown) w.attribute('diagonalDown', '1');
    // An edge left out changes none of the cell's own; one written empty would take the cell's away.
    if (border.left.style !== 'none') writeEdge(w, 'left', border.left);
    if (border.right.style !== 'none') writeEdge(w, 'right', border.right);
    if (border.top.style !== 'none') writeEdge(w, 'top', border.top);
    if (border.bottom.style !== 'none') writeEdge(w, 'bottom', border.bottom);
    if (border.diagonal.style !== 'none') writeEdge(w, 'diagonal', border.diagonal);
    w.end();
}
