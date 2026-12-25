// Empty Cells… (ADR-0885): Excel's "For empty cells show", a text a value cell with no value shows, drawn by ExPivot or
// by a Chrome's `emptyCells` slot from the same draft. It opens in the Layout menu's place, over the report.

import type { PivotChromeSlot, PivotEmptyCellsSlotContext, PivotEmptyCellsView } from './chrome';
import { ViewListeners } from './chrome';
import { popupFrame } from './menu';
import { actions, element, slottedPanel, type PanelDraft, type PivotPanel } from './panels';
import type { PivotScreenWords } from './words';

/** What Empty Cells… is opened on. */
export interface EmptyCellsModel {
    /** The layout's text, or undefined where it says none. */
    readonly text: string | undefined;
    readonly words: PivotScreenWords;
}

/** Whom Empty Cells… calls back. */
export interface EmptyCellsHandlers {
    /** OK's text, which is not the layout's; empty for cells left empty. */
    readonly apply: (text: string) => void;
    /** Cancel or Escape, or OK with nothing changed. */
    readonly cancel: () => void;
}

/** Empty Cells…'s draft: the text, until OK. */
export class EmptyCellsDraft implements PanelDraft<PivotEmptyCellsView> {
    readonly listeners = new ViewListeners();
    readonly #model: EmptyCellsModel;
    readonly #handlers: EmptyCellsHandlers;
    readonly #opened: string;
    #view: PivotEmptyCellsView;

    constructor(model: EmptyCellsModel, handlers: EmptyCellsHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        this.#opened = model.text === undefined ? '' : model.text;
        this.#view = this.#viewOf(this.#opened, undefined);
    }

    get view(): PivotEmptyCellsView {
        return this.#view;
    }

    setText(text: string): void {
        if (text !== this.#view.text) this.#say(this.#viewOf(text, undefined));
    }

    apply(): void {
        const { text } = this.#view;
        if (text === this.#opened) this.#handlers.cancel();
        // A row of a copied range is one line of cells a tab apart, so a cell holds neither.
        else if (/[\r\n\t]/.test(text)) this.#say(this.#viewOf(text, this.#model.words.word('empty-cells-one-line')));
        else this.#handlers.apply(text);
    }

    #viewOf(text: string, refusal: string | undefined): PivotEmptyCellsView {
        const { words } = this.#model;
        return Object.freeze({ title: words.word('empty-cells-heading'), textLabel: words.word('for-empty-cells-show'), text, ...(refusal === undefined ? {} : { refusal }) });
    }

    #say(view: PivotEmptyCellsView): void {
        this.#view = view;
        this.listeners.tell();
    }
}

/** Empty Cells… in its frame. */
export function emptyCellsPanel(document: Document, model: EmptyCellsModel, handlers: EmptyCellsHandlers, mount?: PivotChromeSlot<PivotEmptyCellsSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new EmptyCellsDraft(model, handlers);
    const name = words.word('empty-cells');
    if (mount !== undefined) {
        return slottedPanel(document, name, 'toolbar-end', 'emptyCells', mount, draft, handlers.cancel, words, input => ({
            setText: input((text: string) => { draft.setText(text); }),
        }));
    }
    const frame = popupFrame(document, 'toolbar-end', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', name);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-empty-cells');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;
    const row = element(document, 'label', 'ex-pivot-row');
    const label = element(document, 'span');
    label.textContent = draft.view.textLabel;
    const input = element(document, 'input', 'ex-pivot-text');
    input.type = 'text';
    input.value = draft.view.text;
    input.addEventListener('input', () => { draft.setText(input.value); });
    row.append(label, input);
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const buttons = actions(document, words, () => { draft.apply(); }, handlers.cancel).box;
    panel.append(title, row, buttons);
    draft.listeners.subscribe(() => {
        const now = draft.view.refusal;
        if (now === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = now;
            buttons.before(refusal);
        }
    });
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { input.focus(); }, close: () => { draft.listeners.clear(); } });
}
