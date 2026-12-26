// The copies made from a grid (ADR-0005). A copy is approved or refused whole. One the Window holds is written on the browser's
// own event; one that runs past it, one past `mostCellsAtOnce`, and one a command or a Consumer's later answer makes, by the
// asynchronous route, its rows gathered and its cells written a part at a time while the browser waits (ADR-0980). The copy that
// landed last is outlined for as long as the clipboard holds it (ADR-0170).

import { isA } from './any-window';
import { copyNoticeLabelIds } from '../chrome/copy-words';
import { assembleCopy, assembleCopySteps, checkedCopyAnswer, type CopyFlavours, type GridCopyRequest } from '../clipboard/clipboard-data';
import { mostCellsAtOnce, planCopy, type CopyPlan, type CopyRefusalReason } from '../clipboard/clipboard-rules';
import { inSlices } from '../../../shared/src/in-slices';
import { defined, itemAt } from '../must';
import type { GridSourceState } from '../source/grid-source';
import { sameItems } from '../same-items';
import { ClipboardLedger, type LedgerWrite } from './clipboard-ledger';
import { CopiedRange } from './copied-range';
import { CopyNotice } from './copy-notice';
import { copyValues, gatherRows, windowCovers, windowRowAt } from './grid-copy';
import type { ResolvedColumn } from './grid-column';
import type { GridHost } from './grid-host';

/** What copying asks of the grid. */
export type CopiesHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'handedVersion' | 'invalidate' | 'kept' | 'keyboard' | 'labelOf' | 'live' | 'options' | 'reports' | 'root'
    | 'sequence' | 'settled' | 'source' | 'state'>;

// A copy past the Window as gathered (ADR-0005): its flavours, and the copy to outline once they are written,
// where the browser can say the clipboard changed (ADR-0170).
interface GatheredCopy<Row> {
    readonly flavours: CopyFlavours;
    /** Made once the write lands, so the cells' text is read again off the write's path; none where the copy is
     * not outlined, which still replaces the outline before. */
    readonly outline: () => CopiedRange<Row> | undefined;
}

// A write of the grid's own by the asynchronous route (ADR-0170): what was gathered, once in hand; the write as
// counted in the document's ledger of writes the browser has yet to report, once it is; and whether the write
// has already ended, after which it is never counted.
interface OwnWrite<Row> {
    gathered: GatheredCopy<Row> | undefined;
    counted: LedgerWrite | undefined;
    ended: boolean;
}

// A copy the asynchronous route is making (ADR-0980).
interface CopyUnderWay {
    /** Stops its reads: a newer copy, the user's cancel, or the grid that goes. */
    readonly controller: AbortController;
    readonly cells: number;
    /** Whether the notice shows it, and an Escape cancels it: it has rows to wait for, or more cells than one task writes. */
    readonly shown: boolean;
    /** Whether its flavours are the browser's: it can no longer be called back. */
    handed: boolean;
    /** What it wrote, once the browser has written it, or none where it wrote nothing. Absent until the write has begun. */
    landed: Promise<CopyFlavours | undefined> | undefined;
}

// How much of a copy's work reading its rows is, where the source tells how many have come, and how much of the rest making
// what it is outlined by is. Shares of a bar, and nothing else.
const rowsShare = 0.7;
const outlineShare = 0.25;

/** Writes a grid's copies to the clipboard, and holds the one outlined. */
export class Copies<Row> {
    readonly #grid: CopiesHost<Row>;
    // The copies the asynchronous route is still writing, each holding the Settled Mark (ADR-0220), and the latest of them,
    // whose reads of the source stop when another copy supersedes it, the user cancels it or the grid is destroyed.
    #writes = 0;
    #latest: CopyUnderWay | undefined;
    /** What the screen says of a copy (ADR-0980). */
    readonly notice: CopyNotice;
    // The Copied Range (ADR-0170): the copy outlined.
    #outlined: CopiedRange<Row> | undefined;
    // The ledger every grid of the document counts the writes of its copies in, which says whose write a change of the
    // clipboard reports. None where the browser cannot report a change, and then nothing is outlined.
    #ledger: ClipboardLedger | undefined;

    constructor(grid: CopiesHost<Row>) {
        this.#grid = grid;
        this.notice = new CopyNotice(grid, () => { this.cancel(); }, () => { grid.invalidate(); });
    }

    /** A copy the browser's command asked for. Refused, the clipboard stays as it was: the default copy of a
     * user-select: none root carries nothing, so the event is left alone. Approved, a Selection the Window
     * holds is written on the event itself, which needs no permission; one that runs past it, or holds more cells than
     * one task may write (ADR-0980), starts the asynchronous write now, inside the gesture, and gathers the rows while
     * the browser waits. Each copy supersedes the one before it, so a slow copy still gathering never lands over a newer
     * one. */
    readonly onCopy = (event: ClipboardEvent): void => {
        // Only when the grid itself holds the keyboard, on its root or its Keyboard Field: a control inside the
        // grid, the Cell Editor among them, keeps its own clipboard (ADR-0080).
        if (!this.#grid.keyboard.isOn(event.target)) return;
        this.giveUp();
        // The Selection as the source and the columns stand now, not as the last pass left it (ADR-0011).
        this.#grid.kept.reconcile();
        const decision = planCopy(this.#grid.kept.selection, { cellCap: this.#grid.options.copyCellCap });
        if (decision.refused) {
            this.#refuse(decision.reason);
            return;
        }
        const { plan } = decision;
        const state = this.#grid.state;
        const { columns, copyAnswer, copyAnswerAsync } = this.#grid.options;
        const data = event.clipboardData;
        // Too large for one task, where the page may write the clipboard without the event (ADR-0980); where it may not, as on
        // a page served over plain HTTP, the event writes what is in hand however long that takes.
        const inParts = cellsOf(plan) > mostCellsAtOnce && this.#grid.reports.writesClipboard(this.#grid.root);
        // A Consumer that answers later answers on the asynchronous write, whatever the Window holds (ADR-0152); one that
        // answers at once as well does so for a copy that is not too large for it.
        if (copyAnswerAsync !== undefined && (copyAnswer === undefined || inParts)) {
            this.#writeAnsweredLater(plan, false);
            event.preventDefault();
            return;
        }
        // The Consumer's flavours where it answers copies (ADR-0050, item 9), or nothing where it refused, which it
        // has said.
        const answered = copyAnswer === undefined ? undefined : this.#answered(plan, false);
        if (copyAnswer !== undefined && answered === undefined) return;
        const covered = windowCovers(plan, state);
        if (data !== null && (answered !== undefined || (covered && !inParts))) {
            // Both flavours in one operation: what was on screen in text/plain, and the raw value in
            // text/html, which Excel prefers and reads with its precision and type (ADR-0005).
            const { text, html } = answered === undefined ? assembleCopy(plan, copyValues(columns, windowRowAt(state))) : answered;
            event.preventDefault();
            data.setData('text/plain', text);
            data.setData('text/html', html);
            this.#clearNotice();
            // Set here, the write cannot fail: it is the grid's own, and it has landed (ADR-0170). Outlined where the
            // Window holds every row it copied, and not when made while a write by the asynchronous route is in
            // flight, which it may land on either side of.
            const counted = this.#ledger?.count(this);
            if (counted !== undefined) {
                this.#land(covered && !counted.uncertain ? CopiedRange.of(plan, this.#grid.sequence(), columns, windowRowAt(state), state) : undefined);
            }
            return;
        }
        // Started before the event is taken from the browser: a write that cannot start leaves the clipboard
        // as the default copy leaves it, untouched.
        if (answered === undefined) this.#write(plan, false);
        else this.#writeAnswered(plan, answered);
        event.preventDefault();
    };

    /** The Context Menu's copy and Ctrl+Shift+C (ADR-0005, ADR-0036): neither a menu item's click nor a taken key fires
     * a copy event, so it always takes the asynchronous route, whatever the Selection's size, started inside the
     * gesture that chose it. With headers, the header row counts against the cap and goes into both flavours. */
    command(withHeaders: boolean): void {
        this.giveUp();
        this.#grid.kept.reconcile();
        const decision = planCopy(this.#grid.kept.selection, { cellCap: this.#grid.options.copyCellCap, withHeaders });
        if (decision.refused) {
            this.#refuse(decision.reason);
            return;
        }
        const { copyAnswer, copyAnswerAsync } = this.#grid.options;
        if (copyAnswerAsync !== undefined && (copyAnswer === undefined || cellsOf(decision.plan) > mostCellsAtOnce)) {
            this.#writeAnsweredLater(decision.plan, withHeaders);
            return;
        }
        if (copyAnswer !== undefined) {
            const answer = this.#answered(decision.plan, withHeaders);
            if (answer !== undefined) this.#writeAnswered(decision.plan, answer);
            return;
        }
        this.#write(decision.plan, withHeaders);
    }

    /** The user cancels the copy under way, by an Escape or by the notice's button: nothing is written, and that is said.
     * One whose flavours the browser already has is past calling back, and says so itself as it lands. */
    cancel(): void {
        const copy = this.#latest;
        if (copy === undefined || copy.handed) return;
        this.#latest = undefined;
        copy.controller.abort();
        const words = this.#grid.labelOf(copyNoticeLabelIds.cancelled);
        this.notice.say(words, false);
        this.#grid.live.sayRefusal(words);
        this.#grid.invalidate();
    }

    /** What an Escape answers here ahead of the outline (ADR-0980): it cancels the copy the notice shows, or takes away what
     * the notice says of one that has ended, and does nothing else. An Escape meant for a copy that landed as it was pressed
     * thus closes nothing behind the notice. Whether there was either. */
    answerEscape(): boolean {
        if (this.#latest?.shown === true) {
            this.cancel();
            return true;
        }
        if (this.notice.standing === undefined) return false;
        this.#clearNotice();
        return true;
    }

    // A copy of its own needs nothing said, or the user is done reading: what the notice said goes.
    #clearNotice(): void {
        if (this.notice.standing === undefined) return;
        this.notice.hide();
        this.#grid.invalidate();
    }

    /** Whether the grid is busy with a copy the notice shows: the root says so (ADR-0980). */
    get underWay(): boolean {
        return this.#latest?.shown === true;
    }

    /** Whether an Escape would be answered here: it leaves nothing then (ADR-0230). */
    get takesEscape(): boolean {
        return this.underWay || this.notice.standing !== undefined || this.#outlined !== undefined;
    }

    /** What the copy still being written comes to, for a paste made meanwhile, which would find on the clipboard what was there
     * before it (ADR-0980): its flavours once the clipboard holds them, or none where it lands nothing. `undefined` with no
     * copy being written. */
    get landing(): Promise<CopyFlavours | undefined> | undefined {
        return this.#latest?.landed;
    }

    // A refused copy, said aloud and on the screen (ADR-0203, ADR-0980).
    #refuse(reason: CopyRefusalReason): void {
        this.#say(this.#grid.live.refuse({ kind: 'copy', reason }), true);
    }

    // What became of a copy, on the screen until the user's next input. The root says that an Escape takes it away, which it
    // is painted for where nothing stood.
    #say(sentence: string, refused: boolean): void {
        const stood = this.notice.standing;
        this.notice.say(sentence, refused);
        if (this.notice.standing !== stood) this.#grid.invalidate();
    }

    // The Consumer's answer to an approved copy (ADR-0050, item 9), or nothing where it refused, which is said in its
    // own sentence.
    #answered(plan: CopyPlan, withHeaders: boolean): { readonly text: string; readonly html: string } | undefined {
        return this.#takenAnswer(defined(this.#grid.options.copyAnswer, 'the copy answer')({ plan, withHeaders, rowSequenceVersion: this.#grid.handedVersion() }));
    }

    // A Consumer's answer, checked: its flavours, or nothing where it refused, which is said in its own sentence.
    #takenAnswer(given: unknown): CopyFlavours | undefined {
        const answer = checkedCopyAnswer(given);
        if (answer.kind === 'write') return answer;
        this.#grid.live.sayRefusal(answer.sentence);
        this.#say(answer.sentence, true);
        this.#grid.options.onRefused?.({ kind: 'copy', reason: 'refusedByConsumer' });
        return undefined;
    }

    // The Consumer's flavours written where no copy event carries them: the menu's copy, or a copy event without
    // its data. Held as a gathered copy is: handed over a microtask later, when a newer copy has superseded it,
    // nothing is written, and its outline, where the Window holds every row it copied, lands with its write
    // (ADR-0170).
    #writeAnswered(plan: CopyPlan, answered: CopyFlavours): void {
        const state = this.#grid.state;
        const columns = this.#grid.options.columns;
        const version = this.#grid.sequence();
        const outlined = windowCovers(plan, state);
        this.#writeGathered(plan, false, signal => Promise.resolve().then(() => (signal.aborted ? undefined : {
            flavours: answered, outline: () => (outlined ? CopiedRange.of(plan, version, columns, windowRowAt(state), state) : undefined),
        })));
    }

    // The Consumer's later answer to an approved copy (ADR-0152), written as it comes, held as a gathered copy is: one a
    // newer copy superseded, or one answered after the grid was destroyed, writes nothing and says nothing. Its outline is
    // taken as the copy is asked, as the rows in hand stand then, and lands with its write (ADR-0170).
    #writeAnsweredLater(plan: CopyPlan, withHeaders: boolean): void {
        const answerAsync = defined(this.#grid.options.copyAnswerAsync, 'the asynchronous copy answer');
        const request: GridCopyRequest = { plan, withHeaders, rowSequenceVersion: this.#grid.handedVersion() };
        const state = this.#grid.state;
        const columns = this.#grid.options.columns;
        const version = this.#grid.sequence();
        const outlined = windowCovers(plan, state);
        this.#writeGathered(plan, !outlined || cellsOf(plan) > mostCellsAtOnce, async (signal, tell) => {
            let given: unknown;
            try {
                given = await answerAsync(request, signal, share => { tell(checkedShare(share)); });
            // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort, or one given up by whoever answers, writes nothing; any other failure is said and rethrown
            } catch (error) {
                if (signal.aborted || this.#grid.destroyed) return undefined;
                // Given up by whoever answers, who says why itself (ADR-0240 section 11): nothing is written.
                if (isA(error, 'DOMException') && error.name === 'AbortError') return undefined;
                // Said, and the failure itself left to surface, as a gather's is: the refusal is the user's, the error
                // the Consumer's.
                this.#refuse('rowsUnavailable');
                throw error;
            }
            if (signal.aborted || this.#grid.destroyed) return undefined;
            const flavours = this.#takenAnswer(given);
            if (flavours === undefined) return undefined;
            if (!outlined || this.#ledger === undefined) return { flavours, outline: () => undefined };
            if (cellsOf(plan) <= mostCellsAtOnce) return { flavours, outline: () => CopiedRange.of(plan, version, columns, windowRowAt(state), state) };
            const outline = await inSlices(CopiedRange.making(plan, version, columns, windowRowAt(state), state), signal, undefined, () => this.#grid.reports.nextTask());
            return { flavours, outline: () => outline };
        });
    }

    // The asynchronous write of a copy (ADR-0005): the rows gathered while the browser waits.
    #write(plan: CopyPlan, withHeaders: boolean): void {
        const state = this.#grid.state;
        const { columns } = this.#grid.options;
        const version = this.#grid.sequence();
        this.#writeGathered(plan, !windowCovers(plan, state) || cellsOf(plan) > mostCellsAtOnce,
            (signal, tell) => this.#gather(plan, state, columns, version, withHeaders, signal, tell));
    }

    // A copy written as `gather` hands it over, held as the one a newer copy supersedes. `shown`, the screen says that it is
    // under way, how far it has come and what became of it (ADR-0980); otherwise it is over before anyone could read that.
    #writeGathered(plan: CopyPlan, shown: boolean, gather: (signal: AbortSignal, tell: (share: number) => void) => Promise<GatheredCopy<Row> | undefined>): void {
        const { reports, root } = this.#grid;
        if (!reports.writesClipboard(root)) {
            this.#refuse('clipboardUnavailable');
            return;
        }
        const controller = new AbortController();
        // Counted as the grid's own write the moment it is in hand, before the browser writes it, so the change
        // it causes finds it counted (ADR-0170).
        const own: OwnWrite<Row> = { gathered: undefined, counted: undefined, ended: false };
        const copy: CopyUnderWay = { controller, cells: cellsOf(plan), shown, handed: false, landed: undefined };
        const tell = (share: number): void => {
            if (shown && this.#latest === copy) this.#showProgress(share);
        };
        const flavours = gather(controller.signal, tell).then(gathered => {
            if (gathered === undefined) return undefined;
            copy.handed = true;
            own.gathered = gathered;
            if (!own.ended) own.counted = this.#ledger?.count(this, true);
            return gathered.flavours;
        });
        let written: Promise<boolean>;
        try {
            written = reports.writeClipboard(root, flavours);
        } catch (error) {
            controller.abort();
            throw error;
        }
        // oxlint-disable-next-line ex-grid/no-catch -- a write that failed lands nothing, which is what a paste waiting for it asks; the failure itself is said and rethrown below
        copy.landed = written.then(wrote => (wrote ? flavours : undefined), () => undefined);
        this.#latest = copy;
        if (shown) {
            this.#showProgress(undefined);
            this.#grid.live.sayOver(this.#grid.labelOf(copyNoticeLabelIds.started));
            this.#grid.invalidate();
        } else {
            this.#clearNotice();
        }
        this.#holdWhileWriting(written, copy, own);
    }

    // How far the copy under way has come: a share of it from 0 to 1, or none where nobody can say. It is never said to be
    // done before the clipboard holds it.
    #showProgress(share: number | undefined): void {
        const percent = share === undefined ? undefined : Math.min(99, Math.floor(share * 100));
        this.notice.progress({
            words: percent === undefined ? this.#grid.labelOf(copyNoticeLabelIds.underWay)
                : this.#grid.labelOf(copyNoticeLabelIds.progress).replaceAll('{percent}', String(percent)),
            percent, cancel: this.#grid.labelOf(copyNoticeLabelIds.cancel),
        });
    }

    // A copy's write landed (ADR-0170): its outline replaces the one before, or none does. The pass checks it
    // as it checks every outline: the order or the columns moved since it was made drop it, as does a copied
    // cell the Window holds that reads otherwise.
    #land(copied: CopiedRange<Row> | undefined): void {
        this.#outlined = copied;
        this.#grid.invalidate();
    }

    /** Hears of the clipboard's changes where the browser reports them, and counts this grid's writes from then on. What it
     * answers stops that. */
    watch(): () => void {
        const stop = this.#grid.reports.observeClipboard(this.#grid.root, this.#onClipboardChange);
        if (stop === undefined) return () => undefined;
        const ledger = ClipboardLedger.of(this.#grid.root.ownerDocument);
        ledger.join(this);
        this.#ledger = ledger;
        return () => {
            stop();
            ledger.leave(this);
        };
    }

    /** The copy outlined, or none. */
    get outline(): CopiedRange<Row> | undefined {
        return this.#outlined;
    }

    dropOutline(): void {
        this.#outlined = undefined;
    }

    /** As the grid takes in rows and columns: the Copied Range is written in the Selection's coordinates and dropped on the
     * same triggers. It also goes when a copied cell the Window holds comes to read otherwise (ADR-0170). */
    reviewOutline(): void {
        const copied = this.#outlined;
        if (copied === undefined) return;
        const { window, windowStart } = this.#grid.state;
        if (copied.version !== this.#grid.sequence() || !sameItems(copied.columnNames, this.#grid.kept.columnNames)
            || !copied.holds(this.#grid.options.columns, window, windowStart)) {
            this.#outlined = undefined;
        }
    }

    /** Whether the asynchronous route is still writing a copy, which the grid is not settled without (ADR-0220). */
    get writing(): boolean {
        return this.#writes > 0;
    }

    /** The latest copy's reads stop: another copy supersedes it, or the grid goes. The notice is the newer copy's to write. */
    giveUp(): void {
        const copy = this.#latest;
        if (copy === undefined) return;
        copy.controller.abort();
        this.#latest = undefined;
        if (copy.shown && !this.#grid.destroyed) this.#grid.invalidate();
    }

    /** The grid goes, with the copy under way and what the notice says. */
    dispose(): void {
        this.giveUp();
        this.notice.hide();
    }

    // The clipboard changed. A change this grid's own copy made keeps the outline, and so does one made before
    // a write of this grid's that the browser has yet to report: what the clipboard holds is about to be this
    // grid's. Any other — another application's, another grid's later copy, a text field's, or this grid's own
    // that may have landed on either side of another — means the clipboard may no longer hold what the outline
    // marks (ADR-0170).
    readonly #onClipboardChange = (change: object): void => {
        const ledger = defined(this.#ledger, 'the ledger of a clipboard whose changes are heard');
        const by = ledger.hear(change);
        if ((by?.owner === this && !by.uncertain) || ledger.awaits(this)) return;
        if (this.#outlined === undefined) return;
        this.#outlined = undefined;
        this.#grid.invalidate();
    };

    // The flavours of a copy past the Window, or nothing. Rows that could not all be had, or that the order
    // or the columns moved under while they were gathered, refuse the copy by name: neither the fraction in
    // hand nor rows of two orders is ever written (ADR-0005, ADR-0011). A copy superseded or a grid
    // destroyed writes nothing and says nothing.
    async #gather(plan: CopyPlan, state: GridSourceState<Row>, columns: readonly ResolvedColumn<Row>[], version: number,
        withHeaders: boolean, signal: AbortSignal, tell: (share: number) => void): Promise<GatheredCopy<Row> | undefined> {
        try {
            // Rows a source tells the coming of take most of the bar; rows that come all at once are waited for without one.
            let read = 0;
            const rowAt = await gatherRows(plan, state, columns, this.#grid.source, signal, () => this.#grid.sequence() !== version || this.#grid.options.columns !== columns,
                share => { read = rowsShare; tell(rowsShare * share); });
            signal.throwIfAborted();
            if (rowAt === undefined) {
                this.#refuse('rowsUnavailable');
                return undefined;
            }
            const values = copyValues(columns, rowAt);
            const named = withHeaders ? { ...values, headerAt: (column: number) => itemAt(columns, column).header } : values;
            const from = windowCovers(plan, state) ? state : undefined;
            const making = (): Generator<number, CopiedRange<Row>> => CopiedRange.making(plan, version, columns, rowAt, from);
            // One task writes a copy no larger than that; the text a copy is outlined by is read again as it lands.
            if (cellsOf(plan) <= mostCellsAtOnce) return { flavours: assembleCopy(plan, named), outline: () => CopiedRange.of(plan, version, columns, rowAt, from) };
            const outlined = this.#ledger !== undefined;
            const written = outlined ? 1 - outlineShare : 1;
            const turn = (): Promise<void> => this.#grid.reports.nextTask();
            const flavours = await inSlices(assembleCopySteps(plan, named), signal, cells => { tell(read + ((1 - read) * written * (cells / cellsOf(plan)))); }, turn);
            const outline = outlined
                ? await inSlices(making(), signal, cells => { tell(read + ((1 - read) * (written + (outlineShare * (cells / cellsOf(plan)))))); }, turn) : undefined;
            return { flavours, outline: () => outline };
        // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort is expected and writes nothing; any other failure is rethrown
        } catch (error) {
            if (signal.aborted) return undefined;
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#refuse('rowsUnavailable');
            throw error;
        }
    }

    // The asynchronous write (ADR-0005) holds the Settled Mark until it has written or refused (ADR-0220). A
    // write the browser would not make is a refusal of its own: a user told nothing would paste the old
    // clipboard believing it the copy. A write that lands is outlined (ADR-0170), and one that fails gives
    // back its count of the grid's own writes.
    #holdWhileWriting(written: Promise<boolean>, copy: CopyUnderWay, own: OwnWrite<Row>): void {
        this.#writes += 1;
        this.#grid.settled.show(false);
        // Whether it was still the copy the screen speaks of as it ended.
        const done = (): boolean => {
            this.#writes -= 1;
            const latest = this.#latest === copy;
            if (latest) this.#latest = undefined;
            if (this.#grid.destroyed) return false;
            if (latest && copy.shown) this.#grid.invalidate();
            this.#grid.settled.look();
            return latest;
        };
        const landed = (wrote: boolean): void => {
            own.ended = true;
            const { gathered, counted } = own;
            const ledger = this.#ledger;
            if (ledger !== undefined && counted !== undefined) {
                if (wrote) ledger.landed(counted);
                else ledger.withdraw(counted);
            }
            // Landed before the Settled Mark is looked at, so the mark never shows the write without its outline.
            // A newer copy superseded this one, and yet its write landed after it: the clipboard holds this
            // one, which the newer outline would misname, so none stands (ADR-0170). Nor does one for a write that
            // may have landed on either side of another.
            if (wrote && gathered !== undefined && ledger !== undefined && !this.#grid.destroyed) {
                this.#land(copy.controller.signal.aborted || counted?.uncertain === true ? undefined : gathered.outline());
            }
            if (!done() || !copy.shown) return;
            // One that wrote nothing was refused, which the notice says already, or was given up by whoever answers.
            if (wrote) this.#sayLanded(copy.cells);
            else if (this.notice.standing === 'progress') this.#clearNotice();
        };
        // oxlint-disable-next-line ex-grid/no-catch -- every rejection is said: a refused write as a refusal, anything else rethrown
        written.then(landed, (error: unknown) => {
            own.ended = true;
            // A failed write causes no change; a change from elsewhere may have taken its count already.
            if (own.counted !== undefined) this.#ledger?.withdraw(own.counted);
            const latest = done();
            if (this.#grid.destroyed || copy.controller.signal.aborted) return;
            // By name, not by class: the error is the grid's window's, which need not be this realm's.
            const refused = typeof error === 'object' && error !== null && Reflect.get(error, 'name') === 'NotAllowedError';
            // A copy that failed as it was made has said so; one the browser failed to write has not.
            if (refused || (own.gathered !== undefined && latest)) this.#refuse('clipboardUnavailable');
            if (!refused) throw error;
        });
    }

    // The clipboard holds the copy: how many cells it carries, on the screen until the user's next input, and aloud.
    #sayLanded(cells: number): void {
        const words = cells === 1 ? this.#grid.labelOf(copyNoticeLabelIds.landedOne)
            : this.#grid.labelOf(copyNoticeLabelIds.landed).replaceAll('{count}', this.#grid.options.culture.grouped(BigInt(cells)));
        this.notice.say(words, false);
        this.#grid.live.sayOver(words);
    }
}

/** How many cells an approved copy carries, a header row apart. */
function cellsOf({ totalRows, totalColumns }: CopyPlan): number {
    return totalRows * totalColumns;
}

/** What a Consumer that answers a copy later says of how much of it is done, checked: a share from 0 to 1. */
function checkedShare(share: unknown): number {
    if (typeof share !== 'number' || Number.isNaN(share) || share < 0 || share > 1) {
        throw new RangeError(`copyAnswerAsync tells how much of a copy is done as a share from 0 to 1, and told ${String(share)} (ADR-0980).`);
    }
    return share;
}
