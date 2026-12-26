// The text geometry a grid charges text with (ADR-0016), handed out as plain data, so a Consumer that lays text
// out beside the grid's, or has it estimated elsewhere, charges it alike: ExPivot tells its report source the
// geometry its label widths are estimated under, as the Razor component tells it the grid's Cell Metrics
// (ADR-0151). Nothing here reads a browser's layout (ADR-0021), save a `font` given with its `document`: that font is
// measured as a grid in that document measures it, once per Font Key and document, in the ledger the grids there
// share (ADR-0630, issue #638).

import type { CellAppearance, CellTextMeasure } from './cells/cell-appearance';
import type { CellTextMetrics } from './columns/cell-text-metrics';
import { checkedGridFont, familyNames, fontKeyText, stylesheetFontFamily, type CellWeight, type FontKey, type GridFont, type HeardFont, type MeasuredFont } from './columns/measured-font';
import { isA } from './dom/any-window';
import { browserReports, fontAwaited } from './dom/browser-reports';
import { ownFontKey } from './dom/cell-widths';
import { FontLedger } from './dom/font-ledger';
import { GridMetrics, type GridDensity, type GridHeaderDisplay } from './grid-metrics';
import type { GridPresentationDefaults } from './grid-presentation-defaults';

/** The widths a grid charges each character class, its cells' padding, and single glyphs, in pixels. */
export interface GridTextGeometry {
    /** `%`, `€`, `−`, `+`, `#`. */
    readonly wideWidthPx: number;
    /** Digits, currency signs and the characters numbers are written with. */
    readonly digitWidthPx: number;
    /** `.`, `,`, `(`, `)`, `/`, `:` and the space. */
    readonly narrowWidthPx: number;
    /** A full-width character, the em of the grid's font. */
    readonly fullWidthPx: number;
    /** Any other character. */
    readonly otherWidthPx: number;
    /** The padding on one side of a cell. */
    readonly cellHorizontalPaddingPx: number;
    /** Single glyphs charged at their own width, by code point. */
    readonly glyphWidths: Readonly<Record<number, number>>;
}

/** What a grid's text is charged by, as `createGrid` takes it (ADR-0028): its Density, its Cell Metrics, and a
 * Wrapper's defaults, each beating the next, and its `font` (ADR-0630). */
export interface GridTextOptions {
    /** The preset, beating a Wrapper's; compact where neither gives one. */
    readonly density?: GridDensity;
    /** The Cell Metrics, beating a Wrapper's widths and the preset's. */
    readonly cellMetrics?: CellTextMetrics;
    /** A Wrapper's widths and Density (ADR-0030). */
    readonly presentationDefaults?: GridPresentationDefaults;
    /**
     * The grid's font (ADR-0630), part by part beating the Wrapper's family and the preset's size, as the grid resolves
     * it. Its widths are the ones the browser lays out in {@link GridTextOptions.document}, read once per font and
     * document in the reading the grids there share, so a width sized here is the one a grid of that font charges.
     * Cell Metrics given beat its widths, and then nothing is read. Asked again after a face of the font loaded, the
     * answer follows that face, as the grid's does.
     */
    readonly font?: GridFont;
    /** The document the grid is drawn in, where its `font` is measured: given with a `font` whose widths are read, since
     * the recorded widths hold only at the preset's size and are not scaled to another (ADR-0630 section 5). */
    readonly document?: Document;
}

/**
 * The font a grid given `font`, or none, paints and measures (ADR-0630 section 1): its size, or the preset's under `density`, and
 * its family, or the Wrapper's, or the stylesheet's.
 *
 * @internal
 */
export function gridFontKey(font: GridFont | undefined, density: GridDensity, defaults: GridPresentationDefaults | undefined): FontKey {
    return Object.freeze({
        sizePx: font?.sizePx ?? GridMetrics.presetFontSizePx(density),
        family: font?.family ?? defaults?.fontFamily ?? stylesheetFontFamily,
    });
}

// The Measured Font of `key` in `doc`, from the ledger every grid of the document reads from (ADR-0630 section 2), for one
// weight alone where that is asked for (ADR-0875).
function measuredIn(doc: Document, key: FontKey, weight?: CellWeight): MeasuredFont {
    const element = doc.documentElement;
    return FontLedger.of(doc).measured(key, () => browserReports.readFont(element, key, weight), () => browserReports.fontSettled(element, key, weight), weight);
}

// Each grid's metrics and geometry, made once: resolving builds the glyph table. Metrics and defaults given are
// told apart by identity, as a grid tells a Wrapper's defaults apart.
const presets = new Map<GridDensity, GridMetrics>();
const given = new WeakMap<object, Map<string, GridMetrics>>();
const geometries = new WeakMap<GridMetrics, GridTextGeometry>();

function densityOf({ density, presentationDefaults }: GridTextOptions): GridDensity {
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0028: an untouched grid is compact, as createGrid's is
    return density ?? presentationDefaults?.density ?? 'compact';
}

function metricsAt(options: GridTextOptions): GridMetrics {
    const { cellMetrics, presentationDefaults: defaults }: GridTextOptions = options;
    const density = densityOf(options);
    // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
    const font = checkedGridFont(options.font);
    const { document: doc }: { readonly document?: unknown } = options;
    if (doc !== undefined && !isA(doc, 'Document')) {
        throw new TypeError('document is the Document the grid is drawn in, where its font is measured (ADR-0630).');
    }
    const key = font === undefined ? undefined : gridFontKey(font, density, defaults);
    let measured: MeasuredFont | undefined;
    if (key !== undefined && cellMetrics === undefined) {
        if (doc === undefined) {
            throw new TypeError(`A font of ${fontKeyText(key)} is measured in the document the grid is drawn in: give its document too. `
                + 'The recorded widths hold only at the preset\'s size and family (ADR-0630 section 5).');
        }
        measured = measuredIn(doc, key);
    }
    // What states the widths keys the metrics, the Density and the font naming the rest: Cell Metrics given, or else the
    // Measured Font (read only where none are given), or else the Wrapper's defaults. A font read again after a face loaded is another object
    // only where its widths moved.
    const keyed = measured ?? cellMetrics ?? defaults;
    if (keyed === undefined) {
        let metrics = presets.get(density);
        if (metrics === undefined) {
            metrics = GridMetrics.resolve({ density });
            presets.set(density, metrics);
        }
        return metrics;
    }
    let byName = given.get(keyed);
    if (byName === undefined) {
        byName = new Map();
        given.set(keyed, byName);
    }
    const name = key === undefined ? density : `${density} ${fontKeyText(key)}`;
    let metrics = byName.get(name);
    if (metrics === undefined) {
        metrics = GridMetrics.resolve({
            density,
            ...(key === undefined ? {} : { fontSizePx: key.sizePx, fontFamily: key.family }),
            ...(measured === undefined ? {} : { measuredFont: measured }),
            ...(cellMetrics === undefined ? {} : { cellMetrics }),
            ...(defaults === undefined ? {} : { defaults }),
        });
        byName.set(name, metrics);
    }
    return metrics;
}

/** The font a grid drawn with `options` paints a cell in that names none of its own (ADR-0630 section 1, ADR-0875): its size, or
 * its Density's, and its family, or the Wrapper's, or the stylesheet's. Nothing is measured. */
export function gridPaintedFont(options: GridTextOptions = {}): FontKey {
    return gridFontKey(checkedGridFont(options.font), densityOf(options), options.presentationDefaults);
}

/** The Cell Metrics a grid drawn with `options` charges its text by, as `createGrid` resolves them (ADR-0028,
 * ADR-0030): what a Consumer that sizes or judges the grid's cells beside it, as a Sheet sizes its columns in
 * characters, measures with, so that it reads the grid's own rule. The same options give the same object. */
export function gridCellMetrics(options: GridTextOptions = {}): CellTextMetrics {
    return metricsAt(options).cellMetrics;
}

/**
 * What a grid drawn with `options` charges the text of a cell that looks like `appearance` by (ADR-0875): its own Cell
 * Metrics, bold where the cell is, or for a cell that names a font of its own the widths of that font, read once per font,
 * weight and {@link GridTextOptions.document}, in the reading the grids there share. A Consumer that sizes a column to a
 * cell's text, as a Sheet widens one, measures with these.
 */
export function gridCellTextMeasure(options: GridTextOptions, appearance: Pick<CellAppearance, 'font' | 'bold'>): CellTextMeasure {
    const metrics = gridCellMetrics(options);
    const bold = appearance.bold === true;
    // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
    const { document: doc } = options;
    const own = ownFontKey(checkedGridFont(appearance.font), gridPaintedFont(options));
    if (own === undefined) return bold ? metrics.bold : metrics;
    if (doc === undefined) {
        throw new TypeError(`A cell's font of ${fontKeyText(own)} is measured in the document the grid is drawn in: give its document too (ADR-0875).`);
    }
    return measuredIn(doc, own, bold ? 'bold' : 'regular').cellMetrics(metrics.cellHorizontalPaddingPx);
}

/** What `metrics` charge, as plain data. @internal */
export function textGeometryOf(metrics: CellTextMetrics): GridTextGeometry {
    return Object.freeze({
        wideWidthPx: metrics.wideWidthPx,
        digitWidthPx: metrics.digitWidthPx,
        narrowWidthPx: metrics.narrowWidthPx,
        fullWidthPx: metrics.fullWidthPx,
        otherWidthPx: metrics.otherWidthPx,
        cellHorizontalPaddingPx: metrics.cellHorizontalPaddingPx,
        glyphWidths: metrics.exportGlyphWidths(),
    });
}

/** The text geometry of a grid drawn with `options`, as `createGrid` resolves it: plain data, which crosses to a
 * Worker as it is. A row height does not move it. */
export function gridTextGeometry(options: GridTextOptions = {}): GridTextGeometry {
    const resolved = metricsAt(options);
    const held = geometries.get(resolved);
    if (held !== undefined) return held;
    const geometry = textGeometryOf(resolved.cellMetrics);
    geometries.set(resolved, geometry);
    return geometry;
}

/** The cell width a header needs in a grid drawn with `options`, as an Auto width charges it (ADR-0016): its label,
 * an em of slack, the column-menu button's band when `menuButton`, and the sort mark's box when `sortable`; under
 * `headerDisplay: 'compact'`, its label, the slack and the one Header Box's room when either (ADR-0500). While the
 * column is `filtered`, a header with no box for the funnel is charged one: the button's band where a standard
 * header has no button, and the Header Box where a compact one has neither (ADR-0502). With `toggle`, the label is a
 * Header Group's and stands beside the toggle that opens and closes it (ADR-0400). A Consumer that fixes a column's
 * width beside the grid's own charges its header alike. */
export function gridHeaderRequiredPx(label: string,
    options: GridTextOptions & {
        readonly menuButton: boolean; readonly sortable: boolean; readonly headerDisplay?: GridHeaderDisplay; readonly filtered?: boolean;
        readonly toggle?: boolean;
    }): number {
    const { menuButton, sortable, headerDisplay, filtered, toggle } = options;
    const metrics = metricsAt(options);
    return metrics.headerRequiredPx({
        label, menuButton, sortable, ...(headerDisplay === undefined ? {} : { display: headerDisplay }), ...(filtered === undefined ? {} : { filtered }),
    }) + (toggle === true ? metrics.headerGroupToggleWidthPx : 0);
}

/**
 * Hears a face of the font a grid drawn with `options` paints in load in `element`'s document, and calls `loaded` for
 * each such report (ADR-0630 section 4, issue #637), once the font has been read again for it, so the helpers asked
 * again answer with the face. A Consumer that sized something with these helpers, as a Sheet sizes its columns in
 * characters, sizes it again in `loaded` by asking the helpers once more. `options` must give a `font`. A face that fails to load is the grid's to tell (`onFontProblem`).
 * Returns the function that stops hearing; hear only while the font is in use (ADR-0018).
 */
export function onGridFontLoaded(element: HTMLElement, options: GridTextOptions, loaded: () => void): () => void {
    const font = checkedGridFont(options.font);
    if (font === undefined) throw new TypeError('onGridFontLoaded hears the faces of a font: options give none (ADR-0630).');
    if (typeof loaded !== 'function') throw new TypeError('loaded is a function, called when a face of the font loads (ADR-0630).');
    return hearFont(element, { key: gridFontKey(font, densityOf(options), options.presentationDefaults) }, loaded);
}

/**
 * Hears a face that a cell looking like `appearance` is painted in load, in a grid drawn with `options` in `element`'s
 * document, where one is still to load (ADR-0875 section 3): until it has, {@link gridCellTextMeasure} answers with the widths
 * of the face painted in its place. Calls `loaded` for each face of that font that loads, once the font has been read again
 * for it, so a Consumer that sized a column by the text of such a cell sizes it again by asking `gridCellTextMeasure` once
 * more. Returns the function that stops hearing, or `undefined` where there is nothing to wait for: every face has loaded or
 * failed, or the cell is charged by no font read, as one in the grid's font is while `options` give no `font` or give Cell
 * Metrics. Safari does not tell a face that failed from one still to load, so there a failed one is waited for too.
 */
export function onGridCellFontLoaded(element: HTMLElement, options: GridTextOptions, appearance: Pick<CellAppearance, 'font' | 'bold'>, loaded: () => void): (() => void) | undefined {
    if (typeof loaded !== 'function') throw new TypeError('loaded is a function, called when a face of the cell\'s font loads (ADR-0875).');
    const own = ownFontKey(checkedGridFont(appearance.font), gridPaintedFont(options));
    if (own === undefined && (options.font === undefined || options.cellMetrics !== undefined)) return undefined;
    const font: HeardFont = own === undefined ? { key: gridPaintedFont(options) } : { key: own, weight: appearance.bold === true ? 'bold' : 'regular' };
    return fontAwaited(element, font.key, font.weight) ? hearFont(element, font, loaded) : undefined;
}

function hearFont(element: HTMLElement, font: HeardFont, loaded: () => void): () => void {
    const { key, weight } = font;
    const names = familyNames(key.family);
    return browserReports.observeFontLoading(element, [font], report => {
        if (report.outcome !== 'loaded' || !report.families.some(family => names.includes(family))) return;
        // The font is read again for this report, once however many grids and helpers hear it, as a grid reads it
        // (ADR-0630 section 4): whichever hears it first reads, and the rest take that reading.
        const doc = element.ownerDocument;
        FontLedger.of(doc).measuredAfter(key, report.cause,
            () => browserReports.readFont(doc.documentElement, key, weight), () => browserReports.fontSettled(doc.documentElement, key, weight), weight);
        loaded();
    });
}
