// What a chart whose plot is its kind's own is laid out and drawn by (ADR-1024): each kind's stands in a module of its own, which late-parts.ts loads.
import type { ChartDefinition } from '../definition';
import { defined } from '../must';
import type { ChartScene, OwnScene, PanelScene, PlotKind } from '../scene';
import type { ChosenPoints } from '../selected-points';
import type { DrawingPart } from './chart-drawing';

/** What a drawing is asked for beside its scene. */
export interface DrawnAt {
    readonly definition: ChartDefinition;
    readonly lineHeight: number;
    readonly devicePixelRatio: number;
}

/** One kind's own plot: how it is laid out, and what is drawn of it. */
export interface OwnDrawing {
    readonly scene: OwnScene;
    /** The parts of its drawing, in the order they lie over one another. */
    readonly parts: (scene: ChartScene, lineHeight: number) => DrawingPart[];
    /** What is chosen of it, over its marks. */
    readonly chosen: (scene: ChartScene, points: ChosenPoints, at: DrawnAt) => string;
    /** What stands out while the piece or the mark at `index` is read. */
    readonly guide: (scene: ChartScene, index: number, at: DrawnAt) => string;
}

/** What a scene has placed of a kind, which is the one it was laid out by. */
export function placedIn<K extends PlotKind>(scene: ChartScene, kind: K): NonNullable<ChartScene[K]> {
    const placed = scene[kind];
    if (placed === null) {
        throw new Error(`Internal: a chart laid out as ${kind} has none.`);
    }
    return placed;
}

/** The series of a chart that has one panel. */
export const seriesIn = ({ panels: [panel] }: ChartScene): PanelScene['series'] => defined(panel, 'the panel of a chart').series;
