// What a grid with no rows shows in their place (ADR-0859): one sentence, and a button that clears the filter that left none.

/** What it shows now. */
interface EmptyShown {
    /** Where it stands: the box the rows would fill. */
    readonly style: string;
    readonly said: string;
    /** The button's words, or none without a filter to clear. */
    readonly clear: string | undefined;
    readonly onClear: () => void;
}

/** The sentence in the place of the rows, made when it is first shown. */
export class EmptyMessage {
    #made: { readonly box: HTMLElement; readonly words: HTMLElement; readonly button: HTMLButtonElement } | undefined;
    #onClear: (() => void) | undefined;

    /** Shows it after `beside` in `root`, and answers whether it came to say something it did not say before. */
    show(root: HTMLElement, beside: Element, shown: EmptyShown): boolean {
        const made = this.#made ??= this.#make(root.ownerDocument);
        const { box, words, button } = made;
        const news = box.parentNode === null || words.textContent !== shown.said;
        this.#onClear = shown.onClear;
        if (box.getAttribute('style') !== shown.style) box.setAttribute('style', shown.style);
        if (words.textContent !== shown.said) words.textContent = shown.said;
        if (shown.clear === undefined) button.remove();
        else {
            if (button.textContent !== shown.clear) button.textContent = shown.clear;
            if (button.parentNode === null) box.append(button);
        }
        if (box.parentNode === null) beside.after(box);
        return news;
    }

    /** Takes it away. */
    hide(): void {
        this.#made?.box.remove();
    }

    #make(document: Document): { readonly box: HTMLElement; readonly words: HTMLElement; readonly button: HTMLButtonElement } {
        const box = document.createElement('div');
        box.className = 'ex-empty';
        const words = document.createElement('div');
        words.className = 'ex-empty-words';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ex-empty-clear';
        button.addEventListener('click', () => { this.#onClear?.(); });
        box.append(words);
        return { box, words, button };
    }
}
