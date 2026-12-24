// A worksheet's data validations as its file writes them (ECMA-376 Part 1, §18.3.1.32 and §18.3.1.33), as ExGrid.Data.Xlsx's
// records hold them, read and written: what a cell may be given, its operands as stored Formulas, and what Excel says of it.
// Nothing here judges a cell.

import { conditionalOperators, isRanges, type XlsxConditionalOperator } from './conditional-format';
import { dataValidationsExtension, spreadsheet2009Namespace, spreadsheetFormulaNamespace } from './names';
import { bool } from './values';
import type { WholeElement } from './whole-element';
import { carries, decodeXString, encodeXString } from './x-string';
import type { XmlTextWriter } from './xml-writer';

/** What a data validation lets into a cell (ECMA-376 `ST_DataValidationType`). */
export type XlsxDataValidationType =
    /** Anything: a validation that has a prompt alone. */
    | 'none'
    /** A whole number, by `operator`. */
    | 'whole'
    /** A number, by `operator`. */
    | 'decimal'
    /** One of the values its Formula names: a range, or a text of values separated by commas, as `"open,closed"`. */
    | 'list'
    /** A date, by `operator`. */
    | 'date'
    /** A time, by `operator`. */
    | 'time'
    /** A text as long as `operator` says. */
    | 'textLength'
    /** What makes its Formula true. */
    | 'custom';

/** What Excel does about an entry that breaks a data validation (ECMA-376 `ST_DataValidationErrorStyle`): stops it, asks, or tells. */
export type XlsxDataValidationErrorStyle = 'stop' | 'warning' | 'information';

/**
 * One data validation of a worksheet (ECMA-376 Part 1, §18.3.1.32): the cells it applies to, what it lets in, and what it
 * says. What is left out is the file's default, which is not always Excel's: a validation of Excel's own sets
 * `allowBlank`, `showsInputMessage` and `showsErrorMessage`.
 */
export interface XlsxDataValidation {
    /** The ranges it applies to, as the file writes them (`sqref`): `A1:B7 D4`. */
    readonly reference: string;
    /** What it lets in. */
    readonly type: XlsxDataValidationType;
    /** What a number, a date, a time or a length is compared by; `between` when left out. */
    readonly operator?: XlsxConditionalOperator;
    /** Its operands as the file stores them, without a `=`: two for `between` and `notBetween`, one for the other operators, a list
     * and a Formula of its own, and none for `none`. */
    readonly formulas?: readonly string[];
    /** Whether a blank cell is let in, and any entry while an operand names a blank one; false when left out. */
    readonly allowBlank?: boolean;
    /** Whether a list hides its drop-down, which the file calls `showDropDown`; false when left out. */
    readonly hidesDropDown?: boolean;
    /** Whether the prompt is shown while a cell of it is selected; false when left out. */
    readonly showsInputMessage?: boolean;
    /** Whether an entry that breaks it raises the error alert; false when left out, which lets every entry in. */
    readonly showsErrorMessage?: boolean;
    /** What the alert does about the entry; `stop` when left out. */
    readonly errorStyle?: XlsxDataValidationErrorStyle;
    /** The alert's title. */
    readonly errorTitle?: string;
    /** The alert's text. */
    readonly error?: string;
    /** The prompt's title. */
    readonly promptTitle?: string;
    /** The prompt's text. */
    readonly prompt?: string;
    /** The input method the East Asian editions of Excel turn on for its cells (`ST_DataValidationImeMode`), as `hiragana`, where the file names one. */
    readonly imeMode?: string;
    /** Whether it stands in the worksheet's extension list, as one whose Formula reads another sheet does; false when left out. */
    readonly isExtension?: boolean;
}

/**
 * A worksheet's data validations as read (`XlsxSheetReader.dataValidations`): those the model holds, in the file's order, and
 * the names of what else the file holds, each once: `list` (a list written out with an item that holds a comma, which Excel writes
 * in a form of its own), and `dataValidation` (one whose type, ranges, operator, alert style or operands are not ones the
 * model has).
 */
export interface XlsxDataValidationsRead {
    /** The data validations, in the file's order, those of the extension list last. */
    readonly validations: readonly XlsxDataValidation[];
    /** What the file holds that `validations` does not. */
    readonly notRead: readonly string[];
}

const types: readonly XlsxDataValidationType[] = ['none', 'whole', 'decimal', 'list', 'date', 'time', 'textLength', 'custom'];
const errorStyles: readonly XlsxDataValidationErrorStyle[] = ['stop', 'warning', 'information'];
const texts = ['errorTitle', 'error', 'promptTitle', 'prompt'] as const;

/** How many operands a validation of `type` has. */
function operandsOf(type: XlsxDataValidationType, operator: XlsxConditionalOperator): number {
    if (type === 'none') return 0;
    if (type === 'list' || type === 'custom') return 1;
    return operator === 'between' || operator === 'notBetween' ? 2 : 1;
}

/** Reads a worksheet's data validations as its elements come: its own `<dataValidations>`, and the extension list's. */
export class DataValidationsReading {
    readonly #validations: XlsxDataValidation[] = [];
    readonly #notRead: string[] = [];

    /** What is read so far, a list of its own. */
    get read(): XlsxDataValidationsRead {
        return Object.freeze({ validations: Object.freeze([...this.#validations]), notRead: Object.freeze([...this.#notRead]) });
    }

    /** How far the reading is, to go back to where a step of the worksheet's is read again. */
    get mark(): readonly [number, number] {
        return [this.#validations.length, this.#notRead.length];
    }

    /** Goes back to `mark`. */
    rewind([validations, notRead]: readonly [number, number]): void {
        this.#validations.length = validations;
        this.#notRead.length = notRead;
    }

    /** A `<dataValidations>`: the worksheet's own, or its extension list's. */
    validations(element: WholeElement, isExtension: boolean): void {
        // A worksheet may turn every prompt of its validations off.
        const prompts = !bool(element.attributes.get('disablePrompts'));
        for (const validation of element.children) if (validation.name === 'dataValidation') this.#validation(validation, isExtension, prompts);
    }

    /** The data validations of the worksheet's extension list (`x14:dataValidations`), where it has any. */
    extensions(extLst: WholeElement): void {
        for (const extension of extLst.children) {
            for (const held of extension.children) if (held.name === 'dataValidations') this.validations(held, true);
        }
    }

    #skip(name: string): void {
        if (!this.#notRead.includes(name)) this.#notRead.push(name);
    }

    #validation(element: WholeElement, isExtension: boolean, prompts: boolean): void {
        const attribute = (name: string): string | undefined => element.attributes.get(name);
        const one = <T extends string>(name: string, known: readonly T[], otherwise: T): T | undefined => {
            const written = attribute(name);
            return written === undefined ? otherwise : known.find(each => each === written);
        };
        const sqref = isExtension ? element.children.find(c => c.name === 'sqref')?.text : attribute('sqref');
        const type = one('type', types, 'none');
        const operator = one('operator', conditionalOperators, 'between');
        const errorStyle = one('errorStyle', errorStyles, 'stop');
        if (sqref === undefined || type === undefined || operator === undefined || errorStyle === undefined) {
            this.#skip('dataValidation');
            return;
        }
        // Where an item of a list must be quoted, Excel writes the list in a form of its own beside the one every reader has.
        const alternate = element.children.find(c => c.name === 'AlternateContent');
        const quoted = alternate?.children.find(c => c.name === 'Choice')?.children.find(c => c.name === 'list')?.text;
        if (type === 'list' && quoted !== undefined && holdsComma(decodeXString(quoted))) {
            this.#skip('list');
            return;
        }
        const fallback = alternate?.children.find(c => c.name === 'Fallback');
        const written = [...element.children, ...(fallback === undefined ? [] : fallback.children)];
        const operands = ['formula1', 'formula2'].slice(0, operandsOf(type, operator)).map(name => {
            const formula = written.find(c => c.name === name);
            return isExtension ? formula?.children.find(c => c.name === 'f')?.text : formula?.text;
        });
        const formulas = operands.flatMap(formula => (formula === undefined ? [] : [decodeXString(formula)]));
        const compares = type !== 'none' && type !== 'list' && type !== 'custom';
        const imeMode = attribute('imeMode');
        const read: XlsxDataValidation = {
            reference: sqref.split(/[ \t\r\n]+/u).filter(range => range !== '').join(' '), type,
            ...(compares && operator !== 'between' ? { operator } : {}),
            ...(formulas.length === 0 ? {} : { formulas: Object.freeze(formulas) }),
            ...(bool(attribute('allowBlank')) ? { allowBlank: true } : {}),
            ...(type === 'list' && bool(attribute('showDropDown')) ? { hidesDropDown: true } : {}),
            ...(prompts && bool(attribute('showInputMessage')) ? { showsInputMessage: true } : {}),
            ...(bool(attribute('showErrorMessage')) ? { showsErrorMessage: true } : {}),
            ...(errorStyle === 'stop' ? {} : { errorStyle }),
            ...Object.fromEntries(texts.flatMap(name => {
                const text = attribute(name);
                return text === undefined || text === '' ? [] : [[name, decodeXString(text)]];
            })),
            ...(imeMode === undefined || imeMode === 'noControl' ? {} : { imeMode }),
            ...(isExtension ? { isExtension: true } : {}),
        };
        if (whyNotADataValidation(read) === undefined) this.#validations.push(Object.freeze(read));
        else this.#skip('dataValidation');
    }
}

/** Whether an item of a list Excel writes quoted, `"a,b",c`, holds a comma. */
function holdsComma(list: string): boolean {
    return [...list.matchAll(/"(?:[^"]|"")*"/gu)].some(([item]) => item.includes(','));
}

/** How a data validation's shape is wrong for its type, or `undefined` where it is right. */
function whyNotADataValidation(validation: XlsxDataValidation): string | undefined {
    const { type, operator = 'between', errorStyle = 'stop', formulas } = validation;
    if (typeof validation.reference !== 'string' || !isRanges(validation.reference)) return 'covers no ranges of the sheet';
    if (!types.includes(type)) return 'is of no type a file knows';
    if (!conditionalOperators.includes(operator)) return 'compares by no operator a file knows';
    if (!errorStyles.includes(errorStyle)) return 'has no alert style a file knows';
    const takes = operandsOf(type, operator);
    const has = formulas === undefined ? 0 : formulas.length;
    return has === takes ? undefined : `has ${String(has)} operands where it takes ${String(takes)}`;
}

/** A copy of `validation` that a list the caller changes afterwards cannot change, checked for what the file could not carry. */
export function checkedDataValidation(validation: XlsxDataValidation, sheet: string): XlsxDataValidation {
    const copy: XlsxDataValidation = Object.freeze({
        ...validation, ...(validation.formulas === undefined ? {} : { formulas: Object.freeze([...validation.formulas]) }),
    });
    const wrong = whyNotADataValidation(copy);
    if (wrong !== undefined) {
        throw new TypeError(`A data validation of the sheet '${sheet}'${isRanges(copy.reference) ? ` over ${copy.reference}` : ''} ${wrong}.`);
    }
    const written = [...(copy.formulas === undefined ? [] : copy.formulas), ...texts.flatMap(name => (copy[name] === undefined ? [] : [copy[name]]))];
    if (written.some(text => typeof text !== 'string' || !carries(text, true)) || (copy.imeMode !== undefined && !carries(copy.imeMode, false))) {
        throw new TypeError(`A data validation of the sheet '${sheet}' over ${copy.reference} holds a character XML cannot carry: half of a surrogate pair.`);
    }
    return copy;
}

/** The data validations of the worksheet's own, in one `<dataValidations>`. */
export function writeDataValidations(w: XmlTextWriter, validations: readonly XlsxDataValidation[]): void {
    const own = validations.filter(validation => validation.isExtension !== true);
    if (own.length === 0) return;
    w.start('dataValidations');
    w.attribute('count', String(own.length));
    for (const validation of own) {
        w.start('dataValidation');
        writeAttributes(w, validation);
        w.attribute('sqref', validation.reference);
        for (const [i, formula] of (validation.formulas === undefined ? [] : validation.formulas).entries()) w.element(`formula${String(i + 1)}`, encodeXString(formula));
        w.end();
    }
    w.end();
}

/** The data validations that stand in the worksheet's extension list, in an `<ext>` of their own; nothing where there are none. */
export function writeExtensionDataValidations(w: XmlTextWriter, validations: readonly XlsxDataValidation[]): void {
    const extended = validations.filter(validation => validation.isExtension === true);
    if (extended.length === 0) return;
    w.start('ext');
    w.attribute('uri', dataValidationsExtension);
    w.attribute('xmlns:x14', spreadsheet2009Namespace);
    w.start('x14:dataValidations');
    w.attribute('count', String(extended.length));
    w.attribute('xmlns:xm', spreadsheetFormulaNamespace);
    for (const validation of extended) {
        w.start('x14:dataValidation');
        writeAttributes(w, validation);
        for (const [i, formula] of (validation.formulas === undefined ? [] : validation.formulas).entries()) {
            w.start(`x14:formula${String(i + 1)}`);
            w.element('xm:f', encodeXString(formula));
            w.end();
        }
        w.element('xm:sqref', validation.reference);
        w.end();
    }
    w.end();
    w.end();
}

/** A data validation's attributes, in the schema's order (`CT_DataValidation`), each where it is not the schema's default. */
function writeAttributes(w: XmlTextWriter, validation: XlsxDataValidation): void {
    const { type, operator = 'between', errorStyle = 'stop', imeMode } = validation;
    if (type !== 'none') w.attribute('type', type);
    if (errorStyle !== 'stop') w.attribute('errorStyle', errorStyle);
    if (imeMode !== undefined) w.attribute('imeMode', imeMode);
    if (operator !== 'between') w.attribute('operator', operator);
    if (validation.allowBlank === true) w.attribute('allowBlank', '1');
    if (validation.hidesDropDown === true) w.attribute('showDropDown', '1');
    if (validation.showsInputMessage === true) w.attribute('showInputMessage', '1');
    if (validation.showsErrorMessage === true) w.attribute('showErrorMessage', '1');
    for (const name of texts) {
        const text = validation[name];
        if (text !== undefined) w.attribute(name, encodeXString(text));
    }
}
