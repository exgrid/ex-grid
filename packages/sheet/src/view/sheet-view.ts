// ExSheet drawn into an element (ADR-0370, section 1): one ExGrid as the Sheet's Consumer (ADR-0046), and the
// Sheet's notice beneath it, its live region. The Sheet holds and computes; the grid paints, selects, navigates and
// reports. Each intent the grid raises becomes one engine step on the one undo stack (ADR-0048), and each change
// the engine reports hands the grid a new instance for the rows it names and nothing else (ADR-0003).
//
// What is deliberately not wired: the grid's sort and filter, since a Sheet's rows are places (ADR-0046); the
// header click selects the column instead (ADR-0050 item 1), and the column menu is hidden, as Excel's Headings
// carry none (ADR-0050 item 12).
//
// What the Sheet does for one feature stands in a part of its own (sheet-host.ts). Here is what every part shares: the
// Workbook and the Sheet shown, the grid, the Selection, and what a change of any of them brings about.

import {
    createGrid, type CellPosition, type GridHandle, type GridSelection, type GridViewRead, type SelectionRange, type SummaryFigure,
} from '@ex-grid/core';
import {
    CellAddress, CellRange, Culture, RepeatedKeyError, SheetRefusedError, SheetRefusal, type SheetEdit, type Value, type Workbook,
    type Sheet, type WorkbookDocument, type SheetChange, type SheetDocument, type WorkbookChange, type CustomFunction,
} from '@ex-grid/sheet-engine';
import { sameDay } from '../sheet-moment';
import type { SheetRow } from '../sheet-row';
import { SheetSource } from '../sheet-source';
import { mappedSelection } from '../sheet-places';
import { SheetWords } from '../sheet-words';
import { SheetTabs } from '../sheet-tabs';
import { SheetToolbar } from '../sheet-toolbar';
import type { SheetHost } from './sheet-host';
import { SheetNotice } from './sheet-notice';
import { SheetRefusals } from './sheet-refusals';
import { FormulaEditing } from './formula-editing';
import { SheetPointing } from './sheet-pointing';
import { SheetClock } from './sheet-clock';
import { SheetFrame } from './sheet-frame';
import { SheetLooks } from './sheet-looks';
import { SheetSizes } from './sheet-sizes';
import { DataEdges } from './data-edges';
import { SheetNameBox } from './sheet-name-box';
import { SheetOperations } from './sheet-operations';
import { GridWrites } from './grid-writes';
import { WorkbookFind } from './workbook-find';
import { CellFormatting } from './cell-formatting';
import { FormatCellsDialog } from './format-cells-dialog';
import { CellMerging } from './cell-merging';
import { SheetSorting } from './sheet-sorting';
import { ConditionalFormatting } from './conditional-formatting';
import { ValidationGestures } from './data-validation';
import { EntryJudging } from './entry-judging';
import { SheetCellMarks } from './cell-marks';
import { AnnotationPanels } from './annotation-panels';
import { SheetFiltering } from './sheet-filtering';
import { SheetHiding } from './sheet-hiding';
import { FrozenPanes } from './frozen-panes';
import { SheetStates } from './sheet-states';
import { SheetPanels } from './sheet-panels';
import { ToolbarItems } from './toolbar-items';
import { SheetKeys } from './sheet-keys';
import { SheetCommands } from './sheet-commands';
import { TabRenaming } from './tab-renaming';
import { TabMenu } from './tab-menu';
import { TabGestures } from './tab-gestures';
import { SheetFiles } from './sheet-files';
import { SheetDocuments } from './sheet-documents';
import { FunctionFailures } from './function-failures';
import { SheetGridOptions } from './sheet-grid-options';
import type { SheetOptions, SheetTurn } from '../sheet-options';
import { checkedOptions, sheetSizeOf } from '../checked-options';
import { metricsOf } from './option-metrics';

// Whether two lists name the same figures, in any order: the summary shows them in Excel's order whatever the order
// given (ADR-0130).
function sameFigures(a: readonly SummaryFigure[] | undefined, b: readonly SummaryFigure[] | undefined): boolean {
    if (a === b) return true;
    if (a === undefined || b === undefined) return false;
    const held = new Set(a);
    return held.size === new Set(b).size && b.every(figure => held.has(figure));
}

/** The functions the options declare: none where they name none, which takes away those declared before. */
function functionsOf(options: SheetOptions): readonly CustomFunction[] {
    return options.functions === undefined ? [] : options.functions;
}

/** One Sheet in the DOM. The handle a Consumer holds is made over it, by `createSheet`. */
export class SheetView implements SheetHost {
    // What it stands in, what it was handed, and what it says.

    readonly element: HTMLElement;
    readonly gridElement: HTMLElement;
    options: SheetOptions;
    words: SheetWords;
    destroyed = false;
    readonly notice: SheetNotice = new SheetNotice(() => this.selectionNow);
    readonly refusals: SheetRefusals = new SheetRefusals(this);
    readonly failures: FunctionFailures = new FunctionFailures(this);

    // The Workbook, and the Sheet of it that is shown.

    workbook: Workbook;
    readonly source: SheetSource;

    // Its grid, the Selection there, and the edit open there.

    grid: GridHandle<SheetRow> | undefined;
    readonly rangeOf = (range: SelectionRange): CellRange => this.source.places.range(range);
    selection: GridSelection | undefined;
    isEditing = false;
    readonly formula: FormulaEditing = new FormulaEditing(this);
    readonly pointing: SheetPointing = new SheetPointing(this);
    readonly judging: EntryJudging = new EntryJudging(this);

    // How its cells look, and how large they are.

    readonly looks: SheetLooks;
    readonly sizes: SheetSizes;
    readonly cellMarks: SheetCellMarks;
    readonly panes: FrozenPanes = new FrozenPanes(this);
    readonly hiding: SheetHiding = new SheetHiding(this);
    readonly filtering: SheetFiltering = new SheetFiltering(this);
    readonly edges: DataEdges = new DataEdges(this);
    readonly nameBox: SheetNameBox = new SheetNameBox(this);

    // What is done to its cells, whichever gesture or command does it.

    readonly operations: SheetOperations = new SheetOperations(this);
    readonly writes: GridWrites = new GridWrites(this);
    readonly find: WorkbookFind = new WorkbookFind(this);
    readonly formatting: CellFormatting = new CellFormatting(this);
    readonly formatCells: FormatCellsDialog = new FormatCellsDialog(this);
    readonly merging: CellMerging = new CellMerging(this);
    readonly sorting: SheetSorting = new SheetSorting(this);
    readonly rules: ConditionalFormatting = new ConditionalFormatting(this);
    readonly validation: ValidationGestures = new ValidationGestures(this);
    readonly annotations: AnnotationPanels = new AnnotationPanels(this);

    // Its panels, its toolbar and its keys.

    readonly panels: SheetPanels = new SheetPanels(this);
    readonly toolbar: SheetToolbar;
    readonly toolbarItems: ToolbarItems = new ToolbarItems(this);
    readonly keys: SheetKeys = new SheetKeys(this);
    readonly commands: SheetCommands;
    readonly frame: SheetFrame = new SheetFrame(this);

    // The Sheets of the Workbook, as their tabs.

    readonly tabs: SheetTabs;
    readonly tabGestures: TabGestures = new TabGestures(this);
    readonly tabMenu: TabMenu = new TabMenu(this);
    readonly renaming: TabRenaming = new TabRenaming(this);
    readonly states: SheetStates = new SheetStates(this);

    // The document it is of, and the day it is read on.

    readonly documents: SheetDocuments = new SheetDocuments(this);
    readonly clock: SheetClock = new SheetClock(this);

    // What no part asks for.

    /** The opening and the saving of files. */
    readonly files: SheetFiles = new SheetFiles(this);
    /** The options the grid is handed, as they stand now. */
    readonly gridOptions: SheetGridOptions = new SheetGridOptions(this);
    // The document last handed over, opened then, or the Sheet's own handed back.
    #document: SheetDocument | WorkbookDocument | undefined;
    // Each Sheet's view as it was left: its Selection and scroll offsets, given back when its tab is selected
    // again (ADR-0331 §1). A Sheet not yet shown has none, and opens on A1.
    #views = new WeakMap<Sheet, GridViewRead>();

    constructor(element: HTMLElement, options: SheetOptions) {
        this.element = element;
        this.options = checkedOptions(options);
        this.words = new SheetWords({ japanese: this.options.japanese, label: this.options.label });
        this.#document = this.options.document;
        this.workbook = this.documents.openGiven(this.options);
        this.source = new SheetSource(this.workbook.shown, () => this.words, () => this.looks.fonts, this.find.stepOf);
        this.looks = new SheetLooks(this);
        this.sizes = new SheetSizes(this);
        this.cellMarks = new SheetCellMarks(this);
        this.commands = new SheetCommands(this);
        // Everything a refusal could come from is asked before the element is touched, so a refused Sheet leaves it as
        // it was.
        const gridOptions = this.gridOptions.now();

        element.classList.add('ex-sheet');
        element.setAttribute('data-ex-input-root', '');
        this.frame.wordStylesheetNotice();
        this.gridElement = document.createElement('div');
        this.tabs = new SheetTabs(document, {
            pressed: this.tabGestures.onPressed, added: this.tabGestures.onAdded, listKey: this.tabGestures.onListKey,
            renameAsked: sheet => { this.renaming.begin(sheet, false); },
            renameInput: text => { this.renaming.typed(text); }, renameKey: key => { this.renaming.onKey(key); },
            renameLeft: session => { this.renaming.left(session); },
            menuAsked: sheet => { this.tabMenu.open(sheet, false); },
            menuKey: this.tabMenu.onKey,
            menuCommand: command => { this.tabMenu.choose(command); },
            menuLeft: session => { this.tabMenu.left(session); },
            dropped: (sheet, target) => { this.tabGestures.onDropped(sheet, target); },
        });
        this.toolbar = new SheetToolbar(document, {
            giveBack: () => { this.grid?.focus(); },
            // A choice of a list the Chrome draws, made as the built-in list's is.
            chosen: choice => {
                if (!this.refusals.refusedByOpenEdit(this.words.toolbarWhileEditing)) choice.choose();
                this.toolbarItems.paint();
            },
            opening: () => { this.toolbarItems.chromeListOpening(); },
        });
        element.replaceChildren(this.gridElement, this.notice.element, this.frame.stylesheetNotice);
        element.addEventListener('focusout', this.keys.onFocusOut);
        element.addEventListener('pointerdown', this.keys.forgetAlt, { capture: true });
        element.addEventListener('wheel', this.keys.forgetAlt, { capture: true, passive: true });
        this.pointing.followKeyboard();
        this.grid = createGrid(this.gridElement, gridOptions);
        // Heard once the grid hears it, so the grid has read the face again when the columns are measured again.
        this.looks.watchFont();
        // Excel's keys for the Sheet Tabs, heard on the Sheet before its grid hears them, wherever in it the keyboard
        // is, so the browser does not move among its own tabs (ADR-0331 §4). Listened to once the grid is, so a key the
        // grid holds behind a commit or an opening is heard here in its turn, not before it (ADR-0240).
        element.addEventListener('keydown', this.keys.onKey, { capture: true });
        element.addEventListener('keyup', this.keys.onKeyUp, { capture: true });
        this.pointing.bindScope();
        this.frame.paint();
        this.clock.start();
        this.failures.tell();
    }

    /** Takes the options again, whole, and brings about what is other than it was. */
    update(options: SheetOptions): void {
        this.alive();
        const next = checkedOptions(options);
        // A height too short for the bands is refused before anything changes, so the Sheet keeps the options it had.
        this.frame.gridHeight(next);
        // A font whose line does not fit the row is refused before anything changes too (ADR-0630). Measured again only
        // where the widths are others: defaults made again with the same widths change nothing.
        const metrics = metricsOf(next, this.element.ownerDocument);
        // Judged by the culture the Sheet holds, so a locale naming that culture again changes nothing; with a document,
        // the document's culture is the one, as the option says.
        // A file opened since is a document of its own, whose culture the file's opening declared (ADR-0330 §10).
        if (next.document === undefined && this.#document === undefined && !this.documents.fileOpened
            && Culture.of(next.locale ?? navigator.language) !== this.source.sheet.culture) {
            throw new Error("A Sheet's culture is recorded in its document, so it is not changed on a live Sheet: Entries typed would not be read again (ADR-0048).");
        }
        // Another Sheet Size gives every Sheet of the Workbook held the new edge, refused before anything changes when it
        // would leave an Entry outside (ADR-0460). A document opened in this update opens at the size it names.
        const size = sheetSizeOf(next);
        const reopening = next.document !== this.#document && !this.documents.isOwn(next.document);
        const before = this.workbook.size;
        const shrinks = size.rows < before.rows || size.columns < before.columns;
        // An edit open may stand on a cell past a smaller edge, so a smaller size waits for it, as a command does.
        if (!reopening && shrinks) this.refusals.refuseWhileEditing();
        const resized = reopening || size.equals(before) ? undefined : this.workbook.resize(size);
        const fontsBefore = this.looks.fonts;
        this.looks.readFonts(next);
        if (!metrics.equals(this.looks.metrics)) {
            this.looks.measureAgain(metrics);
        }
        const wordsMoved = next.label !== this.options.label || next.japanese !== this.options.japanese;
        if (wordsMoved) {
            this.words = new SheetWords({ japanese: next.japanese, label: next.label });
            this.looks.wordAgain();
            this.cellMarks.wordAgain();
        }
        if (wordsMoved || next.commandLabel !== this.options.commandLabel) {
            this.commands.wordAgain(next.commandLabel);
        }
        const seedBefore = this.options.seed;
        const previous = this.options;
        this.options = next;
        // The family heard is resolved from the Density and the Wrapper's defaults too (ADR-0630 section 1); defaults made
        // again in a new object, as a framework's render may, leave the listener standing.
        if (next.font?.sizePx !== previous.font?.sizePx || next.font?.family !== previous.font?.family || next.density !== previous.density
            || next.presentationDefaults?.density !== previous.presentationDefaults?.density
            || next.presentationDefaults?.fontFamily !== previous.presentationDefaults?.fontFamily) {
            this.looks.watchFont();
        }
        // Other figures handed over replace the choice made in the menu; the same figures again leave it standing.
        if (!sameFigures(next.summaryFigures, previous.summaryFigures)) this.gridOptions.forgetSummaryChoice();
        // A document this Sheet raised, handed back, is its own state: nothing is opened again.
        if (this.documents.isOwn(next.document)) this.#document = next.document;
        if (next.document !== this.#document) {
            this.#document = next.document;
            this.replaceWorkbook(this.documents.openAnew(next), false);
            return;
        }
        if (resized !== undefined) {
            // A step undone or redone after a smaller size could put an Entry back past its edge, so the undo stack
            // goes with the larger size, as it goes with a document opened.
            if (shrinks) {
                this.operations.history.clear();
                this.operations.raiseHistory();
            }
            // The rows and columns are drawn again to the new edge, from A1: a view kept from before may lie past it.
            this.#views = new WeakMap();
            this.showSheet(this.workbook.shown);
            this.changed([resized], false, false);
        }
        // A new seed, or none, which goes back to the one chosen at opening, draws again at the same count of changes:
        // no change of the Sheet's, so neither the document nor the notice hears it.
        if (next.seed !== seedBefore) this.changed([this.workbook.setSeed(this.documents.seedOf(next))], false, false);
        // The same functions again change nothing: each is the one it was while it is the same object (ADR-0843).
        if (next.functions !== previous.functions) this.changed([this.workbook.setCustomFunctions(functionsOf(next))], false, false);
        // A new fixed day or zone sets the day at once, and NOW reads the new zone.
        if (!sameDay(next.today, previous.today) || next.timeZone !== previous.timeZone) {
            this.changed([this.workbook.setToday(this.clock.resolveDay(next)), this.workbook.recalculateVolatile()], false, false);
            this.clock.start();
        }
        this.updateGrid();
        // The faces to wait for are the font's given now.
        if (this.looks.fonts !== fontsBefore) {
            this.sizes.waitForFontsAnew();
        }
        // A summary declined over a refused cell says why in the words that stand.
        if (wordsMoved) this.grid?.refreshSummary();
        this.pointing.bindScope();
        this.frame.paint();
    }

    /** Stops the Sheet and empties its element. */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.clock.stop();
        // Let go of first, so nothing the grid tells as it goes reads it again.
        const grid = this.grid;
        this.grid = undefined;
        grid?.destroy();
        this.looks.stopHearingFonts();
        this.sizes.forgetLateFonts();
        // A Chrome's toolbar contents and tab faces go with the Sheet.
        this.toolbar.dispose();
        this.tabs.dispose();
        this.pointing.stop();
        this.element.removeEventListener('keydown', this.keys.onKey, { capture: true });
        this.element.removeEventListener('keyup', this.keys.onKeyUp, { capture: true });
        this.element.removeEventListener('focusout', this.keys.onFocusOut);
        this.element.removeEventListener('pointerdown', this.keys.forgetAlt, { capture: true });
        this.element.removeEventListener('wheel', this.keys.forgetAlt, { capture: true });
        this.element.replaceChildren();
        this.element.classList.remove('ex-sheet');
        this.element.removeAttribute('data-ex-input-root');
        this.frame.setStyle({});
    }

    alive(): void {
        if (this.destroyed) throw new Error('This Sheet was destroyed.');
    }

    // ---- The Workbook, and the Sheet of it that is shown ---------------------------------------------------

    named(sheet: string): Sheet {
        const found = this.workbook.find(sheet);
        if (found === undefined) throw new RangeError(`No Sheet of the Workbook is named '${sheet}'.`);
        return found;
    }

    namedForCode(sheet: string | undefined): Sheet {
        this.alive();
        if (sheet !== undefined && typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        if (sheet === undefined) this.refuseUnnamedSheet();
        const target = sheet === undefined ? this.source.sheet : this.named(sheet);
        this.refusals.refuseWhileEditing();
        return target;
    }

    refuseUnnamedSheet(): void {
        const count = this.workbook.sheets.length;
        if (count > 1) throw new SheetRefusedError(new SheetRefusal('sheetNotNamed', this.words.sheetNotNamed(count)));
    }

    showSheet(sheet: Sheet, match?: CellPosition): void {
        this.panels.endForChange();
        this.panels.annotation.end();
        const grid = this.grid;
        const leaving = this.source.sheet;
        if (grid !== undefined && leaving !== sheet) this.#views.set(leaving, grid.readView());
        // The Workbook records the Sheet shown: its document reopens on it, and its volatile functions recalculate
        // there (ADR-0331).
        this.workbook.shown = sheet;
        this.sizes.endResize();
        this.edges.forget();
        this.looks.columns.read(sheet);
        this.looks.readAgain();
        this.source.show(sheet);
        this.formula.readReferencesAgain();
        // The view it was left with comes with its rows, under the version they are shown with; a Sheet shown for the
        // first time opens on A1, scrolled to it, as Excel's does. Either is rows of their own, so an edit open stays
        // with the Sheet it was typed on (ADR-0331 §5).
        const view = this.#views.get(sheet);
        const version = this.source.snapshot().rowSequenceVersion;
        if (grid !== undefined) {
            if (view !== undefined) grid.showViewWith(view, version);
            else grid.showNewView(version, { range: { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, focus: { row: 0, column: 0 } });
        }
        this.updateGrid();
        this.frame.paint();
        if (match !== undefined) grid?.placeMatch(match, version);
    }

    goTo(sheet: Sheet): void {
        if (sheet === this.source.sheet) return;
        this.showSheet(sheet);
        this.documents.raise();
    }

    showPlacesMoved(): void {
        const grid = this.grid;
        const sheet = this.source.sheet;
        const before = this.source.places;
        const view = grid?.readView();
        this.sizes.endResize();
        this.edges.forget();
        this.looks.columns.read(sheet);
        this.source.show(sheet);
        if (grid !== undefined && view !== undefined) {
            const version = this.source.snapshot().rowSequenceVersion;
            grid.showViewWith(view, version);
            const placed = mappedSelection(view.selection, before, this.source.places);
            grid.placeSelection(placed.ranges, placed.focus, version);
        }
        this.updateGrid();
        grid?.refreshSummary();
    }

    forgetView(sheet: Sheet): void {
        this.#views.delete(sheet);
    }

    replaceWorkbook(opened: Workbook, fromFile: boolean): void {
        this.find.dropMatches();
        // What an Error Alert asks about is an entry of the Workbook that goes.
        this.judging.withdraw();
        this.documents.noteOpened(fromFile);
        this.workbook = opened;
        this.operations.history.clear(true);
        this.sizes.forgetLateFonts();
        this.operations.raiseHistory();
        this.showSheet(opened.shown);
        this.clock.start();
        this.failures.tell();
    }

    changed(changes: readonly WorkbookChange[], raiseDocument = true, byUser = true): void {
        this.failures.tell();
        this.toolbarItems.forgetFontNames();
        this.find.dropMatches();
        if (byUser) this.panels.endForChange();
        const sheet = this.source.sheet;
        if (changes.some(change => change.changesSheets) && !this.workbook.sheets.includes(sheet)) {
            this.showSheet(this.workbook.shown);
            if (raiseDocument) this.documents.raise();
            return;
        }
        this.sheetChanged(changes.map(change => change.for(sheet)), byUser);
        if (changes.some(change => change.changesSheets)) this.frame.paint();
        else this.toolbarItems.paint();
        if (raiseDocument) this.documents.raise();
    }

    sheetChanged(changes: readonly SheetChange[], byUser = true): void {
        if (byUser) this.notice.clear();
        this.edges.moved(changes);
        let options = false;
        // A whole row's or column's Cell Format reaches cells that hold nothing, which the engine names no row of:
        // every painted row is read again, and the grid repaints those whose look changed (ADR-0071). An insertion or a
        // deletion is among these changes, and moves the hidden and filtered rows and columns after it (ADR-0731
        // section 2): the grid is then shown the rows and columns that are left, as a Hide shows them.
        const reformats = changes.some(change => change.reformatsUnnamedRows);
        if (reformats) {
            this.looks.readAgain();
            options = true;
        }
        // What a circled cell breaks may have moved with any Value; and a validation set or taken away moves its cells' buttons
        // and messages (ADR-0773).
        const { sheet } = this.source;
        if (this.cellMarks.circlesMoved(sheet) || this.filtering.buttonsMoved(sheet)) options = true;
        if (reformats && !this.source.places.isOf(sheet)) {
            this.showPlacesMoved();
            return;
        }
        // The widths the Sheet records follow the change, its undo and redo included (ADR-0046).
        const widths = [...new Set(changes.flatMap(change => change.columns))];
        if (widths.length > 0 && this.looks.columns.read(this.source.sheet, widths)) options = true;
        // An insertion or a deletion above the split moved it (ADR-0730 section 2).
        if (this.panes.moved || this.cellMarks.unreadMoved || this.nameBox.namesMoved) options = true;
        if (options) this.updateGrid();
        this.source.changed(changes);
        // A change may reach cells under the Selection that the Window does not hold, a recalculation or a whole
        // column's format among them: the Selection Summary is asked again (ADR-0130).
        this.grid?.refreshSummary();
    }

    // ---- Its grid, and the Selection there -----------------------------------------------------------------

    updateGrid(): void {
        this.grid?.update(this.gridOptions.now());
    }

    // The Sheet's grid, while the Sheet stands.
    #liveGrid(): GridHandle<SheetRow> {
        this.alive();
        const grid = this.grid;
        if (grid === undefined) throw new Error('Internal: a Sheet that stands has no grid.');
        return grid;
    }

    get extent(): { readonly rowCount: number; readonly columnCount: number } {
        const { rowCount, columnCount } = this.source.places;
        return { rowCount, columnCount };
    }

    get selectionNow(): GridSelection | undefined {
        return this.grid?.readView().selection;
    }

    get focusCell(): CellAddress | undefined {
        const focus = this.selectionNow?.focus;
        return focus === undefined ? undefined : this.source.places.address(focus);
    }

    select(range: CellRange): boolean {
        const shown = this.source.places.selection(range);
        if (shown === undefined) return false;
        this.grid?.placeSelection(shown, { row: shown.topRow, column: shown.leftColumn }, this.source.snapshot().rowSequenceVersion);
        return true;
    }

    readonly onSelectionChanged = (selection: GridSelection): void => {
        if (this.destroyed) return;
        this.#followSelection(selection);
        // Heard last, so a Consumer that reads or formats from here finds the Sheet already following the move.
        this.options.onSelectionChanged?.(selection);
    };

    #followSelection(selection: GridSelection): void {
        this.toolbarItems.endChromeListsMovedFrom(selection);
        const before = this.selection?.focus;
        this.selection = selection;
        // The Toolbar shows the Focus cell's state: a Selection grown or shrunk around the same Focus changes none of it.
        const focus = selection.focus;
        if (before === undefined || focus === undefined || before.row !== focus.row || before.column !== focus.column) this.toolbarItems.paint();
        this.panels.endMovedFrom(selection);
        // A Selection the grid dropped, as another Sheet is shown, is no move of the user's: the notice stands.
        if (selection.isEmpty) return;
        this.notice.passed(selection);
    }

    readonly onEditingChanged = (open: boolean): void => {
        this.isEditing = open;
        if (this.destroyed) return;
        // An edit ended while another Sheet than its own is shown, cancelled or discarded, shows its own again, where
        // its cell is (ADR-0331 §5). A commit has shown it already.
        if (!open) this.formula.returnHome();
        this.toolbarItems.paint();
        this.options.onEditingChanged?.(open);
    };

    // ---- The handle's members that are of no one feature ---------------------------------------------------

    /** `do`: one operation, on the Sheet named or on the only one. */
    do(sheetOrEdit: string | SheetEdit, edit?: SheetEdit): void {
        this.alive();
        if (typeof sheetOrEdit !== 'string') {
            this.refuseUnnamedSheet();
            this.refusals.refuseWhileEditing();
            this.operations.perform(sheetOrEdit);
            return;
        }
        if (edit === undefined) throw new TypeError('A command that names its Sheet names its edit too.');
        const target = this.named(sheetOrEdit);
        this.refusals.refuseWhileEditing();
        this.operations.perform(edit, undefined, undefined, target);
    }

    /** `declareLinkedTable`: the columns of a Linked Table, and the key of its rows. */
    declareLinkedTable(name: string, columns: readonly string[], key: string | readonly string[] = []): void {
        this.alive();
        // The engine counts a declaration that declares or replaces a table, and no other: only such a one is
        // recorded in the document, so only it raises one.
        const before = this.workbook.changes;
        const change = this.workbook.declareLinkedTable(name, columns, key);
        const declared = before !== this.workbook.changes;
        this.changed([change], declared, false);
        if (declared) {
            this.formula.readReferencesAgain();
            this.updateGrid();
        }
    }

    /** `pushLinkedTable`: the rows a declared table holds from now on. */
    pushLinkedTable(name: string, rows: Iterable<readonly (Value | undefined)[]>): void {
        this.alive();
        let change: WorkbookChange;
        try {
            change = this.workbook.pushLinkedTable(name, rows);
        } catch (error) {
            if (!(error instanceof RepeatedKeyError)) throw error;
            // The table went back to waiting: its readers show #GETTING_DATA, on every Sheet, and then the Consumer
            // hears why (ADR-0049). The refusal names what it changed on the Workbook's first Sheet; another Sheet shown
            // has every row of its Window read again, as the C# Sheet's are.
            const first = this.source.sheet === this.workbook.sheets[0];
            this.sheetChanged(first ? [error.change] : [], false);
            if (!first) {
                this.source.renewWindow();
                this.grid?.refreshSummary();
            }
            this.toolbarItems.paint();
            throw error;
        }
        this.changed([change], false, false);
    }

    /** `recalculateFunctions`: the Custom Functions of those names called anew. */
    recalculateFunctions(names: readonly string[]): void {
        this.alive();
        this.changed([this.workbook.recalculateFunctions(names)], false, false);
    }

    /** `revise`: the Workbook made the one `document` describes, as one step of the undo stack. */
    revise(document: WorkbookDocument): boolean {
        this.alive();
        if (this.isEditing) return false;
        const from = this.source.sheet;
        const steps = this.workbook.revise(document);
        if (steps === undefined) return false;
        this.sizes.endResize();
        if (steps.length > 0) this.operations.history.record(steps, from);
        this.changed(steps.map(step => step.change), false);
        // A Linked Table declared or panes frozen change what the grid is given, and are no step.
        this.formula.readReferencesAgain();
        this.updateGrid();
        this.frame.paint();
        this.documents.raise();
        return true;
    }

    /** `showCell`: the cell `at` of the Sheet `name` shown and selected; whether it was. */
    showCell(name: string, at: string): boolean {
        this.alive();
        const sheet = this.workbook.find(name);
        if (this.isEditing || sheet === undefined || sheet.isHidden) return false;
        this.goTo(sheet);
        return this.select(new CellRange(CellAddress.parse(at)));
    }

    /** `focus`: the keyboard on the grid. */
    focus(): void {
        this.#liveGrid().focus();
    }

    /** `holdSettled`: the grid's Settled Mark held until the function answered is called. */
    holdSettled(): () => void {
        return this.#liveGrid().holdSettled();
    }

    /** `inOrder`: `handling` run in its place in the grid's Input Order, handed the turn through which a file is opened
     * or saved. */
    inOrder(handling: (turn: SheetTurn) => void | PromiseLike<void>): Promise<void> {
        if (typeof handling !== 'function') throw new TypeError('inOrder takes the work as a function (ADR-0240 section 6).');
        return this.#liveGrid().inOrder(turn => handling({
            // Async, so a Sheet destroyed, or a turn ended, is a rejection, as the Sheet's own open and save answer.
            open: async read => {
                this.alive();
                return await this.files.openIn(read, (opening, tooLate) => turn.cancellableInOrder(opening, tooLate));
            },
            save: async write => {
                this.alive();
                await this.files.saveIn(write, saving => turn.inOrder(saving));
            },
        }));
    }

    /** `tell`: `sentence` said in the notice, for a Framework Adapter. */
    tellFromAdapter(sentence: string): void {
        if (typeof sentence !== 'string') throw new TypeError('tell takes the sentence to say.');
        this.alive();
        this.notice.tell(sentence);
    }
}
