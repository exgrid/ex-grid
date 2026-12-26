// What a drawn Sheet is to its parts (ADR-0350's note of 2026-12-26, which the Sheet follows). A part, such as the
// AutoFilter or a tab's menu, is a class of its own beside SheetView: it holds what is its own, and asks the Sheet for
// the rest here, naming the members it takes. A part never writes a field of the Sheet's or of another part's: what it
// brings about there is a call the owner answers.

import type { CellPosition, GridHandle, GridSelection, SelectionRange } from '@ex-grid/core';
import type { CellAddress, CellRange, Sheet, SheetChange, Workbook, WorkbookChange } from '@ex-grid/sheet-engine';
import type { SheetOptions } from '../sheet-options';
import type { SheetRow } from '../sheet-row';
import type { SheetSource } from '../sheet-source';
import type { SheetTabs } from '../sheet-tabs';
import type { SheetToolbar } from '../sheet-toolbar';
import type { SheetWords } from '../sheet-words';
import type { AnnotationPanels } from './annotation-panels';
import type { CellFormatting } from './cell-formatting';
import type { SheetCellMarks } from './cell-marks';
import type { CellMerging } from './cell-merging';
import type { ConditionalFormatting } from './conditional-formatting';
import type { DataEdges } from './data-edges';
import type { ValidationGestures } from './data-validation';
import type { EntryJudging } from './entry-judging';
import type { FormatCellsDialog } from './format-cells-dialog';
import type { FormulaEditing } from './formula-editing';
import type { FrozenPanes } from './frozen-panes';
import type { FunctionFailures } from './function-failures';
import type { GridWrites } from './grid-writes';
import type { SheetClock } from './sheet-clock';
import type { SheetCommands } from './sheet-commands';
import type { SheetDocuments } from './sheet-documents';
import type { SheetFiltering } from './sheet-filtering';
import type { SheetFrame } from './sheet-frame';
import type { SheetHiding } from './sheet-hiding';
import type { SheetKeys } from './sheet-keys';
import type { SheetLooks } from './sheet-looks';
import type { SheetNameBox } from './sheet-name-box';
import type { SheetNotice } from './sheet-notice';
import type { SheetOperations } from './sheet-operations';
import type { SheetPanels } from './sheet-panels';
import type { SheetPointing } from './sheet-pointing';
import type { SheetRefusals } from './sheet-refusals';
import type { SheetSizes } from './sheet-sizes';
import type { SheetSorting } from './sheet-sorting';
import type { SheetStates } from './sheet-states';
import type { TabGestures } from './tab-gestures';
import type { TabMenu } from './tab-menu';
import type { TabRenaming } from './tab-renaming';
import type { ToolbarItems } from './toolbar-items';
import type { WorkbookFind } from './workbook-find';

/** What the parts of a drawn Sheet ask of it. */
export interface SheetHost {
    // What it stands in, what it was handed, and what it says.

    /** The element the Sheet is drawn in, which holds its toolbar, its grid, its tabs and its notice, and is their
     * Input Root (ADR-0240). */
    readonly element: HTMLElement;
    /** The element its grid is drawn in, whose popover frame its panels stand in. */
    readonly gridElement: HTMLElement;
    /** The options in force, checked as they were given. */
    readonly options: SheetOptions;
    /** The Sheet's words, in the language the options ask for, the Consumer's where it has some. */
    readonly words: SheetWords;
    /** Whether the Sheet was destroyed: an answer that comes after lands on nothing. */
    readonly destroyed: boolean;
    /** Refuses a call on a Sheet that was destroyed. */
    alive(): void;
    /** The notice beneath the grid, which says why something was refused. */
    readonly notice: SheetNotice;
    /** What stands in the way of an operation, and the words it is refused in. */
    readonly refusals: SheetRefusals;
    /** What the Custom Functions threw, told to the Consumer. */
    readonly failures: FunctionFailures;

    // The Workbook, and the Sheet of it that is shown.

    /** The Workbook, which holds the cells and computes them. */
    readonly workbook: Workbook;
    /** The Sheet shown, as its grid's source: its rows, and the places its rows and columns stand in there. */
    readonly source: SheetSource;
    /** The Sheet of that name, which a Consumer's call gave; one the Workbook holds none of is refused. */
    named(sheet: string): Sheet;
    /** The Sheet a Consumer's command names, or with no name the only one; refused while an edit is open. */
    namedForCode(sheet: string | undefined): Sheet;
    /** A command or an address that names no Sheet, refused while the Workbook holds several: taken against the Sheet
     * shown, its outcome would depend on whether a press on a tab came before it (ADR-0331 section 6). */
    refuseUnnamedSheet(): void;
    /** Shows `sheet`, in the view it was left with. `match`, where given, is a Find step's match on it (ADR-0332
     * section 5): selected and taken as the current match in place of that view. */
    showSheet(sheet: Sheet, match?: CellPosition): void;
    /** Shows `sheet` where another is shown, and raises the document, which records the Sheet shown. */
    goTo(sheet: Sheet): void;
    /** The Sheet shown under the places its rows and columns stand in now (ADR-0731 section 3): under a new Row
     * Sequence Version, scrolled where it was, with the Selection on the Sheet's cells it was on. */
    showPlacesMoved(): void;
    /** The view of a Sheet not shown is dropped: read under the rows and columns it showed then, it opens on A1. */
    forgetView(sheet: Sheet): void;
    /** A Workbook opened replaces the one shown, from a new document or a file (ADR-0048, ADR-0330 section 10): its
     * undo stack and its views go with it, under a new Row Sequence Version, which drops the Selection and refuses what
     * was aimed at the old cells (ADR-0011, ADR-0142). */
    replaceWorkbook(opened: Workbook, fromFile: boolean): void;
    /** What one operation changed across the Workbook: the Sheet shown paints what it changed there, and the document
     * is raised unless `raiseDocument` is false. A user's own operation ends the panels over the cells and clears the
     * notice; a Consumer's programmatic change (`byUser` false: a Linked Table's declaration or snapshot) leaves both
     * standing, since it changes Values and no format Format Cells read. */
    changed(changes: readonly WorkbookChange[], raiseDocument?: boolean, byUser?: boolean): void;
    /** What changed on the Sheet shown, painted: `changed` without what the Workbook hears of it. */
    sheetChanged(changes: readonly SheetChange[], byUser?: boolean): void;

    // Its grid, the Selection there, and the edit open there.

    /** The Sheet's grid: none before it is drawn, nor once the Sheet is destroyed. */
    readonly grid: GridHandle<SheetRow> | undefined;
    /** Hands the grid its options as they stand now. */
    updateGrid(): void;
    /** The grid's extent: the Sheet Size's rows and columns (ADR-0460), less those the Sheet hides (ADR-0731). */
    readonly extent: { readonly rowCount: number; readonly columnCount: number };
    /** The Sheet's range a grid rectangle covers, through the rows and columns the grid shows (ADR-0731 section 3). */
    readonly rangeOf: (range: SelectionRange) => CellRange;
    /** The Selection the grid last told of. */
    readonly selection: GridSelection | undefined;
    /** The Selection as the grid holds it now, which a Selection notice still on its way may not have said yet. */
    readonly selectionNow: GridSelection | undefined;
    /** The cell the Focus stands on now, on the Sheet shown. */
    readonly focusCell: CellAddress | undefined;
    /** Places the Selection on `range`, its Focus on its first shown cell, against the rows shown now (ADR-0050 item
     * 4); a range the grid shows no cell of places nothing, and answers false (ADR-0731 section 3). */
    select(range: CellRange): boolean;
    /** The grid tells of a Selection that moved, which the panels, the toolbar and the notice follow, and the Consumer
     * hears last. */
    readonly onSelectionChanged: (selection: GridSelection) => void;
    /** Whether an edit is open in the grid. */
    readonly isEditing: boolean;
    /** The grid tells that an edit opened or ended. It tells only a change, so each call is one the Consumer hears. An
     * edit the destroyed grid discards is not told: the Sheet is gone, and a handler that asked it anything would be
     * refused. */
    readonly onEditingChanged: (open: boolean) => void;
    /** The Formula being edited: its References, and the Sheet it is typed on while another is shown. */
    readonly formula: FormulaEditing;
    /** Pointing at the grids of the Pointing Scope the Sheet joined (ADR-0058). */
    readonly pointing: SheetPointing;
    /** The judging of an entry by its cell's Data Validation. */
    readonly judging: EntryJudging;

    // How its cells look, and how large they are.

    /** How the cells are painted: the columns, the Fonts, the looks and the layout. */
    readonly looks: SheetLooks;
    /** The widths and heights the user and the Sheet itself set. */
    readonly sizes: SheetSizes;
    /** The marks of cells and the messages said over them. */
    readonly cellMarks: SheetCellMarks;
    /** The Frozen Panes: what is frozen, and what freezes it. */
    readonly panes: FrozenPanes;
    /** The hiding of rows and columns. */
    readonly hiding: SheetHiding;
    /** The AutoFilter: its buttons, its popovers and its commands. */
    readonly filtering: SheetFiltering;
    /** Where Ctrl+arrow stops: the edges of the filled cells. */
    readonly edges: DataEdges;
    /** What the Name Box shows, and what a text typed in it does. */
    readonly nameBox: SheetNameBox;

    // What is done to its cells, whichever gesture or command does it.

    /** The operations and the undo stack they are steps of. */
    readonly operations: SheetOperations;
    /** What the grid's gestures write, and what a copy holds. */
    readonly writes: GridWrites;
    /** Find and Replace, over the Sheet shown and over the Workbook. */
    readonly find: WorkbookFind;
    /** The Cell Formats of the Selection, as a key, the toolbar and the Consumer set them. */
    readonly formatting: CellFormatting;
    /** Format Cells: the dialog, and what its OK sets. */
    readonly formatCells: FormatCellsDialog;
    /** Merge & Center, and the choices beside it. */
    readonly merging: CellMerging;
    /** The sorts of the Selection, and the Sort dialog. */
    readonly sorting: SheetSorting;
    /** Conditional Formatting: its list, its rule dialog and the Rules Manager. */
    readonly rules: ConditionalFormatting;
    /** Data Validation: its menu, its dialog and a cell's list. */
    readonly validation: ValidationGestures;
    /** Notes and Comment Threads: their menu, their panels and the step between them. */
    readonly annotations: AnnotationPanels;

    // Its panels, its toolbar and its keys.

    /** The panels in the grid's popover frame: which stands, and what ends it. */
    readonly panels: SheetPanels;
    /** The Sheet Toolbar's band (ADR-0100), drawn while the options show it. */
    readonly toolbar: SheetToolbar;
    /** The Toolbar Items: what each shows, lists and does. */
    readonly toolbarItems: ToolbarItems;
    /** The keys the Sheet takes, and the part each is for. */
    readonly keys: SheetKeys;
    /** The commands of the context menu, and their words. */
    readonly commands: SheetCommands;
    /** The toolbar's and the tabs' bands, and the height they leave the grid. */
    readonly frame: SheetFrame;

    // The Sheets of the Workbook, as their tabs.

    /** The Sheet Tabs beneath the grid (ADR-0331), drawn unless the options hide them. */
    readonly tabs: SheetTabs;
    /** The gestures on the Sheet Tabs, and the operations on whole Sheets. */
    readonly tabGestures: TabGestures;
    /** The menu that stands on a tab. */
    readonly tabMenu: TabMenu;
    /** The name being edited on a tab. */
    readonly renaming: TabRenaming;
    /** What a whole Sheet is set to: protected, hidden, its tab's colour. */
    readonly states: SheetStates;

    // The document it is of, and the day it is read on.

    /** The documents the Sheet is opened from, and those it raises. */
    readonly documents: SheetDocuments;
    /** The day and the minute in the Sheet's zone, which TODAY and NOW follow. */
    readonly clock: SheetClock;
}
