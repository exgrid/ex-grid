// What a grid is to its parts (ADR-0350). A part of the grid, such as Find or the clipboard, is a class of its own beside
// GridView: it holds what is its own, and asks the grid for the rest here, naming the members it takes. A part never writes
// a field of the grid's: what it brings about in the grid is a call the grid answers.

import type { EditVerdict } from '../cells/edit-intent';
import type { CellPosition, GridExtent } from '../selection/cell';
import type { SelectionRange } from '../selection/range';
import type { Selection } from '../selection/selection';
import type { GridSource, GridSourceState } from '../source/grid-source';
import type { EntryContext } from './column-editor';
import type { FindPlace } from './find-panel';
import type { ResolvedColumn } from './grid-column';
import type { GridTurn, PendingCommit } from './pending-commit';
import type { TakenOptions } from './taken-options';
import type { UserWrite } from './user-writes';

/** What a commit under way says of itself as it is placed (ADR-0380 section 3). */
export type PendingDetails<Row> =
    Pick<PendingCommit<Row>, 'controller' | 'edit' | 'phase' | 'cancelled' | 'underWay' | 'answersCancel' | 'answeredBeforeCancel'>;

/** What the parts of a grid ask of it. */
export interface GridHost<Row> {
    // What stands in it now.

    readonly root: HTMLElement;
    /** Whether the grid was destroyed: an answer that comes after lands on nothing. */
    readonly destroyed: boolean;
    /** The options in force, checked and resolved. */
    readonly options: TakenOptions<Row>;
    readonly source: GridSource<Row>;
    /** The source's state as the grid last took it in. */
    readonly state: GridSourceState<Row>;
    /** The order the grid's own gestures are judged under: the source's Row Sequence Version carried past every change of
     * source, so a gesture taken under one source is never taken as under the next. Never handed to a Consumer, who is
     * handed the source's own, `state.rowSequenceVersion` (ADR-0142). */
    sequence(): number;
    /** How many rows the result holds, those outside the Window included. */
    readonly totalRows: number;
    /** The grid's rows and columns, and its Merged Cells. */
    readonly extent: GridExtent;
    /** The row at a position, where the Window holds it or the source hands it as a Pinned Row, or none. */
    rowAt(row: number): { readonly row: Row } | undefined;
    /** The number the grid's words name a row by (ADR-0731): the Consumer's, else its place in the order, from 1. */
    rowNumberOf(index: number): number;
    /** That number as the words hold it. */
    rowNumbered(index: number): string;

    // The Selection, and what is brought into view.

    readonly selection: Selection;
    /** Drops the Selection where the positions it is written in no longer mean what they meant (ADR-0011): read before a
     * gesture starts from it. */
    reconcileSelection(): void;
    /** Takes a gesture's Selection; whether it changed anything. */
    apply(next: Selection): boolean;
    /** The next pass brings the Focus's cell into view, and the page follows it (ADR-0204). */
    revealAndFollow(focus: CellPosition): void;
    /** The next pass brings a run of columns into view across only, the rows left where they are. */
    revealColumns(first: number, last: number): void;

    // What the grid says and shows.

    /** The words for a label: the Consumer's where it has some, the grid's own otherwise (ADR-0036). */
    labelOf(id: string): string;
    /** A sentence said in the live region: a refusal's, or a held edit's (A11Y-15, A11Y-16). */
    sayRefusal(words: string): void;
    /** Another pass is owed: something it paints from has changed. */
    invalidate(): void;
    /** The values summed may have moved: the next pass clears the Selection Summary and asks again (ADR-0130). */
    askSummaryAgain(): void;
    /** The find panel, while it is the popover that stands. */
    readonly findPlace: FindPlace | undefined;
    /** Stands a find panel as the popover, where none stands. */
    standFindPlace(panel: FindPlace): void;
    /** Closes the popover standing, and gives the keyboard back to the grid where `giveBack` says so (ADR-0039). */
    closePopover(giveBack: boolean): void;
    /** A control in a Chrome slot takes the keyboard (ADR-0390): `owed` where the grid owes it a focus, which it then
     * has wherever the keyboard stands. */
    takeChromeFocus(control: HTMLElement, preventScroll: boolean, owed: boolean): void;
    /** Whether a Framework Adapter still owes the page a slot's contents, drawn a round trip away (ADR-0410 section 5). */
    readonly slotsOwed: boolean;
    /** Answers once every slot's contents stand, or the grid goes. */
    slotsDrawn(): Promise<void>;

    // The Input Order (ADR-0240): what waits behind an answer that is out, and in what turn.

    /** An input was answered (ADR-0220). */
    readonly answer: () => void;
    /** The same for a Chrome slot's contents, which may call back twice for one input: it is counted once. */
    readonly answerInput: () => void;
    /** Takes `step` behind the inputs held so far, where an answer is out; false where none is, and the caller takes it
     * now (ADR-0240 section 3). */
    stepInTurn(step: () => void): boolean;
    /** A step's answer is out (ADR-0451): the inputs made meanwhile wait until it has landed, and an Escape cancels it. */
    pendStep(landed: PromiseLike<void>, stepping: AbortController, cancelled: () => void): void;
    /** A commit's answer is out (ADR-0380 section 3): the inputs made meanwhile wait for it. `answered` takes it, against
     * the rows as they stand then, and says whether the commit landed; its gesture is then taken again where `retake`
     * allows. `failed` takes back what an answer that failed leaves. */
    pend<T>(answer: PromiseLike<T>, pending: PendingDetails<Row>, retake: boolean, answered: (value: T) => boolean, failed?: () => void): void;
    /** Runs work that no input of the grid's made in its place in the Input Order (ADR-0240 section 6). */
    inOrder(handling: (turn: GridTurn) => void | PromiseLike<void>): Promise<void>;

    // What a write goes through, whichever gesture makes it.

    /** The text a cell paints, which a write is told it saw and replaced (ADR-0142). */
    paintedTextAt(at: CellPosition): string;
    /** The text an edit of a cell opens on: the Consumer's where it declares one, as a Sheet's Entry (ADR-0051). */
    openingTextAt(at: CellPosition): string;
    /** What reading an entry needs of the grid, among `choices` where its column declares some (ADR-0850). */
    entryContext(choices: readonly string[] | undefined): EntryContext;
    /** A column's verdict on `text` for `row` (ADR-0034), or none yet: answered with a promise, the commit is pending, and
     * `again` takes it up with the verdict once it comes (ADR-0380). */
    verdictOf(column: ResolvedColumn<Row>, row: Row, text: string, controller: AbortController,
        pending: Pick<PendingCommit<Row>, 'edit' | 'cancelled'>, retake: boolean, again: (verdict: EditVerdict) => boolean): EditVerdict | undefined;
    /** Gives up a fill whose rows are still asked for, and says so: a write raised after it stands (the spine's sixth
     * rule). */
    supersedeFill(): void;
    /** Notes a write of the user's own before the Consumer hears it, so the change it brings counts as seen (ADR-0142, D1). */
    noteUserWrite(targets: readonly SelectionRange[]): UserWrite;
    /** Hears a Consumer's handler: `answered` ends the time to refuse in at once, told whether the handler threw. Where the
     * handler answers with a promise that is handed back, and the caller ends it once it settles (ADR-0380 section 2). */
    heardNow(hear: () => unknown, answered: (failed: boolean) => void): PromiseLike<unknown> | undefined;
    /** Ends the time to refuse an intent in: what the source gathered while the Consumer wrote is put out (D5), and the
     * user's write is taken back where it was refused, cancelled or its handler failed. */
    intentAnswered(intent: { seal(): void; readonly refused: boolean }, written: UserWrite, failed: boolean): void;
    /** Everything `write` writes is one step of the history, where the source has a way to say so (ADR-0790). */
    asOneStep<T>(write: () => T): T;
}
