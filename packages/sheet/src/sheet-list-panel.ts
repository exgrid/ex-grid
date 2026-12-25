// A cell's list of allowed values (ADR-0773 section 4), in the popover its Cell Button's press opens under it: a listbox holding the
// keyboard, the value the cell holds chosen. A source may name a column of thousands, so only the lines in view are in the
// DOM, on a height given inline from one number (ADR-0027). A press or Enter chooses, once. It decides nothing.

import { isImeKey } from './ime-key';

const linePx = 26;
// Excel's list shows eight.
const linesShown = 8;

/** The list as one opening shows it. */
export class SheetListPanel {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #texts: readonly string[];
    readonly #lines: HTMLElement;
    readonly #chosen: (at: number) => void;
    readonly #id = `ex-sheet-list-${String(++lists)}`;
    readonly #held: number;
    #at: number;
    #done = false;

    /** @param held The value the cell holds, or -1 where it holds none of them. */
    constructor(doc: Document, title: string, texts: readonly string[], held: number, minWidthPx: number, chosen: (at: number) => void) {
        this.#doc = doc;
        this.#texts = texts;
        this.#chosen = chosen;
        this.#held = held;
        this.#at = Math.max(held, 0);
        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-list';
        this.element.setAttribute('role', 'listbox');
        this.element.setAttribute('aria-label', title);
        this.element.tabIndex = 0;
        this.element.style.height = `${String(Math.min(texts.length, linesShown) * linePx)}px`;
        this.element.style.minWidth = `${String(minWidthPx)}px`;
        this.#lines = doc.createElement('div');
        this.#lines.className = 'ex-sheet-list-lines';
        this.#lines.setAttribute('role', 'presentation');
        this.#lines.style.height = `${String(texts.length * linePx)}px`;
        // The widest text holds the list's width, whichever lines are in the DOM.
        const widest = doc.createElement('div');
        widest.className = 'ex-sheet-list-widest';
        widest.setAttribute('aria-hidden', 'true');
        widest.textContent = texts.reduce((longest, text) => (text.length > longest.length ? text : longest), '');
        this.element.append(this.#lines, widest);
        this.element.addEventListener('scroll', () => { this.#paint(); });
        this.element.addEventListener('keydown', this.#onKey);
        this.element.addEventListener('click', event => {
            const line = event.target instanceof Element ? event.target.closest('[data-ex-at]') : null;
            if (line !== null) this.#choose(Number(line.getAttribute('data-ex-at')));
        });
        this.#paint();
    }

    /** Puts the keyboard on the list, the line it starts from in view: it can scroll once it stands in the frame. */
    takeKeyboard(): void {
        this.element.focus({ preventScroll: true });
        this.#reveal();
    }

    // The lines in view and one beyond each end.
    #paint(): void {
        const first = Math.max(Math.floor(this.element.scrollTop / linePx) - 1, 0);
        const last = Math.min(first + linesShown + 2, this.#texts.length - 1);
        const lines: HTMLElement[] = [];
        const add = (at: number): void => {
            const text = this.#texts[at];
            if (text === undefined) return;
            const line = this.#doc.createElement('div');
            line.className = 'ex-sheet-list-line';
            line.id = `${this.#id}-${String(at)}`;
            line.setAttribute('role', 'option');
            line.setAttribute('aria-selected', at === this.#held ? 'true' : 'false');
            line.setAttribute('aria-setsize', String(this.#texts.length));
            line.setAttribute('aria-posinset', String(at + 1));
            line.setAttribute('data-ex-at', String(at));
            if (at === this.#at) line.setAttribute('data-ex-active', '');
            line.style.top = `${String(at * linePx)}px`;
            line.style.height = `${String(linePx)}px`;
            line.style.lineHeight = `${String(linePx)}px`;
            line.textContent = text;
            lines.push(line);
        };
        for (let at = first; at <= last; at++) add(at);
        // The line the keys are on is in the DOM wherever the list is scrolled, since assistive technology is told it by its id.
        if (this.#at < first || this.#at > last) add(this.#at);
        this.#lines.replaceChildren(...lines);
        this.element.setAttribute('aria-activedescendant', `${this.#id}-${String(this.#at)}`);
    }

    #reveal(): void {
        const top = this.#at * linePx;
        const shown = linesShown * linePx;
        const { scrollTop } = this.element;
        if (top < scrollTop) this.element.scrollTop = top;
        else if (top + linePx > scrollTop + shown) this.element.scrollTop = top + linePx - shown;
        this.#paint();
    }

    readonly #onKey = (event: KeyboardEvent): void => {
        if (isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey) return;
        const last = this.#texts.length - 1;
        const { key } = event;
        const moved = { ArrowDown: this.#at + 1, ArrowUp: this.#at - 1, Home: 0, End: last, PageDown: this.#at + linesShown, PageUp: this.#at - linesShown }[key];
        if (moved !== undefined) this.#at = Math.min(Math.max(moved, 0), last);
        else if (key === 'Enter' && !event.repeat) this.#choose(this.#at);
        else if (key.length === 1) {
            // The next line that begins with the letter typed, going round: one key, one move, however fast it is typed.
            const letter = key.toLowerCase();
            const from = [...this.#texts.keys()].map(at => (this.#at + 1 + at) % this.#texts.length);
            this.#at = from.find(at => this.#texts[at]?.toLowerCase().startsWith(letter) === true) ?? this.#at;
        } else return;
        event.preventDefault();
        if (!this.#done) this.#reveal();
    };

    #choose(at: number): void {
        if (this.#done) return;
        this.#done = true;
        this.#chosen(at);
    }
}

let lists = 0;
