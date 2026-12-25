// The copies made from a grid (ADR-0005). A copy is approved or refused whole. One the Window holds is written on the browser's
// own event; one that runs past it, and one a command or a Consumer's later answer makes, by the asynchronous route, its rows
// gathered while the browser waits. The copy that landed last is outlined for as long as the clipboard holds it (ADR-0170).

import { isA } from './any-window';
import { assembleCopy, checkedCopyAnswer, type CopyFlavours, type GridCopyRequest } from '../clipboard/clipboard-data';
import { planCopy, type CopyPlan } from '../clipboard/clipboard-rules';
import { defined, itemAt } from '../must';
import type { GridSourceState } from '../source/grid-source';
import { sameItems } from '../same-items';
import { ClipboardLedger, type LedgerWrite } from './clipboard-ledger';
import { CopiedRange } from './copied-range';
import { copyValues, gatherRows, windowCovers, windowRowAt } from './grid-copy';
import type { ResolvedColumn } from './grid-column';
import type { GridHost } from './grid-host';

/** What copying asks of the grid. */
export type CopiesHost<Row> = Pick<GridHost<Row>,
    'columnNames' | 'destroyed' | 'handedVersion' | 'invalidate' | 'live' | 'lookSettled' | 'onGridKeyboard' | 'options'
    | 'reconcileSelection' | 'reports' | 'root' | 'selection' | 'sequence' | 'showSettled' | 'source' | 'state'>;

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

/** Writes a grid's copies to the clipboard, and holds the one outlined. */
export class Copies<Row> {
    readonly #grid: CopiesHost<Row>;
    // The copies the asynchronous route is still writing, each holding the Settled Mark (ADR-0220), and what
    // stops the latest one's reads of the source when another copy supersedes it or the grid is destroyed.
    #writes = 0;
    #latest: AbortController | undefined;
    // The Copied Range (ADR-0170): the copy outlined.
    #outlined: CopiedRange<Row> | undefined;
    // The ledger every grid of the document counts the writes of its copies in, which says whose write a change of the
    // clipboard reports. None where the browser cannot report a change, and then nothing is outlined.
    #ledger: ClipboardLedger | undefined;

    constructor(grid: CopiesHost<Row>) {
        this.#grid = grid;
    }

    // A copy the browser's command asked for. Refused, the clipboard stays as it was: the default copy of a
    // user-select: none root carries nothing, so the event is left alone. Approved, a Selection the Window
    // holds is written on the event itself, which needs no permission; one that runs past it starts the
    // asynchronous write now, inside the gesture, and gathers the rows while the browser waits. Each copy
    // supersedes the one before it, so a slow copy still gathering never lands over a newer one.
    readonly onCopy = (event: ClipboardEvent): void => {
        // Only when the grid itself holds the keyboard, on its root or its Keyboard Field: a control inside the
        // grid, the Cell Editor among them, keeps its own clipboard (ADR-0080).
        if (!this.#grid.onGridKeyboard(event.target)) return;
        this.giveUp();
        // The Selection as the source and the columns stand now, not as the last pass left it (ADR-0011).
        this.#grid.reconcileSelection();
        const decision = planCopy(this.#grid.selection, { cellCap: this.#grid.options.copyCellCap });
        if (decision.refused) {
            this.#grid.live.refuse({ kind: 'copy', reason: decision.reason });
            return;
        }
        const { plan } = decision;
        const state = this.#grid.state;
        const columns = this.#grid.options.columns;
        const data = event.clipboardData;
        // The Consumer's flavours where it answers copies (ADR-0050, item 9), or nothing where it refused, which it
        // has said.
        const answered = this.#grid.options.copyAnswer === undefined ? undefined : this.#answered(plan, false);
        if (this.#grid.options.copyAnswer !== undefined && answered === undefined) return;
        // A Consumer that answers later answers on the asynchronous write, whatever the Window holds (ADR-0152).
        if (this.#grid.options.copyAnswer === undefined && this.#grid.options.copyAnswerAsync !== undefined) {
            this.#writeAnsweredLater(plan, false);
            event.preventDefault();
            return;
        }
        const covered = windowCovers(plan, state);
        if (data !== null && (answered !== undefined || covered)) {
            // Both flavours in one operation: what was on screen in text/plain, and the raw value in
            // text/html, which Excel prefers and reads with its precision and type (ADR-0005).
            const { text, html } = answered === undefined ? assembleCopy(plan, copyValues(columns, windowRowAt(state))) : answered;
            event.preventDefault();
            data.setData('text/plain', text);
            data.setData('text/html', html);
            // Set here, the write cannot fail: it is the grid's own, and it has landed (ADR-0170). Outlined where the
            // Window holds every row it copied, and not when made while a write by the asynchronous route is in
            // flight, which it may land on either side of.
            const counted = this.#ledger?.count(this);
            if (counted !== undefined) {
                this.#land(covered && !counted.uncertain ? CopiedRange.of(plan, this.#grid.sequence(), columns, windowRowAt(state)) : undefined);
            }
            return;
        }
        // Started before the event is taken from the browser: a write that cannot start leaves the clipboard
        // as the default copy leaves it, untouched.
        if (answered === undefined) this.#write(plan, false);
        else this.#writeAnswered(plan, answered);
        event.preventDefault();
    };

    // The Context Menu's copy and Ctrl+Shift+C (ADR-0005, ADR-0036): neither a menu item's click nor a taken key fires
    // a copy event, so it always takes the asynchronous route, whatever the Selection's size, started inside the
    // gesture that chose it. With headers, the header row counts against the cap and goes into both flavours.
    command(withHeaders: boolean): void {
        this.giveUp();
        this.#grid.reconcileSelection();
        const decision = planCopy(this.#grid.selection, { cellCap: this.#grid.options.copyCellCap, withHeaders });
        if (decision.refused) {
            this.#grid.live.refuse({ kind: 'copy', reason: decision.reason });
            return;
        }
        if (this.#grid.options.copyAnswer !== undefined) {
            const answer = this.#answered(decision.plan, withHeaders);
            if (answer !== undefined) this.#writeAnswered(decision.plan, answer);
            return;
        }
        if (this.#grid.options.copyAnswerAsync !== undefined) {
            this.#writeAnsweredLater(decision.plan, withHeaders);
            return;
        }
        this.#write(decision.plan, withHeaders);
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
        this.#writeGathered(signal => Promise.resolve().then(() => (signal.aborted ? undefined : {
            flavours: answered, outline: () => (outlined ? CopiedRange.of(plan, version, columns, windowRowAt(state)) : undefined),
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
        this.#writeGathered(async signal => {
            let given: unknown;
            try {
                given = await answerAsync(request, signal);
            // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort, or one given up by whoever answers, writes nothing; any other failure is said and rethrown
            } catch (error) {
                if (signal.aborted || this.#grid.destroyed) return undefined;
                // Given up by whoever answers, who says why itself (ADR-0240 section 11): nothing is written.
                if (isA(error, 'DOMException') && error.name === 'AbortError') return undefined;
                // Said, and the failure itself left to surface, as a gather's is: the refusal is the user's, the error
                // the Consumer's.
                this.#grid.live.refuse({ kind: 'copy', reason: 'rowsUnavailable' });
                throw error;
            }
            if (signal.aborted || this.#grid.destroyed) return undefined;
            const flavours = this.#takenAnswer(given);
            return flavours === undefined ? undefined : {
                flavours, outline: () => (outlined ? CopiedRange.of(plan, version, columns, windowRowAt(state)) : undefined),
            };
        });
    }

    // The asynchronous write of a copy (ADR-0005): the rows gathered while the browser waits.
    #write(plan: CopyPlan, withHeaders: boolean): void {
        this.#writeGathered(signal => this.#gather(plan, this.#grid.state, this.#grid.options.columns, this.#grid.sequence(), withHeaders, signal));
    }

    // A copy written as `gather` hands it over, held as the one a newer copy supersedes.
    #writeGathered(gather: (signal: AbortSignal) => Promise<GatheredCopy<Row> | undefined>): void {
        const copy = new AbortController();
        // Counted as the grid's own write the moment it is in hand, before the browser writes it, so the change
        // it causes finds it counted (ADR-0170).
        const own: OwnWrite<Row> = { gathered: undefined, counted: undefined, ended: false };
        const flavours = gather(copy.signal).then(gathered => {
            if (gathered === undefined) return undefined;
            own.gathered = gathered;
            if (!own.ended) own.counted = this.#ledger?.count(this, true);
            return gathered.flavours;
        });
        let written: Promise<boolean>;
        try {
            written = this.#grid.reports.writeClipboard(this.#grid.root, flavours);
        } catch (error) {
            copy.abort();
            throw error;
        }
        this.#latest = copy;
        this.#holdWhileWriting(written, copy, own);
    }

    // A copy's write landed (ADR-0170): its outline replaces the one before, or none does. The pass checks it
    // as it checks every outline: the order or the columns moved since it was made drop it, as does a copied
    // cell the Window holds that reads otherwise.
    #land(copied: CopiedRange<Row> | undefined): void {
        this.#outlined = copied;
        this.#grid.invalidate();
    }

    // Hears of the clipboard's changes where the browser reports them, and counts this grid's writes from then on. What it
    // answers stops that.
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

    // The copy outlined, or none.
    get outline(): CopiedRange<Row> | undefined {
        return this.#outlined;
    }

    dropOutline(): void {
        this.#outlined = undefined;
    }

    // As the grid takes in rows and columns: the Copied Range is written in the Selection's coordinates and dropped on the
    // same triggers. It also goes when a copied cell the Window holds comes to read otherwise (ADR-0170).
    reviewOutline(): void {
        const copied = this.#outlined;
        if (copied === undefined) return;
        const { window, windowStart } = this.#grid.state;
        if (copied.version !== this.#grid.sequence() || !sameItems(copied.columnNames, this.#grid.columnNames)
            || !copied.holds(this.#grid.options.columns, window, windowStart)) {
            this.#outlined = undefined;
        }
    }

    // Whether the asynchronous route is still writing a copy, which the grid is not settled without (ADR-0220).
    get writing(): boolean {
        return this.#writes > 0;
    }

    // The latest copy's reads stop: another copy supersedes it, or the grid goes.
    giveUp(): void {
        this.#latest?.abort();
        this.#latest = undefined;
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
        withHeaders: boolean, signal: AbortSignal): Promise<GatheredCopy<Row> | undefined> {
        const moved = (): boolean => this.#grid.sequence() !== version || this.#grid.options.columns !== columns;
        let rows: ReadonlyMap<number, Row> | undefined;
        try {
            rows = await gatherRows(plan, state, this.#grid.source, signal, moved);
        // oxlint-disable-next-line ex-grid/no-catch -- a superseded copy's own abort is expected and writes nothing; any other failure is rethrown
        } catch (error) {
            if (signal.aborted) return undefined;
            // Said, and the failure itself left to surface: the refusal is the user's, the error the Consumer's.
            this.#grid.live.refuse({ kind: 'copy', reason: 'rowsUnavailable' });
            throw error;
        }
        if (signal.aborted) return undefined;
        if (rows === undefined || moved()) {
            this.#grid.live.refuse({ kind: 'copy', reason: 'rowsUnavailable' });
            return undefined;
        }
        const rowAt = (row: number): Row => defined(rows.get(row), 'a gathered row');
        const values = copyValues(columns, rowAt);
        const flavours = assembleCopy(plan, withHeaders ? { ...values, headerAt: column => itemAt(columns, column).header } : values);
        return { flavours, outline: () => CopiedRange.of(plan, version, columns, rowAt) };
    }

    // The asynchronous write (ADR-0005) holds the Settled Mark until it has written or refused (ADR-0220). A
    // write the browser would not make is a refusal of its own: a user told nothing would paste the old
    // clipboard believing it the copy. A write that lands is outlined (ADR-0170), and one that fails gives
    // back its count of the grid's own writes.
    #holdWhileWriting(written: Promise<boolean>, copy: AbortController, own: OwnWrite<Row>): void {
        this.#writes += 1;
        this.#grid.showSettled(false);
        const done = (): void => {
            this.#writes -= 1;
            if (this.#latest === copy) this.#latest = undefined;
            if (!this.#grid.destroyed) this.#grid.lookSettled();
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
                this.#land(copy.signal.aborted || counted?.uncertain === true ? undefined : gathered.outline());
            }
            done();
        };
        // oxlint-disable-next-line ex-grid/no-catch -- every rejection is said: a refused write as a refusal, anything else rethrown
        written.then(landed, (error: unknown) => {
            own.ended = true;
            // A failed write causes no change; a change from elsewhere may have taken its count already.
            if (own.counted !== undefined) this.#ledger?.withdraw(own.counted);
            done();
            if (this.#grid.destroyed || copy.signal.aborted) return;
            // By name, not by class: the error is the grid's window's, which need not be this realm's.
            if (typeof error === 'object' && error !== null && Reflect.get(error, 'name') === 'NotAllowedError') {
                this.#grid.live.refuse({ kind: 'copy', reason: 'clipboardUnavailable' });
                return;
            }
            throw error;
        });
    }
}
