// The Data Validation dialog (ADR-0773 section 7), Excel's three tabs in the grid's popover frame as the rule dialog stands there
// (ADR-0770 section 5). It holds what is typed in a SheetValidationDraft, which makes the validation or says why it makes none,
// and decides nothing: OK hands the validation to the Sheet, which sets it or says why not. The tabs are ARIA's tabs pattern,
// one tab stop, the arrow keys and Home and End moving between them.

import { conditionOperators, validationAlertStyles, validationLimits, validationNumberKinds, type DataValidation } from '@ex-grid/sheet-engine';
import { elementAt, unreachable } from './must';
import type { SheetValidationDraft, SheetValidationField } from './sheet-validation';
import type { SheetValidationKind, SheetValidationLabel, SheetValidationTab, SheetWords } from './sheet-words';
import { isImeKey } from './ime-key';

// Excel's order.
const kinds: readonly SheetValidationKind[] = ['any', 'whole', 'decimal', 'list', ...validationNumberKinds.filter(kind => kind !== 'whole' && kind !== 'decimal'), 'custom'];
const tabs: readonly SheetValidationTab[] = ['settings', 'input', 'alert'];

/** What the dialog tells the Sheet. */
export interface SheetValidationPanelHooks {
    /** OK, over the validation the fields make: `undefined` where it was set, or why it was not, which the dialog shows, staying open. */
    readonly ok: (validation: DataValidation) => string | undefined;
    /** Cancel: the cells keep the validation they had. */
    readonly cancel: () => void;
}

/** The Data Validation dialog as one opening shows it. */
export class SheetValidationPanel {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #draft: SheetValidationDraft;
    readonly #hooks: SheetValidationPanelHooks;
    readonly #tabs = new Map<SheetValidationTab, HTMLButtonElement>();
    readonly #panel: HTMLElement;
    readonly #refusal: HTMLElement;
    readonly #fields = new Map<SheetValidationField, HTMLElement>();
    readonly #hasAlike: boolean;
    readonly #id = `ex-sheet-validation-${String(++panels)}`;
    #tab: SheetValidationTab = 'settings';

    /**
     * @param mixed Whether the Selection holds cells without the settings the fields open on.
     * @param hasAlike Whether other cells have those settings, for OK to reach.
     */
    constructor(doc: Document, words: SheetWords, draft: SheetValidationDraft, mixed: boolean, hasAlike: boolean, hooks: SheetValidationPanelHooks) {
        this.#doc = doc;
        this.#words = words;
        this.#draft = draft;
        this.#hooks = hooks;
        this.#hasAlike = hasAlike;
        this.element = this.#el('div', 'ex-sheet-rule ex-sheet-validation');
        const tabList = this.#el('div', 'ex-format-cells-tabs');
        tabList.setAttribute('role', 'tablist');
        tabList.setAttribute('aria-label', words.validation('title'));
        for (const tab of tabs) {
            const made = this.#button('ex-format-cells-tab', words.validation(`tab.${tab}`), () => { this.#show(tab, false); });
            made.id = `${this.#id}-tab-${tab}`;
            made.setAttribute('role', 'tab');
            made.setAttribute('aria-controls', `${this.#id}-panel`);
            made.addEventListener('keydown', this.#onTabKey);
            this.#tabs.set(tab, made);
            tabList.append(made);
        }
        this.#panel = this.#el('div', 'ex-sheet-validation-panel');
        this.#panel.id = `${this.#id}-panel`;
        this.#panel.setAttribute('role', 'tabpanel');
        this.#refusal = this.#el('div', 'ex-sheet-rule-refusal');
        this.#refusal.setAttribute('role', 'alert');
        const note = this.#el('div', 'ex-sheet-rule-hint');
        note.textContent = mixed ? words.validation('mixed') : '';
        const clear = this.#button('ex-sheet-rule-button ex-sheet-validation-clear', words.validation('label.clearAll'), () => {
            draft.clear();
            this.#show(this.#tab, false);
        });
        const foot = this.#el('div', 'ex-sheet-rule-foot');
        const actions = this.#el('div', 'ex-popover-actions');
        actions.append(clear, this.#button('ex-sheet-rule-button', words.rule('label.ok'), () => { this.#ok(); }),
            this.#button('ex-sheet-rule-button', words.rule('label.cancel'), () => { hooks.cancel(); }));
        foot.append(this.#refusal, actions);
        this.element.append(...(mixed ? [note] : []), tabList, this.#panel, foot);
        // What was refused is said until something is changed.
        this.element.addEventListener('input', () => { this.#refusal.textContent = ''; });
        // Enter is OK wherever the keyboard stands but on a button, which Enter presses, and in a message's text, whose line it ends.
        this.element.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
            if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLTextAreaElement) return;
            event.preventDefault();
            this.#ok();
        });
        this.#show('settings', false);
    }

    /** Puts the keyboard on Allow, the first field, as Excel's dialog opens. */
    takeKeyboard(): void {
        this.#panel.querySelector('select')?.focus({ preventScroll: true });
    }

    // Shows a tab, its controls built afresh from the draft; `focus` moves the keyboard onto its tab, as the arrows do.
    #show(tab: SheetValidationTab, focus: boolean): void {
        this.#tab = tab;
        for (const [each, button] of this.#tabs) {
            button.setAttribute('aria-selected', each === tab ? 'true' : 'false');
            button.tabIndex = each === tab ? 0 : -1;
        }
        this.#panel.setAttribute('aria-labelledby', `${this.#id}-tab-${tab}`);
        this.#refusal.textContent = '';
        this.#fields.clear();
        this.#panel.replaceChildren(...this.#contents(tab));
        if (focus) this.#tabs.get(tab)?.focus();
    }

    readonly #onTabKey = (event: KeyboardEvent): void => {
        const at = tabs.indexOf(this.#tab);
        const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
        const next = to === undefined ? undefined : tabs[to];
        if (next === undefined) return;
        event.preventDefault();
        this.#show(next, true);
    };

    #contents(tab: SheetValidationTab): readonly HTMLElement[] {
        switch (tab) {
            case 'settings': return this.#settings();
            case 'input': return this.#input();
            case 'alert': return this.#alert();
            default: return unreachable(tab);
        }
    }

    #settings(): readonly HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        const again = (at: number): void => {
            this.#show('settings', false);
            this.#panel.querySelectorAll('select').item(at).focus({ preventScroll: true });
        };
        const kind = this.#select(kinds, draft.kind, each => words.validation(`kind.${each}`), chosen => {
            draft.kind = chosen;
            again(0);
        });
        const fields = [this.#labelled('allow', kind)];
        const operands = draft.operandLabels;
        if (operands.length > 0) {
            fields.push(this.#labelled('data', this.#select(conditionOperators, draft.operator, each => words.rule(`operator.${each}`), chosen => {
                draft.operator = chosen;
                again(1);
            })));
        }
        operands.forEach((label, at) => {
            const [name, typed] = at === 0 ? (['first', draft.first] as const) : (['second', draft.second] as const);
            fields.push(this.#labelled(label, this.#field(name, typed, text => { draft[name] = text; })));
        });
        if (draft.kind === 'list') {
            fields.push(this.#labelled('source', this.#field('source', draft.source, text => { draft.source = text; })),
                this.#hint(words.validationItemsHint(draft.itemSeparator)));
        }
        if (draft.kind === 'custom') fields.push(this.#labelled('formula', this.#field('formula', draft.formula, text => { draft.formula = text; })));
        if (draft.kind !== 'any') {
            // Which cell a relative Reference is written for, while a Formula is what is typed.
            const from = this.#hint('');
            const sayCorner = (): void => { from.textContent = draft.hasFormula ? words.ruleFormulaFrom(draft.corner) : ''; };
            for (const field of this.#fields.values()) field.addEventListener('input', sayCorner);
            sayCorner();
            fields.push(from, this.#check('ignoreBlank', draft.ignoreBlank, on => { draft.ignoreBlank = on; }));
            if (draft.kind === 'list') fields.push(this.#check('dropDown', draft.dropDown, on => { draft.dropDown = on; }));
        }
        if (this.#hasAlike) fields.push(this.#check('alike', draft.alike, on => { draft.alike = on; }));
        return fields;
    }

    #input(): readonly HTMLElement[] {
        const draft = this.#draft;
        const title = this.#text(draft.inputTitle, validationLimits.title, text => { draft.inputTitle = text; });
        const text = this.#area(draft.inputText, validationLimits.inputText, typed => { draft.inputText = typed; });
        const shown = this.#check('showInput', draft.showsInput, on => {
            draft.showsInput = on;
            sync();
        });
        const sync = (): void => { for (const field of [title, text]) field.disabled = !draft.showsInput; };
        sync();
        return [shown, this.#labelled('title', title), this.#labelled('inputText', text)];
    }

    #alert(): readonly HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        const style = this.#select(validationAlertStyles, draft.alertStyle, each => words.validation(`style.${each}`), chosen => { draft.alertStyle = chosen; });
        const title = this.#text(draft.alertTitle, validationLimits.title, text => { draft.alertTitle = text; });
        const text = this.#area(draft.alertText, validationLimits.alertText, typed => { draft.alertText = typed; });
        text.placeholder = words.validation('default');
        const raised = this.#check('showAlert', draft.raisesAlert, on => {
            draft.raisesAlert = on;
            sync();
        });
        const sync = (): void => { for (const field of [style, title, text]) field.disabled = !draft.raisesAlert; };
        sync();
        return [raised, this.#labelled('style', style), this.#labelled('title', title), this.#labelled('alertText', text)];
    }

    #ok(): void {
        const taken = this.#draft.take(this.#words);
        if ('refused' in taken) {
            // Every field a refusal is about is on Settings.
            if (this.#tab !== 'settings') this.#show('settings', false);
            this.#refusal.textContent = taken.refused;
            this.#fields.get(taken.at)?.focus();
            return;
        }
        const refused = this.#hooks.ok(taken.validation);
        if (refused !== undefined) this.#refusal.textContent = refused;
    }

    // ---- Controls ----

    #el(tag: 'div' | 'span', className: string): HTMLElement {
        const made = this.#doc.createElement(tag);
        made.className = className;
        return made;
    }

    #button(className: string, text: string, act: () => void): HTMLButtonElement {
        const made = this.#doc.createElement('button');
        made.type = 'button';
        made.className = className;
        made.textContent = text;
        made.addEventListener('click', act);
        return made;
    }

    #hint(text: string): HTMLElement {
        const made = this.#el('div', 'ex-sheet-rule-hint');
        made.textContent = text;
        return made;
    }

    #labelled(label: SheetValidationLabel, control: HTMLElement): HTMLElement {
        const made = this.#doc.createElement('label');
        made.className = 'ex-sheet-rule-field';
        const caption = this.#el('span', 'ex-sheet-rule-caption');
        caption.textContent = this.#words.validation(`label.${label}`);
        made.append(caption, control);
        return made;
    }

    #text(value: string, longest: number | undefined, typed: (text: string) => void): HTMLInputElement {
        const made = this.#doc.createElement('input');
        made.type = 'text';
        made.autocomplete = 'off';
        if (longest !== undefined) made.maxLength = longest;
        made.value = value;
        made.addEventListener('input', () => { typed(made.value); });
        return made;
    }

    #field(name: SheetValidationField, value: string, typed: (text: string) => void): HTMLInputElement {
        const made = this.#text(value, undefined, typed);
        made.spellcheck = false;
        this.#fields.set(name, made);
        return made;
    }

    #area(value: string, longest: number, typed: (text: string) => void): HTMLTextAreaElement {
        const made = this.#doc.createElement('textarea');
        made.rows = 4;
        made.maxLength = longest;
        made.value = value;
        made.addEventListener('input', () => { typed(made.value); });
        return made;
    }

    #check(label: SheetValidationLabel, checked: boolean, changed: (on: boolean) => void): HTMLElement {
        const box = this.#doc.createElement('input');
        box.type = 'checkbox';
        box.checked = checked;
        box.addEventListener('change', () => { changed(box.checked); });
        const text = this.#el('span', '');
        text.textContent = this.#words.validation(`label.${label}`);
        const made = this.#doc.createElement('label');
        made.className = 'ex-sheet-rule-check';
        made.append(box, text);
        return made;
    }

    #select<T extends string>(offered: readonly T[], now: T, word: (each: T) => string, chosen: (each: T) => void): HTMLSelectElement {
        const made = this.#doc.createElement('select');
        for (const each of offered) {
            const option = this.#doc.createElement('option');
            option.value = each;
            option.textContent = word(each);
            made.append(option);
        }
        made.selectedIndex = offered.indexOf(now);
        made.addEventListener('change', () => { chosen(elementAt(offered, made.selectedIndex)); });
        return made;
    }
}

let panels = 0;
