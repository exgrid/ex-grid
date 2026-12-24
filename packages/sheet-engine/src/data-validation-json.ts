// A Sheet's Data Validations as JSON (C#'s DataValidationJson.cs; ADR-0773): what a Sheet Document records from version 17,
// and what an edit and a copied block carry between .NET and the browser, one form for all three.
import { conditionOperators } from './conditional-format';
import {
    DataValidation, validationAlertStyles, validationNumberKinds, type ValidationAlert, type ValidationMessage, type ValidationRule,
} from './data-validation';
import type { JsonElement, JsonWriter } from './json-element';
import { made, Parts, readRanges } from './json-parts';
import { unreachable } from './must';
import { SheetDocumentError } from './sheet-document-parts';

/** Writes `validations` as the array `name` of the object being written, or as an element of the array being written. @internal */
export function writeDataValidations(json: JsonWriter, name: string | undefined, validations: readonly DataValidation[]): void {
    json.startArray(name);
    for (const validation of validations) writeDataValidation(json, validation);
    json.endArray();
}

/**
 * Writes one validation: `"ranges"`, `"allow"` (its rule, by its `"kind"`), and each setting that is not Excel's default:
 * `"ignoreBlank"`, `"dropDown"`, `"inputMessage"`, `"showsInputMessage"`, `"errorAlert"` and `"raisesErrorAlert"`.
 */
function writeDataValidation(json: JsonWriter, validation: DataValidation): void {
    json.startObject();
    json.startArray('ranges');
    for (const range of validation.ranges) json.string(undefined, range.toString());
    json.endArray();
    json.startObject('allow');
    writeRule(json, validation.rule);
    json.endObject();
    if (!validation.ignoreBlank) json.boolean('ignoreBlank', false);
    if (!validation.dropDown) json.boolean('dropDown', false);
    const { inputMessage, errorAlert } = validation;
    if (says(inputMessage)) {
        json.startObject('inputMessage');
        writeMessage(json, inputMessage);
        json.endObject();
    }
    if (!validation.showsInputMessage) json.boolean('showsInputMessage', false);
    if (errorAlert.style !== 'stop' || says(errorAlert)) {
        json.startObject('errorAlert');
        json.string('style', errorAlert.style);
        writeMessage(json, errorAlert);
        json.endObject();
    }
    if (!validation.raisesErrorAlert) json.boolean('raisesErrorAlert', false);
    json.endObject();
}

function says(message: ValidationMessage): boolean {
    return message.title !== '' || message.text !== '';
}

function writeMessage(json: JsonWriter, { title, text }: ValidationMessage): void {
    if (title !== '') json.string('title', title);
    if (text !== '') json.string('text', text);
}

function writeRule(json: JsonWriter, rule: ValidationRule): void {
    json.string('kind', rule.kind);
    switch (rule.kind) {
        case 'any': return;
        case 'whole':
        case 'decimal':
        case 'date':
        case 'time':
        case 'textLength':
            json.string('operator', rule.operator);
            json.string('first', rule.first);
            if (rule.second !== undefined) json.string('second', rule.second);
            return;
        case 'list':
            json.startArray('items');
            for (const item of rule.items) json.string(undefined, item);
            json.endArray();
            return;
        case 'listFrom':
            json.string('source', rule.source);
            return;
        case 'custom':
            json.string('formula', rule.formula);
            return;
        default:
            unreachable(rule);
    }
}

/** Reads what `writeDataValidations` writes. Throws a SheetDocumentError for anything it does not. @internal */
export function readDataValidations(array: JsonElement): DataValidation[] {
    if (array.kind !== 'array') throw new SheetDocumentError('The Data Validations are not an array.');
    return array.items.map(readDataValidation);
}

/** Reads one validation. @internal */
export function readDataValidation(element: JsonElement): DataValidation {
    const parts = new Parts(element, 'a Data Validation');
    const ranges = readRanges(parts, 'a Data Validation');
    const allow = new Parts(parts.required('allow'), 'what a Data Validation allows');
    const rule = readRule(allow);
    allow.end();
    const input = parts.optional('inputMessage');
    const alert = parts.optional('errorAlert');
    const options = {
        ignoreBlank: parts.flag('ignoreBlank', true),
        dropDown: parts.flag('dropDown', true),
        ...(input === undefined ? {} : { inputMessage: readMessage(new Parts(input, 'an Input Message')) }),
        showsInputMessage: parts.flag('showsInputMessage', true),
        ...(alert === undefined ? {} : { errorAlert: readAlert(new Parts(alert, 'an Error Alert')) }),
        raisesErrorAlert: parts.flag('raisesErrorAlert', true),
    };
    parts.end();
    return made(() => DataValidation.of(ranges, rule, options));
}

function readRule(parts: Parts): ValidationRule {
    const kind = parts.text('kind');
    const compared = validationNumberKinds.find(each => each === kind);
    if (compared !== undefined) {
        const operator = parts.oneOf('operator', conditionOperators);
        const first = parts.text('first');
        const second = parts.optional('second') === undefined ? undefined : parts.text('second');
        return { kind: compared, operator, first, ...(second === undefined ? {} : { second }) };
    }
    switch (kind) {
        case 'any': return { kind };
        case 'list': return { kind, items: parts.items('items').map(item => {
            if (item.kind !== 'string') throw new SheetDocumentError('An item of a Data Validation\'s list is not a text.');
            return item.value;
        }) };
        case 'listFrom': return { kind, source: parts.text('source') };
        case 'custom': return { kind, formula: parts.text('formula') };
        default: throw new SheetDocumentError(`'${kind}' is not a kind of Data Validation.`);
    }
}

function readMessage(parts: Parts): ValidationMessage {
    const [title, text] = ['title', 'text'].map(name => (parts.optional(name) === undefined ? '' : parts.text(name)));
    parts.end();
    if (title === undefined || text === undefined) throw new Error('Internal: a message is a title and a text.');
    return { title, text };
}

function readAlert(parts: Parts): ValidationAlert {
    const style = parts.oneOf('style', validationAlertStyles);
    return { style, ...readMessage(parts) };
}
