// What a row is painted by (ADR-0003). Its look decides whether it is painted again, and is all a new reason for that has to be added
// to; the rest is what the row being painted tells its cells and gathers from them.

import type { ColumnStyles } from './column-styles';
import type { ResolvedColumn, HeadingGap } from './grid-column';
import { sameColumnRange, type ColumnRange } from '../columns/column-geometry';
import type { CellPaint } from './cell-paint';
import type { RowAppearance } from '../paint/row-appearances';
import type { RowKind } from '../paint/row-classes';
import type { RowFitting } from './row-fitting';
import type { CellWidths } from './cell-widths';
import type { TemplatePass } from './template-cells';
import type { MatchMarks } from './find-and-replace';
import type { OverhangPiece } from './overhang';
import type { MergedPiece } from './merged-paint';
import type { RepeatedCell } from './repeated-values';
import type { MatchMark } from '../paint/cell-classes';

/** What decides whether a painted row is painted again (ADR-0003): all it is painted by but a search's marks, its height and the
 * time, which are judged by themselves. */
export interface RowLook<Row> {
    readonly row: Row;
    readonly index: number;
    readonly styles: ColumnStyles;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly placeholder: boolean;
    readonly scrollable: ColumnRange | undefined;
    /** The per-cell declarations it is painted under, and its cells' appearance (ADR-0050, item 15). */
    readonly paint: CellPaint<Row>;
    readonly appearance: RowAppearance | undefined;
    /** The chosen action of an Interactive cell in it, as `column:action`, or empty (ADR-0037). */
    readonly chosen: string;
    /** Whether its Mark Column's checkbox is marked (ADR-0043): a changed mark paints this row again and no other
     * (MK-4). */
    readonly marked: boolean;
    /** Whether its toggle shows it open, or `undefined` for none, and the column the toggle stands in (ADR-0710). */
    readonly open: boolean | undefined;
    readonly toggleColumn: string | undefined;
    /** The name the Consumer gave its toggle, or `undefined` for the cell's text (ADR-0801). */
    readonly toggleName: string | undefined;
    /** How deep it stands (ADR-0860). */
    readonly depth: number;
    /** The Row Kind it is asked under, and whether it wears a stripe (ADR-0024, ADR-0038). */
    readonly rowKind: ((row: Row) => RowKind) | undefined;
    readonly stripe: boolean;
    /** Its Row Heading's label and style, or none without the band (ADR-0050, item 1). */
    readonly heading: string | undefined;
    readonly headingStyle: string | undefined;
    /** What its Row Heading marks as left out beside it (ADR-0731). */
    readonly headingGap: HeadingGap | undefined;
    /** Whether its Row Heading has a grip to drag its height by (ADR-0871). */
    readonly headingGrip: boolean;
    /** The wrapped columns' lines (ADR-0872), and the widths its cells are judged by (ADR-0875). */
    readonly fitting: RowFitting<Row> | undefined;
    readonly widths: CellWidths | undefined;
    /** What the pieces of the merges across it are placed by (ADR-0877). */
    readonly merged: string;
    /** What its cells of Value Runs are painted by, or empty for none (ADR-0878). */
    readonly repeats: string;
}

// Whether a row painted for one look stands for another as it is (ADR-0003).
export function sameLook<Row>(was: RowLook<Row>, now: RowLook<Row>): boolean {
    return was.row === now.row && was.index === now.index && was.styles === now.styles && was.columns === now.columns
        && was.placeholder === now.placeholder && sameColumnRange(was.scrollable, now.scrollable)
        && now.paint.paintsRowsAs(was.paint) && was.appearance === now.appearance && was.chosen === now.chosen && was.marked === now.marked
        && was.open === now.open && was.toggleColumn === now.toggleColumn && was.toggleName === now.toggleName && was.depth === now.depth
        && was.rowKind === now.rowKind && was.stripe === now.stripe
        && was.heading === now.heading && was.headingStyle === now.headingStyle && was.headingGap === now.headingGap && was.headingGrip === now.headingGrip
        && was.fitting === now.fitting && was.widths === now.widths && was.merged === now.merged && was.repeats === now.repeats;
}

/** A painted cell that another cell's text runs over (ADR-0874). */
export interface OverhungCell {
    readonly element: HTMLElement;
    readonly of: number;
}

/** What a row being painted tells its cells, and gathers from them, with what its Template cells are painted by (ADR-0020). */
export interface RowPaint<Row> extends TemplatePass<Row> {
    readonly look: RowLook<Row>;
    /** What its cells' Match Marks are judged by, and the column of the current match in it, or -1 (ADR-0332). */
    readonly marks: MatchMarks<Row> | undefined;
    readonly current: number;
    /** The chosen action of an Interactive cell in it (ADR-0037). */
    readonly chosen: { readonly column: number; readonly action: number } | undefined;
    /** The role it plays, asked once for the row (ADR-0024). */
    readonly kind: RowKind;
    /** The time its Change Highlights are painted by, read once for the pass while they are declared (ADR-0068),
     * and the earliest end among the marks its cells painted, gathered as they are. */
    readonly now: number | undefined;
    highlightEnd: number | undefined;
    /** Its height, and whether what its cells paint is placed by it, lines or a text at its bottom, noted as they are
     * painted (ADR-0872, ADR-0873). */
    readonly heightPx: number;
    followsHeight: boolean;
    /** The pieces of the texts that run over its cells, by the column of each painted cell (ADR-0874), and the cells of
     * them that are not the text's own, gathered as they are painted. */
    readonly pieces: ReadonlyMap<number, OverhangPiece>;
    readonly overhung: OverhungCell[];
    /** The pieces of the merges that cross it, by the column of each painted cell (ADR-0877). */
    readonly merged: ReadonlyMap<number, MergedPiece>;
    /** Its cells of Value Runs of two rows or more, by column (ADR-0878). */
    readonly repeated: ReadonlyMap<number, RepeatedCell>;
}

/** A painted cell's Match Mark as a row's record of its marks writes it: nothing for none. */
export function markKey(column: number, mark: MatchMark): string {
    return mark === 'none' ? '' : mark === 'current' ? `${column}*,` : `${column},`;
}
