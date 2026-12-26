// The font each cell of a Sheet is painted in (ADR-0875 section 2): text in the Workbook's Normal Font in the Sheet's own
// font, whatever typeface the Normal Font names, and a Font that names a typeface or a size of its own beside it.

import { gridCellTextMeasure, gridPaintedFont, onGridCellFontLoaded, type CellTextMeasure, type FontKey, type GridFont, type GridTextOptions } from '@ex-grid/core';
import type { CellFont, NormalFont } from '@ex-grid/sheet-engine';

/** What a Font's typeface and size are painted as on one Sheet, whose grid is drawn with `options`. */
export class SheetFonts {
    readonly #options: GridTextOptions;
    readonly #painted: FontKey;
    // One object for each font, so that a cell's appearance is made of the same ones (ADR-0003).
    readonly #fonts = new Map<string, GridFont>();

    constructor(options: GridTextOptions) {
        this.#options = options;
        this.#painted = gridPaintedFont(options);
    }

    /** Whether every Font is painted and measured by `other` as by this. */
    answersAs(other: SheetFonts): boolean {
        const [mine, its] = [this.#painted, other.#painted];
        return mine.sizePx === its.sizePx && mine.family === its.family && this.#options.document === other.#options.document
            && gridCellTextMeasure(this.#options, {}) === gridCellTextMeasure(other.#options, {});
    }

    /** `size` points as the Sheet paints them, in pixels: in proportion to the Normal Font's, which is painted at the size of
     * the Sheet's own font. */
    pxOf(size: number, normal: NormalFont): number {
        return Math.round((size / normal.size) * this.#painted.sizePx * 1e3) / 1e3;
    }

    /** What a cell in `font` is painted in, each part the Sheet's where the Font names none; `undefined` for the Sheet's own font. */
    of(font: CellFont, normal: NormalFont): GridFont | undefined {
        const sizePx = font.size === undefined ? undefined : this.pxOf(font.size, normal);
        const family = font.name === undefined || !isPaintable(font.name) ? undefined : `"${font.name}", ${this.#painted.family}`;
        if (sizePx === undefined && family === undefined) return undefined;
        const key = `${String(sizePx)} ${String(family)}`;
        let known = this.#fonts.get(key);
        if (known === undefined) {
            known = Object.freeze({ ...(sizePx === undefined ? {} : { sizePx }), ...(family === undefined ? {} : { family }) });
            this.#fonts.set(key, known);
        }
        return known;
    }

    /** What the text of a cell in `font` is charged by. */
    measureOf(font: CellFont, normal: NormalFont): CellTextMeasure {
        return gridCellTextMeasure(this.#options, this.#looks(font, normal));
    }

    /** Hears a face that a cell in `font` is painted in load, where one is still to: `loaded` is called once `measureOf` answers
     * by it. Returns the function that stops hearing, or `undefined` where there is nothing to wait for. */
    onLoaded(element: HTMLElement, font: CellFont, normal: NormalFont, loaded: () => void): (() => void) | undefined {
        return onGridCellFontLoaded(element, this.#options, this.#looks(font, normal), loaded);
    }

    #looks(font: CellFont, normal: NormalFont): { readonly bold: boolean; readonly font?: GridFont } {
        const own = this.of(font, normal);
        return { bold: font.bold, ...(own === undefined ? {} : { font: own }) };
    }
}

// A name CSS can hold in quotes: one that would end the string, or the declaration, is kept in the document and painted in
// the Sheet's font, as a typeface this computer does not have is.
function isPaintable(name: string): boolean {
    return !/[;{}<>\\"\p{Cc}]/u.test(name);
}
