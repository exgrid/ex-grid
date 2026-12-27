// The layout the browser answers (ADR-0013, ADR-0220). A box or scroll content written may bring a scrollbar, which takes its strip out of the Viewport: until
// the browser has laid it out and told any such change, the grid is not settled. Nothing is measured to know it.

import type { GridHost } from './grid-host';

/** What waiting for the browser's layout asks of the grid. */
export type LayoutToldHost<Row> = Pick<GridHost<Row>,
    'barPx' | 'options' | 'reports' | 'root' | 'scroll' | 'settled' | 'spacer'>;

/** Notices a pass that laid the grid out otherwise, and waits until the browser would have told another box for it. */
export class LayoutTold<Row> {
    readonly #grid: LayoutToldHost<Row>;
    // Owed while the browser may yet tell a box the last written scroll content changed (ADR-0220).
    #cancel: (() => void) | undefined;
    // The root's, the scroller's and the scroll content's boxes as last written, and the root's parts, whose change
    // is what may change the box the browser tells.
    #laidOut: string | undefined;

    constructor(grid: LayoutToldHost<Row>) {
        this.#grid = grid;
    }

    /** Whether the browser may yet tell another box for what was last laid out (ADR-0220). */
    get owed(): boolean {
        return this.#cancel !== undefined;
    }

    /** The grid goes: nothing waits for the browser's next layout. */
    giveUp(): void {
        this.#cancel?.();
    }

    /** A box or scroll content written may change the box the browser tells: content that comes to overflow shows a
     * scrollbar, which takes its strip out of the Viewport (ADR-0013). Until the browser has laid it out and told
     * any such change the grid is not settled: a reading taken before would see a band built again (ADR-0220). */
    look(): void {
        // The scroller's box alone: what it declares to a scroll of the browser's own (`CellPlaces.clearance`) changes none.
        const layout = `${this.#grid.root.getAttribute('style')}|${this.scrollerStyle}|${this.#grid.spacer.getAttribute('style')}|`
            + [...this.#grid.root.children].map(child => child.className).join(' ');
        if (layout === this.#laidOut) return;
        this.#laidOut = layout;
        this.#wait();
    }

    // The grid is owed the browser's next layout, and settles once it has come.
    #wait(): void {
        this.#cancel?.();
        this.#cancel = undefined;
        const ask = { open: true };
        const cancel = this.#grid.reports.afterLayout(this.#grid.root, () => {
            const owed = ask.open && this.#cancel !== undefined;
            ask.open = false;
            if (!owed) return;
            this.#cancel = undefined;
            this.#grid.settled.look();
        });
        // Told as it was asked, where nothing is laid out: nothing is owed.
        if (ask.open) {
            this.#cancel = () => {
                ask.open = false;
                cancel();
            };
        }
    }

    /** The scroller's box as the options declare it or its rows need it, beside the bands above it (ADR-0013, ADR-0028). One
     * that shows every row scrolls none: until the strip of a horizontal scrollbar is told, the browser would put a vertical
     * one beside it, over the last column (ADR-1021). */
    get scrollerStyle(): string {
        return this.#boxStyle() + (this.#grid.scroll.showsEveryRow ? '; overflow-y: hidden' : '');
    }

    #boxStyle(): string {
        const width = this.#grid.options.width;
        const height = this.#grid.options.height === 'stretch' ? 'stretch' : this.#grid.scroll.outerHeightPx - this.#grid.barPx;
        if (width === 'stretch' && height === 'stretch') return 'flex: 1 1 auto; min-height: 0';
        if (width === 'stretch') return `height: ${height}px`;
        if (height === 'stretch') return `width: ${width}px; flex: 1 1 auto; min-height: 0`;
        return `width: ${width}px; height: ${height}px`;
    }
}
