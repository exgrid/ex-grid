// The Measured Fonts of one document (ADR-0630 section 2): measured once per Font Key, shared by every grid of the
// document that resolves to it, and measured again once per report of a face that loaded, however many grids ask.

import { fontReadName, MeasuredFont, type CellWeight, type FontKey, type FontReading } from '../columns/measured-font';

interface Entry {
    font: MeasuredFont;
    /** Whether every face of the font had loaded when it was read: a font read while one was still to load is read
     * again by the next grid to ask once it has, even where no grid heard it load (ADR-0630 section 4). */
    settled: boolean;
    /** The reports this font was measured again for, so the second grid to hear one does not measure again. */
    readonly reports: WeakSet<object>;
}

const ledgers = new WeakMap<Document, FontLedger>();

const fontOf = (key: FontKey, reading: FontReading, weight: CellWeight | undefined): MeasuredFont =>
    weight === undefined ? MeasuredFont.of(key, reading) : MeasuredFont.ofWeight(key, weight, reading);

/** One document's Measured Fonts, by Font Key. */
export class FontLedger {
    readonly #fonts = new Map<string, Entry>();

    private constructor() { /* one per document: FontLedger.of */ }

    /** The ledger of `doc`, made the first time it is asked for. */
    static of(doc: Document): FontLedger {
        let ledger = ledgers.get(doc);
        if (ledger === undefined) {
            ledger = new FontLedger();
            ledgers.set(doc, ledger);
        }
        return ledger;
    }

    /** The Measured Font of `key`, read by `read` only when the document has none for it yet, or has one read before
     * a face of it loaded that `settled` now says has. With `weight`, that weight alone, for the cells that name the font
     * (ADR-0875). */
    measured(key: FontKey, read: () => FontReading, settled: () => boolean, weight?: CellWeight): MeasuredFont {
        const text = fontReadName(key, weight);
        const held = this.#fonts.get(text);
        if (held !== undefined) {
            if (held.settled || !settled()) return held.font;
            return this.#readAgain(held, key, read, settled, weight);
        }
        const font = fontOf(key, read(), weight);
        this.#fonts.set(text, { font, settled: settled(), reports: new WeakSet() });
        return font;
    }

    /**
     * The Measured Font of `key` after `report`, the browser's word that a face of its family loaded: read again by
     * `read` the first time any grid asks for that report, and the font held before where the widths did not move, so
     * a grid resolving the same font again changes nothing.
     */
    measuredAfter(key: FontKey, report: object, read: () => FontReading, settled: () => boolean, weight?: CellWeight): MeasuredFont {
        const text = fontReadName(key, weight);
        const held = this.#fonts.get(text);
        if (held === undefined) return this.measured(key, read, settled, weight);
        if (held.reports.has(report)) return held.font;
        held.reports.add(report);
        return this.#readAgain(held, key, read, settled, weight);
    }

    // Reads the font again, keeping the object held where the widths did not move.
    #readAgain(held: Entry, key: FontKey, read: () => FontReading, settled: () => boolean, weight: CellWeight | undefined): MeasuredFont {
        const again = fontOf(key, read(), weight);
        held.settled = settled();
        if (!again.equals(held.font)) held.font = again;
        return held.font;
    }
}
