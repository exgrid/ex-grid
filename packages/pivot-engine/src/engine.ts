// The pivot engine (ADR-0060/0066): a Pivot Source answers a question with the Leaf Aggregates; the engine
// builds from them the row and column trees and every total, and lays them out into a Pivot Report. Pure,
// with no UI. The C# engine's PivotEngine.

import { expressionReads } from './aggregates/expression';
import type { Snapshot } from '@ex-grid/data';
import { PivotRefusals, type PivotAnswer } from './cube/answer';
import { groupedField, groupedMeta, metasUnder } from './fields/grouped-fields';
import { calculatedNamed, calculatedProblem, calculatedReads } from './layout/calculated-field';
import { foldedText } from './text/casing';
import { groupNamed, pivotFieldGroups, type PivotFieldGroup } from './layout/field-group';
import type { FieldItems } from './source/aggregation-pass';
import { buildCube, buildCubeSteps, cubeHoldsFields, cubeHoldsWindows, cubeParts, ItemRef, unfilledCube, type PivotCube } from './cube/cube';
import { defaultMaxLeaves, detailsHidingOf, pivotDetailsQuery, placedFields, queryForLayout, type PivotQuery } from './cube/query';
import { fieldMeta, fieldMetas, numberFormatProblem, type FieldMeta, type PivotField, type PivotRecordField } from './fields/pivot-field';
import { fromPublicKey, keyIdOf, toPublicKey, type PivotItemKey } from './items/item-key';
import { isPivotTimeline, pivotAggregations, pivotShowValuesAsList, type PivotArea } from './layout/pivot-enums';
import { baseProblem, createPivotFieldPlacement, placementOf, placementsIn, filtersCarried, takenBaseField, type PivotLayout } from './layout/pivot-layout';
import { defined, elementAt } from './must';
import { effectiveLayout, failingItems, itemFilteredPlacements, todayOf } from './report/effective-layout';
import { failingPaths, hasValueFilters, valueFilterQuestion, valueFilterSteps, withJudged } from './report/value-filter';
import { everyItem, noDataPlacements, withNoDataItems } from './report/no-data-items';
import { ItemLabels, ItemOrder, resolveOptions, type PivotOptions } from './report/labels';
import { buildReport, buildReportSteps, type PivotReport, type PivotReportRow } from './report/report';
import { presentRecords, presentSnapshot, RecordPivotSource, type PivotItemPage, type PresentSource } from './source/pivot-source';
import { Slicer, checkedSlicing, runWhole, type PivotSlicing } from './source/slicing';

/** One Item as Filter… lists it (ADR-0061): its key as a layout writes it, what it is painted as, and
 * whether the layout hides it now. */
export interface PivotItemInfo {
    /** The Item's key, as a layout writes it. */
    readonly key: PivotItemKey;
    /** What it is painted as. */
    readonly label: string;
    /** Whether the layout hides it now. */
    readonly isHidden: boolean;
}

const areaTitles: Readonly<Record<PivotArea, string>> = Object.freeze({ filters: 'Filters', columns: 'Columns', rows: 'Rows', values: 'Values' });
const directions: readonly string[] = ['ascending', 'descending'];
const axes: readonly string[] = ['columns', 'rows'];
const forms: readonly string[] = ['compact', 'outline', 'tabular'];

// Whether a declared field's Items are dates, not a part of one and not groups. The declaration is a field, or the meta
// that holds one.
function holdsDates(declared: PivotField | { readonly field: PivotField } | undefined, grouped: boolean): boolean {
    if (declared === undefined || grouped) return false;
    const field = 'field' in declared ? declared.field : declared;
    return field.type === 'date' && field.datePart === undefined;
}

/** Refuses by name a layout that names an undeclared field, stands a field in two of Filters, Rows and
 * Columns, orders by a Value Field it does not have, or carries a setting the engine does not know. */
export function validateLayout(layout: PivotLayout, declared: ReadonlyMap<string, PivotField | { readonly field: PivotField }>): void {
    const groups = pivotFieldGroups(layout.groups ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with no groups groups nothing
    for (const group of groups) {
        if (!declared.has(group.field)) {
            throw new Error(`The layout groups '${group.field}', and no Pivot Field of that name is declared (ADR-0783).`);
        }
        if (group.name !== group.field && declared.has(group.name)) {
            throw new Error(`The layout groups '${group.field}' as '${group.name}', which is the name of a Pivot Field; a group takes the name of its own field, or one no field has (ADR-0783).`);
        }
    }
    const calculated = layout.calculatedFields;
    checkCalculated(layout, groups, declared);
    const placeable = (field: string): boolean => declared.has(field) || groupNamed(groups, field) !== undefined;
    const standing = new Set<string>();
    for (const area of ['filters', 'columns', 'rows'] as const) {
        for (const placement of placementsIn(layout, area)) {
            if (!placeable(placement.field)) {
                if (calculatedNamed(calculated, placement.field) !== undefined) {
                    throw new Error(`The layout places the calculated field '${placement.field}' in ${areaTitles[area]}; one stands in Values only (ADR-0914).`);
                }
                throw new Error(`The layout places '${placement.field}' in ${areaTitles[area]}, and no Pivot Field of that name is declared (ADR-0060).`);
            }
            if (standing.has(placement.field)) {
                throw new Error(`The layout places '${placement.field}' twice among Filters, Rows and Columns; a field stands in one of them at most (ADR-0061).`);
            }
            standing.add(placement.field);
            const byValue = placement.sort.byValue;
            if (byValue !== undefined && (byValue < 0 || byValue >= layout.values.length)) {
                throw new Error(`'${placement.field}' is ordered by Value Field ${byValue}, and the layout has ${layout.values.length} (ADR-0060).`);
            }
            if (!directions.includes(placement.sort.direction)) {
                throw new Error(`'${placement.field}' has an unknown sort direction (${placement.sort.direction}).`);
            }
            if (placement.labelFilter !== undefined) {
                if (area === 'filters') {
                    throw new Error(`'${placement.field}' stands in Filters with a Label Filter; only a row or column field carries one (ADR-0641).`);
                }
            }
            if (layout.multipleFilters !== true && filtersCarried(placement) > 1) {
                throw new Error(`'${placement.field}' carries several filters, and the layout lets a field carry one at a time: say multipleFilters, or keep one (ADR-0641, ADR-0882).`);
            }
            if (placement.dateFilter !== undefined && !holdsDates(declared.get(placement.field), groupNamed(groups, placement.field) !== undefined)) {
                throw new Error(`'${placement.field}' carries a Date Filter, and its Items are not dates: a field of dates carries one, and not in groups (ADR-0882).`);
            }
            if (isPivotTimeline(placement.slicer) && !holdsDates(declared.get(placement.field), groupNamed(groups, placement.field) !== undefined)) {
                throw new Error(`'${placement.field}' carries a timeline, and its Items are not dates: a field of dates carries one, and not in groups (ADR-0883).`);
            }
            const valueFilter = placement.valueFilter;
            if (valueFilter !== undefined) {
                if (area === 'filters') {
                    throw new Error(`'${placement.field}' stands in Filters with a Value Filter; only a row or column field carries one (ADR-0641).`);
                }
                if (valueFilter.value >= layout.values.length) {
                    throw new Error(`'${placement.field}' is filtered by Value Field ${valueFilter.value}, and the layout has ${layout.values.length} (ADR-0641).`);
                }
            }
        }
    }
    for (const value of layout.values) {
        if (!declared.has(value.field) && groupNamed(groups, value.field) !== undefined) {
            throw new Error(`The layout places '${value.field}' in Values, and it is a group of a field; a Value Field summarises a field of the source (ADR-0783).`);
        }
        const formula = calculatedNamed(calculated, value.field) !== undefined;
        if (formula && (value.aggregation !== 'sum' || value.customAggregation !== undefined)) {
            throw new Error(`The Value Field of the calculated field '${value.field}' is summarised by ${value.customAggregation?.name ?? value.aggregation}; a calculated field is summarised by sum alone (ADR-0914).`);
        }
        if (!formula && !declared.has(value.field)) {
            throw new Error(`The layout places '${value.field}' in Values, and no Pivot Field of that name is declared (ADR-0060).`);
        }
        if (!pivotAggregations.includes(value.aggregation)) {
            throw new Error(`The Value Field of '${value.field}' has an unknown Aggregation (${value.aggregation}).`);
        }
        for (const { field } of value.customAggregation === undefined ? [] : expressionReads(value.customAggregation.expression, value.field)) {
            if (!declared.has(field)) {
                throw new Error(`The Custom Aggregation '${value.customAggregation?.name}' of '${value.field}' reads '${field}', and no Pivot Field of that name is declared (ADR-0888).`);
            }
        }
        if (!pivotShowValuesAsList.includes(value.showValuesAs)) {
            throw new Error(`The Value Field of '${value.field}' has an unknown Show Values As (${value.showValuesAs}).`);
        }
        const base = baseProblem(value);
        if (base !== undefined) throw new Error(base);
        const baseField = takenBaseField(value);
        if (baseField !== undefined && !placeable(baseField)) {
            throw new Error(`The Value Field of '${value.field}' names the Base Field '${baseField}', and no Pivot Field of that name is declared (ADR-0060).`);
        }
        const format = value.numberFormat;
        const problem = format === undefined ? undefined : numberFormatProblem(format);
        if (problem !== undefined) {
            throw new Error(`The Value Field of '${value.field}' has the number format '${format}', which ${problem} (ADR-0060).`);
        }
    }
    if (!axes.includes(layout.valuesAxis)) throw new Error(`Unknown ValuesAxis (${layout.valuesAxis}).`);
    if (layout.valuesPosition !== undefined && (!Number.isInteger(layout.valuesPosition) || layout.valuesPosition < 0)) {
        throw new Error(`Σ Values stands after a whole number of fields from 0, not ${layout.valuesPosition} (ADR-0782).`);
    }
    if (!forms.includes(layout.form)) throw new Error(`Unknown report form (${layout.form}).`);
}

// The calculated fields of a layout (ADR-0914): each named as no field is, and reading fields that are declared, no ring
// among them.
function checkCalculated(layout: PivotLayout, groups: readonly PivotFieldGroup[], declared: ReadonlyMap<string, PivotField | { readonly field: PivotField }>): void {
    const { calculatedFields } = layout;
    if (calculatedFields === undefined) return;
    const taken = new Set([...declared.entries()].flatMap(([name, field]) => [name, ('field' in field ? field.field : field).caption]).concat(groups.map(group => group.name)).map(foldedText));
    for (const { name } of calculatedFields) {
        if (taken.has(foldedText(name))) throw new Error(`The calculated field '${name}' has the name of a Pivot Field, its caption or its group (ADR-0914).`);
        const problem = calculatedProblem(calculatedFields, name);
        if (problem !== undefined) throw new Error(problem);
        const unknown = calculatedReads(calculatedFields, name).find(field => !declared.has(field));
        if (unknown !== undefined) throw new Error(`The calculated field '${name}' reads '${unknown}', and no Pivot Field of that name is declared (ADR-0914).`);
    }
}

/**
 * The cube of a layout over records in memory, on the calling thread: the bundled source answers the
 * layout's question with no cap on leaves, and the cube is built from its leaves. Refuses by name what
 * {@link validateLayout} refuses, and a field list that declares a name twice.
 */
export function aggregatePivot<TRecord>(records: readonly TRecord[], fields: readonly PivotRecordField<TRecord>[], layout: PivotLayout): PivotCube {
    return aggregatePresent(presentRecords(records, fields), layout);
}

function aggregatePresent(source: PresentSource, layout: PivotLayout): PivotCube {
    const meta = fieldMetas(source.fields);
    validateLayout(layout, meta);
    const query = queryForLayout(layout, Number.MAX_SAFE_INTEGER);
    const answer = source.aggregateNow(query);
    if (answer.refusal !== undefined) throw new Error(answer.refusal.message);
    return buildCube(query, answer, meta, (field, groups) => groupItemsOf(source, field, groups));
}

/**
 * The cube of a Pivot Source's answer (ADR-0066): the row and column trees its leaves form, and every
 * subtotal and grand total merged from the leaves' parts — each total from its records, never from the
 * totals below it (ADR-0060). Refuses by name an answer to another question, a refusal, and a field
 * neither declared nor named by the question.
 */
export function pivotCube(query: PivotQuery, answer: PivotAnswer, fields: readonly PivotField[]): PivotCube {
    return buildCube(query, answer, fieldMetas(fields));
}

/**
 * {@link pivotCube} in slices (PV-40): the same steps over the answer's leaves and cells, a piece at a time,
 * yielding between slices as `slicing` paces them, so that a large answer's cube leaves the page painting. It
 * gives the cube {@link pivotCube} gives, and rejects with what it throws. Once `signal` is aborted, it stops at
 * the next slice and rejects with the signal's reason. A call begins a slice of its own, and its last slice ends
 * without a yield, as a source's question does: a caller that asks, makes the cube and lays out the report one
 * after another yields between them where the page must paint.
 */
export async function pivotCubeAsync(query: PivotQuery, answer: PivotAnswer, fields: readonly PivotField[],
    slicing?: PivotSlicing, signal?: AbortSignal): Promise<PivotCube> {
    const slicer = new Slicer(checkedSlicing(slicing), signal);
    return slicer.run(buildCubeSteps(query, answer, fieldMetas(fields)));
}

/**
 * Lays a cube out under a layout (ADR-0060): the rows, the label columns, the value columns and their
 * Header Group spans. Cheap — nothing is asked of the source. Refuses a layout the cube does not hold.
 */
export function pivotReport(cube: PivotCube, layout: PivotLayout, options?: PivotOptions): PivotReport {
    checkCubeHolds(cube, layout);
    return buildReport(runWhole(laidOutCube(cube, layout)), layout, resolveOptions(options));
}

/**
 * {@link pivotReport} in slices (PV-40): each tree walked a node at a time and thousands of siblings ordered
 * a piece at a time, yielding between slices as `slicing` paces them. It gives the report {@link pivotReport}
 * gives, and rejects with what it throws, an Order Key that fails included. Once `signal` is aborted, it stops at
 * the next slice and rejects with the signal's reason.
 */
export async function pivotReportAsync(cube: PivotCube, layout: PivotLayout, options?: PivotOptions,
    slicing?: PivotSlicing, signal?: AbortSignal): Promise<PivotReport> {
    const slicer = new Slicer(checkedSlicing(slicing), signal);
    checkCubeHolds(cube, layout);
    return slicer.run(buildReportSteps(await slicer.run(laidOutCube(cube, layout)), layout, resolveOptions(options)));
}

// The cube a layout is laid out from: with every Item of each field that shows those with no data (ADR-0885), which a cube
// made from records reads from them.
function* laidOutCube(cube: PivotCube, layout: PivotLayout): Generator<void, PivotCube> {
    const base = unfilledCube(cube);
    const shown = noDataPlacements(layout);
    if (shown.length === 0) return base;
    const { allItems, meta } = cubeParts(base);
    if (allItems === undefined) {
        throw new Error("The layout shows Items with no data, and this cube was built from a Pivot Source's answer, which carries only the Items its leaves "
            + 'have; a report source (LocalPivotReportSource) asks for the others (ADR-0885).');
    }
    const items = new Map(shown.map(({ field }) => {
        const { keys, wholeNumbers } = allItems(field, layout.groups);
        return [field, everyItemOf(field, keys.map(toPublicKey), wholeNumbers, layout, meta)] as const;
    }));
    const filled = yield* withNoDataItems(base, layout, items, defaultMaxLeaves);
    if (filled === undefined) throw new Error(PivotRefusals.tooManyLeaves(defaultMaxLeaves).message);
    return filled;
}

function everyItemOf(field: string, keys: readonly PivotItemKey[], wholeNumbers: boolean, layout: PivotLayout, metas: ReadonlyMap<string, FieldMeta>): readonly PivotItemKey[] {
    const meta = defined(metasUnder(metas, layout.groups, new Set(wholeNumbers ? [field] : [])).get(field), `the field '${field}' has its meta`);
    const every = everyItem(meta, keys, defaultMaxLeaves);
    if (every === undefined) throw new Error(PivotRefusals.tooManyLeaves(defaultMaxLeaves).message);
    return every;
}

/** Refuses a layout the cube cannot lay out: one {@link validateLayout} refuses, or one it was not aggregated
 * for. */
export function checkCubeHolds(cube: PivotCube, layout: PivotLayout): void {
    validateLayout(layout, cubeParts(cube).meta);
    if (cubeHoldsFields(cube, layout) && !cubeHoldsWindows(cube, layout)) {
        throw new Error('The cube holds Sibling Windows cut by the orders and collapse its question asked, and this layout orders or '
            + 'collapses its windowed fields otherwise; ask the source again with levelQueryForLayout before laying it out (ADR-0370 section 3).');
    }
    if (!cube.holds(layout) && cubeHoldsFields(cube, layout)) {
        throw new Error('The cube was made from Level Aggregates of the groups its question showed, and this layout shows groups '
            + 'below them it does not hold; ask the source again with levelQueryForLayout before laying it out (ADR-0370 section 3).');
    }
    if (!cube.holds(layout)) {
        throw new Error('The cube was aggregated under other placed fields, Hidden Items or Value Fields than this layout '
            + 'has, or without the parts one of its Aggregations reads; ask again (aggregatePivot, or the '
            + 'source with queryForLayout) before laying it out (ADR-0060/0066).');
    }
}

/** Aggregates and lays out in one step: {@link aggregatePivot} then {@link pivotReport}. */
export function computePivot<TRecord>(records: readonly TRecord[], fields: readonly PivotRecordField<TRecord>[], layout: PivotLayout,
    options?: PivotOptions): PivotReport {
    return computePresent(presentRecords(records, fields), layout, options);
}

/** The whole report of a layout over a Snapshot, one field per column, on the calling thread: what {@link computePivot}
 * computes over records, for a caller that says a report's figures rather than paints them. */
export function computeSnapshotPivot(snapshot: Snapshot, layout: PivotLayout, options?: PivotOptions): PivotReport {
    return computePresent(presentSnapshot(snapshot), layout, options);
}

function computePresent(source: PresentSource, layout: PivotLayout, options: PivotOptions | undefined): PivotReport {
    if (itemFilteredPlacements(layout).length === 0 && !hasValueFilters(layout)) return pivotReport(aggregatePresent(source, layout), layout, options);
    const effective = judgedLayout(source, layout, options);
    return pivotReport(aggregatePresent(source, effective), effective, options);
}

// A layout with filters as its effective layout (ADR-0641): the Items that fail each Label or Date Filter, judged over all
// the data under the options' locale and day, are its Hidden Items; then each Value Filter's, outermost first, from a cube
// of its own over what the filters before it left.
function judgedLayout(source: PresentSource, layout: PivotLayout, options: PivotOptions | undefined): PivotLayout {
    const meta = fieldMetas(source.fields);
    validateLayout(layout, meta);
    const resolved = resolveOptions(options);
    const today = todayOf(resolved);
    const hidden = new Map(itemFilteredPlacements(layout).map(placement => {
        const { keys, wholeNumbers } = groupItemsOf(source, placement.field, layout.groups);
        const ofField = metasUnder(meta, layout.groups, new Set(wholeNumbers ? [placement.field] : [])).get(placement.field);
        if (ofField === undefined) throw new Error(`The layout filters '${placement.field}', which is not declared.`);
        const items = keys.map(toPublicKey);
        // The Items with no data are judged with the rest: a filter that leaves out Q3 leaves it out with or without records.
        const judged = placement.showItemsWithNoData === true ? everyItemOf(placement.field, items, wholeNumbers, layout, meta) : items;
        return [placement.field, failingItems(placement, judged, ofField, resolved, today)] as const;
    }));
    let effective = effectiveLayout(layout, hidden);
    for (const step of valueFilterSteps(effective)) {
        const question = valueFilterQuestion(effective, step, defaultMaxLeaves);
        effective = withJudged(effective, step, failingPaths(effective, step, aggregatePresent(source, question.layout)));
    }
    return effective;
}

/**
 * The rows of a Snapshot a pivot under `layout` shows, by position, ascending (ADR-0884): those no Hidden Item leaves out and
 * every Label, Date and Value Filter lets through, as a report over the Snapshot judges them under `options`' locale and
 * day. Every row where the layout hides nothing. What a host narrows another view of the same data by, or a server answers
 * a dashboard's question with. Refuses by name a layout {@link validateLayout} refuses over the Snapshot's columns.
 */
export function rowsShown(snapshot: Snapshot, layout: PivotLayout, options?: PivotOptions): readonly number[] {
    const source = presentSnapshot(snapshot);
    const effective = judgedLayout(source, layout, options);
    return source.rowsNow(pivotDetailsQuery({ sourceVersion: '', ...detailsHidingOf(queryForLayout(effective)) }));
}

/**
 * Every Item of a placed field over all the records, in the field's order — what Filter… lists (ADR-0061)
 * — each with its label and whether it is hidden now. For a cube built by {@link aggregatePivot}; a cube
 * built from a source's answer asks the source for a page and lays it out with {@link itemsOfPage}.
 */
export function itemsOfCube(cube: PivotCube, layout: PivotLayout, field: string, options?: PivotOptions): readonly PivotItemInfo[] {
    if (placementOf(layout, field) === undefined && !placedFields(cube.query).some(f => f.field === field)) {
        throw new TypeError(`'${field}' stands in none of Filters, Rows and Columns of the layout.`);
    }
    const allItems = cubeParts(cube).allItems;
    if (allItems === undefined) {
        throw new Error("This cube was built from a Pivot Source's answer, which carries only the Items its leaves have; ask the "
            + "source for the field's Items (PivotSource.items) under the cube's Source Version (ADR-0066).");
    }
    const { keys, wholeNumbers } = allItems(field, layout.groups);
    const meta = defined(metasUnder(cubeParts(cube).meta, layout.groups, new Set(wholeNumbers ? [field] : [])).get(field), `the field '${field}' has its meta`);
    return itemInfos(keys.map(key => new ItemRef(key, toPublicKey(key))), meta, layout, field, options);
}

/**
 * A page of a field's Items as Filter… and the report filter band list them (ADR-0061): in the field's
 * order under the layout — its declared Items first, then by kind and label under the report's locale,
 * descending when the field is — each with its label and whether the layout hides it now. A field the layout
 * groups is given as the source has it, or as {@link pivotFieldsUnder} lists it (ADR-0783).
 */
export function itemsOfPage(page: PivotItemPage, layout: PivotLayout, field: PivotField, options?: PivotOptions): readonly PivotItemInfo[] {
    const group = field.group ?? groupNamed(layout.groups, field.name);
    const meta = group === undefined ? fieldMeta(field) : groupedMeta(field.group === undefined ? groupedField(field, group) : field, group, page.wholeNumbers);
    return itemInfos(page.items.map(key => ItemRef.of(key)), meta, layout, field.name, options);
}

// Every Item of a field a layout places, in its groups where it has any. One whose values are in none is refused by name.
function groupItemsOf(source: PresentSource, field: string, groups: readonly PivotFieldGroup[] | undefined): FieldItems {
    const items = source.itemsNow(field, groupNamed(groups, field));
    if (items.refusal !== undefined) throw new Error(items.refusal.message);
    return items;
}

function itemInfos(items: readonly ItemRef[], meta: FieldMeta, layout: PivotLayout, field: string, options: PivotOptions | undefined): readonly PivotItemInfo[] {
    const at = placementOf(layout, field);
    const placement = at === undefined ? createPivotFieldPlacement(field) : elementAt(placementsIn(layout, at.area), at.index);
    const resolved = resolveOptions(options);
    const labels = new ItemLabels(resolved);
    const hidden = new Set(placement.hiddenItems.map(key => keyIdOf(fromPublicKey(key))));
    const order = new ItemOrder(meta, labels, resolved.culture, placement.sort.direction === 'descending' && placement.sort.byValue === undefined);
    for (const item of items) order.prepare(item);
    return Object.freeze(items.toSorted((x, y) => order.compare(x, y)).map(item => Object.freeze({
        key: item.publicKey, label: labels.of(item, meta), isHidden: hidden.has(keyIdOf(item.key)),
    })));
}

/**
 * The records behind one cell of a report — Show Details (ADR-0063) — in their order: those no Hidden Item
 * leaves out, carrying the row's Items and the column's. A label cell is value column −1, and is every
 * record of its row.
 */
export function recordsBehind<TRecord>(records: readonly TRecord[], fields: readonly PivotRecordField<TRecord>[], report: PivotReport,
    row: PivotReportRow, valueColumn: number): readonly TRecord[] {
    return new RecordPivotSource(records, fields).recordsBehind(report.detailsQuery(row, valueColumn));
}
