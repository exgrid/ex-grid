// Calculated Field… (ADR-0914): the calculated fields of the pane's layout, and the name and the formula of the one being written.
// Its draft is a layout, held until OK, and drawn by the built-in markup or a Chrome's slot alike (ADR-0390). The formula is
// shown with the fields' captions, and the layout holds their names.

import {
    pivotCalculatedFieldProblem, pivotCalculatedFieldsReading, pivotFieldsUnder, pivotFormulaFunctions, pivotFormulaName, pivotFoldedText, readPivotFormula,
    removeCalculatedField, renamePivotFormula, setCalculatedField, tickField, type PivotCalculatedFieldProblem, type PivotField, type PivotLayout,
} from '@ex-grid/pivot-engine';
import { ViewListeners, type PivotCalculatedFieldCommandId, type PivotCalculatedFieldSlotContext, type PivotCalculatedFieldView, type PivotChromeSlot } from './chrome';
import { popupFrame } from './menu';
import { defined } from './must';
import { actions, element, slottedPanel, type PanelDraft, type PanelHandlers, type PivotPanel } from './panels';
import type { PivotScreenWords } from './words';

/** What Calculated Field… is opened on. */
export interface CalculatedFieldModel {
    readonly layout: PivotLayout;
    /** The source's fields. */
    readonly fields: readonly PivotField[];
    readonly words: PivotScreenWords;
}

/** The names a formula is shown with: a field's caption, or its name where two fields are called alike. */
class ShownNames {
    readonly #shown = new Map<string, string>();
    readonly #names = new Map<string, string>();

    constructor(fields: readonly PivotField[]) {
        const uses = new Map<string, number>();
        const met = (text: string): void => { uses.set(pivotFoldedText(text), this.#usesOf(uses, text) + 1); };
        for (const { name, caption } of fields) {
            met(caption);
            if (pivotFoldedText(name) !== pivotFoldedText(caption)) met(name);
        }
        for (const { name, caption } of fields) {
            const shown = this.#usesOf(uses, caption) > 1 || /[\r\n\t]/u.test(caption) ? name : caption;
            this.#shown.set(name, shown);
            this.#names.set(pivotFoldedText(shown), name);
        }
    }

    /** How the field named `name` is shown; a name no field has, as it is. */
    shown(name: string): string {
        return this.#shown.get(name) ?? name;
    }

    /** The field `shown` stands for, in capitals or not; a text that is no field's, as it is. */
    name(shown: string): string {
        return this.#names.get(pivotFoldedText(shown)) ?? shown;
    }

    #usesOf(uses: ReadonlyMap<string, number>, text: string): number {
        return uses.get(pivotFoldedText(text)) ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- a text not met yet is used no times
    }
}

const begins = '=';

/** Calculated Field…'s draft (ADR-0914). */
export class CalculatedFieldDraft implements PanelDraft<PivotCalculatedFieldView> {
    readonly listeners = new ViewListeners();
    readonly #model: CalculatedFieldModel;
    readonly #handlers: PanelHandlers;
    #layout: PivotLayout;
    #names: ShownNames;
    #name = '';
    #formula = '';
    #view: PivotCalculatedFieldView;

    constructor(model: CalculatedFieldModel, handlers: PanelHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        this.#layout = model.layout;
        this.#names = this.#namesNow();
        this.#view = this.#viewOf(undefined);
    }

    get view(): PivotCalculatedFieldView {
        return this.#view;
    }

    setName(name: string): void {
        if (typeof name !== 'string') throw new TypeError('setName is handed the name as typed.');
        this.#name = name;
        this.#say(undefined);
    }

    setFormula(formula: string): void {
        if (typeof formula !== 'string') throw new TypeError('setFormula is handed the formula as typed.');
        this.#formula = formula;
        this.#say(undefined);
    }

    select(name: string): void {
        // A press of one crossed the press that deleted it.
        const field = this.#layout.calculatedFields?.find(each => each.name === name);
        if (field === undefined) return;
        this.#name = field.name;
        this.#formula = renamePivotFormula(field.formula, each => this.#names.shown(each));
        this.#say(undefined);
    }

    /** Puts a field into the formula in place of the characters from `start` to `end`, at its end where neither is given, and says
     * where the text goes on. Nothing goes before the `=`, which a formula not begun is given. */
    insert(name: string, start: number = this.#formula.length, end: number = start): void {
        if (!this.#view.insertable.some(field => field.name === name)) throw new RangeError(`insert is handed one of the panel's fields, not '${name}'.`);
        const text = this.#formula === '' ? begins : this.#formula;
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) throw new RangeError(`insert is handed where in the formula the field goes, not ${start} to ${end}.`);
        // The box may say where the keyboard stood in a formula since made shorter.
        const first = text.startsWith(begins) ? 1 : 0;
        const [from, to] = [Math.max(first, Math.min(start, text.length)), Math.max(first, Math.min(end, text.length))];
        const written = pivotFormulaName(this.#names.shown(name));
        this.#formula = text.slice(0, from) + written + text.slice(to);
        this.#say(undefined, from + written.length);
    }

    press(command: PivotCalculatedFieldCommandId): void {
        const button = this.#view.commands.find(({ id }) => id === command);
        if (button === undefined) throw new RangeError(`press is handed one of the panel's commands, not '${command}'.`);
        // A press that crossed the change that disabled it does nothing.
        if (!button.enabled) return;
        if (command !== 'delete') {
            this.#say(this.#write());
            return;
        }
        const { name } = defined(this.#standing(), 'the calculated field to delete');
        const reader = pivotCalculatedFieldsReading(defined(this.#layout.calculatedFields, 'the calculated fields'), name)[0];
        if (reader !== undefined) {
            this.#say(this.#model.words.fill('calculated-refused-read-by', reader.name));
            return;
        }
        this.#take(removeCalculatedField(this.#layout, name));
        this.#name = '';
        this.#formula = '';
        this.#say(undefined);
    }

    apply(): void {
        // OK takes what is typed and not yet added, as Excel's does.
        if (this.#unwritten()) {
            const refusal = this.#write();
            if (refusal !== undefined) {
                this.#say(refusal);
                return;
            }
        }
        if (this.#layout === this.#model.layout) this.#handlers.cancel();
        else this.#handlers.apply(this.#layout);
    }

    // The calculated field the name names, in capitals or not.
    #standing(): { readonly name: string; readonly formula: string } | undefined {
        const typed = pivotFoldedText(this.#name.trim());
        return this.#layout.calculatedFields?.find(({ name }) => pivotFoldedText(name) === typed);
    }

    #unwritten(): boolean {
        const standing = this.#standing();
        if (standing !== undefined) return this.#stored() !== standing.formula;
        return this.#name.trim() !== '' || !['', begins].includes(this.#formula.trim());
    }

    // The formula as the layout holds it.
    #stored(): string {
        return renamePivotFormula(this.#formula.trim(), shown => this.#names.name(shown));
    }

    // Adds the field, placed in Values, or changes the formula of the one of its name. Answers why it did not, in words.
    #write(): string | undefined {
        const { fields } = this.#model;
        const standing = this.#standing();
        // Read as it is shown first, so the character a refusal names is the one the user sees.
        const reading = readPivotFormula(this.#formula.trim());
        const field = { name: standing === undefined ? this.#name.trim() : standing.name, formula: this.#stored() };
        const problem = field.name !== '' && 'refusal' in reading ? reading.refusal : pivotCalculatedFieldProblem(this.#layout, field, fields);
        if (problem !== undefined) return this.#says(problem);
        const next = setCalculatedField(this.#layout, field);
        if (standing === undefined) {
            const made = defined(pivotFieldsUnder(fields, next.groups, next.calculatedFields).find(each => each.name === field.name), 'the calculated field just added');
            this.#take(tickField(next, made));
        } else this.#take(next);
        return undefined;
    }

    #take(layout: PivotLayout): void {
        this.#layout = layout;
        this.#names = this.#namesNow();
    }

    #namesNow(): ShownNames {
        return new ShownNames(pivotFieldsUnder(this.#model.fields, undefined, this.#layout.calculatedFields));
    }

    #says(problem: PivotCalculatedFieldProblem): string {
        const { words } = this.#model;
        const id = `calculated-refused-${problem.reason}`;
        switch (problem.reason) {
            case 'name-taken':
            case 'unknown-field':
            case 'arguments': return words.fill(id, problem.name);
            case 'function': return words.fill(id, problem.name, pivotFormulaFunctions.join(', '));
            case 'unread': {
                const rest = this.#formula.trim().slice(problem.at - 1);
                return rest === '' ? words.word('calculated-refused-ends') : words.fill(id, String(problem.at), rest);
            }
            case 'name-empty':
            case 'reads-itself':
            case 'too-large':
            case 'not-a-formula':
            case 'no-field':
            case 'open-parenthesis':
            case 'open-quote':
            case 'too-deep': return words.word(id);
            default: throw new Error(`Internal: a formula is refused for '${JSON.stringify(problem satisfies never)}'.`);
        }
    }

    #viewOf(refusal: string | undefined, caret?: number): PivotCalculatedFieldView {
        const { words, fields } = this.#model;
        const standing = this.#standing();
        const calculated = this.#layout.calculatedFields ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with none lists none
        const command = (id: PivotCalculatedFieldCommandId, enabled: boolean): PivotCalculatedFieldView['commands'][number] => Object.freeze({ id, label: words.word(`calculated-${id}`), enabled });
        // A field of numbers has a sum; and a calculated field does not read itself.
        const insertable = [...fields.filter(({ type }) => type === 'number').map(({ name }) => name), ...calculated.map(({ name }) => name).filter(name => name !== standing?.name)];
        return Object.freeze({
            title: words.word('calculated-field-title'),
            fieldsLabel: words.word('calculated-fields'),
            fields: Object.freeze(calculated.map(({ name, formula }) => Object.freeze({
                name, formula: renamePivotFormula(formula, each => this.#names.shown(each)), selected: name === standing?.name,
            }))),
            none: words.word('calculated-none'),
            nameLabel: words.word('calculated-name'),
            name: this.#name,
            formulaLabel: words.word('calculated-formula'),
            formula: this.#formula,
            insertLabel: words.word('calculated-insert'),
            insertable: Object.freeze(insertable.map(name => Object.freeze({ name, label: this.#names.shown(name), insertLabel: words.fill('calculated-insert-field', this.#names.shown(name)) }))),
            note: words.word('calculated-note'),
            commands: Object.freeze([
                command('add', standing === undefined && this.#name.trim() !== ''), command('modify', standing !== undefined && this.#unwritten()), command('delete', standing !== undefined),
            ]),
            ...(caret === undefined ? {} : { caret }),
            ...(refusal === undefined ? {} : { refusal }),
        });
    }

    // Any change of the draft takes back a refusal said for the draft before it.
    #say(refusal: string | undefined, caret?: number): void {
        this.#view = this.#viewOf(refusal, caret);
        this.listeners.tell();
    }
}

// The panel is nearly as tall as the pane, and its button stands halfway down: from there its refusal and OK would be out of sight.
const fromTop = 'ex-pivot-popup-top';

/** Calculated Field… (ADR-0914) in its frame, drawn by `mount` where a Chrome gives one. What cannot be added or deleted is
 * refused, the sentence said in the panel. */
export function calculatedFieldPanel(document: Document, model: CalculatedFieldModel, handlers: PanelHandlers, mount?: PivotChromeSlot<PivotCalculatedFieldSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new CalculatedFieldDraft(model, handlers);
    const name = words.word('calculated-field-title');
    if (mount !== undefined) {
        const slotted = slottedPanel(document, name, 'field-list', 'calculatedField', mount, draft, handlers.cancel, words, input => ({
            select: input((field: string) => { draft.select(field); }),
            setName: input((typed: string) => { draft.setName(typed); }),
            setFormula: input((typed: string) => { draft.setFormula(typed); }),
            insert: input((field: string, start?: number, end?: number) => { draft.insert(field, start, end); }),
            press: input((command: PivotCalculatedFieldCommandId) => { draft.press(command); }),
        }));
        slotted.element.classList.add(fromTop);
        return slotted;
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', name);
    frame.classList.add(fromTop);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-calculated-panel');
    const { view } = draft;
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = view.title;
    const button = (className: string, pressed: () => void): HTMLButtonElement => {
        const made = element(document, 'button', className);
        made.type = 'button';
        made.setAttribute('data-ex-claims', 'click');
        made.addEventListener('click', pressed);
        return made;
    };
    const group = (className: string, label: string): HTMLElement => {
        const made = element(document, 'div', className);
        made.setAttribute('role', 'group');
        made.setAttribute('aria-label', label);
        return made;
    };
    const list = group('ex-pivot-format-rules', view.fieldsLabel);
    const none = element(document, 'div', 'ex-pivot-note');
    none.textContent = view.none;
    const labelledRow = (label: string, box: HTMLElement): HTMLLabelElement => {
        const row = element(document, 'label', 'ex-pivot-row');
        const text = element(document, 'span');
        text.textContent = label;
        row.append(text, box);
        return row;
    };
    const nameBox = element(document, 'input', 'ex-pivot-text');
    nameBox.type = 'text';
    nameBox.addEventListener('input', () => { draft.setName(nameBox.value); });
    const formulaBox = element(document, 'textarea', 'ex-pivot-text ex-pivot-calculated-formula');
    formulaBox.rows = 2;
    formulaBox.spellcheck = false;
    formulaBox.addEventListener('input', () => { draft.setFormula(formulaBox.value); });
    const insertRow = element(document, 'div', 'ex-pivot-row');
    const insertLabel = element(document, 'span');
    insertLabel.textContent = view.insertLabel;
    const inserts = group('ex-pivot-calculated-inserts', view.insertLabel);
    insertRow.append(insertLabel, inserts);
    const note = element(document, 'div', 'ex-pivot-note');
    note.textContent = view.note;
    const commands = element(document, 'div', 'ex-pivot-calculated-commands');
    const buttons = new Map(view.commands.map(({ id, label }) => {
        const command = button('ex-pivot-format-command', () => { draft.press(id); });
        command.textContent = label;
        commands.append(command);
        return [id, command] as const;
    }));
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const done = actions(document, words, () => { draft.apply(); }, handlers.cancel).box;
    panel.append(title, list, labelledRow(view.nameLabel, nameBox), labelledRow(view.formulaLabel, formulaBox), insertRow, note, commands, done);
    let listed: PivotCalculatedFieldView | undefined;
    const redraw = (): void => {
        const now = draft.view;
        const active = document.activeElement;
        const inList = active !== null && list.contains(active);
        // The two lists are drawn again only when what they list changes, so a press in one keeps the keyboard there.
        if (JSON.stringify(listed?.fields) !== JSON.stringify(now.fields)) {
            list.replaceChildren(...(now.fields.length === 0 ? [none] : now.fields.map(({ name: field, formula, selected }) => {
                const row = button('ex-pivot-format-rule', () => { draft.select(field); });
                row.setAttribute('aria-pressed', String(selected));
                const says = element(document, 'span', 'ex-pivot-calculated-says');
                says.textContent = formula;
                row.append(field, ' ', says);
                return row;
            })));
            if (inList) list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
        }
        if (JSON.stringify(listed?.insertable) !== JSON.stringify(now.insertable)) {
            inserts.replaceChildren(...now.insertable.map(({ name: field, label, insertLabel: says }) => {
                const chip = button('ex-pivot-calculated-insert', () => {
                    draft.insert(field, formulaBox.selectionStart, formulaBox.selectionEnd);
                });
                chip.textContent = label;
                chip.setAttribute('aria-label', says);
                return chip;
            }));
        }
        listed = now;
        if (nameBox.value !== now.name) nameBox.value = now.name;
        if (formulaBox.value !== now.formula) formulaBox.value = now.formula;
        for (const { id, enabled } of now.commands) defined(buttons.get(id), 'a button of each command').setAttribute('aria-disabled', String(!enabled));
        if (now.caret !== undefined) {
            formulaBox.focus();
            formulaBox.setSelectionRange(now.caret, now.caret);
        }
        if (now.refusal === undefined) refusal.remove();
        else {
            refusal.textContent = now.refusal;
            // Over the buttons, so it stands beside the one pressed whatever the pane's height.
            commands.before(refusal);
        }
    };
    redraw();
    draft.listeners.subscribe(redraw);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { nameBox.focus(); }, close: () => { draft.listeners.clear(); } });
}
