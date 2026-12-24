// A Sheet's Conditional Formats across a file (ADR-0770 section 6), as ExSheet.Xlsx's ConditionalFormatFile carries them:
// each of Excel's rules that ExSheet has, in the order the file judges them, with the look it paints, both ways. What has no
// place in a Sheet is left out and said, and never refuses the file: it changes how a cell looks, and no Value.

import {
    automaticColor, noBorderEdge, rgbColor,
    type XlsxBorder, type XlsxBorderEdge, type XlsxColor, type XlsxColorScalePoint, type XlsxColorScalePointType, type XlsxConditionalFormat, type XlsxConditionalFormatsRead,
    type XlsxConditionalFormatType, type XlsxConditionalValue, type XlsxDataBar, type XlsxDifferentialFont, type XlsxDifferentialFormat, type XlsxIconSet,
} from '@ex-grid/data-xlsx';
import {
    BorderLine, CellAddress, CellColour, CellFill, CellRange, ConditionalFormat, ConditionalLook, Culture, DataBar, Entry, FormulaSyntaxError, IconSet,
    NumberFormat,
    type ColourScalePoint, type ConditionTextOperator, type DataBarEnd, type FormatCondition, type IconStep, type ScalePlace,
} from '@ex-grid/sheet-engine';
import { parseDouble, roundTrip } from './invariant';
import { defined, unreachable } from './must';
import { differentialCode } from './number-formats';
import { readStoredFormula } from './stored-formula';
import { fileLineStyle, lineStyle } from './style-reading';

/**
 * What of a worksheet's conditional formatting ExSheet does not carry (`NotCarried.detail`): a data bar (`dataBar`) or an icon
 * set (`iconSet`) with an end, a step, a colour or a length that is none, a rule about standard deviations (`stdDev`), one whose Formula ExSheet cannot read (`formula`), any other
 * rule it has no place for (`rule`), and a part of a look (`look`), whose rule is carried without it.
 */
export type ConditionalFormatNotCarried = 'dataBar' | 'iconSet' | 'stdDev' | 'formula' | 'rule' | 'look';

/** The Conditional Formats read from a file, and what of them the Open Report says. */
export interface FileConditionalFormats {
    /** The rules, the first judged first. */
    readonly formats: readonly ConditionalFormat[];
    /** What is not carried, each once. */
    readonly notCarried: readonly ConditionalFormatNotCarried[];
    /** Whether a colour of theirs names the workbook's theme. */
    readonly namesTheme: boolean;
}

/** What a rule about text asks, by the file's type. */
const textOperators = {
    containsText: 'contains', notContainsText: 'notContains', beginsWith: 'beginsWith', endsWith: 'endsWith',
} as const satisfies Partial<Record<XlsxConditionalFormatType, ConditionTextOperator>>;

/** The file's type of a rule about text. */
const textTypes: Readonly<Record<ConditionTextOperator, keyof typeof textOperators>> = {
    contains: 'containsText', notContains: 'notContainsText', beginsWith: 'beginsWith', endsWith: 'endsWith',
};

/**
 * The Sheet's Conditional Formats from what the file layer read (ADR-0770 section 6), in the order of their priority.
 * @param read - What the file layer read.
 * @param resolve - The RGB a colour of the file's names, or `undefined` for one that names none.
 * @param readable - Whether every name and function a Formula names is one ExSheet reads.
 */
export function conditionalFormatsFromFile(
    read: XlsxConditionalFormatsRead, resolve: (color: XlsxColor) => number | undefined, readable: (entry: Entry) => boolean,
): FileConditionalFormats {
    const reading = new Reading(resolve, readable);
    for (const name of read.notRead) reading.note(name === 'dataBar' || name === 'iconSet' ? name : name === 'dxf' ? 'look' : 'rule');
    // Of two rules of one priority, which Excel does not write, the file's first stands first.
    const formats = read.formats.toSorted((a, b) => a.priority - b.priority).flatMap(rule => {
        const format = reading.rule(rule);
        return format === undefined ? [] : [format];
    });
    return { formats, notCarried: reading.notCarried, namesTheme: reading.namesTheme };
}

class Reading {
    readonly notCarried: ConditionalFormatNotCarried[] = [];
    namesTheme = false;
    readonly #resolve: (color: XlsxColor) => number | undefined;
    readonly #readable: (entry: Entry) => boolean;

    constructor(resolve: (color: XlsxColor) => number | undefined, readable: (entry: Entry) => boolean) {
        this.#resolve = resolve;
        this.#readable = readable;
    }

    note(detail: ConditionalFormatNotCarried): undefined {
        if (!this.notCarried.includes(detail)) this.notCarried.push(detail);
        return undefined;
    }

    rule(rule: XlsxConditionalFormat): ConditionalFormat | undefined {
        const ranges = rule.reference.split(' ').map(rangeOf);
        const condition = this.#condition(rule, ranges);
        if (condition === undefined) return undefined;
        if (condition.kind === 'colourScale' || condition.kind === 'dataBar' || condition.kind === 'iconSet') return ConditionalFormat.of(ranges, condition);
        return ConditionalFormat.of(ranges, condition, { look: this.#look(rule.format), stopIfTrue: rule.stopIfTrue === true });
    }

    #condition(rule: XlsxConditionalFormat, ranges: readonly CellRange[]): FormatCondition | undefined {
        const formulas = rule.formulas === undefined ? [] : rule.formulas;
        const [stored] = formulas;
        switch (rule.type) {
            case 'cellIs': {
                const { operator } = rule;
                if (operator === undefined) return this.note('rule');
                const read = formulas.map(formula => this.#formula(formula));
                const [first, second] = read;
                if (first === undefined || (formulas.length > 1 && second === undefined)) return this.note('formula');
                return { kind: 'cell', operator, first, ...(second === undefined ? {} : { second }) };
            }
            case 'expression': {
                const formula = stored === undefined ? undefined : this.#formula(stored);
                return formula === undefined ? this.note('formula') : { kind: 'formula', formula };
            }
            case 'timePeriod':
                return rule.timePeriod === undefined ? this.note('rule') : { kind: 'date', period: rule.timePeriod };
            case 'top10': {
                const { rank } = rule;
                const percent = rule.percent === true;
                if (rank === undefined || rank < 1 || rank > (percent ? 100 : 1000)) return this.note('rule');
                return { kind: 'top', rank, percent, bottom: rule.bottom === true };
            }
            case 'aboveAverage':
                if (rule.stdDev !== undefined && rule.stdDev > 0) return this.note('stdDev');
                return { kind: 'average', below: rule.aboveAverage === false, orEqual: rule.equalAverage === true };
            case 'colorScale': {
                const points = (rule.colorScale === undefined ? [] : rule.colorScale).map(point => this.#point(point));
                const known = points.filter(point => point !== undefined);
                return known.length < 2 || known.length !== points.length ? undefined : { kind: 'colourScale', points: known };
            }
            case 'dataBar': {
                const bar = rule.dataBar === undefined ? this.note('dataBar') : this.#dataBar(rule.dataBar);
                return bar === undefined ? undefined : { kind: 'dataBar', bar };
            }
            case 'iconSet': {
                const icons = rule.iconSet === undefined ? this.note('iconSet') : this.#iconSet(rule.iconSet);
                return icons === undefined ? undefined : { kind: 'iconSet', icons };
            }
            case 'containsText':
            case 'notContainsText':
            case 'beginsWith':
            case 'endsWith':
                return this.#text(textOperators[rule.type], rule.text, stored, ranges);
            case 'containsBlanks': return { kind: 'blank' };
            case 'notContainsBlanks': return { kind: 'notBlank' };
            case 'containsErrors': return { kind: 'error' };
            case 'notContainsErrors': return { kind: 'notError' };
            case 'duplicateValues': return { kind: 'duplicate' };
            case 'uniqueValues': return { kind: 'unique' };
            default: return unreachable(rule.type);
        }
    }

    /**
     * A rule about text. Excel judges it by the Formula beside it, so it is one of ExSheet's only where that Formula is the one
     * its text writes; any other Formula, as one that looks for another cell's text, is a rule of its Formula.
     */
    #text(operator: ConditionTextOperator, text: string | undefined, stored: string | undefined, ranges: readonly CellRange[]): FormatCondition | undefined {
        const condition = text === undefined || text === '' ? undefined : { kind: 'text', operator, text } as const;
        if (stored === undefined) return condition === undefined ? this.note('rule') : condition;
        const formula = this.#formula(stored);
        if (formula === undefined) return this.note('formula');
        if (condition === undefined) return { kind: 'formula', formula };
        const rule = ConditionalFormat.of(ranges, condition);
        const isItsOwn = rule.judgedBy === formula
            || ((operator === 'beginsWith' || operator === 'endsWith') && canonical(counted(operator, condition.text, rule.corner.toString())) === formula);
        return isItsOwn ? condition : { kind: 'formula', formula };
    }

    /** A colour scale's point, or `undefined`, said, for one no colour scale of ExSheet's has. */
    #point(point: XlsxColorScalePoint): ColourScalePoint | undefined {
        const colour = this.#colour(point.color);
        if (colour === undefined) return this.note('rule');
        if (point.type === 'min' || point.type === 'max') return { at: point.type, colour };
        const place = this.#place(point.type, point.value, 'rule');
        return place === undefined ? undefined : { ...place, colour };
    }

    /** A place among the numbers a file writes with a number or a Formula, or `undefined`, said, for one that is neither. */
    #place(
        type: 'num' | 'percent' | 'percentile' | 'formula', written: string | undefined, detail: ConditionalFormatNotCarried,
    ): Exclude<ScalePlace, { readonly at: 'min' | 'max' }> | undefined {
        if (written === undefined) return this.note(detail);
        const number = parseDouble(written);
        if (type === 'percent' || type === 'percentile') {
            return number !== undefined && number >= 0 && number <= 100 ? { at: type, value: number } : this.note(detail);
        }
        // A number Excel was given as a Reference is written as one of type num.
        if (number !== undefined && Number.isFinite(number)) return { at: 'number', value: number };
        const formula = this.#formula(written);
        return formula === undefined ? this.note('formula') : { at: 'formula', formula };
    }

    #dataBar(bar: XlsxDataBar): DataBar | undefined {
        const end = ({ type, value }: XlsxConditionalValue): DataBarEnd | undefined => {
            if (type === 'autoMin' || type === 'autoMax') return { at: 'auto' };
            return type === 'min' || type === 'max' ? { at: type } : this.#place(type, value, 'dataBar');
        };
        const colours = [bar.color, bar.borderColor, bar.negativeColor, bar.negativeBorderColor, bar.axisColor]
            .map(color => ({ color, colour: color === undefined ? undefined : this.#colour(color) }));
        // A colour the file names and that is none would show another bar than Excel's.
        if (colours.some(({ color, colour }) => color !== undefined && colour === undefined)) return this.note('dataBar');
        const [colour, borderColour, negativeColour, negativeBorderColour, axisColour] = colours.map(each => each.colour);
        const min = end(bar.min);
        const max = end(bar.max);
        if (min === undefined || max === undefined) return undefined;
        return new DataBar({
            min, max, colour: defined(colour, 'the colour of a data bar'), gradient: bar.gradient, borderColour, negativeColour, negativeBorderColour,
            axis: bar.axisPosition, axisColour, direction: bar.direction, showsValue: bar.showValue, minLength: bar.minLength, maxLength: bar.maxLength,
        });
    }

    #iconSet({ set, values, reverse, showValue, icons }: XlsxIconSet): IconSet | undefined {
        const steps: IconStep[] = [];
        // Where the first icon begins Excel writes, and does not read.
        for (const { type, value, greaterOrEqual } of values.slice(1)) {
            if (type !== 'num' && type !== 'percent' && type !== 'percentile' && type !== 'formula') return this.note('iconSet');
            const place = this.#place(type, value, 'iconSet');
            if (place === undefined) return undefined;
            steps.push({ ...place, orEqual: greaterOrEqual !== false });
        }
        return new IconSet({ set, steps, reversed: reverse, showsValue: showValue, icons: icons?.map(icon => (icon === null ? undefined : icon)) });
    }

    /** A Formula as the engine writes it, or `undefined` for one ExSheet cannot read, or that names what it does not have. */
    #formula(stored: string): string | undefined {
        const { read, problem } = readStoredFormula(stored);
        if (problem !== 'none') return undefined;
        let entry: Entry;
        try {
            entry = formulaEntry(read);
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a Formula the engine cannot read leaves its rule out, said by name; anything else is rethrown
            if (e instanceof FormulaSyntaxError) return undefined;
            throw e;
        }
        return this.#readable(entry) ? entry.formula : undefined;
    }

    /** The RGB colour, or `undefined` for an automatic one and for one that names none. */
    #colour(color: XlsxColor): CellColour | undefined {
        const argb = this.#resolve(color);
        if (argb === undefined) return undefined;
        this.namesTheme ||= color.kind === 'theme';
        return CellColour.fromRgb(argb & 0xFFFFFF);
    }

    #look(format: XlsxDifferentialFormat | undefined): ConditionalLook {
        if (format === undefined) return ConditionalLook.none;
        const { font, fill, border } = format;
        const numberFormat = format.numberFormat === undefined ? undefined : NumberFormat.tryParseAsWritten(format.numberFormat).format;
        if (format.numberFormat !== undefined && numberFormat === undefined) this.note('look');
        if (font?.underline !== undefined && font.underline !== 'none' && font.underline !== 'single') this.note('look');
        if (border !== undefined && (border.diagonalUp || border.diagonalDown) && border.diagonal.style !== 'none') this.note('look');
        // A look sets no Automatic colour: the cell keeps its Font's own, where Excel would show it in the Ink.
        const fontColour = font?.color === undefined ? undefined : this.#colour(font.color);
        if (font?.color !== undefined && fontColour === undefined) this.note('look');
        const line = (edge: XlsxBorderEdge | undefined): BorderLine | undefined => {
            if (edge === undefined || edge.style === 'none') return undefined;
            // A line of no colour the file holds is drawn in the Ink, as a cell format's is.
            const colour = edge.color === null ? undefined : this.#colour(edge.color);
            return new BorderLine(lineStyle(edge.style), colour === undefined ? CellColour.automatic : colour);
        };
        return new ConditionalLook({
            numberFormat,
            fontColour,
            bold: font?.bold, italic: font?.italic, strikethrough: font?.strike,
            underline: font?.underline === undefined ? undefined : font.underline !== 'none',
            fill: fill === undefined ? undefined : this.#fill(fill),
            top: line(border?.top), right: line(border?.right), bottom: line(border?.bottom), left: line(border?.left),
        });
    }

    /** A solid Fill, which a differential format paints in its background colour, not in its foreground as a cell format does. */
    #fill(fill: NonNullable<XlsxDifferentialFormat['fill']>): CellFill | undefined {
        // A gradient, a pattern, and no fill at all (which Excel shows over the cell's own) are none a Conditional Look sets.
        if (fill.isGradient || (fill.pattern !== null && fill.pattern !== 'solid')) return this.note('look');
        const painted = fill.background === null ? fill.foreground : fill.background;
        const colour = painted === null ? undefined : this.#colour(painted);
        return colour === undefined ? this.note('look') : CellFill.solid(colour);
    }
}

function rangeOf(reference: string): CellRange {
    const [first, last] = reference.split(':');
    const corner = defined(CellAddress.tryParse(defined(first, 'the first corner of a range')), 'a cell the file layer read');
    return new CellRange(corner, last === undefined ? corner : defined(CellAddress.tryParse(last), 'a cell the file layer read'));
}

function formulaEntry(formula: string): Entry {
    return defined(Entry.parse(formula, Culture.invariant), 'the Entry of a Formula');
}

/** A Formula as the engine writes it. */
function canonical(formula: string): string {
    return defined(formulaEntry(formula).formula, 'the Formula of a Formula');
}

/** The Formula Excel 2007 wrote beside a rule about the text's beginning or end: the length counted, not computed. */
function counted(operator: 'beginsWith' | 'endsWith', text: string, cell: string): string {
    return `=${operator === 'beginsWith' ? 'LEFT' : 'RIGHT'}(${cell},${String(text.length)})="${text.replaceAll('"', '""')}"`;
}

/** A Formula as the file stores it, and whether it names a Sheet. */
export interface StoredRuleFormula {
    readonly text: string;
    readonly namesSheet: boolean;
}

/**
 * The Sheet's Conditional Formats as the file layer writes them, the first of priority 1 (ADR-0770 section 6). A rule whose
 * Formula names a Sheet is one of the worksheet's extension list, where Excel writes it.
 * @param formats - The rules.
 * @param culture - The Workbook's culture, whose form a look's built-in date and currency are spelled in.
 * @param stored - A Formula of a rule, with its `=`, as the file stores it, or a refusal; the second argument is the rule's corner.
 */
export function conditionalFormatsToFile(
    formats: readonly ConditionalFormat[], culture: Culture, stored: (formula: string, corner: CellAddress) => StoredRuleFormula,
): XlsxConditionalFormat[] {
    return formats.map((rule, i) => {
        const written: StoredRuleFormula[] = [];
        const store = (formula: string): string => {
            const one = stored(formula, rule.corner);
            written.push(one);
            return one.text;
        };
        const judged = conditionToFile(rule, store);
        const format = lookToFile(rule.look, culture);
        return {
            reference: rule.ranges.map(range => range.toString()).join(' '),
            ...judged,
            priority: i + 1,
            ...(rule.stopIfTrue ? { stopIfTrue: true } : {}),
            ...(format === undefined ? {} : { format }),
            ...(written.some(w => w.namesSheet) ? { isExtension: true } : {}),
        };
    });
}

/** What a rule's type and its parts are in the file. */
type JudgedInFile = Omit<XlsxConditionalFormat, 'reference' | 'priority' | 'stopIfTrue' | 'format' | 'isExtension'>;

function conditionToFile(rule: ConditionalFormat, stored: (formula: string) => string): JudgedInFile {
    const { condition } = rule;
    // The Formula Excel writes beside a rule on the cell alone is the one the engine judges by.
    const beside = (): string => defined(rule.judgedBy, 'the Formula that judges a rule on a cell');
    switch (condition.kind) {
        case 'cell':
            return { type: 'cellIs', operator: condition.operator, formulas: [condition.first, ...(condition.second === undefined ? [] : [condition.second])].map(stored) };
        case 'text': return { type: textTypes[condition.operator], text: condition.text, formulas: [stored(beside())] };
        case 'date': {
            // For a date Excel writes FLOOR, which the engine does not have, where the engine takes the cell's INT.
            const cell = rule.corner.toString();
            return { type: 'timePeriod', timePeriod: condition.period, formulas: [stored(beside().replaceAll(`INT(${cell})`, `FLOOR(${cell},1)`))] };
        }
        case 'blank': return { type: 'containsBlanks', formulas: [stored(beside())] };
        case 'notBlank': return { type: 'notContainsBlanks', formulas: [stored(beside())] };
        case 'error': return { type: 'containsErrors', formulas: [stored(beside())] };
        case 'notError': return { type: 'notContainsErrors', formulas: [stored(beside())] };
        case 'duplicate': return { type: 'duplicateValues' };
        case 'unique': return { type: 'uniqueValues' };
        case 'top': return { type: 'top10', rank: condition.rank, ...(condition.percent ? { percent: true } : {}), ...(condition.bottom ? { bottom: true } : {}) };
        case 'average': return { type: 'aboveAverage', ...(condition.below ? { aboveAverage: false } : {}), ...(condition.orEqual ? { equalAverage: true } : {}) };
        case 'formula': return { type: 'expression', formulas: [stored(condition.formula)] };
        case 'colourScale': return { type: 'colorScale', colorScale: condition.points.map(point => pointToFile(point, stored)) };
        case 'dataBar': return { type: 'dataBar', dataBar: dataBarToFile(condition.bar, stored) };
        case 'iconSet': return { type: 'iconSet', iconSet: iconSetToFile(condition.icons, stored) };
        default: return unreachable(condition);
    }
}

function pointToFile(point: ColourScalePoint, stored: (formula: string) => string): XlsxColorScalePoint {
    return { ...placeToFile(point, stored), color: colourToFile(point.colour) };
}

function placeToFile(place: ScalePlace, stored: (formula: string) => string): { readonly type: XlsxColorScalePointType; readonly value?: string } {
    switch (place.at) {
        case 'min':
        case 'max':
            return { type: place.at };
        case 'number': return { type: 'num', value: roundTrip(place.value) };
        case 'percent':
        case 'percentile':
            return { type: place.at, value: roundTrip(place.value) };
        case 'formula': return { type: 'formula', value: stored(place.formula) };
        default: return unreachable(place);
    }
}

function dataBarToFile(bar: DataBar, stored: (formula: string) => string): XlsxDataBar {
    return {
        min: bar.min.at === 'auto' ? { type: 'autoMin' } : placeToFile(bar.min, stored),
        max: bar.max.at === 'auto' ? { type: 'autoMax' } : placeToFile(bar.max, stored),
        color: colourToFile(bar.colour), minLength: bar.minLength, maxLength: bar.maxLength, showValue: bar.showsValue, gradient: bar.gradient,
        ...(bar.borderColour === undefined ? {} : { borderColor: colourToFile(bar.borderColour) }),
        ...(bar.negativeColour === undefined ? {} : { negativeColor: colourToFile(bar.negativeColour) }),
        ...(bar.negativeBorderColour === undefined ? {} : { negativeBorderColor: colourToFile(bar.negativeBorderColour) }),
        axisPosition: bar.axis, axisColor: colourToFile(bar.axisColour), direction: bar.direction,
    };
}

function iconSetToFile(icons: IconSet, stored: (formula: string) => string): XlsxIconSet {
    return {
        set: icons.set,
        // Excel writes the first icon as beginning at 0 percent.
        values: [{ type: 'percent', value: '0' }, ...icons.steps.map(step => ({ ...placeToFile(step, stored), ...(step.orEqual === false ? { greaterOrEqual: false } : {}) }))],
        reverse: icons.reversed, showValue: icons.showsValue,
        ...(icons.icons === undefined ? {} : { icons: icons.icons.map(icon => (icon === undefined ? null : icon)) }),
    };
}

function colourToFile(colour: CellColour): XlsxColor {
    return rgbColor((0xFF000000 | colour.rgb) >>> 0);
}

/** The look as a differential format, or `undefined` for one that sets nothing. */
function lookToFile(look: ConditionalLook, culture: Culture): XlsxDifferentialFormat | undefined {
    if (look.isEmpty) return undefined;
    const font: XlsxDifferentialFont = {
        ...(look.bold === undefined ? {} : { bold: look.bold }),
        ...(look.italic === undefined ? {} : { italic: look.italic }),
        ...(look.underline === undefined ? {} : { underline: look.underline ? 'single' : 'none' }),
        ...(look.strikethrough === undefined ? {} : { strike: look.strikethrough }),
        ...(look.fontColour === undefined ? {} : { color: colourToFile(look.fontColour) }),
    };
    return {
        ...(look.numberFormat === undefined ? {} : { numberFormat: differentialCode(look.numberFormat, culture) }),
        ...(Object.keys(font).length === 0 ? {} : { font }),
        ...(look.fill === undefined ? {} : { fill: { pattern: null, foreground: null, background: colourToFile(defined(look.fill.colour, 'the colour of a solid Fill')), isGradient: false } }),
        ...(look.setsBorders ? { border: bordersToFile(look) } : {}),
    };
}

function bordersToFile(look: ConditionalLook): XlsxBorder {
    return {
        left: edgeToFile(look.left), right: edgeToFile(look.right), top: edgeToFile(look.top), bottom: edgeToFile(look.bottom),
        diagonal: noBorderEdge, diagonalUp: false, diagonalDown: false,
    };
}

function edgeToFile(line: BorderLine | undefined): XlsxBorderEdge {
    return line === undefined ? noBorderEdge : { style: fileLineStyle(line.style), color: line.colour.isAutomatic ? automaticColor : colourToFile(line.colour) };
}
