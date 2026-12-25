// The question a grid whose text wraps asks its source (ADR-0872): how tall each row of the result stands to show
// its text whole. The grid knows the widths, the font and the columns; the source knows the rows. So the question
// travels to the source as a Sort and a Filter do, and the answer is the heights it names in its state (ADR-0870).

import type { GridTextGeometry } from '../text-geometry';

/** One wrapped column as a {@link GridRowFitTerms} names it: its text is broken over lines in `roomPx`. */
export interface GridRowFitColumn {
    /** The column's name. */
    readonly column: string;
    /** The width its lines are broken in, in CSS pixels: the column's own, less what stands beside the text in a row that
     * stands under no other. A row whose `rowDepth` is more has less, by the same toggle's width a level (ADR-0860). */
    readonly roomPx: number;
    /** The most lines a row grows for; as many as its text takes when not given. */
    readonly maxLines?: number;
}

/** What a row's fit is computed from, as plain data that crosses a wire or to a Worker as it is (ADR-0872): a source whose
 * rows are elsewhere breaks each wrapped column's displayed text over lines there, and a row that takes more than
 * `linesInRow` of them stands `linePitchPx` taller for each. */
export interface GridRowFitTerms {
    /** The grid's row height, in CSS pixels. */
    readonly rowHeightPx: number;
    /** How far apart the lines stand. */
    readonly linePitchPx: number;
    /** How many lines a row of the grid's height holds. */
    readonly linesInRow: number;
    /** The columns whose text wraps by their own word. A cell the grid's `cellLayout` wraps, and one in a
     * font of its own (ADR-0875), are known to `heightOf` alone. */
    readonly columns: readonly GridRowFitColumn[];
    /** What each character of the text is charged. */
    readonly text: GridTextGeometry;
    /** What each character of a bold cell's text is charged (ADR-0050, item 15). */
    readonly boldText: GridTextGeometry;
}

/** How tall each row stands to show the text of its wrapped cells whole (ADR-0872): what a grid tells its source through
 * `GridSource.setRowFit`, a new object whenever an answer may have changed. */
export interface GridRowFit<Row> {
    /** The height the row's own text asks for, in CSS pixels, or `undefined` for one that needs no more than the grid's
     * row height. It is counted from the text and reads no layout, so any row of the result is asked, painted or not.
     * Given `columns`, only the cells of those are counted: a source that knows which of a row's cells wrap (ADR-0873)
     * names them, so that no other is asked. */
    readonly heightOf: (row: Row, columns?: Iterable<string>) => number | undefined;
    /** The height a row asks for to hold one line of text in a font of `sizePx` CSS pixels, or `undefined` for a size the
     * grid's row height holds (ADR-0875): what a source asks that knows the fonts of its rows without looking at their
     * cells one by one. `heightOf` counts the fonts of the cells it is asked about. */
    readonly heightPxForFont: (sizePx: number) => number | undefined;
    /** What it is counted from. */
    readonly terms: GridRowFitTerms;
}
