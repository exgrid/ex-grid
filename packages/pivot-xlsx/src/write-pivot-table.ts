// A Pivot Report written to .xlsx as a PivotTable of Excel's own over the records (ADR-0889), as ExPivot.Xlsx's
// PivotTableXlsxWriter writes it, part for part: the report's cells on the first sheet, under a PivotTable that says how
// they were made, and the records on the second, as an Excel Table the PivotTable reads. Excel computes the report again
// when it opens the file. What Excel would show another figure for is refused by name.

import { decimalText } from '@ex-grid/data';
import { createXlsxWriter, maxColumns, maxRows, type XlsxCellInput, type XlsxColumnInput, type XlsxSheetWriter } from '@ex-grid/data-xlsx';
import {
    excelFormatCode, isItemCollapsed, numberItemKey, pivotFieldsUnder, pivotItemKeyId, pivotItemKeyOf, pivotReportNumbers, pivotTakesBaseField, pivotTakesBaseItem, pivotWord,
    pivotWordIds, type PivotDetailValue, type PivotField, type PivotFieldGroup, type PivotFieldPlacement, type PivotItemKey, type PivotLayout, type PivotReportMetadata, type PivotReportSource,
} from '@ex-grid/pivot-engine';
import { excelDateCode } from './date-code';
import { defined, elementAt, unreachable } from './must';
import {
    cacheDefinition, nextItem, previousItem, serialOf, subtotalNames, tableDefinition, type TableField, type TableItem, type TableModel, type TableValue,
} from './pivot-table';
import { askReport, cellText, maxColumnWidth, planReport, rowBatch, shared, type HeaderCaption, type StylePlan } from './report-cells';
import { roundTrip } from './round-trip';
import { textWidth } from '../../shared/src/text-width';
import { PivotXlsxError, type PivotTableXlsxNotCarried, type PivotTableXlsxOptions, type PivotTableXlsxResult } from './write-contract';

/** The records' Table, which the PivotTable reads by name. */
const tableName = 'PivotData';

/** The records asked for at a time. */
const recordPage = 10_000;

/** The characters Excel tells a PivotTable's Items apart by. */
const maxItemLength = 255;

/** Number formats every workbook has: a date, and a date with its time. */
const dateFormat = 14;
const dateTimeFormat = 22;

/** 1900-03-01, the first day Excel's calendar and the real one agree on. */
const firstDay = 599_317_056_000_000_000n;
const ticksPerDay = 864_000_000_000n;

function refuse(message: string): PivotXlsxError {
    return new PivotXlsxError('pivotTable', message);
}

/** A column of the records' Table while it is made: the field it holds, in its groups where the layout places it in any. */
interface DataColumn {
    readonly field: PivotField;
    readonly group: PivotFieldGroup | undefined;
    /** The source's field it reads, by its place in the records. */
    readonly at: number;
    readonly caption: string;
    /** What the column holds for each Item, by the Item's id, where it holds labels. */
    readonly labels: ReadonlyMap<string, string> | undefined;
    /** The style of a date of the column, by whether it carries a time. */
    readonly dateStyles: readonly [day: number, time: number];
}

/** A name no other has, in any case: with a number after it where another has it, as Excel numbers a second one. */
function unique(taken: Set<string>, name: string): string {
    for (let n = 1; ; n++) {
        const tried = n === 1 ? name : `${name}${String(n)}`;
        const id = pivotItemKeyId({ kind: 'text', value: tried });
        if (taken.has(id)) continue;
        taken.add(id);
        return tried;
    }
}

function textOfDate(key: PivotItemKey): string {
    return defined(key.value, "a date's text");
}

// ---- What Excel cannot show -----------------------------------------------------------------------

function checkLayout(layout: PivotLayout, fields: readonly PivotField[]): void {
    if (layout.values.length === 0 || layout.rows.length + layout.columns.length === 0) {
        throw refuse('A PivotTable is written for a report with a Value Field and a field in Rows or Columns.');
    }
    for (const value of layout.values) {
        if (layout.calculatedFields?.some(({ name }) => name === value.field) === true) {
            throw refuse(`${value.field} is a calculated field, which is not written into a PivotTable yet.`);
        }
        const field = fields.find(candidate => candidate.name === value.field);
        // A layout that names no field of the source is the source's to refuse.
        if (field === undefined) continue;
        if (value.customAggregation !== undefined) {
            throw refuse(`${field.caption} is summarised by ${value.customAggregation.name}, an aggregation of the application's own, which a PivotTable does not have.`);
        }
        if (!subtotalNames.has(value.aggregation)) {
            throw refuse(`${field.caption} is summarised by ${value.aggregation === 'median' ? 'Median' : 'Distinct Count'}, which a PivotTable over a worksheet's records does not have.`);
        }
        if (field.datePart !== undefined && value.aggregation !== 'count') {
            throw refuse(`${field.caption} is part of a date, which the file holds as its label, and a PivotTable only counts labels.`);
        }
    }
}

// A field's Items under the report, labelled and in its order, or the source's refusal.
async function itemsOf(source: PivotReportSource, metadata: PivotReportMetadata, field: PivotField, signal: AbortSignal | undefined): ReturnType<PivotReportSource['items']> {
    const listed = await source.items({ version: metadata.version, field: field.name, max: maxRows }, signal);
    if (listed.refusal !== undefined) throw new PivotXlsxError('source', listed.refusal.message, listed.refusal);
    if (listed.items.length < listed.total) throw refuse(`${field.caption} has ${String(listed.total)} Items, more than a PivotTable holds.`);
    return listed;
}

// The Items of a placed field as the cache holds them, refused where Excel would not tell two of them apart.
function tableItems(field: PivotField, items: readonly { readonly key: PivotItemKey; readonly label: string }[], holdsLabels: boolean): readonly TableItem[] {
    const seen = new Set<string>();
    return items.map(({ key, label }) => {
        const labelled = holdsLabels && key.kind !== 'blank' && key.kind !== 'error';
        const text = labelled ? label : key.kind === 'text' ? key.value : undefined;
        if (text !== undefined && text.length > maxItemLength) {
            throw refuse(`${field.caption} has an Item of ${String(text.length)} characters, and a PivotTable tells Items apart by their first ${String(maxItemLength)}.`);
        }
        const id = labelled ? pivotItemKeyId({ kind: 'text', value: label }) : pivotItemKeyId(key);
        if (seen.has(id)) throw refuse(`${field.caption} has two Items labelled '${label}', which a PivotTable takes for one.`);
        seen.add(id);
        return Object.freeze({ key, label: labelled ? label : undefined });
    });
}

// ---- The records ----------------------------------------------------------------------------------

// The Item a value of a labelled column belongs to. A source over records answers a date part's whole date, and one over a
// Snapshot the part's number.
function labelledKey(value: PivotDetailValue, { field, group }: DataColumn): PivotItemKey {
    const key = pivotItemKeyOf(value, group);
    if (field.datePart === undefined || group !== undefined || key.kind !== 'date') return key;
    const date = textOfDate(key);
    const month = Number(date.slice(5, 7));
    switch (field.datePart) {
        case 'year': return numberItemKey(Number(date.slice(0, 4)));
        case 'quarter': return numberItemKey(Math.ceil(month / 3));
        case 'month': return numberItemKey(month);
        default: return unreachable(field.datePart);
    }
}

function dataCell(row: number, column: number, value: PivotDetailValue, data: DataColumn): XlsxCellInput | undefined {
    if (value === null) return undefined;
    if (data.labels !== undefined) {
        const key = labelledKey(value, data);
        if (key.kind === 'blank') return undefined;
        if (key.kind === 'error') return { row, column, type: 'error', value: defined(key.value, 'the error') };
        return shared(row, column, defined(data.labels.get(pivotItemKeyId(key)), `the Item of '${data.caption}' in row ${String(row + 1)}`), 0);
    }
    if (typeof value === 'string') return shared(row, column, cellText(value, () => `The value of ${data.caption} in record ${String(row)}`), 0);
    if (typeof value === 'number') return Number.isFinite(value) ? { row, column, type: 'number', value: roundTrip(value) } : { row, column, type: 'error', value: '#NUM!' };
    if (typeof value === 'boolean') return { row, column, type: 'boolean', value: value ? '1' : '0' };
    if (typeof value === 'bigint') {
        if (value < firstDay) throw refuse(`The value of ${data.caption} in record ${String(row)} is a date before March 1900, which Excel's calendar does not hold.`);
        return { row, column, type: 'number', value: serialOf(value), styleIndex: data.dateStyles[value % ticksPerDay === 0n ? 0 : 1] };
    }
    return { row, column, type: 'number', value: decimalText(value) };
}

// Every record of the version the report shows, a page at a time, those the report's filters leave out included.
async function writeRecords(sheet: XlsxSheetWriter, source: PivotReportSource, sourceVersion: string, data: readonly DataColumn[], total: number,
    signal: AbortSignal | undefined): Promise<void> {
    let row = 0;
    while (row < total) {
        const records = await recordsFrom(source, sourceVersion, row, recordPage, signal);
        if (records.length === 0) throw new PivotXlsxError('source', `The source answered ${String(row)} of its ${String(total)} records, and a file holds all of them or none.`);
        for (const { values } of records) {
            row++;
            for (const [column, each] of data.entries()) {
                const cell = dataCell(row, column, defined(values[each.at], `the value of '${each.caption}'`), each);
                if (cell !== undefined) sheet.write(cell);
            }
            if (row % rowBatch === 0) {
                signal?.throwIfAborted();
                await sheet.flush();
            }
        }
    }
}

async function askRecords(source: PivotReportSource, sourceVersion: string, start: number, count: number, signal: AbortSignal | undefined): ReturnType<PivotReportSource['details']> {
    const page = await source.details({ sourceVersion, rowItems: [], columnItems: [], hiddenItems: [], hiddenPaths: [], start, count }, signal);
    signal?.throwIfAborted();
    if (page.refusal !== undefined) throw new PivotXlsxError('source', page.refusal.message, { kind: 'sourceRefused', message: page.refusal.message, sourceRefusal: page.refusal });
    return page;
}

async function recordsFrom(source: PivotReportSource, sourceVersion: string, start: number, count: number, signal: AbortSignal | undefined) {
    return (await askRecords(source, sourceVersion, start, count, signal)).records;
}

// ---- The file -------------------------------------------------------------------------------------

/**
 * Writes the report a layout makes of a report source's data to an `.xlsx` file as a PivotTable of Excel's own, over the
 * records behind it (ADR-0889), for a reader who will pivot them again.
 *
 * The first sheet holds the report's cells, as {@link writePivotReportXlsx} writes them, under a PivotTable that has the
 * layout's fields in its areas, with their order, filters, collapsed and hidden Items, totals and Show Values As. The
 * second holds every record of the source, those the report filters out included, as an Excel Table. Excel computes the
 * PivotTable from the records when it opens the file. A date part and a field in groups are columns of labels.
 *
 * Refuses with a {@link PivotXlsxError}, and writes nothing, whatever a PivotTable would show another figure for: a
 * Distinct Count, a Median, a Custom Aggregation, Items Excel would take for one, a date before its calendar; and what
 * {@link writePivotReportXlsx} refuses. Rejects with the signal's reason once it is aborted, and with a `TypeError` for a
 * sheet name Excel would not take.
 */
export async function writePivotTableXlsx(source: PivotReportSource, layout: PivotLayout, options: PivotTableXlsxOptions = {}): Promise<PivotTableXlsxResult> {
    const { sheetName = 'Pivot Report', dataSheetName = 'Data', signal } = options;
    checkLayout(layout, source.fields);
    const report = await askReport(source, layout, options);
    const { metadata } = report;
    const { sourceVersion } = metadata;
    const recordCount = (await askRecords(source, sourceVersion, 0, 1, signal)).total;
    if (recordCount === 0) throw refuse('The source holds no records, and a PivotTable is not made of none.');
    if (recordCount >= maxRows) {
        throw new PivotXlsxError('tooManyRows', `The source has ${String(recordCount)} records, which with their header are more than a worksheet's ${String(maxRows)} rows.`);
    }

    const several = metadata.layout.values.length > 1;
    const levels = metadata.layout.columns.length + (several && metadata.layout.valuesAxis === 'columns' ? 1 : 0);
    const plan = await planReport(source, report, captionsOf(source, metadata, levels), signal);
    const made = await makeModel(source, metadata, plan.styles, signal);
    const model: TableModel = {
        layout: metadata.layout, ...made.model, source: tableName,
        values: valuesOf(source, metadata, made, plan.valueFormats.map(format => format.id)),
        place: { top: plan.filterRows, left: 0, bottom: plan.firstRow + metadata.rowCount - 1, right: plan.labelCount + metadata.valueColumns.length - 1 },
        firstHeaderRow: metadata.layout.columns.length === 0 && several && metadata.layout.valuesAxis === 'columns' ? 0 : 1,
        firstDataRow: plan.firstRow - plan.filterRows,
        firstDataColumn: plan.labelCount,
        words: wordsOf(metadata),
    };

    const { data } = made;
    if (data.length > maxColumns) throw new PivotXlsxError('tooManyColumns', `The source has ${String(data.length)} fields, more than a worksheet's ${String(maxColumns)} columns.`);
    const header = plan.styles.style(0, true, 0);
    const writer = createXlsxWriter({ styles: plan.styles.styles() });
    try {
        const sheet = writer.addSheet(sheetName, plan.columns, 'visible', { rows: plan.firstRow, columns: plan.labelCount });
        sheet.addPivotTable({ definition: tableDefinition(model), cache: cacheDefinition(model) });
        await plan.write(sheet);
        const columns: XlsxColumnInput[] = data.map(({ caption }, index) => ({ first: index, last: index, width: Math.min(maxColumnWidth, Math.max(12, textWidth(caption) + 4)) }));
        const records = writer.addSheet(dataSheetName, columns, 'visible', { rows: 1, columns: 0 });
        records.addTable({ name: tableName, headerRow: 0, firstColumn: 0, columns: data.map(column => column.caption), dataRows: recordCount });
        for (const [index, { caption }] of data.entries()) records.write(shared(0, index, caption, header));
        await writeRecords(records, source, sourceVersion, data, recordCount, signal);
        const file = await writer.complete();
        return Object.freeze({
            file, sourceVersion, rowCount: metadata.rowCount, columnCount: plan.columnCount, recordCount,
            notCarried: Object.freeze(plan.notCarried), fieldsNotCarried: Object.freeze(made.notCarried),
        });
    } catch (error) {
        await writer.abandon();
        throw error;
    }
}

function wordsOf({ settings }: PivotReportMetadata): TableModel['words'] {
    const { words } = settings;
    const word = (id: string): string => pivotWord(id, words === undefined ? undefined : each => words[each]);
    return { values: word(pivotWordIds.values), rowLabels: word(pivotWordIds.rowLabels), grandTotal: word(pivotWordIds.grandTotal) };
}

// The line Excel has above a PivotTable's column Items: the one Value Field's caption, and in the forms that show a
// field's name, the column fields' names.
function captionsOf(source: PivotReportSource, { layout, valueCaptions, labelColumns, headerTierCount }: PivotReportMetadata, levels: number): readonly (readonly HeaderCaption[])[] {
    if (layout.columns.length === 0) return [];
    const line: HeaderCaption[] = valueCaptions.length === 1 ? [{ column: 0, text: elementAt(valueCaptions, 0) }] : [];
    if (layout.form !== 'compact') {
        const fields = pivotFieldsUnder(source.fields, layout.groups);
        const first = defined(fields.find(field => field.name === elementAt(layout.columns, 0).field), 'the outermost column field');
        line.push({ column: labelColumns.length, text: first.caption });
    }
    // A header whose Items are all collapsed has fewer tiers than fields; Excel keeps a row for each.
    return [line, ...Array.from({ length: levels - headerTierCount - 1 }, () => [])];
}

interface MadeModel {
    readonly model: Pick<TableModel, 'fields' | 'filters' | 'rows' | 'columns'>;
    readonly data: readonly DataColumn[];
    readonly notCarried: readonly PivotTableXlsxNotCarried[];
    /** The column a layout's name stands for: its group's where it is grouped. */
    readonly placed: ReadonlyMap<string, number>;
}

async function makeModel(source: PivotReportSource, metadata: PivotReportMetadata, styles: StylePlan, signal: AbortSignal | undefined): Promise<MadeModel> {
    const { layout } = metadata;
    const numbers = pivotReportNumbers(metadata.settings);
    const notCarried: PivotTableXlsxNotCarried[] = [];
    const captions = new Set<string>();
    const placed = new Map<string, number>();
    const data: DataColumn[] = [];
    const fields: TableField[] = [];
    const under = pivotFieldsUnder(source.fields, layout.groups);
    const grouped = under.filter(field => field.group !== undefined);
    const inValues = new Set(layout.values.map(value => value.field));
    const groupNames = new Set(grouped.map(field => field.name));

    // The source's own fields first, then a column for each group the layout places.
    for (const field of [...source.fields, ...grouped]) {
        const { group } = field;
        const isGroup = group !== undefined;
        const area = isGroup || !groupNames.has(field.name) ? areaOf(layout, field.name) : undefined;
        if (isGroup && area === undefined) continue;
        const at = source.fields.findIndex(own => own.name === (isGroup ? group.field : field.name));
        const holdsLabels = isGroup || field.datePart !== undefined;
        const listed = area !== undefined || holdsLabels ? (await itemsOf(source, metadata, field, signal)).items : [];
        const items = tableItems(field, listed, holdsLabels);
        const index = data.length;
        const formats: ColumnFormats = holdsLabels ? { day: 0, time: 0, number: 0, carried: true } : formatsOf(field, styles, numbers);
        const times = listed.some(item => item.key.kind === 'date' && !textOfDate(item.key).endsWith('T00:00:00'));
        const dates = listed.some(item => item.key.kind === 'date');
        const placement = area?.placement;
        if (placement !== undefined) {
            placed.set(field.name, index);
            if (placement.slicer !== undefined) notCarried.push(Object.freeze({ field: field.name, what: 'slicer' }));
            if (!formats.carried) notCarried.push(Object.freeze({ field: field.name, what: 'format' }));
            if (placement.showItemsWithNoData === true && holdsLabels) notCarried.push(Object.freeze({ field: field.name, what: 'itemsWithNoData' }));
            if (placement.dateFilter?.value !== undefined && times && area?.axis !== 'filters') {
                throw refuse(`${field.caption} holds dates with a time and is filtered by a day, which a PivotTable compares with the time.`);
            }
        }
        const caption = unique(captions, cellText(field.caption, () => `The caption of the field '${field.name}'`));
        if (caption.length > maxItemLength) throw refuse(`The caption of the field '${field.name}' is longer than the ${String(maxItemLength)} characters a Table's column has.`);
        data.push({
            field, group, at, caption, dateStyles: [styles.style(formats.day, false, 0), styles.style(formats.time, false, 0)],
            labels: holdsLabels ? new Map(listed.map(item => [pivotItemKeyId(item.key), item.label])) : undefined,
        });
        fields.push({
            caption, numberFormatId: times ? formats.time : dates || field.type === 'date' ? formats.day : formats.number, axis: area?.axis, placement, items: placement === undefined ? [] : items,
            hidden: placement === undefined ? new Set() : hiddenOf(field, placement, area?.axis === 'filters', metadata, items),
            collapsed: placement === undefined ? new Set() : indexes(items, item => isItemCollapsed(placement, item.key)),
            sorts: !holdsLabels && field.itemOrder.length === 0 && field.orderKey === undefined && metadata.settings.orderKeyPolicies?.[field.name] === undefined,
            isData: !isGroup && inValues.has(field.name),
        });
    }
    const columnsOf = (placements: readonly PivotFieldPlacement[]): readonly number[] => placements.map(({ field }) => defined(placed.get(field), `the column of '${field}'`));
    return { model: { fields, filters: columnsOf(layout.filters), rows: columnsOf(layout.rows), columns: columnsOf(layout.columns) }, data, notCarried, placed };
}

function areaOf(layout: PivotLayout, name: string): { readonly axis: 'filters' | 'rows' | 'columns'; readonly placement: PivotFieldPlacement } | undefined {
    for (const axis of ['filters', 'rows', 'columns'] as const) {
        const placement = layout[axis].find(each => each.field === name);
        if (placement !== undefined) return { axis, placement };
    }
    return undefined;
}

function indexes(items: readonly TableItem[], is: (item: TableItem) => boolean): ReadonlySet<number> {
    return new Set(items.flatMap((item, index) => (is(item) ? [index] : [])));
}

// The Items hidden: the user's, and in Filters, where Excel has no Date Filter, those the report's judged out.
function hiddenOf(field: PivotField, placement: PivotFieldPlacement, isFilter: boolean, metadata: PivotReportMetadata, items: readonly TableItem[]): ReadonlySet<number> {
    const judged = isFilter ? metadata.filteredItems.filter(each => each.field === field.name).flatMap(each => each.hiddenItems) : [];
    const ids = new Set([...placement.hiddenItems, ...judged].map(key => pivotItemKeyId(key)));
    const hidden = indexes(items, item => ids.has(pivotItemKeyId(item.key)));
    if (items.length > 0 && hidden.size === items.length) throw refuse(`Every Item of ${field.caption} is hidden, and a PivotTable shows at least one.`);
    return hidden;
}

/** The number formats of a field's column: its days', its dates with a time's, and its numbers'. */
interface ColumnFormats {
    readonly day: number;
    readonly time: number;
    readonly number: number;
    /** Whether they show what the report does. */
    readonly carried: boolean;
}

function formatsOf({ format, type }: PivotField, styles: StylePlan, numbers: Parameters<typeof excelFormatCode>[1]): ColumnFormats {
    const code = format === undefined ? undefined : type === 'date' ? excelDateCode(format) : type === 'number' ? excelFormatCode(format, numbers) : undefined;
    const id = code === undefined ? undefined : styles.numberFormat(code);
    const carried = format === undefined || id !== undefined;
    // A column holds what its records hold, whatever type its field declares.
    if (type === 'number' && id !== undefined) return { day: dateFormat, time: dateTimeFormat, number: id, carried };
    return id === undefined ? { day: dateFormat, time: dateTimeFormat, number: 0, carried } : { day: id, time: id, number: 0, carried };
}

function valuesOf(source: PivotReportSource, metadata: PivotReportMetadata, { model, placed }: MadeModel, formats: readonly number[]): readonly TableValue[] {
    const taken = new Set(model.fields.map(field => pivotItemKeyId({ kind: 'text', value: field.caption })));
    return metadata.layout.values.map((value, index) => {
        // A Base Field or a Base Item beside a calculation that takes none says nothing (ADR-0780).
        const baseItem = pivotTakesBaseItem(value.showValuesAs) ? value.baseItem : undefined;
        const base = pivotTakesBaseField(value.showValuesAs) && value.baseField !== undefined ? placed.get(value.baseField) : undefined;
        let item: number | undefined;
        if (baseItem === 'previous') item = previousItem;
        else if (baseItem === 'next') item = nextItem;
        else if (baseItem !== undefined && base !== undefined) {
            const id = pivotItemKeyId(baseItem);
            const at = elementAt(model.fields, base).items.findIndex(each => pivotItemKeyId(each.key) === id);
            if (at < 0) throw refuse(`${elementAt(metadata.valueCaptions, index)} is compared with an Item the records no longer hold.`);
            item = at;
        }
        // Excel gives no Value Field a column's name: a space after it is how its users write one.
        const caption = elementAt(metadata.valueCaptions, index);
        const isColumn = model.fields.some(field => pivotItemKeyId({ kind: 'text', value: field.caption }) === pivotItemKeyId({ kind: 'text', value: caption }));
        return {
            value, caption: unique(taken, isColumn ? `${caption} ` : caption), field: source.fields.findIndex(field => field.name === value.field),
            numberFormatId: elementAt(formats, index), baseField: base, baseItem: item,
        };
    });
}
