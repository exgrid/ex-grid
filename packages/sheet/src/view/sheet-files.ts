// Files opened and saved in the Sheet's order (ADR-0330 section 10, ADR-0240 section 6). The Consumer chooses the file
// and delivers the written one (ADR-0330 section 2): the Sheet references no file format, and takes a Workbook Document
// still being read, or lends the Workbook to a writer, each at its own place in the order. It says that a file opens,
// and refuses one while an edit is open.

import { WorkbookDocument, type Workbook } from '@ex-grid/sheet-engine';
import { messageOf } from '../must';
import type { SheetHost } from './sheet-host';

/** What the opening and the saving of files ask of the Sheet. */
export type SheetFilesHost = Pick<SheetHost,
    'alive' | 'destroyed' | 'documents' | 'grid' | 'notice' | 'refusals' | 'replaceWorkbook' | 'words' | 'workbook'>;

// Whether `error` is the reason an aborted signal rejects with: the work ended cancelled (ADR-0240 section 12).
function cancelledBy(signal: AbortSignal, error: unknown): boolean {
    return signal.aborted && error === signal.reason;
}

/** Opens a file into the Sheet, and lends the Workbook to a save, each in its turn. */
export class SheetFiles {
    readonly #sheet: SheetFilesHost;

    constructor(sheet: SheetFilesHost) {
        this.#sheet = sheet;
    }

    /** Async, so a Sheet destroyed is a rejection, as every refusal of an opening is. */
    async open(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>): Promise<boolean> {
        this.#sheet.alive();
        const grid = this.#sheet.grid;
        if (grid === undefined) throw new Error('This Sheet was destroyed.');
        return await this.openIn(read, (opening, tooLate) => grid.cancellableInOrder(opening, tooLate));
    }

    /** Opens in the place `place` puts the opening: the Sheet's order, or a turn under way (ADR-0240 section 6). */
    async openIn(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>,
        place: (opening: (signal: AbortSignal) => Promise<void>, tooLate: (landed: boolean) => void) => Promise<boolean>): Promise<boolean> {
        if (typeof read !== 'function') throw new TypeError('open takes the read as a function of an AbortSignal (ADR-0330 §10).');
        // What a handler of the Consumer's throws once the file has landed is that handler's, held until the opening has
        // ended as landed: it never reads as a cancel, nor as a failure of the opening.
        let afterLanding: { readonly error: unknown } | undefined;
        const opening = async (signal: AbortSignal): Promise<void> => {
            await this.#opening(read, signal);
            try {
                this.#sheet.documents.raise();
            // oxlint-disable-next-line ex-grid/no-catch -- held, and rethrown once the opening has ended as landed
            } catch (error) {
                afterLanding = { error };
            }
        };
        const landed = await place(opening, this.#openingCameTooLate);
        if (afterLanding !== undefined) throw afterLanding.error;
        return landed;
    }

    // An Escape that came too late, said in its own turn.
    readonly #openingCameTooLate = (landed: boolean): void => {
        if (this.#sheet.destroyed) return;
        this.#sheet.notice.tell(landed ? this.#sheet.words.openingAlreadyLanded : this.#sheet.words.openingNothingToCancel, { outlivesMove: true });
    };

    // The opening, in its turn: refused while an edit is open; else said, read, and landed, or left as it was and thrown.
    async #opening(read: (signal: AbortSignal) => PromiseLike<WorkbookDocument>, signal: AbortSignal): Promise<void> {
        // The grid runs it, so the Sheet still stands here. An Escape that came while the opening waited for its turn has cancelled it already: it ends cancelled, whatever
        // its turn finds.
        if (signal.aborted) {
            this.#sheet.notice.tell(this.#sheet.words.openingCancelled, { outlivesMove: true });
            throw signal.reason;
        }
        this.#sheet.refusals.refuseFileWhileEditing(this.#sheet.words.openWhileEditing);
        this.#sheet.notice.tell(this.#sheet.words.opening, { outlivesMove: true });
        let document: unknown;
        try {
            document = await read(signal);
            if (!(document instanceof WorkbookDocument)) throw new TypeError('The read answered no Workbook Document (ADR-0330 §10).');
            // The point past which an Escape finds the file opened.
            signal.throwIfAborted();
        } catch (error) {
            if (!this.#sheet.destroyed) {
                this.#sheet.notice.tell(cancelledBy(signal, error) ? this.#sheet.words.openingCancelled : this.#sheet.words.openingRefused(messageOf(error)), { outlivesMove: true });
            }
            throw error;
        }
        // The Sheet still stands here: destroying it destroys the grid, which aborts the signal looked at above.
        let opened: Workbook;
        try {
            // Read before anything is replaced: a document the engine refuses leaves the Workbook as it was.
            opened = this.#sheet.documents.openRead(document);
        } catch (error) {
            this.#sheet.notice.tell(this.#sheet.words.openingRefused(messageOf(error)), { outlivesMove: true });
            throw error;
        }
        // The inputs held behind the opening are taken after it, on the Workbook opened.
        this.#sheet.replaceWorkbook(opened, true);
        this.#sheet.notice.tell(this.#sheet.words.opened, { outlivesMove: true });
    }

    /** Async, so a Sheet destroyed is a rejection, as every refusal of a save is. */
    async save(write: (workbook: Workbook) => void | PromiseLike<void>): Promise<void> {
        this.#sheet.alive();
        const grid = this.#sheet.grid;
        if (grid === undefined) throw new Error('This Sheet was destroyed.');
        await this.saveIn(write, saving => grid.inOrder(saving));
    }

    /** Saves in the place `place` puts the save: the Sheet's order, or a turn under way (ADR-0240 section 6). */
    async saveIn(write: (workbook: Workbook) => void | PromiseLike<void>, place: (saving: () => void) => Promise<void>): Promise<void> {
        if (typeof write !== 'function') throw new TypeError('save takes the write as a function of the Workbook (ADR-0330 §10).');
        const written: { writing?: PromiseLike<void> } = {};
        await place(() => {
            this.#sheet.refusals.refuseFileWhileEditing(this.#sheet.words.saveWhileEditing);
            written.writing = Promise.resolve(write(this.#sheet.workbook));
        });
        // A save whose turn never came — the Sheet destroyed while inputs before it were held — wrote nothing, and says so.
        if (written.writing === undefined) throw new Error('This Sheet was destroyed before the save\'s turn: nothing was written.');
        await written.writing;
    }
}
