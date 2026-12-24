// The functions that group a table and total each group (C#'s Functions.Grouping.cs; ADR-0846): GROUPBY and PIVOTBY.
import { elementAt } from '../../must';
import { Value } from '../../value';
import type { FunctionCall, FunctionDefinition } from '../function-definition';
import { namedFunction, type Lambda } from '../lambda';
import type { FunctionNode, Node } from '../nodes';
import { Operand } from '../operand';
import { ValueArray } from '../value-array';
import { arrayArgument, orderLines, sameItem, type SortKey } from './arrays';
import { numberArgument } from './shared';

/** The rows a grouping counts: of its fields and values, those under the header the filter keeps. */
interface Source {
    /** The columns grouped by: the row fields, and for `PIVOTBY` the column fields after them. */
    readonly fields: readonly ValueArray[];
    readonly values: ValueArray;
    /** `field_headers`, 0 to 3, or 1 where the first row was found to be one. */
    readonly headers: number;
    readonly lines: readonly number[];
}

/** The rows that hold one label in each field. */
interface Group {
    readonly labels: readonly Value[];
    readonly lines: readonly number[];
}

/** How deep an axis totals: 0 none, 1 a grand total, 2 one of each group of the first field too; and whether they come first. */
interface Totals {
    readonly depth: number;
    readonly first: boolean;
}

const blank = Value.fromText('');

/** An argument that is a whole number, or `undefined` where it is left out. Refused: a fraction. */
function wholeArgument(call: FunctionCall, index: number): number | undefined | Operand {
    if (!call.has(index)) return undefined;
    const number = numberArgument(call, index);
    if (number instanceof Operand) return number;
    return Number.isInteger(number) ? number : call.evaluator.refuse();
}

/**
 * The first arguments and the filter. `#VALUE!`: columns of different heights, and a filter that is no column as high. Refused:
 * headers to be made up, whose names no page gives; values of which one column looks headed and another does not; no row left; a
 * label that is blank or an Error Value.
 */
function sourceOf(call: FunctionCall, fieldsAt: readonly number[], valuesAt: number, headersAt: number, filterAt: number): Source | Operand {
    const fields: ValueArray[] = [];
    for (const i of fieldsAt) {
        if (!call.has(i)) return call.evaluator.refuse();
        const field = arrayArgument(call, i);
        if (field instanceof Operand) return field;
        fields.push(field);
    }
    const values = arrayArgument(call, valuesAt);
    if (values instanceof Operand) return values;
    if (fields.some(f => f.rows !== values.rows)) return Operand.ofError('#VALUE!');
    const headers = headersOf(call, headersAt, values);
    if (headers instanceof Operand) return headers;
    const lines = linesOf(call, filterAt, values.rows, headers % 2);
    if (lines instanceof Operand) return lines;
    for (const field of fields) {
        for (let c = 0; c < field.columns; c++) {
            if (lines.some(line => field.at(line, c)?.isError !== false)) return call.evaluator.refuse();
        }
    }
    return { fields, values, headers, lines };
}

/** `field_headers`; left out, 1 where the first value is text and the second a number, as the page says, and otherwise 0. */
function headersOf(call: FunctionCall, index: number, values: ValueArray): number | Operand {
    const given = wholeArgument(call, index);
    if (given instanceof Operand) return given;
    if (given !== undefined) return given === 0 || given === 1 || given === 3 ? given : call.evaluator.refuse();
    let headed = 0;
    for (let c = 0; c < values.columns && values.rows > 1; c++) {
        if (values.at(0, c)?.kind === 'text' && values.at(1, c)?.kind === 'number') headed++;
    }
    if (headed === 0) return 0;
    return headed === values.columns ? 1 : call.evaluator.refuse();
}

/** The rows from `from` that the filter keeps, each read as `FILTER` reads it. */
function linesOf(call: FunctionCall, index: number, rows: number, from: number): readonly number[] | Operand {
    let filter: ValueArray | undefined;
    if (call.has(index)) {
        const given = arrayArgument(call, index);
        if (given instanceof Operand) return given;
        if (given.columns !== 1 || given.rows !== rows) return Operand.ofError('#VALUE!');
        filter = given;
    }
    const lines: number[] = [];
    for (let r = from; r < rows; r++) {
        if (filter === undefined) {
            lines.push(r);
            continue;
        }
        const flag = filter.at(r, 0);
        if (flag === undefined) continue;
        if (flag.isError) return Operand.of(flag);
        if (flag.kind === 'text') return Operand.ofError('#VALUE!');
        if (flag.kind === 'boolean' ? flag.boolean : flag.number !== 0) lines.push(r);
    }
    return lines.length === 0 ? call.evaluator.refuse() : lines;
}

/**
 * A total depth. Two fields or more and none given are refused: Microsoft's page says it then totals each group where it can, and
 * accounts of Excel show the grand total alone. `#VALUE!`: groups to total with one field. Refused: with three or more, or with fields
 * that stand side by side.
 */
function totalsOf(call: FunctionCall, index: number, fields: number, beside: boolean): Totals | Operand {
    const given = wholeArgument(call, index);
    if (given instanceof Operand) return given;
    if (given === undefined) return fields === 1 || beside ? { depth: 1, first: false } : call.evaluator.refuse();
    const depth = Math.abs(given);
    if (depth === 2 && fields === 1) return Operand.ofError('#VALUE!');
    if (depth > 2 || (depth === 2 && (fields > 2 || beside))) return call.evaluator.refuse();
    return { depth, first: given < 0 };
}

/** The columns a sort order names, from 1, negative descending; none where it is left out. Refused: a column that is not there, or named twice. */
function sortsOf(call: FunctionCall, index: number, columns: number): readonly number[] | Operand {
    if (!call.has(index)) return [];
    const given = arrayArgument(call, index);
    if (given instanceof Operand) return given;
    if (given.rows > 1 && given.columns > 1) return call.evaluator.refuse();
    const sorts: number[] = [];
    for (const value of given.all()) {
        if (value?.isError === true) return Operand.of(value);
        if (value?.kind !== 'number' || !Number.isInteger(value.number)) return call.evaluator.refuse();
        const column = Math.abs(value.number);
        if (column < 1 || column > columns || sorts.some(s => Math.abs(s) === column)) return call.evaluator.refuse();
        sorts.push(value.number);
    }
    return sorts;
}

/** The groups of `lines`, by every column of `field`, ascending, each group's rows in the table's order. Refused: two labels that differ in their letters' case alone. */
function groupsOf(call: FunctionCall, field: ValueArray, lines: readonly number[]): readonly Group[] | Operand {
    const labelsOf = (line: number): readonly Value[] => Array.from({ length: field.columns }, (_, c) => {
        const label = field.at(line, c);
        if (label === undefined) throw new Error('Internal: a blank label is refused before the rows are grouped.');
        return label;
    });
    const labels = lines.map(labelsOf);
    const order = orderLines(Array.from({ length: field.columns }, (_, c) => ({ keys: labels.map(l => elementAt(l, c)), descending: false })), lines.length);
    if (order === undefined) return call.evaluator.refuse();
    const groups: { readonly labels: readonly Value[]; readonly lines: number[] }[] = [];
    for (const at of order) {
        const own = elementAt(labels, at);
        const last = groups.at(-1);
        if (last === undefined || !last.labels.every((label, c) => sameItem(label, elementAt(own, c)))) {
            groups.push({ labels: own, lines: [elementAt(lines, at)] });
            continue;
        }
        if (last.labels.some((label, c) => label.kind === 'text' && label.text !== elementAt(own, c).text)) return call.evaluator.refuse();
        last.lines.push(elementAt(lines, at));
    }
    return groups;
}

/**
 * The groups in the order `sorts` asks. A field's number gives that field its direction, the fields before it deciding first; `beside`, the
 * fields named decide first. A column after the fields orders by `valueOf` it, groups that tie by their labels. Refused: that with two fields
 * or more, where it is not said whether the groups of the first are ordered too.
 */
function ordered(call: FunctionCall, groups: readonly Group[], sorts: readonly number[], beside: boolean, valueOf: (group: Group, column: number) => Value | undefined): readonly Group[] | Operand {
    const fields = elementAt(groups, 0).labels.length;
    const byField = (field: number): SortKey => ({ keys: groups.map(g => elementAt(g.labels, field - 1)), descending: sorts.includes(-field) });
    const all = Array.from({ length: fields }, (_, c) => c + 1);
    let keys: SortKey[];
    const byValue = sorts.find(s => Math.abs(s) > fields);
    if (byValue !== undefined) {
        if (sorts.length > 1 || (fields > 1 && !beside)) return call.evaluator.refuse();
        keys = [{ keys: groups.map(g => valueOf(g, Math.abs(byValue) - fields - 1)), descending: byValue < 0 }, ...all.map(byField)];
    } else if (beside) {
        const named = sorts.map(Math.abs);
        keys = [...named, ...all.filter(f => !named.includes(f))].map(byField);
    } else {
        keys = all.map(byField);
    }
    const order = orderLines(keys, groups.length);
    return order === undefined ? call.evaluator.refuse() : order.map(i => elementAt(groups, i));
}

/** The groups with the totals `totals` asks among them: a group of the first field's under its name and a blank, all of them under Total or Grand Total. */
function withTotals(groups: readonly Group[], totals: Totals, lines: readonly number[]): readonly Group[] {
    const fields = elementAt(groups, 0).labels.length;
    const rows: Group[] = [];
    for (let i = 0; i < groups.length;) {
        const label = elementAt(elementAt(groups, i).labels, 0);
        let end = i + 1;
        while (end < groups.length && sameItem(elementAt(elementAt(groups, end).labels, 0), label)) end++;
        const own = groups.slice(i, end);
        const total = totals.depth < 2 ? [] : [{ labels: [label, blank], lines: own.flatMap(g => g.lines).toSorted((a, b) => a - b) }];
        rows.push(...(totals.first ? [...total, ...own] : [...own, ...total]));
        i = end;
    }
    if (totals.depth === 0) return rows;
    const name = Value.fromText(totals.depth === 1 ? 'Total' : 'Grand Total');
    const grand: Group = { labels: Array.from({ length: fields }, (_, c) => c === 0 ? name : blank), lines };
    return totals.first ? [grand, ...rows] : [...rows, grand];
}

/** The function that totals a group: given its Values, and where it takes two, those they are a part of too. */
function aggregateOf(call: FunctionCall, node: Node): Lambda | Operand {
    const named = functionNamed(node);
    return call.evaluator.functionOf(node, named === undefined ? 1 : named.minimumArguments);
}

function functionNamed(node: Node): FunctionDefinition | undefined {
    return node.kind === 'name' && node.binding === undefined ? namedFunction(node.name) : undefined;
}

/** The functions `HSTACK` gives `GROUPBY`, side by side under their names. Refused: a `LAMBDA` among them, whose name over its column is not said. */
function aggregatesOf(call: FunctionCall, stack: FunctionNode): { readonly lambdas: readonly Lambda[]; readonly names: readonly Value[] } | Operand {
    const lambdas: Lambda[] = [];
    const names: Value[] = [];
    for (const node of stack.arguments) {
        const named = functionNamed(node);
        const lambda = named === undefined ? call.evaluator.refuse() : aggregateOf(call, node);
        if (lambda instanceof Operand) return lambda;
        lambdas.push(lambda);
        if (named !== undefined) names.push(Value.fromText(named.name));
    }
    return { lambdas, names };
}

/** What `lambda` answers for the Values of `column` in `lines`, a part of those in `among`: one Value. */
function aggregated(call: FunctionCall, lambda: Lambda, values: ValueArray, column: number, lines: readonly number[], among: readonly number[]): Value | undefined {
    const part = (of: readonly number[]): Operand => {
        const array = new ValueArray(of.length, 1);
        of.forEach((line, i) => { array.set(i, 0, values.at(line, column)); });
        return (array.isSingle ? Operand.asArray(array.at(0, 0)) : Operand.ofArray(array)).withKeptBlank();
    };
    const args = lambda.node.parameters.length < 2 ? [part(lines)] : [part(lines), part(among)];
    return call.evaluator.scalarOf(call.evaluator.apply(lambda, args));
}

/** The array laid out, or what refused the Formula while it was computed. */
function laidOut(rows: readonly (readonly (Value | undefined)[])[]): Operand {
    const refused = rows.flat().find(value => value?.isRefused === true);
    if (refused !== undefined) return Operand.of(refused);
    const result = new ValueArray(rows.length, elementAt(rows, 0).length);
    rows.forEach((row, r) => { row.forEach((value, c) => { result.set(r, c, value); }); });
    return Operand.ofArray(result);
}

/** GROUPBY: a row for each group of `row_fields`, its labels and what the function answers for its Values, in each column of them. */
export function groupBy(call: FunctionCall): Operand {
    const source = sourceOf(call, [0], 1, 3, 6);
    if (source instanceof Operand) return source;
    const { values, lines } = source;
    const field = elementAt(source.fields, 0);
    const given = call.argument(2);
    const stacked = given.kind === 'function' && given.function?.name === 'HSTACK' ? aggregatesOf(call, given) : undefined;
    if (stacked instanceof Operand) return stacked;
    // How several functions over several columns, or under the headers of the table, are laid out is not said.
    if (stacked !== undefined && (values.columns > 1 || source.headers === 3)) return call.evaluator.refuse();
    const single = stacked === undefined ? aggregateOf(call, given) : undefined;
    if (single instanceof Operand) return single;
    const totalled: { readonly lambda: Lambda; readonly column: number }[] = stacked === undefined ? [] : stacked.lambdas.map(lambda => ({ lambda, column: 0 }));
    if (single !== undefined) for (let column = 0; column < values.columns; column++) totalled.push({ lambda: single, column });
    const relationship = wholeArgument(call, 7);
    if (relationship instanceof Operand) return relationship;
    if (relationship !== undefined && relationship !== 0 && relationship !== 1) return call.evaluator.refuse();
    const beside = relationship === 1 && field.columns > 1;
    const totals = totalsOf(call, 4, field.columns, beside);
    if (totals instanceof Operand) return totals;
    const sorts = sortsOf(call, 5, field.columns + totalled.length);
    if (sorts instanceof Operand) return sorts;
    const groups = groupsOf(call, field, lines);
    if (groups instanceof Operand) return groups;
    if (((groups.length * 2) + 2) * (field.columns + totalled.length) > ValueArray.mostCells) return Operand.ofError('#NUM!');

    const answers = new Map<Group, (Value | undefined)[]>();
    const answersOf = (group: Group): (Value | undefined)[] => {
        let own = answers.get(group);
        if (own === undefined) {
            own = totalled.map(({ lambda, column }) => aggregated(call, lambda, values, column, group.lines, lines));
            answers.set(group, own);
        }
        return own;
    };
    const inOrder = ordered(call, groups, sorts, beside, (group, column) => answersOf(group)[column]);
    if (inOrder instanceof Operand) return inOrder;
    const rows = withTotals(inOrder, totals, lines).map(group => [...group.labels, ...answersOf(group)]);
    if (stacked !== undefined) return laidOut([[...Array.from({ length: field.columns }, () => blank), ...stacked.names], ...rows]);
    if (source.headers !== 3) return laidOut(rows);
    const header = [field, values].flatMap(array => Array.from({ length: array.columns }, (_, c) => array.at(0, c)));
    return header.includes(undefined) ? call.evaluator.refuse() : laidOut([header, ...rows]);
}

/** PIVOTBY: a row for each group of `row_fields` and a column for each of `col_fields`, and at each crossing what the function answers for the Values of both. */
export function pivotBy(call: FunctionCall): Operand {
    const source = sourceOf(call, [0, 1], 2, 4, 9);
    if (source instanceof Operand) return source;
    const { values, lines } = source;
    const rowField = elementAt(source.fields, 0);
    const columnField = elementAt(source.fields, 1);
    // How several column fields, several columns of values and the headers stand above the columns is not said.
    if (columnField.columns > 1 || values.columns > 1 || source.headers === 3) return call.evaluator.refuse();
    const lambda = aggregateOf(call, call.argument(3));
    if (lambda instanceof Operand) return lambda;
    const rowTotals = totalsOf(call, 5, rowField.columns, false);
    if (rowTotals instanceof Operand) return rowTotals;
    const rowSorts = sortsOf(call, 6, rowField.columns + 1);
    if (rowSorts instanceof Operand) return rowSorts;
    const columnTotals = totalsOf(call, 7, 1, false);
    if (columnTotals instanceof Operand) return columnTotals;
    const columnSorts = sortsOf(call, 8, 2);
    if (columnSorts instanceof Operand) return columnSorts;
    const relative = wholeArgument(call, 10);
    if (relative instanceof Operand) return relative;
    const parts = lambda.node.parameters.length > 1;
    if (relative !== undefined && (relative < 0 || relative > 4 || (parts && relative > 2))) return call.evaluator.refuse();

    const rowGroups = groupsOf(call, rowField, lines);
    if (rowGroups instanceof Operand) return rowGroups;
    const columnGroups = groupsOf(call, columnField, lines);
    if (columnGroups instanceof Operand) return columnGroups;
    if (((rowGroups.length * 2) + 2) * (rowField.columns + columnGroups.length + 1) > ValueArray.mostCells) return Operand.ofError('#NUM!');

    const everything: Group = { labels: [], lines };
    const answerOf = (row: Group, column: Group, both: readonly number[]): Value | undefined => {
        if (both.length === 0) return blank;
        return aggregated(call, lambda, values, 0, both, relative === 1 ? row.lines : relative === 2 ? lines : column.lines);
    };
    const rowsInOrder = ordered(call, rowGroups, rowSorts, false, group => answerOf(group, everything, group.lines));
    if (rowsInOrder instanceof Operand) return rowsInOrder;
    const columnsInOrder = ordered(call, columnGroups, columnSorts, false, group => answerOf(everything, group, group.lines));
    if (columnsInOrder instanceof Operand) return columnsInOrder;
    const rows = withTotals(rowsInOrder, rowTotals, lines);
    const columns = withTotals(columnsInOrder, columnTotals, lines);

    // Which columns each row of the table is counted in.
    const columnsOf = new Map<number, number[]>();
    columns.forEach((column, c) => {
        for (const line of column.lines) {
            const own = columnsOf.get(line);
            if (own === undefined) columnsOf.set(line, [c]);
            else own.push(c);
        }
    });
    const header: (Value | undefined)[] = [...Array.from({ length: rowField.columns }, () => blank), ...columns.map(c => elementAt(c.labels, 0))];
    return laidOut([header, ...rows.map((row) => {
        const both: number[][] = columns.map(() => []);
        for (const line of row.lines) {
            const own = columnsOf.get(line);
            if (own !== undefined) for (const c of own) elementAt(both, c).push(line);
        }
        return [...row.labels, ...columns.map((column, c) => answerOf(row, column, elementAt(both, c)))];
    })]);
}
