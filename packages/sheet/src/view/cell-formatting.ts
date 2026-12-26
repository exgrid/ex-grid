// The Cell Formats of the Selection (ADR-0071, ADR-0100): set by a key, by a Toolbar Item and by the Consumer, on their
// own or from what the Focus cell has.

import type { GridSelection } from '@ex-grid/core';
import { SheetEdit, SheetRefusal, type CellAddress, type CellFormatChange, type Sheet, type CellFormat } from '@ex-grid/sheet-engine';
import { sheetFormatChangeFor, type SheetFormatKey } from '../sheet-format-keys';
import { widensAsAHomeTabButtonDoes, widensAsAKeyDoes } from '../sheet-widening';
import type { SheetHost } from './sheet-host';
import type { FocusFormatReading } from '../sheet-options';

/** What the formatting of cells asks of the Sheet. */
export type CellFormattingHost = Pick<SheetHost,
    'alive' | 'formatCells' | 'isEditing' | 'named' | 'notice' | 'operations' | 'options' | 'rangeOf' | 'refusals'
    | 'refuseUnnamedSheet' | 'selectionNow' | 'source' | 'words'>;

// A change that sets nothing is a mistake of the caller's, not a change that comes to nothing.
function refuseEmpty(change: CellFormatChange): void {
    if (change.isEmpty) throw new RangeError('The change sets no part of a Cell Format.');
}

/** Sets the Cell Formats of the Selection, and reads a cell's. */
export class CellFormatting {
    readonly #sheet: CellFormattingHost;
    // What each Focus format reading was read against: the Sheet shown and the Selection (ADR-0100).
    readonly #readings = new WeakMap<FocusFormatReading, { readonly sheet: Sheet; readonly selection: GridSelection }>();

    constructor(sheet: CellFormattingHost) {
        this.#sheet = sheet;
    }

    /** `setCellFormat` of the handle: `change` on the Selection, widening as a formatting key does (ADR-0071). */
    setCellFormat(change: CellFormatChange): boolean {
        this.#sheet.alive();
        refuseEmpty(change);
        this.#sheet.refusals.refuseWhileEditing();
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || selection.isEmpty) return false;
        this.#set(selection, change, widensAsAKeyDoes);
        return true;
    }

    /** `setCellFormatFromFocus` of the handle: the change made of the Focus cell's format, as a toolbar's button makes
     * one (ADR-0100). */
    setCellFormatFromFocus(changeOf: (focus: CellFormat) => CellFormatChange): boolean {
        if (typeof changeOf !== 'function') throw new TypeError('setCellFormatFromFocus takes the change as a function of the Focus cell\'s Cell Format.');
        this.#sheet.alive();
        this.#sheet.refusals.refuseWhileEditing();
        return this.#formatFromFocus(changeOf, widensAsAHomeTabButtonDoes);
    }

    /** `readFocusFormat` of the handle: the Focus cell's format, for a change made of it away from the Sheet
     * (ADR-0100). */
    readFocusFormat(): FocusFormatReading | undefined {
        this.#sheet.alive();
        // Read for a change, which an open edit refuses: refused here, before the change is made from it.
        this.#sheet.refusals.refuseWhileEditing();
        const selection = this.#sheet.selectionNow;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined) return undefined;
        const sheet = this.#sheet.source.sheet;
        const reading: FocusFormatReading = Object.freeze({ format: sheet.getCellFormat(this.#sheet.source.places.address(focus)) });
        this.#readings.set(reading, { sheet, selection });
        return reading;
    }

    /** `setCellFormatFrom` of the handle: a change made of such a reading, refused where what was read no longer
     * stands. */
    setCellFormatFrom(reading: FocusFormatReading, change: CellFormatChange): boolean {
        this.#sheet.alive();
        const against = this.#readings.get(reading);
        if (against === undefined) throw new TypeError('setCellFormatFrom takes a reading this Sheet\'s readFocusFormat made, once.');
        // A reading is taken by its set, whatever comes of it: set again, it would be a change made from a state the
        // user may have left and come back to.
        this.#readings.delete(reading);
        refuseEmpty(change);
        this.#sheet.refusals.refuseWhileEditing();
        // What the change was made from, which must still stand: set on another Selection, or over a format that has
        // changed since, it would be a plausible change to cells, or in a direction, it was not made for (ADR-0100).
        // Cells moved under a Selection that stands, their Focus format unchanged, take the change a call made now would
        // make.
        const selection = this.#sheet.selectionNow;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined || this.#sheet.source.sheet !== against.sheet || !selection.equals(against.selection)) {
            this.#sheet.refusals.refuseAndTell('selectionMoved', this.#sheet.words.selectionMoved);
        }
        if (!against.sheet.getCellFormat(this.#sheet.source.places.address(focus)).equals(reading.format)) {
            this.#sheet.refusals.refuseAndTell('focusFormatChanged', this.#sheet.words.focusFormatChanged);
        }
        this.#set(selection, change, widensAsAHomeTabButtonDoes);
        return true;
    }

    /** `cellFormatAt` of the handle: a cell's format, on the Sheet named or on the only one. */
    cellFormatAt(sheetOrAddress: string | CellAddress, address?: CellAddress): CellFormat {
        this.#sheet.alive();
        if (typeof sheetOrAddress !== 'string') {
            this.#sheet.refuseUnnamedSheet();
            return this.#sheet.source.sheet.getCellFormat(sheetOrAddress);
        }
        if (address === undefined) throw new TypeError('A read that names its Sheet names its cell too.');
        return this.#sheet.named(sheetOrAddress).getCellFormat(address);
    }

    /** A formatting key sets its change on every range of the Selection as one step, its toggle's direction the Focus
     * cell's (case 17), widening the columns a number no longer fits where the key widens (ADR-0071). While an edit
     * is open it changes nothing, and the notice says why. */
    onKey(kind: SheetFormatKey): void {
        if (this.#sheet.isEditing) {
            const refusal = new SheetRefusal('editIsOpen', this.#sheet.words.formatKeyWhileEditing);
            this.#sheet.notice.tell(refusal.message);
            this.#sheet.options.onFormatKeyRefused?.(refusal);
            return;
        }
        // Ctrl+1 opens Format Cells and sets nothing itself (ADR-0071, case 22).
        if (kind === 'formatCells') {
            this.#sheet.formatCells.open();
            return;
        }
        this.formatByUser(focus => sheetFormatChangeFor(kind, focus, this.#sheet.source.sheet.culture), widensAsAKeyDoes);
    }

    /** A format set by the user's own gesture, a key or the Sheet Toolbar: on a Protected Sheet nothing is set and the
     * notice says why, where a Consumer's own call is answered by the engine's refusal, thrown (ADR-0650 section 9). */
    formatByUser(changeOf: (focus: CellFormat) => CellFormatChange, widens: (change: CellFormatChange) => boolean): boolean {
        return !this.#sheet.refusals.refusedByProtection() && this.#formatFromFocus(changeOf, widens);
    }

    // The change `changeOf` makes of the Focus cell's format, set on the Selection; false over no Selection, where
    // `changeOf` is not asked.
    #formatFromFocus(changeOf: (focus: CellFormat) => CellFormatChange, widens: (change: CellFormatChange) => boolean): boolean {
        const selection = this.#sheet.selectionNow;
        const focus = selection?.focus;
        if (selection === undefined || focus === undefined) return false;
        const change = changeOf(this.#sheet.source.sheet.getCellFormat(this.#sheet.source.places.address(focus)));
        refuseEmpty(change);
        this.#set(selection, change, widens);
        return true;
    }

    // `change` set on every range of `selection` as one step, widening the columns a number no longer fits where
    // `widens` says the gesture does (ADR-0071, ADR-0100).
    #set(selection: GridSelection, change: CellFormatChange, widens: (change: CellFormatChange) => boolean): void {
        const cells = selection.ranges.map(this.#sheet.rangeOf);
        this.#sheet.operations.perform(SheetEdit.setCellFormat(cells, change), undefined, widens(change) ? cells : undefined);
    }
}
