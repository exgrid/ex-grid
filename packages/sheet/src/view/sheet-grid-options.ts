// The options the Sheet hands its grid: the Consumer's own where the grid takes them as they are, and what each part of
// the Sheet answers for.

import {
    gridChromeSlotNames, type GridChrome, type GridColumn, type GridFindPattern, type GridOptions, type SelectionRange, type SummaryFigure,
} from '@ex-grid/core';
import { CellAddress, SheetEdit } from '@ex-grid/sheet-engine';
import { sheetCellPaint } from '../sheet-columns';
import type { SheetRow } from '../sheet-row';
import { sheetCellMatches } from '../sheet-find';
import { sheetFilterKeysDeclared } from '../sheet-filter-keys';
import { sheetAnnotationKeysDeclared } from '../sheet-annotation-keys';
import { sheetFormatKeysDeclared } from '../sheet-format-keys';
import { sheetStructureKeysDeclared } from '../sheet-structure-keys';
import { sheetHidingKeysDeclared } from '../sheet-hiding-keys';
import { sheetCycleReference, sheetPointAt } from '../sheet-formula-aids';
import type { SheetHost } from './sheet-host';
import type { SheetChrome } from '../sheet-options';

/** What the options of the grid ask of the Sheet. */
export type SheetGridOptionsHost = Pick<SheetHost,
    'cellMarks' | 'commands' | 'edges' | 'filtering' | 'find' | 'formula' | 'frame' | 'keys' | 'looks' | 'nameBox'
    | 'onEditingChanged' | 'onSelectionChanged' | 'operations' | 'options' | 'panes' | 'pointing' | 'refusals' | 'sizes' | 'source'
    | 'updateGrid' | 'writes'>;

// The Match Mark's rule (ADR-0332 §4): the one a step finds by, so a mark is never a match no step reaches.
const sheetFindMatch = (row: SheetRow, column: GridColumn<SheetRow>, pattern: GridFindPattern): boolean => {
    const at = CellAddress.tryParseColumn(column.name);
    if (at === undefined) throw new Error(`Internal: '${column.name}' is not one of the Sheet's columns.`);
    return sheetCellMatches(row.sheet, row.placeAt(at), pattern, row.at(at)?.text);
};

/** The keys the Sheet declares to its grid: Excel's formatting keys and its insert and delete keys (ADR-0050 item 14). */
const sheetDeclaredKeys: readonly string[] = Object.freeze([...sheetFormatKeysDeclared(), ...sheetStructureKeysDeclared(), ...sheetHidingKeysDeclared(),
    ...sheetFilterKeysDeclared(), ...sheetAnnotationKeysDeclared()]);

// The size of a range a drag selects, in the Name Box, as Excel's shows it while the button is down (ADR-0052).
const nameBoxSizeLabel = (range: SelectionRange): string =>
    `${String(range.rowCount)}R x ${String(range.columnCount)}C`;

// A Row Heading is Excel's row number, which is the position plus one in every culture (ADR-0050, ADR-0048).
const rowLabel = (row: number): string => String(row + 1);

/** The options of the Sheet's grid, as they stand now. */
export class SheetGridOptions {
    readonly #sheet: SheetGridOptionsHost;
    // The figures chosen in the summary's menu, which stand until the Consumer hands other figures (ADR-0130).
    #summaryChoice: readonly SummaryFigure[] | undefined;
    // The grid's slots made from the chrome last given.
    #gridChromeOf: { readonly given: SheetChrome | undefined; readonly made: GridChrome<SheetRow> } | undefined;

    constructor(sheet: SheetGridOptionsHost) {
        this.#sheet = sheet;
    }

    /** The options as they stand now, for the grid to be made with or updated to. */
    now(): GridOptions<SheetRow> {
        const { rowHeight, viewportWidth, density, presentationDefaults, font, onFontProblem } = this.#sheet.options;
        const viewportHeight = this.#sheet.frame.gridHeight(this.#sheet.options);
        return {
            columns: this.#sheet.looks.columns.all,
            source: this.#sheet.source,
            ...(density === undefined ? {} : { density }),
            ...(presentationDefaults === undefined ? {} : { presentationDefaults }),
            ...(font === undefined ? {} : { font }),
            ...(onFontProblem === undefined ? {} : { onFontProblem }),
            ...(rowHeight === undefined ? {} : { rowHeight }),
            ...(viewportWidth === undefined ? {} : { viewportWidth }),
            ...(viewportHeight === undefined ? {} : { viewportHeight }),
            ...sheetCellPaint,
            cellAppearance: this.#sheet.looks.appearance,
            editorAppearance: this.#sheet.looks.editorAppearance,
            // Text Placement (ADR-0873): Alt+Enter makes an editor of one line one of lines, since a text committed with a
            // break wraps its cell; and a row's height is said in points, as Excel says it.
            cellLayout: this.#sheet.looks.layout,
            nearestHeldCell: this.#sheet.looks.heldCells(),
            breaksLines: true,
            rowHeightUnit: 'pt',
            headerClickSelects: true,
            // The Sheet's Frozen Panes, or the Consumer's counts (ADR-0730 section 3).
            ...this.#sheet.panes.pinnedCounts(),
            // The Sheet's row numbers, which skip where rows are hidden, and the edges hidden rows lie beside (ADR-0731).
            ...(this.#sheet.options.showRowHeadings === false ? {} : this.#sheet.source.places.hiddenRows.isEmpty
                ? { rowHeadings: rowLabel } : { rowHeadings: this.#sheet.source.places.rowLabel, rowHeadingGaps: this.#sheet.source.places.rowGap }),
            // And the grid's words name a row by that number too, whether or not the headings are shown.
            ...(this.#sheet.source.places.hiddenRows.isEmpty ? {} : { rowNumber: this.#sheet.source.places.rowNumber }),
            hideHeader: this.#sheet.options.showColumnHeadings === false,
            showFormulaBar: this.#sheet.options.showFormulaBar !== false,
            nameBoxLabel: this.#sheet.nameBox.label(),
            nameBoxSizeLabel,
            onNameBoxEntered: this.#sheet.nameBox.onEntered,
            dataEdge: this.#sheet.edges.dataEdge,
            hideColumnMenu: true,
            hideCopyWithHeaders: this.#sheet.options.allowCopyWithHeaders !== true,
            declaredKeys: sheetDeclaredKeys,
            onDeclaredKey: this.#sheet.keys.onDeclaredKey,
            contextCommands: this.#sheet.commands.contextCommands,
            commandLabel: this.#sheet.commands.label,
            ...(this.#sheet.options.ariaLabel === undefined ? {} : { ariaLabel: this.#sheet.options.ariaLabel }),
            // The Selection Summary is the Sheet Source's (ADR-0130); the Sheet holds the figures chosen in its menu.
            ...(this.#sheet.options.showSelectionSummary === undefined ? {} : { showSelectionSummary: this.#sheet.options.showSelectionSummary }),
            ...this.#summaryFiguresShown(),
            ...(this.#sheet.options.onSelectionSummaryChanged === undefined ? {} : { onSelectionSummaryChanged: this.#sheet.options.onSelectionSummaryChanged }),
            onSummaryFiguresChanged: this.#onSummaryFiguresChanged,
            // Find matches the text a cell is shown with, by the Sheet's rule; the column letters are addresses,
            // not content, and Excel's Find never stops on them (ADR-0332 §4, ADR-0333 §2).
            findMatch: sheetFindMatch,
            findsHeaders: false,
            onReplace: this.#sheet.find.onReplace,
            pasteMaySpill: true,
            onEdit: this.#sheet.writes.onEdit,
            // One column whole is the most one copy carries, as it is the most one paste writes (ADR-0980, ADR-0050 item 10).
            copyCellCap: SheetEdit.mostCells,
            // A fill reads fewer: past this it is refused before a million rows are read for a write the Sheet would refuse.
            writeReadCellCap: 1_000_000,
            // What one column whole takes as a copy writes it, a number in every cell: 59 MB, and 21 MB with nothing in it, so what
            // the Sheet copies it also takes back.
            pasteByteCap: 64 * 1024 * 1024,
            copyAnswer: this.#sheet.writes.copyAnswer,
            copyAnswerAsync: this.#sheet.writes.copyAnswerAsync,
            onPaste: this.#sheet.writes.onPaste,
            showFillHandle: true,
            onFill: this.#sheet.writes.onFill,
            onClear: this.#sheet.writes.onClear,
            onUndo: this.#sheet.operations.onUndo,
            onRedo: this.#sheet.operations.onRedo,
            // A Protected Sheet's widths and heights stay as they are (ADR-0650 section 4): without the handlers no column
            // and no row has a grip.
            ...(this.#sheet.source.sheet.isProtected ? {} : { onColumnWidthChanged: this.#sheet.sizes.onColumnWidthChanged, onRowHeightChanged: this.#sheet.sizes.onRowHeightChanged }),
            onSelectionChanged: this.#sheet.onSelectionChanged,
            onEditingChanged: this.#sheet.onEditingChanged,
            // The References in the Formula being edited are coloured and outlined (ADR-0057): on the Sheet the
            // Formula is typed on, all of them; on another shown to point at its cells, those naming it (ADR-0331 §5).
            referencesIn: this.#sheet.formula.referencesIn,
            onReferenceKeyColoursChanged: this.#sheet.formula.onKeyColoursChanged,
            // An outline dragged by its edge or a corner square rewrites its Reference in its own form (ADR-0480).
            moveReference: this.#sheet.formula.moveReference,
            // Point: the arrows and a press write a Reference where one can go, and F4 cycles its forms (ADR-0051).
            pointAt: sheetPointAt,
            referenceText: this.#sheet.formula.referenceText,
            cycleReference: sheetCycleReference,
            onPointStateChanged: this.#sheet.pointing.onPointStateChanged,
            onPointArrowFromOutside: this.#sheet.pointing.onPointArrow,
            // Completion and the argument hint, beneath the surface typed in (ADR-0051, ADR-0058).
            completeEditorText: this.#sheet.formula.completeEditorText,
            onRefused: this.#sheet.refusals.onRefused,
            // The AutoFilter's buttons in its header cells, and their presses (ADR-0733 section 4, ADR-0734).
            cellButton: this.#sheet.filtering.cellButtons(),
            // The Input Message of the cell the Focus stands on, the marks of invalid data (ADR-0773 sections 4 and 5),
            // and the marks of a Board and of an Unread Cell (ADR-0890, ADR-0835).
            ...this.#sheet.cellMarks.gridOptions(),
            onCellButtonPress: this.#sheet.filtering.onCellButtonPress,
            onEditDiscarded: this.#sheet.refusals.onEditDiscarded,
            onEditNotOpened: this.#sheet.refusals.onEditNotOpened,
            onOverwriteNotice: this.#sheet.refusals.onOverwriteNotice,
            ...this.#gridChrome(),
        };
    }

    // The figures the summary shows: those chosen in its menu, else the Consumer's, else the grid's own.
    #summaryFiguresShown(): { readonly summaryFigures?: readonly SummaryFigure[] } {
        const figures = this.#summaryChoice ?? this.#sheet.options.summaryFigures;
        return figures === undefined ? {} : { summaryFigures: figures };
    }

    /** The figures chosen in the menu go, those the Consumer hands standing in their place. */
    forgetSummaryChoice(): void {
        this.#summaryChoice = undefined;
    }

    // A choice made in the summary's menu: the Sheet holds it and shows it, then tells the Consumer (ADR-0130).
    readonly #onSummaryFiguresChanged = (figures: readonly SummaryFigure[]): void => {
        this.#summaryChoice = Object.freeze([...figures]);
        this.#sheet.updateGrid();
        this.#sheet.options.onSummaryFiguresChanged?.(this.#summaryChoice);
    };

    // The grid's slots of the Sheet's chrome, handed to its grid as they were given: the same object while the chrome
    // is, so the grid keeps the parts it has drawn (ADR-0390).
    // The find panel is the Sheet's own, with Within (ADR-0332 §5), where the chrome draws none: a Chrome's panel is
    // the grid's, and searches the Sheet shown.
    #gridChrome(): { readonly chrome: GridChrome<SheetRow> } {
        const chrome = this.#sheet.options.chrome;
        if (this.#gridChromeOf === undefined || this.#gridChromeOf.given !== chrome) {
            const slots: Record<string, unknown> = { findPanel: this.#sheet.find.panel };
            for (const name of gridChromeSlotNames) {
                const slot = chrome?.[name];
                if (slot !== undefined) slots[name] = slot;
            }
            // The stylesheets the Chrome brings, whose notices the grid renders beside ExGrid's own (ADR-0123, ERR-11).
            if (chrome?.stylesheets !== undefined) slots['stylesheets'] = chrome.stylesheets;
            // The grid's slots, each checked a function by checkedOptions.
            this.#gridChromeOf = { given: chrome, made: slots };
        }
        return { chrome: this.#gridChromeOf.made };
    }
}
