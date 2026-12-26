// The question an Error Alert of Warning or Information asks (ADR-0773 section 3), standing over the Sheet in the Sheet's own frame:
// the grid's popover is not used, because the grid opens none while an edit is, and the edit is what is asked about. It is an
// Input Root of its own (ADR-0240), so its keys are its own while the commit behind it is pending and what is typed at
// the grid waits. It has one answer: the first given.

import { elementAt } from './must';
import { isImeKey } from './ime-key';

/** What the user answers: the entry goes in, the editor keeps the text, or the edit ends without it. */
export type SheetAlertAnswer = 'enter' | 'edit' | 'drop';

/** A button of the question, the first being the one that holds the keyboard. */
export interface SheetAlertButton {
    readonly label: string;
    readonly answer: SheetAlertAnswer;
}

/** The question as one entry asks it. */
export class SheetAlert {
    /** The whole of it, the ground that takes every press beside the box included. */
    readonly element: HTMLElement;
    readonly #buttons: readonly HTMLButtonElement[];
    readonly #answered: (answer: SheetAlertAnswer) => void;
    #done = false;

    constructor(doc: Document, words: { readonly name: string; readonly title: string; readonly text: string; readonly style: 'warning' | 'information' },
        buttons: readonly SheetAlertButton[], first: number, answered: (answer: SheetAlertAnswer) => void) {
        this.#answered = answered;
        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-alert';
        this.element.setAttribute('data-ex-input-root', '');
        const box = doc.createElement('div');
        box.className = `ex-sheet-alert-box ex-sheet-alert-${words.style}`;
        box.setAttribute('role', 'alertdialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-label', words.title === '' ? words.name : words.title);
        const said = doc.createElement('div');
        said.className = 'ex-sheet-alert-said';
        if (words.title !== '') {
            const title = doc.createElement('div');
            title.className = 'ex-sheet-alert-title';
            title.textContent = words.title;
            said.append(title);
        }
        const text = doc.createElement('div');
        text.className = 'ex-sheet-alert-text';
        text.id = `ex-sheet-alert-${String(++alerts)}`;
        text.textContent = words.text;
        said.append(text);
        box.setAttribute('aria-describedby', text.id);
        const picture = doc.createElement('span');
        picture.className = 'ex-sheet-alert-picture';
        picture.setAttribute('aria-hidden', 'true');
        this.#buttons = buttons.map(({ label, answer }) => {
            const made = doc.createElement('button');
            made.type = 'button';
            made.textContent = label;
            made.addEventListener('click', () => { this.#answer(answer); });
            return made;
        });
        const actions = doc.createElement('div');
        actions.className = 'ex-popover-actions';
        actions.append(...this.#buttons);
        box.append(picture, said, actions);
        this.element.append(box);
        this.first = elementAt(this.#buttons, first);
        // A press on the ground takes the keyboard from no button, and starts no selection of the page's text.
        this.element.addEventListener('mousedown', event => { if (!this.#buttons.some(button => button === event.target)) event.preventDefault(); });
        this.element.addEventListener('contextmenu', event => { event.preventDefault(); });
        this.element.addEventListener('keydown', event => { this.#onKey(event, buttons); });
    }

    /** The button that takes the keyboard as the question opens. */
    readonly first: HTMLButtonElement;

    /** Takes the question away unanswered, where what it asks of is gone: nothing is entered. */
    withdraw(): void { this.#answer('drop'); }

    #onKey(event: KeyboardEvent, buttons: readonly SheetAlertButton[]): void {
        // Nothing pressed here is the grid's, or a shortcut's of the page's around the Sheet.
        event.stopPropagation();
        if (isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey) return;
        const { key } = event;
        const at = this.#buttons.findIndex(button => button === event.target);
        const step = key === 'Tab' ? (event.shiftKey ? -1 : 1) : key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
        if (step !== 0) {
            event.preventDefault();
            this.#buttons[(at + step + this.#buttons.length) % this.#buttons.length]?.focus();
            return;
        }
        // The key held down from the commit repeats here, and answers nothing.
        if (event.repeat) {
            event.preventDefault();
            return;
        }
        const chosen = key === 'Escape' ? buttons.find(({ answer }) => answer === 'drop') : buttons.find(({ label }) => letterOf(label) === key.toLowerCase());
        if (chosen === undefined) return;
        event.preventDefault();
        this.#answer(chosen.answer);
    }

    #answer(answer: SheetAlertAnswer): void {
        if (this.#done) return;
        this.#done = true;
        this.#answered(answer);
    }
}

let alerts = 0;

// The key that presses a button: the letter its label ends with in brackets, as Japanese labels name theirs, else its first.
const letterOf = (label: string): string => (/\(([^()])\)$/u.exec(label)?.[1] ?? label.charAt(0)).toLowerCase();
