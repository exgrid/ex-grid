// How the cells of the Sheet shown are painted: its columns and the Cell Metrics they are measured with, each cell's
// look and where its text stands (ADR-0071, ADR-0873, ADR-0875). The grid asks through functions; one that is another
// than before has every painted row's look read again.

import { onGridFontLoaded, type CellTextMetrics } from '@ex-grid/core';
import type { HiddenPositions, SheetAutoFilter } from '@ex-grid/sheet-engine';
import { appearanceLookup, editorAppearanceLookup, heldLookup, layoutLookup, SheetColumns } from '../sheet-columns';
import { SheetIcons } from '../sheet-icons';
import { SheetMarks } from '../sheet-annotations';
import type { SheetFonts } from '../sheet-fonts';
import type { SheetHost } from './sheet-host';
import type { SheetOptions } from '../sheet-options';
import { fontsOf, metricsOf } from './option-metrics';

/** What the looks of the cells ask of the Sheet. */
export type SheetLooksHost = Pick<SheetHost,
    'destroyed' | 'element' | 'failures' | 'judging' | 'options' | 'source' | 'updateGrid' | 'words'>;

/** What the grid paints the cells by, made again where what it is read from moved. */
export class SheetLooks {
    readonly #sheet: SheetLooksHost;
    /** The grid's columns, as wide as the Sheet shown has them. */
    columns: SheetColumns;
    /** The Cell Metrics the columns are measured with: compared with the next, so a face that loads measures them again
     * only where its widths moved. */
    metrics: CellTextMetrics;
    /** What a Font's typeface and size are painted as (ADR-0875): made again when the Sheet's own font or widths are
     * others. */
    fonts: SheetFonts;
    // Stops hearing the faces of the Sheet's font, while it has one (ADR-0630 section 4).
    #fontWatch: (() => void) | undefined;
    #reading = 0;
    /** How each cell looks: a new function where every painted row is read again (ADR-0071). */
    appearance: ReturnType<typeof appearanceLookup>;
    // The icons of the Sheet's Icon Sets, named in its words (ADR-0772).
    #icons: SheetIcons;
    // The marks of its cells with a Note or a Comment Thread, told in its words (ADR-0776).
    #annotationMarks: SheetMarks;
    /** How the editor over a cell looks, in the cell's Font. */
    editorAppearance: ReturnType<typeof editorAppearanceLookup>;
    /** Where each cell's text stands (ADR-0873), by the metrics the columns are sized by. */
    layout: ReturnType<typeof layoutLookup>;
    #held: { readonly hidden: HiddenPositions; readonly filter: SheetAutoFilter | undefined; readonly of: ReturnType<typeof heldLookup> } | undefined;

    constructor(sheet: SheetLooksHost) {
        this.#sheet = sheet;
        const { ownerDocument } = sheet.element;
        this.metrics = metricsOf(sheet.options, ownerDocument);
        this.fonts = fontsOf(sheet.options, ownerDocument);
        this.columns = new SheetColumns(this.metrics, sheet.judging.judge);
        this.columns.read(sheet.source.sheet);
        this.#icons = new SheetIcons(sheet.words);
        this.#annotationMarks = new SheetMarks(sheet.words);
        this.appearance = this.#appearanceFor(this.#reading);
        this.editorAppearance = editorAppearanceLookup(this.fonts);
        this.layout = layoutLookup(this.metrics, this.#hiddenColumns);
    }

    readonly #hiddenColumns = (): HiddenPositions => this.#sheet.source.sheet.hiddenColumns;

    /** Which cells hold something, for the texts that run over those that do not (ADR-0874): the same function while
     * the Sheet hides the same columns and its header cells carry the same buttons. */
    heldCells(): ReturnType<typeof heldLookup> {
        const { hiddenColumns, autoFilter } = this.#sheet.source.sheet;
        const held = this.#held;
        if (held !== undefined && held.filter === autoFilter && held.hidden.equals(hiddenColumns)) return held.of;
        const of = heldLookup(hiddenColumns, autoFilter);
        this.#held = { hidden: hiddenColumns, filter: autoFilter, of };
        return of;
    }

    /** Hears the faces of the Sheet's font while it has one, and measures its columns again when one loads: they are
     * sized in the font's characters, which the grid has read again by then (ADR-0630 section 4, issue #637). */
    watchFont(): void {
        this.stopHearingFonts();
        const { font, density, presentationDefaults } = this.#sheet.options;
        if (font === undefined) return;
        this.#fontWatch = onGridFontLoaded(this.#sheet.element, {
            font, ...(density === undefined ? {} : { density }), ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
        }, () => { this.fontLoaded(); });
    }

    /** The faces of the Sheet's font are heard no more. */
    stopHearingFonts(): void {
        this.#fontWatch?.();
        this.#fontWatch = undefined;
    }

    /** What the cells' Fonts are painted as under `options`: every row's look is read again where that moved
     * (ADR-0875). */
    readFonts(options: SheetOptions): void {
        const fonts = fontsOf(options, this.#sheet.element.ownerDocument);
        if (fonts.answersAs(this.fonts)) return;
        this.fonts = fonts;
        this.readAgain();
        this.editorAppearance = editorAppearanceLookup(fonts);
    }

    /** A face loaded: the columns are measured again where its characters are other than those they were measured
     * in. */
    fontLoaded(): void {
        if (this.#sheet.destroyed) return;
        const metrics = metricsOf(this.#sheet.options, this.#sheet.element.ownerDocument);
        if (metrics.equals(this.metrics)) return;
        this.readFonts(this.#sheet.options);
        this.measureAgain(metrics);
        this.#sheet.updateGrid();
    }

    /** The columns and the texts laid out by other Cell Metrics. */
    measureAgain(metrics: CellTextMetrics): void {
        this.metrics = metrics;
        this.layout = layoutLookup(metrics, this.#hiddenColumns);
        this.columns = new SheetColumns(metrics, this.#sheet.judging.judge);
        this.columns.read(this.#sheet.source.sheet);
    }

    /** The icons and the marks named in the Sheet's words, which are others. */
    wordAgain(): void {
        this.#icons = new SheetIcons(this.#sheet.words);
        this.#annotationMarks = new SheetMarks(this.#sheet.words);
        // A cell's icon and its mark are told in the Sheet's words, so every painted row is read again where one may stand.
        const { conditionalFormats, annotations } = this.#sheet.source.sheet;
        if (annotations.length > 0 || conditionalFormats.some(({ condition }) => condition.kind === 'iconSet')) this.readAgain();
    }

    /** Every painted row's look is read again. */
    readAgain(): void {
        this.appearance = this.#appearanceFor(++this.#reading);
    }

    // How the cells look in one reading of the formatting. A rule is judged as its cell is painted, so what a Custom
    // Function of its Formula threw is told from here (ADR-0770 section 3, ADR-0843).
    #appearanceFor(reading: number): ReturnType<typeof appearanceLookup> {
        const lookup = appearanceLookup(reading, this.#icons, this.#annotationMarks, this.fonts);
        return (row, column) => {
            const appearance = lookup(row, column);
            this.#sheet.failures.tell();
            return appearance;
        };
    }
}
