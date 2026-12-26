// A Chart Definition made of a Pivot Report's rows (ADR-0752 sections 3 to 7), as ExPivot.Chart's PivotChartMaking makes
// it: a row with no row under it is a position, a column with no column under it a series for each Value Field, and
// everything the report adds up is left out.

import { ChartDefinition, type AppearanceKeys, type ChartAxisOptions, type ChartPoint, type ChartSeriesOptions } from '@ex-grid/chart';
import { FormatCode } from '@ex-grid/core';
import type { HeldNumberConventions } from '@ex-grid/data';
import {
    excelFormatCode, filtersCarried, formatPivotFigure, pivotFieldsUnder, pivotItemKeyId, pivotItemValue, pivotReportNumbers, pivotWord, pivotWordIds, type PivotAggregation, type PivotDateGroup, type PivotDisplayRow,
    type PivotField, type PivotFieldItem, type PivotItemKey, type PivotReportMetadata, type PivotShowValuesAs, type PivotValueField,
} from '@ex-grid/pivot-engine';
import type { PivotChart, PivotChartAcross, PivotChartCell, PivotChartKind, PivotChartOptions, PivotChartValueField, PivotChartValueOptions } from './chart-contract';
import { defined, elementAt } from './must';

/** A path of Items as a Map key; the empty path, a grand total's, is the empty text. */
function pathId(path: readonly PivotFieldItem[], length: number = path.length): string {
    return path.slice(0, length).map(at => pivotItemKeyId(at.item)).join('\u0001');
}

/** Where a path of Items stands in the report: the name it has there, and its row or its column for each Value Field, by
 * the Value Field's place, or by −1 where the other axis says which. */
interface Place {
    readonly id: string;
    readonly path: readonly PivotFieldItem[];
    readonly names: readonly string[];
    readonly at: Map<number, number>;
}

// The places of an axis, in the report's order: every path that has no longer one under it. A subtotal and a grand total
// have the Items they add up under them, and a collapsed Item has none.
function placesOf(entries: readonly { readonly path: readonly PivotFieldItem[]; readonly valueField: number; readonly counts: boolean }[],
    namesOf: (index: number, path: readonly PivotFieldItem[]) => readonly string[]): readonly Place[] {
    const parents = new Set<string>();
    for (const { path } of entries) {
        for (let length = 0; length < path.length; length++) parents.add(pathId(path, length));
    }
    const places = new Map<string, Place>();
    for (const [index, { path, valueField, counts }] of entries.entries()) {
        const id = pathId(path);
        if (!counts || parents.has(id)) continue;
        let place = places.get(id);
        if (place === undefined) {
            place = { id, path, names: namesOf(index, path), at: new Map() };
            places.set(id, place);
        }
        place.at.set(valueField, index);
    }
    return [...places.values()];
}

// The label of each row Item, by its path, as the report writes it: on a row of its own in the Compact and Outline forms,
// and on the first row of its block in the Tabular one.
function rowLabels(metadata: PivotReportMetadata, rows: readonly PivotDisplayRow[]): ReadonlyMap<string, string> {
    const labels = new Map<string, string>();
    const compact = metadata.layout.form === 'compact';
    for (const row of rows) {
        const path = row.rowPath;
        // A subtotal's label says it is a total, and a value row's names its Value Field, in the Item's own place.
        if (row.role === 'subtotal' || row.role === 'grandTotal') continue;
        for (let level = compact ? Math.max(0, path.length - 1) : 0; level < path.length; level++) {
            const id = pathId(path, level + 1);
            const text = elementAt(row.labels, compact ? 0 : level).text;
            if (text !== undefined && !labels.has(id)) labels.set(id, text);
        }
    }
    return labels;
}

// The names a value column's Items have in the header, outermost first: each outer one's over its span, and the innermost
// one's in the leaf header, unless that names the Value Field and the Item stands over it too.
function columnNames(metadata: PivotReportMetadata, index: number, length: number): readonly string[] {
    const over = metadata.headerSpans.filter(span => span.firstColumn <= index && index < span.firstColumn + span.columnCount)
        .toSorted((a, b) => b.tier - a.tier).map(span => span.label);
    const names = [...over, elementAt(metadata.valueColumns, index).header].slice(0, length);
    if (names.length !== length) throw new Error('Internal: a value column has fewer headers than Items.');
    return names;
}

/** The Aggregations whose figures for the parts of a row add up to the row's. */
const additive: ReadonlySet<PivotAggregation> = new Set(['sum', 'count', 'countNumbers']);
/** The Show Values As that keep that: the figure itself, and a share of one total the whole row has. */
const additiveShown: ReadonlySet<PivotShowValuesAs> = new Set(['noCalculation', 'percentOfGrandTotal', 'percentOfRowTotal']);

// How a Value Field's figures are written (ADR-0752 section 4): by the Excel format code that shows its number format, or
// where Excel has none, by the format itself; and in General where it has no format. A Stack's total is a figure of the
// chart's own, which it writes as it writes any number where there is no code.
function writing(value: PivotValueField, stacked: boolean, numbers: HeldNumberConventions): Pick<ChartSeriesOptions, 'format' | 'formatCode'> {
    // Every percentage among the Show Values As says so in its name, and is shown in 0.00% where it has no format (ADR-0060).
    const format = value.numberFormat ?? (value.showValuesAs.startsWith('percent') ? '0.00%' : undefined);
    const code = format === undefined ? undefined : excelFormatCode(format, numbers);
    if (code !== undefined && 'format' in FormatCode.tryParse(code)) return { formatCode: code };
    return stacked ? {} : { format: figure => formatPivotFigure({ kind: 'double', value: Number(figure) }, format, 'invariant') };
}

// A field's caption, which is its name where the source does not offer it.
function captionOf(name: string, fields: readonly PivotField[]): string {
    const declared = fields.find(field => field.name === name);
    return declared === undefined ? name : declared.caption;
}

/** Where the positions stand: the axis, each place's position, and what a note says of it. */
interface Across {
    readonly axis: ChartAxisOptions;
    /** Each place's position, or `undefined` where its Item has no value to be placed by. */
    readonly positions: readonly (number | undefined)[];
    readonly notes: readonly string[];
}

const ticksPerDay = 864_000_000_000n;

// A date's day number, its time of day as a fraction, as a chart's dates axis counts them.
function dayNumber(ticks: bigint): number {
    return Number(ticks / ticksPerDay) + Number(ticks % ticksPerDay) / Number(ticksPerDay);
}

// Whether an Item of a run of days is what lies before its start or after its end: one Item each, and of no one date.
function isOutside(key: PivotItemKey, { start, end }: PivotDateGroup): boolean {
    const day = typeof key.value === 'string' ? key.value.slice(0, 10) : undefined;
    return day !== undefined && ((start !== undefined && day < start.slice(0, 10)) || (end !== undefined && end.slice(0, 10) < day));
}

function acrossOf(places: readonly Place[], metadata: PivotReportMetadata, fields: readonly PivotField[], grandTotal: string, across: PivotChartAcross,
    down: boolean): Across {
    const captions = metadata.layout.rows.map(({ field }) => captionOf(field, fields));
    const title = captions.join(' / ');
    const grouped = places.some(place => place.path.length > 1);
    const byName = (notes: readonly string[]): Across => ({
        axis: {
            values: 'labels', title, labels: places.map(place => (place.path.length === 0 ? grandTotal : elementAt(place.names, place.names.length - 1))), down,
            // The names of the outer Items stand once, under the inner ones' (ADR-0755).
            ...(grouped ? { groups: places.map(place => place.names.slice(0, -1)) } : {}),
        },
        positions: places.map((_, at) => at),
        notes,
    });
    if (across === 'names') return byName([]);
    const [only] = captions;
    if (captions.length !== 1 || only === undefined) {
        return byName([`Placed by name: the report has ${captions.length === 0 ? 'no row field' : `${String(captions.length)} row fields`}, and only one can be placed by its values.`]);
    }
    const [placement] = metadata.layout.rows;
    const field = fields.find(({ name }) => name === placement?.field);
    // A group's Items are named by a range or a unit, and only a run of days starts on a date (ADR-0783).
    const group = field?.group;
    const days = group?.kind === 'date' && group.days !== undefined ? group : undefined;
    if (group !== undefined && days === undefined) return byName([`Placed by name: ${only} is in groups, which have no one value.`]);
    // A date part's Items are numbers that stand for names: 1 is Jan or the first quarter.
    const keys = field?.datePart === undefined ? places.map(place => elementAt(place.path, place.path.length - 1).item) : [];
    const kind = keys.find(key => key.kind === 'date' || key.kind === 'number')?.kind;
    if (kind === undefined) return byName([`Placed by name: ${only} holds neither dates nor numbers.`]);
    const positions = keys.map(key => {
        if (key.kind !== kind) return undefined;
        if (days !== undefined && isOutside(key, days)) return undefined;
        const value = pivotItemValue(key);
        return typeof value === 'bigint' ? dayNumber(value) : typeof value === 'number' ? value : undefined;
    });
    const without = positions.filter(position => position === undefined).length;
    const what = kind === 'date' ? 'date' : 'number';
    return {
        axis: { values: kind === 'date' ? 'dates' : 'numbers', title, down },
        positions,
        notes: without === 0 ? [] : [`${String(without)} of ${String(places.length)} Items of ${only} ${without === 1 ? 'has' : 'have'} no ${what} and ${without === 1 ? 'is' : 'are'} not drawn.`],
    };
}

/** A Value Field as it is drawn. */
interface DrawnValue {
    readonly index: number;
    readonly caption: string;
    readonly value: PivotValueField;
    readonly own: PivotChartValueOptions;
    readonly kind: PivotChartKind;
    readonly panel: string;
    readonly stacked: boolean;
}

function drawnValues(metadata: PivotReportMetadata, options: PivotChartOptions, notes: string[]): readonly DrawnValue[] {
    const { stack = false, kind: chartKind = 'amount' } = options;
    return metadata.layout.values.flatMap((value, index): DrawnValue[] => {
        const caption = elementAt(metadata.valueCaptions, index);
        const asks: PivotChartValueField = Object.freeze({ index, field: value.field, caption, aggregation: value.aggregation, showValuesAs: value.showValuesAs });
        const own = options.valueField?.(asks) ?? {}; // oxlint-disable-line ex-grid/no-stand-in-default -- the contract: nothing answered draws it as the chart's own choices say
        const { shown = true, panel = `value ${String(index)}` } = own;
        if (!shown) return [];
        const kind = own.kind === undefined ? chartKind : own.kind;
        const asked = (own.stack === undefined ? stack : own.stack) && kind === 'amount';
        const formula = metadata.layout.calculatedFields?.some(({ name }) => name === value.field) === true;
        const adds = !formula && value.customAggregation === undefined && additive.has(value.aggregation) && additiveShown.has(value.showValuesAs);
        if (asked && !adds) notes.push(`${caption} is not stacked: ${formula ? "a formula's figures need not add up" : 'its figures do not add up'} across the columns.`);
        return [{ index, caption, value, own, kind, panel, stacked: asked && adds }];
    });
}

// The report filters that hide something: beside the table its own band says so, and a chart may stand anywhere.
function filterNotes(metadata: PivotReportMetadata, fields: readonly PivotField[]): readonly string[] {
    const hiding = metadata.layout.filters.filter(filter => filtersCarried(filter) > 0);
    return hiding.length === 0 ? [] : [`Filtered by ${hiding.map(({ field }) => captionOf(field, fields)).join(', ')}.`];
}

const errorNote = (count: number): string =>
    `${String(count)} ${count === 1 ? 'figure is an error value' : 'figures are error values'} in the report and ${count === 1 ? 'is' : 'are'} not drawn.`;

/** The chart of a report held whole, as its layout and `options` say it is drawn; `offered` is what its source offers. */
export function chartOfReport(metadata: PivotReportMetadata, rows: readonly PivotDisplayRow[], offered: readonly PivotField[],
    options: PivotChartOptions): PivotChart {
    const fields = pivotFieldsUnder(offered, metadata.layout.groups);
    const { across = 'names', down = false } = options;
    const words = metadata.settings.words;
    const labels = rowLabels(metadata, rows);
    const positions = placesOf(rows.map(row => ({ path: row.rowPath, valueField: row.valueField, counts: row.carriesValues })),
        (_, path) => path.map((_item, level) => defined(labels.get(pathId(path, level + 1)), 'the label of a row Item')));
    const columns = placesOf(metadata.valueColumns.map(column => ({ path: column.columnPath, valueField: column.valueField, counts: true })),
        (index, path) => columnNames(metadata, index, path.length));
    const placed = acrossOf(positions, metadata, fields,
        pivotWord(pivotWordIds.grandTotal, words === undefined ? undefined : id => words[id]), across, down);

    const notes: string[] = [...filterNotes(metadata, fields), ...placed.notes];
    const values = drawnValues(metadata, options, notes);
    const numbers = pivotReportNumbers(metadata.settings);
    const cells = new Map<string, { readonly value: DrawnValue; readonly column: Place }>();
    const panels = new Map<string, number>();
    let errors = 0;

    // The cell of a position and a column for a Value Field: each axis names the Value Field, or the other one does.
    const cellAt = (position: Place, column: Place, valueField: number): { readonly row: number; readonly column: number } | undefined => {
        const row = position.at.get(valueField) ?? position.at.get(-1);
        const at = column.at.get(valueField) ?? column.at.get(-1);
        return row === undefined || at === undefined ? undefined : { row, column: at };
    };
    const pointsOf = (drawn: DrawnValue, column: Place): readonly ChartPoint[] => positions.flatMap((position, at): ChartPoint[] => {
        const x = placed.positions[at];
        const cell = cellAt(position, column, drawn.index);
        if (x === undefined || cell === undefined) return [];
        const value = elementAt(rows, cell.row).values[cell.column];
        if (value === undefined) {
            // No record stands behind an empty cell: the sum of none is zero, and beside the others it is no bar.
            return drawn.stacked ? [{ x, y: 0 }] : drawn.kind === 'level' ? [{ x, y: null }] : [];
        }
        if (value.error !== undefined) {
            errors++;
            return [{ x, y: null }];
        }
        return [{ x, y: value.number }];
    }).toSorted((a, b) => a.x - b.x);

    const series = values.flatMap(drawn => {
        // Value Fields that share a panel share its colours too, and are told apart by the outline.
        const beside = panels.get(drawn.panel);
        panels.set(drawn.panel, beside === undefined ? 1 : beside + 1);
        return columns.map((column): ChartSeriesOptions => {
            const id = `${String(drawn.index)}/${column.id}`;
            cells.set(id, { value: drawn, column });
            const named = column.path.length > 0;
            const name = column.names.join(' / ');
            const keys: AppearanceKeys = !named ? { colour: `value ${String(drawn.index)}` }
                : { colour: `column ${column.id}`, ...(beside === undefined ? {} : { lineStyle: `value ${String(beside)}` }) };
            return {
                id,
                name: !named ? drawn.caption : values.length > 1 ? `${name} - ${drawn.caption}` : name,
                kind: drawn.kind,
                points: pointsOf(drawn, column),
                panel: drawn.panel,
                keys,
                ...writing(drawn.value, drawn.stacked, numbers),
                ...(drawn.stacked ? { stack: drawn.caption } : {}),
                ...(drawn.own.axis === undefined ? {} : { axis: drawn.own.axis }),
                ...(drawn.own.fromZero === undefined ? {} : { fromZero: drawn.own.fromZero }),
            };
        });
    });
    if (errors > 0) notes.push(errorNote(errors));

    const byPosition = new Map<number, Place>(positions.flatMap((place, at): (readonly [number, Place])[] => {
        const x = placed.positions[at];
        return x === undefined ? [] : [[x, place]];
    }));
    return Object.freeze({
        definition: new ChartDefinition({ axis: placed.axis, series, notes }),
        title: values.map(drawn => drawn.caption).join(', '),
        metadata,
        cellOf(click: { readonly seriesId: string; readonly position: number }): PivotChartCell | undefined {
            const from = cells.get(click.seriesId);
            const position = byPosition.get(click.position);
            const cell = from === undefined || position === undefined ? undefined : cellAt(position, from.column, from.value.index);
            if (from === undefined || cell === undefined) return undefined;
            return Object.freeze({
                row: elementAt(rows, cell.row), valueColumn: cell.column, column: elementAt(metadata.valueColumns, cell.column), valueField: from.value.index,
            });
        },
    });
}
