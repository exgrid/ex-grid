// Saved Reports (ADR-0887): the Consumer's list of named layouts, read as it arrives, and Save Report As…, drawn by ExPivot
// or by a Chrome's `saveReport` slot from the same draft. The panel opens in the place of Reports ▾'s menu, over the report.

import type { PivotLayout } from '@ex-grid/pivot-engine';
import type { PivotChromeSlot, PivotSaveReportSlotContext, PivotSaveReportView } from './chrome';
import { ViewListeners } from './chrome';
import { popupFrame } from './menu';
import { actions, element, slottedPanel, type PanelDraft, type PivotPanel } from './panels';
import type { PivotScreenWords } from './words';

/** A Pivot Layout under a name (ADR-0887). */
export interface PivotSavedReport {
    /** The name the list shows; no two of a list are alike. */
    readonly name: string;
    /** What the report shows once opened. */
    readonly layout: PivotLayout;
}

/** The user asked for a Saved Report to be deleted. */
export interface PivotDeleteReportEvent {
    /** Its name. */
    readonly name: string;
}

/** `savedReports` as a script may hand it: names given, each once. */
export function checkedSavedReports(given: unknown): void {
    if (given === undefined) return;
    if (!Array.isArray(given)) throw new TypeError('savedReports is a list of Saved Reports, each a name and a layout (ADR-0887).');
    const names = new Set<string>();
    for (const report of given as readonly unknown[]) {
        if (typeof report !== 'object' || report === null || !('name' in report) || !('layout' in report) || typeof report.layout !== 'object' || report.layout === null) {
            throw new TypeError('A Saved Report is a name and a layout (ADR-0887).');
        }
        const { name } = report;
        if (typeof name !== 'string' || name.trim() === '') throw new TypeError('A Saved Report has a name that is not blank (ADR-0887).');
        if (names.has(name)) throw new RangeError(`Two Saved Reports are named '${name}': a name names one (ADR-0887).`);
        names.add(name);
    }
}

/** What Save Report As… is opened on. */
export interface SaveReportModel {
    /** The name it opens with; empty where no report of the list was opened. */
    readonly name: string;
    /** Whether the list has a report of that name. */
    readonly holds: (name: string) => boolean;
    readonly words: PivotScreenWords;
}

/** Whom Save Report As… calls back. */
export interface SaveReportHandlers {
    /** OK's name, not blank, without the spaces around it. */
    readonly apply: (name: string) => void;
    /** Cancel or Escape. */
    readonly cancel: () => void;
}

class SaveReportDraft implements PanelDraft<PivotSaveReportView> {
    readonly listeners = new ViewListeners();
    readonly #model: SaveReportModel;
    readonly #handlers: SaveReportHandlers;
    #view: PivotSaveReportView;

    constructor(model: SaveReportModel, handlers: SaveReportHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        this.#view = this.#viewOf(model.name, undefined);
    }

    get view(): PivotSaveReportView {
        return this.#view;
    }

    setName(name: string): void {
        if (name !== this.#view.name) this.#say(this.#viewOf(name, undefined));
    }

    apply(): void {
        const name = this.#view.name.trim();
        if (name === '') this.#say(this.#viewOf(this.#view.name, this.#model.words.word('report-name-needed')));
        else this.#handlers.apply(name);
    }

    #viewOf(name: string, refusal: string | undefined): PivotSaveReportView {
        const { words, holds } = this.#model;
        const saved = name.trim();
        return Object.freeze({
            title: words.word('save-report-heading'), nameLabel: words.word('report-name'), name,
            ...(holds(saved) ? { note: words.fill('report-replaces', saved) } : {}),
            ...(refusal === undefined ? {} : { refusal }),
        });
    }

    #say(view: PivotSaveReportView): void {
        this.#view = view;
        this.listeners.tell();
    }
}

/** Save Report As… in its frame. */
export function saveReportPanel(document: Document, model: SaveReportModel, handlers: SaveReportHandlers, mount?: PivotChromeSlot<PivotSaveReportSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new SaveReportDraft(model, handlers);
    const name = words.word('save-report-as');
    if (mount !== undefined) {
        return slottedPanel(document, name, 'toolbar-end', 'saveReport', mount, draft, handlers.cancel, words, input => ({
            setName: input((text: string) => { draft.setName(text); }),
        }));
    }
    const frame = popupFrame(document, 'toolbar-end', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', name);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-save-report');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;
    const row = element(document, 'label', 'ex-pivot-row');
    const label = element(document, 'span');
    label.textContent = draft.view.nameLabel;
    const input = element(document, 'input', 'ex-pivot-text');
    input.type = 'text';
    input.value = draft.view.name;
    input.addEventListener('input', () => { draft.setName(input.value); });
    row.append(label, input);
    // Always present, so what it comes to say while the name is typed is announced.
    const note = element(document, 'div', 'ex-pivot-note');
    note.setAttribute('role', 'status');
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const buttons = actions(document, words, () => { draft.apply(); }, handlers.cancel).box;
    panel.append(title, row, note, buttons);
    const say = (): void => {
        const { view } = draft;
        note.textContent = view.note === undefined ? '' : view.note;
        if (view.refusal === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = view.refusal;
            buttons.before(refusal);
        }
    };
    say();
    draft.listeners.subscribe(say);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { input.focus(); input.select(); }, close: () => { draft.listeners.clear(); } });
}
