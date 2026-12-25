// The user goes through what an AI changed of a sheet (ADR-0890): each cell marked where it stands, and a strip under the sheet
// that walks them, keeps them and puts them back. What is still to be gone through is worked out from two documents, never kept
// beside them, so that an undo, a typed value and another call each leave it right.

import type { SheetHandle } from '@ex-grid/sheet';
import { CellAddress, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { elementAt } from './must';
import { reviewBase, revertCells } from './sheet-merge';
import { revisedCells, type BoardCellRevision } from './sheet-revision';
import { count } from './words';

/** The changes of one sheet view still to be gone through. */
export class SheetReview {
    readonly #sheet: SheetHandle;
    readonly #view: string;
    readonly #strip: HTMLElement;
    readonly #said: HTMLElement;
    readonly #one: HTMLElement;
    // The buttons that say nothing of their own while one change is left.
    readonly #severals: readonly HTMLButtonElement[];
    // The document each cell goes back to: the one shown, but for the cells still to be gone through, which it has as they were.
    #base: WorkbookDocument | undefined;
    #now: WorkbookDocument;
    #left: readonly BoardCellRevision[] = [];
    #at = 0;

    /** `make` makes the strip's elements, as the Board makes all of its own. */
    constructor(sheet: SheetHandle, view: string, now: WorkbookDocument, make: <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => HTMLElementTagNameMap[K]) {
        this.#sheet = sheet;
        this.#view = view;
        this.#now = now;
        this.#strip = make('div', 'ex-board-review');
        this.#strip.setAttribute('role', 'group');
        this.#strip.setAttribute('aria-label', 'What was changed in the sheet');
        Object.assign(this.#strip.style, { marginTop: '6px', gap: '6px', flexDirection: 'column' });
        this.#said = make('span', 'ex-board-review-count');
        this.#said.setAttribute('role', 'status');
        this.#one = make('span', 'ex-board-review-cell');
        this.#one.setAttribute('aria-live', 'polite');
        const button = (label: string, press: () => void): HTMLButtonElement => {
            const made = make('button', 'ex-board-review-button', label);
            made.type = 'button';
            // Said whole, since a host's reset leaves a button no border and no ground: the ink around it, at its own size.
            Object.assign(made.style, { font: 'inherit', color: 'inherit', background: 'transparent', border: '1px solid color-mix(in srgb, currentColor 35%, transparent)', borderRadius: '4px', padding: '2px 8px', cursor: 'pointer' });
            made.addEventListener('click', press);
            return made;
        };
        const [previous, next] = [button('Previous', () => { this.#walk(-1); }), button('Next', () => { this.#walk(1); })];
        const [keep, back] = [button('Keep', () => { this.#keep([this.#current()]); }), button('Put back', () => { this.#putBack([this.#current()]); })];
        const [keepAll, allBack] = [button('Keep all', () => { this.#keep(this.#left); }), button('Put all back', () => { this.#putBack(this.#left); })];
        this.#severals = [previous, next, keepAll, allBack];
        // The words on a line of their own, so that no button moves from under the pointer as the user goes on.
        const words = make('div', 'ex-board-review-said');
        words.append(this.#said, this.#one);
        const line = make('div', 'ex-board-review-buttons');
        for (const one of [words, line]) Object.assign(one.style, { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' });
        line.append(previous, next, keep, back, keepAll, allBack);
        this.#strip.append(words, line);
        this.#show();
    }

    /** The strip, to stand under the sheet; not shown while there is nothing to go through. */
    get element(): HTMLElement {
        return this.#strip;
    }

    /** A Board changed the sheet from `before` to `after`: what it changed is added to what is left, each cell to go back to what it
     * was before the first change not gone through. */
    changed(before: WorkbookDocument, after: WorkbookDocument): void {
        const old = this.#base === undefined ? before : this.#over(this.#base, before, this.#left);
        this.#now = after;
        this.#base = reviewBase(old, after);
        this.#at = 0;
        this.#show();
    }

    /** The sheet now holds `now`, after anything but a Board: what the user wrote is theirs, and what they undid is as it was. */
    edited(now: WorkbookDocument, moved: boolean): void {
        const was = this.#now;
        this.#now = now;
        if (this.#base === undefined) return;
        // Cells moved stand at other addresses than they did, so none can be put back by its own.
        if (moved) this.#base = undefined;
        else this.#base = reviewBase(this.#over(now, this.#base, revisedCells(this.#view, was, now)), now);
        this.#show();
    }

    // `onto`, with `cells` as `from` has them.
    #over(from: WorkbookDocument, onto: WorkbookDocument, cells: readonly BoardCellRevision[]): WorkbookDocument {
        const named = new Set(cells.map(({ sheet, at }) => `${at}!${sheet.toUpperCase()}`));
        return revertCells(from, onto, (sheet, row, column) => named.has(`${new CellAddress(row - 1, column - 1).toString()}!${sheet.toUpperCase()}`));
    }

    #current(): BoardCellRevision {
        return elementAt(this.#left, this.#at);
    }

    #walk(by: number): void {
        this.#at = (this.#at + by + this.#left.length) % this.#left.length;
        this.#go();
    }

    #go(): void {
        const { sheet, at } = this.#current();
        this.#sheet.showCell(sheet, at);
        this.#say();
    }

    // On to the next, or, with none left, back to the sheet: the strip goes with the button that held the keyboard.
    #goOn(): void {
        if (this.#left.length > 0) this.#go();
        else this.#sheet.focus();
    }

    #keep(cells: readonly BoardCellRevision[]): void {
        if (this.#base === undefined) return;
        this.#base = this.#over(this.#now, this.#base, cells);
        this.#show();
        this.#goOn();
    }

    #putBack(cells: readonly BoardCellRevision[]): void {
        if (this.#base === undefined) return;
        // One step of the sheet's undo stack, which raises the sheet as it now is, and so comes back through `edited`.
        if (!this.#sheet.revise(this.#over(this.#base, this.#now, cells))) {
            this.#one.textContent = 'An edit is open in the sheet: finish it first.';
            return;
        }
        this.#goOn();
    }

    #show(): void {
        this.#left = this.#base === undefined ? [] : revisedCells(this.#view, this.#base, this.#now);
        if (this.#left.length === 0) this.#base = undefined;
        this.#at = Math.min(this.#at, Math.max(0, this.#left.length - 1));
        this.#strip.style.display = this.#left.length === 0 ? 'none' : 'flex';
        this.#sheet.markCells(this.#left.map(({ sheet, at, before, after }) => ({ sheet, at, message: before === after ? 'Its look was changed.' : before === 'null' ? 'Was empty.' : `Was ${before}` })));
        this.#say();
    }

    #say(): void {
        this.#said.textContent = `${count(this.#left.length, 'cell')} changed.`;
        for (const button of this.#severals) button.hidden = this.#left.length < 2;
        if (this.#left.length === 0) {
            this.#one.textContent = '';
            return;
        }
        const { sheet, at, before, after } = this.#current();
        const name = this.#now.sheets.length > 1 ? `${sheet} ${at}` : at;
        const what = before === after ? 'its look' : `${before === 'null' ? 'empty' : before} → ${after === 'null' ? 'empty' : after}`;
        this.#one.textContent = `${this.#left.length > 1 ? `${this.#at + 1} of ${this.#left.length}, ` : ''}${name}: ${what}`;
    }
}
