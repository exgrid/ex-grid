// What the rule dialog holds while a Conditional Format is written (ADR-0770 section 5), free of the DOM: each field as
// it is typed, the rule OK makes of them, or why it makes none, and how the Rules Manager says a rule. An operand is typed
// as into a cell, under the Sheet's culture, and held by the engine as a Formula in invariant syntax (`=5`, `="late"`).

import {
    BorderLine, CellAddress, CellColour, CellFill, CellRange, columnCount, ConditionalFormat, ConditionalLook, constantText, Entry, FormulaSyntaxError, rowCount, Value,
    type ColourScalePoint, type ConditionalLookParts, type ConditionOperator, type ConditionPeriod, type ConditionTextOperator, type Culture, type FormatCondition,
} from '@ex-grid/sheet-engine';
import { defined, unreachable } from './must';
import { readNameBoxRange } from './name-box-text';
import type {
    SheetColourScaleName, SheetRuleAverage, SheetRuleLabel, SheetRuleLook, SheetRulePreset, SheetRuleSubject, SheetRuleType, SheetWords,
} from './sheet-words';

/** A point of a colour scale as the dialog holds it: where it stands, what is typed for it, and its colour as `#RRGGBB`. */
export interface SheetRulePoint {
    readonly at: ColourScalePoint['at'];
    readonly typed: string;
    readonly colour: string;
}

/** The field of the dialog a refusal is about, where the keyboard goes. */
export type SheetRuleField = 'appliesTo' | 'first' | 'second' | 'text' | 'rank' | 'formula' | 'minimum' | 'midpoint' | 'maximum';

/** What OK makes of a draft: the rule, or why it makes none and at which field. */
export type SheetRuleTaken =
    | { readonly rule: ConditionalFormat }
    | { readonly refused: string; readonly at: SheetRuleField };

// Excel's own colours of its ready looks: Dark Red Text on Light Red and the like.
const readyColours = {
    darkRed: CellColour.fromRgb(0x9C_00_06), lightRed: CellColour.fromRgb(0xFF_C7_CE),
    darkYellow: CellColour.fromRgb(0x9C_57_00), yellow: CellColour.fromRgb(0xFF_EB_9C),
    darkGreen: CellColour.fromRgb(0x00_61_00), green: CellColour.fromRgb(0xC6_EF_CE),
} as const;
const redLine = new BorderLine('thin', readyColours.darkRed);

/** The looks the dialog offers ready, Excel's six in its order. */
export const readyLooks: readonly (readonly [Exclude<SheetRuleLook, 'custom'>, ConditionalLook])[] = Object.freeze([
    ['lightRedFillDarkRedText', new ConditionalLook({ fontColour: readyColours.darkRed, fill: CellFill.solid(readyColours.lightRed) })],
    ['yellowFillDarkYellowText', new ConditionalLook({ fontColour: readyColours.darkYellow, fill: CellFill.solid(readyColours.yellow) })],
    ['greenFillDarkGreenText', new ConditionalLook({ fontColour: readyColours.darkGreen, fill: CellFill.solid(readyColours.green) })],
    ['lightRedFill', new ConditionalLook({ fill: CellFill.solid(readyColours.lightRed) })],
    ['redText', new ConditionalLook({ fontColour: readyColours.darkRed })],
    ['redBorder', new ConditionalLook({ top: redLine, right: redLine, bottom: redLine, left: redLine })],
]);

/** Which ready look `look` is, whatever Number Format it sets beside, which the dialog has no control for; `custom` for none of them. */
export function readyLookOf(look: ConditionalLook): SheetRuleLook {
    const found = readyLooks.find(([, ready]) => lookWith(ready, { numberFormat: look.numberFormat }).equals(look));
    return found === undefined ? 'custom' : found[0];
}

/** `look` with `parts` in place of its own. */
export function lookWith(look: ConditionalLook, parts: ConditionalLookParts): ConditionalLook {
    const { numberFormat, fontColour, bold, italic, underline, strikethrough, fill, top, right, bottom, left } = look;
    return new ConditionalLook({ numberFormat, fontColour, bold, italic, underline, strikethrough, fill, top, right, bottom, left, ...parts });
}

// The colours of Excel's scales: red, yellow, green and blue, with the white and the paler yellow of its two-colour ones.
const red = 0xF8_69_6B;
const green = 0x63_BE_7B;
const blue = 0x5A_8A_C6;
const white = 0xFC_FC_FF;
const middleYellow = 0xFF_EB_84;
const paleYellow = 0xFF_EF_9C;

/** Excel's twelve colour scales in its order, each from the highest number's colour to the lowest's, as it is named. */
export const readyScales: readonly (readonly [SheetColourScaleName, readonly number[]])[] = Object.freeze([
    ['greenYellowRed', [green, middleYellow, red]],
    ['redYellowGreen', [red, middleYellow, green]],
    ['greenWhiteRed', [green, white, red]],
    ['redWhiteGreen', [red, white, green]],
    ['blueWhiteRed', [blue, white, red]],
    ['redWhiteBlue', [red, white, blue]],
    ['whiteRed', [white, red]],
    ['redWhite', [red, white]],
    ['greenWhite', [green, white]],
    ['whiteGreen', [white, green]],
    ['greenYellow', [green, paleYellow]],
    ['yellowGreen', [paleYellow, green]],
]);

/** The condition of a ready colour scale: the lowest number to the highest, through the median where it has three colours. */
export function scaleCondition(colours: readonly number[]): FormatCondition {
    const [highest, second, third] = colours.map(rgb => CellColour.fromRgb(rgb));
    const top: ColourScalePoint = { at: 'max', colour: defined(highest, 'a colour scale\'s first colour') };
    const next = defined(second, 'a colour scale\'s second colour');
    return {
        kind: 'colourScale',
        points: third === undefined ? [{ at: 'min', colour: next }, top] : [{ at: 'min', colour: third }, { at: 'percentile', value: 50, colour: next }, top],
    };
}

/** Whether two ranges share a cell. */
export function rangesMeet(a: CellRange, b: CellRange): boolean {
    return a.first.row <= b.last.row && b.first.row <= a.last.row && a.first.column <= b.last.column && b.first.column <= a.last.column;
}

/** The ranges a rule applies to, as its dialog and the Rules Manager write them: `A1:B10, D4`, whole columns `A:C`, whole rows `2:3`. */
export function rangesText(ranges: readonly CellRange[]): string {
    return ranges.map(({ first, last }) => {
        if (first.row === 0 && last.row === rowCount - 1) return `${CellAddress.columnName(first.column)}:${CellAddress.columnName(last.column)}`;
        if (first.column === 0 && last.column === columnCount - 1) return `${String(first.row + 1)}:${String(last.row + 1)}`;
        return new CellRange(first, last).toString();
    }).join(', ');
}

/** The ranges `typed` names, parted by commas, or the part of it that is none. */
function readRanges(typed: string): { readonly ranges: readonly CellRange[] } | { readonly unread: string } {
    const ranges: CellRange[] = [];
    for (const part of typed.replace(/^\s*=/u, '').split(/[,;\s]+/u).filter(text => text !== '')) {
        const range = readNameBoxRange(part);
        if (range === undefined) return { unread: part };
        ranges.push(range);
    }
    return ranges.length === 0 ? { unread: typed.trim() } : { ranges };
}

/**
 * An operand's Formula as it is typed into its field: a constant as a cell holding it opens, and anything else, one a cell
 * would read otherwise included, as the Formula it is.
 */
export function operandText(formula: string, culture: Culture): string {
    const constant = constantOf(formula);
    if (constant === undefined) return formula;
    const typed = constant.kind === 'text' ? constant.text : formula.slice(1).replace('.', culture.data.numberDecimalSeparator);
    return operandFormula(typed, culture) === formula ? typed : formula;
}

// The constant a Formula of nothing else is, `=5` and `="late"`; `undefined` for any other.
function constantOf(formula: string): Value | undefined {
    const text = /^="((?:[^"]|"")*)"$/u.exec(formula)?.[1];
    if (text !== undefined) return Value.fromText(text.replaceAll('""', '"'));
    return /^=-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u.test(formula) ? Value.fromNumber(Number(formula.slice(1))) : undefined;
}

/**
 * The Formula of what is typed for an operand, read as a cell's Entry is; `undefined` where nothing is typed. Throws a
 * FormulaSyntaxError for a Formula that cannot be read.
 */
function operandFormula(typed: string, culture: Culture): string | undefined {
    const entry = Entry.parse(typed, culture);
    if (entry?.constant === undefined) return entry?.formula;
    const text = constantText(entry.constant);
    return `=${text === undefined ? entry.constant.toString() : text}`;
}

/** The colour of a point the dialog has not been given one for: Excel's New Rule's two-colour scale, and its three. */
const newScale = {
    two: [CellColour.fromRgb(0xFF_71_28), CellColour.fromRgb(paleYellow)],
    three: [CellColour.fromRgb(red), CellColour.fromRgb(middleYellow), CellColour.fromRgb(green)],
} as const;

/** Excel's highest rank, and the highest percent, of a top or bottom rule. */
const mostRank = 1000;
const mostPercent = 100;

/** The rule dialog's fields as they stand, and the rule they make (ADR-0770 section 5). */
export class SheetRuleDraft {
    /** The ranges, as typed. */
    appliesTo: string;
    type: SheetRuleType = 'cells';
    subject: SheetRuleSubject = 'value';
    operator: ConditionOperator = 'between';
    /** The operand, or the first of two, as typed. */
    first = '';
    second = '';
    textOperator: ConditionTextOperator = 'contains';
    text = '';
    period: ConditionPeriod = 'yesterday';
    bottom = false;
    rank = '10';
    percent = false;
    average: SheetRuleAverage = 'above';
    unique = false;
    formula = '';
    /** Whether the colour scale has a midpoint. */
    threeColours = false;
    minimum: SheetRulePoint = { at: 'min', typed: '', colour: newScale.two[0].toString() };
    midpoint: SheetRulePoint = { at: 'percentile', typed: '50', colour: newScale.three[1].toString() };
    maximum: SheetRulePoint = { at: 'max', typed: '', colour: newScale.two[1].toString() };
    look: ConditionalLook = readyLook('lightRedFillDarkRedText');
    stopIfTrue = false;

    readonly #culture: Culture;

    private constructor(ranges: readonly CellRange[], culture: Culture) {
        this.appliesTo = rangesText(ranges);
        this.#culture = culture;
    }

    /** A new rule over `ranges`, on the fields a ready choice opens the dialog on; `moreRules` opens it as New Rule does. */
    static of(preset: SheetRulePreset, ranges: readonly CellRange[], culture: Culture): SheetRuleDraft {
        const draft = new SheetRuleDraft(ranges, culture);
        switch (preset) {
            case 'greaterThan': case 'lessThan': case 'between': case 'equal': draft.operator = preset; return draft;
            case 'textContains': draft.subject = 'text'; return draft;
            case 'dateOccurring': draft.subject = 'date'; return draft;
            case 'duplicate': draft.type = 'duplicate'; return draft;
            case 'top10': case 'top10Percent': case 'bottom10': case 'bottom10Percent':
                draft.type = 'top';
                draft.bottom = preset === 'bottom10' || preset === 'bottom10Percent';
                draft.percent = preset === 'top10Percent' || preset === 'bottom10Percent';
                return draft;
            case 'aboveAverage': case 'belowAverage':
                draft.type = 'average';
                draft.average = preset === 'aboveAverage' ? 'above' : 'below';
                return draft;
            case 'moreRules': return draft;
            default: return unreachable(preset);
        }
    }

    /** The dialog on a rule that stands, every field its own. */
    static from(rule: ConditionalFormat, culture: Culture): SheetRuleDraft {
        const draft = new SheetRuleDraft(rule.ranges, culture);
        const { condition } = rule;
        draft.look = rule.look;
        draft.stopIfTrue = rule.stopIfTrue;
        switch (condition.kind) {
            case 'cell':
                draft.operator = condition.operator;
                draft.first = operandText(condition.first, culture);
                draft.second = condition.second === undefined ? '' : operandText(condition.second, culture);
                return draft;
            case 'text':
                draft.subject = 'text';
                draft.textOperator = condition.operator;
                draft.text = condition.text;
                return draft;
            case 'date':
                draft.subject = 'date';
                draft.period = condition.period;
                return draft;
            case 'blank': case 'notBlank': case 'error': case 'notError':
                draft.subject = condition.kind;
                return draft;
            case 'duplicate': case 'unique':
                draft.type = 'duplicate';
                draft.unique = condition.kind === 'unique';
                return draft;
            case 'top':
                draft.type = 'top';
                draft.bottom = condition.bottom;
                draft.percent = condition.percent;
                draft.rank = String(condition.rank);
                return draft;
            case 'average':
                draft.type = 'average';
                draft.average = averageOf(condition);
                return draft;
            case 'formula':
                draft.type = 'formula';
                draft.formula = condition.formula;
                return draft;
            case 'colourScale': {
                draft.type = 'colourScale';
                draft.look = readyLook('lightRedFillDarkRedText');
                const points = condition.points.map(point => pointDraft(point, culture));
                draft.minimum = defined(points[0], 'a colour scale\'s lowest point');
                draft.maximum = defined(points.at(-1), 'a colour scale\'s highest point');
                const middle = points.length === 3 ? points[1] : undefined;
                draft.threeColours = middle !== undefined;
                if (middle !== undefined) draft.midpoint = middle;
                return draft;
            }
            default: return unreachable(condition);
        }
    }

    /** Gives the colour scale two colours or three, each point Excel's New Rule's afresh, as its dialog changes them. */
    chooseColours(three: boolean): void {
        if (three === this.threeColours) return;
        this.threeColours = three;
        const [low, high] = three ? [newScale.three[0], newScale.three[2]] : newScale.two;
        this.minimum = { at: 'min', typed: '', colour: low.toString() };
        this.midpoint = { at: 'percentile', typed: '50', colour: newScale.three[1].toString() };
        this.maximum = { at: 'max', typed: '', colour: high.toString() };
    }

    /** The cell a relative Reference typed here is written for: the corner of the ranges typed; `undefined` where they cannot be read. */
    get corner(): CellAddress | undefined {
        const read = readRanges(this.appliesTo);
        if ('unread' in read) return undefined;
        return new CellAddress(Math.min(...read.ranges.map(({ first }) => first.row)), Math.min(...read.ranges.map(({ first }) => first.column)));
    }

    /** The rule the fields make, or why they make none, said in `words`, and the field it is about. */
    take(words: SheetWords): SheetRuleTaken {
        const read = readRanges(this.appliesTo);
        if ('unread' in read) return { refused: words.ruleRefused('ranges', read.unread), at: 'appliesTo' };
        const condition = this.#condition(words);
        if ('refused' in condition) return condition;
        return {
            rule: condition.kind === 'colourScale'
                ? ConditionalFormat.of(read.ranges, condition)
                : ConditionalFormat.of(read.ranges, condition, { look: this.look, stopIfTrue: this.stopIfTrue }),
        };
    }

    #condition(words: SheetWords): FormatCondition | Refused {
        switch (this.type) {
            case 'cells': return this.#cellsCondition(words);
            case 'top': {
                const rank = Number(this.rank);
                const most = this.percent ? mostPercent : mostRank;
                if (this.rank.trim() === '' || !Number.isInteger(rank) || rank < 1 || rank > most) return { refused: words.ruleRefused('rank', String(most)), at: 'rank' };
                return { kind: 'top', rank, percent: this.percent, bottom: this.bottom };
            }
            case 'average': return {
                kind: 'average', below: this.average === 'below' || this.average === 'equalOrBelow', orEqual: this.average === 'equalOrAbove' || this.average === 'equalOrBelow',
            };
            case 'duplicate': return { kind: this.unique ? 'unique' : 'duplicate' };
            case 'formula': {
                // The field takes a Formula alone, so one typed without its `=` is given it, where Excel would take the text itself.
                const typed = this.formula.trim();
                const formula = this.#formula(typed === '' || typed.startsWith('=') ? typed : `=${typed}`, 'formula', 'formula', words);
                return typeof formula === 'string' ? { kind: 'formula', formula } : formula;
            }
            case 'colourScale': return this.#scale(words);
            default: return unreachable(this.type);
        }
    }

    #cellsCondition(words: SheetWords): FormatCondition | Refused {
        switch (this.subject) {
            case 'value': {
                const two = this.operator === 'between' || this.operator === 'notBetween';
                const first = this.#formula(this.first, 'first', two ? 'from' : 'value', words);
                if (typeof first !== 'string') return first;
                if (!two) return { kind: 'cell', operator: this.operator, first };
                const second = this.#formula(this.second, 'second', 'to', words);
                return typeof second === 'string' ? { kind: 'cell', operator: this.operator, first, second } : second;
            }
            case 'text':
                return this.text === '' ? { refused: words.ruleRefused('missing', words.rule('label.text')), at: 'text' } : { kind: 'text', operator: this.textOperator, text: this.text };
            case 'date': return { kind: 'date', period: this.period };
            case 'blank': case 'notBlank': case 'error': case 'notError': return { kind: this.subject };
            default: return unreachable(this.subject);
        }
    }

    #scale(words: SheetWords): FormatCondition | Refused {
        const points: ColourScalePoint[] = [];
        for (const at of this.threeColours ? (['minimum', 'midpoint', 'maximum'] as const) : (['minimum', 'maximum'] as const)) {
            const point = this.#point(this[at], at, words);
            if ('refused' in point) return point;
            points.push(point);
        }
        return { kind: 'colourScale', points };
    }

    #point({ at, typed, colour: hex }: SheetRulePoint, field: 'minimum' | 'midpoint' | 'maximum', words: SheetWords): ColourScalePoint | Refused {
        const colour = defined(CellColour.fromHex(hex), `the colour ${hex}`);
        switch (at) {
            case 'min': case 'max': return { at, colour };
            case 'formula': {
                const formula = this.#formula(typed, field, field, words);
                return typeof formula === 'string' ? { at, formula, colour } : formula;
            }
            case 'number': case 'percent': case 'percentile': {
                const constant = typed.trim() === '' || typed.trim().startsWith('=') ? undefined : Entry.parse(typed, this.#culture)?.constant;
                const value = constant?.kind === 'number' ? constant.number : undefined;
                if (value === undefined) return { refused: words.ruleRefused('number', words.rule(`label.${field}`)), at: field };
                if (at !== 'number' && (value < 0 || value > mostPercent)) return { refused: words.ruleRefused('percent', words.rule(`label.${field}`)), at: field };
                return { at, value, colour };
            }
            default: return unreachable(at);
        }
    }

    // The Formula of what is typed in a field, or why there is none: nothing typed, one that cannot be read, or one that
    // names a Linked Table, which a rule cannot read (ADR-0770 section 2).
    #formula(typed: string, at: SheetRuleField, label: SheetRuleLabel, words: SheetWords): string | Refused {
        let formula: string | undefined;
        try {
            formula = operandFormula(typed, this.#culture);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a Formula that cannot be read is the dialog's answer (ADR-0770 section 5); anything else is rethrown
            if (error instanceof FormulaSyntaxError) return { refused: words.formulaUnreadable(error), at };
            throw error;
        }
        if (formula === undefined) return { refused: words.ruleRefused('missing', words.rule(`label.${label}`)), at };
        for (const { table } of Entry.fromFormula(formula).parsed?.structuredReferences() ?? []) return { refused: words.ruleRefused('linkedTable', table), at }; // oxlint-disable-line ex-grid/no-stand-in-default -- a constant names no Linked Table
        return formula;
    }
}

/** Why a draft makes no rule, and at which field. */
interface Refused {
    readonly refused: string;
    readonly at: SheetRuleField;
}

/** The look of a ready name. */
export function readyLook(name: Exclude<SheetRuleLook, 'custom'>): ConditionalLook {
    return defined(readyLooks.find(([each]) => each === name), `the look ${name}`)[1];
}

function averageOf({ below, orEqual }: { readonly below: boolean; readonly orEqual: boolean }): SheetRuleAverage {
    if (orEqual) return below ? 'equalOrBelow' : 'equalOrAbove';
    return below ? 'below' : 'above';
}

function pointDraft(point: ColourScalePoint, culture: Culture): SheetRulePoint {
    const colour = point.colour.toString();
    switch (point.at) {
        case 'min': case 'max': return { at: point.at, typed: '', colour };
        case 'number': case 'percent': case 'percentile':
            return { at: point.at, typed: operandText(`=${defined(constantText(Value.fromNumber(point.value)), 'a number\'s text')}`, culture), colour };
        case 'formula': return { at: point.at, typed: point.formula, colour };
        default: return unreachable(point);
    }
}

/** What a rule asks, as the Rules Manager lists it, its operands as they are typed: `Cell Value > 5`. */
export function ruleDescription({ condition }: ConditionalFormat, words: SheetWords, culture: Culture): string {
    switch (condition.kind) {
        case 'cell':
            return words.ruleSays(condition.operator, operandText(condition.first, culture),
                ...(condition.second === undefined ? [] : [operandText(condition.second, culture)]));
        case 'text': return words.ruleSays(condition.operator, condition.text);
        case 'date': return words.ruleSays('date', words.rule(`period.${condition.period}`));
        case 'blank': case 'notBlank': case 'error': case 'notError': case 'duplicate': case 'unique': case 'colourScale': return words.ruleSays(condition.kind);
        case 'top': {
            const rank = String(condition.rank);
            if (condition.percent) return words.ruleSays(condition.bottom ? 'bottomPercent' : 'topPercent', rank);
            return words.ruleSays(condition.bottom ? 'bottom' : 'top', rank);
        }
        case 'average': return words.ruleSays(averageOf(condition));
        case 'formula': return words.ruleSays('formula', condition.formula);
        default: return unreachable(condition);
    }
}
