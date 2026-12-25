// The visual viewport (ADR-0262, RT-15): what of the page the screen shows, with a software keyboard up or the page pinched. The frames of a
// touch, its menu, the editing dialog and the Fill's bar, stand against it, and it is heard while one of them stands, and only then.

import type { VisualRect } from './menu-popover';
import type { GridHost } from './grid-host';

/** What hearing the visual viewport asks of the grid. */
export type VisualViewportHost<Row> = Pick<GridHost<Row>,
    'dialogs' | 'editor' | 'fillHandle' | 'popovers' | 'reports' | 'root'>;

/** The part of the page the screen shows, heard while a frame of the grid is placed against it, and only then. */
export class VisualViewport<Row> {
    readonly #grid: VisualViewportHost<Row>;
    // The visual viewport, reported while a frame placed against it stands, and how to stop hearing of it (ADR-0262).
    #rect: VisualRect | undefined;
    #stop: (() => void) | undefined;

    constructor(grid: VisualViewportHost<Row>) {
        this.#grid = grid;
    }

    /** The part of the page the screen shows, or none while nothing hears it. */
    get rect(): VisualRect | undefined {
        return this.#rect;
    }

    /** The visual viewport is heard while a frame placed against it stands, a touch's menu or the editing dialog, and
     * only then (ADR-0262, RT-15): its first report places the frame, and each later one places it again. */
    hear(): void {
        this.#stop ??= this.#grid.reports.observeVisualViewport(this.#grid.root, rect => {
            this.#rect = rect;
            this.#grid.popovers.place();
            this.#grid.dialogs.place();
            this.#grid.fillHandle.placeBar();
        });
    }

    /** Stops hearing it once the last frame placed against it is gone. */
    release(): void {
        if (this.#grid.popovers.framed || this.#grid.editor.open?.dialog !== undefined || this.#grid.fillHandle.preview !== undefined) return;
        this.forget();
    }

    forget(): void {
        this.#stop?.();
        this.#stop = undefined;
        this.#rect = undefined;
    }
}
