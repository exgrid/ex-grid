// What a grid says to an assistive technology, in its one live region (ADR-0033, ADR-0203): the Selection, described once it
// has stood still; what was refused; what an undo did; and the mode F2 put an edit in. One sentence stands at a time, and
// what is said of a gesture goes over a description still owed.

import { columnPlaceholder, copyRefusalLabelIds, pasteRefusalLabelIds, rowPlaceholder, shapeMismatchMaySpillLabelId } from '../chrome/refusal-words';
import { itemAt } from '../must';
import { sameRanges, type SelectionRange } from '../selection/range';
import type { Selection } from '../selection/selection';
import { settleDelayMs } from './browser-reports';
import { headerOf } from './grid-column';
import type { GridHost } from './grid-host';
import type { WordedRefusal } from './grid-refusal';
import { editorModeLabelIds } from './open-edit';

/** What the live region asks of the grid. */
export type LiveRegionHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'editor' | 'kept' | 'labelOf' | 'options' | 'reports' | 'root' | 'rowHeadings' | 'settled'>;

/** What the grid says, and what it still owes saying. */
export class LiveRegion<Row> {
    readonly element: HTMLElement;
    readonly #grid: LiveRegionHost<Row>;
    // The ranges last described, or said over.
    #described: readonly SelectionRange[] = [];
    // Whether what it says describes the Selection.
    #saysSelection = false;
    // Whether what it says is the mode of an edit F2 switched (ADR-0580), which goes with the edit.
    #saysMode = false;
    // Whether a refusal was said while this edit stood (ADR-0580).
    #refusedInEdit = false;
    #cancelOwed: (() => void) | undefined;

    constructor(grid: LiveRegionHost<Row>) {
        this.#grid = grid;
        this.element = grid.root.ownerDocument.createElement('div');
        this.element.className = 'ex-announce';
        this.element.setAttribute('role', 'status');
    }

    /** Whether a sentence is still owed, which the grid is not settled without (ADR-0220). */
    get owes(): boolean {
        return this.#cancelOwed !== undefined;
    }

    /** Nothing owed is said any more: another sentence takes its place, or the grid goes. */
    dropOwed(): void {
        this.#cancelOwed?.();
        this.#cancelOwed = undefined;
    }

    /** The Selection a pass painted is described only when its ranges moved: a Focus move announces nothing,
     * aria-activedescendant moved with it. A 1×1 or empty Selection is not described, and a sentence describing the one it
     * replaced is emptied, silently (A11Y-10). The rest is said once the Selection has stood still for the settle delay. */
    follow(selection: Selection): void {
        const { ranges } = selection;
        if (sameRanges(ranges, this.#described)) return;
        this.dropOwed();
        if (ranges.length === 0 || selection.isOneCell) {
            this.#described = ranges;
            if (this.#saysSelection) this.say('');
            return;
        }
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a Selection made after it is said after it
        this.#cancelOwed = this.#grid.reports.clock.setTimer(this.#stoodStill, settleDelayMs);
    }

    readonly #stoodStill = (): void => {
        this.#cancelOwed = undefined;
        if (this.#grid.destroyed) return;
        const { selection } = this.#grid.kept;
        if (!sameRanges(selection.ranges, this.#described)) {
            this.#described = selection.ranges;
            this.say(this.#describe(selection));
            this.#saysSelection = true;
        }
        this.#grid.settled.look();
    };

    // The extent in one sentence, naming the corners by index (ADR-0033), as the C# core words it.
    #describe(selection: Selection): string {
        const { ranges } = selection;
        if (ranges.length === 0) return '';
        if (ranges.length > 1) return `${selection.cellCount} cells in ${ranges.length} ranges selected`;
        const range = itemAt(ranges, 0);
        const { columns } = this.#grid.options;
        const left = itemAt(columns, range.leftColumn).header;
        const right = itemAt(columns, range.leftColumn + range.columnCount - 1).header;
        return `${range.rowCount} rows by ${range.columnCount} columns selected, `
            + `${left} ${range.topRow + 1} to ${right} ${range.topRow + range.rowCount}`;
    }

    say(sentence: string): void {
        this.#saysSelection = false;
        this.#saysMode = false;
        this.element.textContent = sentence;
    }

    /** Says a sentence over a description of the Selection still owed, and says it again where it is the one last said: it is
     * emptied first and said in the next frame, since the same text written again is no change (A11Y-16). */
    sayOver(words: string): void {
        this.#described = this.#grid.kept.selection.ranges;
        this.dropOwed();
        if (words !== '' && this.element.textContent === words) {
            this.say('');
            this.#grid.settled.show(false);
            this.#cancelOwed = this.#grid.reports.nextFrame(this.#grid.root, () => {
                this.#cancelOwed = undefined;
                if (this.#grid.destroyed) return;
                this.say(words);
                this.#grid.settled.look();
            });
            return;
        }
        if (words !== '') this.say(words);
        // A Selection's sentence that was owed is owed no longer, and no pass follows a refusal to look again: left
        // unread, the Settled Mark stayed off until something else repainted (ADR-0220).
        this.#grid.settled.look();
    }

    /** A sentence a refusal or a held edit says (A11Y-15, A11Y-16). The Consumer's empty words silence it (ADR-0203): the
     * Consumer owns saying it, so what the grid still owed saying stands down too. */
    sayRefusal(words: string): void {
        if (words !== '' && this.#grid.editor.open !== undefined) this.#refusedInEdit = true;
        this.sayOver(words);
    }

    /** A refused copy or write is said and raised by name (ADR-0005, ADR-0203). `column`, for a paste refused over a column
     * that is not Editable, is the column its words name; with `row`, the cell of one refused because its row answers no
     * (ADR-0520). Answers the words, for a refusal the screen says too (ADR-0980). */
    refuse(refusal: WordedRefusal, column?: number, row?: number): string {
        const words = this.#wordsFor(refusal, column, row);
        this.sayRefusal(words);
        this.#grid.options.onRefused?.(refusal);
        return words;
    }

    // The words a refusal is said in (ADR-0203): the Consumer's through `commandLabel` by the reason's id, else the
    // built-in English. A shape mismatch where a paste may spill offers a single cell too, and a column that is not
    // Editable is named by its header, or by its name where the header is blank. A cell that is not Editable is named by
    // that and its row's number, counted from 1 in the order shown, as a refused Replace names a cell (ADR-0520).
    #wordsFor(refusal: WordedRefusal, column: number | undefined, row?: number): string {
        const spills = refusal.kind === 'paste' && refusal.reason === 'shapeMismatch' && this.#grid.options.pasteMaySpill;
        const id = refusal.kind === 'copy' ? copyRefusalLabelIds[refusal.reason] : spills ? shapeMismatchMaySpillLabelId : pasteRefusalLabelIds[refusal.reason];
        const words = this.#grid.labelOf(id);
        const numbered = row === undefined ? words : words.replaceAll(rowPlaceholder, this.#grid.rowHeadings.numbered(row));
        if (column === undefined || !numbered.includes(columnPlaceholder)) return numbered;
        const refused = headerOf(itemAt(this.#grid.options.columns, column));
        // As text, never as a replacement pattern: a header may hold `$&`.
        return numbered.replaceAll(columnPlaceholder, () => refused);
    }

    /** An edit opens, and no refusal has been said while it stands. */
    editOpened(): void {
        this.#refusedInEdit = false;
    }

    /** The mode F2 put the edit in, which nothing on screen but the field's look says (ADR-0580): said once per press, unless a
     * refusal was said while the edit stood, which is what the user must hear; the field's description says the mode anyway. */
    sayMode(mode: keyof typeof editorModeLabelIds): void {
        if (this.#refusedInEdit) return;
        this.say(this.#grid.labelOf(editorModeLabelIds[mode]));
        this.#saysMode = true;
    }

    /** A mode named for an editor that is gone is no longer true: emptied, silently (ADR-0580, as A11Y-10's range). */
    editEnded(): void {
        if (this.#saysMode) this.say('');
    }
}
