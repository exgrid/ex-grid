// The widths each cell's text is judged and laid out by (ADR-0875): the grid's own for a cell in its font, and those of
// the cell's own font for one that names it. Everything that asks how wide a cell's text is asks here, so that `####`, a
// wrapped line, a text that runs over the cells beside it and a row's height are decided by the font the cell is painted in.

import type { CellAppearance, CellTextMeasure } from '../cells/cell-appearance';
import type { CellTextMetrics } from '../columns/cell-text-metrics';
import { fontKeyText, type CellWeight, type FontKey, type GridFont, type MeasuredFont } from '../columns/measured-font';
import { WrapGeometry } from '../columns/wrapped-text';
import type { LineMetrics } from './row-fitting';

/** What one cell's text is judged and laid out by. */
export interface TextWidths {
    /** What a Consumer fits its painted text with: a font of the cell's own is read when a width of it is asked for. */
    readonly measure: CellTextMeasure;
    /** The widths the cell is judged `####` by. Reads a font of its own. */
    readonly metrics: CellTextMetrics;
    /** The widths its lines are broken by, with every glyph at its own width where the font was measured. Reads the font. */
    readonly lineMetrics: CellTextMetrics;
    /** How wide `text` stands on screen on one line, as near as the widths say. Reads the font. */
    paintedWidthPx(text: string): number;
    /** Where its lines stand in a row, and how tall a row they ask for. */
    readonly lines: WrapGeometry;
    /** The font the cell is painted in where it is not the grid's. */
    readonly own: FontKey | undefined;
}

/** What the widths of a grid's cells are made of. */
export interface CellWidthsTerms {
    /** The font the grid paints a cell in that names none. */
    readonly font: FontKey;
    readonly rowHeightPx: number;
    /** The widths the grid's own font is judged by. */
    readonly cellMetrics: CellTextMetrics;
    /** The widths a line in the grid's own font is broken by. */
    readonly line: LineMetrics;
    /** Reads a font a cell names, for one weight, from the document's ledger (ADR-0630). */
    readonly read: (key: FontKey, weight: CellWeight) => MeasuredFont;
}

/** The widths of one grid's cells: the same object while none of those asked for moved, which is what a painted row goes by. */
export class CellWidths {
    readonly #terms: CellWidthsTerms;
    readonly #regular: TextWidths;
    readonly #bold: TextWidths;
    readonly #own = new Map<string, OwnWidths>();

    private constructor(terms: CellWidthsTerms) {
        this.#terms = terms;
        const lines = new WrapGeometry(terms.rowHeightPx, terms.font.sizePx);
        this.#regular = gridWidths(terms, lines, false);
        this.#bold = gridWidths(terms, lines, true);
    }

    /** The widths under `terms`, and `previous` again where none it was asked for moved. */
    static of(terms: CellWidthsTerms, previous: CellWidths | undefined): CellWidths {
        return previous !== undefined && previous.#answersFor(terms) ? previous : new CellWidths(terms);
    }

    #answersFor(terms: CellWidthsTerms): boolean {
        const held = this.#terms;
        return fontKeyText(held.font) === fontKeyText(terms.font) && held.rowHeightPx === terms.rowHeightPx && held.cellMetrics.equals(terms.cellMetrics)
            && held.line.answersAs(terms.line) && [...this.#own.values()].every(own => own.answersAs(terms));
    }

    /** The widths of a cell in the grid's font. */
    get plain(): TextWidths {
        return this.#regular;
    }

    /** The widths of a cell that looks like `appearance`. */
    of(appearance: Pick<CellAppearance, 'font' | 'bold'> | undefined): TextWidths {
        const bold = appearance?.bold === true;
        const own = ownFontKey(appearance?.font, this.#terms.font);
        if (own === undefined) return bold ? this.#bold : this.#regular;
        const name = `${bold ? 'b' : 'r'}${fontKeyText(own)}`;
        let widths = this.#own.get(name);
        if (widths === undefined) {
            widths = new OwnWidths(own, bold ? 'bold' : 'regular', this.linesOf(own.sizePx), this.#terms, () => this.of({ font: own, bold: true }).measure);
            this.#own.set(name, widths);
        }
        return widths;
    }

    /** Where lines of text of `sizePx` stand in this grid's rows. */
    linesOf(sizePx: number): WrapGeometry {
        const { font, rowHeightPx } = this.#terms;
        return new WrapGeometry(rowHeightPx, sizePx, sizePx > font.sizePx);
    }
}

/** The font a cell that names `font` is painted in, in a grid whose own is `grid`: undefined where that is the grid's. */
export function ownFontKey(font: GridFont | undefined, grid: FontKey): FontKey | undefined {
    if (font === undefined) return undefined;
    const { sizePx = grid.sizePx, family = grid.family } = font;
    return sizePx === grid.sizePx && family === grid.family ? undefined : { sizePx, family };
}

function gridWidths({ cellMetrics, line }: CellWidthsTerms, lines: WrapGeometry, bold: boolean): TextWidths {
    const metrics = bold ? cellMetrics.bold : cellMetrics;
    return {
        measure: metrics, metrics, lines, own: undefined,
        get lineMetrics() { return bold ? line.value.bold : line.value; },
        paintedWidthPx: text => line.paintedWidthPx(text, bold),
    };
}

/** The widths of a font a cell names, read from the document the first time one of them is asked for. */
class OwnWidths implements TextWidths, CellTextMeasure {
    readonly own: FontKey;
    readonly lines: WrapGeometry;
    readonly cellHorizontalPaddingPx: number;
    readonly #weight: CellWeight;
    readonly #terms: CellWidthsTerms;
    readonly #inBold: () => CellTextMeasure;
    #font: MeasuredFont | undefined;
    #metrics: CellTextMetrics | undefined;

    constructor(own: FontKey, weight: CellWeight, lines: WrapGeometry, terms: CellWidthsTerms, inBold: () => CellTextMeasure) {
        this.own = own;
        this.lines = lines;
        this.cellHorizontalPaddingPx = terms.cellMetrics.cellHorizontalPaddingPx;
        this.#weight = weight;
        this.#terms = terms;
        this.#inBold = inBold;
    }

    get #read(): MeasuredFont {
        this.#font ??= this.#terms.read(this.own, this.#weight);
        return this.#font;
    }

    /** Whether what was read of this font is what `terms` read of it: where nothing was, nothing was laid out by it. */
    answersAs(terms: CellWidthsTerms): boolean {
        return this.#font === undefined || this.#font.equals(terms.read(this.own, this.#weight));
    }

    get measure(): CellTextMeasure {
        return this;
    }

    get metrics(): CellTextMetrics {
        // A font read for one weight charges it whichever is asked for.
        this.#metrics ??= this.#read.cellMetrics(this.cellHorizontalPaddingPx);
        return this.#metrics;
    }

    get lineMetrics(): CellTextMetrics {
        return this.metrics;
    }

    paintedWidthPx(text: string): number {
        return this.#read.paintedWidthPx(text, this.#weight === 'bold');
    }

    get digitWidthPx(): number {
        return this.metrics.digitWidthPx;
    }

    get bold(): CellTextMeasure {
        return this.#weight === 'bold' ? this : this.#inBold();
    }

    contentWidthPx(columnWidthPx: number): number {
        return this.#terms.cellMetrics.contentWidthPx(columnWidthPx);
    }

    textWidthPx(text: string): number {
        return this.metrics.textWidthPx(text);
    }
}
