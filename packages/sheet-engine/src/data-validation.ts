// A Sheet's Data Validations (C#'s DataValidation.cs; ADR-0773): what may be typed into the cells of its ranges, the message
// shown while one is selected, and what is done about an entry that breaks it. Immutable: a validation over other ranges, or
// with another message, is another validation.

import type { CellAddress } from './cell-address';
import type { CellRange } from './cell-range';
import { conditionOperators, type ConditionOperator } from './conditional-format';
import { parseConstant } from './constant-parser';
import type { Culture } from './culture';
import { trimWhiteSpace } from './dotnet';
import { approximatelyEqual } from './formulas/arithmetic';
import type { Node } from './formulas/nodes';
import type { Reference } from './formulas/reference';
import { wrapReference } from './formulas/reference-shift';
import type { LocalReferences, StructuralEdit } from './formulas/structural-edit';
import { textEqualityKey } from './formulas/text-order';
import { elementAt, unreachable } from './must';
import {
    checkedRuleFormula, cornerOf, distinctRanges, parsedFormula, restructuredRule, rewrittenFormula, ruleWithout, type Judging,
} from './ranged-rule';
import type { Value } from './value';

/** What a Data Validation compares with its operands (ADR-0773): a number, a whole one, a day, a time, or the length of the text. */
export type ValidationNumberKind = 'whole' | 'decimal' | 'date' | 'time' | 'textLength';

/** The kinds that compare, in the order Excel lists them. */
export const validationNumberKinds: readonly ValidationNumberKind[] = Object.freeze(['whole', 'decimal', 'date', 'time', 'textLength']);

/**
 * What a Data Validation allows (ADR-0773 section 1). An operand, a source and a Formula are Formulas in invariant syntax
 * (`=5`, `=$B$1`), their relative References written for the top-left corner of the ranges taken together.
 *
 * - `any`: any value, for a validation that has an Input Message alone.
 * - `whole`, `decimal`, `date`, `time`: a number compared with one operand, or with two for `between` and `notBetween`, and a
 *   whole one for `whole`. `textLength`: what `LEN` answers for the cell, compared so.
 * - `list`: one of the texts in `items`. `listFrom`: one of the values of the cells `source` names, or of what it computes.
 * - `custom`: what makes `formula` answer TRUE, or a number other than 0.
 */
export type ValidationRule =
    | { readonly kind: 'any' }
    | { readonly kind: ValidationNumberKind; readonly operator: ConditionOperator; readonly first: string; readonly second?: string }
    | { readonly kind: 'list'; readonly items: readonly string[] }
    | { readonly kind: 'listFrom'; readonly source: string }
    | { readonly kind: 'custom'; readonly formula: string };

/** What is done about an entry that breaks a Data Validation (ADR-0773 section 3): stopped, asked about, or told of. */
export type ValidationAlertStyle = 'stop' | 'warning' | 'information';

/** The alert styles, in the order Excel lists them. */
export const validationAlertStyles: readonly ValidationAlertStyle[] = Object.freeze(['stop', 'warning', 'information']);

/** A message of a Data Validation: a title and a text, either one empty for none. */
export interface ValidationMessage {
    /** Its title, up to 32 characters. */
    readonly title: string;
    /** Its text: up to 255 characters for an Input Message, 224 for an Error Alert. */
    readonly text: string;
}

/** An Error Alert (CONTEXT.md; ADR-0773): its style and its message. */
export interface ValidationAlert extends ValidationMessage {
    /** What is done about the entry. */
    readonly style: ValidationAlertStyle;
}

/** The longest title of a message, the longest text of an Input Message and of an Error Alert, and the longest list written out: Excel's limits (ADR-0773). */
export const validationLimits = Object.freeze({ title: 32, inputText: 255, alertText: 224, list: 255 });

/** What a Data Validation is besides its ranges and its rule, each part Excel's default unless given. */
export interface DataValidationOptions {
    /** Whether a blank entry breaks nothing, and neither does any entry while an operand is a Reference to a blank cell; it does, unless `false`. */
    readonly ignoreBlank?: boolean;
    /** Whether a list shows its drop-down beside the selected cell; it does, unless `false`. */
    readonly dropDown?: boolean;
    /** The Input Message, shown while a cell of the ranges is selected; none unless given. */
    readonly inputMessage?: ValidationMessage;
    /** Whether the Input Message is shown; it is, unless `false`. */
    readonly showsInputMessage?: boolean;
    /** The Error Alert; Excel's Stop with its default words unless given. */
    readonly errorAlert?: ValidationAlert;
    /** Whether an entry that breaks the rule raises the Error Alert; it does, unless `false`. */
    readonly raisesErrorAlert?: boolean;
}

const noMessage: ValidationMessage = Object.freeze({ title: '', text: '' });
const defaultAlert: ValidationAlert = Object.freeze({ style: 'stop', title: '', text: '' });

/**
 * A Data Validation (CONTEXT.md; ADR-0773): what may be typed into the cells of its ranges, and what is said about it. A cell
 * has at most one.
 */
export class DataValidation {
    /** The ranges it applies to, in the order given, each once. */
    readonly ranges: readonly CellRange[];

    /** What it allows; its Formulas as the engine writes them. */
    readonly rule: ValidationRule;

    /** Whether a blank entry breaks nothing, and neither does any entry while an operand is a Reference to a blank cell. */
    readonly ignoreBlank: boolean;

    /** Whether its drop-down is shown beside the selected cell; true for a rule that is no list. */
    readonly dropDown: boolean;

    /** The Input Message; an empty title and text for none. */
    readonly inputMessage: ValidationMessage;

    /** Whether the Input Message is shown. */
    readonly showsInputMessage: boolean;

    /** The Error Alert; an empty title and text for Excel's own words. */
    readonly errorAlert: ValidationAlert;

    /** Whether an entry that breaks the rule raises the Error Alert. */
    readonly raisesErrorAlert: boolean;

    /** The top-left corner of its ranges taken together: the cell its relative References are written for. */
    readonly corner: CellAddress;

    #judged: Judging | undefined;
    #source: Node | undefined;
    #operands: readonly Node[] | undefined;

    private constructor(ranges: readonly CellRange[], rule: ValidationRule, options: Required<DataValidationOptions>) {
        this.ranges = ranges;
        this.corner = cornerOf(ranges);
        this.rule = rule;
        this.ignoreBlank = options.ignoreBlank;
        this.dropDown = options.dropDown;
        this.inputMessage = options.inputMessage;
        this.showsInputMessage = options.showsInputMessage;
        this.errorAlert = options.errorAlert;
        this.raisesErrorAlert = options.raisesErrorAlert;
    }

    /**
     * A validation over `ranges`, checked. Throws a RangeError for no range, a list that is empty, holds an empty item or one
     * with a comma, or is longer than 255 characters written out, a title or a text over Excel's limit, and a Formula that names
     * a Linked Table, which a rule cannot read; a FormulaSyntaxError for a Formula that cannot be read; a TypeError for a rule
     * that is not one.
     */
    static of(ranges: Iterable<CellRange>, rule: ValidationRule, options: DataValidationOptions = {}): DataValidation {
        const distinct = distinctRanges(ranges, 'A Data Validation');
        const checked = checkedRule(rule);
        const list = checked.kind === 'list' || checked.kind === 'listFrom';
        const { inputMessage = noMessage, errorAlert = defaultAlert } = options;
        const style = validationAlertStyles.find(each => each === errorAlert.style);
        if (style === undefined) throw new TypeError(`${JSON.stringify(errorAlert.style)} is no style of an Error Alert: stop, warning or information.`);
        return new DataValidation(distinct, checked, {
            ignoreBlank: checked.kind === 'any' || options.ignoreBlank !== false,
            dropDown: !list || options.dropDown !== false,
            inputMessage: checkedMessage(inputMessage, 'An Input Message', validationLimits.inputText),
            showsInputMessage: options.showsInputMessage !== false,
            errorAlert: Object.freeze({ style, ...checkedMessage(errorAlert, 'An Error Alert', validationLimits.alertText) }),
            raisesErrorAlert: options.raisesErrorAlert !== false,
        });
    }

    /** This validation with the parts given in place of its own; its Formulas are read as written for the ranges it then has. */
    with(parts: { readonly ranges?: Iterable<CellRange>; readonly rule?: ValidationRule } & DataValidationOptions): DataValidation {
        return DataValidation.of(parts.ranges ?? this.ranges, parts.rule ?? this.rule, {
            ignoreBlank: parts.ignoreBlank ?? this.ignoreBlank,
            dropDown: parts.dropDown ?? this.dropDown,
            inputMessage: parts.inputMessage ?? this.inputMessage,
            showsInputMessage: parts.showsInputMessage ?? this.showsInputMessage,
            errorAlert: parts.errorAlert ?? this.errorAlert,
            raisesErrorAlert: parts.raisesErrorAlert ?? this.raisesErrorAlert,
        });
    }

    /** Whether it allows any value and has no Input Message: what a cell with no validation has. */
    get isEmpty(): boolean {
        return this.rule.kind === 'any' && this.inputMessage.title === '' && this.inputMessage.text === '';
    }

    /** Never: a validation judges each cell alone, though its Formula may read others. @internal */
    get readsItsRanges(): boolean {
        return false;
    }

    /** Whether it applies to the cell at `address`. */
    covers(address: CellAddress): boolean {
        return this.ranges.some(range => range.contains(address));
    }

    /**
     * The Formula that judges the cell at `corner` (ADR-0773 section 2), as the engine writes it, `=IF(ISNUMBER(B2),AND(B2>=(1)+0,B2<=(10)+0),FALSE)`;
     * `undefined` for a rule that allows anything, or a list, which no Formula judges.
     */
    get judgedBy(): string | undefined {
        return this.#judging()?.formula;
    }

    /** `judgedBy`, parsed. @internal */
    get judged(): Node | undefined {
        return this.#judging()?.node;
    }

    /** The source of a `listFrom` rule, parsed; `undefined` for any other. @internal */
    get source(): Node | undefined {
        if (this.rule.kind !== 'listFrom') return undefined;
        this.#source ??= parsedFormula(this.rule.source).node;
        return this.#source;
    }

    /** The operands of a rule that compares, parsed; none for any other. @internal */
    get operands(): readonly Node[] {
        this.#operands ??= operandsOf(this.rule).map(formula => parsedFormula(formula).node);
        return this.#operands;
    }

    /** Whether two validations allow and say the same over the same ranges in the same order. */
    equals(other: DataValidation): boolean {
        return this.coversExactly(other.ranges) && this.#sameAs(other);
    }

    /** Whether its ranges are `ranges`, in the same order. @internal */
    coversExactly(ranges: readonly CellRange[]): boolean {
        return this.ranges.length === ranges.length && this.ranges.every((range, i) => range.equals(elementAt(ranges, i)));
    }

    /** Whether `other` allows and says of its cells what this one does of its own: what Excel's "all other cells with the same settings" asks. */
    saysAs(other: DataValidation): boolean {
        return this.rule.kind === other.rule.kind && this.over(other.ranges).#sameAs(other);
    }

    /** This validation over other ranges, allowing in each cell what it allowed before: its relative References follow the corner. */
    over(ranges: readonly CellRange[]): DataValidation {
        const to = cornerOf(ranges);
        const rows = to.row - this.corner.row;
        const columns = to.column - this.corner.column;
        return this.with({
            ranges,
            rule: rows === 0 && columns === 0 ? this.rule
                : mapFormulas(this.rule, formula => rewrittenFormula(formula, reference => wrapReference(reference, rows, columns))),
        });
    }

    /** This validation with its Formulas' References mapped as a cell's Formula's are; this instance where nothing changed. @internal */
    rewritten(map: (reference: Reference) => Reference | undefined, requalify?: (sheet: string) => string | undefined): DataValidation {
        const rule = mapFormulas(this.rule, formula => rewrittenFormula(formula, map, requalify));
        return rule === this.rule ? this : this.with({ rule });
    }

    /** This validation after rows or columns are inserted or deleted (ADR-0773 section 6); `undefined` where no cell is left. @internal */
    restructured(edit: StructuralEdit, sheet: LocalReferences): DataValidation | undefined {
        return restructuredRule<DataValidation>(this, edit, sheet);
    }

    /** This validation without the cells of `cut`; this instance where it covered none, `undefined` where none is left. @internal */
    without(cut: CellRange): DataValidation | undefined {
        return ruleWithout<DataValidation>(this, cut);
    }

    #sameAs(other: DataValidation): boolean {
        return sameRule(this.rule, other.rule) && this.ignoreBlank === other.ignoreBlank && this.dropDown === other.dropDown
            && sameMessage(this.inputMessage, other.inputMessage) && this.showsInputMessage === other.showsInputMessage
            && this.errorAlert.style === other.errorAlert.style && sameMessage(this.errorAlert, other.errorAlert)
            && this.raisesErrorAlert === other.raisesErrorAlert;
    }

    #judging(): Judging | undefined {
        if (this.#judged !== undefined) return this.#judged;
        const formula = judgingFormula(this.rule, this.corner.toString());
        if (formula === undefined) return undefined;
        this.#judged = parsedFormula(formula);
        return this.#judged;
    }
}

/** `validations` with no cell in two of them: the first to cover a cell keeps it. The same list where none overlap. @internal */
export function withoutOverlaps(validations: readonly DataValidation[]): readonly DataValidation[] {
    const kept: DataValidation[] = [];
    for (const validation of validations) {
        const rest = kept.flatMap(each => each.ranges).reduce<DataValidation | undefined>((left, range) => left?.without(range), validation);
        if (rest !== undefined) kept.push(rest);
    }
    return kept.length === validations.length && kept.every((each, i) => each === validations[i]) ? validations : kept;
}

/** Whether a cell's Value is `item` of a list written out: the same text, regarding case, or what the item reads as if typed. @internal */
export function itemMatches(item: string, value: Value, culture: Culture): boolean {
    if (value.kind === 'text') return value.text === item;
    return valuesMatch(parseConstant(item, culture), value);
}

/** Whether two Values are equal as `=` compares them: numbers at Excel's fifteen digits, text without regard to case. An Error Value equals none. @internal */
export function valuesMatch(a: Value, b: Value): boolean {
    if (a.kind === 'number' && b.kind === 'number') return approximatelyEqual(a.number, b.number);
    if (a.kind === 'text' && b.kind === 'text') return textEqualityKey(a.text) === textEqualityKey(b.text);
    return a.kind === 'boolean' && b.kind === 'boolean' && a.boolean === b.boolean;
}

// The Formula the engine judges a rule by, `cell` being the cell judged. An operand is read as a number, so that one that
// is text is an Error Value and lets nothing in, where text compared as it is stands above every number (ADR-0773 section 2).
function judgingFormula(rule: ValidationRule, cell: string): string | undefined {
    switch (rule.kind) {
        case 'any':
        case 'list':
        case 'listFrom':
            return undefined;
        case 'custom': return rule.formula;
        case 'textLength': return `=${comparison(rule.operator, `LEN(${cell})`, rule.first, rule.second)}`;
        case 'whole': return `=IF(ISNUMBER(${cell}),AND(INT(${cell})=${cell},${comparison(rule.operator, cell, rule.first, rule.second)}),FALSE)`;
        case 'decimal':
        case 'date':
        case 'time':
            return `=IF(ISNUMBER(${cell}),${comparison(rule.operator, cell, rule.first, rule.second)},FALSE)`;
        default: return unreachable(rule);
    }
}

function comparison(operator: ConditionOperator, compared: string, first: string, second: string | undefined): string {
    const low = `(${first.slice(1)})+0`;
    const high = second === undefined ? '' : `(${second.slice(1)})+0`;
    switch (operator) {
        case 'between': return `AND(${compared}>=${low},${compared}<=${high})`;
        case 'notBetween': return `OR(${compared}<${low},${compared}>${high})`;
        case 'equal': return `${compared}=${low}`;
        case 'notEqual': return `${compared}<>${low}`;
        case 'greaterThan': return `${compared}>${low}`;
        case 'lessThan': return `${compared}<${low}`;
        case 'greaterThanOrEqual': return `${compared}>=${low}`;
        case 'lessThanOrEqual': return `${compared}<=${low}`;
        default: return unreachable(operator);
    }
}

function operandsOf(rule: ValidationRule): readonly string[] {
    if (!('first' in rule)) return [];
    return rule.second === undefined ? [rule.first] : [rule.first, rule.second];
}

// The rule with each Formula it holds mapped; the same instance where none changed.
function mapFormulas(rule: ValidationRule, map: (formula: string) => string): ValidationRule {
    switch (rule.kind) {
        case 'any':
        case 'list':
            return rule;
        case 'listFrom': {
            const source = map(rule.source);
            return source === rule.source ? rule : { kind: 'listFrom', source };
        }
        case 'custom': {
            const formula = map(rule.formula);
            return formula === rule.formula ? rule : { kind: 'custom', formula };
        }
        case 'whole':
        case 'decimal':
        case 'date':
        case 'time':
        case 'textLength': {
            const first = map(rule.first);
            const second = rule.second === undefined ? undefined : map(rule.second);
            return first === rule.first && second === rule.second ? rule
                : { kind: rule.kind, operator: rule.operator, first, ...(second === undefined ? {} : { second }) };
        }
        default: return unreachable(rule);
    }
}

function sameRule(a: ValidationRule, b: ValidationRule): boolean {
    if (a.kind === 'list' && b.kind === 'list') return a.items.length === b.items.length && a.items.every((item, i) => item === b.items[i]);
    if (a.kind === 'listFrom' && b.kind === 'listFrom') return a.source === b.source;
    if (a.kind === 'custom' && b.kind === 'custom') return a.formula === b.formula;
    if ('first' in a && 'first' in b) return a.kind === b.kind && a.operator === b.operator && a.first === b.first && a.second === b.second;
    return a.kind === b.kind;
}

function sameMessage(a: ValidationMessage, b: ValidationMessage): boolean {
    return a.title === b.title && a.text === b.text;
}

// ---- Checks, of what an untyped caller may hand ----

function checkedRule(rule: ValidationRule): ValidationRule {
    // Checked as an untyped caller may hand it.
    const given: { readonly [part: string]: unknown } = { ...rule };
    const formula = (part: string): string => checkedRuleFormula(given[part], 'A Data Validation', 'ADR-0773');
    switch (rule.kind) {
        case 'any': return Object.freeze({ kind: 'any' });
        case 'whole':
        case 'decimal':
        case 'date':
        case 'time':
        case 'textLength': {
            const operator = conditionOperators.find(each => each === given['operator']);
            if (operator === undefined) throw new TypeError(`${JSON.stringify(given['operator'])} is no operator of a Data Validation.`);
            const first = formula('first');
            const two = operator === 'between' || operator === 'notBetween';
            if (two !== (given['second'] !== undefined)) throw new TypeError(`'${operator}' compares with ${two ? 'two operands' : 'one operand'}.`);
            return Object.freeze({ kind: rule.kind, operator, first, ...(two ? { second: formula('second') } : {}) });
        }
        case 'list': {
            const { items }: { readonly items?: unknown } = given;
            if (!Array.isArray(items) || !items.every((item: unknown) => typeof item === 'string')) throw new TypeError('A \'list\' rule is its items, texts each.');
            if (items.length === 0) throw new RangeError('A list has at least one item.');
            for (const item of items) {
                if (trimWhiteSpace(item) !== item || item === '') throw new RangeError(`${JSON.stringify(item)} is no item of a list: it is empty, or begins or ends with a space.`);
                if (/[,\r\n]/u.test(item)) throw new RangeError(`${JSON.stringify(item)} is no item of a list: a comma and a line's end part items.`);
            }
            if (items.join(',').length > validationLimits.list) {
                throw new RangeError(`A list written out holds at most ${String(validationLimits.list)} characters with its commas; a longer one is read from cells.`);
            }
            return Object.freeze({ kind: 'list', items: Object.freeze([...items]) });
        }
        case 'listFrom': return Object.freeze({ kind: 'listFrom', source: formula('source') });
        case 'custom': return Object.freeze({ kind: 'custom', formula: formula('formula') });
        default: throw new TypeError(`${JSON.stringify(given['kind'])} is no rule of a Data Validation.`);
    }
}

function checkedMessage(message: ValidationMessage, what: string, longest: number): ValidationMessage {
    const { title, text }: { readonly title: unknown; readonly text: unknown } = message;
    if (typeof title !== 'string' || typeof text !== 'string') throw new TypeError(`${what} is a title and a text.`);
    if (title.length > validationLimits.title) throw new RangeError(`${what}'s title holds at most ${String(validationLimits.title)} characters.`);
    if (text.length > longest) throw new RangeError(`${what}'s text holds at most ${String(longest)} characters.`);
    return Object.freeze({ title, text });
}
