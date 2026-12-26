// A Sheet's Data Validations across a file (ADR-0773 section 8), as ExSheet.Xlsx's DataValidationFile carries them: what each
// lets in, and what it says, both ways. What has no place in a Sheet is left out and said, and never refuses the file: it
// changes what may be typed next, and no Value.

import { type XlsxDataValidation, type XlsxDataValidationsRead } from '@ex-grid/data-xlsx';
import {
    DataValidation, validationLimits,
    type CellAddress, type DataValidationOptions, type Entry, type ValidationMessage, type ValidationNumberKind, type ValidationRule,
} from '@ex-grid/sheet-engine';
import { carries } from './carried-text';
import { days1904 } from '../../shared/src/date-formats';
import { parseDouble, roundTrip } from '../../shared/src/invariant';
import { unreachable } from './must';
import { rangeOf, ruleFormula, type StoredRuleFormula } from './rule-parts';
import { XlsxSaveError } from './save-error';
import { trimWhiteSpace } from '../../shared/src/text-casing';

/**
 * What of a worksheet's data validation ExSheet does not carry (`NotCarried.detail`): a rule whose Formula ExSheet cannot read
 * (`formula`), any other rule it has no place for (`rule`), a title or a text longer than Excel's limit (`message`) and the input
 * method a rule sets (`imeMode`), whose rules are carried without it.
 */
export type DataValidationNotCarried = 'formula' | 'rule' | 'message' | 'imeMode';

/** The Data Validations read from a file, and what of them the Open Report says. */
export interface FileDataValidations {
    /** The Data Validations, in the file's order. */
    readonly validations: readonly DataValidation[];
    /** What is not carried, each once. */
    readonly notCarried: readonly DataValidationNotCarried[];
}

/**
 * The Sheet's Data Validations from what the file layer read (ADR-0773 section 8). Of two over one cell, which Excel does not
 * write, the document keeps the first.
 * @param read - What the file layer read.
 * @param date1904 - Whether the workbook counts its dates from 1904.
 * @param readable - Whether every name and function a Formula names is one ExSheet reads.
 */
export function dataValidationsFromFile(read: XlsxDataValidationsRead, date1904: boolean, readable: (entry: Entry) => boolean): FileDataValidations {
    const notCarried: DataValidationNotCarried[] = [];
    const note = (detail: DataValidationNotCarried): void => {
        if (!notCarried.includes(detail)) notCarried.push(detail);
    };
    if (read.notRead.length > 0) note('rule');
    const validations = read.validations.flatMap(validation => {
        const rule = ruleOf(validation, date1904, readable);
        if (typeof rule === 'string') {
            note(rule);
            return [];
        }
        if (validation.imeMode !== undefined) note('imeMode');
        const message = (title: string | undefined, text: string | undefined, longest: number): ValidationMessage => ({
            title: within(title, validationLimits.title, note), text: within(text, longest, note),
        });
        const options: DataValidationOptions = {
            ignoreBlank: validation.allowBlank === true,
            dropDown: validation.hidesDropDown !== true,
            inputMessage: message(validation.promptTitle, validation.prompt, validationLimits.inputText),
            showsInputMessage: validation.showsInputMessage === true,
            errorAlert: {
                style: validation.errorStyle === undefined ? 'stop' : validation.errorStyle,
                ...message(validation.errorTitle, validation.error, validationLimits.alertText),
            },
            raisesErrorAlert: validation.showsErrorMessage === true,
        };
        const carried = DataValidation.of(validation.reference.split(' ').map(rangeOf), rule, options);
        // What a cell with no validation has: Excel writes one over cells whose validation is any value and says nothing.
        return carried.isEmpty ? [] : [carried];
    });
    return { validations, notCarried };
}

/** A message's title or text, or none, said, for one longer than Excel's limit. */
function within(text: string | undefined, longest: number, note: (detail: DataValidationNotCarried) => void): string {
    if (text === undefined) return '';
    if (text.length <= longest) return text;
    note('message');
    return '';
}

/** What a data validation of the file's lets in, or what it is not carried as. */
function ruleOf({ type, operator, formulas }: XlsxDataValidation, date1904: boolean, readable: (entry: Entry) => boolean): ValidationRule | 'formula' | 'rule' {
    const [stored, last] = formulas === undefined ? [] : formulas;
    if (type === 'none') return { kind: 'any' };
    if (stored === undefined) return 'rule';
    if (type === 'list') {
        const written = /^"((?:[^"]|"")*)"$/u.exec(trimWhiteSpace(stored))?.[1];
        if (written !== undefined) {
            const items = written.replaceAll('""', '"').split(',').map(trimWhiteSpace).filter(item => item !== '');
            return items.length === 0 || items.join(',').length > validationLimits.list || items.some(item => /[\r\n]/u.test(item)) ? 'rule' : { kind: 'list', items };
        }
        const source = ruleFormula(stored, readable);
        return source === undefined ? 'formula' : { kind: 'listFrom', source };
    }
    if (type === 'custom') {
        const formula = ruleFormula(stored, readable);
        return formula === undefined ? 'formula' : { kind: 'custom', formula };
    }
    // A day written as its number counts from the day the workbook counts from, as a cell's date does.
    const operand = (formula: string): string => {
        const day = type === 'date' && date1904 ? parseDouble(formula) : undefined;
        return day === undefined ? formula : roundTrip(day + days1904);
    };
    const first = ruleFormula(operand(stored), readable);
    const second = last === undefined ? undefined : ruleFormula(operand(last), readable);
    if (first === undefined || (last !== undefined && second === undefined)) return 'formula';
    return { kind: type, operator: operator === undefined ? 'between' : operator, first, ...(second === undefined ? {} : { second }) };
}

/**
 * The Sheet's Data Validations as the file layer writes them (ADR-0773 section 8). One whose Formula names a Sheet is one of the
 * worksheet's extension list, where Excel writes it.
 * @param validations - The Data Validations.
 * @param sheet - The Sheet's name, for a refusal.
 * @param stored - A Formula of a rule, with its `=`, as the file stores it, or a refusal; the second argument is the rule's corner.
 */
export function dataValidationsToFile(
    validations: readonly DataValidation[], sheet: string, stored: (formula: string, corner: CellAddress) => StoredRuleFormula,
): XlsxDataValidation[] {
    return validations.map(validation => {
        const { rule, inputMessage, errorAlert, corner } = validation;
        const formulas = formulasToFile(rule, formula => stored(formula, corner));
        const said = { errorTitle: errorAlert.title, error: errorAlert.text, promptTitle: inputMessage.title, prompt: inputMessage.text };
        if ([...Object.values(said), ...(rule.kind === 'list' ? rule.items : [])].some(text => !carries(text, false))) {
            throw new XlsxSaveError('text', 'The cell\'s Data Validation holds half of a surrogate pair, which a file cannot carry.', { sheet, cell: corner.toString() });
        }
        return {
            reference: validation.ranges.map(range => range.toString()).join(' '),
            type: rule.kind === 'any' ? 'none' : rule.kind === 'listFrom' ? 'list' : rule.kind,
            ...(isCompared(rule) ? { operator: rule.operator } : {}),
            ...(formulas.length === 0 ? {} : { formulas: formulas.map(({ text }) => text) }),
            allowBlank: validation.ignoreBlank, hidesDropDown: !validation.dropDown,
            showsInputMessage: validation.showsInputMessage, showsErrorMessage: validation.raisesErrorAlert, errorStyle: errorAlert.style,
            ...Object.fromEntries(Object.entries(said).filter(([, text]) => text !== '')),
            ...(formulas.some(({ namesSheet }) => namesSheet) ? { isExtension: true } : {}),
        };
    });
}

const isCompared = (rule: ValidationRule): rule is Extract<ValidationRule, { readonly kind: ValidationNumberKind }> => 'operator' in rule;

function formulasToFile(rule: ValidationRule, stored: (formula: string) => StoredRuleFormula): StoredRuleFormula[] {
    switch (rule.kind) {
        case 'any': return [];
        case 'list': return [{ text: `"${rule.items.join(',').replaceAll('"', '""')}"`, namesSheet: false }];
        case 'listFrom': return [stored(rule.source)];
        case 'custom': return [stored(rule.formula)];
        case 'whole':
        case 'decimal':
        case 'date':
        case 'time':
        case 'textLength':
            return [rule.first, ...(rule.second === undefined ? [] : [rule.second])].map(stored);
        default: return unreachable(rule);
    }
}
