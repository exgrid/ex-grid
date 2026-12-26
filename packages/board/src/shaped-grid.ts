// A grid built from a source's shape (ADR-0342): C#'s ShapedGrid over a Snapshot, or over pages fetched from a source
// held where the data lives (ADR-0343). Each column the spec shows reads its value from the row's Snapshot and writes
// it through its format code, the kind's default where it writes none. Over a Snapshot the rows are gathered into the
// groups the spec names, under a row of each with its figures, and totalled in a last one (ADR-0801).

import {
    displayText, engineFilterOf, exactDecimalDigits, FormatCode, gridNumberOf, GridViewStateJsonError, InMemoryGridSource, plainDateTimeOf, significantDigits,
    type CellTone, type GridColumn, type GridColumnWidth, type GridFilter, type GridRowGroup, type InMemorySourceOptions, type RowKind, type SortSpec,
} from '@ex-grid/core';
import {
    AggregateAccumulator, aggregatePartsOf, BoardRefusedError, decimalCanonical, decimalText, decimalToNumber, ticksOfTemporal, type Aggregation, type AggregateResult,
    type ComputedColumn, type DataShapeColumn, type Snapshot, type SnapshotColumn, type SnapshotDecimal, type SnapshotKind,
} from '@ex-grid/data';
import { checkUngathered, drawnHeader, refusedAt, specColumn, type GridViewSpecReading, type ShapedAggregation, type ShapedColumn, type ShapedTone } from './grid-view-spec';
import { tupleKey } from './link-condition';
import { defined, unreachable } from './must';
import { foldSnapshotValue } from './snapshot-values';

/** The format of an Integer column that writes none. */
export const integerFormat = '#,##0';
/** The format of a Date column that writes none, whose values are all midnights. */
export const dateFormat = 'yyyy-mm-dd';
/** The format of a Date column that writes none, a value of which has a time. */
export const dateTimeFormat = 'yyyy-mm-dd hh:mm:ss';

/** A row of a grid built from a source's shape: a row of its data, or, in a grid that gathers its rows, one that stands
 * for others (ADR-0801). Its `kind`, the Row Kind the grid draws it as, says which, and is read before anything else of it. */
export type ShapedRow = ShapedDetailRow | ShapedGroupRow | ShapedTotalRow;

/** A row of the data: where it stands in its Snapshot. */
export interface ShapedDetailRow {
    /** What kind of row it is. */
    readonly kind: 'detail';
    /** The Snapshot it is a row of: the grid's whole Snapshot, or, in a grid whose rows are fetched, the page it came
     * back in. */
    readonly snapshot: Snapshot;
    /** Its position there. */
    readonly at: number;
}

/** The row that stands above a group's rows, open or closed, and shows its figures (ADR-0801). */
export interface ShapedGroupRow {
    /** What kind of row it is. */
    readonly kind: 'group';
    /** How deep the group stands: 0 for the outermost column of the spec's `groupBy`. */
    readonly level: number;
    /** The group's values in the columns grouped by, down to its own, as the grid's columns read them; `null` for a Blank. */
    readonly path: readonly unknown[];
    /** Whether its rows are shown under it. */
    readonly open: boolean;
    /** The rows of the data it stands for, whether they are shown or not. */
    readonly rows: readonly ShapedDetailRow[];
    /** Its figures, by the column each stands in; none for a column in which every one of its rows is Blank. */
    readonly figures: ReadonlyMap<string, ShapedFigure>;
    /** Its Row Key: the same for the same group whatever its rows are. */
    readonly key: string;
}

/** The last row, which shows the figures of every row the grid holds (ADR-0801). */
export interface ShapedTotalRow {
    /** What kind of row it is. */
    readonly kind: 'total';
    /** The rows of the data it stands for: those the grid's filter and the Board's links let through. */
    readonly rows: readonly ShapedDetailRow[];
    /** Its figures, as a group's are. */
    readonly figures: ReadonlyMap<string, ShapedFigure>;
}

/**
 * A figure of a group or of the grand total, as its cell holds it (ADR-0801): the Aggregation's answer, exact where its
 * column's values are, written by its column's format. A cell holds it in place of a number, which a grid shows to fifteen
 * digits and a figure is shown whole past; the grid reads the text a copy carries through {@link ShapedFigure.toString}.
 */
export class ShapedFigure {
    readonly #code: FormatCode;

    /** What the figure is. */
    readonly aggregation: ShapedAggregation;
    /** The Aggregation's answer: a number, or an error. */
    readonly result: Exclude<AggregateResult, { readonly kind: 'empty' }>;

    /** @internal Made for a row that stands for others. */
    constructor(aggregation: ShapedAggregation, result: Exclude<AggregateResult, { readonly kind: 'empty' }>, code: FormatCode) {
        this.aggregation = aggregation;
        this.result = result;
        this.#code = code;
        Object.freeze(this);
    }

    /** The figure as its cell shows it, written in `locale`, `invariant` unless given. */
    text(locale = 'invariant'): string {
        const { result } = this;
        if (result.kind === 'error') return errorText(result.error);
        return this.#code.format(result.exact === undefined ? result.number : result.exact, locale);
    }

    /** The figure's own text, which a copy carries as its raw value: every digit of an exact one. */
    toString(): string {
        const { result } = this;
        if (result.kind === 'error') return errorText(result.error);
        return result.exact === undefined ? String(result.number) : decimalText(decimalCanonical(result.exact));
    }
}

function errorText(error: Extract<AggregateResult, { readonly kind: 'error' }>['error']): string {
    switch (error) {
        case 'divideByZero': return '#DIV/0!';
        case 'notANumber': return '#NUM!';
        case 'errorAmongValues': throw new Error('Internal: a Snapshot holds no error, and a figure of its values met one.');
        default: return unreachable(error);
    }
}

// What a cell of a made row says where the column's own kind has no value for it: `Total`, or a group's Blank. An object, so
// that a column's format passes it by, whose text the grid reads.
class MadeText {
    readonly #text: string;

    constructor(text: string) {
        this.#text = text;
        Object.freeze(this);
    }

    toString(): string {
        return this.#text;
    }
}

const totalText = new MadeText('Total');
const blankText = new MadeText('(Blank)');

/** The rows of `snapshot`, in its order. */
export function shapedRows(snapshot: Snapshot): readonly ShapedDetailRow[] {
    return Object.freeze(Array.from({ length: snapshot.rowCount }, (_, at) => Object.freeze({ kind: 'detail' as const, snapshot, at })));
}

/**
 * The grid's columns for `spec` over `snapshot`, in the spec's order, at the View State's widths, writing their
 * text in `locale` (`invariant` by default, ADR-0370 section 10). Refused, with a {@link @ex-grid/data#BoardRefusedError} naming
 * the input: a column the Snapshot does not hold, or holds as another kind than the input declares; and a Decimal
 * with more significant digits than a grid's number shows, which it would show rounded (spine rule 1); in a column the
 * Board computes, only one whose text by the column's format would differ from the exact value's (ADR-0802).
 */
export function shapedColumns(snapshot: Snapshot, spec: GridViewSpecReading, locale = 'invariant'): readonly GridColumn<ShapedRow>[] {
    return totalled(checkedColumns(snapshot, spec, locale), spec);
}

/** @internal {@link shapedColumns}, but for the grand total's word, which stands where the columns shown put it
 * ({@link totalled}). */
export function checkedColumns(snapshot: Snapshot, spec: GridViewSpecReading, locale: string): readonly GridColumn<ShapedRow>[] {
    for (const shown of spec.columns) {
        const held = snapshot.columns.find(column => column.name === shown.column);
        if (held === undefined) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}' declares column '${shown.column}', which its source does not have.`);
        }
        if (held.kind !== shown.kind) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}', column '${shown.column}': declared ${shown.kind}, and its source holds ${held.kind}.`);
        }
        checkDigits(shown, held, snapshot.rowCount);
    }
    return Object.freeze(spec.columns.map(shown => columnOver(snapshot, spec, shown, locale)));
}

function columnOver(snapshot: Snapshot, spec: GridViewSpecReading, shown: ShapedColumn, locale: string): GridColumn<ShapedRow> {
    const held = snapshot.column(shown.column);
    return shapedColumn(spec, shown, held.kind === 'date' && hasTime(held, snapshot.rowCount), locale);
}

/** @internal `columns`, as shown, with the grand total's row reading `Total` in the outermost column grouped by, or without
 * groups in the first with no figure (ADR-0801); in none where every column shown has one. */
export function totalled(columns: readonly GridColumn<ShapedRow>[], spec: GridViewSpecReading): readonly GridColumn<ShapedRow>[] {
    if (!spec.grandTotalRow) return columns;
    const [outermost] = spec.groupBy;
    const at = columns.findIndex(({ name }) => (outermost === undefined ? specColumn(spec, name).aggregation === undefined : name === outermost));
    return Object.freeze(columns.map((column, i) => (i !== at ? column
        : Object.freeze({ ...column, value: (row: ShapedRow) => (row.kind === 'total' ? totalText : column.value(row)) }))));
}

/**
 * The grid's columns for `spec` over rows fetched a page at a time (ADR-0343), each reading its value from the page the
 * row came back in. A Date column the spec writes no format for shows its time ({@link dateTimeFormat}): a shape does
 * not say whether a page will hold one. Each page is checked with {@link checkShapedPage} before its rows are shown.
 * Refused, with a {@link @ex-grid/data#BoardRefusedError}: a spec that groups its rows or totals them, which pages of them
 * cannot answer (ADR-0801).
 */
export function fetchedColumns(spec: GridViewSpecReading, locale = 'invariant'): readonly GridColumn<ShapedRow>[] {
    checkUngathered(spec, '');
    return Object.freeze(spec.columns.map(shown => shapedColumn(spec, shown, true, locale)));
}

/**
 * Checks a page a source answered for a fetched grid (ADR-0343) as a whole Snapshot is checked: one lacking a column
 * the spec shows, or `alsoRead` names (the columns its links and outputs read, which it may not show), holding one of
 * another kind, or holding a Decimal a grid would show rounded, is refused with a
 * {@link @ex-grid/data#BoardRefusedError}, and so fails that fetch.
 */
export function checkShapedPage(page: Snapshot, spec: GridViewSpecReading, alsoRead: readonly DataShapeColumn[] = []): void {
    for (const read of alsoRead) {
        if (spec.columns.some(shown => shown.column === read.name)) continue;
        const held = page.columns.find(column => column.name === read.name);
        if (held === undefined) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}' declares column '${read.name}', which a page its source answered does not have.`);
        }
        if (held.kind !== read.kind) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}', column '${read.name}': declared ${read.kind}, and a page its source answered holds ${held.kind}.`);
        }
    }
    for (const shown of spec.columns) {
        const held = page.columns.find(column => column.name === shown.column);
        if (held === undefined) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}' declares column '${shown.column}', which a page its source answered does not have.`);
        }
        if (held.kind !== shown.kind) {
            throw new BoardRefusedError(spec.data, `Input '${spec.data}', column '${shown.column}': declared ${shown.kind}, and a page its source answered holds ${held.kind}.`);
        }
        checkDigits(shown, held, page.rowCount);
    }
}

function widthOf(spec: GridViewSpecReading, shown: ShapedColumn): GridColumnWidth {
    const state = spec.viewState.columns.find(column => column.column === shown.column);
    if (state === undefined) throw new Error(`Internal: the View State does not size column '${shown.column}'.`);
    return state.width;
}

/** @internal Refuses `snapshot` where a column `spec` shows holds a Decimal a grid would show rounded. */
export function checkShownDigits(snapshot: Snapshot, spec: GridViewSpecReading): void {
    for (const shown of spec.columns) checkDigits(shown, snapshot.column(shown.column), snapshot.rowCount);
}

// A Decimal with more significant digits than a grid's number shows would be shown rounded (spine rule 1). A quotient has
// nearly always more, so a column the Board computes is refused only where the text the format gives it would tell
// another value than the exact one's (ADR-0802).
function checkDigits(shown: ShapedColumn, held: SnapshotColumn, rowCount: number): void {
    if (held.kind !== 'decimal') return;
    const isShown = shown.computed === undefined ? () => false : shownExactly(parsed(shown, codeOf(shown, false)));
    for (let row = 0; row < rowCount; row++) {
        const value = held.valueAt(row);
        if (value !== null && significantDigits(value) > exactDecimalDigits && !isShown(value)) {
            throw new BoardRefusedError(shown.column, `Column '${shown.column}' holds a value of ${significantDigits(value)} significant digits, `
                + `and a grid shows a number to ${exactDecimalDigits}; it would be shown rounded.`);
        }
    }
}

/**
 * @internal Whether a grid's number shows a Decimal, under `code`, as the text its exact value has. The two texts part
 * only where the fifteen digits a grid's number keeps end on a half of the last place shown, which the exact value lies
 * beside: told by arithmetic for nearly every value, since writing each twice costs a million rows a second and a half.
 */
export function shownExactly(code: FormatCode): (value: SnapshotDecimal) => boolean {
    const step = halfSteps(code.code);
    return value => {
        const steps = Math.abs(Number(value.mantissa)) / 10 ** value.scale * step;
        // A half is a whole number of steps, and the fifteen digits and the two divisions move the value by less than
        // a part in 10^13. Past 10^13 steps nothing can be told apart, and an exponent has no step.
        if (steps < 1e13 && Math.abs(steps - Math.round(steps)) > steps * 1e-13) return true;
        return code.format(value, 'invariant') === code.format(gridNumberOf(value), 'invariant');
    };
}

// How many steps one is, each a tenth of the last place `code` shows, of which its halves are five. The places are the most
// of its sections', a digit in quoted text counted in, which only makes the steps finer; a percent shows two more.
function halfSteps(code: string): number {
    if (/e/iu.test(code)) return Number.POSITIVE_INFINITY;
    const places = code.split(';').map(section => {
        const point = section.indexOf('.');
        return (point < 0 ? 0 : section.slice(point).replaceAll(/[^0#]/gu, '').length) + 2 * section.replaceAll(/[^%]/gu, '').length;
    });
    return 10 ** (Math.max(...places) + 1);
}

// ---- Groups and totals (ADR-0801) -----------------------------------------------------------------

/** @internal What a grid that gathers its rows is drawn with beside its columns and its source (ADR-0801). */
export interface ShapedGathering {
    /** How many trailing rows stay in sight at the bottom: 1, the grand total's, or 0 without one. */
    readonly pinnedTrailingRowCount: number;
    /** The column whose cells open and close the groups, the outermost grouped by; undefined without groups. */
    readonly rowToggleColumn: string | undefined;
    /** A group's row named by its path, `Rates, Ann`, which its toggle is called by; undefined for any other row. */
    readonly rowToggleLabel: (row: ShapedRow) => string | undefined;
}

/** The Row Kind a row is drawn as (ADR-0024). */
export function shapedRowKind(row: ShapedRow): RowKind {
    return row.kind;
}

/** @internal How a grid of `spec` is drawn over `columns`, those it is built with. */
export function gatheringOf(spec: GridViewSpecReading, columns: readonly GridColumn<ShapedRow>[]): ShapedGathering {
    const [rowToggleColumn] = spec.groupBy;
    const texts = pathTexts(spec, columns);
    return Object.freeze({
        pinnedTrailingRowCount: spec.grandTotalRow ? 1 : 0,
        rowToggleColumn,
        rowToggleLabel: (row: ShapedRow) => (row.kind === 'group' ? texts(row).join(', ') : undefined),
    });
}

/** @internal Reads a group's path as its cells write it in `columns`. */
export function pathTexts(spec: GridViewSpecReading, columns: readonly GridColumn<ShapedRow>[]): (row: ShapedGroupRow) => readonly string[] {
    const by = spec.groupBy.map(name => defined(columns.find(column => column.name === name), `column '${name}'`));
    return row => by.slice(0, row.path.length).map(column => {
        const value = column.value(row);
        return column.format === undefined ? displayText(value) : column.format(value);
    });
}

/** @internal The columns of `spec` over `snapshot`, which was checked when its grid was built, in `locale`. */
export function columnsIn(snapshot: Snapshot, spec: GridViewSpecReading, locale: string): readonly GridColumn<ShapedRow>[] {
    return spec.columns.map(shown => columnOver(snapshot, spec, shown, locale));
}

/** @internal How a source over the rows of `snapshot` is made for a grid of `spec`, whose `columns` read them: keyed by each
 * row's position, and, where the spec says so, gathered into groups and totalled in a last row. Every figure is computed
 * when the rows change, over the values of the Snapshot they are rows of, the next one where the user fills some in
 * (ADR-0806). */
export function rowsOptions(spec: GridViewSpecReading, columns: readonly GridColumn<ShapedRow>[]): InMemorySourceOptions<ShapedRow> {
    const { groupBy, openLevels, grandTotalRow } = spec;
    const figured = spec.columns.flatMap(shown => (shown.aggregation === undefined ? [] : [{
        column: shown.column, computed: shown.computed, aggregation: shown.aggregation,
        // A count is a count whatever it counts, and is written as one.
        code: figureCode(shown, shown.aggregation),
    }]));
    const figuresOf = (rows: readonly ShapedDetailRow[]): ReadonlyMap<string, ShapedFigure> => new Map(figured.flatMap(({ column, computed, aggregation, code }) => {
        const [first] = rows;
        if (first === undefined) return [];
        const result = aggregated(column, computed, aggregation, first.snapshot, rows);
        return result.kind === 'empty' ? [] : [[column, new ShapedFigure(aggregation, result, code)] as const];
    }));
    const figures = new WeakMap<GridRowGroup<ShapedRow>, ReadonlyMap<string, ShapedFigure>>();
    const groupRow = (group: GridRowGroup<ShapedRow>): ShapedGroupRow => {
        const { level, path, open } = group;
        const rows = details(group.rows);
        const [first] = rows;
        if (first === undefined) throw new Error('Internal: a group of no row.');
        const own = figuresOf(rows);
        figures.set(group, own);
        return Object.freeze({
            kind: 'group' as const, level, path, open, rows, figures: own, key: `g${tupleKey(groupBy.slice(0, level + 1).map(name => first.snapshot.column(name).valueAt(first.at)))}`,
        });
    };
    const by = groupBy.map(name => defined(columns.find(column => column.name === name), `column '${name}'`));
    let total: ShapedTotalRow | undefined;
    return {
        rowKey: row => (row.kind === 'detail' ? row.at : row.kind === 'group' ? row.key : 'total'),
        ...(grandTotalRow ? {
            trailingRows: result => {
                // A group opened or closed changes no row, so the total stands as it was made.
                if (total === undefined || !sameRows(total.rows, result)) {
                    const rows = details(result);
                    total = Object.freeze({ kind: 'total' as const, rows, figures: figuresOf(rows) });
                }
                return [total];
            },
        } : {}),
        ...(by.length === 0 ? {} : { grouping: { by, groupRow, openLevels, orderValue: (group, column) => orderOf(figures.get(group)?.get(column)) } }),
    };
}

/** @internal What `aggregation` answers of `column`, which `computed` computes where the Board does, over `rows` of `snapshot`. */
export function aggregated(column: string, computed: ComputedColumn | undefined, aggregation: ShapedAggregation, snapshot: Snapshot, rows: readonly ShapedDetailRow[]): AggregateResult {
    return aggregation === 'ratioOfSums' ? ratioOf(defined(computed, `the formula of '${column}'`), snapshot, rows) : folded(snapshot.column(column), aggregation, rows);
}

function folded(held: SnapshotColumn, aggregation: Aggregation, rows: readonly ShapedDetailRow[]): AggregateResult {
    const sum = new AggregateAccumulator(aggregatePartsOf(aggregation));
    for (const { at } of rows) foldSnapshotValue(sum, held.valueAt(at), held.kind);
    return sum.read(aggregation);
}

// A ratio's own total (ADR-0802), which is Blank, and so no figure, where its divisor sums to 0.
function ratioOf(computed: ComputedColumn, snapshot: Snapshot, rows: readonly ShapedDetailRow[]): AggregateResult {
    const ratio = computed.ratioOfSums(snapshot, rows.map(row => row.at));
    if (ratio === null) return { kind: 'empty' };
    return typeof ratio === 'number' ? { kind: 'number', number: ratio, exact: undefined } : { kind: 'number', number: decimalToNumber(ratio), exact: ratio };
}

// The number a group is ordered by in a column of figures: one past the numbers a grid holds stands at their end, and one it
// would read as 0 at 0, rather than be refused as a value of the data is.
function orderOf(figure: ShapedFigure | undefined): number | undefined {
    if (figure?.result.kind !== 'number') return undefined;
    const { number } = figure.result;
    return Math.abs(number) < 1e-27 ? 0 : Math.max(-7.9e28, Math.min(7.9e28, number));
}

function details(rows: readonly ShapedRow[]): readonly ShapedDetailRow[] {
    if (!areDetails(rows)) throw new Error('Internal: a source handed a row it made as one of the data.');
    return rows;
}

function sameRows(a: readonly ShapedRow[], b: readonly ShapedRow[]): boolean {
    return a.length === b.length && a.every((row, i) => row === b[i]);
}

function areDetails(rows: readonly ShapedRow[]): rows is readonly ShapedDetailRow[] {
    return rows.every(row => row.kind === 'detail');
}

/** A grid built from a source's shape over a Snapshot (ADR-0342): C#'s ShapedGrid. Where its spec gathers or totals its rows
 * (ADR-0801), hand the grid `pinnedTrailingRowCount`, {@link shapedRowKind}, and with groups `rowToggleColumn`,
 * `rowToggleLabel` and the source's `groups`. */
export interface ShapedGrid {
    /** The Snapshot its rows are of. */
    readonly snapshot: Snapshot;
    /** The spec it was built from. */
    readonly spec: GridViewSpecReading;
    /** The columns, in the spec's order at the View State's widths. */
    readonly columns: readonly GridColumn<ShapedRow>[];
    /** The rows of the data, in the Snapshot's order. */
    readonly rows: readonly ShapedDetailRow[];
    /** The grid's source over the rows, under the spec's sort and filter, keyed by each row's position, and gathering them as
     * the spec says. */
    readonly source: InMemoryGridSource<ShapedRow>;
    /** How many leading columns the spec pins. */
    readonly pinnedColumnCount: number;
    /** How many trailing rows stay in sight at the bottom: 1, the grand total's, or 0 without one. */
    readonly pinnedTrailingRowCount: number;
    /** The column whose cells open and close the groups, the outermost grouped by; undefined without groups. */
    readonly rowToggleColumn: string | undefined;
    /** A group's row named by its path, `Rates, Ann`, which its toggle is called by; undefined for any other row. */
    readonly rowToggleLabel: (row: ShapedRow) => string | undefined;
}

/**
 * The grid `spec` describes over `snapshot`, C#'s `ShapedGrid.Of`: {@link shapedColumns} in `locale`, the
 * Snapshot's rows, and a source sorting and filtering them as the spec says, with `GridSource.from`'s semantics. Refused,
 * with a {@link @ex-grid/data#BoardRefusedError} named under `path` (the grid's place in a Board, empty for the whole):
 * whatever {@link shapedColumns} refuses, a sort by a column the grid does not show, and a filter whose operands the
 * columns cannot compare.
 */
export function shapedGrid(snapshot: Snapshot, spec: GridViewSpecReading, locale = 'invariant', path = ''): ShapedGrid {
    const columns = shapedColumns(snapshot, spec, locale);
    const declared = new Map(columns.map(column => [column.name, column]));
    checkSortsShown(spec.viewState.sorts, declared, path);
    const filter = engineFilterAt(spec.viewState.filter, declared, path);
    const rows = shapedRows(snapshot);
    const source = InMemoryGridSource.from<ShapedRow>(rows, rowsOptions(spec, columns));
    source.setColumns(columns);
    source.setSorts(spec.viewState.sorts);
    source.setFilter(filter);
    return Object.freeze({ snapshot, spec, columns, rows, source, pinnedColumnCount: spec.viewState.pinnedColumnCount, ...gatheringOf(spec, columns) });
}

/** @internal The spec's reader reads a sort against every column the input declares, as a server's grid may sort by
 * any; a grid over a Snapshot sorts by those it shows (C#'s GridSource.From refuses the rest by name). */
export function checkSortsShown(sorts: readonly SortSpec[], shown: ReadonlyMap<string, GridColumn<ShapedRow>>, path: string): void {
    sorts.forEach((sort, i) => {
        if (!shown.has(sort.column)) {
            throw new BoardRefusedError(`${path === '' ? '' : `${path}.`}sorts[${i}]`, `The grid sorts by column '${sort.column}', which it does not show.`);
        }
    });
}

/** @internal The spec's filter as the engine compares it, against the columns the grid is built with; a refusal named
 * under the grid's path. Only the conversion is in the try: a refusal of the source's own is not the spec's. */
export function engineFilterAt(filter: GridFilter | undefined, shown: ReadonlyMap<string, GridColumn<ShapedRow>>, path: string): GridFilter | undefined {
    try {
        return engineFilterOf(filter, name => shown.get(name));
    } catch (error) {
        if (!(error instanceof GridViewStateJsonError)) throw error;
        throw refusedAt(error, path);
    }
}

/** A column `column` read with a width, as a bound grid view sizes one again when the user resizes it. */
export function resized(column: GridColumn<ShapedRow>, width: GridColumnWidth): GridColumn<ShapedRow> {
    return Object.freeze({ ...column, width });
}

function shapedColumn(spec: GridViewSpecReading, shown: ShapedColumn, withTime: boolean, locale: string): GridColumn<ShapedRow> {
    const named = { name: shown.column, header: drawnHeader(shown), width: widthOf(spec, shown) };
    // A row that stands for others has no value of the column's kind: its path in the columns grouped by, and its figures
    // (ADR-0801).
    const level = spec.groupBy.indexOf(shown.column);
    const value = (read: (row: ShapedDetailRow) => unknown) => (row: ShapedRow): unknown => {
        switch (row.kind) {
            case 'detail': return read(row);
            case 'group': {
                if (level < 0 || level > row.level) return row.figures.get(shown.column);
                const own = row.path[level];
                return own === null ? blankText : own;
            }
            case 'total': return row.figures.get(shown.column);
            default: return unreachable(row);
        }
    };
    const format = (write: (held: unknown) => string) => (held: unknown): string =>
        held instanceof ShapedFigure ? held.text(locale) : held instanceof MadeText ? held.toString() : write(held);
    // Text and a boolean show as they are, but for a count of them.
    const counted = shown.aggregation === undefined ? {} : { format: format(displayText) };
    switch (shown.kind) {
        case 'text': {
            const at = reader(shown.column, 'text');
            return Object.freeze({ ...named, type: 'text', value: value(row => at(row).valueAt(row.at)), ...counted });
        }
        case 'boolean': {
            const at = reader(shown.column, 'boolean');
            return Object.freeze({ ...named, type: 'boolean', value: value(row => at(row).valueAt(row.at)), ...counted });
        }
        case 'date': {
            const at = reader(shown.column, 'date');
            const code = parsed(shown, codeOf(shown, withTime));
            return Object.freeze({
                ...named, type: 'date', dateType: 'dateTime',
                value: value(row => {
                    const ticks = at(row).valueAt(row.at);
                    return ticks === null ? null : plainDateTimeOf(ticks);
                }),
                format: format(held => code.format(ticksOf(held), locale)),
            });
        }
        case 'decimal': {
            const at = reader(shown.column, 'decimal');
            const code = parsed(shown, codeOf(shown, withTime));
            return Object.freeze({
                ...named, type: 'number',
                value: value(row => {
                    const held = at(row).valueAt(row.at);
                    return held === null ? null : gridNumberOf(held);
                }),
                format: format(held => code.format(numberOf(held), locale)),
                ...toned(shown.tone),
            });
        }
        case 'double': {
            const at = reader(shown.column, 'double');
            const code = parsed(shown, codeOf(shown, withTime));
            return Object.freeze({
                ...named, type: 'number', value: value(row => at(row).valueAt(row.at)), format: format(held => code.format(numberOf(held), locale)),
                ...toned(shown.tone),
            });
        }
        case 'integer': {
            const at = reader(shown.column, 'integer');
            const code = parsed(shown, codeOf(shown, withTime));
            return Object.freeze({
                ...named, type: 'number', value: value(row => at(row).valueAt(row.at)), format: format(held => code.format(integerOf(held), locale)),
                ...toned(shown.tone),
            });
        }
        default: throw new Error(`Internal: ${String(shown.kind satisfies never)} is not a kind.`);
    }
}

type ColumnOf<K extends SnapshotKind> = Extract<SnapshotColumn, { readonly kind: K }>;

// The column `name` of a row's Snapshot, found once per Snapshot rather than once per cell: the rows of one Snapshot,
// or of one page, share it. Its kind was checked when the grid was built, or when the page was.
function reader<K extends SnapshotKind>(name: string, kind: K): (row: ShapedDetailRow) => ColumnOf<K> {
    const is = (column: SnapshotColumn): column is ColumnOf<K> => column.kind === kind;
    let page: Snapshot | undefined;
    let held: ColumnOf<K> | undefined;
    return row => {
        if (held === undefined || row.snapshot !== page) {
            const column = row.snapshot.column(name);
            if (!is(column)) throw new Error(`Internal: column '${name}' is ${column.kind}, and the grid reads it as ${kind}.`);
            page = row.snapshot;
            held = column;
        }
        return held;
    };
}

// The format code a number's or a date's column writes its values through: its own, or its kind's.
function codeOf({ column, kind, format }: ShapedColumn, withTime: boolean): string {
    if (format !== undefined) return format;
    if (kind === 'integer') return integerFormat;
    if (kind === 'date') return withTime ? dateTimeFormat : dateFormat;
    throw new Error(`Internal: the spec's reader lets column '${column}' through without a format.`);
}

/** @internal The code a figure of `shown` by `aggregation` is written through, or, without one, a value of it. */
export function figureCode(shown: ShapedColumn, aggregation: ShapedAggregation | undefined): FormatCode {
    return parsed(shown, aggregation === 'count' ? integerFormat : codeOf(shown, false));
}

function parsed(shown: ShapedColumn, code: string): FormatCode {
    const reading = FormatCode.tryParse(code);
    if ('reason' in reading) throw new BoardRefusedError(shown.column, `Column '${shown.column}': the format code "${code}" ${reading.reason}.`);
    return reading.format;
}

/** @internal Whether a date among the first `rowCount` of `held` has a time. */
export function hasTime(column: SnapshotColumn & { readonly kind: 'date' }, rowCount: number): boolean {
    for (let row = 0; row < rowCount; row++) {
        const ticks = column.valueAt(row);
        if (ticks !== null && ticks % 864_000_000_000n !== 0n) return true;
    }
    return false;
}

function ticksOf(value: unknown): bigint {
    const ticks = typeof value === 'object' && value !== null ? ticksOfTemporal(value) : undefined;
    if (ticks === undefined) throw new TypeError('A Date column writes the dates it reads, and was handed another value.');
    return ticks;
}

// A number column's tone rule (ADR-0721), spread into its column: none where the spec writes no tone. A NaN has no
// sign and is toned none; a Blank is never offered to the rule (ADR-0006). A figure is toned as its column's values are,
// but a count, which has no sign to read (ADR-0801).
function toned(tone: ShapedTone | undefined): { readonly tone?: (value: unknown) => CellTone } {
    if (tone === undefined) return {};
    return {
        tone: (value: unknown): CellTone => {
            if (value instanceof MadeText || (value instanceof ShapedFigure && value.aggregation === 'count')) return 'none';
            const sign = value instanceof ShapedFigure ? (value.result.kind === 'number' ? Math.sign(value.result.number) : 0)
                : typeof value === 'bigint' ? Number(value > 0n) - Number(value < 0n) : Math.sign(numberOf(value));
            return sign < 0 ? 'negative' : sign > 0 && tone === 'sign' ? 'positive' : 'none';
        },
    };
}

function numberOf(value: unknown): number {
    if (typeof value !== 'number') throw new TypeError('A number column writes the numbers it reads, and was handed another value.');
    return value;
}

function integerOf(value: unknown): bigint {
    if (typeof value !== 'bigint') throw new TypeError('An Integer column writes the integers it reads, and was handed another value.');
    return value;
}
