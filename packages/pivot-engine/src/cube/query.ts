// The question ExPivot asks a Pivot Source for a report (ADR-0066): the row and column fields, the Filters
// that hide something, each field in Values with the parts its Aggregations read, and the cap on leaves.
// A question is a serialisable value; a source answers it with the Leaf Aggregates, or refuses it. The C#
// engine's PivotQuery, PivotQueryField and PivotQueryValue, with their checks and messages.

import { expressionReads, type ExpressionRead } from '../aggregates/expression';
import { pivotItemKey, publicKeyId, type PivotItemKey } from '../items/item-key';
import { computedBy } from '../layout/calculated-field';
import { groupNamed, pivotFieldGroup, pivotFieldGroups, sameGroupOf, type PivotFieldGroup, type PivotFieldGroupInput } from '../layout/field-group';
import { takenBaseField, valuesPlace, type PivotFieldPlacement, type PivotLayout, type PivotValueField } from '../layout/pivot-layout';
import { pivotAggregations, type PivotAggregation } from '../layout/pivot-enums';
import { partExtremes, partItemTally, partNumberTally, partProduct, partSum, partVariance, partsOf } from '../aggregates/parts';
import { elementAt } from '../must';

/** A part of a Leaf Aggregate beyond the counts, which always travel (ADR-0066). */
export type PivotPart = 'sum' | 'extremes' | 'product' | 'variance' | 'itemTally' | 'numberTally';

/** The parts in their order. */
export const pivotParts: readonly PivotPart[] = Object.freeze(['sum', 'extremes', 'product', 'variance', 'itemTally', 'numberTally']);

const bitOf: Readonly<Record<PivotPart, number>> = Object.freeze({ sum: partSum, extremes: partExtremes, product: partProduct, variance: partVariance, itemTally: partItemTally, numberTally: partNumberTally });

/** The parts as bits. */
export function partBits(parts: readonly PivotPart[]): number {
    let bits = 0;
    for (const part of parts) {
        if (!pivotParts.includes(part)) throw new RangeError(`'${part}' is not a part of a Leaf Aggregate.`);
        bits |= bitOf[part];
    }
    return bits;
}

/** The parts the bits name, in their order. */
export function partList(bits: number): readonly PivotPart[] {
    return Object.freeze(pivotParts.filter(part => (bits & bitOf[part]) !== 0));
}

/** The default cap on leaves: "this layout needs more than 200,000 cells". */
export const defaultMaxLeaves = 200_000;

/** A field placed in Rows, Columns or Filters, with the Items it hides. */
export interface PivotQueryField {
    /** The field's name. */
    readonly field: string;
    /** The Items whose records are left out. */
    readonly hiddenItems: readonly PivotItemKey[];
    /**
     * The Item paths whose records are left out (ADR-0641): each the Items of this field's axis from the outermost
     * down to this field's, so `[Europe, Spain]` for Country under Region leaves out Spain's records in Europe and
     * no other. Absent for none, and on a field in Filters, which has no axis. What a Value Filter on a field
     * that is not the outermost of its axis hides; a source that cannot leave paths out says so in its features
     * (`excludesPaths`), and a question carrying them is not asked of it.
     */
    readonly hiddenPaths?: readonly (readonly PivotItemKey[])[];
}

/** A row or column field's settings in a question: its Hidden Items and Item paths. */
export interface PivotQueryFieldInput {
    /** The field's name. */
    readonly field: string;
    /** The Items the question leaves out; none when absent. */
    readonly hiddenItems?: readonly PivotItemKey[];
    /** The Item paths the question leaves out, each the axis's Items from the outermost down to this field's
     * (ADR-0641); none when absent. */
    readonly hiddenPaths?: readonly (readonly PivotItemKey[])[];
}

/** A field in Values, and the parts its Value Fields' Aggregations read. */
export interface PivotQueryValue {
    /** The field's name. */
    readonly field: string;
    /** The parts asked for beyond the counts. */
    readonly parts: readonly PivotPart[];
}

/**
 * One field's rule of a question's levels (ADR-0370 section 3): whether its Items are collapsed, and the
 * Items whose state is the other. Item `x` is expanded when `collapsed` is not `x ∈ toggledItems`; the Items
 * of the innermost field have nothing below them, and their rule changes nothing.
 */
export interface PivotLevelRule {
    /** Whether its Items are collapsed, but for the toggled ones. */
    readonly collapsed: boolean;
    /** The Items whose state is the other of `collapsed`. */
    readonly toggledItems: readonly PivotItemKey[];
    /** How a row field's Items are ordered by a value, for a question with a window; none for a field
     * ordered by label, and for a column field. */
    readonly order?: PivotLevelOrder;
}

/**
 * How a row field's Items are ordered among their siblings (ADR-0370 section 3): by a field in Values under an
 * Aggregation, read at the grand total of the columns, as the report sorts them. A sibling whose value is not
 * a number follows every number, in either direction. What a window of a sibling set is cut from.
 */
export interface PivotLevelOrder {
    /** The field in Values, by its place in the question's `values`. */
    readonly value: number;
    /** The Aggregation read of it. */
    readonly aggregation: PivotAggregation;
    /** Whether the largest comes first. */
    readonly descending: boolean;
}

/** Where one parent's window starts: the parent row group, by its Items, and the sibling it starts at. */
export interface PivotWindowStart {
    /** The parent's Items, outermost first: none for the grand total. */
    readonly rows: readonly PivotItemKey[];
    /** The place among the siblings, from 0, of the first one asked for. */
    readonly start: number;
}

/**
 * The window of a question's levels (ADR-0370 section 3): a sibling set ordered by a value with more than
 * `limit` siblings is answered as a window of them, starting where `starts` says for its parent, or at the
 * first, and no further than `limit` from the end; with what lies on either side merged.
 */
export interface PivotLevelWindow {
    /** The most siblings a set ordered by a value is answered with whole. */
    readonly limit: number;
    /** Where the windows start, one a parent at most. */
    readonly starts: readonly PivotWindowStart[];
}

/**
 * Which groups a report shows, as a question for Level Aggregates carries them (ADR-0370 section 3): one
 * rule a row field and one a column field. A group is shown when every Item above it is expanded, and the
 * grand total always is; a cell is a shown row group crossed with a shown column group. A server can turn
 * them into `GROUPING SETS` without knowing the report.
 */
export interface PivotLevels {
    /** The row fields' rules, outermost first. */
    readonly rows: readonly PivotLevelRule[];
    /** The column fields' rules, outermost first. */
    readonly columns: readonly PivotLevelRule[];
    /** The window of the sets ordered by a value; none, and every set is answered whole. */
    readonly window?: PivotLevelWindow;
}

/** A rule's settings, each left out taking its default: every Item expanded, ordered by label. */
export interface PivotLevelRuleInput {
    /** Whether the Items are collapsed, but for the toggled ones. */
    readonly collapsed?: boolean;
    /** The Items whose state is the other. */
    readonly toggledItems?: readonly PivotItemKey[];
    /** How the Items are ordered by a value. */
    readonly order?: PivotLevelOrder;
}

/** A rule, checked and frozen. */
export function pivotLevelRule(input: PivotLevelRuleInput = {}): PivotLevelRule {
    const collapsed = input.collapsed ?? false; // oxlint-disable-line ex-grid/no-stand-in-default -- a rule left unsaid is every Item expanded
    if (typeof collapsed !== 'boolean') throw new TypeError("A rule's collapse is true or false.");
    const toggled = (input.toggledItems ?? []).map(key => pivotItemKey(key.kind, key.value)); // oxlint-disable-line ex-grid/no-stand-in-default -- a rule that toggles nothing toggles no Item
    if (input.order === undefined) return Object.freeze({ collapsed, toggledItems: Object.freeze(toggled) });
    return Object.freeze({ collapsed, toggledItems: Object.freeze(toggled), order: levelOrder(input.order) });
}

function levelOrder(input: PivotLevelOrder): PivotLevelOrder {
    if (!Number.isSafeInteger(input.value) || input.value < 0) throw new RangeError(`An order names a field in Values by its place, not ${input.value}.`);
    if (!pivotAggregations.includes(input.aggregation)) throw new RangeError(`'${input.aggregation}' is not an Aggregation.`);
    if (typeof input.descending !== 'boolean') throw new TypeError("An order's direction is true or false.");
    return Object.freeze({ value: input.value, aggregation: input.aggregation, descending: input.descending });
}

/** A window's settings: its limit, and where its windows start, none by default. */
export interface PivotLevelWindowInput {
    /** The most siblings a set ordered by a value is answered with whole. */
    readonly limit: number;
    /** Where the windows start. */
    readonly starts?: readonly PivotWindowStart[];
}

function levelWindow(input: PivotLevelWindowInput): PivotLevelWindow {
    if (!Number.isSafeInteger(input.limit) || input.limit < 1) throw new RangeError(`A window holds at least one sibling, not ${input.limit}.`);
    const seen = new Set<string>();
    const starts = (input.starts ?? []).map(given => { // oxlint-disable-line ex-grid/no-stand-in-default -- a window named nowhere starts every set at its first sibling
        if (!Number.isSafeInteger(given.start) || given.start < 0) throw new RangeError(`A window starts at a sibling's place from 0, not ${given.start}.`);
        const rows = given.rows.map(key => pivotItemKey(key.kind, key.value));
        const id = rows.map(publicKeyId).join('\u0000');
        if (seen.has(id)) throw new TypeError('The window starts twice under one parent (ADR-0370 section 3).');
        seen.add(id);
        return Object.freeze({ rows: Object.freeze(rows), start: given.start });
    });
    return Object.freeze({ limit: input.limit, starts: Object.freeze(starts) });
}

/** Whether the groups below `item` are shown under `rule`. */
export function isLevelExpanded(rule: PivotLevelRule, item: PivotItemKey): boolean {
    const id = publicKeyId(item);
    return rule.collapsed === rule.toggledItems.some(toggled => publicKeyId(toggled) === id);
}

// The fields whose Items a Value Field compares or adds up one with another (ADR-0780), by name.
function comparedFields(layout: PivotLayout): ReadonlySet<string> {
    const compared = new Set<string>();
    for (const value of layout.values) {
        const baseField = takenBaseField(value);
        if (baseField !== undefined && value.showValuesAs !== 'percentOfParentTotal') compared.add(baseField);
    }
    return compared;
}

/** The groups a layout's report reads: each row and column field's collapse state, except that a Base Field whose
 * Items a Value Field compares, some of them expanded, has them all expanded, since a cell under one is read
 * against the cells under the others (ADR-0780). */
export function levelsOfLayout(layout: PivotLayout): PivotLevels {
    const compared = comparedFields(layout);
    const rule = (placement: PivotFieldPlacement): PivotLevelRule => placement.toggledItems.length > 0 && compared.has(placement.field)
        ? pivotLevelRule({})
        : pivotLevelRule({ collapsed: placement.collapsed, toggledItems: placement.toggledItems });
    return Object.freeze({ rows: Object.freeze(layout.rows.map(rule)), columns: Object.freeze(layout.columns.map(rule)) });
}

function sameOrder(a: PivotLevelOrder | undefined, b: PivotLevelOrder | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.value === b.value && a.aggregation === b.aggregation && a.descending === b.descending;
}

function sameRules(one: readonly PivotLevelRule[], other: readonly PivotLevelRule[]): boolean {
    return one.length === other.length
        && one.every((rule, i) => {
            const theirs = other[i];
            return theirs !== undefined && rule.collapsed === theirs.collapsed && sameKeys(rule.toggledItems, theirs.toggledItems)
                && sameOrder(rule.order, theirs.order);
        });
}

// Two windows' starts are one when each parent starts at the same place, in any order.
function sameWindow(a: PivotLevelWindow | undefined, b: PivotLevelWindow | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    const startOf = (window: PivotLevelWindow): Map<string, number> => new Map(window.starts.map(start => [start.rows.map(publicKeyId).join('\u0000'), start.start]));
    const mine = startOf(a);
    const theirs = startOf(b);
    return a.limit === b.limit && mine.size === theirs.size && [...mine].every(([parent, start]) => theirs.get(parent) === start);
}

/** Whether two questions' levels show the same groups: both none, or the same rules and the same window. */
export function sameLevels(a: PivotLevels | undefined, b: PivotLevels | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return sameRules(a.rows, b.rows) && sameRules(a.columns, b.columns) && sameWindow(a.window, b.window);
}

/** The question for a report's Leaf Aggregates. */
export interface PivotQuery {
    /** The row fields, outermost first. */
    readonly rows: readonly PivotQueryField[];
    /** The column fields, outermost first. */
    readonly columns: readonly PivotQueryField[];
    /** The Filters that hide something; one that hides nothing leaves every record in. */
    readonly filters: readonly PivotQueryField[];
    /** Each field in Values, once, with the parts its Value Fields read. */
    readonly values: readonly PivotQueryValue[];
    /** The most leaves the answer may have; one more refuses the question. */
    readonly maxLeaves: number;
    /**
     * Which groups the report shows, for a source that answers Level Aggregates (ADR-0370 section 3): it may
     * then answer, when the leaves would pass the cap, with the cells of the groups shown instead
     * (an answer's `isLevels`). Left out, the question asks for the leaves alone.
     */
    readonly levels?: PivotLevels;
    /**
     * The Field Groups among the fields placed (ADR-0783): each names the field it groups and the name it is placed
     * under. The source sorts its records into them, and answers with the groups as Items; one that does not says so in
     * its features (`groupsFields`), and a question carrying them is not asked of it. A field in `values` is the source's
     * own, whatever is grouped. Absent for none.
     */
    readonly groups?: readonly PivotFieldGroup[];
}

/** A question's settings, each left out taking its default: no field anywhere and the default cap. */
export interface PivotQueryInput {
    /** The row fields, by name or with their Hidden Items and Item paths. */
    readonly rows?: readonly (string | PivotQueryFieldInput)[];
    /** The column fields. */
    readonly columns?: readonly (string | PivotQueryFieldInput)[];
    /** The Filters that hide something. */
    readonly filters?: readonly (string | { readonly field: string; readonly hiddenItems?: readonly PivotItemKey[] })[];
    /** The fields in Values, by name or with their parts. */
    readonly values?: readonly (string | { readonly field: string; readonly parts?: readonly PivotPart[] })[];
    /** The cap on leaves; {@link defaultMaxLeaves} when left out. */
    readonly maxLeaves?: number;
    /** Which groups the report shows, one rule a row and a column field, and the window of the sets ordered by a
     * value; none when left out. */
    readonly levels?: {
        readonly rows?: readonly PivotLevelRuleInput[];
        readonly columns?: readonly PivotLevelRuleInput[];
        readonly window?: PivotLevelWindowInput;
    };
    /** The Field Groups among the fields placed; none when left out (ADR-0783). */
    readonly groups?: readonly PivotFieldGroupInput[];
}

function queryField(input: string | PivotQueryFieldInput): PivotQueryField {
    const given: PivotQueryFieldInput = typeof input === 'string' ? { field: input } : input;
    if (typeof given.field !== 'string' || given.field.length === 0) throw new TypeError('A field of a question is named.');
    const hidden = (given.hiddenItems ?? []).map(key => pivotItemKey(key.kind, key.value)); // oxlint-disable-line ex-grid/no-stand-in-default -- a field that hides nothing hides no Item
    const paths = given.hiddenPaths;
    if (paths === undefined || paths.length === 0) return Object.freeze({ field: given.field, hiddenItems: Object.freeze(hidden) });
    const seen = new Set<string>();
    const kept: (readonly PivotItemKey[])[] = [];
    for (const path of paths) {
        const keys = Object.freeze(path.map(key => pivotItemKey(key.kind, key.value)));
        const id = keys.map(publicKeyId).join('\u0000');
        if (seen.has(id)) continue;
        seen.add(id);
        kept.push(keys);
    }
    return Object.freeze({ field: given.field, hiddenItems: Object.freeze(hidden), hiddenPaths: Object.freeze(kept) });
}

// Each path a field hides names one Item of each field of its axis down to it (ADR-0641).
function checkPaths(axis: readonly PivotQueryField[], name: string): void {
    axis.forEach((field, level) => {
        for (const path of field.hiddenPaths ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- a field that hides no path hides none
            if (path.length !== level + 1) {
                throw new TypeError(`A hidden path of '${field.field}' names ${path.length} Items, and the field is ${name} field ${level + 1} from the outermost; a path names one Item of each field down to it (ADR-0641).`);
            }
        }
    });
}

function queryValue(input: string | { readonly field: string; readonly parts?: readonly PivotPart[] }): PivotQueryValue {
    const given = typeof input === 'string' ? { field: input } : input;
    if (typeof given.field !== 'string' || given.field.length === 0) throw new TypeError('A field in Values is named.');
    return Object.freeze({ field: given.field, parts: partList(partBits(given.parts ?? [])) }); // oxlint-disable-line ex-grid/no-stand-in-default -- the counts alone are no part
}

/**
 * A question, checked and frozen: a field placed twice among Filters, Rows and Columns, or asked for twice in
 * Values, is refused with a TypeError naming it; a cap below 1 with a RangeError.
 */
export function pivotQuery(input: PivotQueryInput = {}): PivotQuery {
    const rows = Object.freeze((input.rows ?? []).map(queryField)); // oxlint-disable-line ex-grid/no-stand-in-default -- no row field
    const columns = Object.freeze((input.columns ?? []).map(queryField)); // oxlint-disable-line ex-grid/no-stand-in-default -- no column field
    const filters = Object.freeze((input.filters ?? []).map(queryField)); // oxlint-disable-line ex-grid/no-stand-in-default -- no filter
    if (filters.some(filter => filter.hiddenPaths !== undefined)) throw new TypeError('A field in Filters has no axis, and hides no Item path (ADR-0641).');
    checkPaths(rows, 'row');
    checkPaths(columns, 'column');
    const values = Object.freeze((input.values ?? []).map(queryValue)); // oxlint-disable-line ex-grid/no-stand-in-default -- nothing in Values
    const maxLeaves = input.maxLeaves ?? defaultMaxLeaves;
    if (!Number.isSafeInteger(maxLeaves) || maxLeaves < 1) throw new RangeError(`A question allows at least one leaf, not ${maxLeaves}.`);
    const placed = new Set<string>();
    for (const field of [...rows, ...columns, ...filters]) {
        if (placed.has(field.field)) {
            throw new TypeError(`The question places '${field.field}' twice among Filters, Rows and Columns; a field stands in one of them at most (ADR-0061).`);
        }
        placed.add(field.field);
    }
    const asked = new Set<string>();
    for (const value of values) {
        if (asked.has(value.field)) {
            throw new TypeError(`The question asks for '${value.field}' twice in Values; ask once, with the parts of every Value Field of it (ADR-0066).`);
        }
        asked.add(value.field);
    }
    const grouped = input.groups === undefined || input.groups.length === 0 ? {} : { groups: pivotFieldGroups(input.groups) };
    for (const group of grouped.groups ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- a question with no groups groups nothing
        if (!placed.has(group.name)) throw new TypeError(`The question groups '${group.field}' as '${group.name}', and places no field of that name (ADR-0783).`);
    }
    if (input.levels === undefined) return Object.freeze({ rows, columns, filters, values, maxLeaves, ...grouped });
    const levelRows = Object.freeze((input.levels.rows ?? []).map(pivotLevelRule)); // oxlint-disable-line ex-grid/no-stand-in-default -- no row field, no rule
    const levelColumns = Object.freeze((input.levels.columns ?? []).map(pivotLevelRule)); // oxlint-disable-line ex-grid/no-stand-in-default -- no column field, no rule
    const levels: PivotLevels = Object.freeze(input.levels.window === undefined
        ? { rows: levelRows, columns: levelColumns }
        : { rows: levelRows, columns: levelColumns, window: levelWindow(input.levels.window) });
    if (levels.rows.length !== rows.length || levels.columns.length !== columns.length) {
        throw new TypeError(`The question's levels give ${levels.rows.length} row and ${levels.columns.length} column rules, and it places ${rows.length} row and ${columns.length} column fields; a field has one rule (ADR-0370 section 3).`);
    }
    checkOrders(levels, values);
    return Object.freeze({ rows, columns, filters, values, maxLeaves, levels, ...grouped });
}

// A row field's order names a field in Values whose parts its Aggregation reads; a column field's names none, since
// only row sets are windowed; a window's parent names an Item of each row field above the set.
function checkOrders(levels: PivotLevels, values: readonly PivotQueryValue[]): void {
    if (levels.columns.some(rule => rule.order !== undefined)) {
        throw new TypeError("A column field's rule says no order; only row sets are answered as windows (ADR-0370 section 3).");
    }
    for (const rule of levels.rows) {
        const order = rule.order;
        if (order === undefined) continue;
        const value = values[order.value];
        if (value === undefined) throw new RangeError(`An order reads value ${order.value}, and the question asks for ${values.length} values.`);
        const needed = partsOf(order.aggregation);
        if ((partBits(value.parts) & needed) !== needed) {
            throw new TypeError(`An order reads the ${order.aggregation} of '${value.field}', and the question asks for none of its parts (ADR-0370 section 3).`);
        }
    }
    for (const start of levels.window?.starts ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- no window starts nowhere
        if (start.rows.length >= levels.rows.length) {
            throw new RangeError(`A window's parent names ${start.rows.length} Items, and the question places ${levels.rows.length} row fields; its children are a row field's Items (ADR-0370 section 3).`);
        }
    }
}

// The Item paths the engine judged a layout's Value Filters to hide, by field (ADR-0641): held beside the effective
// layout the judging made, never in the layout a Consumer holds, and lost by any layout made from it.
const judgedPaths = new WeakMap<PivotLayout, ReadonlyMap<string, readonly (readonly PivotItemKey[])[]>>();

/** The layout, as a new object, with the Item paths `paths` names hidden for each field: what a question for it
 * asks, and what a cube holds it by. Not part of the public surface. */
export function withHiddenPaths(layout: PivotLayout, paths: ReadonlyMap<string, readonly (readonly PivotItemKey[])[]>): PivotLayout {
    const copy = Object.freeze({ ...layout });
    const kept = new Map([...paths].filter(([, list]) => list.length > 0));
    if (kept.size > 0) judgedPaths.set(copy, kept);
    return copy;
}

/** The Item paths a judged layout hides of a field; none for any other. Not part of the public surface. */
export function hiddenPathsOf(layout: PivotLayout, field: string): readonly (readonly PivotItemKey[])[] {
    return judgedPaths.get(layout)?.get(field) ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- a layout the engine judged no path of hides none
}

/** What a question's fields hide, as the records behind one of its cells are asked for: each placed field's Hidden
 * Items, the Item paths with the fields each names, the axis's from the outermost down (ADR-0641), and the groups the
 * Items are of (ADR-0783). Not part of the public surface. */
export function detailsHidingOf(query: PivotQuery): {
    readonly hiddenItems: readonly PivotQueryField[]; readonly hiddenPaths: readonly (readonly PivotFieldItem[])[]; readonly groups?: readonly PivotFieldGroup[];
} {
    const hiddenItems = placedFields(query).filter(field => field.hiddenItems.length > 0)
        .map(field => Object.freeze({ field: field.field, hiddenItems: field.hiddenItems }));
    const hiddenPaths: (readonly PivotFieldItem[])[] = [];
    for (const axis of [query.rows, query.columns]) {
        for (const field of axis) {
            for (const path of field.hiddenPaths ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- a field that hides no path hides none
                hiddenPaths.push(Object.freeze(path.map((item, level) => Object.freeze({ field: elementAt(axis, level).field, item }))));
            }
        }
    }
    return Object.freeze({
        hiddenItems: Object.freeze(hiddenItems), hiddenPaths: Object.freeze(hiddenPaths), ...(query.groups === undefined ? {} : { groups: query.groups }),
    });
}

/** The Item paths a judged layout hides, as text that tells two judged layouts apart where the layout's JSON, which
 * never carries them, does not. Not part of the public surface. */
export function hiddenPathsName(layout: PivotLayout): string {
    const paths = judgedPaths.get(layout);
    return paths === undefined ? '' : JSON.stringify([...paths].toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function askedOf(p: PivotFieldPlacement, paths: readonly (readonly PivotItemKey[])[] = []): PivotQueryField {
    // Asked as it stands, a Label or Value Filter would be answered unfiltered: the engine judges it first (ADR-0641).
    if (p.labelFilter !== undefined) {
        throw new TypeError(`'${p.field}' carries a Label Filter, which a question cannot say; the engine judges its Items first, and asks `
            + 'with those that fail hidden (ADR-0641).');
    }
    if (p.dateFilter !== undefined) {
        throw new TypeError(`'${p.field}' carries a Date Filter, which a question cannot say; the engine judges its Items first, and asks `
            + 'with those that fail hidden (ADR-0882).');
    }
    if (p.valueFilter !== undefined) {
        throw new TypeError(`'${p.field}' carries a Value Filter, which a question cannot say; the engine judges its Items first, and asks `
            + 'with those that fail hidden (ADR-0641).');
    }
    if (paths.length === 0) return Object.freeze({ field: p.field, hiddenItems: p.hiddenItems });
    return Object.freeze({ field: p.field, hiddenItems: p.hiddenItems, hiddenPaths: paths });
}

/** The Aggregations a Value Field is computed from: its own, or each its Custom Aggregation reads (ADR-0888), or the
 * sums its calculated field's formula reads (ADR-0914). Not part of the public surface. */
export function readsOf(layout: PivotLayout, value: PivotValueField): readonly ExpressionRead[] {
    const computed = computedBy(layout, value);
    return computed === undefined ? [{ field: value.field, aggregation: value.aggregation }] : expressionReads(computed, value.field);
}

/** The question a layout asks (ADR-0066): its row and column fields, the Filters that hide something, and
 * each field in Values once, with the parts of every Value Field of it. */
export function queryForLayout(layout: PivotLayout, maxLeaves: number = defaultMaxLeaves): PivotQuery {
    const values: { field: string; parts: number }[] = [];
    for (const value of layout.values) {
        for (const { field, aggregation } of readsOf(layout, value)) {
            const parts = partsOf(aggregation);
            const held = values.find(asked => asked.field === field);
            if (held === undefined) values.push({ field, parts });
            else held.parts |= parts;
        }
    }
    layout.filters.forEach(placement => askedOf(placement));
    const asked = [...layout.rows, ...layout.columns, ...hidingFilters(layout.filters)];
    const groups = asked.flatMap(placement => groupNamed(layout.groups, placement.field) ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- a field in no groups adds none
    return pivotQuery({
        rows: layout.rows.map(placement => askedOf(placement, hiddenPathsOf(layout, placement.field))),
        columns: layout.columns.map(placement => askedOf(placement, hiddenPathsOf(layout, placement.field))),
        filters: hidingFilters(layout.filters).map(placement => askedOf(placement)),
        values: values.map(value => ({ field: value.field, parts: partList(value.parts) })),
        maxLeaves,
        groups,
    });
}

/** The question {@link queryForLayout} asks, with the groups the layout shows (ADR-0370 section 3): what
 * ExPivot asks a source that answers Level Aggregates. With a `window`, each row field whose Items show no groups
 * below them — the innermost, or one collapsed with none toggled — and that the layout sorts by a value shown as it
 * is computed carries that order, so a set of it too large to answer whole is answered as a Sibling Window; a value
 * shown as a calculation, a sort by label, a field with groups shown below it, one whose Items a Value Field
 * compares or that stands below one (ADR-0780), or one below Σ Values, whose Items stand in the report once for each
 * Value Field (ADR-0782), carries none. */
export function levelQueryForLayout(layout: PivotLayout, maxLeaves: number = defaultMaxLeaves, window?: PivotLevelWindowInput): PivotQuery {
    const query = queryForLayout(layout, maxLeaves);
    if (window === undefined) return Object.freeze({ ...query, levels: levelsOfLayout(layout) });
    const levels = levelsOfLayout(layout);
    const compared = comparedFields(layout);
    const whole = layout.rows.findIndex(placement => compared.has(placement.field));
    const blocks = valuesPlace(layout, 'rows');
    const orderOf = (placement: PivotFieldPlacement, level: number): PivotLevelOrder | undefined => {
        const byValue = placement.sort.byValue;
        if (whole >= 0 && level >= whole) return undefined;
        if (blocks !== undefined && level >= blocks) return undefined;
        const showsNoGroups = level === layout.rows.length - 1 || (placement.collapsed && placement.toggledItems.length === 0);
        if (byValue === undefined || !showsNoGroups) return undefined;
        const shown = layout.values[byValue];
        if (shown === undefined) throw new Error(`'${placement.field}' is ordered by Value Field ${byValue}, and the layout has ${layout.values.length} (ADR-0060).`);
        // A Custom Aggregation or a formula is computed here, from the parts the source answers, so no source orders by it (ADR-0888).
        if (shown.showValuesAs !== 'noCalculation' || computedBy(layout, shown) !== undefined) return undefined;
        return { value: query.values.findIndex(value => value.field === shown.field), aggregation: shown.aggregation, descending: placement.sort.direction === 'descending' };
    };
    return pivotQuery({
        ...query,
        levels: {
            rows: layout.rows.map((placement, level) => {
                const order = orderOf(placement, level);
                const { collapsed, toggledItems } = elementAt(levels.rows, level);
                return { collapsed, toggledItems, ...(order === undefined ? {} : { order }) };
            }),
            columns: levels.columns,
            window,
        },
    });
}

/** The Filters that hide something. */
export function hidingFilters(filters: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] {
    return filters.filter(placement => placement.hiddenItems.length > 0);
}

/** Every field the question places, Rows, Columns and Filters in that order. */
export function placedFields(query: PivotQuery): readonly PivotQueryField[] {
    return [...query.rows, ...query.columns, ...query.filters];
}

/** Whether two lists of Items hide the same Items, in any order. */
export function sameKeys(one: readonly PivotItemKey[], other: readonly PivotItemKey[]): boolean {
    if (one === other || (one.length === 0 && other.length === 0)) return true;
    const mine = new Set(one.map(publicKeyId));
    const theirs = new Set(other.map(publicKeyId));
    return mine.size === theirs.size && [...mine].every(id => theirs.has(id));
}

function sameFields(one: readonly PivotQueryField[], other: readonly PivotQueryField[]): boolean {
    return one.length === other.length
        && one.every((field, i) => {
            const theirs = other[i];
            return theirs !== undefined && field.field === theirs.field && sameKeys(field.hiddenItems, theirs.hiddenItems)
                && samePaths(field.hiddenPaths ?? [], theirs.hiddenPaths ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- a field that hides no path hides none
        });
}

function pathId(path: readonly PivotItemKey[]): string {
    return path.map(publicKeyId).join('\u0000');
}

/** Whether two lists of Item paths hide the same paths, in any order. */
export function samePaths(one: readonly (readonly PivotItemKey[])[], other: readonly (readonly PivotItemKey[])[]): boolean {
    if (one === other || (one.length === 0 && other.length === 0)) return true;
    const mine = new Set(one.map(pathId));
    const theirs = new Set(other.map(pathId));
    return mine.size === theirs.size && [...mine].every(id => theirs.has(id));
}

/** Whether two questions are one. */
export function queriesEqual(a: PivotQuery, b: PivotQuery): boolean {
    return a === b
        || (a.maxLeaves === b.maxLeaves
            && sameLevels(a.levels, b.levels)
            && sameFields(a.rows, b.rows) && sameFields(a.columns, b.columns) && sameFields(a.filters, b.filters)
            && placedFields(a).every(field => sameGroupOf(field.field, a.groups, b.groups))
            && a.values.length === b.values.length
            && a.values.every((value, i) => {
                const theirs = b.values[i];
                return theirs !== undefined && value.field === theirs.field && partBits(value.parts) === partBits(theirs.parts);
            }));
}

// ---- The other questions ------------------------------------------------------------------------

/** An Item of a field, as a cell's path names it. */
export interface PivotFieldItem {
    /** The field's name. */
    readonly field: string;
    /** The Item. */
    readonly item: PivotItemKey;
}

/** A field's Items over all the data, under a Source Version (ADR-0066). */
export interface PivotItemsQuery {
    /** The field whose Items are asked for. */
    readonly field: string;
    /** The Source Version they are asked for under. */
    readonly sourceVersion: string;
    /** Only the Items whose invariant text holds this, ignoring case. */
    readonly search?: string;
    /** The most Items the page lists. */
    readonly max: number;
    /** The Field Group whose groups are listed as Items, where the field is one: `field` is then its name
     * (ADR-0783). */
    readonly group?: PivotFieldGroup;
}

/** The default most Items a page lists. */
export const defaultMaxItems = 10_000;

/** A question for a field's Items, checked: an empty search is no search. */
export function pivotItemsQuery(input: {
    readonly field: string; readonly sourceVersion: string; readonly search?: string; readonly max?: number; readonly group?: PivotFieldGroupInput;
}): PivotItemsQuery {
    if (typeof input.field !== 'string' || input.field.length === 0) throw new TypeError('The field whose Items are asked for is named.');
    if (typeof input.sourceVersion !== 'string') throw new TypeError('Items are asked for under a Source Version.');
    const max = input.max ?? defaultMaxItems;
    if (!Number.isSafeInteger(max) || max < 0) throw new RangeError(`A page lists at least no Item, not ${max}.`);
    const query: { -readonly [K in keyof PivotItemsQuery]: PivotItemsQuery[K] } = { field: input.field, sourceVersion: input.sourceVersion, max };
    if (input.search !== undefined && input.search.length > 0) query.search = input.search;
    if (input.group !== undefined) {
        query.group = pivotFieldGroup(input.group);
        if (query.group.name !== input.field) throw new TypeError(`The Items of '${input.field}' are asked for with the group '${query.group.name}' (ADR-0783).`);
    }
    return Object.freeze(query);
}

/** The most records a question for them asks for: every one, as the C# engine's `int.MaxValue`, the most a
 * document carries (PivotJson). */
export const everyRecord = 2_147_483_647;

/** One page of the records behind a cell (ADR-0063/0066): those carrying every Item of its paths and no
 * Hidden Item of any placed field, under a Source Version. */
export interface PivotDetailsQuery {
    /** The Source Version the records are asked for under. */
    readonly sourceVersion: string;
    /** The row's Items, outermost first. */
    readonly rowItems: readonly PivotFieldItem[];
    /** The column's Items, outermost first. */
    readonly columnItems: readonly PivotFieldItem[];
    /** Every placed field's Hidden Items. */
    readonly hiddenItems: readonly PivotQueryField[];
    /** The Item paths the report's Value Filters hide below the outermost field of an axis (ADR-0641), each its
     * fields' Items from the outermost down: a record carrying every Item of one is left out. */
    readonly hiddenPaths: readonly (readonly PivotFieldItem[])[];
    /** The place of the page's first record. */
    readonly start: number;
    /** The most records the page holds; every one, 2^31 − 1 as the C# engine's `int.MaxValue`, when the
     * question was made without one, so that it crosses to a C# server as it is. */
    readonly count: number;
    /** The Field Groups among the fields named, whose groups their Items are (ADR-0783); absent for none. */
    readonly groups?: readonly PivotFieldGroup[];
}

/** A question for the records behind a cell, checked: a path naming a field twice, or Hidden Items given
 * twice for one field, are refused by name. */
export function pivotDetailsQuery({ sourceVersion, rowItems = [], columnItems = [], hiddenItems = [], hiddenPaths = [], start = 0, count = everyRecord, groups = [] }: {
    readonly sourceVersion: string;
    readonly rowItems?: readonly PivotFieldItem[];
    readonly columnItems?: readonly PivotFieldItem[];
    readonly hiddenItems?: readonly PivotQueryFieldInput[];
    readonly hiddenPaths?: readonly (readonly PivotFieldItem[])[];
    readonly start?: number;
    readonly count?: number;
    readonly groups?: readonly PivotFieldGroupInput[];
}): PivotDetailsQuery {
    if (typeof sourceVersion !== 'string') throw new TypeError('The records behind a cell are asked for under a Source Version.');
    if (!Number.isSafeInteger(start) || start < 0) throw new RangeError(`A page starts at a record from 0, not ${start}.`);
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError(`A page holds at least no record, not ${count}.`);
    const step = (item: PivotFieldItem): PivotFieldItem => {
        if (typeof item.field !== 'string' || item.field.length === 0) throw new TypeError('A field is named.');
        return Object.freeze({ field: item.field, item: pivotItemKey(item.item.kind, item.item.value) });
    };
    const rows = Object.freeze(rowItems.map(step));
    const columns = Object.freeze(columnItems.map(step));
    const hidden = Object.freeze(hiddenItems.map(queryField));
    const named = new Set<string>();
    for (const item of [...rows, ...columns]) {
        if (named.has(item.field)) throw new TypeError(`The cell's path names '${item.field}' twice.`);
        named.add(item.field);
    }
    const hiding = new Set<string>();
    for (const field of hidden) {
        if (hiding.has(field.field)) throw new TypeError(`The question gives the Hidden Items of '${field.field}' twice.`);
        if (field.hiddenPaths !== undefined) throw new TypeError(`A question for records gives the paths it hides in 'hiddenPaths', not with '${field.field}'.`);
        hiding.add(field.field);
    }
    const paths = Object.freeze(hiddenPaths.map(path => {
        if (path.length === 0) throw new TypeError('A hidden path names at least one Item.');
        const fields = new Set<string>();
        for (const each of path) {
            if (fields.has(each.field)) throw new TypeError(`A hidden path names '${each.field}' twice.`);
            fields.add(each.field);
        }
        return Object.freeze(path.map(step));
    }));
    return Object.freeze({
        sourceVersion, rowItems: rows, columnItems: columns, hiddenItems: hidden, hiddenPaths: paths, start, count,
        ...(groups.length === 0 ? {} : { groups: pivotFieldGroups(groups) }),
    });
}
