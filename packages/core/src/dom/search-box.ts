// The Search Box (ADR-0852): a band inside the grid's root, above the header, whose one field holds what the rows are
// searched for. The box keeps only what is typed and not yet asked; what is in force is the Filter's Search, which the
// source holds, so a view brought back shows its words here. It asks once the typing rests, and at once on Enter, on
// ↓ and as it is left, so the last thing typed is what the rows answer however fast it was typed. Unlike the Formula
// Bar's fields it is a tab stop of its own, before the grid: no key of the grid's leads into it.

import { onceRested } from '../../../shared/src/rest';
import { writeStyle } from './own-styles';
import type { GridClock } from '../source/grid-clock';

/** The Search Box's declaration in a grid's options (ADR-0852). */
export interface SearchBoxOptions {
    /** Shows the Search Box (ADR-0852): a band above the header with one field, whose words the rows are narrowed to.
     * The source answers them as the Filter's `search`, over the columns the grid shows. Its height is the header row's
     * and comes off `viewportHeight`. Off unless given; the handle's `search` narrows the rows either way, for a box of
     * your own. */
    readonly showSearchBox?: boolean;
}

/** What the box tells the grid. */
export interface SearchBoxHooks {
    /** The rows are to be searched for `text`; empty for no Search. */
    readonly ask: (text: string) => void;
    /** The keyboard goes to the grid: Escape in an empty box, or ↓. */
    readonly toGrid: () => void;
    /** Something typed began to wait, or stopped waiting. */
    readonly waited: () => void;
    /** The box took the keyboard. */
    readonly focused: () => void;
}

/** What one pass shows in the box. */
export interface SearchBoxPaint {
    readonly topPx: number;
    readonly heightPx: number;
    /** The band's width in pixels, or `undefined` to stretch with the root. */
    readonly widthPx: number | undefined;
    /** Whether the band's right half is another's, the Filter Builder's (ADR-0855). */
    readonly shared: boolean;
    /** The text of the Search in force; empty for none. */
    readonly text: string;
    /** Whether any column can be searched. */
    readonly enabled: boolean;
    readonly label: string;
    readonly clearLabel: string;
}

/** How long typing rests before the rows are asked, in milliseconds. */
export const restMs = 250;

/** The band's elements and the listeners on them. */
export class SearchBox {
    readonly band: HTMLElement;
    readonly field: HTMLInputElement;
    readonly #clear: HTMLButtonElement;
    readonly #clock: GridClock;
    readonly #hooks: SearchBoxHooks;
    #cancelRest: (() => void) | undefined;
    // The text of the Search in force as the last pass showed it.
    #inForce = '';

    constructor(doc: Document, clock: GridClock, hooks: SearchBoxHooks) {
        this.#clock = clock;
        this.#hooks = hooks;
        this.band = doc.createElement('div');
        this.band.className = 'ex-search-box';
        this.band.setAttribute('role', 'search');
        this.field = doc.createElement('input');
        for (const [name, value] of Object.entries({ type: 'text', class: 'ex-search-field', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' })) this.field.setAttribute(name, value);
        this.#clear = doc.createElement('button');
        for (const [name, value] of Object.entries({ type: 'button', class: 'ex-cross ex-search-clear', tabindex: '-1', 'data-ex-claims': 'click' })) this.#clear.setAttribute(name, value);
        const glass = doc.createElement('span');
        glass.className = 'ex-search-glass';
        glass.setAttribute('aria-hidden', 'true');
        this.band.append(glass, this.field, this.#clear);
        this.field.addEventListener('input', event => {
            this.#showClear();
            // An IME's text is asked for once it is confirmed.
            if (!Reflect.get(event, 'isComposing')) this.#rest();
        });
        this.field.addEventListener('compositionend', () => { this.#rest(); });
        this.field.addEventListener('focus', () => { hooks.focused(); });
        this.field.addEventListener('blur', () => { this.flush(); });
        this.field.addEventListener('keydown', event => {
            if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey) return;
            if (event.key === 'Escape' && this.field.value !== '') this.#empty();
            else if (event.key === 'Enter') this.flush();
            else if (event.key === 'Escape' || event.key === 'ArrowDown') {
                this.flush();
                hooks.toGrid();
            } else return;
            event.preventDefault();
        });
        this.#clear.addEventListener('mousedown', event => { event.preventDefault(); });
        this.#clear.addEventListener('click', () => {
            this.#empty();
            this.field.focus({ preventScroll: true });
        });
    }

    /** Whether something typed waits to be asked. */
    get waiting(): boolean {
        return this.#cancelRest !== undefined;
    }

    /** Asks what is typed now, where it waits. */
    flush(): void {
        if (!this.waiting) return;
        this.#stopRest();
        this.#hooks.ask(this.field.value);
        this.#hooks.waited();
    }

    paint(paint: SearchBoxPaint): void {
        const across = paint.widthPx === undefined ? paint.shared ? 'width: 50%' : 'right: 0' : `width: ${paint.shared ? paint.widthPx / 2 : paint.widthPx}px`;
        writeStyle(this.band, `top: ${paint.topPx}px; height: ${paint.heightPx}px; ${across}`);
        if (this.field.getAttribute('aria-label') !== paint.label) {
            this.field.setAttribute('aria-label', paint.label);
            this.field.placeholder = paint.label;
        }
        if (this.#clear.getAttribute('aria-label') !== paint.clearLabel) this.#clear.setAttribute('aria-label', paint.clearLabel);
        this.field.disabled = !paint.enabled;
        // A Search that changed is shown, whoever changed it; what the user is typing stands until then.
        const changed = paint.text !== this.#inForce;
        this.#inForce = paint.text;
        if (changed && !this.waiting && this.field.value.trim() !== paint.text) this.field.value = paint.text;
        this.#showClear();
    }

    /** The box is going: nothing typed is asked. */
    dispose(): void {
        this.#stopRest();
        this.band.remove();
    }

    #empty(): void {
        this.field.value = '';
        this.#showClear();
        this.#rest();
        this.flush();
    }

    #showClear(): void {
        this.#clear.hidden = this.field.value === '';
    }

    #rest(): void {
        this.#stopRest();
        this.#cancelRest = onceRested(this.#clock, restMs, () => { this.flush(); });
        this.#hooks.waited();
    }

    #stopRest(): void {
        this.#cancelRest?.();
        this.#cancelRest = undefined;
    }
}
