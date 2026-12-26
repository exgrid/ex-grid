// The Copy Notice (ADR-0980): while a copy is under way, a bar along the grid's top edge, filled as far as it has come,
// and a line under the header that says so, with a button that cancels it; and once it has ended, what became of it, until the
// user does something else. It stands over the rows, moves nothing under it, and a press on it reaches nothing but its button.

import { isA } from './any-window';
import { writeStyle } from './own-styles';

/** How far a copy under way has come, as the notice shows it. */
export interface CopyProgressShown {
    readonly words: string;
    /** The share done, in whole percent, or none where it is not known: the bar is then its empty track. */
    readonly percent: number | undefined;
    /** The words of the button that cancels it. */
    readonly cancel: string;
}

interface Made {
    readonly bar: HTMLElement;
    readonly done: HTMLElement;
    readonly band: HTMLElement;
    readonly words: HTMLElement;
    readonly button: HTMLButtonElement;
    readonly buttonWords: Text;
}

/** What the user does that takes an ended copy's sentence away, anywhere on the page. */
const nextInputs = ['keydown', 'pointerdown', 'wheel'] as const;

/** Keys that alone do nothing: the start of a chord, whose other key is the input. */
const modifiers: ReadonlySet<string> = new Set(['Control', 'Shift', 'Alt', 'Meta', 'CapsLock', 'AltGraph']);

/** The notice of one grid's copies, made when it first has something to say. */
export class CopyNotice {
    readonly #grid: { readonly root: HTMLElement };
    readonly #onCancel: () => void;
    readonly #onGone: () => void;
    #made: Made | undefined;
    #standing: 'progress' | 'sentence' | undefined;
    #topPx = 0;

    /** @param grid Whose root it stands over. @param onCancel Hears its button. @param onGone Hears that the user's
     * next input took a sentence away. */
    constructor(grid: { readonly root: HTMLElement }, onCancel: () => void, onGone: () => void) {
        this.#grid = grid;
        this.#onCancel = onCancel;
        this.#onGone = onGone;
    }

    /** What it shows: how far a copy has come, what became of one, or nothing. */
    get standing(): 'progress' | 'sentence' | undefined {
        return this.#standing;
    }

    /** Shows a copy under way. Without words the bar stands alone. */
    progress({ words, percent, cancel }: CopyProgressShown): void {
        const made = this.#make();
        this.#stopHearing();
        this.#standing = 'progress';
        writeStyle(made.done, percent === undefined ? undefined : `width: ${percent}%`);
        made.band.className = 'ex-copy-notice';
        if (made.words.textContent !== words) made.words.textContent = words;
        if (made.buttonWords.data !== cancel) made.buttonWords.data = cancel;
        made.button.hidden = cancel === '';
        this.#stand(made.bar, true);
        this.#stand(made.band, words !== '');
    }

    /** Says what became of a copy, until the user's next input. Without words it says nothing, and what stood goes. */
    say(sentence: string, refused: boolean): void {
        if (sentence === '') {
            this.hide();
            return;
        }
        const made = this.#make();
        this.#stopHearing();
        this.#standing = 'sentence';
        made.band.className = refused ? 'ex-copy-notice ex-copy-notice-refused' : 'ex-copy-notice';
        made.words.textContent = sentence;
        made.button.hidden = true;
        this.#stand(made.bar, false);
        this.#stand(made.band, true);
        // Heard on the document, and only while the sentence stands: the user who goes on elsewhere on the page has read it.
        for (const type of nextInputs) this.#grid.root.ownerDocument.addEventListener(type, this.#onNextInput, { capture: true, passive: true });
    }

    /** Takes it away. */
    hide(): void {
        this.#standing = undefined;
        this.#stopHearing();
        this.#made?.bar.remove();
        this.#made?.band.remove();
    }

    /** Where the notice stands: `topPx` under the grid's top edge, below the header. */
    place(topPx: number): void {
        this.#topPx = topPx;
        if (this.#made !== undefined) writeStyle(this.#made.band, `top: ${topPx}px`);
    }

    /** Whether `target` is in the notice. */
    holds(target: EventTarget | null): boolean {
        return this.#made !== undefined && isA(target, 'Node') && this.#made.band.contains(target);
    }

    readonly #onNextInput = (event: Event): void => {
        if (isA(event, 'KeyboardEvent')) {
            if (modifiers.has(event.key)) return;
            // An Escape typed in the grid is the grid's to answer, as a layer of its own (ADR-0012).
            if (event.key === 'Escape' && isA(event.target, 'Node') && this.#grid.root.contains(event.target)) return;
        }
        this.hide();
        this.#onGone();
    };

    #stopHearing(): void {
        for (const type of nextInputs) this.#grid.root.ownerDocument.removeEventListener(type, this.#onNextInput, { capture: true });
    }

    #stand(part: HTMLElement, stands: boolean): void {
        if (!stands) part.remove();
        else if (part.parentNode !== this.#grid.root) this.#grid.root.append(part);
    }

    #make(): Made {
        if (this.#made !== undefined) return this.#made;
        const doc = this.#grid.root.ownerDocument;
        const div = (className: string): HTMLElement => {
            const element = doc.createElement('div');
            element.className = className;
            return element;
        };
        const bar = div('ex-copy-bar');
        const done = div('ex-copy-bar-done');
        bar.append(done);
        const band = div('ex-copy-notice');
        const box = div('ex-copy-notice-box');
        const words = doc.createElement('span');
        words.className = 'ex-copy-notice-words';
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'ex-copy-notice-cancel';
        // Reached by Escape, or by a press, which leaves the keyboard where it is.
        button.tabIndex = -1;
        button.setAttribute('aria-keyshortcuts', 'Escape');
        const buttonWords = doc.createTextNode('');
        const key = doc.createElement('kbd');
        key.setAttribute('aria-hidden', 'true');
        key.textContent = 'Esc';
        button.append(buttonWords, key);
        box.addEventListener('mousedown', event => { event.preventDefault(); });
        button.addEventListener('click', () => { this.#onCancel(); });
        box.append(words, button);
        band.append(box);
        this.#made = { bar, done, band, words, button, buttonWords };
        this.place(this.#topPx);
        return this.#made;
    }
}
