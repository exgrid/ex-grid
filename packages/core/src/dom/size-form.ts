// The Column width form (ADR-0581) and the Row height form (ADR-0871): what a menu opens for a size typed rather than
// dragged, in the grid's popover frame as the grid's own contents. It is a field, OK and Cancel: OK, or Enter in the
// field, hands the typed size to the grid, which reports it as a grip's drag would; a size outside its bounds, or not a
// whole number where it counts pixels, is refused where it was typed, and nothing is reported. Escape, Cancel and a press elsewhere
// close it as every popover closes. The words are the Chrome's, resolved by id.

/** The ids of the form's own words, which a column's width and a row's height each have. */
export interface SizeFormLabelIds {
    readonly field: string;
    readonly apply: string;
    readonly cancel: string;
    readonly outOfRange: string;
}

/** What the form needs of the grid. */
export interface SizeFormOptions {
    /** A name unique to this opening, for the field's label and message. */
    readonly id: string;
    /** The size the column or the row has now, which the field opens holding, in what the form counts in. */
    readonly size: number;
    /** The least and the greatest size it takes (ADR-0016, ADR-0871). */
    readonly min: number;
    readonly max: number;
    /** Whether it takes a part of what it counts in, as points do; pixels are whole. */
    readonly fractional: boolean;
    /** Which words it asks for. */
    readonly labels: SizeFormLabelIds;
    /** The words for an id. */
    readonly words: (id: string) => string;
    /** A size accepted. */
    readonly apply: (size: number) => void;
    /** Cancel pressed. */
    readonly cancel: () => void;
    /** A size refused, in the words the form shows. */
    readonly refused: (words: string) => void;
}

/** The form's element and its field. */
export class SizeForm {
    readonly element: HTMLFormElement;
    readonly field: HTMLInputElement;
    readonly #message: HTMLElement;
    readonly #options: SizeFormOptions;

    constructor(doc: Document, options: SizeFormOptions) {
        this.#options = options;
        const { id, size, min, max, fractional, labels, words } = options;
        this.element = doc.createElement('form');
        this.element.className = 'ex-width-form';
        this.element.noValidate = true;
        const label = doc.createElement('label');
        label.className = 'ex-width-form-label';
        label.htmlFor = `${id}-field`;
        label.textContent = words(labels.field);
        this.field = doc.createElement('input');
        this.field.className = 'ex-width-form-field';
        this.field.id = `${id}-field`;
        this.field.type = 'number';
        this.field.inputMode = fractional ? 'decimal' : 'numeric';
        this.field.step = fractional ? 'any' : '1';
        this.field.min = String(min);
        this.field.max = String(max);
        this.field.value = String(fractional ? Math.round(size * 100) / 100 : Math.round(size));
        this.field.autocomplete = 'off';
        this.#message = doc.createElement('p');
        this.#message.className = 'ex-width-form-message';
        this.#message.id = `${id}-message`;
        this.#message.hidden = true;
        const actions = doc.createElement('div');
        actions.className = 'ex-width-form-actions';
        const ok = doc.createElement('button');
        ok.type = 'submit';
        ok.className = 'ex-width-form-apply';
        ok.textContent = words(labels.apply);
        const cancel = doc.createElement('button');
        cancel.type = 'button';
        cancel.className = 'ex-width-form-cancel';
        cancel.textContent = words(labels.cancel);
        cancel.addEventListener('click', () => { options.cancel(); });
        actions.append(ok, cancel);
        this.element.append(label, this.field, this.#message, actions);
        this.element.addEventListener('submit', this.#onSubmit);
    }

    readonly #onSubmit = (event: SubmitEvent): void => {
        event.preventDefault();
        const { min, max, fractional, labels, words } = this.#options;
        const typed = this.field.value.trim();
        const size = typed === '' ? Number.NaN : Number(typed);
        if (!(fractional ? Number.isFinite(size) : Number.isInteger(size)) || size < min || size > max) {
            // Refused where it was typed, never moved into range: the size would not be the one asked for.
            const said = words(labels.outOfRange).replaceAll('{min}', String(min)).replaceAll('{max}', String(max));
            this.#message.textContent = said;
            this.#message.hidden = false;
            this.field.setAttribute('aria-invalid', 'true');
            this.field.setAttribute('aria-describedby', this.#message.id);
            this.field.select();
            this.#options.refused(said);
            return;
        }
        this.#options.apply(size);
    };
}
