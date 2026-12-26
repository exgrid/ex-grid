// Find and Replace on a Sheet (ADR-0332, ADR-0333): the grid's own panel with Within beside it, whose Workbook walks
// every Sheet shown, and what a Replace All writes, one step wherever its cells are.

import {
    refusedCells, replacedCells, findOutcomeText, type GridFindPattern, type GridReplaceRequest, type GridReplaceResult,
    type GridFindRequest, type GridFindResult, type GridFindPanelSlotContext, type GridFindAllList, type FindOutcome,
    type FindPanelRefusedCell,
} from '@ex-grid/core';
import {
    CellAddress, CellRange, FormulaSyntaxError, SheetEdit, SheetRefusedError, referenceText, type Sheet, type WorkbookStep,
} from '@ex-grid/sheet-engine';
import { elementAt } from '../must';
import { SheetRow, shownTextOf } from '../sheet-row';
import { planSheetReplace, planWorkbookReplace, positionsOf, sheetFindStep, sheetFindStepWorkbook, SheetWorkbookMatches } from '../sheet-find';
import { sheetFindPanelSlot, type SheetFindWithin } from '../sheet-find-panel';
import { SheetPlaces } from '../sheet-places';
import type { SheetHost } from './sheet-host';

/** What Find and Replace asks of the Sheet. */
export type WorkbookFindHost = Pick<SheetHost,
    'changed' | 'destroyed' | 'documents' | 'formula' | 'grid' | 'notice' | 'operations' | 'refusals' | 'showSheet' | 'sizes'
    | 'source' | 'states' | 'words' | 'workbook'>;

/** A cell a Replace All over the Workbook could not write, as the find panel names it: by its Sheet and column. */
function refusedCellOf(cell: { readonly sheet: Sheet; readonly address: CellAddress }, reason: string): FindPanelRefusedCell {
    return { rowNumber: cell.address.row + 1, column: sheetQualifier(cell.sheet) + CellAddress.columnName(cell.address.column), reason };
}

/** How a Reference names `sheet` before its cell, quoted where its name needs it: `Sheet2!`, `'Q1 Sales'!`. */
function sheetQualifier(sheet: Sheet): string {
    const a1 = referenceText(new CellRange(new CellAddress(0, 0)), sheet.name);
    return a1.slice(0, a1.length - 'A1'.length);
}

function unreachableColumn(position: number): never {
    throw new Error(`Internal: no column of the request stands at ${String(position)}.`);
}

function unreachableRow(row: number): never {
    throw new Error(`Internal: the Sheet row ${String(row + 1)} is hidden, and a plan over the grid's rows named it.`);
}

/** Find and Replace over the Sheet shown and over the Workbook. */
export class WorkbookFind {
    readonly #sheet: WorkbookFindHost;
    // Where the panel searches, as it last chose: kept across a close and a reopen, as the grid keeps the text.
    #within: SheetFindWithin = 'sheet';
    // The panel a Find All over the Workbook was listed in, while its list may stand (ADR-0470 §7).
    #workbookFindAll: GridFindPanelSlotContext | undefined;
    // What the Sheet's own Replace All came to, which the panel says until something else changes what it says: a step
    // asked, the grid's Replace Request, a choice of Within, or the panel mounted again.
    #ownFind: FindOutcome | undefined;
    readonly #listeners = new Set<() => void>();
    /** The find panel's contents, made once with the Sheet, so the grid sees no change of Chrome. */
    readonly panel = sheetFindPanelSlot({
        within: () => this.#within,
        // A choice of Within is a click taken in its place in the Input Order (ADR-0240): a step numbered before it
        // searches where the panel searched then, one numbered after it where it searches now.
        chooseWithin: (within, context) => {
            this.#within = within;
            this.#moved();
            context.dropFindAll();
            this.#workbookFindAll = undefined;
        },
        // Over the Sheet, the grid's list; over the Workbook, the Sheet's own, which the grid draws (ADR-0470 §7).
        findAll: context => {
            if (this.#within === 'workbook') context.listFindAll(() => this.#listWorkbook(context));
            else context.findAll();
        },
        // Over the Sheet, the grid's Replace Request; over the Workbook, the Sheet's own.
        replaceAll: context => {
            if (this.#within === 'workbook') {
                // Its writes may move what matches, as the grid's Replace All drops its list (ADR-0470 §6).
                this.dropMatches();
                this.#replaceAllInWorkbook(context);
            }
            else context.replaceAll();
        },
        outcome: context => (this.#ownFind === undefined ? context.view().outcome : findOutcomeText(this.#ownFind, context.label)),
        subscribe: listener => {
            this.#listeners.add(listener);
            return () => { this.#listeners.delete(listener); };
        },
        mounted: () => { this.#ownFind = undefined; },
    });

    constructor(sheet: WorkbookFindHost) {
        this.#sheet = sheet;
    }

    /**
     * The grid's Replace Request (ADR-0332 §3): Replace All over the Sheet shown, inside the Selection when more than
     * one cell is selected, matched on each cell's Entry. All or nothing: a replaced Formula the engine cannot read
     * refuses it all, naming every such cell. Otherwise one step on the undo stack, as typing the replaced Entries
     * would be, which widens the columns a number no longer fits, and the count.
     */
    readonly onReplace = (request: GridReplaceRequest): GridReplaceResult => {
        this.#moved();
        const version = this.#sheet.source.snapshot().rowSequenceVersion;
        // A Sheet's rows are places, so a request on another version names nothing here (ADR-0046): answered under the
        // version shown, which the grid refuses as the order having moved, and nothing is written.
        if (request.rowSequenceVersion !== version) return replacedCells(0, version);
        const sheet = this.#sheet.source.sheet;
        const positions = positionsOf(request.columns);
        const places = this.#sheet.source.places;
        const plan = planSheetReplace(sheet, request, request.replacement, positions, request.scope,
            (address, text) => this.#whyNotAnEntry(sheet, address, text), places);
        // A refused cell is named where the grid shows it: the plan walks only the rows it shows (ADR-0731).
        const cellAt = (address: CellAddress, position: number, message: string): { readonly row: number; readonly column: string; readonly message: string } =>
            ({ row: places.gridRow(address.row) ?? unreachableRow(address.row), column: request.columns[position] ?? unreachableColumn(position), message });
        if (plan.refused.length > 0) return refusedCells(plan.refused.map(cell => cellAt(cell.address, cell.position, cell.reason)), version);
        if (plan.writes.length === 0) return replacedCells(0, version);
        const written = plan.writes.map(write => new CellRange(write.address));
        try {
            this.#sheet.operations.perform(SheetEdit.enterMany(plan.writes.map(write => [write.address, write.text] as const)), undefined, written);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            const message = this.#sheet.refusals.sentenceOf(error);
            return refusedCells(plan.writes.map(write => cellAt(write.address, positions.get(write.address.column) ?? unreachableColumn(write.address.column), message)), version);
        }
        return replacedCells(plan.writes.length, version);
    };

    // Why `text` cannot be entered in the cell, or `undefined` where it can: as typing it there would be judged
    // (ADR-0034).
    #whyNotAnEntry(sheet: Sheet, address: CellAddress, text: string): string | undefined {
        const verdict = new SheetRow(sheet, address.row).judge(text, address.column, error => this.#sheet.words.formulaUnreadable(error));
        return verdict.kind === 'reject' ? verdict.message : undefined;
    }

    #moved(): void {
        if (this.#ownFind === undefined) return;
        this.#ownFind = undefined;
        this.#tell();
    }

    #tell(): void {
        // A listener may stop hearing as it hears.
        for (const listener of Array.from(this.#listeners)) listener();
    }

    #sayOwnFind(outcome: FindOutcome): void {
        this.#ownFind = outcome;
        this.#tell();
    }

    /**
     * One Find step (ADR-0055, ADR-0332 §5), over the Sheet shown or over the Workbook. A match on the Sheet the step
     * was asked of is the answer. A match on another Sheet shows that Sheet with the cell selected and taken as the
     * current match, handed to the grid under the Sheet's rows, and the step is given up: its answer could name only a
     * place among the rows it was asked about. While an edit is open no other Sheet is shown, and the notice says why.
     */
    readonly stepOf = (sheet: Sheet, request: GridFindRequest, places: SheetPlaces): Promise<GridFindResult> => {
        this.#moved();
        // A step asked of the Sheet shown before the last one searches that Sheet alone: the Workbook is walked from
        // the Sheet shown.
        if (this.#within === 'sheet' || sheet !== this.#sheet.source.sheet) return Promise.resolve(sheetFindStep(sheet, request, places));
        // A hidden Sheet is not looked in (ADR-0735 section 4).
        const found = sheetFindStepWorkbook(this.#sheet.states.shownSheets, sheet, request);
        if (found === undefined) return Promise.resolve({ found: false });
        const column = request.columns[found.position];
        if (column === undefined) throw new Error(`Internal: no column stands at ${String(found.position)} of the request.`);
        if (found.sheet === sheet) return Promise.resolve({ found: true, row: found.row, column });
        if (this.#sheet.formula.refusedSwitch()) return Promise.reject(new DOMException('The match is on another Sheet, which is not shown while an edit is open.', 'AbortError'));
        // Shown in the step's own turn, after the grid has taken the step as out, so the answer it gives up is this one.
        return Promise.resolve().then(() => {
            if (this.#sheet.destroyed) throw new DOMException('The Sheet was destroyed.', 'AbortError');
            this.#sheet.notice.clear();
            this.#sheet.showSheet(found.sheet, { row: found.row, column: found.position });
            this.#sheet.documents.raise();
            throw new DOMException('The match is on another Sheet, now shown with it selected.', 'AbortError');
        });
    };

    /**
     * Find All over the Workbook (ADR-0470 §7), asked in the press's turn: every Sheet's matches, in tab order, each line
     * named by its Sheet and address (`Sheet2!B12`) and showing its cell's text, for the grid to draw. The Sheet holds
     * the cells, so it drops the list at any change to the Workbook.
     */
    #listWorkbook(context: GridFindPanelSlotContext): GridFindAllList {
        const view = context.view();
        const matches = new SheetWorkbookMatches(this.#sheet.states.shownSheets, { text: view.text, matchCase: view.matchCase, wholeCell: view.wholeCell });
        this.#workbookFindAll = context;
        return {
            count: matches.count,
            line: index => {
                const { sheet, address } = matches.at(index);
                return { where: referenceText(new CellRange(address), sheet.name), text: shownTextOf(sheet, address) };
            },
            choose: index => this.#chooseWorkbookMatch(matches.at(index)),
        };
    }

    // A line of the Workbook's list chosen (ADR-0470 §4): a match on the Sheet shown is placed as a step's answer is;
    // one on another Sheet shows that Sheet with the cell selected, as a step over the Workbook does. While an edit is
    // open nothing moves, and the notice says why. Answers whether the Focus moved, so the list marks the line only then.
    #chooseWorkbookMatch({ sheet, address }: { readonly sheet: Sheet; readonly address: CellAddress }): boolean {
        if (this.#sheet.destroyed) return false;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.editIsOpen)) return false;
        // The cell where that Sheet's grid shows it (ADR-0731); a cell hidden since the list was read is not gone to.
        const cell = SheetPlaces.of(sheet).position(address);
        if (cell === undefined) {
            this.#sheet.notice.tell(sheet.hiddenRows.has(address.row) ? this.#sheet.words.goToHiddenRow(address.row + 1)
                : this.#sheet.words.goToHiddenColumn(CellAddress.columnName(address.column)));
            return false;
        }
        if (sheet === this.#sheet.source.sheet) {
            const grid = this.#sheet.grid;
            if (grid === undefined) throw new Error('Internal: the Workbook\'s Find All list was chosen from with no grid drawn.');
            return grid.placeMatch(cell, this.#sheet.source.snapshot().rowSequenceVersion);
        }
        this.#sheet.notice.clear();
        this.#sheet.showSheet(sheet, cell);
        this.#sheet.documents.raise();
        return true;
    }

    /** The Workbook's Find All list goes: the cells it was read from changed. */
    dropMatches(): void {
        const context = this.#workbookFindAll;
        this.#workbookFindAll = undefined;
        context?.dropFindAll();
    }

    /**
     * Replace All over the Workbook (ADR-0332 §5), from the panel's button in its place in the Input Order: every
     * cell of every Sheet whose Entry matches, all or nothing, as one step on the undo stack, which shows the Sheet it
     * was done from — refused whole when any replaced Formula cannot be read, naming each such cell by its Sheet —
     * and the count said. With nothing matched, the panel says no match.
     */
    #replaceAllInWorkbook(context: GridFindPanelSlotContext): void {
        this.#moved();
        const view = context.view();
        if (!view.replaceShown || view.replaceWaiting || view.text === '') return;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.editIsOpen)) return;
        const pattern: GridFindPattern = { text: view.text, matchCase: view.matchCase, wholeCell: view.wholeCell };
        const plan = planWorkbookReplace(this.#sheet.states.shownSheets, pattern, view.replaceText,
            (sheet, address, text) => this.#whyNotAnEntry(sheet, address, text));
        if (plan.refused.length > 0) {
            this.#sayOwnFind({ kind: 'replaceRefused', cells: plan.refused.map(cell => refusedCellOf(cell, cell.reason)) });
            return;
        }
        if (plan.writes.length === 0) {
            this.#sayOwnFind({ kind: 'notFound' });
            return;
        }
        this.#sheet.notice.clear();
        const from = this.#sheet.source.sheet;
        const bySheet = new Map<Sheet, (typeof plan.writes)[number][]>();
        for (const write of plan.writes) {
            const writes = bySheet.get(write.sheet);
            if (writes === undefined) bySheet.set(write.sheet, [write]);
            else writes.push(write);
        }
        const steps: WorkbookStep[] = [];
        try {
            // One engine step across the Sheets (one change, ADR-0180).
            steps.push(this.#sheet.workbook.doAll(Array.from(bySheet, ([sheet, writes]) =>
                [sheet.name, SheetEdit.enterMany(writes.map(write => [write.address, write.text] as const))] as const)));
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            const message = error instanceof FormulaSyntaxError ? this.#sheet.words.formulaUnreadable(error)
                // In the engine's words, which name the Sheet that refused: it may not be the one shown.
                : error instanceof SheetRefusedError ? this.#sheet.words.refused(error.refusal) : undefined;
            if (message === undefined) throw error;
            this.#sheet.notice.tell(message);
            this.#sayOwnFind({ kind: 'replaceRefused', cells: plan.writes.map(write => refusedCellOf(write, message)) });
            return;
        }
        // The widths a typed number widens its column to, as typing it would (ADR-0047), in the same undo step.
        this.#sheet.sizes.endResize();
        for (const [sheet, writes] of bySheet) {
            // A Protected Sheet's widths stay as they are (ADR-0650 section 4).
            if (sheet.isProtected) continue;
            steps.push(...this.#sheet.sizes.widen(elementAt(steps, 0), sheet, writes.map(write => new CellRange(write.address))));
        }
        this.#sheet.operations.history.record(steps, from);
        this.#sheet.changed(steps.map(step => step.change));
        this.#sayOwnFind({ kind: 'replaced', count: plan.writes.length });
    }
}
