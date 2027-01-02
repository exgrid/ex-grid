// The Sheets ExSheet holds, in order, under one culture, with one dependency graph across them (C#'s Workbook.cs and
// its partials, WorkbookChange and WorkbookStep; CONTEXT.md, ADR-0331).
import { overlaps } from '../../shared/src/cell-ranges';
import { CellAddress } from './cell-address';
import type { AnnotatedCell } from './annotation';
import { CellRange } from './cell-range';
import { NormalFont } from './cell-format';
import type { Culture } from './culture';
import { checkCustomFunctions, declareCustomFunctions, type CustomFunction, type CustomFunctionCall, type CustomFunctionFailure, type DeclaredCustomFunction } from './custom-function';
import { DeclaredFunction } from './declared-function';
import type { DataValidation } from './data-validation';
import { serialFromDate, daysInMonth } from './date-serial';
import { equalsIgnoreCase, ignoreCaseKey } from './dotnet';
import { Entry } from './entry';
import { elementAt } from './must';
import type { SheetDay, SheetMoment } from './formulas/cell-reader';
import type { CustomAnswer } from './formulas/functions/custom';
import { readsItself, whyNotADefinedName, whyNotStoodFor, type HeldName } from './formulas/defined-name';
import type { Node } from './formulas/nodes';
import type { Reference } from './formulas/reference';
import { FormulaSyntaxError } from './formula-syntax-error';
import { sameInstances, Sheet, type AddressedState, type AutoFilterState, type LinkedTable, type Rewritten, type SettledReaders, type SheetRules, type TableState } from './sheet';
import { SheetAutoFilter, type AutoFilterCriterion } from './auto-filter';
import { HiddenPositions } from './hidden-positions';
import { SheetCell, SheetCellSet } from './sheet-cell';
import { SheetChange, SheetRefusal, SheetRefusedError } from './sheet-change';
import { isTabColour, SheetDocument, sheetDocumentOf } from './sheet-document';
import { SheetEdit, WorkbookEdit, type WorkbookEditDone } from './sheet-edit';
import type { CellState } from './cell-format-change';
import { checkFrozenPanes, SheetSize } from './sheet-size';
import { quoteSheetName } from './formulas/reference';
import { Value } from './value';
import { StructuredReference } from './formulas/structured-reference';
import {
    absoluteReference, cellsOf, dataRows, grown, namedByHeader, whyNotASheetTableName, whyNotATable, withoutHolder, type HeldTable, type SheetTable,
} from './sheet-table';
import { WorkbookDocument } from './workbook-document';

/** What a Workbook defines for its Formulas to read by name. Never changed in place. @internal */
export interface HeldNames {
    /** The Defined Names, in Excel's order: by name, without regard to case. */
    readonly names: readonly HeldName[];
    /** The Sheet Tables, in the order they were defined. */
    readonly tables: readonly HeldTable[];
}

/** A Defined Name of a Workbook (CONTEXT.md, ADR-0832). */
export interface DefinedName {
    /** The name, in the case it is defined in. */
    readonly name: string;
    /** The name of the Sheet whose own name it is, or `undefined` for one every Sheet reads. */
    readonly sheet: string | undefined;
    /** The Formula it stands for, beginning with `=`: every Reference in it is absolute and names its Sheet. */
    readonly refersTo: string;
    /** Whether it is hidden, as Excel hides a name from Name Manager: Formulas read it, and nothing offers it. Not, where left out. */
    readonly hidden?: boolean;
}

/** What a rename did, and the Formulas it rewrote on every Sheet, as they were, for undoing it. @internal */
export interface SheetRename {
    readonly change: SheetChange;
    readonly oldName: string;
    readonly rewritten: Rewritten;
    readonly namesBefore: HeldNames;
}

/** The largest seed: a seed is an unsigned 64-bit integer, as C#'s ulong holds it (ADR-0180). */
const maxSeed = (1n << 64n) - 1n;

/** The number at the end of a copy's name, which a copy of the copy replaces: ` (2)`. */
const copyNumber = / \([0-9]+\)$/u;

/**
 * The Sheets ExSheet holds, in order, under one culture, with one dependency graph across them (CONTEXT.md, ADR-0331).
 * A Formula on one Sheet reads another's cells by qualifying a Reference with its name (`=Sheet2!A1`), and a change on
 * any Sheet recalculates what depends on it on every Sheet, publishing the new Values only when that whole
 * recalculation has completed (ADR-0047). Linked Tables are declared on the Workbook, and read from any of its Sheets.
 * Changed and read by one caller at a time.
 */
export class Workbook {
    /**
     * Whether an Unread Cell, or a Number Format the engine does not read, has been held on any of its Sheets (ADR-0835):
     * until one has, no cell has an `unreadMark`, and nothing asks for them. It never goes back. @internal
     */
    hasHeldUnread = false;

    readonly #sheets: Sheet[] = [];

    /** Who reads the Workbook a part at a time, told before it changes (ADR-0980). */
    readonly #readers = new Set<() => void>();

    /** What a Workbook operation under way has changed on the Sheets it did not start on; `undefined` when none is under way. */
    #collected: Map<Sheet, SheetChange[]> | undefined;

    /** Whether the Workbook operation under way has changed which Sheets the Workbook holds, their order or their names. */
    #reshaped = false;

    /**
     * How many Sheets the Workbook has made since it was created or opened, which numbers a new Sheet
     * (`nextSheetNumber`), as Excel's count does: an opened one has made none; a new one has made the Sheets it starts with.
     */
    #sheetsMade: number;

    #shown: Sheet;

    /** How deep the operations under way are nested: one operation counts as one change, however many steps it takes. */
    #operationDepth = 0;

    /** Whether the operation under way has counted its change already. */
    #operationCounted = false;

    #today: SheetDay | undefined;
    #seed: bigint | undefined;

    /** The Custom Functions declared, by folded name (ADR-0843). */
    #custom: ReadonlyMap<string, DeclaredCustomFunction> = new Map();

    #customList: readonly DeclaredFunction[] = [];

    #volatileCustom: readonly string[] = [];

    readonly #customFailures = new Map<string, CustomFunctionFailure>();

    /** Whether the application's code is being called, when the Workbook takes no change. */
    #runningCustom = false;
    #changes = 0;

    /** The Workbook's declared culture, which every one of its Sheets reads and shows under (ADR-0048, ADR-0331). */
    readonly culture: Culture;

    #size: SheetSize;
    #normalFont = NormalFont.default;

    /** Counts what may have moved the look of a cell with Conditional Formats; whether it moved since the operation under way began. */
    #looksVersion = 0;
    // While an entry is tried and taken back (`judgeEntry`).
    #trying = false;
    #looksMoved = false;
    #settled: SettledReaders | undefined;
    #held: HeldNames = { names: [], tables: [] };

    /** The names of `names` by their key without regard to case, made again when the names are others. */
    #nameIndex: { readonly names: readonly HeldName[]; readonly index: ReadonlyMap<string, readonly HeldName[]> } | undefined;

    /** The Linked Tables' state, which every Sheet of the Workbook reads, by name read without regard to case (ADR-0331). @internal */
    readonly tables = new Map<string, TableState>();

    /**
     * Where the engine reads the current moment for `NOW`: the date and time of day in the Workbook's zone, or
     * `undefined` while it is not known, when `NOW` is `#GETTING_DATA` (ADR-0124). The engine reads no clock itself; it
     * calls this once at the start of each recalculation, so every `NOW` on every Sheet in one recalculation answers the
     * same moment. Unset, the default, leaves `NOW` waiting.
     */
    nowSource: (() => SheetMoment | undefined) | undefined;

    /**
     * A Workbook of empty Sheets named `sheetNames`, in that order — one, `Sheet1`, when none are given — whose constants
     * are read and whose Values are shown under `culture` (ADR-0048). Throws a RangeError when no name is given, a name
     * is not one a Sheet can have (`Sheet.isValidName`), or two names are the same without regard to case. Every Sheet
     * holds `size`, Excel's unless given (ADR-0460).
     */
    constructor(culture: Culture, sheetNames: Iterable<string> = [Sheet.defaultName], size: SheetSize = SheetSize.excel) {
        this.culture = culture;
        this.#size = size;
        for (const name of sheetNames) {
            Sheet.checkName(name);
            if (this.find(name) !== undefined) throw new RangeError(`Two Sheets cannot both be named '${name}'.`);
            this.#sheets.push(new Sheet(this, name));
        }
        const first = this.#sheets[0];
        if (first === undefined) throw new RangeError('A Workbook holds at least one Sheet.');
        this.#shown = first;
        this.#sheetsMade = this.#sheets.length;
    }

    /**
     * Opens a Workbook Document: a Workbook in the document's culture, with its Sheets in order, the Sheet it shows
     * shown, its Linked Tables declared and waiting for their first snapshot, and each Sheet's Entries, Cell Formats and
     * column widths, with every Value computed again (ADR-0048, ADR-0049, ADR-0331). A Sheet Document opens as a
     * Workbook of that one Sheet. The culture of the caller plays no part. Every Sheet holds `size`, Excel's unless given,
     * and a document with an Entry or an Annotation past it is refused with a `RangeError` naming the first such cell, never opened
     * without it (ADR-0460).
     */
    static open(document: WorkbookDocument | SheetDocument, size: SheetSize = SheetSize.excel): Workbook {
        const sheets = document instanceof SheetDocument ? [document] : document.sheets;
        for (const sheet of sheets) {
            // The first in address order, whatever order the document lists its cells in, as `resize` names one.
            const past = sheet.cells.filter(cell => cell.entry !== undefined && !size.contains(cell.address))
                .map(cell => cell.address).toSorted((a, b) => a.compareTo(b))[0];
            if (past !== undefined) throw new RangeError(Workbook.#pastSize(sheet.name, past, size));
            Workbook.#checkAnnotations(sheet, size);
        }
        if (document instanceof SheetDocument) {
            const workbook = new Workbook(SheetDocument.resolveCulture(document.culture), [document.name], size);
            workbook.#normalFont = document.normalFont;
            const sheet = workbook.#first;
            // Declared before any Formula is computed: a reader shows #GETTING_DATA, never #NAME? (ADR-0049).
            for (const table of document.linkedTables) sheet.declare(table.name, table.columns, table.keyColumns);
            sheet.openFormats(document);
            // Its only Sheet is the one shown, though the document says it was hidden among others (ADR-0735 section 1).
            sheet.setSheetHidden(false);
            workbook.#openTables(sheet, document);
            workbook.#openNames(document.names);
            sheet.openEntries(document);
            workbook.opened();
            return workbook;
        }
        const workbook = new Workbook(SheetDocument.resolveCulture(document.culture), document.sheets.map(s => s.name), size);
        workbook.#normalFont = document.normalFont;
        for (const table of document.linkedTables) workbook.#first.declare(table.name, table.columns, table.keyColumns);
        document.sheets.forEach((sheet, i) => workbook.#sheetAt(i).openFormats(sheet));
        document.sheets.forEach((sheet, i) => { workbook.#openTables(workbook.#sheetAt(i), sheet); });
        workbook.#openNames(document.names);
        document.sheets.forEach((sheet, i) => workbook.#sheetAt(i).openEntries(sheet));
        const shown = workbook.find(document.shown);
        if (shown === undefined) throw new Error('Internal: a Workbook Document shows one of its Sheets.');
        workbook.#shown = shown;
        workbook.opened();
        return workbook;
    }

    /**
     * The typeface and the size of text whose Font names neither (CONTEXT.md, Normal Font; ADR-0875): Calibri 11, unless the
     * document the Workbook was opened from says otherwise.
     */
    get normalFont(): NormalFont {
        return this.#normalFont;
    }

    /** How many rows and columns every Sheet of the Workbook holds (ADR-0460): Excel's unless one was given. */
    get size(): SheetSize {
        return this.#size;
    }

    /**
     * Gives every Sheet another size (ADR-0460). A size that would leave an Entry past it is refused with a `RangeError`
     * naming the first such cell, and the Workbook keeps the size it had. Every spilled array is laid out again against
     * the new edge: one that no longer fits shows `#SPILL!`, and one that now fits spills. It is not an operation a user
     * undoes.
     */
    resize(size: SheetSize): WorkbookChange {
        const shown = this.#shown;
        if (size.equals(this.#size)) return this.collectOn(shown, () => SheetChange.none);
        for (const sheet of this.#sheets) {
            // In address order, so the cell named is the first.
            const past = sheet.entryAddresses.find(address => !size.contains(address));
            if (past !== undefined) throw new RangeError(Workbook.#pastSize(sheet.name, past, size));
            Workbook.#checkAnnotations(sheet, size);
        }
        this.#tellReaders();
        this.#size = size;
        const anchors = new SheetCellSet(this.#sheets.flatMap(sheet => sheet.anchors));
        return this.collectOn(shown, () => (anchors.size === 0 ? SheetChange.none : shown.recalculateCells(anchors)));
    }

    // Nothing is held past the size, what somebody wrote about a cell included (ADR-0460, ADR-0776).
    static #checkAnnotations({ name, annotations }: { readonly name: string; readonly annotations: readonly AnnotatedCell[] }, size: SheetSize): void {
        const past = annotations.find(({ address }) => !size.contains(address));
        if (past !== undefined) throw new RangeError(Workbook.#pastSize(name, past.address, size, 'has a note or a comment'));
    }

    static #pastSize(sheet: string, address: CellAddress, size: SheetSize, holds = 'holds an Entry'): string {
        return `${quoteSheetName(sheet)}!${address.toString()} ${holds}, and a Sheet of ${String(size.rows)} rows by ${String(size.columns)} columns ends at ${size.lastCell.toString()}.`;
    }

    get #first(): Sheet {
        return this.#sheetAt(0);
    }

    #sheetAt(index: number): Sheet {
        const sheet = this.#sheets[index];
        if (sheet === undefined) throw new Error(`Internal: the Workbook has no Sheet at ${String(index)}.`);
        return sheet;
    }

    /**
     * The Sheet named `sheet` as a Sheet Document: the Workbook's culture, the Sheet's name, the Linked Tables'
     * declarations, its Entries, Cell Formats and column widths — never its Values, nor a table's rows. A Reference to
     * another Sheet is kept as it is written, so opened on its own it reads `#REF!`. Throws a RangeError when no Sheet
     * is named so.
     */
    toSheetDocument(sheet: string): SheetDocument {
        const named = this.#named(sheet);
        return sheetDocumentOf(named, undefined, this.names.filter(n => n.sheet === undefined || n.sheet === named.name));
    }

    /**
     * The Workbook as a Workbook Document: its culture, the Sheet shown, its Linked Tables' declarations, and each Sheet
     * as a Sheet Document records one, in order — never a Value, nor a table's rows (ADR-0331).
     */
    toDocument(): WorkbookDocument {
        return new WorkbookDocument(this.culture.name, this.#shown.name, this.#first.tableDeclarations, this.#sheets.map(s => sheetDocumentOf(s, [])), this.names, this.normalFont);
    }

    /**
     * The Sheet shown: the one whose tab is selected (ADR-0331). Showing another Sheet changes nothing a step records.
     * Setting a Sheet that is not one of this Workbook's, or one that is hidden (ADR-0735), throws a RangeError.
     */
    get shown(): Sheet {
        return this.#shown;
    }

    set shown(sheet: Sheet) {
        if (!this.#sheets.includes(sheet)) throw new RangeError("The Sheet is not one of this Workbook's.");
        if (sheet.isHidden) throw new RangeError(`The Sheet '${sheet.name}' is hidden, and a hidden Sheet is not shown (ADR-0735).`);
        this.#shown = sheet;
    }

    /** The Sheets, in the order their tabs stand. Change one through `do`. */
    get sheets(): readonly Sheet[] {
        return this.#sheets;
    }

    /** The typefaces the Workbook's cells, rows and columns name (ADR-0875), each once without regard to case, in the order met; the Normal Font's is not among them. */
    get fontNames(): readonly string[] {
        const names = new Map<string, string>();
        for (const sheet of this.#sheets) {
            for (const name of sheet.namedFonts()) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
        }
        return Object.freeze([...names.values()]);
    }

    /** The Sheet named `name`, without regard to case, as a Reference's qualifier names one; `undefined` when none is. */
    find(name: string): Sheet | undefined {
        return this.#sheets.find(sheet => equalsIgnoreCase(sheet.name, name));
    }

    /** The Linked Tables declared, in the order they were first declared (ADR-0049). */
    get linkedTables(): LinkedTable[] {
        return this.#first.linkedTables;
    }

    /**
     * The current snapshot of the Linked Table named `name`, without regard to case, column by column in the order the
     * columns are declared, each holding one Value per row (`undefined` for a blank); `undefined` while it waits. A later
     * snapshot replaces it whole. Throws when no table of that name is declared.
     */
    linkedTableColumns(name: string): readonly (readonly (Value | undefined)[])[] | undefined {
        const table = this.tables.get(ignoreCaseKey(name));
        if (table === undefined) throw new Error(`No Linked Table named '${name}' is declared.`);
        return table.data;
    }

    // ---- Defined Names (Workbook.Names.cs; ADR-0832) ----

    /** The Workbook's Defined Names, by name without regard to case, the Workbook's own before a Sheet's. Change them through `do`. */
    get names(): DefinedName[] {
        return this.#held.names.map(n => ({ name: n.name, sheet: n.scope?.name, refersTo: definedText(n), ...(n.hidden ? { hidden: true } : {}) }));
    }

    /**
     * The place the Defined Name `name` stands for as a Formula on the Sheet named `sheet` reads it — the Sheet's own name
     * before the Workbook's — or `undefined` where no such name is defined, or it stands for anything but one Reference to
     * cells of one Sheet. `name` may be qualified (`Sheet1!Rate`).
     */
    rangeOfName(name: string, sheet: string): { readonly sheet: Sheet; readonly range: CellRange } | undefined {
        const from = this.#named(sheet);
        if (!name.includes('!') && whyNotADefinedName(name) !== undefined) return undefined;
        let node: Node | undefined;
        try {
            node = Entry.fromFormula(`=${name}`).parsed;
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- text that is no name is asked here, and names no place
            if (e instanceof FormulaSyntaxError) return undefined;
            throw e;
        }
        const refersTo = node?.kind !== 'name' ? undefined : this.findName(node.name, node.sheetName, from)?.refersTo.parsed;
        if (refersTo?.kind !== 'reference' || refersTo.reference.isThreeD || refersTo.reference.spilled) return undefined;
        const target = refersTo.reference.sheetName === undefined ? undefined : this.find(refersTo.reference.sheetName);
        if (target === undefined) return undefined;
        const { row1, column1, row2, column2 } = refersTo.reference.area;
        return { sheet: target, range: new CellRange(new CellAddress(row1, column1), new CellAddress(row2, column2)) };
    }

    /** The names a Formula on `sheet` reads unqualified, those hidden left out: each that Sheet's own or the Workbook's. @internal */
    namesOffered(sheet: Sheet): string[] {
        return this.#held.names.filter(n => !n.hidden && this.findName(n.name, undefined, sheet) === n).map(n => n.name);
    }

    /** The names as the Workbook holds them. @internal */
    get heldNames(): HeldNames {
        return this.#held;
    }

    /** What a name reads on `from`: that Sheet's own, else the Workbook's; qualified, the named Sheet's own, else the Workbook's. @internal */
    findName(name: string, qualifier: string | undefined, from: Sheet | undefined): HeldName | undefined {
        if (this.#held.names.length === 0) return undefined;
        if (this.#nameIndex?.names !== this.#held.names) this.#nameIndex = { names: this.#held.names, index: indexOfNames(this.#held.names) };
        return this.#findAmong(this.#nameIndex.index, name, qualifier, from);
    }

    #findAmong(index: ReadonlyMap<string, readonly HeldName[]>, name: string, qualifier: string | undefined, from: Sheet | undefined): HeldName | undefined {
        const same = index.get(ignoreCaseKey(name));
        if (same === undefined) return undefined;
        const scope = qualifier === undefined ? from : this.find(qualifier);
        if (qualifier !== undefined && scope === undefined) return undefined;
        return same.find(n => n.scope !== undefined && n.scope === scope) ?? same.find(n => n.scope === undefined);
    }

    // ---- Sheet Tables (Workbook.Tables.cs; ADR-0833) ----

    /**
     * The Sheet Table named `name`, without regard to case, and the Sheet it is on; `undefined` where none is named so.
     * Define and change one through `do`.
     */
    findTable(name: string): { readonly sheet: Sheet; readonly table: SheetTable } | undefined {
        const held = this.#tableNamed(name);
        return held === undefined ? undefined : { sheet: held.sheet, table: withoutHolder(held) };
    }

    /** `name` with the first number from 2 after it that no table, Defined Name or Linked Table has. */
    #freeTableName(name: string): string {
        for (let n = 2; ; n++) {
            const free = `${name}${String(n)}`;
            if (this.#tableNamed(free) === undefined && !this.tables.has(ignoreCaseKey(free)) && !this.#held.names.some(h => equalsIgnoreCase(h.name, free))) return free;
        }
    }

    #tableNamed(name: string): HeldTable | undefined {
        return this.#held.tables.find(t => equalsIgnoreCase(t.name, name));
    }

    /** The table named `name`, or for no name the one that holds `at` on `sheet`. @internal */
    tableRead(name: string, sheet: Sheet, at: CellAddress): HeldTable | undefined {
        if (this.#held.tables.length === 0) return undefined;
        return name.length > 0 ? this.#tableNamed(name) : this.#held.tables.find(t => t.sheet === sheet && t.range.contains(at));
    }

    /**
     * Why no table can be named `name` over `range` of `sheet`, or `undefined` when one can: it is no name, another table,
     * a Defined Name or a Linked Table has it, the range is no table's, or it shares cells with another table, a Merged Cell or an array's.
     * `replacing` is the table whose place it takes. @internal
     */
    whyNotTable(table: Omit<HeldTable, 'id'>, replacing?: HeldTable): string | undefined {
        const { name, sheet, range } = table;
        const others = this.#held.tables.filter(t => t !== replacing);
        const why = whyNotASheetTableName(name);
        if (why !== undefined) return why;
        if (others.some(t => equalsIgnoreCase(t.name, name))) return `A table of the Workbook is already named '${name}'.`;
        if (this.#held.names.some(n => equalsIgnoreCase(n.name, name))) return `'${name}' is a Defined Name of the Workbook.`;
        if (this.tables.has(ignoreCaseKey(name))) return `'${name}' is a Linked Table's name.`;
        const whyNot = whyNotATable(range, table.columns, table.hasHeaders, table.hasTotals);
        if (whyNot !== undefined) return whyNot;
        const other = others.find(t => t.sheet === sheet && overlaps(t.range, range));
        if (other !== undefined) return `${range.toString()} shares cells with the table '${other.name}'.`;
        const [merged] = sheet.mergedCells.touching(range);
        if (merged !== undefined) return `${range.toString()} holds a part of the Merged Cell ${merged.toString()}, which a table does not (ADR-0877).`;
        return sheet.holdsSpill(range) ? `${range.toString()} holds a Formula's array, which a table does not.` : undefined;
    }

    /**
     * Does `operation`, an edit on `sheet`, and what the Sheet Tables then do of their own: a column named again by its
     * header cell, the Formulas that read a column or a table that has gone rewritten, and a row or a column typed beside a
     * table taken into it. @internal
     */
    followingTables<T>(sheet: Sheet, edit: SheetEdit, operation: () => T): { readonly done: T; readonly followed: TablesFollowed | undefined } {
        const before = this.#held;
        const room = new Map(before.tables.filter(t => t.sheet === sheet && edit.typesEntries && !sheet.isProtected).map(t => [t.id, sheet.roomBeside(t, edit.ranges)] as const));
        const done = operation();
        if (before.tables.length === 0 && this.#held.tables.length === 0) return { done, followed: undefined };
        return { done, followed: this.#follow(sheet, before, room, edit.insertedRows) };
    }

    #follow(sheet: Sheet, before: HeldNames, room: ReadonlyMap<symbol, TableRoom>, insertedRows: readonly [number, number] | undefined): TablesFollowed | undefined {
        const from = this.#sheets.includes(sheet) ? sheet : this.#first;
        const now = this.#held;
        const writes = new Map<Sheet, Map<number, AddressedState>>();
        const write = (on: Sheet, address: CellAddress, state: CellState): void => {
            let list = writes.get(on);
            if (list === undefined) writes.set(on, list = new Map<number, AddressedState>());
            list.set(address.key, { address, state });
        };
        const stateAt = (on: Sheet, address: CellAddress): CellState => writes.get(on)?.get(address.key)?.state ?? on.recordedAt(address);
        const filters: { readonly sheet: Sheet; readonly before: AutoFilterState; readonly after: AutoFilterState }[] = [];
        const renamed = new Map<symbol, ReadonlyMap<string, string>>();
        const tables = now.tables.map(table => {
            if (table.sheet !== sheet) return table;
            let next = table;
            const beside = room.get(table.id);
            if (beside !== undefined) next = this.#grownInto(next, beside);
            if (next.hasHeaders) {
                const header = next.range.first;
                const texts = next.columns.map((_, i) => sheet.headerText(new CellAddress(header.row, header.column + i)));
                const columns = namedByHeader(texts, next.columns);
                const names = new Map<string, string>();
                columns.forEach((column, i) => {
                    const was = elementAt(next.columns, i);
                    if (was !== '' && was !== column) names.set(ignoreCaseKey(was), column);
                    const address = new CellAddress(header.row, header.column + i);
                    const entry = Entry.fromValue(Value.fromText(column));
                    if (!Entry.same(sheet.getEntry(address), entry)) write(sheet, address, sheet.recordedAt(address).withEntry(entry));
                });
                if (names.size > 0) renamed.set(next.id, names);
                if (columns.some((column, i) => column !== next.columns[i])) next = { ...next, columns };
            } else if (next.columns.includes('')) {
                next = { ...next, columns: namedByHeader(next.columns, next.columns) };
            }
            // The rows it took in, and the rows inserted inside it, hold each column's own Formula.
            const [, last] = dataRows(next);
            const [, lastBefore] = dataRows(table);
            const [firstNew, lastNew] = last > lastBefore ? [lastBefore + 1, last] : insertedRows ?? [0, -1];
            this.#fillColumns(next, firstNew, lastNew, last > lastBefore, write);
            const filter = sheet.autoFilterState;
            if (next !== table && filter.filter !== undefined && !next.range.equals(table.range) && filter.filter.range.equals(filterRange(table))) {
                filters.push({ sheet, before: filter, after: { filter: SheetAutoFilter.of(filterRange(next), filter.filter.criteria), filtered: filter.filtered } });
            }
            return next;
        });
        const held: HeldNames = tables.some((t, i) => t !== now.tables[i]) ? { ...now, tables } : now;
        const gone = new Set(before.tables.filter(t => !held.tables.some(h => h.id === t.id)).map(t => ignoreCaseKey(t.name)));
        for (const t of held.tables) gone.delete(ignoreCaseKey(t.name));
        const spelled = this.#respelled(held, gone, renamed, (on, address) => stateAt(on, address).entry, (on, address, entry) => { write(on, address, stateAt(on, address).withEntry(entry)); });
        if (spelled === now && writes.size === 0 && filters.length === 0) return undefined;
        const cells = [...writes].map(([on, list]) => ({ sheet: on, before: on.record([...list.values()].map(s => s.address)), after: [...list.values()] }));
        const put = (names: HeldNames, which: 'before' | 'after'): SheetChange => {
            for (const f of filters) f.sheet.setAutoFilterState(f[which]);
            const changes = [this.setNames(from, names)];
            for (const each of cells) {
                const change = each.sheet.restore(each[which]);
                if (each.sheet === from) changes.push(change);
                else this.collect(each.sheet, change);
            }
            const change = SheetChange.merge(changes);
            if (from === sheet) return change;
            this.collect(from, change);
            return SheetChange.none;
        };
        return { change: put(spelled, 'after'), undo: () => put(now, 'before'), redo: () => put(spelled, 'after') };
    }

    /** The table with the rows typed below it and the columns typed beside its header taken in, as Excel takes them (ADR-0833). */
    #grownInto(table: HeldTable, room: TableRoom): HeldTable {
        const { sheet } = table;
        const free = (range: CellRange): boolean => !this.#held.tables.some(t => t !== table && t.sheet === sheet && overlaps(t.range, range))
            && sheet.mergedCells.touching(range).length === 0 && !sheet.holdsSpill(range);
        const { first, last } = table.range;
        let rows = 0;
        const row = (at: number): CellRange => new CellRange(new CellAddress(at, first.column), new CellAddress(at, last.column));
        // A row of Formulas alone is a total typed under the table: taken in, it would be counted in itself.
        while (rows < room.rows && sheet.holdsConstant(row(last.row + rows + 1)) && free(row(last.row + rows + 1))) rows++;
        if (rows > 0) return grown(table, rows, []);
        let columns = 0;
        const column = (at: number): CellRange => new CellRange(new CellAddress(first.row, at), new CellAddress(last.row, at));
        while (columns < room.columns && sheet.holdsConstant(new CellRange(new CellAddress(first.row, last.column + columns + 1))) && free(column(last.column + columns + 1))) columns++;
        return columns === 0 ? table : grown(table, 0, Array.from({ length: columns }, () => ''));
    }

    /** Fills rows new to a table with the Formula every other row of a column holds, moved as a copy moves it, and with its row's format where they came from below. */
    #fillColumns(table: HeldTable, firstNew: number, lastNew: number, formats: boolean, write: (sheet: Sheet, address: CellAddress, state: CellState) => void): void {
        const [from, to] = dataRows(table);
        const { sheet } = table;
        if (lastNew < firstNew || firstNew < from || lastNew > to || to - from === lastNew - firstNew) return;
        const model = firstNew > from ? from : lastNew + 1;
        const beside = firstNew > from ? firstNew - 1 : lastNew + 1;
        for (let i = 0; i < table.columns.length; i++) {
            const column = table.range.first.column + i;
            const formula = sheet.getEntry(new CellAddress(model, column));
            let calculated = formula?.isFormula === true;
            for (let row = from; row <= to && calculated; row++) {
                if (row < firstNew || row > lastNew) calculated = Entry.same(sheet.getEntry(new CellAddress(row, column)), formula?.movedBy(row - model, 0));
            }
            for (let row = firstNew; row <= lastNew; row++) {
                const address = new CellAddress(row, column);
                let state = sheet.recordedAt(address);
                if (formats && !sheet.isFormatted(address)) state = sheet.recordedAt(new CellAddress(beside, column)).withEntry(state.entry);
                if (calculated && state.entry === undefined) state = state.withEntry(formula?.movedBy(row - model, 0));
                if (!state.sameRecord(sheet.recordedAt(address))) write(sheet, address, state);
            }
        }
    }

    /**
     * The names of `held`, and every Formula, with the columns of `renamed` tables spelled anew and what reads a table of
     * `gone` written `#REF!`; each Formula that changes is given to `write`.
     */
    #respelled(held: HeldNames, gone: ReadonlySet<string>, renamed: ReadonlyMap<symbol, ReadonlyMap<string, string>>,
        entryAt: (sheet: Sheet, address: CellAddress) => Entry | undefined, write: (sheet: Sheet, address: CellAddress, entry: Entry) => void): HeldNames {
        if (gone.size === 0 && renamed.size === 0) return held;
        const spell = (sheet: Sheet | undefined, address: CellAddress | undefined) => (reference: StructuredReference): string | undefined => {
            if (gone.has(ignoreCaseKey(reference.table))) return '#REF!';
            const table = held.tables.find(t => (reference.table.length > 0 ? equalsIgnoreCase(t.name, reference.table) : t.sheet === sheet && address !== undefined && t.range.contains(address)));
            const names = table === undefined ? undefined : renamed.get(table.id);
            return names === undefined ? undefined : reference.of(reference.table, column => names.get(ignoreCaseKey(column)) ?? column).write();
        };
        const bare = () => (name: string): string | undefined => (gone.has(ignoreCaseKey(name)) ? '#REF!' : undefined);
        return this.#spellTables(held, spell, bare, entryAt, write);
    }

    #spellTables(held: HeldNames, spell: (sheet: Sheet | undefined, address: CellAddress | undefined) => (reference: StructuredReference) => string | undefined,
        bare: (sheet: Sheet | undefined) => (name: string) => string | undefined, entryAt: (sheet: Sheet, address: CellAddress) => Entry | undefined,
        write: (sheet: Sheet, address: CellAddress, entry: Entry) => void): HeldNames {
        for (const sheet of this.#sheets) {
            for (const { address } of sheet.formulaEntries()) {
                const entry = entryAt(sheet, address);
                if (entry === undefined) continue;
                const spelled = Entry.respelled(entry, spell(sheet, address), bare(sheet));
                if (spelled !== entry) write(sheet, address, spelled);
            }
        }
        const names = held.names.map(n => {
            const refersTo = Entry.respelled(n.refersTo, spell(undefined, undefined), bare(undefined));
            return refersTo === n.refersTo ? n : { ...n, refersTo };
        });
        return names.some((n, i) => n !== held.names[i]) ? { ...held, names } : held;
    }

    /**
     * Holds `table` in the place of `was` — a table defined, named or shaped anew, or, `undefined`, made a range again — with
     * the Formulas that read it by name spelled for it: what changed on its Sheet. @internal
     */
    setTable(sheet: Sheet, was: HeldTable | undefined, table: HeldTable | undefined): { change: SheetChange; undo: () => SheetChange; redo: () => SheetChange } {
        const before = this.#held;
        const tables = was === undefined ? [...before.tables, ...(table === undefined ? [] : [table])] : before.tables.flatMap(t => (t !== was ? [t] : table === undefined ? [] : [table]));
        let after: HeldNames = { ...before, tables };
        const writes = new Map<Sheet, AddressedState[]>();
        if (was !== undefined && (table === undefined || table.name !== was.name)) {
            const reads = (name: string, on: Sheet | undefined, address: CellAddress | undefined): boolean =>
                (name.length > 0 ? equalsIgnoreCase(name, was.name) : on === was.sheet && address !== undefined && was.range.contains(address));
            // Made a range again, what read it reads its cells, as Excel's Convert to Range leaves them.
            const asCells = (reference: StructuredReference, on: Sheet | undefined, address: CellAddress | undefined): string => {
                const cells = cellsOf(was, reference, on, address?.row);
                if (cells === 'refused') return '#REF!';
                if (!(cells instanceof CellRange)) return cells;
                const written = absoluteReference(cells, on === was.sheet ? undefined : was.sheet.name);
                return (reference.rows === 'thisRow' ? written.with({ row1Absolute: false, row2Absolute: false }) : written).write();
            };
            after = this.#spellTables(after,
                (on, address) => reference => (!reads(reference.table, on, address) ? undefined
                    : table === undefined ? asCells(reference, on, address) : reference.of(reference.table.length === 0 ? '' : table.name).write()),
                on => name => (!equalsIgnoreCase(name, was.name) ? undefined
                    : table === undefined ? asCells(new StructuredReference(name, undefined, undefined, undefined), on, undefined) : table.name),
                (on, address) => on.getEntry(address),
                (on, address, entry) => {
                    const state = { address, state: on.recordedAt(address).withEntry(entry) };
                    const list = writes.get(on);
                    if (list === undefined) writes.set(on, [state]);
                    else list.push(state);
                });
        }
        const cells = [...writes].map(([on, list]) => ({ sheet: on, before: on.record(list.map(s => s.address)), after: list }));
        const put = (names: HeldNames, which: 'before' | 'after'): SheetChange => {
            sheet.countChange();
            const changes = [this.setNames(sheet, names)];
            for (const each of cells) {
                const change = each.sheet.restore(each[which]);
                if (each.sheet === sheet) changes.push(change);
                else this.collect(each.sheet, change);
            }
            return SheetChange.merge(changes);
        };
        return { change: put(after, 'after'), undo: () => put(before, 'before'), redo: () => put(after, 'after') };
    }

    /** Holds `names` without reading any Formula again, for an operation that then does. @internal */
    holdNames(names: HeldNames): void {
        if (names === this.#held) return;
        this.#held = names;
        // A rule's Formula may read one (ADR-0832).
        this.forgetLooks();
    }

    /** The names with their Formulas' References mapped, as every Formula's are; the same list when nothing changes. @internal */
    mapNames(map: (reference: Reference) => Reference | undefined, requalify?: (qualifier: string) => string | undefined): HeldNames {
        const mapped = this.#held.names.map(n => {
            const refersTo = Entry.rewrite(n.refersTo, map, requalify);
            return refersTo === n.refersTo ? n : { ...n, refersTo };
        });
        return mapped.some((n, i) => n !== this.#held.names[i]) ? { ...this.#held, names: mapped } : this.#held;
    }

    /** Holds `names`, and computes every Formula that reads a name again: what it changed on `initiator`. @internal */
    setNames(initiator: Sheet, names: HeldNames): SheetChange {
        if (names === this.#held) return SheetChange.none;
        this.holdNames(names);
        const readers = new SheetCellSet(this.#sheets.flatMap(sheet => sheet.rebindNames()));
        return readers.size === 0 ? SheetChange.none : initiator.recalculateCells(readers);
    }

    /** The names with `name` standing for `refersTo` in `scope`, replacing one of the same name there; or without it (`undefined`). @internal */
    namesWith(name: string, scope: Sheet | undefined, refersTo: Entry | undefined, hidden = false): HeldNames {
        const others = this.#held.names.filter(n => n.scope !== scope || !equalsIgnoreCase(n.name, name));
        return { ...this.#held, names: refersTo === undefined ? others : this.#inOrder([...others, { name, scope, refersTo, hidden }]) };
    }

    #inOrder(names: readonly HeldName[]): readonly HeldName[] {
        const rank = (n: HeldName): number => (n.scope === undefined ? -1 : this.#sheets.indexOf(n.scope));
        return names.map(n => ({ n, key: ignoreCaseKey(n.name), rank: rank(n) }))
            .toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.rank - b.rank)).map(({ n }) => n);
    }

    /**
     * Why `name` cannot stand for `refersTo` in `scope`, or `undefined` when it can: it is no name a workbook can define,
     * a Linked Table has it, a Reference in it is relative, or it reads itself, however far round. @internal
     */
    whyNotAName(name: string, scope: Sheet | undefined, refersTo: Entry): string | undefined {
        const why = whyNotADefinedName(name);
        if (why !== undefined) return why;
        if (this.tables.has(ignoreCaseKey(name))) return `'${name}' is a Linked Table's name.`;
        if (this.#tableNamed(name) !== undefined) return `'${name}' is a table's name.`;
        const whyNot = whyNotStoodFor(name, refersTo);
        if (whyNot !== undefined) return whyNot;
        return this.#readsItself(this.namesWith(name, scope, refersTo), name, scope) ? `'${name}' would stand for itself.` : undefined;
    }

    /** Why the name cannot be deleted: the Workbook's of the same name, read in its place, would stand for itself. @internal */
    whyNotWithout(name: string, scope: Sheet | undefined): string | undefined {
        return scope !== undefined && this.#readsItself(this.namesWith(name, scope, undefined), name, undefined)
            ? `Without the Sheet's own '${name}', the Workbook's would stand for itself.` : undefined;
    }

    /** Whether `name` in `scope` reads itself, however far round, were the names to stand as `names`. */
    #readsItself({ names }: HeldNames, name: string, scope: Sheet | undefined): boolean {
        const own = names.find(n => n.scope === scope && equalsIgnoreCase(n.name, name));
        if (own === undefined) return false;
        const index = indexOfNames(names);
        return readsItself<Sheet>(own, (read, qualifier, from) => this.#findAmong(index, read, qualifier, from));
    }

    /** `refersTo` as a name defined from `sheet` stands for it: every Reference that names no Sheet names that one, as Excel writes it. @internal */
    qualified(refersTo: Entry, sheet: Sheet): Entry {
        return Entry.rewrite(sheet.inOwnName(refersTo), r => (r.sheetName === undefined ? r.with({ sheetName: sheet.name }) : r), q => q);
    }

    #openTables(sheet: Sheet, { tables, cells }: SheetDocument): void {
        if (tables.length === 0) return;
        const headers = new Map(cells.map(cell => [cell.address.key, cell.entry] as const));
        for (const table of tables) {
            const why = this.whyNotTable({ ...table, sheet });
            if (why !== undefined) throw new RangeError(why);
            const { first } = table.range;
            const misnamed = table.hasHeaders ? table.columns.findIndex((column, i) => headers.get(new CellAddress(first.row, first.column + i).key)?.constant?.text !== column) : -1;
            if (misnamed >= 0) throw new RangeError(`The table '${table.name}' names a column '${elementAt(table.columns, misnamed)}', which its header cell does not hold.`);
            this.#held = { ...this.#held, tables: [...this.#held.tables, { ...table, sheet, id: Symbol(table.name) }] };
        }
    }

    #openNames(names: readonly DefinedName[]): void {
        for (const { name, sheet, refersTo, hidden } of names) {
            const scope = sheet === undefined ? undefined : this.#named(sheet);
            if (this.#held.names.some(n => n.scope === scope && equalsIgnoreCase(n.name, name))) throw new RangeError(`The Defined Name '${name}' is defined twice.`);
            const entry = Entry.fromFormula(refersTo);
            const why = this.whyNotAName(name, scope, entry);
            if (why !== undefined) throw new RangeError(why);
            this.#held = this.namesWith(name, scope, entry, hidden === true);
        }
    }

    /**
     * Does `edit` on the Sheet named `sheet` as one operation, and returns the step that undoes it (ADR-0048, ADR-0331).
     * A refused or unreadable operation changes nothing and returns no step. Throws a RangeError when no Sheet is named
     * so, a SheetRefusedError when the Sheet refuses the operation (`check` says why), and a FormulaSyntaxError when a
     * typed Formula cannot be read.
     */
    do(sheet: string, edit: SheetEdit): WorkbookStep {
        const target = this.#named(sheet);
        if (edit instanceof WorkbookEdit) {
            const refusal = edit.checkIn(this, target);
            if (refusal !== undefined) throw new SheetRefusedError(refusal);
            let done: WorkbookEditDone | undefined;
            const change = this.collecting(() => {
                const { done: result, followed } = this.followingTables(target, edit, () => edit.applyIn(this, target));
                if (followed === undefined) {
                    done = result;
                    return { sheet: result.sheet, change: result.change };
                }
                done = {
                    sheet: result.sheet,
                    change: result.change,
                    undo: () => this.asOneChange(() => {
                        this.collect(target, followed.undo());
                        return result.undo();
                    }),
                    redo: () => this.asOneChange(() => {
                        const again = result.redo();
                        this.collect(target, followed.redo());
                        return again;
                    }),
                };
                this.collect(target, followed.change);
                return { sheet: result.sheet, change: result.change };
            });
            if (done === undefined) throw new Error('Internal: a Sheet operation done says what it did.');
            const { sheet: made, undo, redo } = done;
            return new WorkbookStep(made, change, () => this.collectOn(made, undo), () => this.collectOn(made, redo), []);
        }
        let step: ReturnType<Sheet['do']> | undefined;
        const made = this.collectOn(target, () => {
            step = target.do(edit);
            return step.change;
        });
        const done = step;
        if (done === undefined) throw new Error('Internal: an edit done returns its step.');
        return new WorkbookStep(target, made, () => this.collectOn(target, () => done.undo()), () => this.collectOn(target, () => done.redo()), edit.ranges, edit.movesCells);
    }

    /**
     * Does several edits, each on the Sheet it names, as one operation, and returns the one step that undoes them all
     * (ADR-0048, ADR-0331 §3): a Replace All over the Workbook (ADR-0332 §5) is one step and one change (ADR-0180). The
     * edits are done in the order given and undone in the reverse. Every edit is checked before any is done, and one
     * that cannot be done leaves the Workbook as it was: the edits done before it are put back, and the count of changes
     * with them. A Sheet operation is done alone, with `do`.
     *
     * Each edit is recalculated across the Workbook as it is done, before the next: the operation is one recalculation
     * per edit, its change reporting them together once the last has completed.
     */
    doAll(edits: readonly (readonly [string, SheetEdit])[]): WorkbookStep {
        if (edits.length === 0) throw new RangeError('An operation is at least one edit.');
        const targets = edits.map(([sheet, edit]) => {
            if (edit instanceof WorkbookEdit) throw new RangeError('A Sheet operation is done alone, with do(sheet, edit) (ADR-0331).');
            return this.#named(sheet);
        });
        edits.forEach(([, edit], i) => {
            const refusal = elementAt(targets, i).check(edit);
            if (refusal !== undefined) throw new SheetRefusedError(refusal);
        });
        const first = elementAt(targets, 0);
        const steps: ReturnType<Sheet['do']>[] = [];
        const countBefore = this.#changes;
        const undoAll = (): WorkbookChange => this.asOneChange(() => this.collecting(() => {
            for (let i = steps.length - 1; i >= 0; i--) {
                const step = elementAt(steps, i);
                this.collect(step.sheet, step.undo());
            }
            return { sheet: first, change: SheetChange.none };
        }));
        let change: WorkbookChange;
        try {
            change = this.asOneChange(() => this.collecting(() => {
                edits.forEach(([, edit], i) => {
                    const target = elementAt(targets, i);
                    const step = target.do(edit);
                    steps.push(step);
                    this.collect(target, step.change);
                });
                return { sheet: first, change: SheetChange.none };
            }));
        } catch (e) {
            // Put back what was done before the edit that could not be, with the count of changes: the same Entries,
            // seed and count draw the same, so the Workbook is as it was (ADR-0180).
            undoAll();
            if (this.#changes !== countBefore) this.setSeed(this.#seed, countBefore);
            throw e;
        }
        return new WorkbookStep(first, change, undoAll,
            () => this.asOneChange(() => this.collecting(() => {
                for (const step of steps) this.collect(step.sheet, step.redo());
                return { sheet: first, change: SheetChange.none };
            })),
            // What an undo or a redo selects is on the Sheet acted on first: the smallest range holding what the edits
            // on it changed (ADR-0331 §3, one range selected).
            SheetEdit.bounding(edits.filter((_, i) => targets[i] === first).flatMap(([, edit]) => edit.ranges).flatMap(r => [r.first, r.last])),
            edits.some(([, edit]) => edit.movesCells));
    }

    /**
     * Makes the Workbook record what `document` does, and answers the steps that undo it, in the order done; undefined, with
     * nothing changed, where no edits come to it: a Linked Table it does not declare, or a Sheet that is protected, hidden, filtered or coloured
     * otherwise (ADR-0804). A Sheet is told from another by its name. The Sheet shown stays shown, a width an entry widened a
     * column to stays where the document gives none, and Frozen Panes and Linked Tables, which are no steps, stay when the steps are undone.
     * @internal
     */
    revise(document: WorkbookDocument): readonly WorkbookStep[] | undefined {
        const now = this.toDocument();
        const wanted = document.sheets.map(sheet => ({ sheet, held: now.sheets.find(other => Sheet.names(other.name, sheet.name)) }));
        const declared = (name: string) => document.linkedTables.find(table => equalsIgnoreCase(table.name, name));
        if (now.linkedTables.some(table => declared(table.name) === undefined)) return undefined;
        const bare = asKept(new SheetDocument('', '', [], []));
        if (wanted.some(({ sheet, held }) => sheet.isProtected || asKept(sheet) !== (held === undefined ? bare : asKept(held)))) return undefined;
        if (now.sheets.some(sheet => sheet.isHidden && !wanted.some(({ held }) => held === sheet))) return undefined;
        for (const table of document.linkedTables) this.declareLinkedTable(table.name, table.columns, table.keyColumns);
        const steps: WorkbookStep[] = [];
        for (const { sheet, held } of wanted) {
            if (held === undefined) steps.push(this.do(elementAt(this.#sheets, this.#sheets.length - 1).name, SheetEdit.insertSheet(sheet.name)));
        }
        for (const sheet of now.sheets) {
            if (!wanted.some(({ held }) => held === sheet)) steps.push(this.do(sheet.name, SheetEdit.deleteSheet()));
        }
        wanted.forEach(({ sheet }, i) => {
            if (!Sheet.names(elementAt(this.#sheets, i).name, sheet.name)) steps.push(this.do(sheet.name, SheetEdit.moveSheet(i)));
        });
        const changed = wanted.filter(({ sheet, held }) => held === undefined || recordsOtherwise(sheet, held));
        if (changed.length > 0) steps.push(this.doAll(changed.map(({ sheet }) => [sheet.name, SheetEdit.revise(sheet)] as const)));
        // Last, since what is done above moves and rewrites the rules the Sheets hold.
        const rules = wanted.flatMap(({ sheet }) => rulesTo(this.#named(sheet.name), sheet).map(edit => [sheet.name, edit] as const));
        if (rules.length > 0) steps.push(this.doAll(rules));
        for (const { sheet } of wanted) this.freezePanes(sheet.name, sheet.frozenRows, sheet.frozenColumns);
        return steps;
    }

    /**
     * Protects the Sheet named `sheet` (CONTEXT.md; ADR-0650): from then on it refuses a write that covers a Locked
     * cell, and every change to a Cell Format, a column's width and its rows and columns. Whether that changed
     * anything: `false` for a Sheet protected already. No Value changes, and nothing is recalculated.
     *
     * It is not an operation a user undoes, and returns no step. A step made before it may put back what the Sheet now
     * refuses, so whoever keeps steps drops them here, as ExSheet empties its undo stack. Throws a RangeError when no
     * Sheet is named so.
     */
    protect(sheet: string): boolean {
        return this.#named(sheet).setProtected(true);
    }

    /** Takes the protection off the Sheet named `sheet`, as `protect` puts it on (ADR-0650). */
    unprotect(sheet: string): boolean {
        return this.#named(sheet).setProtected(false);
    }

    /**
     * Freezes the leading `rows` rows and `columns` columns of the Sheet named `sheet` (CONTEXT.md, Frozen Panes;
     * ADR-0730), 0 and 0 for none: Excel's Freeze Panes. Whether that changed anything. Nothing a cell holds changes,
     * and nothing is recalculated. It is not an operation a user undoes, and returns no step; unlike `protect`, a step
     * made before it stays good, since the panes change only what is shown. A Protected Sheet may be frozen.
     *
     * Throws a RangeError when no Sheet is named so, or a count is not a whole number from 0 to one less than Excel's
     * edge (1,048,575 rows, 16,383 columns); nothing changes then.
     */
    freezePanes(sheet: string, rows: number, columns: number): boolean {
        const target = this.#named(sheet);
        checkFrozenPanes(rows, columns);
        return target.setFrozen(rows, columns);
    }

    /**
     * Gives the tab of the Sheet named `sheet` the colour `colour`, `#RRGGBB` in either case, or takes its colour away
     * when `undefined` (ADR-0735): Excel's Tab Color. Whether that changed anything. Nothing a cell holds changes. It is
     * not an operation a user undoes, and returns no step; a step made before it stays good. A Protected Sheet may be
     * coloured, as Excel's may.
     *
     * Throws a RangeError when no Sheet is named so, or the colour is not `#RRGGBB`; nothing changes then.
     */
    setTabColour(sheet: string, colour: string | undefined): boolean {
        const target = this.#named(sheet);
        const upper = colour?.toUpperCase();
        if (upper !== undefined && !isTabColour(upper)) throw new RangeError(`'${String(colour)}' is not a tab colour: give #RRGGBB.`);
        return target.setTabColour(upper);
    }

    /**
     * Hides the Sheet named `sheet` (ADR-0735): its tab is not drawn and it is not shown, as Excel's Hide on a tab does.
     * Whether that changed anything. Its cells, and every Formula that reads them, are as they were. Where it was the
     * Sheet shown, the next Sheet not hidden after it is shown, or the one before where none is. It is not an operation
     * a user undoes, and returns no step; a step made before it stays good.
     *
     * Throws a RangeError when no Sheet is named so, and a `SheetRefusedError` (`lastSheet`) when it is the only Sheet
     * not hidden, since a Workbook shows one; nothing changes then.
     */
    hideSheet(sheet: string): boolean {
        const target = this.#named(sheet);
        if (target.isHidden) return false;
        if (this.#sheets.every(other => other === target || other.isHidden)) {
            throw new SheetRefusedError(new SheetRefusal('lastSheet', `'${target.name}' is the only Sheet shown, and a Workbook shows at least one.`));
        }
        target.setSheetHidden(true);
        if (this.#shown === target) this.#shown = this.#shownNear(this.#sheets.indexOf(target));
        return true;
    }

    /**
     * Shows the Sheet named `sheet` again, hidden by `hideSheet` (ADR-0735): its tab is drawn in its place. Whether that
     * changed anything. Which Sheet is shown is not changed; set `shown` for that. Throws a RangeError when no Sheet is
     * named so.
     */
    showSheet(sheet: string): boolean {
        return this.#named(sheet).setSheetHidden(false);
    }

    // The Sheet not hidden at `index` or after it, or the nearest before it where none is: which a Workbook shows when
    // the one it showed there is hidden or taken out (ADR-0735 section 3).
    #shownNear(index: number): Sheet {
        const after = this.#sheets.slice(index).find(sheet => !sheet.isHidden);
        const before = this.#sheets.slice(0, index).findLast(sheet => !sheet.isHidden);
        const near = after ?? before;
        if (near === undefined) throw new Error('Internal: a Workbook keeps one Sheet not hidden.');
        return near;
    }

    /**
     * Hides `count` rows from `start` (0-based) on the Sheet named `sheet` (CONTEXT.md, Hidden Rows and Columns;
     * ADR-0731), as Excel's Hide on the Row Heading does: rows already hidden among them stay hidden. Nothing a cell holds
     * changes; the Formulas that call SUBTOTAL or AGGREGATE, on every Sheet, are computed again, with what reads
     * them, since some pass over hidden rows. It returns no step: it is not an operation a user undoes, and a step
     * made before it stays good (ADR-0731 section 1). The change is none when nothing was hidden that was not.
     *
     * Throws a RangeError when no Sheet is named so, when the rows are not a run inside Excel's 1,048,576, or when
     * they would leave no row of the Workbook's size shown; and a `SheetRefusedError` (`sheetProtected`) when the Sheet is
     * protected, since the engine judges protection (ADR-0650); nothing changes then.
     */
    hideRows(sheet: string, start: number, count: number): WorkbookChange {
        return this.#hide(sheet, 'rows', start, count, true);
    }

    /** Shows `count` rows from `start` on the Sheet named `sheet` (ADR-0731): Excel's Unhide; as `hideRows`. */
    unhideRows(sheet: string, start: number, count: number): WorkbookChange {
        return this.#hide(sheet, 'rows', start, count, false);
    }

    /**
     * Hides `count` columns from `start` (0-based) on the Sheet named `sheet` (ADR-0731); as `hideRows`, inside Excel's
     * 16,384 columns. No Formula passes over a hidden column, so nothing is computed again.
     */
    hideColumns(sheet: string, start: number, count: number): WorkbookChange {
        return this.#hide(sheet, 'columns', start, count, true);
    }

    /** Shows `count` columns from `start` on the Sheet named `sheet` (ADR-0731); as `unhideRows`. */
    unhideColumns(sheet: string, start: number, count: number): WorkbookChange {
        return this.#hide(sheet, 'columns', start, count, false);
    }

    #hide(sheet: string, axis: 'rows' | 'columns', start: number, count: number, hide: boolean): WorkbookChange {
        const target = this.#named(sheet);
        const edge = axis === 'rows' ? SheetSize.excel.rows : SheetSize.excel.columns;
        if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start + count > edge) {
            throw new RangeError(`${String(count)} ${axis} from ${String(start)} are not ${axis} of a Sheet (ADR-0731).`);
        }
        if (target.isProtected) throw new SheetRefusedError(target.protectedRefusal());
        const now = axis === 'rows' ? target.hiddenRows : target.hiddenColumns;
        const after = hide ? now.hide(start, start + count - 1) : now.show(start, start + count - 1);
        const size = axis === 'rows' ? this.#size.rows : this.#size.columns;
        if (after.hasAll(0, size - 1)) throw new RangeError(`Every one of the Sheet's ${axis} would be hidden; a Sheet shows at least one (ADR-0731).`);
        const shown = this.#shown;
        this.#tellReaders();
        if (!target.setHidden(axis, after) || axis === 'columns') return this.collectOn(shown, () => SheetChange.none);
        const readers = new SheetCellSet(this.#sheets.flatMap(each => each.subtotalReaders));
        return this.#recalculateReaders(readers);
    }

    /**
     * Gives the Sheet named `sheet` an AutoFilter over `range` (CONTEXT.md, AutoFilter; ADR-0733), whose first row is its
     * header, with no criterion; or takes it away, with every criterion, when `range` is `undefined`. Rows it filtered
     * are shown again. Excel's Filter command, which ExSheet turns on over the current region round the Focus. Nothing a
     * cell holds changes; the Formulas that call SUBTOTAL or AGGREGATE, on every Sheet, are computed again. It returns
     * no step, as hiding returns none (ADR-0733 section 3). The change is none when nothing changed.
     *
     * Throws a RangeError when no Sheet is named so, or when `range` is one row, whole columns or whole rows; and a
     * `SheetRefusedError` (`sheetProtected`) when the Sheet is protected (ADR-0733 section 6).
     */
    setAutoFilter(sheet: string, range: CellRange | undefined): WorkbookChange {
        const target = this.#named(sheet);
        if (range !== undefined && (range.isWholeColumns || range.isWholeRows)) {
            throw new RangeError(`An AutoFilter's range is a table's, a header row and the rows below it; ${range.toString()} is whole ${range.isWholeRows ? 'rows' : 'columns'}.`);
        }
        const filter = range === undefined ? undefined : SheetAutoFilter.of(range);
        if (target.isProtected) throw new SheetRefusedError(target.protectedRefusal());
        if (filter !== undefined && filter.equals(target.autoFilter)) return this.collectOn(this.#shown, () => SheetChange.none);
        return this.#filter(target, { filter, filtered: HiddenPositions.none });
    }

    /**
     * Sets `criterion` on the AutoFilter's column `column` (0-based on the Sheet) of the Sheet named `sheet`, or takes the
     * column's away when `undefined` (Clear Filter From), and filters the AutoFilter's rows again by every criterion it
     * holds (ADR-0733 sections 2 and 3). Excel's OK on a column's filter. A number in a condition's operand is read in
     * the Sheet's culture. As `setAutoFilter`, it returns no step.
     *
     * Throws a RangeError when no Sheet is named so, when the Sheet has no AutoFilter, or when the column is outside it;
     * a TypeError for a criterion that is not one; and a `SheetRefusedError` (`sheetProtected`) when the Sheet is protected.
     */
    filterColumn(sheet: string, column: number, criterion: AutoFilterCriterion | undefined): WorkbookChange {
        const target = this.#named(sheet);
        const now = target.autoFilter;
        if (now === undefined) throw new RangeError(`${target.name} has no AutoFilter to filter by (ADR-0733).`);
        const filter = now.with(column, criterion);
        if (target.isProtected) throw new SheetRefusedError(target.protectedRefusal());
        return this.#filter(target, { filter, filtered: target.filteredBy(filter) });
    }

    /**
     * Filters the AutoFilter's rows of the Sheet named `sheet` again by the criteria it holds (ADR-0733 section 3): Excel's
     * Reapply, which an edit does not do. As `filterColumn`; a RangeError when the Sheet has no AutoFilter.
     */
    reapplyAutoFilter(sheet: string): WorkbookChange {
        const target = this.#named(sheet);
        const filter = target.autoFilter;
        if (filter === undefined) throw new RangeError(`${target.name} has no AutoFilter to apply again (ADR-0733).`);
        if (target.isProtected) throw new SheetRefusedError(target.protectedRefusal());
        return this.#filter(target, { filter, filtered: target.filteredBy(filter) });
    }

    /**
     * The value list of the AutoFilter's column `column` on the Sheet named `sheet` (ADR-0733 section 2): the distinct texts
     * its cells show in the rows the other columns' criteria keep, in Sort A to Z's order, and whether any is blank, which
     * Excel lists last as (Blanks). Throws a RangeError when the Sheet has no AutoFilter or the column is outside it.
     */
    autoFilterValues(sheet: string, column: number): { readonly values: readonly string[]; readonly blanks: boolean } {
        const target = this.#named(sheet);
        const filter = target.autoFilter;
        if (filter === undefined) throw new RangeError(`${target.name} has no AutoFilter (ADR-0733).`);
        if (column < filter.range.first.column || column > filter.range.last.column) throw new RangeError(`The AutoFilter over ${filter.range.toString()} has no column ${String(column)}.`);
        return target.autoFilterValues(column);
    }

    #filter(target: Sheet, state: AutoFilterState): WorkbookChange {
        const shown = this.#shown;
        const before = target.filteredRows;
        this.#tellReaders();
        if (!target.setAutoFilterState(state) || before.equals(state.filtered)) return this.collectOn(shown, () => SheetChange.none);
        const readers = new SheetCellSet(this.#sheets.flatMap(each => each.subtotalReaders));
        return this.#recalculateReaders(readers);
    }

    /** Whether `do` would refuse `edit` on the Sheet named `sheet` as it stands, and why; `undefined` when it would not. */
    check(sheet: string, edit: SheetEdit): SheetRefusal | undefined {
        return this.#named(sheet).check(edit);
    }

    /**
     * The Data Validation (ADR-0773) that `typed`, entered in the cell at `address` of the Sheet named `sheet`, would break, or
     * `undefined` where it would break none, whether or not that validation raises its alert. The rule is judged with the
     * entry in and everything that reads it computed; then the Workbook is as it was, and nothing is reported. An entry the
     * Sheet would refuse breaks none: `do` says why. Throws a RangeError when no Sheet is named so, and a FormulaSyntaxError
     * when a typed Formula cannot be read.
     */
    judgeEntry(sheet: string, address: CellAddress, typed: string): DataValidation | undefined {
        const target = this.#named(sheet);
        const validation = target.dataValidationAt(address);
        if (validation === undefined || validation.rule.kind === 'any') return undefined;
        const edit = SheetEdit.enter(address, typed);
        if (target.check(edit) !== undefined) return undefined;
        const changes = this.#changes;
        this.#trying = true;
        try {
            const step = this.do(sheet, edit);
            try {
                return target.breaksValidation(address) ? validation : undefined;
            } finally {
                step.undo();
                // The same Entries, seed and count draw the same, so every draw is what it was (ADR-0180).
                if (this.#changes !== changes) this.setSeed(this.#seed, changes);
            }
        } finally {
            this.#trying = false;
        }
    }

    /** The moment a recalculation reads: `nowSource`'s, or the one shown while an entry is only tried, so that no `NOW` moves unreported. @internal */
    readMoment(): SheetMoment | undefined {
        return this.#trying ? this.moment : this.nowSource?.();
    }

    /**
     * Declares a Linked Table by name and columns (ADR-0049), before any of its rows arrive. Formulas that read it stop
     * being `#NAME?` and show `#GETTING_DATA` until the first snapshot is pushed, on every Sheet. The declaration is
     * recorded in the document; a table is never undeclared. Declaring it again with the same columns, in the same
     * order, with the same key, changes nothing; other columns or another key replace the declaration and drop the rows
     * held so far.
     *
     * `key` is the key column, or the key's columns for a table whose rows are told apart by several columns together
     * (ADR-0058), each one of `columns` named without regard to case; none declares no key. Throws a RangeError when the
     * name or the columns are not ones a structured reference can name, or a key column is not one of the columns, or is
     * named twice.
     */
    declareLinkedTable(name: string, columns: readonly string[], key: string | readonly string[] = []): WorkbookChange {
        const keyColumns = typeof key === 'string' ? [key] : key;
        if (this.#held.names.some(n => equalsIgnoreCase(n.name, name))) throw new RangeError(`'${name}' is a Defined Name of the Workbook.`);
        if (this.#tableNamed(name) !== undefined) throw new RangeError(`'${name}' is a table of the Workbook.`);
        const first = this.#first;
        return this.collectOn(first, () => first.declareLinkedTable(name, columns, keyColumns));
    }

    /**
     * Replaces a Linked Table's data with a whole snapshot, in one step (ADR-0049): no recalculation sees part of one
     * snapshot and part of another, and only the Formulas that read the table — and what depends on them — recalculate.
     * A snapshot of a keyed table in which a key repeats is refused with a RepeatedKeyError, and the table waits again.
     * Throws when no table of that name is declared, and a RangeError when a row does not have one Value per column or
     * holds `#GETTING_DATA` or `#CIRC!`.
     */
    pushLinkedTable(name: string, rows: Iterable<readonly (Value | undefined)[]>): WorkbookChange {
        const first = this.#first;
        return this.collectOn(first, () => first.pushLinkedTable(name, rows));
    }

    #named(sheet: string): Sheet {
        const found = this.find(sheet);
        if (found === undefined) throw new RangeError(`No Sheet of the Workbook is named '${sheet}'.`);
        return found;
    }

    /** Tells `reader`, which has read a part of the Workbook and has yet to read the rest, that it is about to change, before
     * anything of it does: what is read then is still of the Workbook the reader began with (ADR-0980). The answer stops it. @internal */
    beforeChange(reader: () => void): () => void {
        this.#readers.add(reader);
        return () => { this.#readers.delete(reader); };
    }

    #tellReaders(): void {
        for (const reader of this.#readers) reader();
    }

    /** Runs an operation on `sheet`, and reports what it changed there with what its recalculation changed on every other Sheet. @internal */
    collectOn(sheet: Sheet, operation: () => SheetChange): WorkbookChange {
        return this.collecting(() => ({ sheet, change: operation() }));
    }

    /**
     * Runs an operation, and reports what it changed on the Sheet it names together with what its recalculation changed
     * on every other Sheet, and whether it changed which Sheets the Workbook holds. @internal
     */
    collecting(operation: () => { sheet: Sheet; change: SheetChange }): WorkbookChange {
        if (this.#runningCustom) throw new Error('A Custom Function changes the Workbook while a Formula calls it, which its answer may not depend on (ADR-0843).');
        const outer = this.#collected;
        if (outer === undefined) this.#tellReaders();
        const outerReshaped = this.#reshaped;
        const collected = new Map<Sheet, SheetChange[]>();
        this.#collected = collected;
        this.#reshaped = false;
        if (outer === undefined) this.#looksMoved = false;
        let sheet: Sheet;
        let reshaped: boolean;
        try {
            const result = operation();
            sheet = result.sheet;
            const own = collected.get(sheet);
            if (own === undefined) collected.set(sheet, [result.change]);
            else own.push(result.change);
        } finally {
            reshaped = this.#reshaped;
            this.#collected = outer;
            this.#reshaped = outerReshaped || reshaped;
        }
        if (outer !== undefined) {
            for (const [other, changes] of collected) {
                const list = outer.get(other);
                if (list === undefined) outer.set(other, [...changes]);
                else list.push(...changes);
            }
        }
        const changes: { sheet: Sheet; change: SheetChange }[] = [];
        for (const s of this.#sheets) {
            const held = collected.get(s);
            const list = held === undefined ? [] : [...held];
            // A rule that reads beyond a cell's row may show another look on rows the change does not name (ADR-0770 section 3).
            if (outer === undefined && this.#looksMoved && s.looksReachOtherRows) list.push(SheetChange.none.reformattingUnnamedRows());
            if (list.length === 0) continue;
            const change = SheetChange.merge(list);
            if (s === sheet || change !== SheetChange.none) changes.push({ sheet: s, change });
        }
        return new WorkbookChange(changes, reshaped);
    }

    // Computes `readers` again after something moved that no cell holds: a row hidden or filtered, the Sheet Day, the seed.
    #recalculateReaders(readers: SheetCellSet): WorkbookChange {
        const shown = this.#shown;
        return this.collectOn(shown, () => {
            this.forgetLooks();
            return readers.size === 0 ? SheetChange.none : shown.recalculateCells(readers);
        });
    }

    /** Counts what may have moved what a Conditional Format shows: a Value, a rule, a hidden row, the day. @internal */
    forgetLooks(): void {
        this.#looksVersion++;
        this.#looksMoved = true;
        this.#settled = undefined;
    }

    /** How many times what a Conditional Format shows may have moved: a look judged at another count is judged again. @internal */
    get looksVersion(): number {
        return this.#looksVersion;
    }

    /** Every Sheet as its Conditional Formats' Formulas read it, until something they may read moves. @internal */
    settledReaders(): SettledReaders {
        this.#settled ??= Sheet.settledReadersOf(this);
        return this.#settled;
    }

    /** Records what a recalculation changed on `sheet`, which the operation under way did not start on. @internal */
    collect(sheet: Sheet, change: SheetChange): void {
        if (this.#collected === undefined || change === SheetChange.none) return;
        const list = this.#collected.get(sheet);
        if (list === undefined) this.#collected.set(sheet, [change]);
        else list.push(change);
    }

    // ---- The Sheet Day and NOW (Workbook.Clock.cs) ----

    /**
     * The Sheet Day: the calendar day `TODAY()` answers on every Sheet, or `undefined` while it is not known, when every
     * Formula that calls `TODAY` is `#GETTING_DATA` (ADR-0121). The engine never reads a clock; whoever runs it says
     * which day it is. It is not part of a document.
     */
    get today(): SheetDay | undefined {
        return this.#today;
    }

    /**
     * The moment `NOW` answers on every Sheet: the one the last recalculation read from `nowSource`, or `undefined`
     * while none was read (ADR-0124). A copy of the Workbook made in the other engine is given it as its own moment,
     * so that its `NOW` answers what this one shows.
     */
    get moment(): SheetMoment | undefined {
        return this.#first.moment;
    }

    /** Whether any Formula on any Sheet calls a volatile function, so that moving the clock on can change a Value. */
    get hasVolatileFormulas(): boolean {
        return this.#sheets.some(sheet => sheet.hasVolatileFormulas);
    }

    /**
     * Sets the Sheet Day, and recalculates only the Formulas that call `TODAY`, on every Sheet, and what reads them, in
     * one recalculation. Setting the day the Workbook already has changes nothing. It is not an operation a user undoes.
     * Throws a RangeError for a day that is not a calendar day from 1 January 1900, where Excel's dates begin (ADR-0047).
     */
    setToday(today: SheetDay | undefined): WorkbookChange {
        if (today !== undefined) checkDay(today);
        const shown = this.#shown;
        if (sameDay(today, this.#today)) return this.collectOn(shown, () => SheetChange.none);
        this.#tellReaders();
        this.#today = today === undefined ? undefined : { year: today.year, month: today.month, day: today.day };
        const readers = new SheetCellSet(this.#sheets.flatMap(sheet => sheet.todayReaders));
        return this.#recalculateReaders(readers);
    }

    /**
     * Recalculates the Formulas that call a volatile function, on every Sheet, and what reads them, reading the moment
     * again: what ExSheet does as the minute turns (ADR-0124). It is not an operation a user undoes.
     */
    recalculateVolatile(): WorkbookChange {
        const shown = this.#shown;
        return this.collectOn(shown, () => (this.hasVolatileFormulas ? shown.recalculateCells(new SheetCellSet()) : SheetChange.none));
    }

    // ---- Custom Functions (Workbook.CustomFunctions.cs) ----

    /** The Custom Functions declared, as completion and the argument hint list them, in the order they were declared (ADR-0843). */
    get customFunctions(): readonly DeclaredFunction[] {
        return this.#customList;
    }

    /**
     * Declares the functions the application has for the Workbook's Formulas (CONTEXT.md, Custom Function; ADR-0843), in
     * place of the ones declared before: the whole list, each call. The Formulas that call one declared, changed or taken
     * away are recalculated, and what reads them; one that calls a name no longer declared is `#NAME?`. The same
     * declaration object handed again is the same function, so handing the same list changes nothing. It is not an
     * operation a user undoes, and no part of a document: whoever opens one declares the functions again.
     *
     * Throws a RangeError, and changes nothing, when one cannot be declared: a name Excel has or that no Formula could call,
     * a name given twice, or arguments that contradict themselves.
     */
    setCustomFunctions(functions: readonly CustomFunction[]): WorkbookChange {
        checkCustomFunctions(functions);
        const declared = declareCustomFunctions(functions);
        const changed = [...new Set([...this.#custom.keys(), ...declared.keys()])]
            .filter(key => this.#custom.get(key)?.declaration !== declared.get(key)?.declaration);
        const shown = this.#shown;
        return this.collectOn(shown, () => {
            this.#custom = declared;
            this.#customList = [...declared.values()].map(f => DeclaredFunction.ofCustom(f));
            this.#volatileCustom = [...declared].filter(([, f]) => f.volatile).map(([key]) => key);
            return this.#recalculateCallers(changed);
        });
    }

    /**
     * Recalculates the Formulas that call the Custom Functions named, without regard to case, on every Sheet, and what reads
     * them (ADR-0843): what an application asks once the data a function was waiting for has come, or has changed. It is
     * not an operation a user undoes. Throws a RangeError for a name that is not declared.
     */
    recalculateFunctions(names: readonly string[]): WorkbookChange {
        const keys = names.map(name => {
            const key = ignoreCaseKey(name);
            if (!this.#custom.has(key)) throw new RangeError(`No Custom Function named '${name}' is declared (ADR-0843).`);
            return key;
        });
        return this.collectOn(this.#shown, () => this.#recalculateCallers(keys));
    }

    #recalculateCallers(keys: readonly string[]): SheetChange {
        // A Conditional Format's Formula calls them too, and is no Formula cell to recalculate (ADR-0770 section 3).
        if (keys.length > 0) this.forgetLooks();
        const callers = new SheetCellSet(this.#sheets.flatMap(sheet => keys.flatMap(key => sheet.customCallers(key))));
        return callers.size === 0 ? SheetChange.none : this.#shown.recalculateCells(callers);
    }

    /**
     * What the Custom Functions threw since this was last asked, and forgets it: the first of each function's, so a function
     * broken for a thousand cells is told once (ADR-0843). Each such Formula is refused, `#VALUE!` in its cell.
     */
    takeFunctionFailures(): readonly CustomFunctionFailure[] {
        const failures = [...this.#customFailures.values()];
        this.#customFailures.clear();
        return failures;
    }

    /** The Custom Function of that name, without regard to case. @internal */
    customFunction(name: string): DeclaredCustomFunction | undefined {
        return this.#custom.size === 0 ? undefined : this.#custom.get(ignoreCaseKey(name));
    }

    /** The names, folded, of the Custom Functions declared volatile. @internal */
    get volatileCustomFunctions(): readonly string[] {
        return this.#volatileCustom;
    }

    /** The ones a recalculation calls whatever changed: none while an entry is only tried, so that no answer moves unreported. @internal */
    get calledAtEveryChange(): readonly string[] {
        return this.#trying ? [] : this.#volatileCustom;
    }

    /** Keeps the first failure of each function until `takeFunctionFailures`. @internal */
    customFailed(failure: CustomFunctionFailure): void {
        if (!this.#customFailures.has(failure.name)) this.#customFailures.set(failure.name, failure);
    }

    /** Calls the application's code, during which the Workbook takes no change. @internal */
    runCustom(custom: DeclaredCustomFunction, call: CustomFunctionCall): CustomAnswer {
        this.#runningCustom = true;
        try {
            return { answer: custom.declaration.calculate(call) };
        } catch (thrown: unknown) { // oxlint-disable-line ex-grid/no-catch -- the application's own failure refuses the Formula that called it and is handed on by takeFunctionFailures, so that one function cannot leave a recalculation half done
            return { thrown };
        } finally {
            this.#runningCustom = false;
        }
    }

    // ---- The Workbook Seed and the count of changes (Workbook.Random.cs) ----

    /**
     * The seed every draw of `RAND`, `RANDBETWEEN` and `RANDARRAY` on every Sheet is made from, with the Sheet's name, the cell, the
     * call's place in its Formula and `changes` (ADR-0180); `undefined` while it is not set, when every Formula that
     * calls either is `#GETTING_DATA`. The engine never chooses a random number of its own. It is not part of a document.
     */
    get seed(): bigint | undefined {
        return this.#seed;
    }

    /**
     * How many changes the Workbook has had since it was made or opened (ADR-0180): each draws again, on every Sheet. An
     * edit of an Entry, an insertion or a deletion, a Sheet added, deleted, renamed, moved or copied, the undo or redo of
     * one of those, a Linked Table's snapshot, and a declaration that declares or replaces one, a Defined Name defined or deleted, each count once.
     */
    get changes(): number {
        return this.#changes;
    }

    /**
     * Sets the seed — an unsigned 64-bit integer, or `undefined` to make the draws wait again — and with `changes` the
     * count of changes too, and recalculates only the Formulas that draw, on every Sheet, and what reads them. The same
     * Entries, seed and count give the same draws (SH-17). Setting what the Workbook already has changes nothing. It is
     * not a change, and not an operation a user undoes. Throws a RangeError for a seed outside 0 to 2^64 - 1 or a count
     * below 0.
     */
    setSeed(seed: bigint | undefined, changes: number = this.#changes): WorkbookChange {
        if (seed !== undefined && (seed < 0n || seed > maxSeed)) throw new RangeError(`${String(seed)} is not a seed: a seed is from 0 to 2^64 - 1.`);
        if (!Number.isSafeInteger(changes) || changes < 0) throw new RangeError(`${String(changes)} is not a count of changes.`);
        const shown = this.#shown;
        if (seed === this.#seed && changes === this.#changes) return this.collectOn(shown, () => SheetChange.none);
        this.#tellReaders();
        this.#seed = seed;
        this.#changes = changes;
        const readers = new SheetCellSet(this.#sheets.flatMap(sheet => sheet.randomReaders));
        return this.#recalculateReaders(readers);
    }

    /** Does `operation` as one operation: whatever steps it takes, on whichever Sheets, it counts as one change at most. @internal */
    asOneChange<T>(operation: () => T): T {
        if (this.#operationDepth++ === 0) this.#operationCounted = false;
        try {
            return operation();
        } finally {
            this.#operationDepth--;
        }
    }

    /** Counts a change (ADR-0180), before the recalculation it brings draws: once for the operation under way, or once on its own. @internal */
    countChange(): void {
        if (this.#operationDepth > 0) {
            if (this.#operationCounted) return;
            this.#operationCounted = true;
        }
        this.#changes++;
    }

    /** Opening is no change: the count starts from 0 (ADR-0180). @internal */
    forgetChanges(): void {
        this.#changes = 0;
    }

    // ---- Adding, renaming, moving, copying and deleting a Sheet (Workbook.Sheets.cs) ----

    /** Where `sheet` stands in the order; -1 for a Sheet the Workbook does not hold. @internal */
    indexOf(sheet: Sheet): number {
        return this.#sheets.indexOf(sheet);
    }

    /**
     * The Sheets a 3D Reference from `first` to `last` spans (ADR-0331 §7): those from one to the other in tab order,
     * both included, whichever stands first; the names are read without regard to case. `undefined` when no Sheet has
     * one of the names. @internal
     */
    span(first: string, last: string): Sheet[] | undefined {
        const from = this.find(first);
        const to = this.find(last);
        if (from === undefined || to === undefined) return undefined;
        const a = this.#sheets.indexOf(from);
        const b = this.#sheets.indexOf(to);
        return this.#sheets.slice(Math.min(a, b), Math.max(a, b) + 1);
    }

    /**
     * Renames `sheet`: every Reference on every Sheet qualified with its old name is rewritten to the new one, as Excel
     * rewrites them (ADR-0046, ADR-0331). A rename to the name the Sheet already has changes nothing. Throws a
     * SheetRefusedError when another Sheet of the Workbook has the name, without regard to case. @internal
     */
    renameSheet(sheet: Sheet, name: string): SheetRename {
        const oldName = sheet.name;
        if (oldName === name) return { change: SheetChange.none, oldName, rewritten: { entries: [], rules: [] }, namesBefore: this.#held };
        const refusal = this.nameTaken(name, sheet);
        if (refusal !== undefined) throw new SheetRefusedError(refusal);
        const rewritten: Rewritten = { entries: [], rules: [] };
        const namesBefore = this.#held;
        const change = this.#reshape(sheet, dirty => {
            const requalify = (qualifier: string): string => (Sheet.names(qualifier, oldName) ? name : qualifier);
            // Either end of a 3D Reference's span is renamed as a qualifier is (ADR-0331 §7).
            this.#rewrite(r => r.with({
                sheetName: r.sheetName !== undefined && Sheet.names(r.sheetName, oldName) ? name : r.sheetName,
                lastSheetName: r.lastSheetName !== undefined && Sheet.names(r.lastSheetName, oldName) ? name : r.lastSheetName,
            }), requalify, rewritten, dirty);
            sheet.setName(name);
        });
        return { change, oldName, rewritten, namesBefore };
    }

    /** Undoes a rename: the old name back, and the Formulas it rewrote exactly as they were. @internal */
    undoRename(sheet: Sheet, rename: SheetRename): SheetChange {
        if (sheet.name === rename.oldName) return SheetChange.none;
        this.holdNames(rename.namesBefore);
        return this.#reshape(sheet, () => {
            Workbook.#putBackRewritten(rename.rewritten);
            sheet.setName(rename.oldName);
        });
    }

    /** Why `name` cannot be given to `sheet`: another Sheet has it, without regard to case; `undefined` when none does. @internal */
    nameTaken(name: string, sheet: Sheet | undefined): SheetRefusal | undefined {
        const other = this.find(name);
        return other !== undefined && other !== sheet
            ? new SheetRefusal('sheetNameTaken', `A Sheet of the Workbook is already named '${other.name}'.`)
            : undefined;
    }

    /**
     * The number a new Sheet is named with, as Excel names one (exsheet-workbook ticket 12, answer 13): the next of the
     * Workbook's count of the Sheets it has made, passing over a name a Sheet has. @internal
     */
    nextSheetNumber(): number {
        for (let n = this.#sheetsMade + 1; ; n++) {
            if (this.find(this.sheetName(n)) === undefined) return n;
        }
    }

    /** `Sheet` and `number`: the name a new Sheet numbered so takes. @internal */
    sheetName(number: number): string {
        return `Sheet${String(number)}`;
    }

    /** A Workbook just opened from a document: it has made no Sheet yet, as Excel's opened workbook has not. @internal */
    opened(): void {
        this.#sheetsMade = 0;
    }

    /**
     * Counts a new Sheet as made, as Excel counts it: one numbered by the count takes the count to its number, past the
     * names it passed over; any other counts one. The count before is returned, for `uncountSheetMade`. @internal
     */
    countSheetMade(numbered: number | undefined): number {
        const before = this.#sheetsMade;
        this.#sheetsMade = numbered ?? this.#sheetsMade + 1;
        return before;
    }

    /** Puts back the count of Sheets made as it stood before an insertion or a copy, when the step is undone. @internal */
    uncountSheetMade(before: number): void {
        this.#sheetsMade = before;
    }

    /** The name a copy of the Sheet named `name` takes, as Excel names one: `Name (2)`, or the next number free, the name cut to fit 31 characters. @internal */
    copyName(name: string): string {
        const root = name.replace(copyNumber, '');
        for (let n = 2; ; n++) {
            const suffix = ` (${String(n)})`;
            const candidate = root.slice(0, Math.min(root.length, Sheet.maximumNameLength - suffix.length)) + suffix;
            if (this.find(candidate) === undefined) return candidate;
        }
    }

    /** Inserts a new, empty Sheet at `index`. @internal */
    insertSheet(index: number, name: string): { sheet: Sheet; change: SheetChange } {
        const sheet = new Sheet(this, name);
        const change = this.#reshape(sheet, () => {
            this.#sheets.splice(index, 0, sheet);
        });
        return { sheet, change };
    }

    /** Puts back a Sheet taken out, at `index`, with what it held. @internal */
    putBack(sheet: Sheet, index: number, rewritten: Rewritten, shown: boolean): SheetChange {
        return this.#reshape(sheet, () => {
            this.#sheets.splice(index, 0, sheet);
            Workbook.#putBackRewritten(rewritten);
            if (shown) this.#shown = sheet;
        });
    }

    /**
     * Takes `sheet` out of the Workbook. Deleted, every Reference on another Sheet qualified with its name becomes
     * `#REF!` (ADR-0331), and a 3D Reference it ends hands that end to the Sheet next to it inward; taken out to undo its
     * insertion or copy, nothing is rewritten. The Sheet shown, if it was this one, becomes the next one not hidden, or
     * the one before where none is; where every Sheet left is hidden, the one that takes its place is shown again.
     * @internal
     */
    takeOut(sheet: Sheet, deleting: boolean, rewritten: Rewritten): SheetChange {
        const index = this.#sheets.indexOf(sheet);
        const before = this.#sheets.map(s => s.name);
        return this.#reshape(sheet, dirty => {
            this.#sheets.splice(index, 1);
            if (deleting) {
                const name = sheet.name;
                // A Sheet's own names and its tables go with it, as in Excel (ADR-0832, ADR-0833).
                this.holdNames({ names: this.#held.names.filter(n => n.scope !== sheet), tables: this.#held.tables.filter(t => t.sheet !== sheet) });
                this.#rewrite(
                    r => (r.isThreeD ? deleted(r, before, name) : r.sheetName !== undefined && Sheet.names(r.sheetName, name) ? undefined : r),
                    q => (Sheet.names(q, name) ? undefined : q), rewritten, dirty);
            }
            if (this.#shown === sheet) {
                // Undoing the insertion or copy of the only Sheet not hidden leaves none to show: the one that takes its
                // place is shown again, since a Workbook shows one (ADR-0735 section 3).
                if (this.#sheets.every(other => other.isHidden)) {
                    const next = this.#sheets[Math.min(index, this.#sheets.length - 1)];
                    if (next === undefined) throw new Error('Internal: a Workbook keeps one Sheet.');
                    next.setSheetHidden(false);
                }
                this.#shown = this.#shownNear(index);
            }
        });
    }

    /**
     * Moves `sheet` to `index` in the order. A 3D Reference whose end it is, moved past the other end, hands that end to
     * the Sheet next to it inward; each Formula so rewritten is added to `rewritten` as it was, for undoing the move.
     * @internal
     */
    move(sheet: Sheet, index: number, rewritten: Rewritten): SheetChange {
        const before = this.#sheets.map(s => s.name);
        return this.#reshape(sheet, dirty => {
            this.#sheets.splice(this.#sheets.indexOf(sheet), 1);
            this.#sheets.splice(index, 0, sheet);
            const after = this.#sheets.map(s => s.name);
            this.#rewrite(r => (r.isThreeD ? moved(r, before, after, sheet.name) : r), q => q, rewritten, dirty);
        });
    }

    /** Undoes a move: `sheet` back at `index`, and the Formulas it rewrote exactly as they were. @internal */
    moveBack(sheet: Sheet, index: number, rewritten: Rewritten): SheetChange {
        return this.#reshape(sheet, () => {
            this.#sheets.splice(this.#sheets.indexOf(sheet), 1);
            this.#sheets.splice(index, 0, sheet);
            Workbook.#putBackRewritten(rewritten);
        });
    }

    /**
     * A copy of `source` named `name` at `index`: its Entries, Cell Formats and column widths. A Reference in it
     * qualified with the source's name names the copy, as Excel's copy does (ADR-0331); a 3D Reference the source ends is
     * `#REF!` in the copy, and any other is copied as it is (ADR-0331 §7). A copy of a hidden Sheet is shown (ADR-0735). @internal
     */
    copy(source: Sheet, index: number, name: string): { sheet: Sheet; change: SheetChange } {
        const copy = new Sheet(this, name);
        const document = sheetDocumentOf(source, []);
        const sourceName = source.name;
        const map = (r: Reference): Reference | undefined => (r.isThreeD
            ? Sheet.names(r.sheetName, sourceName) || Sheet.names(r.lastSheetName, sourceName) ? undefined : r
            : r.sheetName !== undefined && Sheet.names(r.sheetName, sourceName) ? r.with({ sheetName: name }) : r);
        const requalify = (q: string): string => (Sheet.names(q, sourceName) ? name : q);
        const change = this.#reshape(copy, dirty => {
            this.#sheets.splice(index, 0, copy);
            copy.openFormats(document);
            // A copy of a hidden Sheet is shown (ADR-0735 section 4); it keeps the tab's colour.
            copy.setSheetHidden(false);
            copy.putConditionalFormats(copy.conditionalFormats.map(rule => rule.rewritten(map, requalify)));
            copy.putDataValidations(copy.dataValidations.map(rule => rule.rewritten(map, requalify)));
            for (const cell of document.cells) {
                const entry = cell.entry;
                if (entry === undefined) continue;
                copy.replaceEntry(cell.address, Entry.rewrite(entry, map, requalify));
                dirty.add(new SheetCell(copy, cell.address));
            }
            // The copy has tables of its own, each named as Excel names one, which its Formulas read (ADR-0833).
            const own = new Map<string, string>();
            for (const table of this.#held.tables.filter(t => t.sheet === source)) {
                const named = this.#freeTableName(table.name);
                own.set(ignoreCaseKey(table.name), named);
                this.holdNames({ ...this.#held, tables: [...this.#held.tables, { ...table, name: named, sheet: copy, id: Symbol(named) }] });
            }
            if (own.size > 0) {
                const ownOf = (table: string): string | undefined => own.get(ignoreCaseKey(table));
                for (const { address, entry } of copy.formulaEntries()) {
                    copy.replaceEntry(address, Entry.respelled(entry, r => {
                        const ownName = ownOf(r.table);
                        return ownName === undefined ? undefined : r.of(ownName).write();
                    }, ownOf));
                }
            }
            // As Excel's copy: the copy has its own of each name the source has, and of each of the Workbook's that names its cells (ADR-0832).
            const copied: HeldName[] = [];
            for (const held of this.#held.names) {
                if (held.scope !== undefined && held.scope !== source) continue;
                const refersTo = Entry.rewrite(held.refersTo,
                    r => (!r.isThreeD && Sheet.names(r.sheetName, sourceName) ? r.with({ sheetName: name }) : r), q => (Sheet.names(q, sourceName) ? name : q));
                if (held.scope === undefined && (refersTo === held.refersTo || this.#held.names.some(n => n.scope === source && equalsIgnoreCase(n.name, held.name)))) continue;
                copied.push({ ...held, scope: copy, refersTo });
            }
            if (copied.length > 0) this.holdNames({ ...this.#held, names: this.#inOrder([...this.#held.names, ...copied]) });
        });
        return { sheet: copy, change };
    }

    /** Puts back a copy, or an inserted Sheet, taken out by an undo. @internal */
    reinsert(sheet: Sheet, index: number): SheetChange {
        return this.#reshape(sheet, () => {
            this.#sheets.splice(index, 0, sheet);
        });
    }

    /**
     * Changes the Workbook's Sheets — which it holds, their order or their names — as one change: the References to
     * other Sheets are forgotten before and learnt again after, and every Formula whose qualifier may now name another
     * Sheet, or none, is recalculated with every volatile Formula, and whatever `mutate` adds. What it changed on
     * `initiator` is returned; what it changed on every other Sheet is reported to the Workbook operation under way.
     */
    #reshape(initiator: Sheet, mutate: (dirty: SheetCellSet) => void): SheetChange {
        // A change, and draws again, as a rename did in Excel (ADR-0180).
        initiator.countChange();
        const before = new Map(this.#sheets.map(s => [s, s.snapshot()] as const));
        for (const sheet of this.#sheets) sheet.unregisterAllRemote();
        const dirty = new SheetCellSet();
        mutate(dirty);
        this.#reshaped = true;
        for (const sheet of this.#sheets) sheet.rebuildDependencies();
        // INDIRECT's text may name a Sheet by a name it has had or now has (ADR-0124): it is volatile.
        for (const sheet of this.#sheets) dirty.addAll(sheet.qualifiedFormulas().map(a => new SheetCell(sheet, a)));
        const from = this.#sheets.includes(initiator) ? initiator : this.#first;
        const recalculated = dirty.size === 0 && !this.#sheets.some(s => s.hasVolatileFormulas)
            ? new Map<Sheet, SheetChange>()
            : Sheet.recalculateWorkbook(this, dirty, from, new Set());
        let own = SheetChange.none;
        for (const sheet of this.#sheets) {
            const change = sheet.diff(before.get(sheet) ?? new Map(), recalculated.get(sheet)?.recalculated ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- a Sheet put back has no snapshot from before, and a Sheet not recalculated recalculated nothing, as C#'s GetValueOrDefault
            if (sheet === initiator) own = change;
            else this.collect(sheet, change);
        }
        return own;
    }

    // Puts back what `#rewrite` recorded, exactly as it was.
    static #putBackRewritten(rewritten: Rewritten): void {
        for (const { sheet, address, entry } of rewritten.entries) sheet.replaceEntry(address, entry);
        for (const { sheet, rules } of rewritten.rules) sheet.workbook.collect(sheet, sheet.putRules(rules));
    }

    /**
     * Rewrites every Formula on every Sheet, a Conditional Format's among them, that names a Sheet through `map` and `requalify`, recording each as it was,
     * and marks it to be recalculated: a Formula left naming no Sheet (`=#REF!*2`) is no longer among the qualified ones
     * the change recalculates.
     */
    #rewrite(map: (reference: Reference) => Reference | undefined, requalify: (qualifier: string) => string | undefined, rewritten: Rewritten, dirty: SheetCellSet): void {
        this.holdNames(this.mapNames(map, requalify));
        for (const sheet of this.#sheets) {
            const { rules } = sheet;
            const after: SheetRules = {
                formats: rules.formats.map(rule => rule.rewritten(map, requalify)),
                validations: rules.validations.map(rule => rule.rewritten(map, requalify)),
                annotations: rules.annotations,
            };
            if (!sameInstances(rules.formats, after.formats) || !sameInstances(rules.validations, after.validations)) {
                rewritten.rules.push({ sheet, rules });
                this.collect(sheet, sheet.putRules(after));
            }
            for (const { address, entry } of sheet.formulaEntries()) {
                // A qualified #REF! (Sheet1!#REF!) is no Reference, but its qualifier is rewritten too.
                if (entry.formula?.includes('!') !== true) continue;
                const mapped = Entry.rewrite(entry, map, requalify);
                if (mapped === entry) continue;
                rewritten.entries.push({ sheet, address, entry });
                sheet.replaceEntry(address, mapped);
                dirty.add(new SheetCell(sheet, address));
            }
        }
    }

    // ---- 3D References (Workbook.ThreeD.cs) ----

    /**
     * A 3D Reference as a Formula is entered with it (ADR-0331 §7): its ends in tab order, each written in its Sheet's
     * own name, and a span of one Sheet written as a Reference to that Sheet. One naming a Sheet the Workbook lacks is
     * left as typed: it is `#NAME?`. @internal
     */
    inTabOrder(reference: Reference): Reference {
        const names = this.#sheets.map(s => s.name);
        const found = ends(reference, names);
        return found === undefined ? reference : spanning(reference, elementAt(names, found[0]), elementAt(names, found[1]));
    }

    /** An Entry with every 3D Reference in it written as `inTabOrder` writes one; the same instance when it holds none, or nothing changes. @internal */
    entryInTabOrder(entry: Entry): Entry {
        const parsed = entry.parsed;
        return parsed !== undefined && [...parsed.references()].some(r => r.isThreeD)
            ? Entry.rewrite(entry, r => (r.isThreeD ? this.inTabOrder(r) : r), q => q)
            : entry;
    }

    /** Whether `reference` is a 3D Reference whose span holds `sheet`, as the Workbook stands. @internal */
    spans(reference: Reference, sheet: Sheet): boolean {
        if (!reference.isThreeD || reference.sheetName === undefined || reference.lastSheetName === undefined) return false;
        return this.span(reference.sheetName, reference.lastSheetName)?.includes(sheet) === true;
    }
}

/** What the Sheet Tables did of their own after an operation (ADR-0833). @internal */
export interface TablesFollowed {
    readonly change: SheetChange;
    readonly undo: () => SheetChange;
    readonly redo: () => SheetChange;
}

/** How many blank rows below a table, and blank columns beside it, an edit may type into. @internal */
export interface TableRoom {
    readonly rows: number;
    readonly columns: number;
}

/** The cells an AutoFilter over the table filters: all but its totals row. */
function filterRange(table: SheetTable): CellRange {
    const { first, last } = table.range;
    return new CellRange(first, new CellAddress(last.row - Number(table.hasTotals), last.column));
}

function definedText(held: HeldName): string {
    if (held.refersTo.formula === undefined) throw new Error('Internal: a Defined Name stands for a Formula.');
    return held.refersTo.formula;
}

function indexOfNames(names: readonly HeldName[]): ReadonlyMap<string, readonly HeldName[]> {
    const index = new Map<string, HeldName[]>();
    for (const held of names) {
        const key = ignoreCaseKey(held.name);
        const same = index.get(key);
        if (same === undefined) index.set(key, [held]);
        else same.push(held);
    }
    return index;
}

function checkDay(today: SheetDay): void {
    const { year, month, day } = today;
    const valid = Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day) && year >= 1 && year <= 9999
        && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
    if (!valid) throw new RangeError(`${String(year)}-${String(month)}-${String(day)} is not a calendar day.`);
    if (serialFromDate(year, month, day) === undefined) {
        throw new RangeError('The Sheet Day is a day from 1 January 1900, where Excel\'s dates begin.');
    }
}

function sameDay(a: SheetDay | undefined, b: SheetDay | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.year === b.year && a.month === b.month && a.day === b.day;
}

/**
 * A 3D Reference as the move of the Sheet named `movedName` leaves it: `before` names the Sheets in their order before
 * the move, and `after` after it. An end that stays on its side of the other is kept; one moved past the other hands
 * its end to the Sheet that stood next to it inward.
 */
function moved(reference: Reference, before: readonly string[], after: readonly string[], movedName: string): Reference {
    const found = ends(reference, before);
    if (found === undefined) return reference;
    const [a, b] = found;
    let first = elementAt(before, a);
    let last = elementAt(before, b);
    if (indexOfName(after, first) < indexOfName(after, last)) return reference;
    if (Sheet.names(first, movedName)) first = elementAt(before, a + 1);
    else last = elementAt(before, b - 1);
    return spanning(reference, first, last);
}

/**
 * A 3D Reference as the deletion of the Sheet named `deletedName` leaves it: an end it names is handed to the Sheet
 * next to it inward, in `before`'s order. `undefined` (`#REF!`) for one whose two ends were that Sheet.
 */
function deleted(reference: Reference, before: readonly string[], deletedName: string): Reference | undefined {
    const found = ends(reference, before);
    if (found === undefined) return reference;
    const [a, b] = found;
    const atA = elementAt(before, a);
    const atB = elementAt(before, b);
    if (a === b) return Sheet.names(atA, deletedName) ? undefined : reference;
    if (!Sheet.names(atA, deletedName) && !Sheet.names(atB, deletedName)) return reference;
    const first = Sheet.names(atA, deletedName) ? elementAt(before, a + 1) : atA;
    const last = Sheet.names(atB, deletedName) ? elementAt(before, b - 1) : atB;
    return spanning(reference, first, last);
}

/** A 3D Reference's two ends by where they stand in `names`, the first first; `undefined` for any other Reference, or one an end of which no Sheet has. */
function ends(reference: Reference, names: readonly string[]): readonly [number, number] | undefined {
    if (!reference.isThreeD || reference.sheetName === undefined || reference.lastSheetName === undefined) return undefined;
    const a = indexOfName(names, reference.sheetName);
    const b = indexOfName(names, reference.lastSheetName);
    return a < 0 || b < 0 ? undefined : [Math.min(a, b), Math.max(a, b)];
}

/** The Reference over the Sheets from `first` to `last`; one to that Sheet alone when they are one. */
function spanning(reference: Reference, first: string, last: string): Reference {
    return Sheet.names(first, last)
        ? reference.with({ sheetName: first, lastSheetName: undefined })
        : reference.with({ sheetName: first, lastSheetName: last });
}

function indexOfName(names: readonly string[], name: string): number {
    return names.findIndex(n => equalsIgnoreCase(n, name));
}

/**
 * What one change to a Workbook did, Sheet by Sheet, reported after its recalculation has completed: every Value it
 * names is already published, and all of them come from that one recalculation (ADR-0047, ADR-0331) — or, for an
 * operation of several edits, from the last of the recalculations its edits were done with.
 */
export class WorkbookChange {
    readonly #changes: readonly { readonly sheet: Sheet; readonly change: SheetChange }[];

    /** @internal */
    constructor(changes: readonly { readonly sheet: Sheet; readonly change: SheetChange }[], changesSheets: boolean) {
        this.#changes = changes;
        this.changesSheets = changesSheets;
    }

    /** Whether the change added, deleted, renamed, moved or copied a Sheet, so that the Sheets and their tabs may differ (ADR-0331). */
    readonly changesSheets: boolean;

    /** The Sheets the change reached, in the Workbook's order: the one it was made on, and every other whose Values or formats it changed. */
    get sheets(): Sheet[] {
        return this.#changes.map(c => c.sheet);
    }

    /** What the change did on `sheet`; a change that changed nothing for a Sheet it did not reach. */
    for(sheet: Sheet): SheetChange {
        return this.#changes.find(c => c.sheet === sheet)?.change ?? SheetChange.none;
    }
}

/**
 * One operation a Workbook has done on one of its Sheets, or on several (`doAll`), as one step of ExSheet's one undo
 * stack (ADR-0048, ADR-0331): undoing it restores what it changed exactly; redoing it does it again.
 */
export class WorkbookStep {
    readonly #undo: () => WorkbookChange;
    readonly #redo: () => WorkbookChange;
    #isUndone = false;

    /** The ranges the operation changed on `sheet`: what an undo or a redo of it selects, as Excel's do (ADR-0331 §3). None for an operation on the Sheets. */
    readonly ranges: readonly CellRange[];

    /** The Sheet the operation was done on: for a Sheet added or copied, the new Sheet. */
    readonly sheet: Sheet;

    /** What doing the operation changed. */
    readonly change: WorkbookChange;

    /** Whether the operation moved cells, so that an address names other cells after it than before (ADR-0804). @internal */
    readonly movesCells: boolean;

    /** @internal */
    constructor(
        sheet: Sheet,
        change: WorkbookChange,
        undo: () => WorkbookChange,
        redo: () => WorkbookChange,
        ranges: readonly CellRange[],
        movesCells = false,
    ) {
        this.movesCells = movesCells;
        this.sheet = sheet;
        this.change = change;
        this.#undo = undo;
        this.#redo = redo;
        this.ranges = [...ranges];
    }

    /** Whether the step is currently undone. */
    get isUndone(): boolean {
        return this.#isUndone;
    }

    /** Undoes the operation, and says what that changed. Throws when the step is already undone. */
    undo(): WorkbookChange {
        if (this.#isUndone) throw new Error('The step is already undone.');
        const change = this.#undo();
        this.#isUndone = true;
        return change;
    }

    /** Does the operation again after `undo`, and says what that changed. Throws when the step is not undone. */
    redo(): WorkbookChange {
        if (!this.#isUndone) throw new Error('Only an undone step can be redone.');
        const change = this.#redo();
        this.#isUndone = false;
        return change;
    }
}


// Whether two Sheet Documents of one Sheet differ in its cells, its rows' and columns' formats, or the widths a user or a Board set.
function recordsOtherwise(a: SheetDocument, b: SheetDocument): boolean {
    return asWritten(a) !== asWritten(b);
}

function asWritten(sheet: SheetDocument): string {
    return new SheetDocument('', '', [], sheet.cells,
        { columns: sheet.columns, rows: sheet.rows, columnWidths: sheet.columnWidths.filter(width => width.kind === 'setByUser') }).toJson();
}

// The edits that give `sheet` the rules, notes and comments `document` records, none for those it holds already.
function rulesTo(sheet: Sheet, document: SheetDocument): readonly SheetEdit[] {
    const { conditionalFormats, dataValidations, annotations } = document;
    return [
        ...(asRecorded({ conditionalFormats }) === asRecorded({ conditionalFormats: sheet.conditionalFormats }) ? [] : [SheetEdit.setConditionalFormats(conditionalFormats)]),
        ...(asRecorded({ dataValidations }) === asRecorded({ dataValidations: sheet.dataValidations }) ? [] : [SheetEdit.setDataValidations(dataValidations)]),
        ...(asRecorded({ annotations }) === asRecorded({ annotations: sheet.annotations }) ? [] : [SheetEdit.setAnnotations(annotations)]),
    ];
}

function asRecorded(rules: Partial<Pick<SheetDocument, 'conditionalFormats' | 'dataValidations' | 'annotations'>>): string {
    return new SheetDocument('', '', [], [], rules).toJson();
}

// What of a Sheet Document `revise` does not change.
function asKept(sheet: SheetDocument): string {
    return new SheetDocument('', '', [], [], {
        isProtected: sheet.isProtected, hiddenRows: sheet.hiddenRows, hiddenColumns: sheet.hiddenColumns, autoFilter: sheet.autoFilter,
        filteredRows: sheet.filteredRows, tabColour: sheet.tabColour, isHidden: sheet.isHidden,
    }).toJson();
}
