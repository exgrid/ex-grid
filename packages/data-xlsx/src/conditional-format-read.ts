// A worksheet's conditional formatting and the differential formats it paints with, read whole, as ExGrid.Data.Xlsx's
// ConditionalFormatRead reads them. It changes how cells look and no Value, so a rule the model has no place for is named
// and left out, and never refuses the file.

import {
    colorScalePointTypes, conditionalFormatTypes, conditionalOperators, timePeriods, whyNotAConditionalFormat,
    type XlsxColorScalePoint, type XlsxConditionalFormat, type XlsxConditionalFormatsRead, type XlsxDifferentialFont, type XlsxDifferentialFormat,
} from './conditional-format';
import { parseDigits, parseDouble, parseHex32 } from './invariant';
import {
    automaticColor, borderStyleNames, indexedColor, noBorderEdge, rgbColor, themeColor,
    type XlsxBorderEdge, type XlsxColor, type XlsxUnderline,
} from './styles';
import { bool } from './values';
import type { WholeElement } from './whole-element';
import { decodeXString } from './x-string';

/** A differential format as read, and whether every part of it that a conditional format can change was. */
export interface DifferentialFormatRead {
    readonly format: XlsxDifferentialFormat;
    readonly isWhole: boolean;
}

const underlines: readonly XlsxUnderline[] = ['none', 'single', 'double', 'singleAccounting', 'doubleAccounting'];

const child = (element: WholeElement, name: string): WholeElement | undefined => element.children.find(c => c.name === name);

/** The differential formats of the styles' `<dxfs>`, in their order. */
export function differentialFormatsOf(element: WholeElement): DifferentialFormatRead[] {
    return element.children.filter(c => c.name === 'dxf').map(differentialFormatOf);
}

function differentialFormatOf(element: WholeElement): DifferentialFormatRead {
    let isWhole = true;
    const colorOf = (from: WholeElement | undefined): XlsxColor | undefined => {
        if (from === undefined) return undefined;
        const color = tryColor(from);
        if (color === undefined) isWhole = false;
        return color;
    };
    const code = child(element, 'numFmt')?.attributes.get('formatCode');
    const font = child(element, 'font');
    const fill = child(element, 'fill');
    const border = child(element, 'border');
    const pattern = fill === undefined ? undefined : child(fill, 'patternFill');
    const edge = (...names: readonly string[]): XlsxBorderEdge => {
        const side = border?.children.find(c => names.includes(c.name));
        const written = side?.attributes.get('style');
        if (side === undefined || written === undefined || written === 'none') return noBorderEdge;
        const style = borderStyleNames.find(s => s === written);
        const color = colorOf(child(side, 'color'));
        if (style === undefined) isWhole = false;
        return style === undefined ? noBorderEdge : Object.freeze({ style, color: color === undefined ? null : color });
    };
    const patternType = pattern?.attributes.get('patternType');
    const foreground = pattern === undefined ? undefined : colorOf(child(pattern, 'fgColor'));
    const background = pattern === undefined ? undefined : colorOf(child(pattern, 'bgColor'));
    const format: XlsxDifferentialFormat = {
        ...(code === undefined ? {} : { numberFormat: decodeXString(code) }),
        ...(font === undefined ? {} : { font: fontOf(font, colorOf, () => { isWhole = false; }) }),
        ...(fill === undefined || (pattern === undefined && child(fill, 'gradientFill') === undefined) ? {} : {
            fill: Object.freeze({
                pattern: patternType === undefined ? null : patternType,
                foreground: foreground === undefined ? null : foreground,
                background: background === undefined ? null : background,
                isGradient: pattern === undefined,
            }),
        }),
        ...(border === undefined ? {} : {
            border: Object.freeze({
                left: edge('left', 'start'), right: edge('right', 'end'), top: edge('top'), bottom: edge('bottom'), diagonal: edge('diagonal'),
                diagonalUp: bool(border.attributes.get('diagonalUp')), diagonalDown: bool(border.attributes.get('diagonalDown')),
            }),
        }),
    };
    return { format: Object.freeze(format), isWhole };
}

function fontOf(element: WholeElement, colorOf: (from: WholeElement | undefined) => XlsxColor | undefined, broken: () => void): XlsxDifferentialFont {
    // An element with no `val` sets its part, as `<b/>` does; `<b val="0"/>` takes it away.
    const flag = (name: string): boolean | undefined => {
        const part = child(element, name);
        const value = part?.attributes.get('val');
        return part === undefined ? undefined : value === undefined || bool(value);
    };
    const bold = flag('b');
    const italic = flag('i');
    const strike = flag('strike');
    const u = child(element, 'u');
    const written = u?.attributes.get('val');
    const underline = u === undefined ? undefined : written === undefined ? 'single' : underlines.find(name => name === written);
    if (u !== undefined && underline === undefined) broken();
    const color = colorOf(child(element, 'color'));
    return Object.freeze({
        ...(bold === undefined ? {} : { bold }),
        ...(italic === undefined ? {} : { italic }),
        ...(underline === undefined ? {} : { underline }),
        ...(strike === undefined ? {} : { strike }),
        ...(color === undefined ? {} : { color }),
    });
}

/** The colour an element writes (`CT_Color`), or `undefined` for one that cannot be read. */
function tryColor(element: WholeElement): XlsxColor | undefined {
    const written = element.attributes.get('tint');
    const tint = written === undefined ? 0 : parseDouble(written);
    if (tint === undefined || !(tint >= -1 && tint <= 1)) return undefined;
    if (bool(element.attributes.get('auto'))) return Object.freeze({ ...automaticColor, tint });
    const rgb = element.attributes.get('rgb');
    if (rgb !== undefined) {
        const value = parseHex32(rgb);
        if (value === undefined || (rgb.length !== 6 && rgb.length !== 8)) return undefined;
        return rgbColor(rgb.length === 6 ? (0xFF000000 | value) >>> 0 : value, tint);
    }
    const slot = (name: string): number | undefined => {
        const text = element.attributes.get(name);
        return text === undefined ? undefined : parseDigits(text);
    };
    const theme = slot('theme');
    if (theme !== undefined) return themeColor(theme, tint);
    const indexed = slot('indexed');
    return indexed === undefined ? undefined : indexedColor(indexed, tint);
}

/** Reads a worksheet's conditional formatting as its elements come: `<conditionalFormatting>`, and the extension list's. */
export class ConditionalFormatsReading {
    readonly #formats: XlsxConditionalFormat[] = [];
    readonly #notRead: string[] = [];
    readonly #differential: readonly DifferentialFormatRead[];

    constructor(differential: readonly DifferentialFormatRead[]) {
        this.#differential = differential;
    }

    /** What is read so far, a list of its own. */
    get read(): XlsxConditionalFormatsRead {
        return Object.freeze({ formats: Object.freeze([...this.#formats]), notRead: Object.freeze([...this.#notRead]) });
    }

    /** How far the reading is, to go back to where a step of the worksheet's is read again. */
    get mark(): readonly [number, number] {
        return [this.#formats.length, this.#notRead.length];
    }

    /** Goes back to `mark`. */
    rewind([formats, notRead]: readonly [number, number]): void {
        this.#formats.length = formats;
        this.#notRead.length = notRead;
    }

    /** A `<conditionalFormatting>` of the worksheet's own. */
    formatting(element: WholeElement): void {
        const reference = element.attributes.get('sqref');
        for (const rule of element.children) if (rule.name === 'cfRule') this.#rule(rule, reference, false);
    }

    /** The conditional formats of the worksheet's extension list (`x14:conditionalFormattings`), where it has any. */
    extensions(extLst: WholeElement): void {
        for (const extension of extLst.children) {
            for (const formattings of extension.children.filter(e => e.name === 'conditionalFormattings')) {
                for (const formatting of formattings.children.filter(e => e.name === 'conditionalFormatting')) {
                    const reference = child(formatting, 'sqref')?.text;
                    for (const rule of formatting.children) if (rule.name === 'cfRule') this.#rule(rule, reference, true);
                }
            }
        }
    }

    #skip(name: string): void {
        if (!this.#notRead.includes(name)) this.#notRead.push(name);
    }

    #rule(element: WholeElement, sqref: string | undefined, isExtension: boolean): void {
        const attribute = (name: string): string | undefined => element.attributes.get(name);
        const written = attribute('type');
        const priority = attribute('priority');
        // What the extension list holds of a data bar whose rule is the worksheet's own: it has no priority, and is no rule.
        if (isExtension && priority === undefined) return;
        if (written === 'dataBar' || written === 'iconSet') {
            this.#skip(written);
            return;
        }
        const type = conditionalFormatTypes.find(t => t === written);
        const place = priority === undefined ? undefined : parseDigits(priority);
        if (type === undefined || place === undefined || sqref === undefined) {
            this.#skip('cfRule');
            return;
        }
        const count = (name: string): number | undefined => {
            const value = attribute(name);
            return value === undefined ? undefined : parseDigits(value);
        };
        const operator = type === 'cellIs' ? conditionalOperators.find(o => o === attribute('operator')) : undefined;
        const formulas = element.children.filter(c => c.name === (isExtension ? 'f' : 'formula')).map(c => decodeXString(c.text));
        const text = attribute('text');
        const timePeriod = timePeriods.find(p => p === attribute('timePeriod'));
        const rank = count('rank');
        const stdDev = count('stdDev');
        const points = pointsOf(child(element, 'colorScale'));
        const format = this.#format(element, isExtension);
        const read: XlsxConditionalFormat = {
            reference: sqref.split(/[ \t\r\n]+/u).filter(range => range !== '').join(' '), type, priority: place,
            ...(bool(attribute('stopIfTrue')) ? { stopIfTrue: true } : {}),
            ...(operator === undefined ? {} : { operator }),
            ...(formulas.length === 0 ? {} : { formulas: Object.freeze(formulas) }),
            ...(text === undefined ? {} : { text: decodeXString(text) }),
            ...(timePeriod === undefined ? {} : { timePeriod }),
            ...(rank === undefined ? {} : { rank }),
            ...(bool(attribute('percent')) ? { percent: true } : {}),
            ...(bool(attribute('bottom')) ? { bottom: true } : {}),
            ...(attribute('aboveAverage') === undefined || bool(attribute('aboveAverage')) ? {} : { aboveAverage: false }),
            ...(bool(attribute('equalAverage')) ? { equalAverage: true } : {}),
            ...(stdDev === undefined ? {} : { stdDev }),
            ...(points === undefined ? {} : { colorScale: points }),
            ...(format === undefined ? {} : { format }),
            ...(isExtension ? { isExtension: true } : {}),
        };
        if (whyNotAConditionalFormat(read) === undefined) this.#formats.push(Object.freeze(read));
        else this.#skip('cfRule');
    }

    /** The differential format a rule paints with: the styles' own, by its index, or the one an extension's rule holds. */
    #format(rule: WholeElement, isExtension: boolean): XlsxDifferentialFormat | undefined {
        const held = isExtension ? child(rule, 'dxf') : undefined;
        const written = rule.attributes.get('dxfId');
        if (held === undefined && written === undefined) return undefined;
        const index = written === undefined ? undefined : parseDigits(written);
        const read = held === undefined ? (index === undefined ? undefined : this.#differential[index]) : differentialFormatOf(held);
        if (read === undefined || !read.isWhole) this.#skip('dxf');
        return read?.format;
    }
}

/** A colour scale's points, each `<cfvo>` with the `<color>` of its place; `undefined` where they do not pair, or cannot be read. */
function pointsOf(scale: WholeElement | undefined): readonly XlsxColorScalePoint[] | undefined {
    if (scale === undefined) return undefined;
    const stands = scale.children.filter(c => c.name === 'cfvo');
    const colors = scale.children.filter(c => c.name === 'color').map(tryColor);
    if (stands.length !== colors.length) return undefined;
    const points: XlsxColorScalePoint[] = [];
    for (const [i, stand] of stands.entries()) {
        const type = colorScalePointTypes.find(t => t === stand.attributes.get('type'));
        const color = colors[i];
        if (type === undefined || color === undefined) return undefined;
        // The worksheet's own writes what a point stands at as an attribute, the extension list's as a Formula inside it.
        const written = stand.attributes.get('val') ?? child(stand, 'f')?.text;
        points.push(Object.freeze({ type, ...(written === undefined || type === 'min' || type === 'max' ? {} : { value: decodeXString(written) }), color }));
    }
    return Object.freeze(points);
}
