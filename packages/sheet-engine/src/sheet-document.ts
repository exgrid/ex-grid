// The serialisable form of a Sheet (C#'s SheetDocument.cs; CONTEXT.md, ADR-0048), read and written as the C#
// engine reads and writes it, so a document written by either opens in the other.
import { overlaps } from '../../shared/src/cell-ranges';
import { CellAddress } from './cell-address';
import { CellBorders, CellColour, CellFill, CellFont, isFontSize, largestFontSize, leastFontSize, maxIndent, NormalFont, TextPlacement, whyNotAFontName, type HorizontalAlignment } from './cell-format';
import { colourText, readColour, readSide, writeSide } from './cell-format-json';
import { CellRange } from './cell-range';
import type { ConditionalFormat } from './conditional-format';
import { readConditionalFormats, writeConditionalFormats } from './conditional-format-json';
import { Annotations, checkedAnnotation, type AnnotatedCell } from './annotation';
import { readAnnotations, writeAnnotations } from './annotation-json';
import { withoutOverlaps, type DataValidation } from './data-validation';
import { readDataValidations, writeDataValidations } from './data-validation-json';
import { Culture } from './culture';
import { equalsIgnoreCase, ignoreCaseKey } from './dotnet';
import { Entry } from './entry';
import { elementAt } from './must';
import { FormulaSyntaxError } from './formula-syntax-error';
import { readsItself, whyNotADefinedName, whyNotStoodFor, type NameOf } from './formulas/defined-name';
import { JsonSyntaxError, JsonWriter, jsonDouble, jsonInt32, jsonText, parseJson, type JsonElement } from './json-element';
import { NumberFormat } from './number-format';
import { Sheet } from './sheet';
import { checkFrozenPanes, SheetSize } from './sheet-size';
import { HiddenPositions, type HiddenRun } from './hidden-positions';
import { OutlineLevels, type OutlineRun } from './outline-levels';
import { maxRowHeight, SheetRowHeights, type SheetRowHeightRun } from './row-heights';
import { MergedCells } from './merged-cells';
import { autoFilterOperators, SheetAutoFilter, type AutoFilterCondition, type AutoFilterCriterion, type AutoFilterOperator } from './auto-filter';
import type { SheetColumnWidthKind } from './sheet-change';
import { SheetDocumentAxisFormat, SheetDocumentCell, SheetDocumentColumnWidth, SheetDocumentError, SheetDocumentTable } from './sheet-document-parts';
import { unreadEntered, UnreadFormula, unreadReasons, type UnreadEntered, type UnreadReason } from './unread-formula';
import { parseTypedError, Value } from './value';
import { whyNotASheetTableName, whyNotATable, type SheetTable, type SheetTableStyle } from './sheet-table';
import type { DefinedName } from './workbook';

/** The parts of a Sheet Document besides its culture, name, Linked Tables and cells. */
export interface SheetDocumentLayout {
    /** The Cell Formats recorded on whole columns, in column order, adjacent columns recorded alike as one run (ADR-0047, ADR-0071). */
    readonly columns?: readonly SheetDocumentAxisFormat[];
    /** The Cell Formats recorded on whole rows, in row order, adjacent rows recorded alike as one run. */
    readonly rows?: readonly SheetDocumentAxisFormat[];
    /** The widths recorded on columns, in column order, adjacent columns of one width and one kind as one run (ADR-0046). */
    readonly columnWidths?: readonly SheetDocumentColumnWidth[];
    /** Whether the Sheet is protected (ADR-0650); not, unless `true`. */
    readonly isProtected?: boolean;
    /** How many leading rows are frozen (ADR-0730); none unless given. */
    readonly frozenRows?: number;
    /** How many leading columns are frozen (ADR-0730); none unless given. */
    readonly frozenColumns?: number;
    /** The rows hidden (ADR-0731); none unless given. */
    readonly hiddenRows?: HiddenPositions;
    /** The columns hidden (ADR-0731); none unless given. */
    readonly hiddenColumns?: HiddenPositions;
    /** The groups of the rows (ADR-0820); none unless given. */
    readonly rowOutline?: OutlineLevels;
    /** The groups of the columns (ADR-0820); none unless given. */
    readonly columnOutline?: OutlineLevels;
    /** The AutoFilter (ADR-0733); none unless given. */
    readonly autoFilter?: SheetAutoFilter | undefined;
    /** The rows the AutoFilter leaves out (ADR-0733); none unless given, and none without an AutoFilter. */
    readonly filteredRows?: HiddenPositions;
    /** The tab's colour as `#RRGGBB` (ADR-0735); none unless given. */
    readonly tabColour?: string | undefined;
    /** Whether the Sheet is hidden (ADR-0735); not, unless `true`. */
    readonly isHidden?: boolean;
    /** The Conditional Formats, first first (ADR-0770); none unless given. */
    readonly conditionalFormats?: readonly ConditionalFormat[];
    /** The Data Validations (ADR-0773); none unless given. Of two over one cell, the first keeps it. */
    readonly dataValidations?: readonly DataValidation[];
    /** The Notes and Comment Threads on its cells (ADR-0776); none unless given. Of two on one cell, the last stands. */
    readonly annotations?: readonly AnnotatedCell[];
    /** The Workbook's Defined Names and the Sheet's own (ADR-0832), for a Sheet Document alone; a Workbook Document records its own. */
    readonly names?: readonly DefinedName[];
    /** The Sheet's tables (ADR-0833); none unless given. */
    readonly tables?: readonly SheetTable[];
    /** The heights set by hand on rows, in points (ADR-0873); none unless given. */
    readonly rowHeights?: SheetRowHeights;
    /** The Merged Cells (ADR-0877), no covered cell of which holds an Entry or an Annotation; none unless given. */
    readonly mergedCells?: MergedCells;
    /** The Normal Font of the Workbook the Sheet is of (ADR-0875); Calibri 11 unless given. */
    readonly normalFont?: NormalFont;
}

/**
 * The serialisable form of a Sheet (CONTEXT.md, ADR-0048): its culture, its name (ADR-0046), the Linked Tables declared
 * on it — names, columns and keys, never rows (ADR-0049) — its Entries, the Cell Formats recorded on its columns, rows
 * and cells (ADR-0047, ADR-0071), the widths set on its columns (ADR-0046), whether it is protected (ADR-0650), its
 * Frozen Panes (ADR-0730), its hidden rows and columns (ADR-0731), the groups of its rows and columns (ADR-0820), its
 * AutoFilter (ADR-0733), its tab colour and whether it is hidden (ADR-0735), its Conditional Formats (ADR-0770), its Data
 * Validations (ADR-0773), its Annotations (ADR-0776), the heights set on its rows (ADR-0873), its Merged Cells (ADR-0877)
 * and the Defined Names its Formulas read (ADR-0832), and never a Value:
 * opening one computes every Value again. The Consumer persists it; ExSheet never does.
 *
 * The document is a format with a version. A reader meeting a version it does not know refuses the document rather
 * than guess at it (ADR-0048); so does a reader meeting anything it does not understand. This engine writes version 22
 * and reads versions 1 to 22, each as the C# engine's remarks on SheetDocument describe.
 */
export class SheetDocument {
    /** The version this engine writes. */
    static readonly currentVersion = 22;

    /** The oldest version this engine reads. */
    static readonly oldestReadableVersion = 1;

    /** The cells that hold something, in row-major order. */
    readonly cells: readonly SheetDocumentCell[];

    /** The Cell Formats recorded on whole columns, in column order. Empty for a document read from version 1 or 2. */
    readonly columns: readonly SheetDocumentAxisFormat[];

    /** The Cell Formats recorded on whole rows, in row order. Empty for a document read from version 1 or 2. */
    readonly rows: readonly SheetDocumentAxisFormat[];

    /** The widths recorded on columns, in column order. Empty for a document read from versions 1 to 3. */
    readonly columnWidths: readonly SheetDocumentColumnWidth[];

    /** The name of the Sheet's declared culture, such as `en-US`; empty for the invariant culture, as .NET names it. */
    readonly culture: string;

    /** The Sheet's name (ADR-0046); `Sheet1` for a document read from version 1. */
    readonly name: string;

    /** The Linked Tables declared on the Sheet, in the order they were declared (ADR-0049). */
    readonly linkedTables: readonly SheetDocumentTable[];

    /** Whether the Sheet is protected (ADR-0650): `false` for a document read from versions 1 to 9. */
    readonly isProtected: boolean;

    /** How many leading rows are frozen (ADR-0730): 0 for none, and for a document read from versions 1 to 10. */
    readonly frozenRows: number;

    /** How many leading columns are frozen (ADR-0730): 0 for none, and for a document read from versions 1 to 10. */
    readonly frozenColumns: number;

    /** The rows hidden (ADR-0731): none, and none for a document read from versions 1 to 11. */
    readonly hiddenRows: HiddenPositions;

    /** The columns hidden (ADR-0731): none, and none for a document read from versions 1 to 11. */
    readonly hiddenColumns: HiddenPositions;

    /** The groups of the rows (ADR-0820): none, and none for a document read from versions 1 to 14. */
    readonly rowOutline: OutlineLevels;

    /** The groups of the columns (ADR-0820): none, and none for a document read from versions 1 to 14. */
    readonly columnOutline: OutlineLevels;

    /** The AutoFilter (ADR-0733): none, and none for a document read from versions 1 to 12. */
    readonly autoFilter: SheetAutoFilter | undefined;

    /** The rows the AutoFilter leaves out (ADR-0733): none, and none for a document read from versions 1 to 12. */
    readonly filteredRows: HiddenPositions;

    /** The tab's colour as `#RRGGBB` (ADR-0735): none, and none for a document read from versions 1 to 13. */
    readonly tabColour: string | undefined;

    /** Whether the Sheet is hidden (ADR-0735): `false` for a document read from versions 1 to 13. */
    readonly isHidden: boolean;

    /** The Conditional Formats, first first (ADR-0770): none, and none for a document read from versions 1 to 15. */
    readonly conditionalFormats: readonly ConditionalFormat[];

    /** The Data Validations, no cell in two (ADR-0773): none, and none for a document read from versions 1 to 16. */
    readonly dataValidations: readonly DataValidation[];

    /** The Annotations, by row and then by column (ADR-0776): none, and none for a document read from versions 1 to 17. */
    readonly annotations: readonly AnnotatedCell[];
    /** The Workbook's Defined Names and the Sheet's own (ADR-0832), by name without regard to case: none for a document read from versions 1 to 18, and for a Sheet of a Workbook Document, which records them once. */
    readonly names: readonly DefinedName[];

    /** The Sheet's tables (ADR-0833), in the order they were defined: none for a document read from versions 1 to 18. */
    readonly tables: readonly SheetTable[];

    /** The heights set by hand on rows, in points (ADR-0873): none, and none for a document read from versions 1 to 19. */
    readonly rowHeights: SheetRowHeights;

    /** The Merged Cells (ADR-0877): none, and none for a document read from versions 1 to 21. */
    readonly mergedCells: MergedCells;

    /** The Normal Font of the Workbook the Sheet is of (ADR-0875): Calibri 11 for a document read from versions 1 to 20. */
    readonly normalFont: NormalFont;

    /** @internal */
    constructor(
        culture: string,
        name: string,
        linkedTables: readonly SheetDocumentTable[],
        cells: readonly SheetDocumentCell[],
        layout: SheetDocumentLayout = {},
    ) {
        this.culture = culture;
        this.name = name;
        this.linkedTables = linkedTables;
        this.cells = cells;
        this.columns = layout.columns ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- a document that records no column format has none, as C#'s init default
        this.rows = layout.rows ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- none recorded is none
        this.columnWidths = layout.columnWidths ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- none recorded is none
        this.isProtected = layout.isProtected === true;
        this.frozenRows = layout.frozenRows ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- none frozen is the state of a Sheet never frozen
        this.frozenColumns = layout.frozenColumns ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- none frozen is none
        checkFrozenPanes(this.frozenRows, this.frozenColumns);
        this.hiddenRows = checkHidden(layout.hiddenRows, SheetSize.excel.rows, 'rows');
        this.hiddenColumns = checkHidden(layout.hiddenColumns, SheetSize.excel.columns, 'columns');
        this.rowOutline = checkOutline(layout.rowOutline, SheetSize.excel.rows, 'rows');
        this.columnOutline = checkOutline(layout.columnOutline, SheetSize.excel.columns, 'columns');
        this.autoFilter = layout.autoFilter;
        this.filteredRows = checkFiltered(layout.autoFilter, layout.filteredRows);
        this.tabColour = checkTabColour(layout.tabColour);
        this.isHidden = layout.isHidden === true;
        this.conditionalFormats = layout.conditionalFormats ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- none recorded is none
        this.dataValidations = withoutOverlaps(layout.dataValidations ?? []); // oxlint-disable-line ex-grid/no-stand-in-default -- none recorded is none
        this.annotations = Annotations.of((layout.annotations ?? []).map(({ address, annotation }) => ({ address, annotation: checkedAnnotation(annotation) }))).list; // oxlint-disable-line ex-grid/no-stand-in-default -- none recorded is none
        this.names = layout.names ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- none defined is none
        this.tables = layout.tables ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- none defined is none
        this.rowHeights = checkHeights(layout.rowHeights);
        this.mergedCells = checkMerged(layout.mergedCells, cells, this.annotations);
        this.normalFont = layout.normalFont ?? NormalFont.default;
    }

    /**
     * A Sheet Document built from its parts, as a reader of another format builds one (ADR-0330): a Sheet named `name`
     * holding `cells` under `culture`, declaring no Linked Table. The cells are recorded in row-major order whatever
     * order they come in. Throws a RangeError for a culture this engine does not know, a name a Sheet cannot have, or a
     * cell that appears twice, or a Defined Name or a table no Workbook can define (ADR-0832, ADR-0833). Nothing is guessed.
     */
    static of(culture: Culture, name: string, cells: Iterable<SheetDocumentCell>, layout: SheetDocumentLayout = {}): SheetDocument {
        Sheet.checkName(name);
        const list: SheetDocumentCell[] = [];
        const seen = new Set<number>();
        for (const cell of cells) {
            if (seen.has(cell.address.key)) throw new RangeError(`The cell ${cell.address.toString()} appears twice.`);
            seen.add(cell.address.key);
            list.push(cell);
        }
        list.sort((a, b) => a.address.compareTo(b.address));
        const document = new SheetDocument(culture.name, name, [], list, layout);
        checkTables([document], document.names, [], message => new RangeError(message));
        checkNames(document.names, [name], [], message => new RangeError(message));
        return document;
    }

    /** The format version the document is written in: `currentVersion`, whatever version it was read from. */
    get version(): number {
        return SheetDocument.currentVersion;
    }

    /** Writes the document as JSON, as the C# engine writes it. */
    toJson(): string {
        const json = new JsonWriter();
        json.startObject();
        json.number('version', SheetDocument.currentVersion);
        json.string('culture', this.culture);
        json.string('name', this.name);
        writeNormalFont(json, this.normalFont);
        SheetDocument.writeTables(json, this.linkedTables);
        SheetDocument.writeNames(json, this.names);
        this.writeBody(json);
        json.endObject();
        return json.toString();
    }

    /** The Linked Tables' declarations, as a Sheet Document and a Workbook Document both write them; nothing for none. @internal */
    static writeTables(json: JsonWriter, tables: readonly SheetDocumentTable[]): void {
        if (tables.length === 0) return;
        json.startArray('linkedTables');
        for (const table of tables) {
            json.startObject();
            json.string('name', table.name);
            json.startArray('columns');
            for (const column of table.columns) json.string(undefined, column);
            json.endArray();
            // One key column is written as its name, as version 7 wrote it; several as a list (version 9).
            if (table.keyColumns.length === 1) {
                json.string('key', elementAt(table.keyColumns, 0));
            } else if (table.keyColumns.length > 1) {
                json.startArray('key');
                for (const column of table.keyColumns) json.string(undefined, column);
                json.endArray();
            }
            json.endObject();
        }
        json.endArray();
    }

    /** The Defined Names, as a Sheet Document and a Workbook Document both write them; nothing for none (version 19; ADR-0832). @internal */
    static writeNames(json: JsonWriter, names: readonly DefinedName[]): void {
        if (names.length === 0) return;
        json.startArray('names');
        for (const { name, sheet, refersTo, hidden } of names) {
            json.startObject();
            json.string('name', name);
            if (sheet !== undefined) json.string('sheet', sheet);
            json.string('refersTo', refersTo);
            if (hidden === true) json.boolean('hidden', true);
            json.endObject();
        }
        json.endArray();
    }

    /** What a Sheet records of its own: the formats on its columns and rows, its column widths and its cells. @internal */
    writeBody(json: JsonWriter): void {
        // Written only for a Protected Sheet (version 10; ADR-0650).
        if (this.isProtected) json.boolean('protected', true);
        // Written only where a pane is frozen (version 11; ADR-0730).
        if (this.frozenRows > 0 || this.frozenColumns > 0) {
            json.startObject('frozen');
            json.number('rows', this.frozenRows);
            json.number('columns', this.frozenColumns);
            json.endObject();
        }
        // Written only where a row or a column is hidden (version 12; ADR-0731).
        if (!this.hiddenRows.isEmpty || !this.hiddenColumns.isEmpty) {
            json.startObject('hidden');
            writeRuns(json, 'rows', this.hiddenRows, run => `${String(run.first + 1)}:${String(run.last + 1)}`);
            writeRuns(json, 'columns', this.hiddenColumns, run => `${CellAddress.columnName(run.first)}:${CellAddress.columnName(run.last)}`);
            json.endObject();
        }
        // Written only where a row or a column is grouped, or a summary stands before its group (version 15; ADR-0820).
        if (!this.rowOutline.isEmpty || !this.columnOutline.isEmpty) {
            json.startObject('outline');
            writeOutline(json, 'rows', this.rowOutline, 'summaryAbove', run => `${String(run.first + 1)}:${String(run.last + 1)}`);
            writeOutline(json, 'columns', this.columnOutline, 'summaryLeft', run => `${CellAddress.columnName(run.first)}:${CellAddress.columnName(run.last)}`);
            json.endObject();
        }
        // Written only where the Sheet has an AutoFilter (version 13; ADR-0733).
        if (this.autoFilter !== undefined) writeAutoFilter(json, this.autoFilter, this.filteredRows);
        // Written only where the tab has a colour, and where the Sheet is hidden (version 14; ADR-0735).
        if (this.tabColour !== undefined) json.string('tabColour', this.tabColour);
        if (this.isHidden) json.boolean('sheetHidden', true);
        // Written only where the Sheet has a rule (version 16; ADR-0770).
        if (this.conditionalFormats.length > 0) writeConditionalFormats(json, 'conditionalFormats', this.conditionalFormats);
        // Written only where the Sheet has one (version 17; ADR-0773).
        if (this.dataValidations.length > 0) writeDataValidations(json, 'dataValidations', this.dataValidations);
        // Written only where the Sheet has one (version 18; ADR-0776).
        if (this.annotations.length > 0) writeAnnotations(json, 'annotations', this.annotations);
        // Written only where the Sheet has a table (version 19; ADR-0833).
        if (this.tables.length > 0) writeSheetTables(json, this.tables);
        writeAxis(json, 'columns', this.columns, run => `${CellAddress.columnName(run.first)}:${CellAddress.columnName(run.last)}`);
        writeAxis(json, 'rows', this.rows, run => `${String(run.first + 1)}:${String(run.last + 1)}`);
        if (this.columnWidths.length > 0) {
            json.startArray('columnWidths');
            for (const run of this.columnWidths) {
                json.startObject();
                json.string('at', `${CellAddress.columnName(run.first)}:${CellAddress.columnName(run.last)}`);
                json.number('width', run.width);
                json.string('kind', run.kind);
                json.endObject();
            }
            json.endArray();
        }
        // Written only where a height is set by hand (version 20; ADR-0873).
        if (!this.rowHeights.isEmpty) {
            json.startArray('rowHeights');
            for (const run of this.rowHeights.runs) {
                json.startObject();
                json.string('at', `${String(run.first + 1)}:${String(run.last + 1)}`);
                json.number('height', run.height);
                json.endObject();
            }
            json.endArray();
        }
        // Written only where cells are merged (version 22; ADR-0877).
        if (!this.mergedCells.isEmpty) {
            json.startArray('mergedCells');
            for (const range of this.mergedCells.ranges) json.string(undefined, range.toString());
            json.endArray();
        }
        json.startArray('cells');
        for (const cell of this.cells) writeCell(json, cell);
        json.endArray();
    }

    /** A cell as the document records it, as JSON: two cells record the same exactly when their texts are equal. @internal */
    static cellJson(cell: SheetDocumentCell): string {
        const json = new JsonWriter();
        writeCell(json, cell);
        return json.toString();
    }

    /**
     * Reads a document written by `toJson`, or by the C# engine. Throws a SheetDocumentError when the version is not
     * one this engine reads (`oldestReadableVersion` to `currentVersion`), or the document holds anything its version
     * does not define. Nothing is guessed.
     */
    static fromJson(text: string): SheetDocument {
        const root = parseDocument(text, 'Sheet Document');
        if (root.kind !== 'object') throw new SheetDocumentError('A Sheet Document is a JSON object.');
        // The version is read before anything else: a document of another version is refused whatever else it holds (ADR-0048).
        const version = property(root, 'version');
        const number = version === undefined ? undefined : jsonInt32(version);
        if (number === undefined) throw new SheetDocumentError('The Sheet Document has no version.');
        if (number < SheetDocument.oldestReadableVersion || number > SheetDocument.currentVersion) {
            throw new SheetDocumentError(
                `The Sheet Document is version ${String(number)}; this engine reads versions ${String(SheetDocument.oldestReadableVersion)} to ${String(SheetDocument.currentVersion)}.`,
                { documentVersion: number });
        }
        return read(root, number, undefined);
    }

    /**
     * Reads one Sheet of a Workbook Document (ADR-0331): its name and what it records of its own, in the current
     * version, under the Workbook's culture. The version, the culture and the Linked Tables are the Workbook's, and are
     * refused here. @internal
     */
    static readSheetOfWorkbook(element: JsonElement, culture: string): SheetDocument {
        if (element.kind !== 'object') throw new SheetDocumentError('A Sheet of a Workbook Document is a JSON object.');
        return read(element, SheetDocument.currentVersion, culture);
    }

    /** The Linked Tables' declarations, as a Sheet Document and a Workbook Document both read them; none declared twice. @internal */
    static readTables(array: JsonElement, version: number): SheetDocumentTable[] {
        if (array.kind !== 'array') throw new SheetDocumentError('The Linked Tables are not an array.');
        const tables: SheetDocumentTable[] = [];
        for (const element of array.items) {
            const table = readTable(element, version);
            if (tables.some(t => equalsIgnoreCase(t.name, table.name))) throw new SheetDocumentError(`The Linked Table '${table.name}' is declared twice.`);
            tables.push(table);
        }
        return tables;
    }

    /** The Defined Names, as a Sheet Document and a Workbook Document both read them, each on its own: `checkNames` judges them together. @internal */
    static readNames(array: JsonElement): DefinedName[] {
        if (array.kind !== 'array') throw new SheetDocumentError('The Defined Names are not an array.');
        return array.items.map(element => {
            if (element.kind !== 'object') throw new SheetDocumentError('A Defined Name is a JSON object.');
            const texts = new Map<string, string>();
            let hidden = false;
            for (const [key, value] of element.properties) {
                if (key === 'hidden') {
                    if (value.kind !== 'true' && value.kind !== 'false') throw new SheetDocumentError(`'${jsonText(value)}' does not say whether a Defined Name is hidden.`);
                    hidden = value.kind === 'true';
                    continue;
                }
                if (key !== 'name' && key !== 'sheet' && key !== 'refersTo') throw new SheetDocumentError(`'${key}' is not part of a Defined Name.`);
                if (value.kind !== 'string') throw new SheetDocumentError(`'${jsonText(value)}' is not a Defined Name's ${key}.`);
                texts.set(key, value.value);
            }
            const name = texts.get('name');
            const refersTo = texts.get('refersTo');
            if (name === undefined || refersTo === undefined) throw new SheetDocumentError('A Defined Name records its name and what it stands for.');
            return { name, sheet: texts.get('sheet'), refersTo, ...(hidden ? { hidden } : {}) };
        });
    }

    /** The culture a document names: `''` is the invariant culture, as .NET names it. Throws a SheetDocumentError for one this engine does not know. @internal */
    static resolveCulture(name: string): Culture {
        if (name === '') return Culture.invariant;
        try {
            return Culture.of(name);
        } catch (e) {
            throw new SheetDocumentError(`The culture '${name}' is not known here.`, { cause: e });
        }
    }
}

/**
 * Refuses, with `refusal`, Defined Names no Workbook of `sheets` declaring `tables` can define (ADR-0832): one that is no
 * name, one defined twice, a Linked Table's, one of a Sheet the document does not hold, one that stands for what cannot
 * be read or for a relative Reference, and one that stands for itself. @internal
 */
export function checkNames(
    names: readonly DefinedName[], sheets: readonly string[], tables: readonly SheetDocumentTable[], refusal: (message: string) => Error,
): void {
    const held: NameOf<string>[] = [];
    const find = (name: string, scope: string | undefined): NameOf<string> | undefined => held.find(n => n.scope === scope && equalsIgnoreCase(n.name, name));
    for (const { name, sheet, refersTo } of names) {
        const why = whyNotADefinedName(name);
        if (why !== undefined) throw refusal(why);
        if (tables.some(t => equalsIgnoreCase(t.name, name))) throw refusal(`'${name}' is a Linked Table's name.`);
        const scope = sheet === undefined ? undefined : sheets.find(s => equalsIgnoreCase(s, sheet));
        if (sheet !== undefined && scope === undefined) throw refusal(`The Defined Name '${name}' is of the Sheet '${sheet}', which the document does not hold.`);
        if (find(name, scope) !== undefined) throw refusal(`The Defined Name '${name}' is defined twice.`);
        let entry: Entry;
        try {
            entry = Entry.fromFormula(refersTo);
        } catch (e) {
            if (e instanceof FormulaSyntaxError) throw refusal(`What the Defined Name '${name}' stands for cannot be read: ${e.message}`);
            throw e;
        }
        const whyNot = whyNotStoodFor(name, entry);
        if (whyNot !== undefined) throw refusal(whyNot);
        held.push({ name, scope, refersTo: entry, hidden: false });
    }
    for (const own of held) {
        const standsForItself = readsItself<string>(own, (name, qualifier, from) => {
            const scope = qualifier === undefined ? from : sheets.find(s => equalsIgnoreCase(s, qualifier));
            if (qualifier !== undefined && scope === undefined) return undefined;
            return (scope === undefined ? undefined : find(name, scope)) ?? find(name, undefined);
        });
        if (standsForItself) throw refusal(`The Defined Name '${own.name}' stands for itself.`);
    }
}

/** Parses a document's text, refusing text that is not JSON as the document's refusal. @internal */
export function parseDocument(text: string, what: string): JsonElement {
    try {
        return parseJson(text);
    } catch (e) {
        if (e instanceof JsonSyntaxError) throw new SheetDocumentError(`The ${what} is not JSON.`, { cause: e });
        throw e;
    }
}

/** The first property of `object` named `name`, as `TryGetProperty` finds it; `undefined` for none. @internal */
export function property(object: JsonElement & { kind: 'object' }, name: string): JsonElement | undefined {
    return object.properties.find(([n]) => n === name)?.[1];
}

/** The Sheet as a Sheet Document declaring `tables`: none for a Sheet of a Workbook Document, which records them once (ADR-0331). @internal */
export function sheetDocumentOf(sheet: Sheet, tables: readonly SheetDocumentTable[] = sheet.tableDeclarations, names: readonly DefinedName[] = []): SheetDocument {
    const parts = sheet.toDocumentParts();
    return new SheetDocument(sheet.culture.name, sheet.name, tables, parts.cells,
        { ...parts, isProtected: sheet.isProtected, frozenRows: sheet.frozenRows, frozenColumns: sheet.frozenColumns,
          hiddenRows: sheet.hiddenRows, hiddenColumns: sheet.hiddenColumns, rowOutline: sheet.rowOutline, columnOutline: sheet.columnOutline,
          ...(sheet.autoFilter === undefined ? {} : { autoFilter: sheet.autoFilter, filteredRows: sheet.filteredRows }),
          tabColour: sheet.tabColour, isHidden: sheet.isHidden, conditionalFormats: sheet.conditionalFormats, dataValidations: sheet.dataValidations, annotations: sheet.annotations, rowHeights: sheet.rowHeights, mergedCells: sheet.mergedCells, normalFont: sheet.workbook.normalFont, names, tables: sheet.tables });
}

/** A cell as a Sheet Document records it, one object of its `"cells"`. */
function writeCell(json: JsonWriter, cell: SheetDocumentCell): void {
    json.startObject();
    json.string('at', cell.address.toString());
    const entry = cell.entry;
    if (entry !== undefined) {
        if (entry.formula !== undefined) {
            json.string('formula', entry.formula);
            if (entry.unread !== undefined) writeUnread(json, entry.unread);
        } else {
            const constant = entry.constant;
            if (constant === undefined) throw new Error('Internal: an Entry holds neither a Formula nor a constant.');
            writeConstant(json, constant);
        }
    }
    writeCellFormat(json, cell.numberFormat, cell.alignment, cell.font, cell.fill, cell.borders, cell.locked, cell.placement);
    json.endObject();
}

/** What the file saved for an Unread Cell (version 19; ADR-0835): why, how it is entered unless in its cell alone, and its Values, each as a cell's constant is written. */
function writeUnread(json: JsonWriter, unread: UnreadFormula): void {
    json.startObject('unread');
    json.string('reason', unread.reason);
    if (unread.entered !== 'cell') json.string('entered', unread.entered);
    json.startArray('values');
    for (const row of unread.values) {
        json.startArray();
        for (const value of row) {
            json.startObject();
            if (value !== undefined) writeConstant(json, value);
            json.endObject();
        }
        json.endArray();
    }
    json.endArray();
    json.endObject();
}

/** A constant as the one property that says its kind. */
function writeConstant(json: JsonWriter, constant: Value): void {
    switch (constant.kind) {
        case 'number': json.number('number', constant.number); break;
        case 'text': json.string('text', constant.text); break;
        case 'boolean': json.boolean('boolean', constant.boolean); break;
        case 'error': json.string('error', constant.error); break;
        default: throw new Error(`Internal: ${String(constant.kind satisfies never)} is not a constant's kind.`);
    }
}

function writeAxis(json: JsonWriter, name: string, runs: readonly SheetDocumentAxisFormat[], at: (run: SheetDocumentAxisFormat) => string): void {
    if (runs.length === 0) return;
    json.startArray(name);
    for (const run of runs) {
        json.startObject();
        json.string('at', at(run));
        writeCellFormat(json, run.numberFormat, run.alignment, run.font, run.fill, run.borders, run.locked, run.placement);
        json.endObject();
    }
    json.endArray();
}

/**
 * The parts of a Cell Format a cell, row or column records, each only where it records one: `"format"`, `"align"`,
 * `"font"` (only what differs from the default Font; its typeface's `"name"` and its `"size"`, version 21; ADR-0875), `"fill"` (`"none"` or `"#RRGGBB"`), `"borders"` (each side
 * that has a line, as `"style"` in Excel's file's name for it and `"color"`), `"locked"` (`true` or `false`,
 * version 10; ADR-0650) and `"placement"` (what differs from the default: `"vertical"`, `"wrap"` and `"indent"`, version 20;
 * ADR-0873). An Automatic colour is not written.
 */
function writeCellFormat(
    json: JsonWriter, format: NumberFormat | undefined, alignment: HorizontalAlignment | undefined, font: CellFont | undefined,
    fill: CellFill | undefined, borders: CellBorders | undefined, locked: boolean | undefined, placement: TextPlacement | undefined,
): void {
    if (format !== undefined) json.string(format.isUnread ? 'unreadFormat' : 'format', format.code);
    if (alignment !== undefined) json.string('align', alignment);
    if (font !== undefined) {
        json.startObject('font');
        if (!font.colour.isAutomatic) json.string('color', colourText(font.colour));
        if (font.bold) json.boolean('bold', true);
        if (font.italic) json.boolean('italic', true);
        if (font.underline) json.boolean('underline', true);
        if (font.strikethrough) json.boolean('strikethrough', true);
        if (font.name !== undefined) json.string('name', font.name);
        if (font.size !== undefined) json.number('size', font.size);
        json.endObject();
    }
    if (fill !== undefined) json.string('fill', fill.colour === undefined ? 'none' : colourText(fill.colour));
    if (borders !== undefined) {
        json.startObject('borders');
        writeSide(json, 'top', borders.top);
        writeSide(json, 'bottom', borders.bottom);
        writeSide(json, 'left', borders.left);
        writeSide(json, 'right', borders.right);
        json.endObject();
    }
    if (locked !== undefined) json.boolean('locked', locked);
    if (placement !== undefined) {
        json.startObject('placement');
        if (placement.verticalAlignment !== 'bottom') json.string('vertical', placement.verticalAlignment);
        if (placement.wrap) json.boolean('wrap', true);
        if (placement.indent > 0) json.number('indent', placement.indent);
        json.endObject();
    }
}

/** Reads a Sheet Document's object, or with `workbookCulture` one Sheet of a Workbook Document. */
function read(root: JsonElement & { kind: 'object' }, number: number, workbookCulture: string | undefined): SheetDocument {
    let culture = workbookCulture;
    let name: string | undefined;
    let tables: SheetDocumentTable[] = [];
    let names: DefinedName[] = [];
    const cells: SheetDocumentCell[] = [];
    const seen = new Set<number>();
    let columns: SheetDocumentAxisFormat[] = [];
    let rows: SheetDocumentAxisFormat[] = [];
    let widths: SheetDocumentColumnWidth[] = [];
    let isProtected = false;
    let frozen: readonly [number, number] = [0, 0];
    let hidden: readonly [HiddenPositions, HiddenPositions] = [HiddenPositions.none, HiddenPositions.none];
    let outline: readonly [OutlineLevels, OutlineLevels] = [OutlineLevels.none, OutlineLevels.none];
    let autoFilter: { readonly filter: SheetAutoFilter; readonly filtered: HiddenPositions } | undefined;
    let tabColour: string | undefined;
    let isHidden = false;
    let conditionalFormats: readonly ConditionalFormat[] = [];
    let dataValidations: readonly DataValidation[] = [];
    let annotations: readonly AnnotatedCell[] = [];
    let sheetTables: SheetTable[] = [];
    let rowHeights = SheetRowHeights.none;
    let mergedCells = MergedCells.none;
    let normalFont = NormalFont.default;
    for (const [key, value] of root.properties) {
        if (key === 'version' && workbookCulture === undefined) continue;
        if (key === 'culture' && workbookCulture === undefined) {
            if (value.kind !== 'string') throw new SheetDocumentError('The culture is not a string.');
            culture = value.value;
        } else if (key === 'name' && number >= 2) {
            if (value.kind !== 'string') throw new SheetDocumentError('The name is not a string.');
            name = value.value;
            const why = Sheet.whyNotAName(name);
            if (why !== undefined) throw new SheetDocumentError(`'${name}' is not a Sheet's name: ${why}`);
        } else if (key === 'normalFont' && number >= 21 && workbookCulture === undefined) {
            normalFont = readNormalFont(value);
        } else if (key === 'linkedTables' && number >= 2 && workbookCulture === undefined) {
            tables = SheetDocument.readTables(value, number);
        } else if (key === 'names' && number >= 19 && workbookCulture === undefined) {
            names = SheetDocument.readNames(value);
        } else if (key === 'protected' && number >= 10) {
            if (value.kind !== 'true' && value.kind !== 'false') throw new SheetDocumentError(`'${jsonText(value)}' does not say whether the Sheet is protected.`);
            isProtected = value.kind === 'true';
        } else if (key === 'frozen' && number >= 11) {
            frozen = readFrozen(value);
        } else if (key === 'hidden' && number >= 12) {
            hidden = readHidden(value);
        } else if (key === 'outline' && number >= 15) {
            outline = readOutline(value);
        } else if (key === 'autoFilter' && number >= 13) {
            autoFilter = readAutoFilter(value);
        } else if (key === 'tabColour' && number >= 14) {
            if (value.kind !== 'string' || !isTabColour(value.value)) throw new SheetDocumentError(`'${jsonText(value)}' is not a tab colour, #RRGGBB.`);
            tabColour = value.value;
        } else if (key === 'sheetHidden' && number >= 14) {
            if (value.kind !== 'true' && value.kind !== 'false') throw new SheetDocumentError(`'${jsonText(value)}' does not say whether the Sheet is hidden.`);
            isHidden = value.kind === 'true';
        } else if (key === 'conditionalFormats' && number >= 16) {
            conditionalFormats = readConditionalFormats(value);
        } else if (key === 'dataValidations' && number >= 17) {
            dataValidations = readDataValidations(value);
        } else if (key === 'annotations' && number >= 18) {
            annotations = readAnnotations(value);
        } else if (key === 'tables' && number >= 19) {
            sheetTables = readSheetTables(value);
        } else if (key === 'columns' && number >= 3) {
            // The whole Sheet is recorded as whole columns (A:XFD), so a column run may span every row and every column.
            columns = readAxis(value, 'column', number, text => {
                const r = text === undefined ? undefined : CellRange.tryParse(text);
                return r?.isWholeColumns === true ? [r.first.column, r.last.column] : undefined;
            });
        } else if (key === 'rows' && number >= 3) {
            rows = readAxis(value, 'row', number, text => {
                const r = text === undefined ? undefined : CellRange.tryParse(text);
                return r?.isWholeRows === true && !r.isWholeColumns ? [r.first.row, r.last.row] : undefined;
            });
        } else if (key === 'columnWidths' && number >= 4) {
            widths = readWidths(value, number);
        } else if (key === 'rowHeights' && number >= 20) {
            rowHeights = readHeights(value);
        } else if (key === 'mergedCells' && number >= 22) {
            mergedCells = readMerged(value);
        } else if (key === 'cells') {
            if (value.kind !== 'array') throw new SheetDocumentError('The cells are not an array.');
            for (const element of value.items) {
                const cell = readCell(element, number);
                if (seen.has(cell.address.key)) throw new SheetDocumentError(`The cell ${cell.address.toString()} appears twice.`);
                seen.add(cell.address.key);
                cells.push(cell);
            }
        } else {
            throw new SheetDocumentError(workbookCulture === undefined
                ? `'${key}' is not part of a version ${String(number)} Sheet Document.`
                : `'${key}' is not part of a Sheet of a Workbook Document.`);
        }
    }
    if (culture === undefined) throw new SheetDocumentError('The Sheet Document records no culture.');
    if (number >= 2 && name === undefined) {
        throw new SheetDocumentError(workbookCulture === undefined ? 'The Sheet Document records no name.' : 'A Sheet of the Workbook Document records no name.');
    }
    SheetDocument.resolveCulture(culture);
    cells.sort((a, b) => a.address.compareTo(b.address));
    checkNames(names, [name ?? Sheet.defaultName], tables, message => new SheetDocumentError(message));
    const document = new SheetDocument(culture, name ?? Sheet.defaultName, tables, cells,
        { columns, rows, columnWidths: widths, isProtected, frozenRows: frozen[0], frozenColumns: frozen[1],
          hiddenRows: hidden[0], hiddenColumns: hidden[1], rowOutline: outline[0], columnOutline: outline[1],
          ...(autoFilter === undefined ? {} : { autoFilter: autoFilter.filter, filteredRows: autoFilter.filtered }),
          tabColour, isHidden, conditionalFormats, dataValidations, annotations, rowHeights, mergedCells, normalFont, names, tables: sheetTables });
    checkTables([document], names, tables, message => new SheetDocumentError(message));
    return document;
}

/** The Sheet's tables as `writeBody` writes them: no header row, a totals row and each part of a style only where the table has it. */
function writeSheetTables(json: JsonWriter, tables: readonly SheetTable[]): void {
    json.startArray('tables');
    for (const { name, range, columns, hasHeaders, hasTotals, style } of tables) {
        json.startObject();
        json.string('name', name);
        json.string('range', range.toString());
        json.startArray('columns');
        for (const column of columns) json.string(undefined, column);
        json.endArray();
        if (!hasHeaders) json.boolean('headers', false);
        if (hasTotals) json.boolean('totals', true);
        if (style !== undefined) {
            json.startObject('style');
            if (style.name !== undefined) json.string('name', style.name);
            for (const part of styleParts) if (style[part]) json.boolean(part, true);
            json.endObject();
        }
        json.endObject();
    }
    json.endArray();
}

const styleParts = ['firstColumn', 'lastColumn', 'rowStripes', 'columnStripes'] as const;

function readSheetTables(array: JsonElement): SheetTable[] {
    if (array.kind !== 'array') throw new SheetDocumentError('The tables are not an array.');
    return array.items.map(element => {
        if (element.kind !== 'object') throw new SheetDocumentError('A table is a JSON object.');
        let name: string | undefined;
        let range: CellRange | undefined;
        let columns: string[] | undefined;
        let hasHeaders = true;
        let hasTotals = false;
        let style: SheetTableStyle | undefined;
        for (const [key, value] of element.properties) {
            if (key === 'name' && value.kind === 'string') {
                name = value.value;
            } else if (key === 'range' && value.kind === 'string') {
                range = CellRange.tryParse(value.value);
                if (range === undefined) throw new SheetDocumentError(`'${value.value}' is not a table's range.`);
            } else if (key === 'columns' && value.kind === 'array') {
                columns = value.items.map(c => {
                    if (c.kind !== 'string') throw new SheetDocumentError(`'${jsonText(c)}' is not a column name.`);
                    return c.value;
                });
            } else if (key === 'headers' && (value.kind === 'true' || value.kind === 'false')) {
                hasHeaders = value.kind === 'true';
            } else if (key === 'totals' && (value.kind === 'true' || value.kind === 'false')) {
                hasTotals = value.kind === 'true';
            } else if (key === 'style' && value.kind === 'object') {
                style = readTableStyle(value);
            } else {
                throw new SheetDocumentError(`'${key}' of ${jsonText(value)} is not part of a table.`);
            }
        }
        if (name === undefined || range === undefined || columns === undefined) throw new SheetDocumentError('A table records its name, its range and its columns.');
        return { name, range, columns, hasHeaders, hasTotals, ...(style === undefined ? {} : { style }) };
    });
}

function readTableStyle(element: JsonElement & { kind: 'object' }): SheetTableStyle {
    let name: string | undefined;
    const parts = { firstColumn: false, lastColumn: false, rowStripes: false, columnStripes: false };
    for (const [key, value] of element.properties) {
        const part = styleParts.find(p => p === key);
        if (key === 'name' && value.kind === 'string') name = value.value;
        else if (part !== undefined && (value.kind === 'true' || value.kind === 'false')) parts[part] = value.kind === 'true';
        else throw new SheetDocumentError(`'${key}' of ${jsonText(value)} is not part of a table's style.`);
    }
    return { name, ...parts };
}

/**
 * Refuses, with `refusal`, tables no Workbook of `sheets` with those names can hold (ADR-0833): one that is no table, one
 * whose name something else has, two that share cells, and one over a Merged Cell (ADR-0877). That a header's cells hold the columns' names is judged as the
 * Workbook opens, since a document of changes holds the cells changed alone. @internal
 */
export function checkTables(sheets: readonly SheetDocument[], names: readonly DefinedName[], linked: readonly SheetDocumentTable[], refusal: (message: string) => Error): void {
    const seen = new Set<string>();
    for (const sheet of sheets) {
        sheet.tables.forEach((table, i) => {
            const why = whyNotASheetTableName(table.name) ?? whyNotATable(table.range, table.columns, table.hasHeaders, table.hasTotals);
            if (why !== undefined) throw refusal(why);
            if (seen.has(ignoreCaseKey(table.name))) throw refusal(`Two tables are named '${table.name}'.`);
            seen.add(ignoreCaseKey(table.name));
            if (names.some(n => equalsIgnoreCase(n.name, table.name))) throw refusal(`'${table.name}' is a Defined Name and a table.`);
            if (linked.some(t => equalsIgnoreCase(t.name, table.name))) throw refusal(`'${table.name}' is a Linked Table's name.`);
            const other = sheet.tables.slice(0, i).find(t => overlaps(t.range, table.range));
            if (other !== undefined) throw refusal(`The tables '${other.name}' and '${table.name}' share cells.`);
            const [merged] = sheet.mergedCells.touching(table.range);
            if (merged !== undefined) throw refusal(`The table '${table.name}' and the Merged Cell ${merged.toString()} share cells.`);
        });
    }
}

/** Whether `text` is a tab colour as a document records one: `#` and six hexadecimal digits, upper case (ADR-0735). @internal */
export function isTabColour(text: string): boolean {
    return /^#[0-9A-F]{6}$/u.test(text);
}

// A tab colour given to a document: none, or `#RRGGBB` in upper case.
function checkTabColour(colour: string | undefined): string | undefined {
    if (colour !== undefined && !isTabColour(colour)) throw new RangeError(`'${colour}' is not a tab colour: give #RRGGBB, in upper case.`);
    return colour;
}

/** A Sheet's `"frozen"`: `rows` and `columns`, each a count a Sheet can freeze, at least one above 0 (ADR-0730). */
function readFrozen(element: JsonElement): readonly [number, number] {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' does not say which panes are frozen.`);
    let rows: number | undefined;
    let columns: number | undefined;
    for (const [key, value] of element.properties) {
        const count = jsonInt32(value);
        if (key === 'rows' && rows === undefined) rows = count ?? Number.NaN;
        else if (key === 'columns' && columns === undefined) columns = count ?? Number.NaN;
        else throw new SheetDocumentError(`'${key}' is not part of a Sheet's frozen panes.`);
    }
    if (rows === undefined || columns === undefined) throw new SheetDocumentError('The frozen panes record their rows and their columns.');
    try {
        checkFrozenPanes(rows, columns);
    } catch (e) {
        throw new SheetDocumentError(`'${jsonText(element)}' are not panes a Sheet can freeze.`, { cause: e });
    }
    if (rows === 0 && columns === 0) throw new SheetDocumentError('The frozen panes freeze nothing; a Sheet with none records none.');
    return [rows, columns];
}

/** The hidden rows or columns a document gives, checked inside Excel's `edge` and leaving one shown (ADR-0731). */
function checkHidden(hidden: HiddenPositions | undefined, edge: number, axis: string): HiddenPositions {
    if (hidden === undefined) return HiddenPositions.none;
    const last = hidden.runs.at(-1);
    if (last !== undefined && last.last >= edge) throw new SheetDocumentError(`A Sheet has ${String(edge)} ${axis}, and the hidden ${axis} run past them.`);
    if (hidden.hasAll(0, edge - 1)) throw new SheetDocumentError(`Every one of the Sheet's ${axis} is hidden; a Sheet shows at least one.`);
    return hidden;
}

/** The heights a document gives its rows, checked inside Excel's extent (ADR-0873). */
function checkHeights(heights: SheetRowHeights | undefined): SheetRowHeights {
    if (heights === undefined) return SheetRowHeights.none;
    const last = heights.runs.at(-1);
    if (last !== undefined && last.last >= SheetSize.excel.rows) throw new SheetDocumentError(`A Sheet has ${String(SheetSize.excel.rows)} rows, and the row heights run past them.`);
    return heights;
}

/** The Merged Cells a document gives, checked against its cells and Annotations: a covered cell holds neither (ADR-0877). */
function checkMerged(merged: MergedCells | undefined, cells: readonly SheetDocumentCell[], annotations: readonly AnnotatedCell[]): MergedCells {
    if (merged === undefined || merged.isEmpty) return MergedCells.none;
    const covered = cells.find(cell => cell.entry !== undefined && merged.isCovered(cell.address));
    if (covered !== undefined) {
        throw new SheetDocumentError(`${covered.address.toString()} holds an Entry, and is covered by the Merged Cell ${String(merged.at(covered.address))}.`);
    }
    const annotated = annotations.find(({ address }) => merged.isCovered(address));
    if (annotated !== undefined) {
        throw new SheetDocumentError(`${annotated.address.toString()} has an Annotation, and is covered by the Merged Cell ${String(merged.at(annotated.address))}.`);
    }
    return merged;
}

/** A Sheet's `"mergedCells"` (version 22; ADR-0877): ranges of two cells or more, no two sharing one. */
function readMerged(array: JsonElement): MergedCells {
    if (array.kind !== 'array') throw new SheetDocumentError('The Merged Cells are not an array.');
    const ranges = array.items.map(element => {
        const range = element.kind === 'string' ? CellRange.tryParse(element.value) : undefined;
        if (range === undefined || range.cellCount < 2) throw new SheetDocumentError(`'${jsonText(element)}' is not a Merged Cell: a range of two cells or more.`);
        return range;
    });
    const shared = MergedCells.sharing(ranges);
    if (shared !== undefined) throw new SheetDocumentError(`The Merged Cells ${shared[0].toString()} and ${shared[1].toString()} share a cell.`);
    return MergedCells.of(ranges);
}

/** The rows an AutoFilter leaves out, checked inside its range below its header row (ADR-0733). */
function checkFiltered(filter: SheetAutoFilter | undefined, filtered: HiddenPositions | undefined): HiddenPositions {
    if (filtered === undefined || filtered.isEmpty) return HiddenPositions.none;
    if (filter === undefined) throw new SheetDocumentError('A Sheet with no AutoFilter has no filtered rows.');
    const first = filtered.runs[0];
    const last = filtered.runs.at(-1);
    if (first === undefined || last === undefined || first.first <= filter.headerRow || last.last > filter.range.last.row) {
        throw new SheetDocumentError(`The filtered rows run outside the rows the AutoFilter over ${filter.range.toString()} filters.`);
    }
    return filtered;
}

// A Sheet's "autoFilter": its range, its criteria by column letter, and the rows it leaves out (version 13; ADR-0733).
function writeAutoFilter(json: JsonWriter, filter: SheetAutoFilter, filtered: HiddenPositions): void {
    json.startObject('autoFilter');
    json.string('range', filter.range.toString());
    if (filter.filters) {
        json.startArray('columns');
        for (const [column, criterion] of filter.criteria) {
            json.startObject();
            json.string('column', CellAddress.columnName(column));
            if (criterion.kind === 'values') {
                json.startArray('values');
                for (const text of criterion.values) json.string(undefined, text);
                json.endArray();
                json.boolean('blanks', criterion.blanks);
            } else {
                json.startArray('conditions');
                for (const condition of criterion.conditions) {
                    json.startObject();
                    json.string('operator', condition.operator);
                    json.string('operand', condition.operand);
                    json.endObject();
                }
                json.endArray();
                json.string('join', criterion.join);
            }
            json.endObject();
        }
        json.endArray();
    }
    writeRuns(json, 'filtered', filtered, run => `${String(run.first + 1)}:${String(run.last + 1)}`);
    json.endObject();
}

function readAutoFilter(element: JsonElement): { readonly filter: SheetAutoFilter; readonly filtered: HiddenPositions } {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' is not an AutoFilter.`);
    let range: CellRange | undefined;
    let criteria: Map<number, AutoFilterCriterion> | undefined;
    let filtered: HiddenPositions | undefined;
    for (const [key, value] of element.properties) {
        if (key === 'range' && range === undefined) {
            const given = value.kind === 'string' ? CellRange.tryParse(value.value) : undefined;
            if (given === undefined || given.isWholeColumns || given.isWholeRows || given.rowCount < 2) {
                throw new SheetDocumentError(`'${jsonText(value)}' is not an AutoFilter's range: a header row and the rows below it.`);
            }
            range = given;
        } else if (key === 'columns' && criteria === undefined) {
            criteria = readCriteria(value);
        } else if (key === 'filtered' && filtered === undefined) {
            filtered = readRuns(value, 'row', text => {
                const r = CellRange.tryParse(text);
                return r?.isWholeRows === true ? [r.first.row, r.last.row] : undefined;
            });
        } else {
            throw new SheetDocumentError(`'${key}' is not part of an AutoFilter.`);
        }
    }
    if (range === undefined) throw new SheetDocumentError('An AutoFilter names its range.');
    let filter: SheetAutoFilter;
    try {
        filter = SheetAutoFilter.of(range, criteria);
    } catch (error) { // a criterion outside the range is the document's fault, said as one
        if (error instanceof RangeError) throw new SheetDocumentError(error.message);
        throw error;
    }
    return { filter, filtered: checkFiltered(filter, filtered) };
}

function readCriteria(array: JsonElement): Map<number, AutoFilterCriterion> {
    if (array.kind !== 'array' || array.items.length === 0) throw new SheetDocumentError('An AutoFilter\'s columns are not an array of criteria.');
    const criteria = new Map<number, AutoFilterCriterion>();
    for (const item of array.items) {
        if (item.kind !== 'object') throw new SheetDocumentError(`'${jsonText(item)}' is not an AutoFilter's criterion.`);
        let column: number | undefined;
        let values: string[] | undefined;
        let blanks: boolean | undefined;
        let conditions: AutoFilterCondition[] | undefined;
        let join: 'and' | 'or' | undefined;
        for (const [key, value] of item.properties) {
            if (key === 'column' && column === undefined && value.kind === 'string') {
                const at = CellRange.tryParse(`${value.value}:${value.value}`);
                if (at?.isWholeColumns !== true || at.first.column !== at.last.column) throw new SheetDocumentError(`'${value.value}' is not a column.`);
                column = at.first.column;
            } else if (key === 'values' && values === undefined && value.kind === 'array') {
                values = value.items.map(text => {
                    if (text.kind !== 'string') throw new SheetDocumentError(`'${jsonText(text)}' is not a shown text.`);
                    return text.value;
                });
            } else if (key === 'blanks' && blanks === undefined && (value.kind === 'true' || value.kind === 'false')) {
                blanks = value.kind === 'true';
            } else if (key === 'conditions' && conditions === undefined && value.kind === 'array' && value.items.length >= 1 && value.items.length <= 2) {
                conditions = value.items.map(readCondition);
            } else if (key === 'join' && join === undefined && value.kind === 'string' && (value.value === 'and' || value.value === 'or')) {
                join = value.value;
            } else {
                throw new SheetDocumentError(`'${key}' is not part of an AutoFilter's criterion, or not as written.`);
            }
        }
        if (column === undefined) throw new SheetDocumentError('An AutoFilter\'s criterion names its column.');
        if (criteria.has(column)) throw new SheetDocumentError(`The AutoFilter names column ${CellAddress.columnName(column)} twice.`);
        if (values !== undefined && blanks !== undefined && conditions === undefined && join === undefined) {
            criteria.set(column, { kind: 'values', values, blanks });
        } else if (conditions !== undefined && join !== undefined && values === undefined && blanks === undefined) {
            criteria.set(column, { kind: 'conditions', conditions, join });
        } else {
            throw new SheetDocumentError(`Column ${CellAddress.columnName(column)}'s criterion is neither a value list with its blanks nor conditions with their join.`);
        }
    }
    return criteria;
}

function readCondition(element: JsonElement): AutoFilterCondition {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' is not a condition.`);
    let operator: AutoFilterOperator | undefined;
    let operand: string | undefined;
    for (const [key, value] of element.properties) {
        if (key === 'operator' && operator === undefined && value.kind === 'string') {
            operator = autoFilterOperators.find(each => each === value.value);
            if (operator === undefined) throw new SheetDocumentError(`'${value.value}' is no AutoFilter operator.`);
        } else if (key === 'operand' && operand === undefined && value.kind === 'string') {
            operand = value.value;
        } else {
            throw new SheetDocumentError(`'${key}' is not part of a condition, or not as written.`);
        }
    }
    if (operator === undefined || operand === undefined) throw new SheetDocumentError('A condition names its operator and its operand.');
    return { operator, operand };
}

function writeRuns(json: JsonWriter, name: string, hidden: HiddenPositions, at: (run: HiddenRun) => string): void {
    if (hidden.isEmpty) return;
    json.startArray(name);
    for (const run of hidden.runs) json.string(undefined, at(run));
    json.endArray();
}

/** A Sheet's `"hidden"`: `rows` as runs such as `"5:6"`, `columns` as runs such as `"C:D"`, at least one (ADR-0731). */
function readHidden(element: JsonElement): readonly [HiddenPositions, HiddenPositions] {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' does not say which rows and columns are hidden.`);
    let rows: HiddenPositions | undefined;
    let columns: HiddenPositions | undefined;
    for (const [key, value] of element.properties) {
        if (key === 'rows' && rows === undefined) {
            rows = readRuns(value, 'row', text => {
                const r = CellRange.tryParse(text);
                return r?.isWholeRows === true ? [r.first.row, r.last.row] : undefined;
            });
        } else if (key === 'columns' && columns === undefined) {
            columns = readRuns(value, 'column', text => {
                const r = CellRange.tryParse(text);
                return r?.isWholeColumns === true ? [r.first.column, r.last.column] : undefined;
            });
        } else {
            throw new SheetDocumentError(`'${key}' is not part of a Sheet's hidden rows and columns.`);
        }
    }
    if (rows === undefined && columns === undefined) throw new SheetDocumentError('The hidden rows and columns name neither; a Sheet with none records none.');
    return [rows ?? HiddenPositions.none, columns ?? HiddenPositions.none]; // an axis not recorded hides nothing
}

/** The groups of rows or columns a document gives, checked inside Excel's `edge` (ADR-0820). */
function checkOutline(outline: OutlineLevels | undefined, edge: number, axis: string): OutlineLevels {
    if (outline === undefined) return OutlineLevels.none;
    const last = outline.runs.at(-1);
    if (last !== undefined && last.last >= edge) throw new SheetDocumentError(`A Sheet has ${String(edge)} ${axis}, and the groups of its ${axis} run past them.`);
    return outline;
}

function writeOutline(json: JsonWriter, name: string, outline: OutlineLevels, summary: string, at: (run: OutlineRun) => string): void {
    if (outline.isEmpty) return;
    json.startObject(name);
    if (outline.runs.length > 0) {
        json.startArray('levels');
        for (const run of outline.runs) {
            json.startObject();
            json.string('at', at(run));
            if (run.level > 0) json.number('level', run.level);
            if (run.collapsed) json.boolean('collapsed', true);
            json.endObject();
        }
        json.endArray();
    }
    if (outline.summaryBefore) json.boolean(summary, true);
    json.endObject();
}

/**
 * A Sheet's `"outline"`: `rows` and `columns`, at least one, each with its `levels`, runs such as
 * `{"at": "2:4", "level": 1}` in order, and `summaryAbove` or `summaryLeft` where a summary stands before its group (ADR-0820).
 */
function readOutline(element: JsonElement): readonly [OutlineLevels, OutlineLevels] {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' does not say how rows and columns are grouped.`);
    let rows: OutlineLevels | undefined;
    let columns: OutlineLevels | undefined;
    for (const [key, value] of element.properties) {
        if (key === 'rows' && rows === undefined) {
            rows = readLevels(value, 'row', 'summaryAbove', text => {
                const r = CellRange.tryParse(text);
                return r?.isWholeRows === true ? [r.first.row, r.last.row] : undefined;
            });
        } else if (key === 'columns' && columns === undefined) {
            columns = readLevels(value, 'column', 'summaryLeft', text => {
                const r = CellRange.tryParse(text);
                return r?.isWholeColumns === true ? [r.first.column, r.last.column] : undefined;
            });
        } else {
            throw new SheetDocumentError(`'${key}' is not part of the groups of a Sheet's rows and columns.`);
        }
    }
    if (rows === undefined && columns === undefined) throw new SheetDocumentError('The groups name neither rows nor columns; a Sheet with none records none.');
    return [rows ?? OutlineLevels.none, columns ?? OutlineLevels.none]; // an axis not recorded groups nothing
}

function readLevels(element: JsonElement, what: string, summary: string, parse: (text: string) => readonly [number, number] | undefined): OutlineLevels {
    if (element.kind !== 'object') throw new SheetDocumentError(`'${jsonText(element)}' does not say how ${what}s are grouped.`);
    const runs: OutlineRun[] = [];
    let summaryBefore = false;
    for (const [key, value] of element.properties) {
        if (key === 'levels' && runs.length === 0) {
            if (value.kind !== 'array' || value.items.length === 0) throw new SheetDocumentError(`The ${what} levels are not an array of runs.`);
            for (const item of value.items) runs.push(readLevel(item, what, runs.at(-1), parse));
        } else if (key === summary && value.kind === 'true') {
            summaryBefore = true;
        } else {
            throw new SheetDocumentError(`'${key}' is not part of how ${what}s are grouped, or not as written.`);
        }
    }
    if (runs.length === 0 && !summaryBefore) throw new SheetDocumentError(`The groups of the ${what}s hold none; a Sheet with none records none.`);
    return OutlineLevels.of(runs, summaryBefore);
}

function readLevel(item: JsonElement, what: string, before: OutlineRun | undefined, parse: (text: string) => readonly [number, number] | undefined): OutlineRun {
    if (item.kind !== 'object') throw new SheetDocumentError(`'${jsonText(item)}' is not a run of ${what}s and their level.`);
    let at: readonly [number, number] | undefined;
    let level = 0;
    let collapsed = false;
    for (const [key, value] of item.properties) {
        if (key === 'at' && value.kind === 'string') {
            at = parse(value.value);
        } else if (key === 'level') {
            const given = jsonInt32(value);
            if (given === undefined || given < 1 || given > 7) throw new SheetDocumentError(`'${jsonText(value)}' is not an outline level, 1 to 7.`);
            level = given;
        } else if (key === 'collapsed' && value.kind === 'true') {
            collapsed = true;
        } else {
            throw new SheetDocumentError(`'${key}' is not part of a run of ${what}s and their level, or not as written.`);
        }
    }
    if (at === undefined) throw new SheetDocumentError(`'${jsonText(item)}' does not name a ${what} or a run of them.`);
    if (level === 0 && !collapsed) throw new SheetDocumentError(`'${jsonText(item)}' names neither a level nor a collapsed group.`);
    if (before !== undefined && at[0] <= before.last) throw new SheetDocumentError(`'${jsonText(item)}' does not come after the ${what}s before it.`);
    return { first: at[0], last: at[1], level, collapsed };
}

function readRuns(array: JsonElement, what: string, parse: (text: string) => readonly [number, number] | undefined): HiddenPositions {
    if (array.kind !== 'array' || array.items.length === 0) throw new SheetDocumentError(`The hidden ${what}s are not an array of runs.`);
    const runs: HiddenRun[] = [];
    for (const item of array.items) {
        const at = item.kind === 'string' ? parse(item.value) : undefined;
        if (at === undefined) throw new SheetDocumentError(`'${jsonText(item)}' is not a ${what} or a run of them.`);
        const last = runs.at(-1);
        if (last !== undefined && at[0] <= last.last + 1) throw new SheetDocumentError(`'${jsonText(item)}' does not come after the hidden ${what}s before it.`);
        runs.push({ first: at[0], last: at[1] });
    }
    return HiddenPositions.of(runs);
}

function readAxis(
    array: JsonElement, what: string, version: number, parse: (text: string | undefined) => readonly [number, number] | undefined,
): SheetDocumentAxisFormat[] {
    if (array.kind !== 'array') throw new SheetDocumentError(`The ${what} formats are not an array.`);
    const runs: SheetDocumentAxisFormat[] = [];
    for (const element of array.items) {
        if (element.kind !== 'object') throw new SheetDocumentError(`A ${what} format is not a JSON object.`);
        let at: readonly [number, number] | undefined;
        let format: NumberFormat | undefined;
        let alignment: HorizontalAlignment | undefined;
        let font: CellFont | undefined;
        let fill: CellFill | undefined;
        let borders: CellBorders | undefined;
        let locked: boolean | undefined;
        let placement: TextPlacement | undefined;
        for (const [key, value] of element.properties) {
            if (key === 'at') {
                at = value.kind === 'string' ? parse(value.value) : undefined;
                if (at === undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not a ${what} or a run of them.`);
            } else if (key === 'format') {
                format = readFormat(value);
            } else if (key === 'unreadFormat' && version >= 19) {
                format = readUnreadFormat(value);
            } else if (key === 'align') {
                alignment = readAlignment(value, version);
            } else if (key === 'font' && version >= 8) {
                font = readFont(value, version);
            } else if (key === 'fill' && version >= 8) {
                fill = readFill(value);
            } else if (key === 'borders' && version >= 8) {
                borders = readBorders(value);
            } else if (key === 'locked' && version >= 10) {
                locked = readLocked(value);
            } else if (key === 'placement' && version >= 20) {
                placement = readPlacement(value);
            } else {
                throw new SheetDocumentError(`'${key}' is not part of a version ${String(version)} ${what} format.`);
            }
        }
        if (at === undefined) throw new SheetDocumentError(`A ${what} format says no ${what}.`);
        const [first, last] = at;
        if (format === undefined && alignment === undefined && font === undefined && fill === undefined && borders === undefined && locked === undefined
            && placement === undefined) {
            throw new SheetDocumentError(`The ${what} format at ${String(first)} sets nothing.`);
        }
        if (runs.some(r => r.first <= last && first <= r.last)) throw new SheetDocumentError(`A ${what} is formatted twice.`);
        runs.push(new SheetDocumentAxisFormat(first, last, format, alignment, font, fill, borders, locked, placement));
    }
    runs.sort((a, b) => a.first - b.first);
    return runs;
}

function readWidths(array: JsonElement, version: number): SheetDocumentColumnWidth[] {
    if (array.kind !== 'array') throw new SheetDocumentError('The column widths are not an array.');
    const runs: SheetDocumentColumnWidth[] = [];
    for (const element of array.items) {
        if (element.kind !== 'object') throw new SheetDocumentError('A column width is not a JSON object.');
        let at: readonly [number, number] | undefined;
        let width: number | undefined;
        // Version 4 recorded only widths the user set (ADR-0046).
        let kind: SheetColumnWidthKind | undefined = version < 5 ? 'setByUser' : undefined;
        for (const [key, value] of element.properties) {
            if (key === 'at') {
                const r = value.kind === 'string' ? CellRange.tryParse(value.value) : undefined;
                if (r?.isWholeColumns !== true) throw new SheetDocumentError(`'${jsonText(value)}' is not a column or a run of them.`);
                at = [r.first.column, r.last.column];
            } else if (key === 'width') {
                const w = jsonDouble(value);
                if (w === undefined || !(w > 0 && w <= Sheet.maxColumnWidth)) {
                    throw new SheetDocumentError(`'${jsonText(value)}' is not a column's width: more than 0 and at most ${String(Sheet.maxColumnWidth)} characters.`);
                }
                width = w;
            } else if (key === 'custom' && version === 5) {
                // Version 5's custom width stopped widening; any other was widened again (ADR-0046, 2026-09-28).
                if (value.kind === 'true') kind = 'setByUser';
                else if (value.kind === 'false') kind = 'widenedByEntry';
                else throw new SheetDocumentError(`'${jsonText(value)}' does not say whether a column's width is custom.`);
            } else if (key === 'kind' && version >= 6) {
                if (value.kind !== 'string' || (value.value !== 'setByUser' && value.value !== 'widenedByEntry')) {
                    throw new SheetDocumentError(`'${jsonText(value)}' is not a kind of column width: "widenedByEntry" or "setByUser".`);
                }
                kind = value.value;
            } else {
                throw new SheetDocumentError(`'${key}' is not part of a version ${String(version)} column width.`);
            }
        }
        if (at === undefined) throw new SheetDocumentError('A column width says no column.');
        const [first, last] = at;
        if (width === undefined) throw new SheetDocumentError(`The column width at ${CellAddress.columnName(first)} gives no width.`);
        if (kind === undefined) throw new SheetDocumentError(`The column width at ${CellAddress.columnName(first)} does not say its kind.`);
        if (runs.some(r => r.first <= last && first <= r.last)) throw new SheetDocumentError('A column is given a width twice.');
        runs.push(new SheetDocumentColumnWidth(first, last, width, kind));
    }
    runs.sort((a, b) => a.first - b.first);
    return runs;
}

/** A Number Format of a file the engine does not read, by its code (version 19; ADR-0835). */
function readUnreadFormat(value: JsonElement): NumberFormat {
    if (value.kind !== 'string' || NumberFormat.tryParse(value.value).format !== undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not a number format this version does not read.`);
    return NumberFormat.unread(value.value);
}

/** What a file saved for an Unread Cell of `formula` (version 19; ADR-0835). */
function readUnread(formula: string, element: JsonElement): Entry {
    const refusal = (why: string): SheetDocumentError => new SheetDocumentError(`'${jsonText(element)}' is not what a file saved for a Formula: ${why}.`);
    if (element.kind !== 'object') throw refusal('it is no object');
    let reason: UnreadReason | undefined;
    let entered: UnreadEntered = 'cell';
    let values: (Value | undefined)[][] | undefined;
    for (const [key, value] of element.properties) {
        const known = value.kind === 'string' ? value.value : undefined;
        if (key === 'reason') {
            reason = unreadReasons.find(r => r === known);
            if (reason === undefined) throw refusal('its reason is not one this version knows');
        } else if (key === 'entered') {
            const found = unreadEntered.find(r => r === known);
            if (found === undefined) throw refusal('it is entered in no way this version knows');
            entered = found;
        } else if (key === 'values' && value.kind === 'array') {
            values = value.items.map(row => {
                if (row.kind !== 'array') throw refusal('its values are not rows');
                return row.items.map(cell => {
                    if (cell.kind !== 'object' || cell.properties.length > 1) throw refusal('a value of it is none a cell holds');
                    const [held] = cell.properties;
                    return held === undefined ? undefined : readConstant(held[0], held[1]);
                });
            });
        } else {
            throw refusal(`it has no '${key}'`);
        }
    }
    if (reason === undefined || values === undefined) throw refusal('it says no reason or no values');
    if (!formula.startsWith('=')) throw refusal(`'${formula}' is no Formula`);
    try {
        return Entry.fromUnread(formula, new UnreadFormula(reason, values, entered));
    } catch (e) {
        if (e instanceof RangeError) throw new SheetDocumentError(e.message, { cause: e });
        throw e;
    }
}

/** A constant from the one property that says its kind. */
function readConstant(kind: string, value: JsonElement): Value {
    if (kind === 'number') {
        const n = jsonDouble(value);
        if (n === undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not a number.`);
        return Value.fromNumber(n);
    }
    if (kind === 'text') {
        if (value.kind !== 'string') throw new SheetDocumentError(`'${jsonText(value)}' is not text.`);
        return Value.fromText(value.value);
    }
    if (kind === 'boolean') {
        if (value.kind !== 'true' && value.kind !== 'false') throw new SheetDocumentError(`'${jsonText(value)}' is not a boolean.`);
        return Value.fromBoolean(value.kind === 'true');
    }
    const error = kind === 'error' && value.kind === 'string' ? parseTypedError(value.value) : undefined;
    if (error === undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not an Error Value a cell can hold.`);
    return Value.fromError(error);
}

/** A Sheet's `"rowHeights"` (version 20; ADR-0873): runs such as `"3:5"`, each with its height in points. */
function readHeights(array: JsonElement): SheetRowHeights {
    if (array.kind !== 'array') throw new SheetDocumentError('The row heights are not an array.');
    const runs: SheetRowHeightRun[] = [];
    for (const element of array.items) {
        if (element.kind !== 'object') throw new SheetDocumentError('A row height is not a JSON object.');
        let at: CellRange | undefined;
        let height: number | undefined;
        for (const [key, value] of element.properties) {
            if (key === 'at') {
                at = value.kind === 'string' ? CellRange.tryParse(value.value) : undefined;
                if (at?.isWholeRows !== true) throw new SheetDocumentError(`'${jsonText(value)}' is not a row or a run of them.`);
            } else if (key === 'height') {
                height = jsonDouble(value);
                if (height === undefined || !(height > 0 && height <= maxRowHeight)) {
                    throw new SheetDocumentError(`'${jsonText(value)}' is not a row's height: more than 0 and at most ${String(maxRowHeight)} points.`);
                }
            } else {
                throw new SheetDocumentError(`'${key}' is not part of a row height.`);
            }
        }
        if (at === undefined) throw new SheetDocumentError('A row height says no row.');
        if (height === undefined) throw new SheetDocumentError(`The row height at ${String(at.first.row + 1)} gives no height.`);
        const { first, last } = at;
        if (runs.some(r => r.first <= last.row && first.row <= r.last)) throw new SheetDocumentError('A row is given a height twice.');
        runs.push({ first: first.row, last: last.row, height });
    }
    return SheetRowHeights.of(runs);
}

function readFormat(value: JsonElement): NumberFormat {
    const reading = value.kind === 'string' ? NumberFormat.tryParse(value.value) : undefined;
    if (reading?.format === undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not a number format this version reads.`);
    return reading.format;
}

/** The Workbook's Normal Font, written only where it is not Calibri 11 (version 21; ADR-0875). @internal */
export function writeNormalFont(json: JsonWriter, font: NormalFont): void {
    if (font.equals(NormalFont.default)) return;
    json.startObject('normalFont');
    json.string('name', font.name);
    json.number('size', font.size);
    json.endObject();
}

/** A document's `"normalFont"`: a typeface's name and a size, both of them. @internal */
export function readNormalFont(value: JsonElement): NormalFont {
    if (value.kind !== 'object') throw new SheetDocumentError(`'${jsonText(value)}' is not a Workbook's Normal Font.`);
    let name: string | undefined;
    let size: number | undefined;
    for (const [key, element] of value.properties) {
        if (key === 'name') name = readFontName(element);
        else if (key === 'size') size = readFontSize(element);
        else throw new SheetDocumentError(`'${key}' is not part of a Normal Font: its typeface's name and its size.`);
    }
    if (name === undefined || size === undefined) throw new SheetDocumentError('A Normal Font records its typeface\'s name and its size.');
    return new NormalFont(name, size);
}

function readFontName(element: JsonElement): string {
    if (element.kind !== 'string') throw new SheetDocumentError(`'${jsonText(element)}' is not a typeface's name.`);
    const why = whyNotAFontName(element.value);
    if (why !== undefined) throw new SheetDocumentError(`'${element.value}' is not a typeface's name: ${why}`);
    return element.value;
}

function readFontSize(element: JsonElement): number {
    const size = jsonDouble(element);
    if (size === undefined || !isFontSize(size)) throw new SheetDocumentError(`'${jsonText(element)}' is not a Font's size: a number of points from ${String(leastFontSize)} to ${String(largestFontSize)}.`);
    return size;
}

function readFont(value: JsonElement, version: number): CellFont {
    if (value.kind !== 'object') throw new SheetDocumentError(`'${jsonText(value)}' is not a Font.`);
    let font = CellFont.default;
    for (const [key, element] of value.properties) {
        switch (key) {
            case 'color': font = font.with({ colour: readColour(element) }); break;
            case 'bold': font = font.with({ bold: readEmphasis(key, element) }); break;
            case 'italic': font = font.with({ italic: readEmphasis(key, element) }); break;
            case 'underline': font = font.with({ underline: readEmphasis(key, element) }); break;
            case 'strikethrough': font = font.with({ strikethrough: readEmphasis(key, element) }); break;
            default:
                if (key === 'name' && version >= 21) font = font.with({ name: readFontName(element) });
                else if (key === 'size' && version >= 21) font = font.with({ size: readFontSize(element) });
                else throw new SheetDocumentError(`'${key}' is not part of a Font${version >= 21 ? ': its colour, bold, italic, a single underline, strikethrough, its typeface\'s name and its size' : ` of a version ${String(version)} Sheet Document`}.`);
        }
    }
    return font;
}

function readEmphasis(name: string, element: JsonElement): boolean {
    if (element.kind === 'true') return true;
    if (element.kind === 'false') return false;
    throw new SheetDocumentError(`'${jsonText(element)}' does not say whether a Font is ${name}.`);
}

function readFill(value: JsonElement): CellFill {
    if (value.kind === 'string') {
        if (value.value === 'none') return CellFill.none;
        const rgb = CellColour.fromHex(value.value);
        if (rgb !== undefined) return CellFill.solid(rgb);
    }
    throw new SheetDocumentError(`'${jsonText(value)}' is not a Fill a Sheet Document records: a Fill is "none" or "#RRGGBB", and no other kind of colour is read.`);
}

/** Locked as version 10 records it: `true` or `false` (ADR-0650). */
function readLocked(value: JsonElement): boolean {
    if (value.kind === 'true') return true;
    if (value.kind === 'false') return false;
    throw new SheetDocumentError(`'${jsonText(value)}' does not say whether a cell is locked.`);
}

/** A Text Placement as version 20 records it: what differs from the default (ADR-0873). */
function readPlacement(value: JsonElement): TextPlacement {
    if (value.kind !== 'object') throw new SheetDocumentError(`'${jsonText(value)}' is not a cell's text placement.`);
    let placement = TextPlacement.default;
    for (const [key, element] of value.properties) {
        if (key === 'vertical' && element.kind === 'string' && (element.value === 'top' || element.value === 'center' || element.value === 'bottom')) {
            placement = placement.with({ verticalAlignment: element.value });
        } else if (key === 'wrap' && (element.kind === 'true' || element.kind === 'false')) {
            placement = placement.with({ wrap: element.kind === 'true' });
        } else if (key === 'indent') {
            const indent = jsonInt32(element);
            if (indent === undefined || indent < 0 || indent > maxIndent) {
                throw new SheetDocumentError(`'${jsonText(element)}' is not an indent: a whole number from 0 to ${String(maxIndent)}.`);
            }
            placement = placement.with({ indent });
        } else {
            throw new SheetDocumentError(`'${key}' is not part of a text placement, or not as written: its vertical alignment, whether it wraps and its indent.`);
        }
    }
    return placement;
}

function readBorders(value: JsonElement): CellBorders {
    if (value.kind !== 'object') throw new SheetDocumentError(`'${jsonText(value)}' is not a cell's Borders.`);
    let borders = CellBorders.none;
    for (const [key, element] of value.properties) {
        switch (key) {
            case 'top': borders = borders.with({ top: readSide(key, element) }); break;
            case 'bottom': borders = borders.with({ bottom: readSide(key, element) }); break;
            case 'left': borders = borders.with({ left: readSide(key, element) }); break;
            case 'right': borders = borders.with({ right: readSide(key, element) }); break;
            default: throw new SheetDocumentError(`'${key}' is not a side of a cell: top, bottom, left or right.`);
        }
    }
    return borders;
}

// A cell records General from version 3 on, and a cell centred across the ones after it from version 20 (ADR-0874).
function readAlignment(value: JsonElement, version: number): HorizontalAlignment {
    if (value.kind === 'string') {
        switch (value.value) {
            case 'general':
                if (version >= 3) return 'general';
                break;
            case 'centerAcross':
                if (version >= 20) return 'centerAcross';
                break;
            case 'left':
            case 'center':
            case 'right':
                return value.value;
            default:
                break;
        }
    }
    throw new SheetDocumentError(`'${jsonText(value)}' is not an alignment.`);
}

function readTable(element: JsonElement, version: number): SheetDocumentTable {
    if (element.kind !== 'object') throw new SheetDocumentError('A Linked Table is not a JSON object.');
    let name: string | undefined;
    let columns: string[] | undefined;
    let key: string[] = [];
    for (const [property_, value] of element.properties) {
        if (property_ === 'name') {
            if (value.kind !== 'string') throw new SheetDocumentError(`'${jsonText(value)}' is not a Linked Table's name.`);
            name = value.value;
        } else if (property_ === 'columns') {
            if (value.kind !== 'array') throw new SheetDocumentError("A Linked Table's columns are not an array.");
            columns = value.items.map(c => {
                if (c.kind !== 'string') throw new SheetDocumentError(`'${jsonText(c)}' is not a column name.`);
                return c.value;
            });
        } else if (property_ === 'key' && version >= 7 && value.kind === 'string') {
            key = [value.value];
        } else if (property_ === 'key' && version >= 9 && value.kind === 'array') {
            key = value.items.map(c => {
                if (c.kind !== 'string') throw new SheetDocumentError(`'${jsonText(c)}' is not a Linked Table's key column.`);
                return c.value;
            });
            if (key.length < 2) throw new SheetDocumentError(`A key of several columns lists at least two; '${jsonText(value)}' does not.`);
        } else if (property_ === 'key' && version >= 7) {
            throw new SheetDocumentError(`'${jsonText(value)}' is not a Linked Table's key column.`);
        } else {
            throw new SheetDocumentError(`'${property_}' is not part of a version ${String(version)} Linked Table's declaration.`);
        }
    }
    if (name === undefined) throw new SheetDocumentError('A Linked Table has no name.');
    if (columns === undefined) throw new SheetDocumentError(`The Linked Table '${name}' has no columns.`);
    const why = Sheet.whyNotALinkedTable(name, columns);
    if (why !== undefined) throw new SheetDocumentError(why);
    const whyNotKey = Sheet.whyNotAKey(name, columns, key);
    if (whyNotKey !== undefined) throw new SheetDocumentError(whyNotKey);
    return new SheetDocumentTable(name, columns, key);
}

function readCell(element: JsonElement, version: number): SheetDocumentCell {
    if (element.kind !== 'object') throw new SheetDocumentError('A cell is not a JSON object.');
    let address: CellAddress | undefined;
    let entry: Entry | undefined;
    let format: NumberFormat | undefined;
    let alignment: HorizontalAlignment | undefined;
    let font: CellFont | undefined;
    let fill: CellFill | undefined;
    let borders: CellBorders | undefined;
    let locked: boolean | undefined;
    let placement: TextPlacement | undefined;
    const single = (next: Entry): Entry => {
        if (entry !== undefined) throw new SheetDocumentError('A cell holds more than one Entry.');
        return next;
    };
    for (const [key, value] of element.properties) {
        switch (key) {
            case 'at': {
                const at = value.kind === 'string' ? CellAddress.tryParse(value.value) : undefined;
                if (at === undefined) throw new SheetDocumentError(`'${jsonText(value)}' is not a cell address.`);
                address = at;
                break;
            }
            case 'number':
            case 'text':
            case 'boolean':
            case 'error':
                entry = single(Entry.fromValue(readConstant(key, value)));
                break;
            case 'formula': {
                if (value.kind !== 'string') throw new SheetDocumentError(`'${jsonText(value)}' is not a Formula.`);
                const unread = version >= 19 ? property(element, 'unread') : undefined;
                if (unread !== undefined) {
                    entry = single(readUnread(value.value, unread));
                    break;
                }
                let formula: Entry;
                try {
                    formula = Entry.fromFormula(value.value);
                } catch (e) {
                    if (e instanceof FormulaSyntaxError) throw new SheetDocumentError(e.message, { cause: e });
                    throw e;
                }
                entry = single(formula);
                break;
            }
            case 'format':
                format = readFormat(value);
                // Before version 3 a cell's General was no format of its own: no level could show through it.
                if (version < 3 && format.isGeneral) format = undefined;
                break;
            case 'align':
                alignment = readAlignment(value, version);
                break;
            default:
                if (key === 'font' && version >= 8) font = readFont(value, version);
                else if (key === 'fill' && version >= 8) fill = readFill(value);
                else if (key === 'borders' && version >= 8) borders = readBorders(value);
                else if (key === 'locked' && version >= 10) locked = readLocked(value);
                else if (key === 'unreadFormat' && version >= 19) format = readUnreadFormat(value);
                else if (key === 'unread' && version >= 19 && property(element, 'formula') !== undefined) continue; // Read with its Formula.
                else if (key === 'placement' && version >= 20) placement = readPlacement(value);
                else throw new SheetDocumentError(`'${key}' is not part of a version ${String(version)} cell.`);
        }
    }
    if (address === undefined) throw new SheetDocumentError('A cell has no address.');
    if (entry === undefined && format === undefined && alignment === undefined && font === undefined && fill === undefined && borders === undefined && locked === undefined
        && placement === undefined) {
        throw new SheetDocumentError(`The cell ${address.toString()} holds nothing.`);
    }
    return new SheetDocumentCell(address, entry, format, alignment, font, fill, borders, locked, placement);
}
