// The whole report as plain data (ADR-0886 section 1): what a writer of any format is a function of. It is read from a
// report source as one Window, so it is one Report Version, and refused by name rather than read in part. The C#
// engine's PivotReportTable.

import { decimalText } from '@ex-grid/data';
import { pivotFieldsUnder } from '../fields/grouped-fields';
import { filtersCarried, type PivotFieldPlacement, type PivotLayout } from '../layout/pivot-layout';
import type { PivotRowRole } from '../layout/pivot-enums';
import { formatPivotDay, resolveOptions } from '../report/labels';
import type { PivotReportMetadata, PivotReportRefusal, PivotReportSettings } from '../reports/contract';
import type { PivotReportSource } from '../reports/local-report-source';
import type { PivotValue } from '../report/value';
import { invariantNumbers } from '../text/invariant';
import { formatDouble } from '../text/number-text';
import { fillWord, resolveWord, type PivotLabel } from '../words/pivot-words';

/** How a report is read whole. A key left out takes the default its comment names. */
export interface PivotReportTableOptions {
    /** The report's display settings: its locale, its words and its Order Key policies, as the application gives them to
     * its component. None when left out. */
    readonly settings?: PivotReportSettings;
    /** The cap on the answer's leaves, as a report's request carries it (ADR-0066); the source's default when left out. */
    readonly maxLeaves?: number;
    /** Cancels the read, which then rejects with the signal's reason. */
    readonly signal?: AbortSignal;
}

/** A report filter of a {@link PivotReportTable}. */
export interface PivotTableFilter {
    /** The field's caption. */
    readonly caption: string;
    /** What the filter shows, in the report's words: `(All)`, the one Item shown, `(Multiple Items)`, or a Date Filter's
     * sentence. */
    readonly shows: string;
}

/** A header over value columns of a {@link PivotReportTable}. */
export interface PivotTableHeader {
    /** Its text. */
    readonly label: string;
    /** The first value column under it, from 0. */
    readonly firstColumn: number;
    /** How many value columns it covers. */
    readonly columnCount: number;
    /** How many of the header's rows it covers, its own the first. */
    readonly rowCount: number;
}

/** A label cell of a {@link PivotTableRow}. */
export interface PivotTableLabel {
    /** The text; empty for a cell that carries none. */
    readonly text: string;
    /** The Compact form's indent, in levels. */
    readonly indent: number;
}

/** A value cell of a {@link PivotTableRow}. */
export interface PivotTableValue {
    /** A number, an Error Value, or a cell with no value. */
    readonly kind: 'number' | 'error' | 'empty';
    /** The text the report shows: an empty cell's is the layout's `emptyCells`, or empty. */
    readonly text: string;
    /** A number in full, in invariant digits; for any other cell, its text. */
    readonly raw: string;
}

/** A row of a {@link PivotReportTable}. */
export interface PivotTableRow {
    /** What the row stands for: an Item's row, a group row, a subtotal or a grand total. */
    readonly role: PivotRowRole;
    /** Its label in each label column. */
    readonly labels: readonly PivotTableLabel[];
    /** Its value in each value column. */
    readonly values: readonly PivotTableValue[];
}

/** A whole report as plain data: one Report Version, every row of it (ADR-0886). */
export interface PivotReportTable {
    /** The Source Version the report was computed from. */
    readonly sourceVersion: string;
    /** The locale its texts are written in, or `undefined` where the settings named none. */
    readonly locale: string | undefined;
    /** What each field in Filters shows, in the layout's order. */
    readonly filters: readonly PivotTableFilter[];
    /** The header's rows above the leaf headers, the topmost first, each with its headers from the left. */
    readonly headerTiers: readonly (readonly PivotTableHeader[])[];
    /** The header of each label column. */
    readonly labelHeaders: readonly string[];
    /** The leaf header of each value column. */
    readonly valueHeaders: readonly string[];
    /** The report's rows, in order. */
    readonly rows: readonly PivotTableRow[];
}

/** A report not read, refused by name: the report source refused the report or a report filter's Items, or left rows
 * unanswered. */
export class PivotTableError extends Error {
    /** The report source's own refusal; `undefined` for rows it left unanswered. */
    readonly refusal: PivotReportRefusal | undefined;

    /** A refusal saying `message`, with the report source's own where it gave one. */
    constructor(message: string, refusal?: PivotReportRefusal) {
        super(message);
        this.name = 'PivotTableError';
        this.refusal = refusal;
    }
}

/**
 * What a report filter shows, in the report's words, as the report filter band says it: `(All)` while it filters nothing, a
 * Date Filter's sentence, the one Item shown, or `(Multiple Items)`. Refuses with a {@link PivotTableError} when the source
 * does not list the field's Items.
 */
export async function pivotReportFilterText(source: PivotReportSource, metadata: PivotReportMetadata, placement: PivotFieldPlacement, signal?: AbortSignal): Promise<string> {
    const label = labelOf(metadata.settings);
    const word = (id: string): string => resolveWord(id, label);
    const { dateFilter, hiddenItems } = placement;
    if (dateFilter !== undefined) {
        // Said in its own words only where nothing else filters the field: Hidden Items beside it leave Items no sentence
        // of the filter's names (ADR-0882).
        if (filtersCarried(placement) > 1) return word('multiple-items');
        const comparison = word(`date-filter-${dateFilter.comparison}`);
        if (dateFilter.value === undefined) return comparison;
        const format = pivotFieldsUnder(source.fields, metadata.layout.groups).find(field => field.name === placement.field)?.format;
        const day = (text: string): string => formatPivotDay(text, localeOf(metadata.settings), format);
        const days = dateFilter.value2 === undefined ? day(dateFilter.value) : `${day(dateFilter.value)} ${word('label-filter-and')} ${day(dateFilter.value2)}`;
        return fillWord(word('date-filter-said'), comparison, days);
    }
    if (hiddenItems.length === 0) return word('all');
    // Asking for two Items more than are hidden shows two that are not, where there are two.
    const listed = await source.items({ version: metadata.version, field: placement.field, max: hiddenItems.length + 2 }, signal);
    if (listed.refusal !== undefined) throw new PivotTableError(listed.refusal.message, listed.refusal);
    const shown = listed.items.filter(item => !item.isHidden);
    const [only] = shown;
    // None shown, over data that no longer holds the one Item shown, is said as the band says it.
    return shown.length === 1 && only !== undefined ? only.label : word('multiple-items');
}

/**
 * Reads the whole report a layout makes of a report source's data (ADR-0886): what `pivotReportCsv` and `pivotReportHtml`
 * write, and any writer of the application's own. The source is asked for one Window of every row, so the table is one
 * Report Version, the data as it stands when read.
 *
 * Refuses with a {@link PivotTableError} when the source refuses, and rejects with the signal's reason once it is aborted.
 */
export async function pivotReportTable(source: PivotReportSource, layout: PivotLayout, options: PivotReportTableOptions = {}): Promise<PivotReportTable> {
    const { settings = {}, maxLeaves, signal } = options;
    signal?.throwIfAborted();
    const update = await source.window({
        requestId: 'table', layout, settings, window: { start: 0, count: everyRow }, markChanges: false,
        ...(maxLeaves === undefined ? {} : { maxLeaves }),
    }, signal);
    if (update.refusal !== undefined) throw new PivotTableError(update.refusal.message, update.refusal);
    const { metadata, rows } = update;
    if (rows.length !== metadata.rowCount) throw new Error('Internal: a Window of every row does not hold every row.');
    const waiting = rows.findIndex(row => row.role === 'pending');
    if (waiting >= 0) throw new PivotTableError(`Row ${String(waiting + 1)} of the report was not answered by the source, and a report is read whole or not at all.`);

    const fields = pivotFieldsUnder(source.fields, metadata.layout.groups);
    const filters: PivotTableFilter[] = [];
    for (const placement of metadata.layout.filters) {
        const field = fields.find(candidate => candidate.name === placement.field);
        if (field === undefined) throw new Error(`Internal: the report filter '${placement.field}' names no field of the source.`);
        filters.push(Object.freeze({ caption: field.caption, shows: await pivotReportFilterText(source, metadata, placement, signal) }));
        signal?.throwIfAborted();
    }

    const { headerTierCount: tiers } = metadata;
    const { emptyCells = '' } = metadata.layout;
    const shownEmpty: PivotTableValue = Object.freeze({ kind: 'empty', text: emptyCells, raw: emptyCells });
    return Object.freeze({
        sourceVersion: metadata.sourceVersion,
        locale: metadata.settings.locale,
        filters: Object.freeze(filters),
        // A span's tier is its top one, counted up from the leaf headers (ADR-0032).
        headerTiers: Object.freeze(Array.from({ length: tiers }, (_, at) => Object.freeze(metadata.headerSpans
            .filter(span => span.tier === tiers - at).toSorted((a, b) => a.firstColumn - b.firstColumn)
            .map(span => Object.freeze({ label: span.label, firstColumn: span.firstColumn, columnCount: span.columnCount, rowCount: span.tierSpan }))))),
        labelHeaders: Object.freeze(metadata.labelColumns.map(column => column.header)),
        valueHeaders: Object.freeze(metadata.valueColumns.map(column => column.header)),
        rows: Object.freeze(rows.map(row => Object.freeze({
            role: row.role,
            labels: Object.freeze(row.labels.map(cell => Object.freeze({ text: cell.text === undefined ? '' : cell.text, indent: cell.indent }))),
            // A row that shows no figures shows nothing for an empty cell either (ADR-0885).
            values: Object.freeze(row.values.map(value => (value === undefined ? row.carriesValues ? shownEmpty : noFigure : valueOf(value)))),
        }))),
    });
}

// More rows than a report has: the source answers those there are.
const everyRow = 2_147_483_647;

const noFigure: PivotTableValue = Object.freeze({ kind: 'empty', text: '', raw: '' });

function valueOf(value: PivotValue): PivotTableValue {
    if (value.error !== undefined) return Object.freeze({ kind: 'error', text: value.text, raw: value.error });
    // An exact number from its own digits, any other as the shortest text that reads back as the same double.
    const raw = value.exact === undefined ? formatDouble(value.number, 'R', invariantNumbers) : decimalText(value.exact);
    return Object.freeze({ kind: 'number', text: value.text, raw });
}

// The locale the report's texts are written in: the settings', or the browser's language where they name none.
function localeOf({ locale }: PivotReportSettings): string {
    return resolveOptions(locale === undefined ? {} : { locale }).culture.name;
}

function labelOf(settings: PivotReportSettings): PivotLabel | undefined {
    const { words } = settings;
    return words === undefined ? undefined : id => words[id];
}
