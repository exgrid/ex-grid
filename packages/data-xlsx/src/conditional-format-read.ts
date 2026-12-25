// A worksheet's conditional formatting and the differential formats it paints with, read whole, as ExGrid.Data.Xlsx's
// ConditionalFormatRead reads them. It changes how cells look and no Value, so a rule the model has no place for is named
// and left out, and never refuses the file.

import {
    colorScalePointTypes, conditionalFormatTypes, conditionalOperators, conditionalValueTypes, dataBarAxisPositions, dataBarDirections, iconSetTypes,
    timePeriods, whyNotAConditionalFormat,
    type XlsxColorScalePoint, type XlsxConditionalFormat, type XlsxConditionalFormatsRead, type XlsxConditionalValue, type XlsxDataBar,
    type XlsxDifferentialFont, type XlsxDifferentialFormat, type XlsxIcon, type XlsxIconSet,
} from './conditional-format';
import { parseDigits, parseDouble, parseHex32 } from '../../shared/src/invariant';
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
    /** The identifier a data bar of the worksheet's own is joined by to its part of the extension list, beside each rule. */
    readonly #joins: (string | undefined)[] = [];
    /** What the extension list says of a data bar whose rule is the worksheet's own, by its identifier; `undefined` where it cannot be read. */
    readonly #extended = new Map<string, ExtendedDataBar | undefined>();
    readonly #notRead: string[] = [];
    readonly #differential: readonly DifferentialFormatRead[];

    constructor(differential: readonly DifferentialFormatRead[]) {
        this.#differential = differential;
    }

    /** What is read so far, a list of its own. */
    get read(): XlsxConditionalFormatsRead {
        const formats: XlsxConditionalFormat[] = [];
        const notRead = [...this.#notRead];
        for (const [i, format] of this.#formats.entries()) {
            const id = this.#joins[i];
            if (id === undefined || format.dataBar === undefined || !this.#extended.has(id)) {
                formats.push(format);
                continue;
            }
            // The extension's part decides, and leaves the colour to the worksheet's.
            const extended = this.#extended.get(id);
            const joined = extended === undefined ? undefined : Object.freeze({ ...format, dataBar: Object.freeze({ color: format.dataBar.color, ...extended }) });
            if (joined !== undefined && whyNotAConditionalFormat(joined) === undefined) formats.push(joined);
            else if (!notRead.includes('dataBar')) notRead.push('dataBar');
        }
        return Object.freeze({ formats: Object.freeze(formats), notRead: Object.freeze(notRead) });
    }

    /** How far the reading is, to go back to where a step of the worksheet's is read again. */
    get mark(): readonly [number, number] {
        return [this.#formats.length, this.#notRead.length];
    }

    /** Goes back to `mark`. */
    rewind([formats, notRead]: readonly [number, number]): void {
        this.#formats.length = formats;
        this.#joins.length = formats;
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
        if (isExtension && priority === undefined) {
            const id = attribute('id');
            if (written === 'dataBar' && id !== undefined) this.#extended.set(id, extendedDataBarOf(child(element, 'dataBar')));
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
        const dataBar = type === 'dataBar' ? dataBarOf(child(element, 'dataBar'), isExtension) : undefined;
        const iconSet = type === 'iconSet' ? iconSetOf(child(element, 'iconSet')) : undefined;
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
            ...(dataBar === undefined ? {} : { dataBar }),
            ...(iconSet === undefined ? {} : { iconSet }),
            ...(format === undefined ? {} : { format }),
            ...(isExtension ? { isExtension: true } : {}),
        };
        if (whyNotAConditionalFormat(read) !== undefined) {
            this.#skip(type === 'dataBar' || type === 'iconSet' ? type : 'cfRule');
            return;
        }
        this.#formats.push(Object.freeze(read));
        this.#joins.push(type === 'dataBar' && !isExtension ? extensionIdOf(element) : undefined);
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

/** The identifier a rule's own extension list gives it (`<x14:id>`), or `undefined` for none. */
function extensionIdOf(rule: WholeElement): string | undefined {
    return child(rule, 'extLst')?.children.flatMap(ext => ext.children).find(c => c.name === 'id')?.text;
}

/** Where a `<cfvo>` stands, or `undefined` for a type no file knows. */
function valueOf(stand: WholeElement): XlsxConditionalValue | undefined {
    const type = conditionalValueTypes.find(t => t === stand.attributes.get('type'));
    if (type === undefined) return undefined;
    // The worksheet's own writes what it stands at as an attribute, the extension list's as a Formula inside it.
    const written = stand.attributes.get('val') ?? child(stand, 'f')?.text;
    const isAlone = type === 'min' || type === 'max' || type === 'autoMin' || type === 'autoMax';
    const gte = stand.attributes.get('gte');
    return Object.freeze({
        type, ...(written === undefined || isAlone ? {} : { value: decodeXString(written) }), ...(gte === undefined || bool(gte) ? {} : { greaterOrEqual: false }),
    });
}

/** What the extension list says of a data bar; the colour is the worksheet's where it names none. */
type ExtendedDataBar = Omit<XlsxDataBar, 'color'> & { readonly color?: XlsxColor };

/** A rule's data bar: as Excel 2007 wrote it, which shows no axis, or whole in the extension list. */
function dataBarOf(element: WholeElement | undefined, isExtension: boolean): XlsxDataBar | undefined {
    if (element === undefined) return undefined;
    if (isExtension) {
        const extended = extendedDataBarOf(element);
        return extended?.color === undefined ? undefined : { ...extended, color: extended.color };
    }
    const ends = endsOf(element);
    const lengths = lengthsOf(element);
    const written = child(element, 'color');
    const color = written === undefined ? undefined : tryColor(written);
    if (ends === undefined || lengths === undefined || color === undefined) return undefined;
    return Object.freeze({ ...ends, color, ...lengths, ...shownOf(element), axisPosition: 'none' });
}

function extendedDataBarOf(element: WholeElement | undefined): ExtendedDataBar | undefined {
    if (element === undefined) return undefined;
    const attribute = (name: string): string | undefined => element.attributes.get(name);
    const ends = endsOf(element);
    const lengths = lengthsOf(element);
    const axis = attribute('axisPosition');
    const axisPosition = axis === undefined ? 'automatic' : dataBarAxisPositions.find(a => a === axis);
    const way = attribute('direction');
    const direction = way === undefined ? 'context' : dataBarDirections.find(d => d === way);
    if (ends === undefined || lengths === undefined || axisPosition === undefined || direction === undefined) return undefined;
    // A colour the file writes and that cannot be read is not one it leaves out.
    const written = ['fillColor', 'borderColor', 'negativeFillColor', 'negativeBorderColor', 'axisColor'].map(name => child(element, name));
    const [color, borderColor, negativeColor, negativeBorderColor, axisColor] = written.map(from => (from === undefined ? undefined : tryColor(from)));
    if (written.some(from => from !== undefined && tryColor(from) === undefined)) return undefined;
    const hasBorder = bool(attribute('border')) && borderColor !== undefined;
    const isBorderAlike = attribute('negativeBarBorderColorSameAsPositive') === undefined || bool(attribute('negativeBarBorderColorSameAsPositive'));
    return Object.freeze({
        ...ends, ...lengths, ...shownOf(element),
        ...(color === undefined ? {} : { color }),
        ...(attribute('gradient') === undefined || bool(attribute('gradient')) ? {} : { gradient: false }),
        ...(hasBorder ? { borderColor } : {}),
        ...(negativeColor === undefined || bool(attribute('negativeBarColorSameAsPositive')) ? {} : { negativeColor }),
        ...(!hasBorder || negativeBorderColor === undefined || isBorderAlike ? {} : { negativeBorderColor }),
        ...(axisPosition === 'automatic' ? {} : { axisPosition }),
        ...(axisColor === undefined || axisPosition === 'none' ? {} : { axisColor }),
        ...(direction === 'context' ? {} : { direction }),
    });
}

function endsOf(element: WholeElement): Pick<XlsxDataBar, 'min' | 'max'> | undefined {
    const [min, max, ...more] = element.children.filter(c => c.name === 'cfvo').map(valueOf);
    return min === undefined || max === undefined || more.length > 0 ? undefined : { min, max };
}

/** The shortest and the longest length, 10 and 90 where the file names none; `undefined` for one that is no number. */
function lengthsOf(element: WholeElement): Pick<XlsxDataBar, 'minLength' | 'maxLength'> | undefined {
    const length = (name: string, absent: number): number | undefined => {
        const written = element.attributes.get(name);
        return written === undefined ? absent : parseDigits(written);
    };
    const minLength = length('minLength', 10);
    const maxLength = length('maxLength', 90);
    if (minLength === undefined || maxLength === undefined) return undefined;
    return { ...(minLength === 0 ? {} : { minLength }), ...(maxLength === 100 ? {} : { maxLength }) };
}

/** Whether the value is shown, where the file says it is not. */
function shownOf(element: WholeElement): { readonly showValue?: false } {
    const written = element.attributes.get('showValue');
    return written === undefined || bool(written) ? {} : { showValue: false };
}

function iconSetOf(element: WholeElement | undefined): XlsxIconSet | undefined {
    if (element === undefined) return undefined;
    const written = element.attributes.get('iconSet');
    const set = written === undefined ? '3TrafficLights1' : iconSetTypes.find(t => t === written);
    const stands = element.children.filter(c => c.name === 'cfvo').map(valueOf);
    const values = stands.filter(value => value !== undefined);
    if (set === undefined || values.length !== stands.length) return undefined;
    const isCustom = bool(element.attributes.get('custom'));
    const shown = element.children.filter(c => c.name === 'cfIcon').map(iconOf);
    const icons = shown.filter(icon => icon !== undefined);
    if (isCustom && icons.length !== shown.length) return undefined;
    return Object.freeze({
        set, values: Object.freeze(values),
        // A set with icons of its own is in their order, whatever the file says of reversing it.
        ...(!isCustom && bool(element.attributes.get('reverse')) ? { reverse: true } : {}),
        ...shownOf(element),
        ...(isCustom ? { icons: Object.freeze(icons) } : {}),
    });
}

/** An icon of a set's own (`<x14:cfIcon>`), null for none, or `undefined` for one no file knows. */
function iconOf(element: WholeElement): XlsxIcon | null | undefined {
    const written = element.attributes.get('iconSet');
    if (written === 'NoIcons') return null;
    const set = iconSetTypes.find(t => t === written);
    const id = element.attributes.get('iconId');
    const index = id === undefined ? undefined : parseDigits(id);
    return set === undefined || index === undefined ? undefined : Object.freeze({ set, index });
}
