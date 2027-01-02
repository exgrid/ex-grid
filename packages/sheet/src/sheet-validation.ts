// What the Sheet says and asks of its Data Validations (ADR-0773): the words of an Error Alert and of an Input Message, the
// cells of a Selection under one, and the fields of the Data Validation dialog with what OK makes of them, or why it makes
// nothing. An operand is typed as into a cell and shown as a cell holding it opens, a date as a date.

import {
    CellAddress, CellRange, DataValidation, entryText, NumberFormat, validationLimits, Value,
    type ConditionOperator, type Culture, type Sheet, type ValidationAlertStyle, type ValidationNumberKind, type ValidationRule,
} from '@ex-grid/sheet-engine';
import { overlaps } from '../../shared/src/cell-ranges';
import { unreachable } from './must';
import { operandFormula, operandText, typedFormula } from './sheet-rules';
import type { SheetValidationKind, SheetValidationLabel, SheetWords } from './sheet-words';

/** What a validation's Error Alert says, its own words or ExSheet's: `title` is empty where it has none. */
export function alertOf(validation: DataValidation, words: SheetWords): { readonly title: string; readonly text: string } {
    const { title, text } = validation.errorAlert;
    return { title, text: text === '' ? words.validation('default') : text };
}

/** An Error Alert as one sentence at the editor or beside a marked cell: the title on a line of its own above the text. */
export function alertSentence(validation: DataValidation, words: SheetWords): string {
    const { title, text } = alertOf(validation, words);
    return title === '' ? text : `${title}\n${text}`;
}

/** The Input Message a cell under `validation` shows while it is the Focus, its title on a line of its own, or `undefined` for none. */
export function inputMessageOf({ showsInputMessage, inputMessage: { title, text } }: DataValidation): string | undefined {
    if (!showsInputMessage || (title === '' && text === '')) return undefined;
    return [title, text].filter(part => part !== '').join('\n');
}

/** Whether a cell under `validation` has a list to drop down. */
export function hasDropDown(validation: DataValidation | undefined): boolean {
    return validation?.dropDown === true && (validation.rule.kind === 'list' || validation.rule.kind === 'listFrom');
}

/** The validations the cells of `ranges` are under, in the Sheet's order, and whether a cell of them is under none. */
export function validationsOver(sheet: Sheet, ranges: readonly CellRange[]): { readonly found: readonly DataValidation[]; readonly gaps: boolean } {
    let left = ranges;
    const found = sheet.dataValidations.filter(({ ranges: covered }) => {
        const reached = covered.some(range => left.some(each => overlaps(range, each)));
        for (const cut of covered) left = left.flatMap(each => without(each, cut));
        return reached;
    });
    return { found, gaps: left.length > 0 };
}

// The range between two corners, or none where they cross.
const part = (row1: number, column1: number, row2: number, column2: number): readonly CellRange[] =>
    (row1 > row2 || column1 > column2 ? [] : [new CellRange(new CellAddress(row1, column1), new CellAddress(row2, column2))]);

// `range` less the cells of `cut`: the rows above, what stands beside it, and the rows below.
function without(range: CellRange, cut: CellRange): readonly CellRange[] {
    if (!overlaps(range, cut)) return [range];
    const { first, last } = range;
    const top = Math.max(first.row, cut.first.row);
    const bottom = Math.min(last.row, cut.last.row);
    return [
        ...part(first.row, first.column, top - 1, last.column),
        ...part(top, first.column, bottom, cut.first.column - 1),
        ...part(top, cut.last.column + 1, bottom, last.column),
        ...part(bottom + 1, first.column, last.row, last.column),
    ];
}

/** A field of the dialog a refusal may be about. */
export type SheetValidationField = 'first' | 'second' | 'source' | 'formula';

/** What OK makes of the fields: a validation, or why none, and the field to correct. */
export type SheetValidationTaken = { readonly validation: DataValidation } | { readonly refused: string; readonly at: SheetValidationField };

// The text a date and a time are shown through, in the culture's own order: only that each is one matters here.
const dateFormat = NumberFormat.parse('yyyy-mm-dd');

/** An operand's Formula as typed into its field: a constant of a date or a time rule as the culture writes one, anything else as `operandText`'s. */
function validationOperandText(formula: string, kind: ValidationNumberKind, culture: Culture): string {
    const plain = operandText(formula, culture);
    if (kind !== 'date' && kind !== 'time') return plain;
    const constant = /^=\d+(?:\.\d+)?(?:E-?\d+)?$/u.test(formula) ? Number(formula.slice(1)) : undefined;
    if (constant === undefined) return plain;
    const typed = entryText(Value.fromNumber(constant), dateFormat, culture);
    // A time that no text the culture writes gives back exactly stays the number it is.
    return operandFormula(typed, culture) === formula ? typed : plain;
}

/** The Data Validation dialog's fields as they stand, and the validation they make (ADR-0773 section 7). */
export class SheetValidationDraft {
    kind: SheetValidationKind = 'any';
    operator: ConditionOperator = 'between';
    /** The operand, or the first of two, as typed. */
    first = '';
    second = '';
    /** A list's items, or the Formula of its source, as typed. */
    source = '';
    formula = '';
    ignoreBlank = true;
    dropDown = true;
    showsInput = true;
    inputTitle = '';
    inputText = '';
    raisesAlert = true;
    alertStyle: ValidationAlertStyle = 'stop';
    alertTitle = '';
    alertText = '';
    /** Whether OK reaches every other cell with the settings the dialog opened on. */
    alike = false;

    readonly #ranges: readonly CellRange[];
    readonly #culture: Culture;
    // A list written out, and what its field was opened with: a field left alone keeps its items, whatever parts them.
    #listed: { readonly typed: string; readonly items: readonly string[] } | undefined;

    /** @param opened The validation the fields open on, or none. */
    constructor(ranges: readonly CellRange[], culture: Culture, opened?: DataValidation) {
        this.#ranges = ranges;
        this.#culture = culture;
        if (opened !== undefined) this.#open(opened.over(ranges));
    }

    /** The cell a relative Reference is written for: the top-left corner of the ranges taken together. */
    get corner(): CellAddress {
        return new CellAddress(Math.min(...this.#ranges.map(({ first }) => first.row)), Math.min(...this.#ranges.map(({ first }) => first.column)));
    }

    /** What parts the items of a list as they are typed: what the culture's own lists use, a comma unless its numbers do. */
    get itemSeparator(): string {
        return this.#culture.data.numberDecimalSeparator === ',' ? ';' : ',';
    }

    /** Clear All: every field as a cell with no validation has it, OK's reach left as it is. */
    clear(): void {
        const { alike } = this;
        Object.assign(this, new SheetValidationDraft(this.#ranges, this.#culture), { alike });
        this.#listed = undefined;
    }

    /** Whether a field of the kind chosen holds a Formula, whose relative References are written for the corner. */
    get hasFormula(): boolean {
        const typed = this.kind === 'list' ? [this.source] : [this.first, this.second].slice(0, this.operandLabels.length);
        return this.kind === 'custom' || typed.some(text => text.trim().startsWith('='));
    }

    /** What the first operand's field is called, and the second's, by the kind and the comparison; none for no operand. */
    get operandLabels(): readonly SheetValidationLabel[] {
        const two = this.operator === 'between' || this.operator === 'notBetween';
        const up = this.operator === 'greaterThan' || this.operator === 'greaterThanOrEqual';
        const down = this.operator === 'lessThan' || this.operator === 'lessThanOrEqual';
        switch (this.kind) {
            case 'whole': case 'decimal': case 'textLength': return two ? ['minimum', 'maximum'] : [up ? 'minimum' : down ? 'maximum' : this.kind === 'textLength' ? 'length' : 'value'];
            case 'date': return two ? ['startDate', 'endDate'] : [up ? 'startDate' : down ? 'endDate' : 'date'];
            case 'time': return two ? ['startTime', 'endTime'] : [up ? 'startTime' : down ? 'endTime' : 'time'];
            case 'any': case 'list': case 'custom': return [];
            default: return unreachable(this.kind);
        }
    }

    /** The validation the fields make, or why they make none. */
    take(words: SheetWords): SheetValidationTaken {
        const rule = this.#rule(words);
        if ('refused' in rule) return rule;
        return {
            validation: DataValidation.of(this.#ranges, rule, {
                ignoreBlank: this.ignoreBlank, dropDown: this.dropDown,
                showsInputMessage: this.showsInput, inputMessage: { title: this.inputTitle, text: this.inputText },
                raisesErrorAlert: this.raisesAlert, errorAlert: { style: this.alertStyle, title: this.alertTitle, text: this.alertText },
            }),
        };
    }

    #open(validation: DataValidation): void {
        const { rule, inputMessage, errorAlert } = validation;
        this.ignoreBlank = validation.ignoreBlank;
        this.dropDown = validation.dropDown;
        this.showsInput = validation.showsInputMessage;
        this.inputTitle = inputMessage.title;
        this.inputText = inputMessage.text;
        this.raisesAlert = validation.raisesErrorAlert;
        this.alertStyle = errorAlert.style;
        this.alertTitle = errorAlert.title;
        this.alertText = errorAlert.text;
        switch (rule.kind) {
            case 'any': return;
            case 'list':
                this.kind = 'list';
                this.source = rule.items.join(this.itemSeparator);
                this.#listed = { typed: this.source, items: rule.items };
                return;
            case 'listFrom':
                this.kind = 'list';
                this.source = rule.source;
                return;
            case 'custom':
                this.kind = 'custom';
                this.formula = rule.formula;
                return;
            case 'whole': case 'decimal': case 'date': case 'time': case 'textLength':
                this.kind = rule.kind;
                this.operator = rule.operator;
                this.first = validationOperandText(rule.first, rule.kind, this.#culture);
                this.second = rule.second === undefined ? '' : validationOperandText(rule.second, rule.kind, this.#culture);
                return;
            default: unreachable(rule);
        }
    }

    #rule(words: SheetWords): ValidationRule | Refused {
        switch (this.kind) {
            case 'any': return { kind: 'any' };
            case 'list': return this.#list(words);
            case 'custom': {
                const formula = typedFormula(this.formula, words.validation('label.formula'), words, this.#culture);
                return typeof formula === 'string' ? { kind: 'custom', formula } : { ...formula, at: 'formula' };
            }
            case 'whole': case 'decimal': case 'date': case 'time': case 'textLength': return this.#compared(this.kind, words);
            default: return unreachable(this.kind);
        }
    }

    #compared(kind: ValidationNumberKind, words: SheetWords): ValidationRule | Refused {
        const [one, two] = this.operandLabels;
        if (one === undefined) throw new Error(`Internal: ${kind} compares with an operand.`);
        const first = this.#operand(this.first, 'first', kind, words.validation(`label.${one}`), words);
        if (typeof first !== 'string') return first;
        if (two === undefined) return { kind, operator: this.operator, first };
        const second = this.#operand(this.second, 'second', kind, words.validation(`label.${two}`), words);
        if (typeof second !== 'string') return second;
        const [from, to] = [first, second].map(formula => Number(formula.slice(1)));
        // Two constants the wrong way round would let nothing in, or with "not between" everything.
        if (from !== undefined && to !== undefined && from > to) {
            return { refused: words.validationRefused('order', words.validation(`label.${one}`), words.validation(`label.${two}`)), at: 'second' };
        }
        return { kind, operator: this.operator, first, second };
    }

    // An operand typed: a Formula, or a constant that is a number, as a date and a time are.
    #operand(typed: string, at: 'first' | 'second', kind: ValidationNumberKind, label: string, words: SheetWords): string | Refused {
        const formula = typedFormula(typed, label, words, this.#culture);
        if (typeof formula !== 'string') return { ...formula, at };
        if (!typed.trim().startsWith('=') && Number.isNaN(Number(formula.slice(1)))) {
            return { refused: kind === 'date' || kind === 'time' ? words.validationRefused(kind, label) : words.ruleRefused('number', label), at };
        }
        return formula;
    }

    #list(words: SheetWords): ValidationRule | Refused {
        const typed = this.source.trim();
        const label = words.validation('label.source');
        if (typed.startsWith('=')) {
            const source = typedFormula(typed, label, words, this.#culture);
            return typeof source === 'string' ? { kind: 'listFrom', source } : { ...source, at: 'source' };
        }
        const items = this.#listed?.typed === this.source ? this.#listed.items
            : typed.split(this.itemSeparator).map(item => item.trim()).filter(item => item !== '');
        if (items.length === 0) return { refused: words.ruleRefused('missing', label), at: 'source' };
        const held = items.find(item => item.includes(','));
        if (held !== undefined) return { refused: words.validationRefused('itemComma', held), at: 'source' };
        if (items.join(',').length > validationLimits.list) return { refused: words.validationRefused('listTooLong', String(validationLimits.list)), at: 'source' };
        return { kind: 'list', items };
    }
}

interface Refused {
    readonly refused: string;
    readonly at: SheetValidationField;
}
