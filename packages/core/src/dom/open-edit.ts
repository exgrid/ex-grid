// An open edit as the grid holds it (ADR-0010, ADR-0142): where its editor stands, what it opened on and what the user
// saw, and the choices, the calendar or the dialog it is made with.

import type { CalendarMonth } from '../query/iso-days';
import type { IsoDay } from '../query/dates';
import type { CellPosition } from '../selection/cell';
import type { SlottedEditor } from './grid-chrome';
import type { GridSource } from '../source/grid-source';
import type { RowKey } from '../source/row-key';
import type { UserWrite } from './user-writes';
import type { EditHistory, EditState } from './edit-history';
import { gridLabelIds } from '../chrome/command-ids';

/** The choices an edit is made among (ADR-0850): the list, or the answer it waits for. */
export interface EditChoices {
    listed: readonly string[] | undefined;
    readonly asked: Promise<unknown> | undefined;
}

/** The calendar under a date's editor (ADR-0851): whether it stands, the month its buttons turned to, else the month of the
 * day the text reads as, and while a day is being chosen by key, the text the choosing began on. */
export interface EditCalendar {
    open: boolean;
    month: CalendarMonth | undefined;
    choosing: { readonly from: string } | undefined;
    /** The browser's day as the edit opened, marked, and where a Blank's choosing begins. */
    readonly today: IsoDay;
}

/** An edit open in the Cell Editor (ADR-0010, ADR-0142). Its text is the editor's own field: nothing the grid
 * holds writes it back while the user types (the bind trap the C# core names, SRV-7). */
export interface OpenEdit<Row> {
    /** Where the editor stands: the cell it opened on, followed through an order move where a Row Key is in
     * force (ADR-0011's note of 2026-10-07). */
    cell: CellPosition;
    /** Overwrite, Excel's Enter mode, where the arrows commit and move; Caret, where they are the field's; or Point,
     * where they move the pointing outline (ADR-0051). */
    mode: 'overwrite' | 'caret' | 'point';
    /** The editor's box over the cell: the core's own field, or the box a Chrome's cellEditor slot draws its field in
     * (ADR-0390). Another field of the core's own from the moment the text takes its first line break (ADR-0873). */
    element: HTMLElement;
    /** The Chrome's contents, where its cellEditor slot draws the field. */
    readonly slot: SlottedEditor | undefined;
    /** Whether its text stands on lines, in a text area as wide as its cell (ADR-0879). */
    lines: boolean;
    /** Opened by touch: the editing dialog the field stands in, placed against the visual viewport instead of over the
     * cell, with its OK and Cancel, for the whole of the edit (ADR-0045 Q11, ADR-0700 section 9). */
    readonly dialog?: EditDialog | undefined;
    /** The source, the columns and the Row Sequence Version it opened under. */
    readonly source: GridSource<Row>;
    readonly columnNames: readonly string[];
    /** Taken again as it comes back among its own rows from another set's (ADR-0331 §5). */
    sequence: number;
    /** The Row Key of the row it opened on, where one is in force: the third holding ADR-0160 names. */
    readonly key: RowKey | undefined;
    /** What the user saw of the cell (ADR-0142, D1): what it painted as the editor opened, or, once a write
     * of the user's own to it that had not settled then has settled, what it painted at that moment. The
     * intent's seen text. */
    seenText: string;
    /** The user's own writes over its cell, unsettled, when it opened (D1). */
    readonly awaits: Set<UserWrite>;
    /** One of them settled or went as a Window was taken in: the seen text is read again once the editor has
     * followed its row. */
    rebaseOwed: boolean;
    /** The row instance it opened on: what a fill is judged against once the Window no longer holds its row. */
    readonly openedOn: Row;
    /** Whether it was opened in the Formula Bar on a row scrolled out of the Window, which the source names beyond it
     * (ADR-0051's section of 2026-12-25). */
    readonly openedBeyond: boolean;
    /** The sentence a Reject or a refusal holds it with (ADR-0034), shown at it while it stands. */
    error: string | undefined;
    /** Where the text is typed: the Cell Editor over the cell, or the Formula Bar, its second surface (ADR-0051). */
    surface: 'cell' | 'bar';
    /** The committed text it opened on, where it opened on the cell's own text, by F2, a double click or a press into
     * the Formula Bar; none where a typed character opened it, which is never untyped (ADR-0007's note of 2026-10-11). */
    readonly untypedText: string | undefined;
    /** The set of rows it opened among (ADR-0331 §5): while another is shown it is away, open with its editor holding
     * the keyboard unseen, pointing at the rows shown, and its commit landing on `awayRow`. */
    readonly set: number;
    /** The row it opened on as the grid last held it, read from the Window as another set replaced it: what its
     * commit lands on while it is away; none where that Window no longer held the row (ED-21). */
    awayRow: Row | undefined;
    /** Whether it left its own rows under the order it was opened under: without a Row Key, only then does its
     * position name its row again when they come back (ADR-0142, LV-20). */
    leftInOrder: boolean;
    /** What Ctrl+Z and Ctrl+Y undo and redo while it is open, over both its surfaces: the grid's, not the field's
     * (ADR-0380 section 3's note of 2026-11-07). */
    readonly history: EditHistory;
    /** The choices it is made among, where its column declares them (ADR-0850). */
    readonly choices: EditChoices | undefined;
    /** The calendar it is made with, where its column's editor is a date's (ADR-0851). */
    readonly calendar: EditCalendar | undefined;
}

// The editing dialog's elements (ADR-0700 section 9): the frame, the place the field stands in, and where a message
// about the edit is said.
export interface EditDialog {
    readonly frame: HTMLElement;
    readonly field: HTMLElement;
    readonly said: HTMLElement;
    readonly title: HTMLElement;
    // The dialog's name, said again once a stage of choosing a Reference ends.
    readonly name: string;
    readonly actions: HTMLElement;
    // Select cells, where the grid points (ADR-0700 section 12); its buttons, and the stage's.
    readonly point: HTMLButtonElement | undefined;
    readonly ordinary: readonly HTMLElement[];
    readonly staged: readonly HTMLElement[];
    // The stage of choosing a Reference by touch, while it stands.
    stage: ReferenceStage | undefined;
    // Where the double tap that opened the edit was made, in the layout viewport: the edited cell as the user saw it.
    readonly openedFrom: ClientPoint | undefined;
}

// A stage of choosing a Reference by touch (ADR-0045 Q14/Q21, ADR-0700 section 12): the edit as it stood when the stage
// began, which its Cancel puts back, and the field's own `inputmode`, which the stage set aside so that the software
// keyboard goes down while the cells are chosen.
export interface ReferenceStage {
    readonly entry: EditState;
    readonly mode: 'overwrite' | 'caret' | 'point';
    readonly surface: HTMLElement;
    readonly inputMode: string | null;
}

// A point in the layout viewport's coordinates, as a pointer event's clientX and clientY give it.
export interface ClientPoint {
    readonly x: number;
    readonly y: number;
}

// The words each mode of the Cell Editor is said in (ADR-0580): Excel's status bar's Enter, Edit and Point.
export const editorModeLabelIds: Readonly<Record<OpenEdit<unknown>['mode'], string>> = Object.freeze({
    overwrite: gridLabelIds.editorModeEnter,
    caret: gridLabelIds.editorModeEdit,
    point: gridLabelIds.editorModePoint,
});
