// The parts of a chart that are loaded when one first asks for them (ADR-1024): what lays out and draws each kind whose plot is its own, what the user draws with, and what
// saves a chart or shows its table. Each is a dynamic import, so a Consumer's bundler puts it in a file of its own; one that makes a single file has them all in it. Nothing
// else `createChart` reaches may import one of these modules but for its types.
import type { PlotKind } from '../scene';
import { LatePart } from './late-part';
import type { OwnDrawing } from './own-drawing';

const drawn = (load: () => Promise<{ readonly drawing: OwnDrawing }>): LatePart<OwnDrawing> => new LatePart(async () => {
    const { drawing } = await load();
    return drawing;
});

/** What lays out and draws each kind whose plot is its own. */
export const ownDrawings: Readonly<Record<PlotKind, LatePart<OwnDrawing>>> = {
    profiles: drawn(() => import('./profile-drawing')),
    parts: drawn(() => import('./part-drawing')),
    flows: drawn(() => import('./flow-drawing')),
    gauge: drawn(() => import('./gauge-drawing')),
    polar: drawn(() => import('./polar-drawing')),
    map: drawn(() => import('./map-drawing')),
    stages: drawn(() => import('./stage-drawing')),
    nodes: drawn(() => import('./node-drawing')),
    tasks: drawn(() => import('./task-drawing')),
};

/** What places the Sketches on a chart and lets the user draw them (ADR-0942). */
export const sketchPads = new LatePart(() => import('./sketch-pad'));

/** What saves a chart as a file (ADR-0282) and shows it as a table (ADR-0275). */
export const savers = new LatePart(() => import('./saving'));
