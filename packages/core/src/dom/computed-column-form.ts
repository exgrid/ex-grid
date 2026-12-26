// The form a Computed Column is added and changed in (ADR-0894): what a column's menu opens in the grid's popover frame, as
// the grid's own contents, as the Column width form is. The user writes and reads columns by their headers, and a
// definition holds their names, so the form is where one becomes the other. What it cannot read is refused where it was
// typed, and nothing is reported. It is the width form's look, by its classes, which every Wrapper themes.

import { RowFormula, type RowFormulaRefusal } from '@ex-grid/data';
import { computedColumnLabelIds } from '../chrome/computed-column-words';
import type { ComputedColumnDefinition } from '../columns/computed-columns';
import { FormatCode } from '../shaped/format-code';
import { typeText } from './pending-commit';

/** A column of the grid as the form offers it. */
export interface ComputedFormColumn {
    readonly name: string;
    readonly header: string;
    /** Whether it holds numbers, which a formula reads. */
    readonly number: boolean;
    /** The columns a Computed Column reads, by name; none of any other. */
    readonly reads: readonly string[];
}

/** What the form hands back: a definition but for its name and its place. */
export interface ComputedFormAnswer {
    readonly header: string;
    readonly formula: string;
    readonly format?: string;
}

/** What the form needs of the grid. */
export interface ComputedColumnFormOptions {
    /** A name unique to this opening, for the fields' labels and message. */
    readonly id: string;
    /** The grid's columns, in order. */
    readonly columns: readonly ComputedFormColumn[];
    /** The column to change; none to add one. */
    readonly computed: ComputedColumnDefinition | undefined;
    /** The culture the formats' examples are written in. */
    readonly locale: string;
    /** The words for an id. */
    readonly words: (id: string) => string;
    /** A column accepted. */
    readonly apply: (made: ComputedFormAnswer) => void;
    /** Cancel pressed. */
    readonly cancel: () => void;
    /** A refusal, in the words the form shows. */
    readonly refused: (words: string) => void;
}

/** The formats offered, each with the number that shows what it does. */
const formats: readonly (readonly [string, number])[] = [['#,##0', 1234.5], ['#,##0.00', 1234.5], ['0.0%', 0.123]];

/** The form's element and its first field. */
export class ComputedColumnForm {
    readonly element: HTMLFormElement;
    /** The field of the column's name, which the form opens on. */
    readonly field: HTMLInputElement;
    readonly #formula: HTMLInputElement;
    readonly #format: HTMLSelectElement;
    readonly #message: HTMLElement;
    readonly #options: ComputedColumnFormOptions;
    // What a column is written by, its header where that names it alone, and the name each such word stands for.
    readonly #wordOf = new Map<string, string>();
    readonly #nameOf = new Map<string, string>();
    // The columns that cannot be read here: the one being changed, and those computed from it.
    readonly #circle: ReadonlySet<string>;

    constructor(doc: Document, options: ComputedColumnFormOptions) {
        this.#options = options;
        const { id, columns, computed, words, locale } = options;
        const names = new Set(columns.map(({ name }) => name));
        const headers = columns.map(({ header }) => header);
        for (const { name, header } of columns) {
            // A header two columns share, or that is another column's name, would read two ways: the name never does.
            const alone = header.trim() !== '' && headers.indexOf(header) === headers.lastIndexOf(header) && (header === name || !names.has(header));
            const word = alone ? header : name;
            this.#wordOf.set(name, word);
            this.#nameOf.set(name, name).set(word, name);
        }
        this.#circle = computed === undefined ? new Set() : computedFrom(computed.name, columns);

        this.element = doc.createElement('form');
        this.element.className = 'ex-width-form ex-computed-form';
        this.element.noValidate = true;
        this.field = this.#text(doc, 'name', words(computedColumnLabelIds.name), computed === undefined ? '' : computed.header);
        this.#formula = this.#text(doc, 'formula', words(computedColumnLabelIds.formula),
            computed === undefined ? '=' : RowFormula.renamed(computed.formula, name => mapped(this.#wordOf, name)));
        this.#formula.spellcheck = false;
        this.element.append(this.#buttons(doc));

        this.#format = doc.createElement('select');
        this.#format.id = `${id}-format`;
        this.#format.className = 'ex-width-form-field ex-computed-form-format';
        const option = (value: string, text: string): void => {
            const element = doc.createElement('option');
            element.value = value;
            element.textContent = text;
            this.#format.append(element);
        };
        option('', words(computedColumnLabelIds.plain));
        for (const [code, example] of formats) option(code, written(code, example, locale));
        const held = computed?.format;
        if (held !== undefined && !formats.some(([code]) => code === held)) option(held, held);
        this.#format.value = held === undefined ? '' : held;
        this.element.append(labelled(doc, this.#format.id, words(computedColumnLabelIds.format)), this.#format);

        this.#message = doc.createElement('p');
        this.#message.className = 'ex-width-form-message';
        this.#message.id = `${id}-message`;
        this.#message.hidden = true;
        const actions = doc.createElement('div');
        actions.className = 'ex-width-form-actions';
        const ok = doc.createElement('button');
        ok.type = 'submit';
        ok.className = 'ex-width-form-apply';
        ok.textContent = words(computedColumnLabelIds.apply);
        const cancel = doc.createElement('button');
        cancel.type = 'button';
        cancel.className = 'ex-width-form-cancel';
        cancel.textContent = words(computedColumnLabelIds.cancel);
        cancel.addEventListener('click', () => { options.cancel(); });
        actions.append(ok, cancel);
        this.element.append(this.#message, actions);
        this.element.addEventListener('submit', this.#onSubmit);
        // A refusal is of what was typed, and goes as more is.
        this.element.addEventListener('input', () => { this.#clear(); });
    }

    #text(doc: Document, part: string, label: string, value: string): HTMLInputElement {
        const field = doc.createElement('input');
        field.id = `${this.#options.id}-${part}`;
        field.className = `ex-width-form-field ex-computed-form-${part}`;
        field.type = 'text';
        field.value = value;
        field.autocomplete = 'off';
        this.element.append(labelled(doc, field.id, label), field);
        return field;
    }

    // A button for each column a formula here may read, which writes it in at the caret.
    #buttons(doc: Document): HTMLElement {
        const { columns, words } = this.#options;
        const group = doc.createElement('div');
        group.className = 'ex-computed-form-columns';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', words(computedColumnLabelIds.insert));
        for (const { name, number } of columns) {
            if (!number || this.#circle.has(name)) continue;
            const button = doc.createElement('button');
            button.type = 'button';
            const word = mapped(this.#wordOf, name);
            button.textContent = word;
            button.addEventListener('click', () => {
                // Where the caret last stood in the formula, over what was selected.
                this.#formula.focus();
                typeText(this.#formula, RowFormula.renamed('[@x]', () => word), 'insertText');
            });
            group.append(button);
        }
        return group;
    }

    readonly #onSubmit = (event: SubmitEvent): void => {
        event.preventDefault();
        this.#clear();
        const { columns, computed, words } = this.#options;
        const header = this.field.value.trim();
        if (header === '') {
            this.#refuse(this.field, words(computedColumnLabelIds.noName));
            return;
        }
        const typed = this.#formula.value.trim();
        if (typed === '' || typed === '=') {
            this.#refuse(this.#formula, words(computedColumnLabelIds.noColumn));
            return;
        }
        const formula = RowFormula.renamed(typed.startsWith('=') ? typed : `=${typed}`, word => mapped(this.#nameOf, word));
        const byName = new Map(columns.map(column => [column.name, column]));
        // A column that is hidden is none of the grid's, and a formula that reads one already may go on reading it.
        const kept = computed === undefined ? undefined : RowFormula.read(computed.formula, () => 'number');
        const reads = kept !== undefined && 'formula' in kept ? kept.formula.reads : [];
        const reading = RowFormula.read(formula, name => {
            const column = byName.get(name);
            if (column === undefined) return reads.includes(name) ? 'number' : undefined;
            return column.number ? 'number' : 'other';
        });
        if (!('formula' in reading)) {
            // The place is counted in what was typed, which the user sees, never in the names it was read by.
            const { refusal } = reading;
            const seen = refusal.reason === 'unread' ? RowFormula.read(typed.startsWith('=') ? typed : `=${typed}`, () => 'number') : reading;
            const added = typed.startsWith('=') ? 0 : 1;
            const why = 'formula' in seen ? refusal : seen.refusal;
            this.#refuse(this.#formula, why.reason === 'unread' && why.at - added > typed.length ? words(computedColumnLabelIds.unfinished) : this.#wordsOf(why, added));
            return;
        }
        const circle = reading.formula.reads.find(name => this.#circle.has(name));
        if (circle !== undefined) {
            this.#refuse(this.#formula, words(computedColumnLabelIds.circle).replaceAll('{column}', () => mapped(this.#wordOf, circle)));
            return;
        }
        const format = this.#format.value;
        this.#options.apply(Object.freeze({ header, formula, ...(format === '' ? {} : { format }) }));
    };

    #wordsOf(refusal: RowFormulaRefusal, added: number): string {
        const { words } = this.#options;
        const about = (id: string, name: string): string => words(id).replaceAll('{column}', () => mapped(this.#wordOf, name));
        switch (refusal.reason) {
            // A formula always begins with the `=` the form puts there, so what is left of it reads no column.
            case 'not-a-formula':
            case 'no-column': return words(computedColumnLabelIds.noColumn);
            case 'unknown-column': return about(computedColumnLabelIds.unknownColumn, refusal.name);
            case 'not-a-number': return about(computedColumnLabelIds.notANumber, refusal.name);
            case 'whole-column': return about(computedColumnLabelIds.wholeColumn, refusal.name);
            case 'zero-divisor': return words(computedColumnLabelIds.zeroDivisor);
            case 'open-parenthesis': return words(computedColumnLabelIds.openParenthesis);
            case 'function': return words(computedColumnLabelIds.aFunction).replaceAll('{name}', refusal.name);
            case 'unread': return words(computedColumnLabelIds.unread).replaceAll('{at}', Math.max(1, refusal.at - added).toString());
            default: throw new Error(`Internal: '${String(refusal satisfies never)}' is no reason to refuse a formula.`);
        }
    }

    #clear(): void {
        this.#message.hidden = true;
        for (const field of [this.field, this.#formula]) {
            field.removeAttribute('aria-invalid');
            field.removeAttribute('aria-describedby');
        }
    }

    #refuse(field: HTMLInputElement, said: string): void {
        this.#message.textContent = said;
        this.#message.hidden = false;
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', this.#message.id);
        field.focus();
        this.#options.refused(said);
    }
}

function labelled(doc: Document, field: string, text: string): HTMLLabelElement {
    const label = doc.createElement('label');
    label.className = 'ex-width-form-label';
    label.htmlFor = field;
    label.textContent = text;
    return label;
}

// A word none of the columns goes by stays as it was written, and is refused as it was written.
function mapped(map: ReadonlyMap<string, string>, key: string): string {
    const value = map.get(key);
    return value === undefined ? key : value;
}

/** The column `name`, and every one computed from it, itself or through others. */
function computedFrom(name: string, columns: readonly ComputedFormColumn[]): ReadonlySet<string> {
    const from = new Set([name]);
    for (let before = 0; before < from.size;) {
        before = from.size;
        for (const column of columns) {
            if (column.reads.some(read => from.has(read))) from.add(column.name);
        }
    }
    return from;
}

function written(code: string, example: number, locale: string): string {
    const reading = FormatCode.tryParse(code);
    if (!('format' in reading)) throw new Error(`Internal: the format code '${code}' cannot be read.`);
    return reading.format.format(example, locale);
}
