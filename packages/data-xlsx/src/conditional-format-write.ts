// A worksheet's conditional formats and the differential formats they paint with, written as ExGrid.Data.Xlsx's
// ConditionalFormatWrite writes them: a `<conditionalFormatting>` a rule after the sheet's AutoFilter, and the rules
// Excel 2007 does not read in the worksheet's extension list.

import { isRanges, whyNotAConditionalFormat, type XlsxConditionalFormat, type XlsxDifferentialFont, type XlsxDifferentialFormat } from './conditional-format';
import { conditionalFormatsExtension, spreadsheet2009Namespace, spreadsheetFormulaNamespace } from './names';
import type { XlsxBorder, XlsxFill } from './styles';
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

/** The rules of the worksheet's own, each in a `<conditionalFormatting>` of its own. */
export function writeConditionalFormats(w: XmlTextWriter, placed: readonly PlacedConditionalFormat[]): void {
    for (const { format, differential } of placed) {
        if (format.isExtension === true) continue;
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
        w.end();
        w.end();
    }
}

/** The worksheet's extension list, where a rule of its stands there. */
export function writeExtensionConditionalFormats(w: XmlTextWriter, sheet: number, placed: readonly PlacedConditionalFormat[],
    numberFormatId: (code: string) => number): void {
    const extensions = placed.filter(({ format }) => format.isExtension === true);
    if (extensions.length === 0) return;
    w.start('extLst');
    w.start('ext');
    w.attribute('uri', conditionalFormatsExtension);
    w.attribute('xmlns:x14', spreadsheet2009Namespace);
    w.start('x14:conditionalFormattings');
    extensions.forEach(({ format }, i) => {
        w.start('x14:conditionalFormatting');
        w.attribute('xmlns:xm', spreadsheetFormulaNamespace);
        w.start('x14:cfRule');
        writeRuleAttributes(w, format, null);
        // The rule's identity: the same workbook written twice is the same text.
        w.attribute('id', `{00000000-0000-4000-8000-${hex(sheet + 1, 4)}${hex(i + 1, 8)}}`);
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
        if (format.format !== undefined) writeDifferentialFormat(w, 'x14:dxf', format.format, numberFormatId);
        w.end();
        w.element('xm:sqref', format.reference);
        w.end();
    });
    w.end();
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
