// A grid's Computed Columns (ADR-0894): columns a user adds by a formula over the row. The grid reports what was asked and
// the Consumer holds the definitions; these functions apply a change to them, and put them among the grid's columns.

import { RowFormula, toFifteenDigits, type RowFormulaColumn, type SnapshotDecimal } from '@ex-grid/data';
import { invariantLocale } from '../chrome/grid-culture';
import type { GridColumn, GridColumnWidth } from '../dom/grid-column';
import type { ColumnType } from '../query/columns';
import { decimalPartsOf, numberKey } from '../query/numbers';
import { FormatCode } from '../shaped/format-code';
import { gridNumberOf } from '../view-state/engine-values';

/** A Computed Column as it was defined (ADR-0894): plain JSON, which the Consumer holds and may store. */
export interface ComputedColumnDefinition {
    /** The column's name, unique among the grid's columns. */
    readonly name: string;
    /** The header's text. */
    readonly header: string;
    /** The formula, beginning with `=`: `+ - * /`, a sign, parentheses, plain numbers, and `[@name]` for the row's value in the
     * column of that name, a Number column or another Computed Column. */
    readonly formula: string;
    /** An Excel number format code, such as `#,##0.00`; as a number without one shows unless given. */
    readonly format?: string;
    /** The name of the column it stands right after; at the end unless given, or where there is no such column. */
    readonly after?: string;
}

/** What a user asked of a grid's Computed Columns (ADR-0894), for {@link changeComputedColumns} to apply. */
export type ComputedColumnChange =
    /** A column to add after the column `after`. Its name is the holder's to give. */
    | { readonly kind: 'add'; readonly header: string; readonly formula: string; readonly format?: string; readonly after: string }
    /** The column `name`, as it is to be from now on, where it stands. */
    | { readonly kind: 'change'; readonly name: string; readonly header: string; readonly formula: string; readonly format?: string }
    /** The column `name`, to take away. */
    | { readonly kind: 'remove'; readonly name: string };

/** A definition the columns were made without, and why, in a sentence that begins with `it`. */
export interface ComputedColumnRefusal {
    /** The definition. */
    readonly definition: ComputedColumnDefinition;
    /** Why, such as `it reads column 'cost', which is not there`. */
    readonly reason: string;
}

/** A grid's columns with its Computed Columns among them. */
export interface ColumnsWithComputed<Row> {
    /** The columns, for the grid and for its source alike. */
    readonly columns: readonly GridColumn<Row>[];
    /** The definitions left out, which the Consumer shows or drops: a page still opens with them. */
    readonly refused: readonly ComputedColumnRefusal[];
}

/** How {@link withComputedColumns} makes the columns. */
export interface ComputedColumnOptions {
    /** False over a source that fetches, whose server cannot sort or filter by a column it does not know. True unless given. */
    readonly queryable?: boolean;
    /** The culture a `format` writes in, a BCP 47 tag; the invariant one unless given. */
    readonly locale?: string;
    /** The columns' width; Auto unless given. */
    readonly width?: GridColumnWidth;
}

/** The largest decimal, 2^96 less 1. */
const largest = 79228162514264337593543950335n;

const exactWhole = BigInt(Number.MAX_SAFE_INTEGER);

const named = /^computed-([1-9][0-9]{0,8})$/u;

/**
 * `definitions` after `change`: a column added gets the first name `computed-1`, `computed-2` and so on past those in use.
 * @throws Error The change names a column that is not among the definitions.
 */
export function changeComputedColumns(definitions: readonly ComputedColumnDefinition[], change: ComputedColumnChange): readonly ComputedColumnDefinition[] {
    if (change.kind === 'add') {
        const { header, formula, format, after } = change;
        const last = definitions.reduce((most, { name }) => {
            const number = named.exec(name)?.[1];
            return number === undefined ? most : Math.max(most, Number(number));
        }, 0);
        return Object.freeze([...definitions,
            Object.freeze({ name: `computed-${(last + 1).toString()}`, header, formula, ...(format === undefined ? {} : { format }), after })]);
    }
    const at = definitions.findIndex(({ name }) => name === change.name);
    const held = definitions[at];
    if (held === undefined) throw new Error(`There is no Computed Column '${change.name}' among the definitions to ${change.kind} (ADR-0894).`);
    if (change.kind === 'remove') return Object.freeze(definitions.toSpliced(at, 1));
    const { name, header, formula, format } = change;
    const { after } = held;
    return Object.freeze(definitions.with(at, Object.freeze({
        name, header, formula, ...(format === undefined ? {} : { format }), ...(after === undefined ? {} : { after }),
    })));
}

/** What a formula reads by a name over columns of these types. */
export function formulaColumnOf(type: ColumnType | undefined): RowFormulaColumn {
    return type === undefined ? undefined : type === 'number' ? 'number' : 'other';
}

/** The columns a formula reads, by name, each once; none of one that cannot be read. */
export function formulaReads(formula: string): readonly string[] {
    const reading = RowFormula.read(formula, () => 'number');
    return 'formula' in reading ? reading.formula.reads : [];
}

type Computes<Row> = (row: Row) => SnapshotDecimal | null;

/**
 * `columns` with a Column for each of `definitions`, after the column it names or at the end: a Number column whose value is
 * its formula over the row, computed in decimals (ADR-0894). Hold what it answers until the columns or the definitions change, as any
 * columns are held (ADR-0003).
 */
export function withComputedColumns<Row>(columns: readonly GridColumn<Row>[], definitions: readonly ComputedColumnDefinition[],
    options: ComputedColumnOptions = {}): ColumnsWithComputed<Row> {
    const { queryable = true, locale = invariantLocale, width } = options;
    const declared = new Map(columns.map(column => [column.name, column]));
    const byName = new Map<string, ComputedColumnDefinition>();
    const refused: ComputedColumnRefusal[] = [];
    const refuse = (definition: ComputedColumnDefinition, reason: string): void => {
        refused.push(Object.freeze({ definition, reason }));
    };
    for (const definition of definitions) {
        if (declared.has(definition.name) || byName.has(definition.name)) refuse(definition, `it is named '${definition.name}', as another column is`);
        else byName.set(definition.name, definition);
    }

    // Each is made after those it reads, whatever their order: `undefined` while it is being made, which is a circle.
    const made = new Map<string, { readonly computes: Computes<Row>; readonly column: GridColumn<Row> } | 'refused' | undefined>();
    const make = (definition: ComputedColumnDefinition): void => {
        const { name, header, formula: text, format: code } = definition;
        made.set(name, undefined);
        const leave = (reason: string): void => {
            made.set(name, 'refused');
            refuse(definition, reason);
        };
        const circle: string[] = [];
        const without: string[] = [];
        const reading = RowFormula.read(text, read => {
            const other = byName.get(read);
            if (other === undefined) return formulaColumnOf(declared.get(read)?.type);
            if (!made.has(read)) make(other);
            const reads = made.get(read);
            if (reads === undefined) circle.push(read);
            if (reads === 'refused') without.push(read);
            return 'number';
        });
        if (circle.length > 0) {
            leave('it reads itself, or a column that reads it');
            return;
        }
        const [gone] = without;
        if (gone !== undefined) {
            leave(`it reads column '${gone}', which is left out`);
            return;
        }
        if (!('formula' in reading)) {
            leave(reading.says);
            return;
        }
        const format = code === undefined ? undefined : FormatCode.tryParse(code);
        if (format !== undefined && !('format' in format)) {
            leave(`its format code ${format.reason}`);
            return;
        }
        if (format?.format.isDate === true) {
            leave('its format code writes dates');
            return;
        }
        const operands = new Map(reading.formula.reads.map(read => {
            const other = made.get(read);
            if (other !== undefined && other !== 'refused') return [read, other.computes] as const;
            const source = declared.get(read);
            if (source === undefined) throw new Error(`Internal: the formula reads '${read}', which no column is.`);
            return [read, (row: Row) => decimalOf(source.value(row), read)] as const;
        }));
        const { formula } = reading;
        const computes: Computes<Row> = row => formula.over(read => {
            const operand = operands.get(read);
            if (operand === undefined) throw new Error(`Internal: the formula reads '${read}' without an operand.`);
            return operand(row);
        });
        made.set(name, {
            computes,
            column: Object.freeze({
                name, header, type: 'number', queryable, computed: definition,
                value: (row: Row) => numberOf(computes(row)),
                ...(format === undefined ? {} : { format: (value: unknown) => format.format.format(checkedNumber(value), locale) }),
                ...(width === undefined ? {} : { width }),
            }),
        });
    };
    for (const definition of byName.values()) {
        if (!made.has(definition.name)) make(definition);
    }

    // Each stands right after the column it names, so of two after one column the later is the nearer, as a column inserted is.
    // One whose own is yet to be placed waits for it; where every one left waits, on columns not there or on each other, the
    // first goes at the end.
    const placed: GridColumn<Row>[] = [...columns];
    const left = [...byName.values()].flatMap(definition => {
        const column = made.get(definition.name);
        return column === undefined || column === 'refused' ? [] : [{ column: column.column, after: definition.after }];
    });
    while (left.length > 0) {
        const next = left.findIndex(({ after }) => after !== undefined && placed.some(({ name }) => name === after));
        for (const { column, after } of left.splice(Math.max(next, 0), 1)) {
            placed.splice(next < 0 ? placed.length : placed.findIndex(({ name }) => name === after) + 1, 0, column);
        }
    }
    return Object.freeze({ columns: Object.freeze(placed), refused: Object.freeze(refused) });
}

function checkedNumber(value: unknown): number | bigint {
    if (typeof value !== 'number' && typeof value !== 'bigint') throw new TypeError(`A Computed Column's value is a number, not ${typeof value}.`);
    return value;
}

// A column's value as the decimal the grid compares it as (ADR-0023); a Blank for one no decimal holds, which the column itself
// is refused for where it is sorted or filtered by.
function decimalOf(value: unknown, column: string): SnapshotDecimal | null {
    if (value === undefined || value === null) return null;
    if (typeof value === 'bigint') return numberKey(value) === undefined ? null : { mantissa: value, scale: 0 };
    if (typeof value !== 'number') throw new TypeError(`Column '${column}' is a Number column, and a value of it is a ${typeof value} (ADR-0023).`);
    const parts = decimalPartsOf(value);
    if (parts === undefined) return null;
    const { digits, power, negative } = parts;
    const mantissa = BigInt(digits) * (power < 0 ? 10n ** BigInt(-power) : 1n);
    return mantissa > largest ? null : { mantissa: negative ? -mantissa : mantissa, scale: Math.max(power, 0) };
}

// The figure as a grid holds a number (ADR-0350 section 16): of fifteen significant digits, or whole and exact.
function numberOf(value: SnapshotDecimal | null): number | bigint | null {
    if (value === null) return null;
    const figure = toFifteenDigits(value);
    return figure.scale === 0 && (figure.mantissa > exactWhole || figure.mantissa < -exactWhole) ? figure.mantissa : gridNumberOf(figure);
}
