// The Sheet's notice: its live region, in a line of its own beneath the grid. It says why something was refused and
// what an operation came to, and goes as the user moves on.

import type { GridSelection } from '@ex-grid/core';

// The live region, empty until something is said.
function noticeElement(): HTMLElement {
    const element = document.createElement('div');
    element.className = 'ex-sheet-notice';
    element.setAttribute('role', 'status');
    return element;
}

/** What the Sheet tells the user in words, and how long it stands. */
export class SheetNotice {
    /** The notice's element, a live region, which the Sheet stands beneath its grid. */
    readonly element: HTMLElement = noticeElement();
    // Whether the notice stands through the move that completes the gesture that told it (a commit's Enter).
    #outlivesMove = false;
    readonly #selectionNow: () => GridSelection | undefined;
    // The Selection the grid held as the notice was told.
    #over: GridSelection | undefined;

    /** @param selectionNow Reads the Selection as the grid holds it now. */
    constructor(selectionNow: () => GridSelection | undefined) {
        this.#selectionNow = selectionNow;
    }

    /** Says `sentence` in the notice. One the grid has already said in its own live region is shown but not said
     * again (ADR-0203). */
    tell(sentence: string, { outlivesMove = false, saidByGrid = false }: { readonly outlivesMove?: boolean; readonly saidByGrid?: boolean } = {}): void {
        this.#outlivesMove = outlivesMove;
        this.#over = this.#selectionNow();
        if (saidByGrid) {
            const span = document.createElement('span');
            span.setAttribute('aria-hidden', 'true');
            span.textContent = sentence;
            this.element.replaceChildren(span);
            return;
        }
        this.element.textContent = sentence;
    }

    /** What the notice says now. */
    get text(): string {
        return this.element.textContent;
    }

    /** The grid tells of a move to `selection`: what the notice said is behind the user, unless it was told by the
     * gesture that moved, or over that very Selection, which the grid tells of after its paint: a paste pressed right
     * behind Ctrl+A is refused before the report of Ctrl+A arrives. */
    passed(selection: GridSelection): void {
        if (this.#over?.equals(selection) === true) return;
        if (this.#outlivesMove) this.#outlivesMove = false;
        else this.clear();
    }

    /** The notice says nothing. */
    clear(): void {
        this.#outlivesMove = false;
        this.#over = undefined;
        this.element.replaceChildren();
    }
}
