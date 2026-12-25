import { GridSource, type GridColumn, type GridColumnWidthChange, type GridEditIntent } from '@ex-grid/core';
import { sampleNotes, type DeskNote } from './DeskNotes';

/** Every row is in hand, so the source knows how tall each one's text makes it (ADR-0872). */
export const source = GridSource.from(sampleNotes(3000));

/** What was typed, its line breaks with it: another row, never the same one changed, so the source fits it anew. */
export const write = ({ row, value }: GridEditIntent<DeskNote>): void => { source.replaceRow(row, { ...row, text: value }); };

/** The columns' widths, which the page keeps: a column that wraps declares one. */
export interface Widths {
    readonly Id: number;
    readonly Desk: number;
    readonly Author: number;
    readonly Text: number;
    readonly Next: number;
}

export const firstWidths: Widths = { Id: 64, Desk: 84, Author: 92, Text: 340, Next: 190 };

/** The width the user dragged a column to, or double-clicked its edge for. */
export const widened = (widths: Widths, { column, widthPx }: GridColumnWidthChange): Widths => ({ ...widths, [column]: widthPx });

/** The columns at these widths. Make them once for each change of width: a new array on every render would paint every row again. */
export const columnsAt = (widths: Widths): readonly GridColumn<DeskNote>[] => [
    { name: 'Id', type: 'number', value: n => n.id, width: widths.Id },
    { name: 'Desk', type: 'text', value: n => n.desk, width: widths.Desk },
    { name: 'Author', type: 'text', value: n => n.author, width: widths.Author },
    { name: 'Text', type: 'text', value: n => n.text, header: 'Note', width: widths.Text, wrap: true, editable: true },
    { name: 'Next', type: 'text', value: n => n.next, header: 'Next step', width: widths.Next, wrap: { maxLines: 2 } },
];
