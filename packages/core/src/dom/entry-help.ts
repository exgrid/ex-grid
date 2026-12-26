// What stands under an editor while its text is typed, one at a time (ADR-0040): the candidates and the hint a Consumer's
// completion answers (ADR-0051, ADR-0058), the choices a column declares (ADR-0850), or the calendar of a date's column
// (ADR-0851).

import { filledWords } from '../chrome/filled-words';
import { defined, itemAt, unreachable } from '../must';
import { isThenable } from '../thenable';
import type { CellPosition } from '../selection/cell';
import { popoverAcross } from './menu-popover';
import { columnEditorLabelIds } from '../chrome/column-editor-words';
import { checkedChoices, choiceNamed, choicesFor, choicesOf, dayOfEntry, entryOfDay, mostChoicesListed, steppedText } from './column-editor';
import type { IsoDay } from '../query/dates';
import { calendarCulture, dayAllowed, dayByKey, dayWithin, CalendarBox } from './day-calendar';
import { monthAfter, type CalendarMonth } from '../query/iso-days';
import { checkedCompletion, completionKey, completionPlace, CompletionBox, type CompletionPlace } from './completion';
import { acceptCandidate, EditorCompletion, EditorHint } from '../cells/editor-text';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import type { OpenEdit, EditChoices, EditCalendar } from './open-edit';

/** What the help under an editor asks of the grid. */
export type EntryHelpHost<Row> = Pick<GridHost<Row>,
    'askReferences' | 'bandHeightPx' | 'bar' | 'barPx' | 'colouredText' | 'commits' | 'destroyed' | 'editor'
    | 'editText' | 'entries' | 'formulaBarPx' | 'ids' | 'inputOrder' | 'invalidate' | 'labelOf' | 'options' | 'places'
    | 'point' | 'root' | 'scroll' | 'scroller'>;

/** Stands the candidates, the choices or the calendar under the editor, and writes into the edit what is taken from them. */
export class EntryHelp<Row> {
    readonly #grid: EntryHelpHost<Row>;
    // Completion (ADR-0051): the answer shown and the candidate chosen in it, the number of the last question asked (an
    // answer to any other is stale and dropped, DC-18), and the text and caret the core last saw, so a caret the field
    // reports moved asks again and one that stayed does not. The caret is -1 while not known.
    #completion: { readonly answer: EditorCompletion; selected: number } | undefined;
    #asked = 0;
    #seen: { readonly text: string; readonly caret: number } | undefined;
    readonly #list: CompletionBox;
    readonly #calendar: CalendarBox;

    constructor(grid: EntryHelpHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        this.#list = new CompletionBox(doc, grid.ids, (index, answer) => { this.#accept(index, answer); });
        this.#calendar = new CalendarBox(doc, grid.ids, day => { this.#chooseDay(day); }, months => { this.#turnCalendar(months); });
    }

    /** An edit has opened on `text`. A character `typed` onto the cell is typing, and is asked about; an edit opened on the
     * cell's text is not, until the user types or moves the caret in it (ADR-0051). Opened by a press into the Formula
     * Bar, the caret is where the press put it, not known until the field reports it. */
    opened(edit: OpenEdit<Row>, text: string, typed: boolean): void {
        if (edit.choices !== undefined) {
            this.showChoices(edit, text);
        } else if (typed) {
            this.ask(edit, true, text.length);
        } else {
            this.close();
            this.#seen = { text, caret: edit.surface === 'bar' ? -1 : text.length };
        }
    }

    /** The edit is over: the list, the hint and the calendar answer it, and go with it (ADR-0051). */
    ended(): void {
        this.#calendar.element.remove();
        this.close();
        this.#seen = undefined;
    }

    /** The grid goes: a Chrome's contents of the list go first. */
    dispose(): void {
        this.#list.hide();
    }

    /** The list and the hint, and what the editor surfaces say of them to assistive technology: `aria-autocomplete`
     * where completion is declared, and while a list is shown, the list it controls and the chosen candidate on the
     * surface typed in. */
    paint(): void {
        const edit = this.#grid.editor.open;
        const shown = this.#completion;
        const box = this.#list;
        const place = edit === undefined || shown === undefined ? undefined : this.#placeOf(edit);
        if (place === undefined || shown === undefined) {
            box.hide();
            box.element.remove();
        } else {
            box.paint(shown.answer, shown.selected, this.#grid.options.chrome?.editorCompletion);
            this.#stand(box.element, defined(edit, 'the edit a list stands under'), place);
        }
        const listed = place !== undefined && this.listOpen() ? shown : undefined;
        const typedIn = edit === undefined ? undefined : this.#grid.editText.surface(edit);
        const autocomplete = this.#grid.options.completeEditorText === undefined && edit?.choices === undefined ? undefined : 'list';
        const cellField = edit === undefined ? undefined : this.#grid.editText.field(edit);
        for (const surface of [cellField, this.#grid.bar.text]) {
            if (surface === undefined) continue;
            const controls = surface === typedIn ? listed : undefined;
            writeAttribute(surface, 'aria-autocomplete', autocomplete);
            writeAttribute(surface, 'aria-controls', controls === undefined ? undefined : box.listId);
            writeAttribute(surface, 'aria-activedescendant', controls === undefined || controls.selected === -1 ? undefined : box.optionId(controls.selected));
        }
        this.#paintCalendar();
    }

    /** Whether a list of candidates is showing, the state in which ↑, ↓, Tab and Escape are the list's. A hint alone
     * takes no key. */
    listOpen(): boolean {
        const shown = this.#completion;
        return this.#grid.editor.open !== undefined && shown !== undefined && shown.answer.candidates.length > 0;
    }

    /** Whether the list is open over Point (ADR-0058, "What the tenth Windows run settled"): the caret stands where the
     * Consumer says a Reference can go, outside Caret, whose arrows are the editor's. ←, →, Home, End and the
     * Shift+arrows then point, as they would without the list, where in a list of names they are the editor's. */
    overPoint(edit: OpenEdit<Row>): boolean {
        return edit.mode !== 'caret' && this.#grid.point.canPoint(edit);
    }

    /** Whether the field's text or caret is not the one the core last saw. */
    moved(edit: OpenEdit<Row>): boolean {
        const seen = this.#seen;
        return seen === undefined || seen.text !== this.#grid.editText.of(edit) || seen.caret !== this.#grid.editText.caret(edit);
    }

    /**
     * Hands the edit's text and caret to the Consumer (ADR-0051). What is showing is taken down first, and every
     * earlier question is made stale: nothing answers the new text until its own answer comes. An answer given now is
     * shown in the pass already on its way. `listed` false shows the answer's hint alone: for the text Tab wrote, the
     * name just accepted as a rule, whose list would come back on it and keep Tab from moving on (ADR-0058, the tenth
     * Windows run).
     */
    ask(edit: OpenEdit<Row>, listed = true, caret = this.#grid.editText.caret(edit)): void {
        // A date typed is followed by its calendar, and ends the choosing by key (ADR-0851); a caret moved is not typing.
        if (edit.calendar !== undefined) {
            const text = this.#grid.editText.of(edit);
            if (this.#seen?.text !== text) {
                edit.calendar.open = true;
                edit.calendar.month = undefined;
                edit.calendar.choosing = undefined;
                this.#grid.invalidate();
            }
            this.#seen = { text, caret };
            return;
        }
        // A column's choices answer the text alone, whatever the caret does in it (ADR-0850).
        if (edit.choices !== undefined) {
            const text = this.#grid.editText.of(edit);
            if (this.#seen?.text === text) this.#seen = { text, caret };
            else this.showChoices(edit, text);
            return;
        }
        if (this.#completion !== undefined) {
            this.#completion = undefined;
            this.#grid.invalidate();
        }
        this.#asked += 1;
        const asked = this.#asked;
        const text = this.#grid.editText.of(edit);
        this.#seen = { text, caret };
        const complete = this.#grid.options.completeEditorText;
        // A caret not known is waited for, never guessed: a list for the wrong caret would replace the wrong span.
        if (complete === undefined || caret < 0 || caret > text.length) return;
        const answer: unknown = complete(text, caret);
        if (isThenable(answer)) {
            // A failure of the Consumer's reaches the page as its unhandled rejection, as a source's does (ADR-0025).
            void Promise.resolve(answer).then(later => { this.#show(asked, text, later, listed); });
            return;
        }
        this.#show(asked, text, answer, listed);
    }

    // Shows an answer, unless it is stale: asked before a later question, for text that is no longer the editor's,
    // or after the edit closed (ADR-0051, DC-18). Its hint alone where it was asked for without a list.
    #show(asked: number, text: string, given: unknown, listed: boolean): void {
        const checked = checkedCompletion(given);
        const edit = this.#grid.editor.open;
        if (this.#grid.destroyed || asked !== this.#asked || edit === undefined || this.#grid.editText.of(edit) !== text || checked === undefined) return;
        const answer = listed || checked.candidates.length === 0 ? checked
            : checked.hint === undefined ? EditorCompletion.none : new EditorCompletion({ candidates: [], hint: checked.hint });
        if (answer.isEmpty) return;
        this.#completion = { answer, selected: 0 };
        this.#grid.invalidate();
    }

    /** Takes the list and the hint down, and makes any answer still on its way stale. The text and caret it leaves
     * are seen: a caret that stays where it is asks nothing again. */
    close(): void {
        if (this.#completion !== undefined) this.#grid.invalidate();
        this.#completion = undefined;
        this.#asked += 1;
        const edit = this.#grid.editor.open;
        if (edit !== undefined) this.#seen = { text: this.#grid.editText.of(edit), caret: this.#grid.editText.caret(edit) };
    }

    /** A key typed while a list is open (ADR-0051): whether it was the list's. Closed over Point by ←, →, Home, End
     * or a Shift+arrow, the list lets the key point. Tab is the edit's as well where a candidate is the whole entry. */
    listKey(canonical: string, overPoint: boolean): boolean {
        const shown = defined(this.#completion, 'the list a key is typed in');
        const last = shown.answer.candidates.length - 1;
        const action = completionKey(canonical, overPoint);
        // Over a column's choices Tab commits the marked one and moves, as Enter does (ADR-0850).
        if (action === 'accept' && this.#grid.editor.open?.choices !== undefined) return false;
        switch (action) {
            case 'down': shown.selected = Math.min(last, shown.selected + 1); return true;
            case 'up': shown.selected = Math.max(0, shown.selected - 1); return true;
            case 'accept': this.#accept(shown.selected, shown.answer); return !shown.answer.endsEntry;
            case 'close': this.close(); return true;
            case 'closeAndPoint': this.close(); return false;
            case undefined: return false;
            default: return unreachable(action);
        }
    }

    /**
     * Accepts a candidate (ADR-0051), by Tab or a press on it: its span of the text is replaced by what it writes, in
     * both surfaces, and the caret stands after it. The list closes (ADR-0058, the tenth Windows run), and the new
     * text is asked about for its hint alone, so the hint for what was just accepted can follow.
     */
    #accept(index: number, shown: EditorCompletion): void {
        const edit = this.#grid.editor.open;
        // An accept carries the answer it was made on, and is refused once another has come (the spine's sixth rule).
        const candidate = this.listOpen() && this.#completion?.answer === shown ? shown.candidates[index] : undefined;
        if (edit === undefined || candidate === undefined) return;
        // A press on a choice writes it, and the Focus stays on its cell (ADR-0850).
        if (edit.choices !== undefined) {
            defined(this.#completion, 'the list a choice was pressed in').selected = index;
            this.#grid.inputOrder.answer();
            // The press means the choice alone, and is not taken again once an answer given later lands.
            this.#grid.commits.commit(false);
            this.#grid.invalidate();
            return;
        }
        const [text, caret] = acceptCandidate(this.#grid.editText.of(edit), candidate);
        this.#grid.editText.write(edit, text, caret, caret);
        this.#grid.askReferences();
        this.#grid.colouredText.gate();
        this.#grid.point.tell();
        this.#grid.invalidate();
        // Last: a Consumer's completion that throws leaves the References asked and the Point state told.
        this.ask(edit, false, caret);
    }

    // Where the box stands: beneath the surface typed in (ADR-0040). None before the grid has its geometry.
    #placeOf(edit: OpenEdit<Row>): CompletionPlace | undefined {
        const metrics = this.#grid.options.metrics;
        const inBar = edit.surface === 'bar' && this.#grid.options.formulaBar.shown;
        const geometry = this.#grid.scroll.geometry;
        if (!inBar && geometry === undefined) return undefined;
        return completionPlace({
            inBar, barPx: inBar ? this.#grid.formulaBarPx : this.#grid.barPx, nameBoxWidthPx: metrics.nameBoxWidthPx, bandHeightPx: this.#grid.bandHeightPx,
            rowHeightPx: metrics.rowHeightPx, visibleHeightPx: this.#grid.scroll.visibleHeightPx,
            cellLeftPx: inBar ? 0 : this.#grid.places.leftPxOf(edit.cell.column),
            cellTopPx: inBar || geometry === undefined ? 0 : geometry.viewportTopPxOf(edit.cell.row, this.#grid.scroll.topPx),
            cellHeightPx: inBar || geometry === undefined ? metrics.rowHeightPx : geometry.heightPxOf(edit.cell.row),
        });
    }

    // Stands a box beneath the surface typed in. A column's own, its choices or its calendar, stands in the editing
    // dialog where there is one, under its field (ADR-0850): the dialog covers the cell it would hang from.
    #stand(element: HTMLElement, edit: OpenEdit<Row>, place: CompletionPlace): void {
        const { leftPx, widths } = popoverAcross(place.leftPx, this.#grid.scroll.visibleWidthPx);
        const frame = edit.choices === undefined && edit.calendar === undefined ? undefined : edit.dialog;
        writeAttribute(element, 'style', frame !== undefined ? undefined : `left: ${leftPx}px; top: ${place.topPx}px; ${place.above ? 'transform: translateY(-100%); ' : ''}`
            + `${widths}; max-height: ${place.roomPx}px`);
        element.classList.toggle('ex-completion-framed', frame !== undefined);
        if (frame !== undefined) {
            if (element.parentNode !== frame.frame) frame.field.after(element);
        } else if (element.parentNode !== this.#grid.root) {
            this.#grid.scroller.after(element);
        }
    }

    /** Asks for the choices of the row an edit opens on (ADR-0850), once: answered later, the list is shown as they come. */
    choicesAt(at: CellPosition, row: Row): EditChoices | undefined {
        const { editor, column } = itemAt(this.#grid.options.columns, at.column);
        if (editor?.kind !== 'choice') return undefined;
        const answer = choicesOf(editor, row, column.name);
        if (!isThenable(answer)) return { listed: answer, asked: undefined };
        const choices: EditChoices = {
            listed: undefined,
            asked: Promise.resolve(answer).then(later => {
                choices.listed = checkedChoices(later, column.name);
                const edit = this.#grid.editor.open;
                if (this.#grid.destroyed || edit?.choices !== choices) return;
                this.showChoices(edit, this.#grid.editText.of(edit));
                this.#grid.invalidate();
            }),
        };
        return choices;
    }

    /** Shows the choices `text` narrows the list to, and marks the one a commit would write (ADR-0850): the one the text
     * names, else the first where nothing else may be written. An empty text marks none, so Enter over it writes a
     * Blank; and the text the edit opened on narrows nothing, so the list opens whole. */
    showChoices(edit: OpenEdit<Row>, text: string): void {
        this.#seen = { text, caret: this.#grid.editText.caret(edit) };
        this.#completion = undefined;
        this.#asked += 1;
        this.#grid.invalidate();
        const listed = edit.choices?.listed;
        const editor = itemAt(this.#grid.options.columns, edit.cell.column).editor;
        if (listed === undefined || editor?.kind !== 'choice') return;
        const opening = text === edit.untypedText;
        const found = opening ? listed : choicesFor(listed, text);
        if (found.length === 0) return;
        const named = text.trim() === '' ? undefined : choiceNamed(found, text);
        const at = named !== undefined ? found.indexOf(named) : opening || text.trim() === '' || editor.allowOther === true ? -1 : 0;
        // The list is a run of the choices found that holds the marked one, never more than it can hold at once.
        const from = at < mostChoicesListed ? 0 : Math.min(at, found.length - mostChoicesListed);
        const shown = found.slice(from, from + mostChoicesListed);
        const hint = shown.length === found.length ? undefined : new EditorHint({
            text: filledWords(this.#grid.labelOf(columnEditorLabelIds.moreChoices), { shown: String(shown.length), count: String(found.length) }),
        });
        const candidates = shown.map(choice => ({ label: choice, insert: choice, start: 0, length: text.length }));
        this.#completion = { answer: new EditorCompletion(hint === undefined ? { candidates } : { candidates, hint }), selected: at === -1 ? -1 : at - from };
    }

    /** Puts the choice a commit writes into the editor (ADR-0850): the one the list marks, or the one the text names but
     * for its letters' case. False while the choices are still on their way: the commit is pending, and `again` makes it
     * once they have come. */
    settleChoice(edit: OpenEdit<Row>, retake: boolean, again: () => boolean): boolean {
        const { choices } = edit;
        if (choices === undefined) return true;
        const name = itemAt(this.#grid.options.columns, edit.cell.column).column.name;
        if (choices.listed === undefined) {
            this.#grid.inputOrder.pend(defined(choices.asked, 'the choices a commit waits for'), {
                controller: new AbortController(), edit, phase: 'verdict', cancelled: () => { this.#grid.commits.cancelled(edit, name); },
            }, retake, again, () => {
                // Nothing can judge the text, so it is held with the reason; a new edit asks again (ADR-0850 section 3).
                if (this.#grid.editor.open === edit) this.#grid.editor.hold(edit, this.#grid.labelOf(columnEditorLabelIds.choicesNotArrived));
            });
            return false;
        }
        const shown = this.listOpen() ? this.#completion : undefined;
        const text = this.#grid.editText.of(edit);
        const marked = shown === undefined || shown.selected === -1 ? undefined : itemAt(shown.answer.candidates, shown.selected).insert;
        const editor = itemAt(this.#grid.options.columns, edit.cell.column).editor;
        const chosen = marked ?? (editor?.kind === 'choice' && editor.allowOther !== true ? choiceNamed(choices.listed, text) : undefined);
        if (chosen !== undefined && chosen !== text) this.#grid.editText.write(edit, chosen, chosen.length, chosen.length);
        this.close();
        return true;
    }

    /** ↑ or ↓ in a number's editor that declares a step (ADR-0850): whether it stepped, or had a step to refuse. */
    stepNumber(edit: OpenEdit<Row>, up: boolean): boolean {
        const { editor } = itemAt(this.#grid.options.columns, edit.cell.column);
        if (editor?.kind !== 'number' || editor.step === undefined) return false;
        const text = this.#grid.editText.of(edit);
        const stepped = steppedText(editor, text, up, this.#grid.options.culture);
        if (stepped !== undefined && stepped !== text) this.#grid.editText.write(edit, stepped, stepped.length, stepped.length);
        return true;
    }

    /** A key while a date is edited: Alt+↓ chooses from the calendar, opened again if it was closed, and the arrows and
     * their kin then move the day, which is written to the field as they go; Escape ends it, giving back the text it
     * began on. Every other key ends the choosing and is the editor's own. Whether the key was the calendar's. */
    calendarKey(edit: OpenEdit<Row>, canonical: string): boolean {
        const { calendar } = edit;
        const { editor, column } = itemAt(this.#grid.options.columns, edit.cell.column);
        if (calendar === undefined || editor?.kind !== 'date') return false;
        const text = this.#grid.editText.of(edit);
        const context = this.#grid.entries.entryContext(undefined);
        const read = dayOfEntry(column, text, context);
        if (canonical === 'Alt+ArrowDown') {
            calendar.open = true;
            calendar.month = undefined;
            calendar.choosing ??= { from: text };
            this.#writeDay(edit, dayWithin(read ?? calendar.today, editor));
            return true;
        }
        if (canonical === 'Escape' && calendar.open) {
            const { choosing } = calendar;
            calendar.open = false;
            calendar.choosing = undefined;
            if (choosing !== undefined && choosing.from !== text) this.#grid.editText.write(edit, choosing.from, choosing.from.length, choosing.from.length);
            this.#grid.invalidate();
            return true;
        }
        const to = calendar.choosing === undefined || read === undefined ? undefined : dayByKey(canonical, read, calendarCulture(this.#grid.options.culture.name).weekStart, editor);
        if (to === undefined) return false;
        calendar.month = undefined;
        this.#writeDay(edit, to);
        return true;
    }

    // Writes a day into the editor, the time its text held kept.
    #writeDay(edit: OpenEdit<Row>, day: IsoDay): void {
        const { column } = itemAt(this.#grid.options.columns, edit.cell.column);
        const text = this.#grid.editText.of(edit);
        const next = entryOfDay(column, text, day, this.#grid.entries.entryContext(undefined));
        if (next !== text) this.#grid.editText.write(edit, next, next.length, next.length);
        this.#seen = { text: next, caret: next.length };
        this.#grid.invalidate();
    }

    // A day pressed: written, as a press on a choice writes it, the Focus staying on its cell.
    #chooseDay(day: IsoDay): void {
        const edit = this.#grid.editor.open;
        if (edit?.calendar === undefined || this.#grid.inputOrder.answerOut) return;
        this.#grid.inputOrder.answer();
        this.#writeDay(edit, day);
        this.#grid.commits.commit(false);
        this.#grid.invalidate();
    }

    // A press on the calendar's button to another month: what is shown, and nothing of the edit.
    #turnCalendar(months: number): void {
        const edit = this.#grid.editor.open;
        if (edit?.calendar === undefined) return;
        const to = monthAfter(this.#monthShown(edit, edit.calendar), months);
        if (to === undefined) return;
        edit.calendar.month = to;
        this.#grid.invalidate();
    }

    #monthShown(edit: OpenEdit<Row>, calendar: EditCalendar): CalendarMonth {
        const { year, month } = calendar.month ?? dayOfEntry(itemAt(this.#grid.options.columns, edit.cell.column).column, this.#grid.editText.of(edit), this.#grid.entries.entryContext(undefined)) ?? calendar.today;
        return { year, month };
    }

    // The calendar, where the completion list would stand: the two never do together, a date's editor completing nothing.
    #paintCalendar(): void {
        const edit = this.#grid.editor.open;
        const box = this.#calendar;
        const { editor, column } = edit === undefined ? { editor: undefined, column: undefined } : itemAt(this.#grid.options.columns, edit.cell.column);
        const place = edit?.calendar?.open === true ? this.#placeOf(edit) : undefined;
        if (edit?.calendar === undefined || editor?.kind !== 'date' || column === undefined || place === undefined) {
            box.element.remove();
            return;
        }
        const chosen = dayOfEntry(column, this.#grid.editText.of(edit), this.#grid.entries.entryContext(undefined));
        const { min, max } = editor;
        box.paint({
            month: this.#monthShown(edit, edit.calendar), chosen: chosen !== undefined && dayAllowed(chosen, editor) ? chosen : undefined, today: edit.calendar.today,
            bounds: { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) }, culture: calendarCulture(this.#grid.options.culture.name),
            previousLabel: this.#grid.labelOf(columnEditorLabelIds.previousMonth), nextLabel: this.#grid.labelOf(columnEditorLabelIds.nextMonth),
        });
        this.#stand(box.element, edit, place);
        const field = this.#grid.editText.surface(edit);
        if (field === undefined) return;
        writeAttribute(field, 'aria-controls', box.gridId);
        if (edit.calendar.choosing !== undefined && chosen !== undefined) writeAttribute(field, 'aria-activedescendant', box.dayId(chosen));
    }
}
