// The Export Table of a grid (ADR-1004): the whole result, in the grid's order and under its columns, for a file to be
// written from. A function the application calls over its own source: the grid holds a Window and writes no file.

import { ExportError, type ExportColumn, type ExportHeader, type ExportTable } from '@ex-grid/data';
import { textFor } from '../cells/display-text';
import { HeaderGroup, HeaderGroupLayout } from '../columns/header-groups';
import { resolveColumns, type GridColumn } from '../dom/grid-column';
import type { GridHeaderGroup } from '../dom/grid-options';
import type { RowKind } from '../paint/row-classes';
import type { GridSource, GridSourceState } from './grid-source';

/** What else of a grid its file takes, each as the grid itself is given it. */
export interface GridTableOptions<Row> {
    /** The grid's Header Groups, written as lines above the headers; none when left out. */
    readonly headerGroups?: readonly GridHeaderGroup[];
    /** The grid's Row Kinds: an `.xlsx` writes a group's and a total's row in bold. Every row is a detail when left out. */
    readonly rowKind?: (row: Row) => RowKind;
}

/** How {@link readGridTable} reads a source. */
export interface ReadGridTableOptions<Row> extends GridTableOptions<Row> {
    /** Cancels the read: it rejects with the signal's reason. */
    readonly signal?: AbortSignal;
}

/**
 * The Export Table of `rows` under a grid's columns: what `exportCsv` (`@ex-grid/data`) and `exportXlsx`
 * (`@ex-grid/data-xlsx`) write a file from. The columns are written in the order given, so hand it the list the grid is
 * handed, which already leaves out what the user hid. An Action Column and a Mark Column, which hold no value, are left
 * out; a Template Column is its value. Each header is the grid's, and the shown text the column's `format`.
 *
 * `rows` is every row of the file: a server that holds the result calls this, and a page `readGridTable`.
 */
export function gridTable<Row>(rows: readonly Row[], columns: readonly GridColumn<Row>[], options: GridTableOptions<Row> = {}): ExportTable<Row> {
    const { headerGroups = [], rowKind } = options;
    const resolved = resolveColumns(columns);
    const written = resolved.filter(({ mark, actions }) => !mark && actions.length === 0);
    const headerTiers = tiersOf(headerGroups, resolved.map(({ column }) => column.name), written.map(({ column }) => column.name));
    return Object.freeze({
        columns: Object.freeze(written.map(({ column, header }): ExportColumn<Row> => Object.freeze({
            name: column.name, header, value: column.value, text: (row: Row) => textFor(column, column.value(row)),
        }))),
        rows,
        ...(headerTiers.length === 0 ? {} : { headerTiers }),
        ...(rowKind === undefined ? {} : { emphasised: (row: Row) => rowKind(row) !== 'detail' }),
    });
}

/**
 * The Export Table of a source's whole result, under the Sort and the Filter in force: every row, and never only the ones
 * the grid has in hand. A source that holds the result whole answers from it; one that fetches is asked for the rows from
 * the first to the last in one request, so they are one answer. The collapsed groups of a grouped source stay collapsed,
 * because its result is the rows it shows.
 *
 * An answer in flight is waited for, so a Filter the user has just set is the file's too. Refuses by name (`ExportError`,
 * `source`) where the last answer failed, where the source does not know how many rows there are, and where it answers
 * another number than it said: a file that looks whole and is not is never written.
 */
export async function readGridTable<Row>(source: GridSource<Row>, columns: readonly GridColumn<Row>[], options: ReadGridTableOptions<Row> = {}): Promise<ExportTable<Row>> {
    const { signal } = options;
    // Columns the grid would refuse are refused before the rows are asked for.
    const table = gridTable<Row>([], columns, options);
    const state = await settled(source, signal);
    if (state.lastError !== undefined) {
        throw new ExportError('source', 'The source\'s last answer failed, so there is no result to write.');
    }
    const { totalCount, window, windowStart } = state;
    if (totalCount === undefined) throw new ExportError('source', 'The source does not say how many rows its result has: it has answered no question yet.');
    if (windowStart === 0 && window.length === totalCount) return Object.freeze({ ...table, rows: window });
    // One row past the last is asked for as well, so a result that grew meanwhile is not taken for whole.
    const rows = await source.rows({ start: 0, count: totalCount + 1 }, signal === undefined ? new AbortController().signal : signal);
    signal?.throwIfAborted();
    if (rows.length !== totalCount) {
        throw new ExportError('source', `The source answered ${rows.length > totalCount ? 'more than' : `${String(rows.length)} of`} the ${String(totalCount)} rows its result had when it was asked.`);
    }
    return Object.freeze({ ...table, rows });
}

/** What the source holds once no answer is in flight. */
async function settled<Row>(source: GridSource<Row>, signal: AbortSignal | undefined): Promise<GridSourceState<Row>> {
    signal?.throwIfAborted();
    // A question asked as the last answer landed is waited for as well.
    while (source.snapshot().loading) {
        await new Promise<void>(resolve => {
            const stop = (): void => {
                unsubscribe();
                signal?.removeEventListener('abort', stop);
                resolve();
            };
            const unsubscribe = source.subscribe(() => { if (!source.snapshot().loading) stop(); });
            signal?.addEventListener('abort', stop);
        });
        signal?.throwIfAborted();
    }
    return source.snapshot();
}

// The lines above the headers, the highest tier first: each group's label over those of its columns the file holds.
function tiersOf(headerGroups: readonly GridHeaderGroup[], names: readonly string[], written: readonly string[]): readonly (readonly ExportHeader[])[] {
    // Resolved as the grid resolves them, over every column it shows, so a group the grid would refuse is refused here.
    const { groups, tierCount } = HeaderGroupLayout.resolve({ groups: headerGroups.map(group => new HeaderGroup(group)), columnNames: names, pinnedCount: 0, toggleHeard: true });
    return Object.freeze(Array.from({ length: tierCount }, (_, at) => Object.freeze(groups
        .filter(group => group.topTier === tierCount - at && group.label !== '')
        .map(({ group, label }) => ({ label, at: group.columns.map(name => written.indexOf(name)).filter(position => position >= 0) }))
        .filter(group => group.at.length > 0)
        .map((group): ExportHeader => Object.freeze({ label: group.label, firstColumn: Math.min(...group.at), columnCount: group.at.length }))
        .toSorted((a, b) => a.firstColumn - b.firstColumn))));
}
