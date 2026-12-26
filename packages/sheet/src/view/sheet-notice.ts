// The Sheet's notice: its live region, in a line of its own beneath the grid. It says why something was refused and
// what an operation came to, and goes as the user moves on.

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

    /** Says `sentence` in the notice. One the grid has already said in its own live region is shown but not said
     * again (ADR-0203). */
    tell(sentence: string, { outlivesMove = false, saidByGrid = false }: { readonly outlivesMove?: boolean; readonly saidByGrid?: boolean } = {}): void {
        this.#outlivesMove = outlivesMove;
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

    /** The user moved on: what the notice said is behind them, unless it was told by the gesture that moved. */
    passed(): void {
        if (this.#outlivesMove) this.#outlivesMove = false;
        else this.clear();
    }

    /** The notice says nothing. */
    clear(): void {
        this.#outlivesMove = false;
        this.element.replaceChildren();
    }
}
