// The Settled Mark (ADR-0220): `data-ex-settled` stands on the grid while nothing is owed, so a script reads the grid once it has settled and never waits a
// fixed time. A Framework Adapter that draws a slot a round trip away holds the mark until the slot stands (ADR-0410).

import type { GridHost } from './grid-host';

/** What the Settled Mark asks of the grid. */
export type SettledMarkHost<Row> = Pick<GridHost<Row>,
    'copies' | 'destroyed' | 'errorStep' | 'filterBands' | 'find' | 'inputOrder' | 'layoutTold' | 'live' | 'message'
    | 'passOwed' | 'popovers' | 'reveals' | 'root' | 'scroll' | 'statusLine'>;

/** Says on the grid element whether anything is still owed to the page, and waits for what a Framework Adapter owes it. */
export class SettledMark<Row> {
    readonly #grid: SettledMarkHost<Row>;
    // What the mark says now, so the element is written only where it changes.
    #shown: boolean | undefined;
    // What a Framework Adapter still owes the page, each held until it stands: a slot's contents a round trip away
    // (ADR-0410 section 5).
    #holds = 0;
    // What waits for every slot's contents to stand, called once no hold is left, or as the grid goes.
    readonly #waiting: (() => void)[] = [];

    constructor(grid: SettledMarkHost<Row>) {
        this.#grid = grid;
    }

    /** Settled while nothing is owed: no pass, no fling's settle, no announcement, no reveal's repaint and
     * no page follow, and the browser has told the box and the ceiling (ADR-0220). A follow armed while the box
     * holds no row waits on the browser to grow the box, which nothing the grid does brings, so it is not owed. */
    look(): void {
        this.show(!this.#grid.passOwed && !this.#grid.scroll.owes && !this.#grid.layoutTold.owed && !this.#grid.live.owes && !this.#grid.filterBands.waits
            && !this.#grid.reveals.underWay && !this.#grid.copies.writing && !this.#grid.popovers.fetching
            && !this.#grid.find.out && !this.#grid.errorStep.out && !this.#grid.statusLine.countingErrors && !this.#grid.inputOrder.answerOut
            && !this.#grid.message.owed && this.#holds === 0);
    }

    show(settled: boolean): void {
        if (settled === this.#shown) return;
        this.#shown = settled;
        this.#grid.root.toggleAttribute('data-ex-settled', settled);
    }

    /** Holds the mark until the answer is called, once. */
    hold(): () => void {
        this.#holds += 1;
        this.show(false);
        let held = true;
        return () => {
            if (!held) return;
            held = false;
            this.#holds -= 1;
            if (this.#grid.destroyed) return;
            if (this.#holds === 0) this.tellDrawn();
            this.look();
        };
    }

    /** What waited for the slots' contents waits no more: they stand, or the grid goes. */
    tellDrawn(): void {
        for (const drawn of this.#waiting.splice(0)) drawn();
    }

    /** Whether a Framework Adapter still owes the page a slot's contents, drawn a round trip away (ADR-0410 section 5). */
    get slotsOwed(): boolean {
        return this.#holds > 0;
    }

    /** Answers once every slot's contents a Framework Adapter owes the page stand (ADR-0410 section 5), or the grid goes. */
    slotsDrawn(): Promise<void> {
        return new Promise(resolve => {
            if (this.#holds === 0 || this.#grid.destroyed) resolve();
            else this.#waiting.push(resolve);
        });
    }
}
