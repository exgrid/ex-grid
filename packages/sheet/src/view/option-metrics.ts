// The sizes a Sheet's options come to before anything of it is drawn: its font as the browser measures it, how tall a
// row of its bands is, and what a cell's own Font is painted as.

import { formulaBarHeight, gridCellMetrics, GridMetrics, type CellTextMetrics, type GridTextOptions, type GridDensity } from '@ex-grid/core';
import { SheetFonts } from '../sheet-fonts';
import type { SheetOptions } from '../sheet-options';

export function bandRowPxOf(options: SheetOptions): number {
    return formulaBarHeight(densityOf(options), options.rowHeight);
}

// The grid's Density as it resolves it (ADR-0028, ADR-0030): the Sheet's, a Wrapper's, then compact. The band's
// height reads it; the widths are the grid's own resolution (metricsOf).
export function densityOf(options: SheetOptions): GridDensity {
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0028: an untouched grid is compact, as createGrid's is
    return options.density ?? options.presentationDefaults?.density ?? 'compact';
}

// What the grid's text is charged by, as the core's helpers take it, `doc` being where its fonts are measured.
export function textOptionsOf(options: SheetOptions, doc: Document): GridTextOptions {
    const { density, presentationDefaults, font } = options;
    return {
        ...(density === undefined ? {} : { density }), ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
        ...(font === undefined ? {} : { font }), document: doc,
    };
}

export function fontsOf(options: SheetOptions, doc: Document): SheetFonts {
    return new SheetFonts(textOptionsOf(options, doc));
}

// The Cell Metrics the grid paints with, as it resolves them: its Density's, a Wrapper's widths at it (ADR-0030), or
// its font's as the browser measured them in `doc`, the grid's own document (ADR-0630).
export function metricsOf(options: SheetOptions, doc: Document): CellTextMetrics {
    const { font, rowHeight } = options;
    const metrics = gridCellMetrics(textOptionsOf(options, doc));
    // A size whose line does not fit the row is refused here, before anything changes, as the grid would refuse it
    // once the Sheet had taken it (ADR-0630 section 5).
    if (font?.sizePx !== undefined) {
        GridMetrics.resolve({
            density: densityOf(options), fontSizePx: font.sizePx, cellMetrics: metrics, ...(rowHeight === undefined ? {} : { rowHeightPx: rowHeight }),
        });
    }
    return metrics;
}

export function tabsHeightOf(options: SheetOptions): number {
    return options.showSheetTabs === false ? 0 : bandRowPxOf(options);
}
