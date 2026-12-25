import { decimalFromText, ticksFromText } from '@ex-grid/data';
import {
    pivotItemKeyOf, PivotAnswer, PivotAnswerBuilder, PivotDetailPage, PivotItemPage, PivotRefusals, PivotSourceFeatures,
    type PivotDetailsQuery, type PivotDetailValue, type PivotField, type PivotFieldItem, type PivotItemKey, type PivotItemsQuery,
    type PivotNumber, type PivotQuery, type PivotQueryField, type PivotQueryValue, type PivotSource, type PivotSourceRefusal,
} from '@ex-grid/pivot-engine';

/** A Pivot Field, and the SQL that reads it from one row: a column, or an expression over columns. */
export interface SqlField {
    readonly field: PivotField;
    readonly sql: string;
}

/** A statement, and the values its `$1`, `$2`, … stand for. */
export interface SqlStatement {
    readonly text: string;
    readonly parameters: readonly string[];
}

/** Rows as PostgreSQL writes them: every value its text, so no figure passes through a JavaScript number. */
export type SqlRow = readonly (string | null)[];

/** Runs statements, one after another, on one state of the data: inside one transaction. */
export type SqlRead = (statement: SqlStatement) => Promise<readonly SqlRow[]>;

const isText = (field: SqlField): boolean => field.field.type === 'text';

/**
 * ExPivot's questions as SQL, written for PostgreSQL. `from` is the table, or a subquery that already keeps to the rows
 * this user may see; `orderBy` orders its rows, and is unique. Both, and every field's SQL, are your code's. What a
 * question carries is only looked up (a field) or passed as a parameter (an Item), so nothing a browser sends becomes
 * SQL.
 */
export class PivotSql {
    readonly fields: readonly SqlField[];
    readonly #from: string;
    readonly #orderBy: string;
    readonly #byName: ReadonlyMap<string, SqlField>;

    constructor(from: string, orderBy: string, fields: readonly SqlField[]) {
        this.#from = from;
        this.#orderBy = orderBy;
        this.fields = fields;
        this.#byName = new Map(fields.map(field => [field.field.name, field]));
    }

    /** The field of that name, or undefined: a question may name one this source does not have. */
    find(name: string): SqlField | undefined {
        return this.#byName.get(name);
    }

    /** The field of a name the source has checked. */
    field(name: string): SqlField {
        const found = this.find(name);
        if (found === undefined) throw new RangeError(`There is no field '${name}'.`);
        return found;
    }

    /** The Leaf Aggregates: one group per combination of the Items the layout's Rows and Columns place. */
    aggregate(query: PivotQuery): SqlStatement {
        const parameters: string[] = [];
        const axis = [...query.rows, ...query.columns].map(placed => this.field(placed.field));
        const select = [...axis.map(PivotSql.#label), 'count(*)', ...query.values.flatMap(value => this.#figures(value))];
        const text = `SELECT ${select.join(', ')}\nFROM ${this.#from}`
            + PivotSql.#where([...query.rows, ...query.columns, ...query.filters].map(placed => this.#keeping(placed, parameters)))
            // Without a field to group by, SQL answers one row even over no records, and a pivot has no leaf there.
            + (axis.length > 0 ? `\nGROUP BY ${axis.map(PivotSql.#key).join(', ')}` : '\nHAVING count(*) > 0')
            // One past the cap is enough to refuse the layout by it.
            + `\nLIMIT ${query.maxLeaves + 1}`;
        return { text, parameters };
    }

    /** A field's Items over all the data, for Filter…. */
    items(field: SqlField): SqlStatement {
        const key = PivotSql.#key(field);
        return { text: `SELECT ${PivotSql.#label(field)}\nFROM ${this.#from}\nGROUP BY ${key}\nORDER BY ${key}`, parameters: [] };
    }

    /** How many records are behind a cell. */
    detailCount(query: PivotDetailsQuery): SqlStatement {
        const parameters: string[] = [];
        return { text: `SELECT count(*)\nFROM ${this.#from}${this.#behind(query, parameters)}`, parameters };
    }

    /** One page of the records behind a cell, every field of each. */
    details(query: PivotDetailsQuery): SqlStatement {
        const parameters: string[] = [];
        const text = `SELECT ${this.fields.map(field => field.sql).join(', ')}\nFROM ${this.#from}${this.#behind(query, parameters)}`
            + `\nORDER BY ${this.#orderBy}\nLIMIT ${query.count} OFFSET ${query.start}`;
        return { text, parameters };
    }

    // A pivot tells text Items apart ignoring case, so text is grouped and compared in upper case and labelled by one of
    // its spellings. Where the column holds one spelling of each, plain sql in both lets an index serve the query.
    static readonly #key = (field: SqlField): string => isText(field) ? `upper(${field.sql})` : field.sql;

    static readonly #label = (field: SqlField): string => isText(field) ? `min(${field.sql})` : field.sql;

    // An average is never asked: ExPivot makes one from a sum and a count, so its totals are exact too.
    #figures(value: PivotQueryValue): readonly string[] {
        const { field, sql } = this.field(value.field);
        const figures = [`count(${sql})`];
        if (field.type !== 'number') return figures;
        if (value.parts.includes('sum')) figures.push(`sum(${sql})`);
        if (value.parts.includes('extremes')) figures.push(`min(${sql})`, `max(${sql})`);
        return figures;
    }

    #behind(query: PivotDetailsQuery, parameters: string[]): string {
        return PivotSql.#where([
            ...[...query.rowItems, ...query.columnItems].map(step => this.#carrying(step, parameters)),
            ...query.hiddenItems.map(placed => this.#keeping(placed, parameters)),
        ]);
    }

    // The records a field's Hidden Items leave in. SQL's NOT IN drops a NULL without a word, so a Blank that is not
    // hidden is kept by name; without it, its records would be missing from every total.
    #keeping(placed: PivotQueryField, parameters: string[]): string | undefined {
        if (placed.hiddenItems.length === 0) return undefined;
        const field = this.field(placed.field);
        const values = placed.hiddenItems.filter(item => item.kind !== 'blank').map(item => PivotSql.#parameter(field, item, parameters));
        if (values.length === 0) return `${field.sql} IS NOT NULL`;
        const notIn = `${PivotSql.#key(field)} NOT IN (${values.join(', ')})`;
        return values.length < placed.hiddenItems.length ? notIn : `(${field.sql} IS NULL OR ${notIn})`;
    }

    #carrying(step: PivotFieldItem, parameters: string[]): string {
        const field = this.field(step.field);
        return step.item.kind === 'blank' ? `${field.sql} IS NULL` : `${PivotSql.#key(field)} = ${PivotSql.#parameter(field, step.item, parameters)}`;
    }

    static #parameter(field: SqlField, item: PivotItemKey, parameters: string[]): string {
        if (item.kind === 'error' || item.value === undefined) throw new RangeError(`${field.field.name}: a ${item.kind} Item is no value a column holds.`);
        parameters.push(item.value);
        return isText(field) ? `upper($${parameters.length})` : `$${parameters.length}`;
    }

    static #where(conditions: readonly (string | undefined)[]): string {
        const kept = conditions.filter(condition => condition !== undefined);
        return kept.length === 0 ? '' : `\nWHERE ${kept.join('\n  AND ')}`;
    }
}

/** What the source answers. ExPivot offers its users these alone. */
export const sqlFeatures = new PivotSourceFeatures(['sum', 'count', 'countNumbers', 'average', 'max', 'min'], true);

/**
 * A Pivot Source that has the database aggregate: it runs {@link PivotSql}'s statements through `transaction` and hands
 * the groups to ExPivot. `version` is a statement answering one value that changes whenever the data does; an answer
 * carries it, and the records behind a cell are refused once it has moved on, because they would no longer add up to the
 * cell.
 */
export class SqlPivotSource implements PivotSource {
    readonly features = sqlFeatures;
    readonly fields: readonly PivotField[];
    readonly #transaction: <T>(work: (read: SqlRead) => Promise<T>) => Promise<T>;
    readonly #sql: PivotSql;
    readonly #version: string;

    constructor(transaction: <T>(work: (read: SqlRead) => Promise<T>) => Promise<T>, sql: PivotSql, version: string) {
        this.#transaction = transaction;
        this.#sql = sql;
        this.#version = version;
        this.fields = sql.fields.map(field => field.field);
    }

    async aggregate(query: PivotQuery): Promise<PivotAnswer> {
        const placed = [...query.rows, ...query.columns, ...query.filters];
        const refusal = this.#unknown([...placed, ...query.values].map(named => named.field));
        if (refusal !== undefined) return PivotAnswer.refused(refusal);
        // Refused, never passed over: a figure that ignored one of these would look right and be wrong.
        if ((query.groups?.length ?? 0) > 0 || placed.some(field => (field.hiddenPaths?.length ?? 0) > 0)
            || query.values.some(value => value.parts.some(part => part !== 'sum' && part !== 'extremes'))) {
            throw new RangeError('The question asks for more than this source offers.');
        }

        return this.#read(async (read, version) => {
            const rows = await read(this.#sql.aggregate(query));
            if (rows.length > query.maxLeaves) return PivotAnswer.refused(PivotRefusals.tooManyLeaves(query.maxLeaves));
            const axis = [...query.rows, ...query.columns].map(field => this.#sql.field(field.field));
            const answer = new PivotAnswerBuilder(query, version);
            for (const row of rows) {
                let at = 0;
                const next = (): string | null => cell(row, at++);
                const items = axis.map(field => pivotItemKeyOf(valueOf(field, next())));
                const leaf = answer.addLeaf(items, countOf(next()));
                query.values.forEach((value, v) => {
                    const isNumber = this.#sql.field(value.field).field.type === 'number';
                    const count = countOf(next());
                    answer.setCounts(leaf, v, count, isNumber ? count : 0);
                    if (!isNumber) return;
                    // Each is NULL where the group holds no number.
                    const sum = value.parts.includes('sum') ? next() : null;
                    if (sum !== null) answer.setSum(leaf, v, exact(sum));
                    const [min, max] = value.parts.includes('extremes') ? [next(), next()] : [null, null];
                    if (min !== null && max !== null) answer.setExtremes(leaf, v, exact(min), exact(max));
                });
            }
            return answer.build();
        });
    }

    async items(query: PivotItemsQuery): Promise<PivotItemPage> {
        const field = this.#sql.find(query.field);
        if (field === undefined) return PivotItemPage.refused(PivotRefusals.unknownField(query.field));
        return this.#read(async (read, version) => {
            if (version !== query.sourceVersion) return PivotItemPage.refused(PivotRefusals.sourceVersionNotHeld(query.sourceVersion));
            const search = query.search?.toUpperCase();
            const items = (await read(this.#sql.items(field))).map(row => pivotItemKeyOf(valueOf(field, cell(row, 0))))
                .filter(item => search === undefined || item.value?.toUpperCase().includes(search) === true);
            return PivotItemPage.of(version, items.slice(0, query.max), items.length);
        });
    }

    async details(query: PivotDetailsQuery): Promise<PivotDetailPage> {
        const refusal = this.#unknown([...query.rowItems, ...query.columnItems, ...query.hiddenItems].map(named => named.field));
        if (refusal !== undefined) return PivotDetailPage.refused(refusal);
        if ((query.groups?.length ?? 0) > 0 || query.hiddenPaths.length > 0) throw new RangeError('The question asks for more than this source offers.');
        return this.#read(async (read, version) => {
            if (version !== query.sourceVersion) return PivotDetailPage.refused(PivotRefusals.sourceVersionNotHeld(query.sourceVersion));
            const [counted = []] = await read(this.#sql.detailCount(query));
            const rows = await read(this.#sql.details(query));
            const records = rows.map(row => ({ values: this.#sql.fields.map((field, at) => valueOf(field, cell(row, at))) }));
            return PivotDetailPage.of(version, this.fields, query.start, countOf(cell(counted, 0)), records);
        });
    }

    #unknown(names: readonly string[]): PivotSourceRefusal | undefined {
        const unknown = names.find(name => this.#sql.find(name) === undefined);
        return unknown === undefined ? undefined : PivotRefusals.unknownField(unknown);
    }

    // One transaction reads the version and the figures from one state of the data, however it is being written.
    #read<T>(answer: (read: SqlRead, version: string) => Promise<T>): Promise<T> {
        return this.#transaction(async read => {
            const [row = []] = await read({ text: this.#version, parameters: [] });
            const version = cell(row, 0);
            if (version === null || version === '') throw new Error('The version statement answered no version.');
            return answer(read, version);
        });
    }
}

function cell(row: SqlRow, at: number): string | null {
    const value = row[at];
    if (value === undefined) throw new RangeError(`The database answered no column ${at}.`);
    return value;
}

function countOf(text: string | null): number {
    if (text === null || !/^\d+$/.test(text)) throw new TypeError(`'${String(text)}' is not a count.`);
    return Number(text);
}

// An integer or a numeric, exactly as the database holds it. A column of doubles would be { kind: 'double' } instead.
const exact = (text: string): PivotNumber => ({ kind: 'exact', value: decimalFromText(text) });

/** What a column's text says, by its field's type; a date is a `date`, not a timestamp. */
function valueOf({ field }: SqlField, text: string | null): PivotDetailValue {
    if (text === null) return null;
    switch (field.type) {
        case 'number': return decimalFromText(text);
        case 'date': return ticksFromText(text);
        case 'boolean': return text === 't';
        default: return text;
    }
}
