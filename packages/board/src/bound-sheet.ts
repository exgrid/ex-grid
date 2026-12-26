// A Board's sheet view bound to its data (ADR-0800): the Workbook Document the view writes, the rows its Formulas read
// by name as Linked Tables take them, and the Workbook as the user has changed it. C#'s BoundSheetView.

import { BoardRefusedError, type BoardInput, type Snapshot } from '@ex-grid/data';
import { Culture, NumberFormat, Workbook, type SheetMoment, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { BoardSheetChange } from './board-diff';
import type { BoardSheetView } from './board-spec';
import { narrowedPositions, type LinkCondition } from './link-condition';
import { defined } from './must';
import { dateFormat, dateTimeFormat } from './shaped-grid';
import { fitColumns } from './sheet-fit';
import { sameWorkbook, tableRowsOf, writtenBy, type SheetTableRows } from './sheet-workbook';

/** A sheet view, its inputs' rows held as Linked Tables take them, and the Workbook as the user last left it. */
export class BoundSheetView {
    readonly #snapshots: ReadonlyMap<string, Snapshot>;
    readonly #inputs: ReadonlyMap<string, BoardInput>;
    #conditions: readonly LinkCondition[] = [];
    #tables: ReadonlyMap<string, SheetTableRows> | undefined;
    #document: WorkbookDocument;
    #workbook: Workbook | undefined;
    #moved = false;

    /** What kind of view it is. */
    readonly kind = 'sheet';
    /** The view as the Board writes it. */
    readonly view: BoardSheetView;
    /** The Workbook Document the Board writes: its Entries, formats, widths and Frozen Panes, and a Linked Table declared
     * for each input the sheet reads. */
    readonly written: WorkbookDocument;

    /** @internal Made by {@link bindBoard} and {@link bindBoardThrough}. */
    constructor(view: BoardSheetView, inputs: ReadonlyMap<string, BoardInput>, snapshots: ReadonlyMap<string, Snapshot>, locale: string, path: string) {
        this.view = view;
        this.#inputs = inputs;
        this.#snapshots = snapshots;
        this.written = writtenBy(view.sheet, inputs, cultureOf(locale, path));
        this.#document = this.written;
    }

    /** The Workbook Document shown: the Board's, until the user changes it. */
    get document(): WorkbookDocument {
        return this.#document;
    }

    /** Each input's rows, by its name: every row, or, while links narrow the sheet, those they let through; a new map
     * each time they change. */
    get tables(): ReadonlyMap<string, SheetTableRows> {
        // Read when they are first asked for: a Board bound to be checked, or drawn elsewhere, reads no row.
        this.#tables ??= this.#rows();
        return this.#tables;
    }

    /** The user changed the Workbook: what it now is, and whether any of its cells were moved
     * ({@link BoardSheetChange.moved}). */
    edit(document: WorkbookDocument, moved = false): void {
        this.#document = document;
        this.#moved = moved;
        this.#workbook = undefined;
    }

    /** The user's changes, or undefined where the Workbook is as the Board writes it. A width ExSheet gave a column by
     * itself is no change of the user's. */
    get change(): BoardSheetChange | undefined {
        return sameWorkbook(this.#document, this.written) ? undefined : new BoardSheetChange(this.written, this.#document, this.#moved);
    }

    /** @internal Whether a link narrows the rows the sheet reads. */
    get isNarrowed(): boolean {
        return this.#conditions.length > 0;
    }

    /** @internal Shows the rows every one of `conditions` lets through. */
    narrowTo(conditions: readonly LinkCondition[]): void {
        this.#conditions = conditions;
        this.#tables = undefined;
        this.#workbook = undefined;
    }

    /** @internal Reads its inputs' rows again, one of them having new ones (ADR-0806). */
    refresh(): void {
        this.narrowTo(this.#conditions);
    }

    /** The Workbook computed over the rows shown, for what its cells say now; not the one on screen, and not to be
     * changed. TODAY and NOW wait in it, as they do until a screen says the day. */
    computed(): Workbook {
        if (this.#workbook === undefined) {
            const workbook = Workbook.open(this.#document);
            for (const [name, rows] of this.tables) workbook.pushLinkedTable(name, rows);
            this.#workbook = workbook;
        }
        return this.#workbook;
    }

    /**
     * The sheet as a Workbook of its own, computed over the rows shown and with its columns as wide as what they show, for
     * where nothing draws it (ADR-0891): `saveXlsxWorkbook` of `@ex-grid/sheet-xlsx` writes it as an Excel file, on a server too. It
     * is made anew at each call and is the caller's.
     *
     * @param now - The date and time `TODAY` and `NOW` answer: the engine reads no clock. Left out, a cell that reads one
     * waits as `#GETTING_DATA`, which a file cannot hold, and saving it is refused by its address.
     */
    toWorkbook(now?: SheetMoment): Workbook {
        const workbook = Workbook.open(this.#document);
        if (now !== undefined) {
            workbook.nowSource = () => now;
            workbook.setToday(now);
        }
        for (const [name, rows] of this.tables) workbook.pushLinkedTable(name, rows);
        fitColumns(workbook);
        return workbook;
    }

    /** The Number Format the dates of `column` of `table` are read in, or `undefined` for a column of anything else: what
     * `saveXlsxWorkbook` takes as its `linkedTableFormat`, since the rows a sheet reads hold a date as its serial. */
    readonly linkedTableFormat = (table: string, column: string): NumberFormat | undefined => {
        const rows = this.tables.get(table);
        if (rows === undefined) return undefined;
        const at = this.#input(table).shape.columns.findIndex(({ name }) => name === column);
        if (this.#input(table).shape.columns[at]?.kind !== 'date') return undefined;
        return NumberFormat.parse(rows.some(row => row[at]?.kind === 'number' && !Number.isInteger(row[at].number)) ? dateTimeFormat : dateFormat);
    };

    /** The columns of the inputs that hold a value no sheet number is, shown as `#NUM!`, each with how many: an integer
     * of more than fifteen digits, a double that is not finite, a date before 1900 (ADR-0800). */
    get unheld(): readonly { readonly column: string; readonly count: number }[] {
        return [...this.tables].flatMap(([name, rows]) => this.#input(name).shape.columns.flatMap((column, c) => {
            let count = 0;
            for (const row of rows) if (row[c]?.isError === true) count++;
            return count === 0 ? [] : [{ column: `${name}[${column.name}]`, count }];
        }));
    }

    #rows(): ReadonlyMap<string, SheetTableRows> {
        return new Map(this.view.data.map(name => {
            const snapshot = defined(this.#snapshots.get(name), `input '${name}'`);
            return [name, tableRowsOf(this.#input(name), snapshot, this.#conditions.length === 0 ? undefined : narrowedPositions(snapshot, this.#conditions))];
        }));
    }

    #input(name: string): BoardInput {
        return defined(this.#inputs.get(name), `input '${name}'`);
    }
}

function cultureOf(locale: string, path: string): Culture {
    try {
        return Culture.of(locale);
    } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw new BoardRefusedError(path, `A sheet cannot be written in '${locale}': ExSheet holds no culture for it.`, { cause: error });
    }
}
