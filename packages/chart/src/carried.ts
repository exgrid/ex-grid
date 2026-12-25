// A press carried from one drawing of a chart into the next (ADR-0938): where what it was on, and the place it was made at, stand once an update has drawn the
// chart anew. No event is heard here.
import type { ChartDefinition } from './definition';
import { elementAt } from './must';
import { namePlace, placeAt, placeNamed } from './places';
import { isOfPieces, pixelAt, positionAt, valueAt, yOf, type ChartScene } from './scene';

/** A chart and how it is drawn. */
export interface Drawn {
    readonly definition: ChartDefinition;
    readonly scene: ChartScene;
}

/** A place on a drawing, in its pixels, and the panel it is over. */
export interface PressedAt {
    readonly x: number;
    readonly y: number;
    readonly panel: number;
}

/** What the pointer counted as `index` at a place, counted in the next drawing, `null` where it is no longer there; nothing pressed is nothing there too. */
export function carriedIndex(from: Drawn, to: Drawn, { x, y, panel }: PressedAt, index: number): number | null {
    if (index < 0) {
        return index;
    }
    const name = namePlace(from.definition, from.scene, placeAt(from.definition, from.scene, panel, index, from.scene.down ? x : y));
    const place = placeNamed(to.definition, to.scene, name);
    // The nearest to it is not it.
    const isIt = place !== undefined && namePlace(to.definition, to.scene, place).x === name.x && (place.series === name.series || !isOneSeries(to.scene));
    return isIt ? place.index : null;
}

// Whether a place there is of one series, and not a position of them all.
const isOneSeries = (scene: ChartScene): boolean => scene.round !== null || scene.heatMap !== null || isOfPieces(scene) || scene.scatter;

/**
 * The place in the next drawing of what stood at a place, by its position and its value; `null` where the position is no longer shown. One no more than
 * `slack` pixels past the plot's edge, as a place on a lattice may be of a mark on that edge, is on the edge.
 */
export function carriedPlace(from: Drawn, to: Drawn, at: PressedAt, slack: number): PressedAt | null {
    const { down } = from.scene;
    const [before, after] = [elementAt(from.scene.panels, at.panel), elementAt(to.scene.panels, at.panel)];
    const along = down ? at.y : at.x;
    const [low, high] = down ? [after.plot.y, after.plot.y + after.plot.height] : [after.plot.x, after.plot.x + after.plot.width];
    const stands = from.scene.heatMap === null || to.scene.heatMap === null ? pixelAt(to.scene, positionAt(from.scene, along))
        : throughColumns(from.scene.heatMap.columns, to.scene.heatMap.columns, along);
    if (stands === null || stands < low - slack || stands > high + slack) {
        return null;
    }
    const kept = Math.min(high, Math.max(low, stands));
    const [own, next] = before.left !== null ? [before.left, after.left] : [before.right, after.right];
    const beside = down ? at.x : at.y;
    const [top, foot] = down ? [after.plot.x, after.plot.x + after.plot.width] : [after.plot.y, after.plot.y + after.plot.height];
    // A value the axis no longer reaches is at its end.
    const height = own === null || next === null ? beside : Math.min(foot, Math.max(top, yOf(next, valueAt(own, beside, before.plot), after.plot)));
    return { x: down ? height : kept, y: down ? kept : height, panel: at.panel };
}

interface Column { readonly from: number; readonly x: number; readonly width: number }

// As far into its column as it was.
function throughColumns(from: readonly Column[], to: readonly Column[], x: number): number | null {
    const own = from.find(c => x <= c.x + c.width);
    const next = own === undefined ? undefined : to.find(c => c.from === own.from);
    return own === undefined || next === undefined ? null : next.x + (Math.max(own.x, x) - own.x) / own.width * next.width;
}
