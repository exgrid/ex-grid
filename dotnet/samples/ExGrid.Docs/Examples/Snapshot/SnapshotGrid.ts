import { Temporal } from 'temporal-polyfill';
import type { GridColumn } from '@ex-grid/core';
import { decimalToNumber, ticksText, type Snapshot, type SnapshotColumn } from '@ex-grid/data';

/** A Snapshot's row as a grid row: ExGrid's rows are objects. */
export interface SnapshotLine {
    readonly row: number;
}

/** A line per row the Snapshot holds, in its order. */
export function snapshotRows(snapshot: Snapshot): SnapshotLine[] {
    return Array.from({ length: snapshot.rowCount }, (_, row) => ({ row }));
}

/** A column per Snapshot column, reading its value from the Snapshot. A Blank is null, painted empty. */
export function snapshotColumns(snapshot: Snapshot): GridColumn<SnapshotLine>[] {
    return snapshot.columns.map(columnOf);
}

function columnOf(column: SnapshotColumn): GridColumn<SnapshotLine> {
    const { name, caption: header } = column;
    switch (column.kind) {
        case 'text': return { name, header, type: 'text', value: line => column.valueAt(line.row) };
        case 'boolean': return { name, header, type: 'boolean', value: line => column.valueAt(line.row) };
        // A Date comes as ticks of 100 ns since 0001-01-01, the clock value the file holds.
        case 'date': return {
            name, header, type: 'date', dateType: 'dateOnly',
            value: line => {
                const ticks = column.valueAt(line.row);
                return ticks === null ? null : Temporal.PlainDate.from(ticksText(ticks));
            },
        };
        // A Decimal comes as its digits and its places.
        case 'decimal': return {
            name, header, type: 'number',
            value: line => {
                const decimal = column.valueAt(line.row);
                return decimal === null ? null : decimalToNumber(decimal);
            },
        };
        default: return { name, header, type: 'number', value: line => column.valueAt(line.row) };
    }
}
