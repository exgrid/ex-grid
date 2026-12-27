// A Snapshot read by column name, as a Chart Spec reads its Data Handles (ADR-0322): C#'s `SnapshotChartData`, so that what
// `@ex-grid/data` read from a file is charted as it is.

import { plainDateTimeOf } from '@ex-grid/core';
import type { Snapshot } from '@ex-grid/data';
import type { ChartData } from './chart-data';

/** A Snapshot as a table a chart reads, with the version it was read from: C#'s `SnapshotChartData`. */
export interface SnapshotChartData extends ChartData {
    /** The Snapshot's version: each Change Batch applied moves it on by one (ADR-0067). */
    readonly version: bigint;
}

/**
 * `snapshot` as a table a chart reads by its columns' names (ADR-0322): a date is a `Temporal.PlainDateTime` read through its
 * own members, for which no global `Temporal` is needed, and every other value is the Snapshot's own. A column it does not
 * have, or a row past its last, is refused with a `RangeError`. A Snapshot never changes; its next version is a new one,
 * which a chart reads by being given it.
 */
export function snapshotChartData(snapshot: Snapshot): SnapshotChartData {
    return Object.freeze({
        version: snapshot.version,
        columns: Object.freeze(snapshot.columns.map(column => column.name)),
        rowCount: snapshot.rowCount,
        value(name: string, row: number): unknown {
            const column = snapshot.column(name);
            if (column.kind !== 'date') return column.valueAt(row);
            const ticks = column.valueAt(row);
            return ticks === null ? null : plainDateTimeOf(ticks);
        },
    });
}
