// The fonts a grid is painted in (ADR-0630, ADR-0875). Each is measured by the browser once per document, in the ledger every grid of
// the page shares; a face that loads later has the options taken again, which read the ledger afresh.

import type { FontLoadReport } from './browser-reports';
import { FontLedger } from './font-ledger';
import {
    familyNames, fontKeyText, fontReadName, type CellWeight, type FontKey, type FontReading, type HeardFont, type MeasuredFont,
} from '../columns/measured-font';
import type { TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';

/** What the fonts of a grid ask of it. */
export type GridFontsHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'options' | 'reports' | 'retakeOptions' | 'root'>;

/** Has the browser measure each font the grid is painted in once per document, and hears a face of one of them load. */
export class GridFonts<Row> {
    readonly #grid: GridFontsHost<Row>;
    // The report of a face loaded, while the options are taken again for it.
    #report: FontLoadReport | undefined;
    // What hears the document's fonts, while the grid has read one.
    #watch: { readonly fonts: ReadonlyMap<string, HeardFont>; readonly stop: () => void } | undefined;
    // The fonts the cells have named that were read (ADR-0875).
    readonly #named = new Map<string, HeardFont>();
    // The font wrapped text is broken by, where the grid was given none.
    #lineKey: FontKey | undefined;

    constructor(grid: GridFontsHost<Row>) {
        this.#grid = grid;
    }

    /** The Measured Font of `key` in the grid's document (ADR-0630 section 2): the ledger's, read once per document, and
     * read again once for a report of a face that loaded while the options are taken again for it. */
    measured(key: FontKey, weight?: CellWeight): MeasuredFont {
        const ledger = FontLedger.of(this.#grid.root.ownerDocument);
        const read = (): FontReading => this.#grid.reports.readFont(this.#grid.root, key, weight);
        const settled = (): boolean => this.#grid.reports.fontSettled(this.#grid.root, key, weight);
        const report = this.#report;
        return report === undefined ? ledger.measured(key, read, settled, weight) : ledger.measuredAfter(key, report.cause, read, settled, weight);
    }

    /** The font wrapped text is broken by, heard from the moment it is read: at once where the grid's options are taken
     * already, and as they are where it was read to take them. */
    measuredLine(key: FontKey): MeasuredFont {
        const font = this.measured(key);
        if (key === this.#lineKey) this.#alsoHear({ key });
        return font;
    }

    /** The font a cell names, read for its weight alone and heard from then on (ADR-0875). */
    readonly measuredCell = (key: FontKey, weight: CellWeight): MeasuredFont => {
        const font = this.measured(key, weight);
        const heard = { key, weight };
        this.#named.set(fontReadName(key, weight), heard);
        this.#alsoHear(heard);
        return font;
    };

    /** The options were taken: the fonts they and the cells name are heard from here on. */
    hearOf(taken: TakenOptions<Row>): void {
        this.#lineKey = taken.lineFont?.key;
        this.#hear(this.#heardOf(taken));
    }

    /** The grid goes, and hears no font any more. */
    forget(): void {
        this.#hear([]);
    }

    // The fonts to hear: the one the grid was given, or the one its wrapped text was broken by, now or before these options,
    // and those its cells named while they may name any (ADR-0875).
    #heardOf({ fontKey, lineFont, cellPaint }: TakenOptions<Row>): readonly HeardFont[] {
        if (cellPaint.cellAppearance === undefined) this.#named.clear();
        const named = [...this.#named.values()];
        if (fontKey !== undefined) return [{ key: fontKey }, ...named];
        if (lineFont === undefined) return named;
        const { key, metrics } = lineFont;
        return metrics.isRead || this.#watch?.fonts.has(fontKeyText(key)) === true ? [{ key }, ...named] : named;
    }

    // Hears the document's fonts while the grid has read one, and only then; another set of them hears afresh (ADR-0630
    // section 4, ADR-0018).
    #hear(fonts: readonly HeardFont[]): void {
        const watch = this.#watch;
        const named = new Map(fonts.map(font => [fontReadName(font.key, font.weight), font]));
        if (watch !== undefined && watch.fonts.size === named.size && [...named.keys()].every(name => watch.fonts.has(name))) return;
        watch?.stop();
        this.#watch = undefined;
        if (named.size === 0 || this.#grid.destroyed) return;
        this.#watch = { fonts: named, stop: this.#grid.reports.observeFontLoading(this.#grid.root, [...named.values()], report => { this.#onLoad(named, report); }) };
    }

    #alsoHear(font: HeardFont): void {
        const heard = this.#watch?.fonts;
        if (heard?.has(fontReadName(font.key, font.weight)) !== true) this.#hear([...(heard === undefined ? [] : heard.values()), font]);
    }

    // A face loaded or failed: only one of the families this grid paints in is its business. A face loaded has the options
    // taken again, which asks the ledger for each font again for this report; a face failed is told, and the grid stays on
    // what the browser paints (ADR-0630 section 4).
    #onLoad(fonts: ReadonlyMap<string, HeardFont>, report: FontLoadReport): void {
        if (this.#grid.destroyed) return;
        // One read at two weights is one font to the Consumer.
        const ours = [...new Map([...fonts.values()].map(({ key }) => [fontKeyText(key), key])).values()].flatMap(font => {
            const names = familyNames(font.family);
            return [...new Set(report.families.filter(family => names.includes(family)))].map(family => ({ font, family }));
        });
        if (ours.length === 0) return;
        if (report.outcome === 'failed') {
            for (const problem of ours) this.#grid.options.onFontProblem?.(problem);
            return;
        }
        this.#report = report;
        try {
            this.#grid.retakeOptions();
        } finally {
            this.#report = undefined;
        }
    }
}
