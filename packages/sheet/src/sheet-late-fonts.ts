// What was widened by the widths of a face painted in another's place, a web font still to load (ADR-0875 section 3): the
// operations whose columns are judged again once it has, and whether a Board's fitting is.

import type { CellFont, CellRange, NormalFont, Sheet, WorkbookStep } from '@ex-grid/sheet-engine';
import type { SheetFonts } from './sheet-fonts';
import type { SheetHistory } from './sheet-history';

/** An operation that entered numbers, by its first step, and where. */
export interface LateEntry {
    readonly first: WorkbookStep;
    readonly sheet: Sheet;
    readonly cells: readonly CellRange[];
}

/** What waits for a Sheet's late faces, and the hearing of them, which is the Sheet's own (ADR-0018). */
export class LateFonts {
    readonly #element: HTMLElement;
    readonly #loaded: () => void;
    readonly #hearing = new Map<string, () => void>();
    #entries: readonly LateEntry[] = [];
    #fits = false;

    /** `loaded` is told of each face that loads, with nothing of its font heard any more: what is judged again waits again
     * where another face of it is still to load. */
    constructor(element: HTMLElement, loaded: () => void) {
        this.#element = element;
        this.#loaded = loaded;
    }

    /** Has `entry` judged again once a face of `used` that is still to load has. */
    entered(entry: LateEntry, used: readonly CellFont[], fonts: SheetFonts): void {
        if (this.wait(used, entry.sheet.workbook.normalFont, fonts)) this.#entries = [...this.#entries, entry];
    }

    /** Has a Board's fitting done again, likewise. */
    fitted(used: readonly CellFont[], normal: NormalFont, fonts: SheetFonts): void {
        if (this.wait(used, normal, fonts)) this.#fits = true;
    }

    /** Hears each of `used` that has a face still to load, and answers whether any has. */
    wait(used: readonly CellFont[], normal: NormalFont, fonts: SheetFonts): boolean {
        let isLate = false;
        for (const font of used) {
            const name = `${String(font.bold)} ${String(font.size)} ${String(font.name)}`;
            if (!this.#hearing.has(name)) {
                const stop = fonts.onLoaded(this.#element, font, normal, () => {
                    this.#stop(name);
                    this.#loaded();
                });
                if (stop === undefined) continue;
                this.#hearing.set(name, stop);
            }
            isLate = true;
        }
        return isLate;
    }

    /** The operations to judge again that stand on `history`, the latest first, so that a cell entered twice is widened for in
     * the entry that holds. One undone waits there. One judged stays until it is no longer on it: the undo of a later one puts
     * back the width its column had before the face loaded. */
    entriesOn(history: SheetHistory): readonly LateEntry[] {
        if (this.#entries.length === 0) return this.#entries;
        this.#entries = this.#entries.filter(({ first }) => history.holds(first));
        return this.#entries.filter(({ first }) => history.stands(first)).toReversed();
    }

    /** Whether a Board's fitting is to be done again, asked once. */
    takeFits(): boolean {
        const fits = this.#fits;
        this.#fits = false;
        return fits;
    }

    /** Hears nothing, until what waits is judged again. */
    stop(): void {
        for (const name of this.#hearing.keys()) this.#stop(name);
    }

    /** Lets go of everything: another Workbook, or a Sheet destroyed. */
    clear(): void {
        this.stop();
        this.#entries = [];
        this.#fits = false;
    }

    #stop(name: string): void {
        this.#hearing.get(name)?.();
        this.#hearing.delete(name);
    }
}
