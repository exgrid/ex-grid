// The stylesheets' notices (ADR-0123): a hidden line per stylesheet that a stylesheet of another version shows, so a page that kept an old one from its
// cache says to reload instead of painting the grid by rules that are not its own.

import type { GridChromeStylesheet } from './grid-chrome';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';

/** The notice of the grid's own stylesheet, and those of the stylesheets its Chrome brings, beside it. */
export class ReloadNotices {
    /** The grid's own stylesheet's notice. */
    readonly element: HTMLElement;
    // The Chrome's stylesheets' notices, and what they were made from.
    #brought: readonly HTMLElement[] = [];
    #made = '';

    constructor(doc: Document) {
        this.element = noticeOf(doc, stylesheetName, stylesheetStamp);
    }

    /** Says `words` in every notice, and makes the Chrome's again where its `sheets` or the words are others. */
    word(words: string, sheets: readonly GridChromeStylesheet[]): void {
        if (this.element.textContent !== words) this.element.textContent = words;
        const made = JSON.stringify([words, sheets.map(sheet => [sheet.name, sheet.stamp])]);
        if (made === this.#made) return;
        this.#made = made;
        for (const notice of this.#brought) notice.remove();
        this.#brought = sheets.map(sheet => {
            const notice = noticeOf(this.element.ownerDocument, sheet.name, sheet.stamp);
            notice.textContent = words;
            return notice;
        });
        this.element.after(...this.#brought);
    }
}

// A notice stands hidden until a stylesheet whose stamp is another shows it.
function noticeOf(doc: Document, name: string, stamp: string): HTMLElement {
    const notice = doc.createElement('div');
    notice.setAttribute('data-ex-notice', 'stylesheet');
    notice.setAttribute('data-ex-stylesheet', name);
    notice.setAttribute('data-ex-stamp', stamp);
    notice.style.display = 'none';
    return notice;
}
