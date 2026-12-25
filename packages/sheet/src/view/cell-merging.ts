// Merge & Center and the choices beside it (ADR-0877), asked about first where cells would lose what they hold.

import { SheetEdit, type CellAddress, type CellFormatChange, type CellRange, type Sheet } from '@ex-grid/sheet-engine';
import type { SheetMergeChoice } from '../sheet-words';
import { choiceOf } from '../sheet-choices';
import type { SheetHost } from './sheet-host';

/** What the merging of cells asks of the Sheet. */
export type CellMergingHost = Pick<SheetHost,
    'notice' | 'operations' | 'panels' | 'rangeOf' | 'refusals' | 'selectionNow' | 'source' | 'words' | 'workbook'>;

// How many cells of `ranges` would lose what they hold: every one that holds something or has an Annotation, but the first of
// its range, or, across, of its row, and the cell of the Annotation kept (ADR-0877 section 2).
function discardedBy(sheet: Sheet, ranges: readonly CellRange[], across: boolean): number {
    let discarded = 0;
    for (const range of ranges) {
        const groups = new Map<number, { readonly held: CellAddress[]; readonly annotated: CellAddress[] }>();
        const groupOf = ({ row }: CellAddress): { readonly held: CellAddress[]; readonly annotated: CellAddress[] } => {
            const at = across ? row : range.first.row;
            const group = groups.get(at) ?? { held: [], annotated: [] };
            groups.set(at, group);
            return group;
        };
        for (const address of sheet.entryAddressesIn(range)) groupOf(address).held.push(address);
        for (const { address } of sheet.annotations) if (range.contains(address)) groupOf(address).annotated.push(address);
        for (const { held: [kept, ...others], annotated } of groups.values()) {
            const note = annotated.find(address => kept?.equals(address) === true) ?? annotated[0];
            discarded += new Set([...others, ...annotated.filter(address => address !== note)].map(address => address.key)).size;
        }
    }
    return discarded;
}

/** Merges and unmerges the cells of the Selection. */
export class CellMerging {
    readonly #sheet: CellMergingHost;

    constructor(sheet: CellMergingHost) {
        this.#sheet = sheet;
    }

    /** Whether the Focus stands on a Merged Cell, which Merge & Center unmerges. */
    focusIsMerged(): boolean {
        const focus = this.#sheet.selectionNow?.focus;
        const { places, sheet } = this.#sheet.source;
        return focus !== undefined && sheet.mergedCells.at(places.place(focus)) !== undefined;
    }

    /** Cells the user merges or unmerges from the toolbar or the Context Menu (ADR-0877 section 2), over each range of
     * the Selection. */
    mergeByUser(kind: SheetMergeChoice): void {
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || selection.isEmpty) return;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) return;
        this.merge(kind, selection.ranges.map(this.#sheet.rangeOf));
    }

    /** `ranges` merged or unmerged as one step, after the change of their formats `first` where one is made with it. A
     * merge that would discard values is asked about first, in Excel's words, and one refused says why; neither changes
     * anything. */
    merge(kind: SheetMergeChoice, ranges: readonly CellRange[], first?: { readonly change: CellFormatChange; readonly widenOver: readonly CellRange[] | undefined }): void {
        const { sheet } = this.#sheet.source;
        const across = kind === 'mergeAcross';
        const center = kind === 'mergeCenter';
        const editFor = (discardOthers: boolean): SheetEdit => (kind === 'unmergeCells' ? SheetEdit.unmergeCells(ranges) : SheetEdit.mergeCells(ranges, { across, center, discardOthers }));
        const done = (edit: SheetEdit): void => {
            this.#sheet.operations.performAll(first === undefined ? [edit] : [SheetEdit.setCellFormat(ranges, first.change), edit], first?.widenOver, sheet);
        };
        const refusal = this.#sheet.workbook.check(sheet.name, editFor(false));
        if (refusal === undefined) {
            done(editFor(false));
            return;
        }
        if (refusal.reason !== 'mergeWouldDiscard') {
            this.#sheet.notice.tell(this.#sheet.refusals.words(refusal));
            return;
        }
        this.#sheet.panels.openChoices(this.#sheet.words.mergeWarning('title'), [
            choiceOf(this.#sheet.words.mergeWarning('merge'), () => { done(editFor(true)); }, { selected: true }),
            choiceOf(this.#sheet.words.mergeWarning('cancel'), () => { /* nothing is merged */ }),
        ], undefined);
        this.#sheet.notice.tell(this.#sheet.words.mergeWarningSaid(discardedBy(sheet, ranges, across)));
    }
}
