// The Pivot Layout's serialised form (ADR-0059): versioned JSON a Consumer stores as View State and reads
// back as the same layout, the C# engine's PivotLayoutJson member for member. A document of a version this
// reader does not know is refused rather than half-read, and so is a member of the wrong type or an
// unknown name; a member left out takes its default.

import { pivotCustomAggregation, type PivotCustomAggregation, type PivotExpression } from '../aggregates/expression';
import { PivotFormatError, PivotVersionError } from '../errors';
import { pivotConditionalFormat, type PivotConditionalFormat, type PivotConditionalFormatInput } from './conditional-format';
import { isObject, JsonNumber, member, readJson, type Json, type JsonObject } from '../json/json-text';
import { pivotItemKey, type PivotItemKey } from '../items/item-key';
import { messageOf } from '../must';
import { pivotCalculatedFields, saysCalculated, type PivotCalculatedField } from './calculated-field';
import { pivotFieldGroups } from './field-group';
import { fieldGroupJson, readFieldGroup } from './field-group-json';
import {
    pivotAggregations, pivotDateComparisons, pivotItemKinds, pivotLabelComparisons, pivotSlicers, pivotShowValuesAsList, pivotTopBases, pivotValueComparisons, type PivotAggregation,
    type PivotItemKind, type PivotShowValuesAs,
} from './pivot-enums';
import {
    baseProblem, createPivotFieldPlacement, createPivotLayout, createPivotValueField, pivotDateFilter, pivotLabelFilter, pivotSort, pivotValueFilter,
    type PivotBaseItem, type PivotFieldPlacement, type PivotDateFilter, type PivotLabelFilter, type PivotLayout, type PivotValueField, type PivotValueFilter,
} from './pivot-layout';

/** The version this writer writes for a layout that says nothing a later version added, which every reader reads. */
export const pivotLayoutJsonVersion = 1;

/** The newest version this reader reads, and the one this writer writes for a layout with a calculated field (ADR-0914): a
 * reader of an earlier version refuses it, where it would otherwise look for a field no source has. */
export const pivotLayoutJsonNewestVersion = 9;

// Conditional Formats (ADR-0913): a reader of an earlier version would show every figure alike.
const conditionalFormatsVersion = 8;

// A Custom Aggregation (ADR-0888): a reader of an earlier version would show the sum.
const customAggregationVersion = 7;

// A layout that shows Items with no data, or says what an empty cell shows (ADR-0885): a reader of an earlier version would
// leave rows out.
const emptyCellsVersion = 6;

// A Date Filter, or a layout that lets a field carry several filters (ADR-0882): a reader of an earlier version would show
// the report unfiltered.
const dateFiltersVersion = 5;

// A layout that groups a field (ADR-0783): a reader of an earlier version would show every number or date by itself.
const groupsVersion = 4;

// A slicer has no version of its own (ADR-0881): a reader that knows none shows the same figures, under the same filter.

// A layout that places Σ Values (ADR-0782): a reader of an earlier version would show it innermost.
const valuesPositionVersion = 3;

// A Label or Value Filter's version (ADR-0641): a reader of version 1 refuses it, where it would otherwise show the
// report unfiltered.
const filtersVersion = 2;

function versionOf(layout: PivotLayout): number {
    if (saysCalculated(layout)) return pivotLayoutJsonNewestVersion;
    if (layout.values.some(value => value.conditionalFormats !== undefined)) return conditionalFormatsVersion;
    if (layout.values.some(value => value.customAggregation !== undefined)) return customAggregationVersion;
    if (layout.emptyCells !== undefined || [...layout.filters, ...layout.rows, ...layout.columns].some(placement => placement.showItemsWithNoData === true)) {
        return emptyCellsVersion;
    }
    if (layout.multipleFilters === true || [...layout.filters, ...layout.rows, ...layout.columns].some(placement => placement.dateFilter !== undefined)) {
        return dateFiltersVersion;
    }
    if (layout.groups !== undefined) return groupsVersion;
    if (layout.valuesPosition !== undefined) return valuesPositionVersion;
    return [...layout.filters, ...layout.rows, ...layout.columns].some(placement => placement.labelFilter !== undefined || placement.valueFilter !== undefined)
        ? filtersVersion : pivotLayoutJsonVersion;
}

/** The layout as JSON, its members in the C# writer's order. */
export function writePivotLayoutJson(layout: PivotLayout): string {
    return JSON.stringify({
        version: versionOf(layout),
        form: layout.form,
        valuesAxis: layout.valuesAxis,
        ...(layout.valuesPosition === undefined ? {} : { valuesPosition: layout.valuesPosition }),
        subtotalsAtTop: layout.subtotalsAtTop,
        grandTotalRow: layout.grandTotalRow,
        grandTotalColumn: layout.grandTotalColumn,
        repeatItemLabels: layout.repeatItemLabels,
        ...(layout.multipleFilters === true ? { multipleFilters: true } : {}),
        ...(layout.emptyCells === undefined ? {} : { emptyCells: layout.emptyCells }),
        ...(layout.groups === undefined ? {} : { groups: layout.groups.map(group => JSON.parse(fieldGroupJson(group)) as unknown) }),
        ...(layout.calculatedFields === undefined ? {} : { calculatedFields: layout.calculatedFields.map(({ name, formula }) => ({ name, formula })) }),
        filters: layout.filters.map(placementJson),
        rows: layout.rows.map(placementJson),
        columns: layout.columns.map(placementJson),
        values: layout.values.map(valueJson),
    });
}

function placementJson(placement: PivotFieldPlacement): Record<string, unknown> {
    const json: Record<string, unknown> = { field: placement.field };
    if (placement.sort.direction !== 'ascending' || placement.sort.byValue !== undefined) {
        const sort: Record<string, unknown> = { direction: placement.sort.direction };
        if (placement.sort.byValue !== undefined) sort['byValue'] = placement.sort.byValue;
        json['sort'] = sort;
    }
    if (!placement.subtotals) json['subtotals'] = false;
    if (placement.collapsed) json['collapsed'] = true;
    if (placement.hiddenItems.length > 0) json['hiddenItems'] = placement.hiddenItems.map(keyJson);
    if (placement.toggledItems.length > 0) json['toggledItems'] = placement.toggledItems.map(keyJson);
    const label = placement.labelFilter;
    if (label !== undefined) {
        json['labelFilter'] = label.value2 === undefined
            ? { comparison: label.comparison, value: label.value }
            : { comparison: label.comparison, value: label.value, value2: label.value2 };
    }
    const filter = placement.valueFilter;
    if (filter !== undefined) {
        const value: Record<string, unknown> = { value: filter.value, comparison: filter.comparison, operand: filter.operand };
        if (filter.operand2 !== undefined) value['operand2'] = filter.operand2;
        if (filter.basis !== undefined) value['basis'] = filter.basis;
        json['valueFilter'] = value;
    }
    const date = placement.dateFilter;
    if (date !== undefined) {
        json['dateFilter'] = {
            comparison: date.comparison,
            ...(date.value === undefined ? {} : { value: date.value }),
            ...(date.value2 === undefined ? {} : { value2: date.value2 }),
        };
    }
    if (placement.slicer !== undefined) json['slicer'] = placement.slicer;
    if (placement.showItemsWithNoData === true) json['showItemsWithNoData'] = true;
    return json;
}

function keyJson(key: PivotItemKey): Record<string, unknown> {
    return key.value === undefined ? { kind: key.kind } : { kind: key.kind, value: key.value };
}

function valueJson(value: PivotValueField): Record<string, unknown> {
    // The Aggregation is not read beside a Custom Aggregation, and is not written as though it were (ADR-0888).
    const custom = value.customAggregation;
    const json: Record<string, unknown> = custom === undefined
        ? { field: value.field, aggregation: value.aggregation }
        : { field: value.field, customAggregation: { name: custom.name, expression: custom.expression } };
    if (value.caption !== undefined) json['caption'] = value.caption;
    if (value.showValuesAs !== 'noCalculation') json['showValuesAs'] = value.showValuesAs;
    if (value.baseField !== undefined) json['baseField'] = value.baseField;
    if (value.baseItem !== undefined) json['baseItem'] = typeof value.baseItem === 'object' ? keyJson(value.baseItem) : value.baseItem;
    if (value.numberFormat !== undefined) json['numberFormat'] = value.numberFormat;
    if (value.conditionalFormats !== undefined) json['conditionalFormats'] = value.conditionalFormats;
    return json;
}

/**
 * A layout read back from {@link writePivotLayoutJson}'s JSON. Refuses by name, with a PivotFormatError, a
 * document that is not an object, an unknown name for a form, an axis, an Aggregation, a Show Values As, a
 * sort direction or an Item kind, and a member of the wrong type; and with a PivotVersionError a document of
 * another version.
 */
export function readPivotLayoutJson(json: string): PivotLayout {
    try {
        JSON.parse(json);
    } catch (error) {
        throw new PivotFormatError('A Pivot Layout is JSON.', { cause: error });
    }
    const parsed = readJson(json);
    if (!isObject(parsed)) throw new PivotFormatError('A Pivot Layout is a JSON object.');
    const version = member(parsed, 'version');
    if (!(version instanceof JsonNumber)) throw new PivotFormatError('A Pivot Layout names its version.');
    const read = version.int32;
    if (read === undefined || read < pivotLayoutJsonVersion || read > pivotLayoutJsonNewestVersion) {
        throw new PivotVersionError(`A Pivot Layout of version ${version.raw} cannot be read; this reader reads versions ${pivotLayoutJsonVersion} to ${pivotLayoutJsonNewestVersion}.`);
    }
    if (read === pivotLayoutJsonVersion && [...array(parsed, 'filters'), ...array(parsed, 'rows'), ...array(parsed, 'columns')].some(p => member(p, 'labelFilter') !== undefined)) {
        throw new PivotFormatError("A Pivot Layout of version 1 has no 'labelFilter'.");
    }
    if (read === pivotLayoutJsonVersion && [...array(parsed, 'filters'), ...array(parsed, 'rows'), ...array(parsed, 'columns')].some(p => member(p, 'valueFilter') !== undefined)) {
        throw new PivotFormatError("A Pivot Layout of version 1 has no 'valueFilter'.");
    }
    if (read < dateFiltersVersion && [...array(parsed, 'filters'), ...array(parsed, 'rows'), ...array(parsed, 'columns')].some(p => member(p, 'dateFilter') !== undefined)) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'dateFilter'.`);
    }
    if (read < dateFiltersVersion && member(parsed, 'multipleFilters') !== undefined) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'multipleFilters'.`);
    }
    if (read < emptyCellsVersion && member(parsed, 'emptyCells') !== undefined) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'emptyCells'.`);
    }
    if (read < emptyCellsVersion && [...array(parsed, 'filters'), ...array(parsed, 'rows'), ...array(parsed, 'columns')].some(p => member(p, 'showItemsWithNoData') !== undefined)) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'showItemsWithNoData'.`);
    }
    if (read < customAggregationVersion && array(parsed, 'values').some(value => member(value, 'customAggregation') !== undefined)) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'customAggregation'.`);
    }
    if (read < conditionalFormatsVersion && array(parsed, 'values').some(value => member(value, 'conditionalFormats') !== undefined)) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'conditionalFormats'.`);
    }
    const calculatedFields = readCalculatedFields(parsed);
    if (read < pivotLayoutJsonNewestVersion && member(parsed, 'calculatedFields') !== undefined) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'calculatedFields'.`);
    }
    const emptyCells = optionalString(parsed, 'emptyCells');
    if (emptyCells !== undefined && /[\r\n\t]/u.test(emptyCells)) throw new PivotFormatError("'emptyCells' is one line of text, without a tab.");
    const multipleFilters = boolean(parsed, 'multipleFilters', false);
    const position = member(parsed, 'valuesPosition');
    const valuesPosition = position instanceof JsonNumber ? position.int32 : undefined;
    if (position !== undefined) {
        if (read < valuesPositionVersion) throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'valuesPosition'.`);
        if (valuesPosition === undefined || valuesPosition < 0) throw new PivotFormatError("'valuesPosition' is a whole number from 0.");
    }
    const groups = entries(parsed, 'groups').map(readFieldGroup);
    if (groups.length > 0 && read < groupsVersion) throw new PivotFormatError(`A Pivot Layout of version ${read} has no 'groups'.`);
    try {
        pivotFieldGroups(groups);
    } catch (error) {
        throw new PivotFormatError(`A Pivot Layout's 'groups' cannot be: ${messageOf(error)}`, { cause: error });
    }
    const layout = createPivotLayout({
        groups,
        form: parse(parsed, 'form', 'form', ['compact', 'outline', 'tabular'], 'compact'),
        valuesAxis: parse(parsed, 'valuesAxis', 'valuesAxis', ['columns', 'rows'], 'columns'),
        ...(valuesPosition === undefined ? {} : { valuesPosition }),
        subtotalsAtTop: boolean(parsed, 'subtotalsAtTop', true),
        grandTotalRow: boolean(parsed, 'grandTotalRow', true),
        grandTotalColumn: boolean(parsed, 'grandTotalColumn', true),
        repeatItemLabels: boolean(parsed, 'repeatItemLabels', false),
        multipleFilters,
        ...(emptyCells === undefined ? {} : { emptyCells }),
        filters: readPlacements(parsed, 'filters', multipleFilters),
        rows: readPlacements(parsed, 'rows', multipleFilters),
        columns: readPlacements(parsed, 'columns', multipleFilters),
        values: array(parsed, 'values').map(readValue),
        calculatedFields,
    });
    if (read < pivotLayoutJsonNewestVersion && saysCalculated(layout)) {
        throw new PivotFormatError(`A Pivot Layout of version ${read} has a 'customAggregation' whose operations came with version ${pivotLayoutJsonNewestVersion}.`);
    }
    return layout;
}

// The calculated fields (ADR-0914): one whose formula cannot be read whole is refused, and says why.
function readCalculatedFields(root: JsonObject): readonly PivotCalculatedField[] {
    const fields = array(root, 'calculatedFields').map(element => ({ name: string(element, 'name'), formula: string(element, 'formula') }));
    try {
        return pivotCalculatedFields(fields);
    } catch (error) {
        throw new PivotFormatError(`'calculatedFields' cannot be: ${messageOf(error)}`, { cause: error });
    }
}

function readPlacements(root: JsonObject, name: string, several: boolean): PivotFieldPlacement[] {
    return array(root, name).map(element => {
        const sortJson = member(element, 'sort');
        let sort = pivotSort('ascending');
        if (sortJson !== undefined) {
            if (!isObject(sortJson)) throw new PivotFormatError("'sort' is an object.");
            const direction = parse(sortJson, 'direction', 'direction', ['ascending', 'descending'], 'ascending');
            const byValue = member(sortJson, 'byValue');
            const index = byValue instanceof JsonNumber ? byValue.int32 : undefined;
            if (byValue !== undefined && index === undefined) throw new PivotFormatError("'byValue' is an integer.");
            sort = pivotSort(direction, index);
        }
        const labelJson = member(element, 'labelFilter');
        let labelFilter: PivotLabelFilter | undefined;
        if (labelJson !== undefined) {
            if (!isObject(labelJson)) throw new PivotFormatError("'labelFilter' is an object.");
            const comparison = string(labelJson, 'comparison');
            const known = pivotLabelComparisons.find(candidate => candidate === comparison);
            if (known === undefined) throw new PivotFormatError(`'${comparison}' is not a comparison this reader knows.`);
            const value = string(labelJson, 'value');
            const two = known === 'between' || known === 'notBetween';
            const value2 = optionalString(labelJson, 'value2');
            if (two !== (value2 !== undefined)) throw new PivotFormatError(`A 'labelFilter' that is ${known} has ${two ? 'two operands' : 'one operand'}.`);
            labelFilter = pivotLabelFilter(known, value, value2);
        }
        const valueFilter = readValueFilter(element);
        const hiddenItems = readKeys(element, 'hiddenItems');
        const slicerName = optionalString(element, 'slicer');
        const slicer = pivotSlicers.find(candidate => candidate === slicerName);
        if (slicerName !== undefined && slicer === undefined) throw new PivotFormatError(`'${slicerName}' is not a slicer this reader knows.`);
        const dateFilter = readDateFilter(element);
        if (!several && dateFilter !== undefined && (labelFilter !== undefined || valueFilter !== undefined || hiddenItems.length > 0)) {
            throw new PivotFormatError("A field with a 'dateFilter' has no other filter, unless the layout says 'multipleFilters'.");
        }
        if (!several && labelFilter !== undefined && hiddenItems.length > 0) {
            throw new PivotFormatError("A field has 'hiddenItems' or a 'labelFilter', not both.");
        }
        if (!several && valueFilter !== undefined && (labelFilter !== undefined || hiddenItems.length > 0)) {
            throw new PivotFormatError("A field with a 'valueFilter' has no 'hiddenItems' and no 'labelFilter'.");
        }
        return createPivotFieldPlacement({
            field: string(element, 'field'),
            sort,
            subtotals: boolean(element, 'subtotals', true),
            collapsed: boolean(element, 'collapsed', false),
            hiddenItems,
            toggledItems: readKeys(element, 'toggledItems'),
            ...(labelFilter === undefined ? {} : { labelFilter }),
            ...(valueFilter === undefined ? {} : { valueFilter }),
            ...(dateFilter === undefined ? {} : { dateFilter }),
            ...(slicer === undefined ? {} : { slicer }),
            showItemsWithNoData: boolean(element, 'showItemsWithNoData', false),
        });
    });
}

function readDateFilter(element: JsonObject): PivotDateFilter | undefined {
    const json = member(element, 'dateFilter');
    if (json === undefined) return undefined;
    if (!isObject(json)) throw new PivotFormatError("'dateFilter' is an object.");
    const comparison = string(json, 'comparison');
    const known = pivotDateComparisons.find(candidate => candidate === comparison);
    if (known === undefined) throw new PivotFormatError(`'${comparison}' is not a comparison this reader knows.`);
    try {
        return pivotDateFilter(known, optionalString(json, 'value'), optionalString(json, 'value2'));
    } catch (error) {
        throw new PivotFormatError(`A 'dateFilter' that cannot be: ${messageOf(error)}`, { cause: error });
    }
}

function readValueFilter(element: JsonObject): PivotValueFilter | undefined {
    const json = member(element, 'valueFilter');
    if (json === undefined) return undefined;
    if (!isObject(json)) throw new PivotFormatError("'valueFilter' is an object.");
    const index = member(json, 'value');
    const value = index instanceof JsonNumber ? index.int32 : undefined;
    if (value === undefined) throw new PivotFormatError("A 'valueFilter' names its Value Field by an integer 'value'.");
    const comparison = string(json, 'comparison');
    const known = pivotValueComparisons.find(candidate => candidate === comparison);
    if (known === undefined) throw new PivotFormatError(`'${comparison}' is not a comparison this reader knows.`);
    const number = (name: string): number | undefined => {
        const given = member(json, name);
        if (given === undefined) return undefined;
        if (!(given instanceof JsonNumber)) throw new PivotFormatError(`A 'valueFilter's '${name}' is a number.`);
        return Number(given.raw);
    };
    const operand = number('operand');
    if (operand === undefined) throw new PivotFormatError("A 'valueFilter' has an 'operand'.");
    const operand2 = number('operand2');
    const basisJson = member(json, 'basis');
    let basis;
    if (basisJson !== undefined) {
        const named = string(json, 'basis');
        basis = pivotTopBases.find(candidate => candidate === named);
        if (basis === undefined) throw new PivotFormatError(`'${named}' is not a Top 10 basis this reader knows.`);
    }
    try {
        return pivotValueFilter({ value, comparison: known, operand, ...(operand2 === undefined ? {} : { operand2 }), ...(basis === undefined ? {} : { basis }) });
    } catch (error) {
        throw new PivotFormatError(`A 'valueFilter' that cannot be: ${messageOf(error)}`, { cause: error });
    }
}

function readKeys(element: JsonObject, name: string): PivotItemKey[] {
    return array(element, name).map(readKey);
}

function readKey(key: JsonObject): PivotItemKey {
    const kind: PivotItemKind = parse(key, 'kind', 'kind', pivotItemKinds, 'blank');
    const value = member(key, 'value');
    if (value !== undefined && typeof value !== 'string') throw new PivotFormatError("An Item's 'value' is a string.");
    return pivotItemKey(kind, value);
}

// A Base Item (ADR-0780): `previous`, `next`, or an Item's key as `hiddenItems` writes one.
function readBaseItem(element: JsonObject): PivotBaseItem | undefined {
    const value = member(element, 'baseItem');
    if (value === undefined) return undefined;
    if (value === 'previous' || value === 'next') return value;
    if (!isObject(value)) throw new PivotFormatError("A 'baseItem' is previous, next or an Item.");
    return readKey(value);
}

function readValue(element: JsonObject): PivotValueField {
    const aggregation: PivotAggregation = parse(element, 'aggregation', 'aggregation', pivotAggregations, 'sum');
    const customAggregation = readCustomAggregation(element);
    const showValuesAs: PivotShowValuesAs = parse(element, 'showValuesAs', 'showValuesAs', pivotShowValuesAsList, 'noCalculation');
    const baseField = optionalString(element, 'baseField');
    const baseItem = readBaseItem(element);
    const caption = optionalString(element, 'caption');
    const numberFormat = optionalString(element, 'numberFormat');
    const conditionalFormats = entries(element, 'conditionalFormats').map(readConditionalFormat);
    const read = createPivotValueField({
        field: string(element, 'field'),
        aggregation,
        ...(customAggregation === undefined ? {} : { customAggregation }),
        showValuesAs,
        ...(baseField === undefined ? {} : { baseField }),
        ...(baseItem === undefined ? {} : { baseItem }),
        ...(caption === undefined ? {} : { caption }),
        ...(numberFormat === undefined ? {} : { numberFormat }),
        conditionalFormats,
    });
    const problem = baseProblem(read);
    if (problem !== undefined) throw new PivotFormatError(problem);
    return read;
}

// A Custom Aggregation (ADR-0888): one this reader cannot evaluate whole is refused, and says why.
function readCustomAggregation(element: JsonObject): PivotCustomAggregation | undefined {
    const value = member(element, 'customAggregation');
    if (value === undefined) return undefined;
    if (!isObject(value)) throw new PivotFormatError("'customAggregation' is an object.");
    if (member(element, 'aggregation') !== undefined) throw new PivotFormatError("A Value Field has an 'aggregation' or a 'customAggregation', not both.");
    try {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked whole by pivotCustomAggregation, which refuses what is no expression
        return pivotCustomAggregation({ name: string(value, 'name'), expression: plain(member(value, 'expression')) as PivotExpression });
    } catch (error) {
        if (error instanceof PivotFormatError) throw error;
        throw new PivotFormatError(`A 'customAggregation' cannot be: ${messageOf(error)}`, { cause: error });
    }
}

// A Conditional Format (ADR-0913): one this reader cannot judge whole is refused, and says why.
function readConditionalFormat(value: Json): PivotConditionalFormat {
    try {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- checked whole by pivotConditionalFormat, which refuses what is no rule
        return pivotConditionalFormat(plain(value) as PivotConditionalFormatInput);
    } catch (error) {
        throw new PivotFormatError(`'conditionalFormats' cannot be: ${messageOf(error)}`, { cause: error });
    }
}

// A value as JSON.parse gives it, its numbers as doubles.
function plain(value: Json | undefined): unknown {
    if (value instanceof JsonNumber) return value.double;
    if (Array.isArray(value)) return (value as readonly Json[]).map(plain);
    return typeof value === 'object' && value !== null
        ? Object.fromEntries(Object.entries(value).map(([name, held]) => [name, plain(held)])) : value;
}

function entries(element: JsonObject, name: string): readonly Json[] {
    const value = member(element, name);
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new PivotFormatError(`'${name}' is an array.`);
    return value as readonly Json[];
}

function array(element: JsonObject, name: string): JsonObject[] {
    return entries(element, name).map(entry => {
        // An entry that is not an object has no member to read: C#'s JsonElement throws an
        // InvalidOperationException, which is a plain Error here.
        if (!isObject(entry)) throw new Error(`An entry of '${name}' is not an object.`);
        return entry;
    });
}

function string(element: JsonObject, name: string): string {
    const value = member(element, name);
    if (typeof value !== 'string') throw new PivotFormatError(`'${name}' is a string, and is required.`);
    return value;
}

function optionalString(element: JsonObject, name: string): string | undefined {
    const value = member(element, name);
    if (value === undefined) return undefined;
    if (typeof value !== 'string') throw new PivotFormatError(`'${name}' is a string.`);
    return value;
}

function boolean(element: JsonObject, name: string, fallback: boolean): boolean {
    const value = member(element, name);
    if (value === undefined) return fallback;
    if (typeof value !== 'boolean') throw new PivotFormatError(`'${name}' is true or false.`);
    return value;
}

function parse<T extends string>(element: JsonObject, name: string, what: string, names: readonly T[], fallback: T): T {
    const value = member(element, name);
    if (value === undefined) return fallback;
    if (typeof value !== 'string') throw new PivotFormatError(`'${name}' is a string.`);
    const known = names.find(candidate => candidate === value);
    if (known === undefined) throw new PivotFormatError(`'${value}' is not a ${what} this reader knows.`);
    return known;
}
