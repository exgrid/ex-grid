// A column's condition as one line of text (ADR-0853), which a field of the Filter Row holds: read from what the user types,
// and written from a condition made anywhere else. What the text cannot say is never approximated: it writes as nothing,
// and the field shows a sentence in its place.

import { dayNamed, dayText } from '../dom/day-calendar';
import { dayAfter } from '../query/iso-days';
import type { ColumnType, DateType } from '../query/columns';
import type { FilterClause, FilterOperator, FilterSpec } from '../query/filter';
import { specsEqual } from '../source/filters';
import type { GridCulture } from './grid-culture';
import { filterPanelLabelIds, operatorLabelId, periodLabelId } from './filter-panel-words';
import { periodCondition, periodNamed } from './period-condition';
import { operandText, readOperand, type OperandReading, type TemporalLike } from './operand-reading';

/** What reads a column's text: its type, its culture, what makes its dates, and the grid's words, which name a period. */
export interface FilterTextColumn {
    readonly type: ColumnType;
    readonly dateType: DateType | undefined;
    readonly culture: GridCulture;
    readonly temporal: TemporalLike | undefined;
    readonly words: (id: string) => string;
}

/** What a text reads as: a condition, none, or the reading that refuses it, with the part of the text refused. */
export type FilterTextReading =
    | { readonly spec: FilterSpec | undefined }
    | { readonly refused: OperandReading; readonly operand: string };

/** Excel's star at an end of a text: what it stands for, before a condition's own text and after it. */
const stars: Readonly<Partial<Record<FilterOperator, readonly [before: string, after: string]>>> = {
    startsWith: ['', '*'], endsWith: ['*', ''], doesNotContain: ['<>*', '*'],
};

// Longest first, so `>=` is never read as `>` of a text that begins with `=`.
const signs: readonly (readonly [sign: string, operator: FilterOperator])[] = [
    ['<>', 'notEquals'], ['>=', 'greaterThanOrEqual'], ['<=', 'lessThanOrEqual'], ['=', 'equals'], ['>', 'greaterThan'], ['<', 'lessThan'],
];

const spec = (...clauses: readonly FilterClause[]): FilterSpec => ({ clauses });

/**
 * Reads `text` for a column (ADR-0853). A bare text is looked for inside a text column's cells, and is the value of any
 * other, and a star at one end of it says where it stands, as in Excel: `UST*` begins with it, `*10Y` ends with it, `<>*UST*` holds none. `=`, `<>`, `>`, `>=`, `<` and `<=` before it compare, on a text column the first two alone; `=` and `<>` with nothing after them are Excel's
 * for the Blanks and everything else. A day with no time, on a column of dates and times, is the whole of that day, and a
 * period's name is the period (ADR-0854).
 */
export function readFilterText(text: string, column: FilterTextColumn): FilterTextReading {
    const typed = text.trim();
    if (typed === '') return { spec: undefined };
    const period = column.type === 'date' ? periodNamed(typed, column.words) : undefined;
    if (period !== undefined) return { spec: periodCondition(period, column) };
    const signed = signs.find(([sign, operator]) => typed.startsWith(sign) && (column.type !== 'text' || operator === 'equals' || operator === 'notEquals'));
    const operand = signed === undefined ? typed : typed.slice(signed[0].length).trim();
    if (operand === '') {
        if (typed === '=') return { spec: spec({ operator: 'isBlank' }) };
        if (typed === '<>') return { spec: spec({ operator: 'isNotBlank' }) };
        return { refused: { value: undefined, refusal: 'notReadable' }, operand: typed };
    }
    if (column.type === 'text') {
        const starred = starredClause(operand, signed?.[1]);
        if (starred !== undefined) return { spec: spec(starred) };
    }
    const reading = readOperand(column.type, operand, column.culture, column.dateType, column.temporal);
    if (reading.refusal !== 'none') return { refused: reading, operand };
    const operator = signed === undefined ? column.type === 'text' ? 'contains' : 'equals' : signed[1];
    const day = column.type === 'date' && (column.dateType === undefined || column.dateType === 'dateTime') ? dayNamed(dayPart(operandText(reading.value, column.culture))) : undefined;
    // A midnight typed out is that moment; a day alone is the day.
    if (day === undefined || operand.includes(':')) return { spec: spec({ operator, value: reading.value }) };
    const next = dayAfter(day, 1);
    // The calendar's last day has none after it: every moment from its start is in it.
    const end = next === undefined ? undefined : readOperand('date', dayText(next), column.culture, column.dateType, column.temporal).value;
    return { spec: wholeDay(operator, reading.value, end) };
}

/** A date and time's day, as ISO writes it ahead of the time. */
function dayPart(text: string): string {
    return text.slice(0, 'yyyy-MM-dd'.length);
}

function starredClause(operand: string, operator: FilterOperator | undefined): FilterClause | undefined {
    const value = operand.replace(/^\*|\*$/gu, '');
    if (value === '' || value === operand) return undefined;
    const [before, after] = [operand.startsWith('*'), operand.endsWith('*')];
    if (operator === undefined) return { operator: before && after ? 'contains' : before ? 'endsWith' : 'startsWith', value };
    return operator === 'notEquals' && before && after ? { operator: 'doesNotContain', value } : undefined;
}

function wholeDay(operator: FilterOperator, start: unknown, end: unknown): FilterSpec {
    if (end === undefined) return spec({ operator, value: start });
    if (operator === 'greaterThan') return spec({ operator: 'greaterThanOrEqual', value: end });
    if (operator === 'lessThanOrEqual') return spec({ operator: 'lessThan', value: end });
    if (operator === 'equals') return spec({ operator: 'greaterThanOrEqual', value: start }, { operator: 'lessThan', value: end });
    if (operator === 'notEquals') return { ...spec({ operator: 'lessThan', value: start }, { operator: 'greaterThanOrEqual', value: end }), combinator: 'or' };
    return spec({ operator, value: start });
}

/** The text {@link readFilterText} reads back as `condition`, or undefined where none does: a list of values, two
 * conditions, a text that begins with one of the signs. */
export function filterTextOf(condition: FilterSpec | undefined, column: FilterTextColumn): string | undefined {
    if (condition === undefined) return '';
    if (condition.period !== undefined) return column.words(periodLabelId(condition.period));
    const [first] = condition.clauses;
    if (first === undefined) return undefined;
    const value = operandText(first.value, column.culture);
    const star = stars[first.operator];
    // A whole day is written as the day, which is tried before the moment it begins with.
    const values = column.type === 'date' ? [dayPart(value), value] : [value];
    // Proposed, and taken only where the reading agrees, so the field never says what the rows do not answer.
    return [...(star === undefined ? [] : [star.join(value)]), ...values.flatMap(each => [each, ...signs.map(([sign]) => `${sign}${each}`)])].find(text => {
        const reading = readFilterText(text, column);
        return 'spec' in reading && reading.spec !== undefined && specsEqual(reading.spec, condition);
    });
}

/** What a field says of a condition no text it reads can say: the values of a list, or each condition as its own text, joined by
 * the panel's words. `textOf` is a value as the column shows it. */
export function filterSummaryOf(condition: FilterSpec, column: FilterTextColumn, textOf: (value: unknown) => string): string {
    const { words } = column;
    return condition.clauses.map(clause => {
        if (clause.operator === 'in' && clause.values !== undefined) {
            return clause.values.map(value => (value === null || value === undefined ? words(filterPanelLabelIds.blanks) : textOf(value))).join(', ');
        }
        const text = filterTextOf({ clauses: [clause] }, column);
        return text === undefined ? `${words(operatorLabelId(clause.operator))} ${operandText(clause.value, column.culture)}` : text;
    }).join(` ${words(condition.combinator === 'or' ? filterPanelLabelIds.or : filterPanelLabelIds.and)} `);
}
