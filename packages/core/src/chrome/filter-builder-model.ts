// What the Filter Builder holds while conditions across columns are put together (ADR-0855): the group in force made a draft
// the panel edits, and the draft read back as a group, or refused where one of its values does not read. Free of the DOM.

import type { FilterCombinator, FilterOperator, FilterSpec } from '../query/filter';
import { filterOperatorsFor } from '../query/filter';
import { isFilterGroup, type FilterCondition, type FilterGroup } from '../query/filter-group';
import { filterPeriods, type FilterPeriod } from '../query/filter-periods';
import { filterBuilderLabelIds } from './filter-builder-words';
import { filterSummaryOf, filterTextOf, type FilterTextColumn } from './filter-text';
import { operandText, readOperand, refusalText } from './operand-reading';
import { periodCondition } from './period-condition';

/** A column as the builder offers it: what reads its text, its header, and a value as it shows it. */
export interface FilterBuilderColumn extends FilterTextColumn {
    readonly name: string;
    readonly header: string;
    readonly textOf: (value: unknown) => string;
}

/** What a condition tests: an operator, or a period of a Date column. */
export type FilterBuilderTest = { readonly operator: FilterOperator } | { readonly period: FilterPeriod };

/** A condition being put together. */
export interface DraftCondition {
    readonly kind: 'condition';
    column: string;
    test: FilterBuilderTest;
    text: string;
    /** A condition the panel's fields cannot say, a list of values or two clauses, kept as it is until it is removed. */
    readonly kept: FilterSpec | undefined;
}

/** A group being put together. */
export interface DraftGroup {
    readonly kind: 'group';
    combinator: FilterCombinator;
    readonly items: (DraftCondition | DraftGroup)[];
}

/** Whether a test takes a value. */
export function takesValue(test: FilterBuilderTest): test is { readonly operator: FilterOperator } {
    return 'operator' in test && test.operator !== 'isBlank' && test.operator !== 'isNotBlank';
}

/** The operators the builder offers a column: its type's, but for a list of values, which has no one field to type it in. */
export function builderOperators(column: FilterBuilderColumn): readonly FilterOperator[] {
    return filterOperatorsFor(column.type).filter(operator => operator !== 'in');
}

/** The periods the builder offers a column: a Date column's alone (ADR-0854). */
export function builderPeriods(column: FilterBuilderColumn): readonly FilterPeriod[] {
    return column.type === 'date' ? filterPeriods : [];
}

/** A condition on `column` as it is first offered: a text looked for inside the cells, any other value equalled. */
export function newCondition(column: FilterBuilderColumn): DraftCondition {
    return { kind: 'condition', column: column.name, test: { operator: column.type === 'text' ? 'contains' : 'equals' }, text: column.type === 'boolean' ? 'true' : '', kept: undefined };
}

/** The group in force as a draft, or an empty one joined by And. A condition on a column the grid does not show is kept as it is. */
export function draftOf(group: FilterGroup | undefined, columnOf: (name: string) => FilterBuilderColumn | undefined): DraftGroup {
    if (group === undefined) return { kind: 'group', combinator: 'and', items: [] };
    return {
        kind: 'group', combinator: group.combinator,
        items: group.conditions.map(condition => (isFilterGroup(condition) ? draftOf(condition, columnOf) : draftCondition(condition.column, condition.spec, columnOf(condition.column)))),
    };
}

function draftCondition(column: string, spec: FilterSpec, declared: FilterBuilderColumn | undefined): DraftCondition {
    const draft = { kind: 'condition' as const, column };
    if (declared !== undefined && spec.period !== undefined) return { ...draft, test: { period: spec.period }, text: '', kept: undefined };
    const [clause] = spec.clauses;
    if (declared === undefined || clause === undefined || spec.clauses.length > 1 || clause.operator === 'in') {
        return { ...draft, test: { operator: 'equals' }, text: '', kept: spec };
    }
    return { ...draft, test: { operator: clause.operator }, text: operandText(clause.value, declared.culture), kept: undefined };
}

/** Why a condition does not read, in the grid's words, or undefined where it does. */
export function refusalOf(draft: DraftCondition, column: FilterBuilderColumn): string | undefined {
    if (draft.kept !== undefined || !takesValue(draft.test)) return undefined;
    const text = typedText(draft, column);
    if (text === '') return column.words(filterBuilderLabelIds.valueMissing);
    return refusalText(readOperand(column.type, text, column.culture, column.dateType, column.temporal), text, column.culture, column.words);
}

/** The draft as the group it says, its empty groups left out; undefined where it holds no condition. Every condition reads:
 * {@link refusalOf} refused none. */
export function groupOf(draft: DraftGroup, columnOf: (name: string) => FilterBuilderColumn | undefined): FilterGroup | undefined {
    const conditions = draft.items.flatMap((item): FilterCondition[] => {
        if (item.kind === 'condition') return [{ column: item.column, spec: specOf(item, columnOf(item.column)) }];
        const inner = groupOf(item, columnOf);
        return inner === undefined ? [] : [inner];
    });
    return conditions.length === 0 ? undefined : Object.freeze({ combinator: draft.combinator, conditions: Object.freeze(conditions) });
}

function specOf(draft: DraftCondition, column: FilterBuilderColumn | undefined): FilterSpec {
    if (draft.kept !== undefined) return draft.kept;
    if (column === undefined) throw new Error(`Internal: a condition is on column '${draft.column}', which the builder does not offer.`);
    if ('period' in draft.test) return periodCondition(draft.test.period, column);
    const { operator } = draft.test;
    if (!takesValue(draft.test)) return { clauses: [{ operator }] };
    const { value } = readOperand(column.type, typedText(draft, column), column.culture, column.dateType, column.temporal);
    if (value === undefined) throw new Error(`Internal: the value for column '${draft.column}' was taken before it read.`);
    return { clauses: [{ operator, value }] };
}

// A text column's value is looked for as it was typed, its spaces too; around any other they say nothing.
function typedText({ text }: DraftCondition, column: FilterBuilderColumn): string {
    return column.type === 'text' ? text : text.trim();
}

/** The conditions in one line, as the Filter Row writes them (ADR-0853): `Desk =FX and (Amount >500 or Side Buy)`. */
export function groupSummary(group: FilterGroup, columnOf: (name: string) => FilterBuilderColumn | undefined, words: (id: string) => string): string {
    const joint = ` ${words(group.combinator === 'or' ? filterBuilderLabelIds.or : filterBuilderLabelIds.and)} `;
    return group.conditions.map(condition => {
        if (isFilterGroup(condition)) return `(${groupSummary(condition, columnOf, words)})`;
        const column = columnOf(condition.column);
        return column === undefined ? `${condition.column} …` : `${column.header} ${conditionSummary(condition.spec, column)}`;
    }).join(joint);
}

/** One column's condition as a line. */
export function conditionSummary(spec: FilterSpec, column: FilterBuilderColumn): string {
    const text = filterTextOf(spec, column);
    if (text !== undefined) return column.type === 'boolean' && spec.clauses[0]?.operator === 'equals' ? column.textOf(spec.clauses[0].value) : text;
    return filterSummaryOf(spec, column, column.textOf);
}
