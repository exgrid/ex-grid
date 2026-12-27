// The points of a chart the user has chosen (ADR-0935), in the data's terms, and what a click, a key or a box over the drawing chooses. A box is
// read against the data and not against what is drawn, so a line thinned to its pixels loses none of its points. No event is heard here.
import { stackOf, standsBeside } from './bars';
import type { ChartDefinition } from './definition';
import type { PlacedFlows } from './placed-flows';
import { endsOf } from './flows';
import { pointAt } from './held';
import type { ChartAxis, ChartFlow, ChartNode, ChartPart, ChartProfile, ChartSeries } from './model';
import { defined, elementAt } from './must';
import { lowerBound } from './numbers';
import type { PlacedNodes } from './placed-nodes';
import type { PlacedPart } from './placed-parts';
import type { PlacedStage } from './placed-stages';
import type { PlacedTasks } from './placed-tasks';
import type { TaskPlan } from './tasks';
import { writePath } from './parts';
import { bandsOf, dotAt, heightsOf, isInBox, linePlace, profilesOf, type PlacedProfiles } from './profiles';
import { onAxis, standingIn, yOf, type ChartScene, type PanelScene, type SeriesPiece } from './scene';
import { heightOfPoint } from './series-drawing';
import { standingLevels, type StandingStack } from './stacked-areas';
import { labelName } from './values';

/**
 * A point of a chart the user has chosen (ADR-0935): never a pixel nor a mark. A point that has a Row Key is known by it,
 * and any other by its series and its position, so two of one series at one position are selected together. A row of a Profile
 * series stands at no one position, nor does a task: its own is its place among the series' rows, from 0 (ADR-0949, ADR-0962).
 */
export interface SelectedPoint {
    /** The series' identity, as the Chart Definition gives it. */
    readonly seriesId: string;
    /** The position, in the axis' own values. */
    readonly position: number;
    /** The point's Row Key, where its point gives one (ADR-0290); absent otherwise. */
    readonly row?: unknown;
}

/** The points chosen, as the definition counts them: by series, the indices of its points. */
export type ChosenPoints = ReadonlyMap<string, ReadonlySet<number>>;

/** None. */
export const noPoints: ChosenPoints = new Map();

/** A stretch of a scene in its own terms: `from` and `to` along the positions, `top` and `foot` along the values. */
export interface PointBox {
    readonly from: number;
    readonly to: number;
    readonly top: number;
    readonly foot: number;
}

// Whether a series holds a value at the point `i`. A pair may have only its first (ADR-0908), where the point it is read at has none, and a sum of a walk
// is added up by the chart (ADR-0751). A row of a Profile series holds one where it does on any column.
function holds(s: ChartSeries, i: number): boolean {
    if (s.profiles !== undefined) {
        return elementAt(s.profiles, i).values.some(v => v !== null);
    }
    if (s.parts !== undefined) {
        return elementAt(s.parts, i).value !== null;
    }
    if (s.flows !== undefined) {
        return elementAt(s.flows, i).value !== null;
    }
    // A Node is there by its name, whether it has a value or not (ADR-0954).
    if (s.nodes !== undefined) {
        return true;
    }
    // And a task by its row and when it is, however far it is done (ADR-0962).
    if (s.tasks !== undefined) {
        return true;
    }
    const { y, part } = elementAt(s.points, i);
    const span = s.spans?.[i];
    return y !== null || part === 'sum' || (span !== undefined && (span.from !== null || span.to !== null));
}

// A series' points whose positions pass `test`, but for its gaps; a function has none.
function heldWhere(s: ChartSeries, test: (position: number, index: number) => boolean): ReadonlySet<number> {
    return new Set(s.sampler !== undefined ? [] : s.points.flatMap((p, i) => (test(p.x, i) && holds(s, i) ? [i] : [])));
}

const chosen = (points: Iterable<readonly [string, ReadonlySet<number>]>): ChosenPoints => new Map([...points].filter(([, held]) => held.size > 0));

const seriesOf = (definition: ChartDefinition, id: string): ChartSeries => defined(definition.series.find(s => s.id === id), `the series '${id}'`);

/** The points `selected` names in a definition; one it does not have is passed over. */
export function chosenIn(definition: ChartDefinition, selected: readonly SelectedPoint[]): ChosenPoints {
    if (selected.length === 0) {
        return noPoints;
    }
    const asked = new Map<string, { readonly positions: Set<number>; readonly rows: Set<unknown> }>();
    for (const { seriesId, position, row } of selected) {
        const own = asked.get(seriesId) ?? { positions: new Set<number>(), rows: new Set<unknown>() };
        asked.set(seriesId, own);
        if (row === undefined) {
            own.positions.add(position);
        } else {
            own.rows.add(row);
        }
    }
    return chosen(definition.series.flatMap(s => {
        const own = asked.get(s.id);
        return own === undefined ? []
            : [[s.id, heldWhere(s, (x, i) => {
                const { row } = elementAt(s.points, i);
                return own.positions.has(x) || (row !== undefined && own.rows.has(row));
            })] as const];
    }));
}

/** The points chosen as the page holds them, in the definition's order; two of one series at one position with no Row Key are one. */
export function selectedOf(definition: ChartDefinition, points: ChosenPoints): readonly SelectedPoint[] {
    return Object.freeze(definition.series.flatMap(s => {
        const own = points.get(s.id);
        const seen = new Set<number>();
        return own === undefined ? [] : [...own].toSorted((a, b) => a - b).flatMap(i => {
            const { x, row } = elementAt(s.points, i);
            if (row === undefined) {
                if (seen.has(x)) {
                    return [];
                }
                seen.add(x);
            }
            return [Object.freeze({ seriesId: s.id, position: x, ...(row === undefined ? {} : { row }) })];
        });
    }));
}

// Of a series no point is chosen of.
const noneOf: ReadonlySet<number> = new Set();

/** `points` beside those already chosen. */
export const withPoints = (held: ChosenPoints, points: ChosenPoints): ChosenPoints =>
    chosen([...new Set([...held.keys(), ...points.keys()])].map(id => [id, new Set([held, points].flatMap(from => [...(from.get(id) ?? noneOf)]))]));

/** Those chosen that are among `points`; what a drag over a chart of Profiles leaves of them (ADR-0949). */
export const amongPoints = (held: ChosenPoints, points: ChosenPoints): ChosenPoints => chosen([...held].map(([id, own]) => [id, new Set([...own].filter(i => points.get(id)?.has(i) === true))]));

/** Those chosen without `points`. */
export const withoutPoints = (held: ChosenPoints, points: ChosenPoints): ChosenPoints =>
    chosen([...held].map(([id, own]) => [id, new Set([...own].filter(i => points.get(id)?.has(i) !== true))]));

/** Whether every one of `points` is among those chosen. */
export const hasPoints = (held: ChosenPoints, points: ChosenPoints): boolean =>
    [...points].every(([id, own]) => [...own].every(i => held.get(id)?.has(i) === true));

/** Whether two choices are of the same points. */
export const samePoints = (a: ChosenPoints, b: ChosenPoints): boolean => hasPoints(a, b) && hasPoints(b, a);

/**
 * What stands of `selected` when a definition gives way to another (ADR-0935). On an axis of names a position is a place in
 * the list, and the selection follows the name to where it now stands; a name that is gone, or that several places share, lets
 * its points go. On any other axis a position is the value itself, and a point known by its Row Key is found by that.
 */
export function carriedPoints(before: ChartAxis, after: ChartAxis, selected: readonly SelectedPoint[]): readonly SelectedPoint[] {
    if (selected.length === 0 || (before.values !== 'labels' && after.values !== 'labels') || sameNames(before, after)) {
        return selected;
    }
    const places = new Map<string, number | undefined>();
    if (after.values === 'labels') {
        after.labels.forEach((_, i) => {
            const name = labelName(after, i);
            places.set(name, places.has(name) ? undefined : i);
        });
    }
    return Object.freeze(selected.flatMap(p => {
        if (p.row !== undefined) {
            return [p];
        }
        const to = before.labels[p.position] === undefined ? undefined : places.get(labelName(before, p.position));
        return to === undefined ? [] : [Object.freeze({ ...p, position: to })];
    }));
}

/** What stands of `selected` when a chart of Profiles, of Parts, of Flows or of Nodes gives way to another (ADR-0949, ADR-0950, ADR-0951, ADR-0954): a row, a part, a flow or a Node found by its Row Key, and one known by its place alone where the same is still there. */
export function carriedRows(before: ChartDefinition, after: ChartDefinition, selected: readonly SelectedPoint[]): readonly SelectedPoint[] {
    const at = ({ series }: ChartDefinition, { seriesId, position }: SelectedPoint): ChartProfile | undefined => series.find(s => s.id === seriesId)?.profiles?.[position];
    const partOf = ({ series }: ChartDefinition, { seriesId, position }: SelectedPoint): ChartPart | undefined => series.find(s => s.id === seriesId)?.parts?.[position];
    const flowOf = ({ series }: ChartDefinition, { seriesId, position }: SelectedPoint): ChartFlow | undefined => series.find(s => s.id === seriesId)?.flows?.[position];
    const nodeOf = ({ series }: ChartDefinition, { seriesId, position }: SelectedPoint): ChartNode | undefined => series.find(s => s.id === seriesId)?.nodes?.[position];
    return Object.freeze(selected.filter(p => {
        const [there, here] = [partOf(before, p), partOf(after, p)];
        if (there !== undefined && here !== undefined && writePath(there.path) === writePath(here.path)) {
            return true;
        }
        const [ran, runs] = [flowOf(before, p), flowOf(after, p)];
        if (ran !== undefined && runs !== undefined && ran.from === runs.from && ran.to === runs.to) {
            return true;
        }
        const [stood, stands] = [nodeOf(before, p), nodeOf(after, p)];
        if (stood !== undefined && stands !== undefined && stood.name === stands.name) {
            return true;
        }
        const [was, is] = [at(before, p), at(after, p)];
        return p.row !== undefined || (was !== undefined && is !== undefined && was.name === is.name && was.values.length === is.values.length && was.values.every((v, i) => v === is.values[i]));
    }));
}

const sameNames = (a: ChartAxis, b: ChartAxis): boolean =>
    a.values === b.values && a.labels.length === b.labels.length && a.labels.every((_, i) => labelName(a, i) === labelName(b, i));

/** The point of a series at a position of panel `panel`, or every one that what is drawn there stands for: a bar of several positions, or a thinned pixel; and
 * between two points of a held Level, the one whose value holds there (ADR-0944). */
export function pointsAt(definition: ChartDefinition, scene: ChartScene, panel: number, seriesId: string, position: number): ChosenPoints {
    const piece = elementAt(scene.panels, panel).series.find(p => p.id === seriesId);
    const drawn = piece === undefined ? undefined : [...piece.bars, ...piece.candles, ...piece.volumes, ...piece.thinned].find(b => b.from <= position && position <= b.to);
    const s = seriesOf(definition, seriesId);
    const holding = s.held === undefined ? undefined : pointAt(s, position)?.point.x;
    const at = holding === undefined ? position : holding;
    const [from, to] = drawn === undefined ? [at, at] : [drawn.from, drawn.to];
    return chosen([[seriesId, heldWhere(s, x => x >= from && x <= to)]]);
}

/** The points an Observation's mark stands for: its own, or every one on the device pixel where several were merged (ADR-0290). */
export function pointsOfMark(definition: ChartDefinition, scene: ChartScene, mark: number, devicePixelRatio: number): ChosenPoints {
    const m = elementAt(scene.marks, mark);
    const s = seriesOf(definition, m.seriesId);
    if (m.count === 1) {
        return chosen([[s.id, new Set([m.point])]]);
    }
    if (scene.profiles !== null) {
        return chosen([[s.id, rowsOfMark(scene, scene.profiles, s, mark, devicePixelRatio)]]);
    }
    const place = placer(definition, s, elementAt(scene.panels, m.panel), scene);
    const pixel = (x: number, y: number): string => `${String(Math.floor(x * devicePixelRatio))},${String(Math.floor(y * devicePixelRatio))}`;
    const own = pixel(m.x, m.y);
    return chosen([[s.id, heldWhere(s, (_, i) => {
        const at = place(i);
        return at !== null && pixel(at.x, at.y) === own;
    })]]);
}

/** The parts in a branch of a chart of Parts, or a part's own (ADR-0950), those without a value left out. */
export function pointsOfNode(definition: ChartDefinition, { seriesId, points }: PlacedPart): ChosenPoints {
    const s = seriesOf(definition, seriesId);
    return chosen([[seriesId, new Set(points.filter(i => holds(s, i)))]]);
}

/** The flow of a band of a chart of Flows, or, for a Node, every flow that meets it, those of the hidden series and those without a value left out (ADR-0951). */
export function pointsOfFlow(definition: ChartDefinition, { panels }: ChartScene, { nodes, flows }: PlacedFlows, index: number): ChosenPoints {
    const node = nodes[index];
    if (node === undefined) {
        const { seriesId, point } = elementAt(flows, index - nodes.length);
        return chosen([[seriesId, new Set([point])]]);
    }
    return chosen(panels.flatMap(p => p.series).map(({ id }) => {
        const s = seriesOf(definition, id);
        return [id, new Set(endsOf(definition.axis, s).flatMap(({ from, to }, i) => ((from === node.node || to === node.node) && holds(s, i) ? [i] : [])))];
    }));
}

/** The point of a Stage, where it has a value (ADR-0952). */
export const pointsOfStage = (definition: ChartDefinition, { seriesId, point }: PlacedStage): ChosenPoints =>
    (holds(seriesOf(definition, seriesId), point) ? chosen([[seriesId, new Set([point])]]) : noPoints);

/** The point a dial or a ring reads (ADR-0959), or that stands around a middle (ADR-0960), where it has a value. */
export const pointsOfGauge = (definition: ChartDefinition, { seriesId, point }: { readonly seriesId: string; readonly point: number | null }): ChosenPoints =>
    (point !== null && holds(seriesOf(definition, seriesId), point) ? chosen([[seriesId, new Set([point])]]) : noPoints);

/** The points at a name on a map (ADR-0961): of every series shown. */
export const pointsNamed = (definition: ChartDefinition, { panels }: ChartScene, position: number): ChosenPoints =>
    chosen(panels.flatMap(p => p.series.map(({ id }) => [id, heldWhere(seriesOf(definition, id), x => x === position)] as const)));

/** The point of a Node, or of an Edge the two it joins (ADR-0954). */
export function pointsOfJoined({ nodes, edges }: PlacedNodes, index: number): ChosenPoints {
    const own = nodes[index];
    const { from, to } = own === undefined ? elementAt(edges, index - nodes.length) : { from: index, to: index };
    const points = new Map<string, Set<number>>();
    for (const { seriesId, point } of [elementAt(nodes, from), elementAt(nodes, to)]) {
        points.set(seriesId, new Set([...(points.get(seriesId) ?? noneOf), point]));
    }
    return points;
}

/** The point of a task, or those of every task under a heading (ADR-0962). */
export function pointsOfTasks({ tasks, groups }: PlacedTasks, plan: TaskPlan, index: number): ChosenPoints {
    const points = new Map<string, Set<number>>();
    for (const i of index < tasks.length ? [elementAt(tasks, index).task] : elementAt(groups, index - tasks.length).tasks) {
        const { series: { id }, point } = elementAt(plan.tasks, i);
        points.set(id, new Set([...(points.get(id) ?? noneOf), point]));
    }
    return points;
}

/** The points under a cell of a heat map: one, or those of the positions its column is of (ADR-0906). */
export function pointsOfCell(definition: ChartDefinition, scene: ChartScene, index: number): ChosenPoints {
    if (scene.heatMap === null) {
        throw new Error('Internal: a cell of a chart that is no heat map.');
    }
    const { rows, columns } = scene.heatMap;
    const { from, to } = elementAt(columns, index % columns.length);
    const { seriesId } = elementAt(rows, Math.floor(index / columns.length));
    return chosen([[seriesId, heldWhere(seriesOf(definition, seriesId), x => x >= from && x <= to)]]);
}

/** Every point of panel `panel` in a box: a dot or a line's corner that stands inside it, and a bar, a box, a Span, a candle or a cell it touches. */
export function pointsInBox(definition: ChartDefinition, scene: ChartScene, panel: number, box: PointBox): ChosenPoints {
    const { heatMap } = scene;
    if (heatMap !== null) {
        const { rows, columns } = heatMap;
        const touched = columns.filter(c => c.x < box.to && c.x + c.width > box.from);
        return chosen(rows.filter(r => r.y < box.foot && r.y + r.height > box.top)
            .map(r => [r.seriesId, heldWhere(seriesOf(definition, r.seriesId), within(touched))]));
    }
    const p = elementAt(scene.panels, panel);
    if (scene.profiles !== null) {
        return rowsInBox(definition, scene.profiles, p, panel, box);
    }
    const standing = standingStacks(definition, p);
    return chosen(p.series.map(piece => {
        const s = seriesOf(definition, piece.id);
        const touched = blocksOf(piece);
        if (touched !== null) {
            return [s.id, heldWhere(s, within(touched.filter(b => b.left <= box.to && b.right >= box.from && b.top <= box.foot && b.foot >= box.top)))];
        }
        const place = placer(definition, s, p, scene, standing.get(s.id));
        return [s.id, heldWhere(s, (_, i) => {
            const at = place(i);
            return at !== null && at.x >= box.from - onEdge && at.x <= box.to + onEdge && at.y >= box.top - onEdge && at.y <= box.foot + onEdge;
        })];
    }));
}

// Every row a line or a dot of a chart of Profiles stands for (ADR-0949): those whose own fall on the same device pixels, in the same colour.
function rowsOfMark(scene: ChartScene, profiles: PlacedProfiles, s: ChartSeries, mark: number, devicePixelRatio: number): ReadonlySet<number> {
    const { panel, point } = elementAt(scene.marks, mark);
    const { plot } = elementAt(scene.panels, panel);
    const bandOf = bandsOf(profiles, s);
    const placeOf = (i: number): string | null => {
        const row = elementAt(profilesOf(s), i);
        const at = profiles.as === 'lines' ? linePlace(profiles, row, devicePixelRatio) : dotPlace(dotAt(profiles, panel, plot, row), devicePixelRatio);
        return at === null ? null : `${String(bandOf(i))};${at}`;
    };
    const own = placeOf(point);
    return new Set(profilesOf(s).flatMap((_, i) => (own !== null && placeOf(i) === own ? [i] : [])));
}

const dotPlace = (at: Place | null, dpr: number): string | null => (at === null ? null : `${String(Math.floor(at.x * dpr))},${String(Math.floor(at.y * dpr))}`);

// The rows whose lines, or dots, a box over a chart of Profiles holds.
function rowsInBox(definition: ChartDefinition, profiles: PlacedProfiles, { series, plot }: PanelScene, panel: number, box: PointBox): ChosenPoints {
    const xs = profiles.placed.map(p => p.at);
    const isIn = (row: ChartProfile): boolean => {
        if (profiles.as === 'lines') {
            return isInBox(xs, heightsOf(profiles, row), { left: box.from, right: box.to, top: box.top, foot: box.foot });
        }
        const at = dotAt(profiles, panel, plot, row);
        return at !== null && at.x >= box.from - onEdge && at.x <= box.to + onEdge && at.y >= box.top - onEdge && at.y <= box.foot + onEdge;
    };
    return chosen(profiles.placed.length === 0 ? [] : series.map(({ id }) => {
        const s = seriesOf(definition, id);
        return [id, new Set(profilesOf(s).flatMap((row, i) => (holds(s, i) && isIn(row) ? [i] : [])))];
    }));
}

// What a point on a box's edge, as the greatest value is on the plot's, may stand off it by the arithmetic that placed it.
const onEdge = 1e-6;

interface Block extends PointBox {
    readonly left: number;
    readonly right: number;
}

const block = (of: { readonly from: number; readonly to: number; readonly x: number; readonly halfWidth: number }, a: number, b: number): Block =>
    ({ from: of.from, to: of.to, left: of.x - of.halfWidth, right: of.x + of.halfWidth, top: Math.min(a, b), foot: Math.max(a, b) });

// What a series draws that stands for a position or several and has a size, with the positions and its edges; or `null` for one drawn as dots or a line.
function blocksOf(piece: SeriesPiece): readonly Block[] | null {
    if (!standsBeside(piece) && piece.kind !== 'priceRange') {
        return null;
    }
    return [
        ...piece.bars.map(b => block(b, b.baseY, b.endY)),
        ...piece.candles.map(c => block(c, c.highY, c.lowY)),
        ...piece.volumes.map(v => block(v, v.topY, v.baseY)),
        ...standingIn(piece).map(b => block({ from: b.position, to: b.position, x: b.x, halfWidth: b.halfWidth }, b.top, b.foot)),
    ];
}

// Whether a position is in one of `stretches`, which share none.
function within(stretches: readonly { readonly from: number; readonly to: number }[]): (position: number) => boolean {
    const own = stretches.toSorted((a, b) => a.from - b.from);
    const starts = own.map(s => s.from);
    return position => {
        const i = lowerBound(starts, position);
        const before = own[i - 1];
        return starts[i] === position || (before !== undefined && position <= before.to);
    };
}

/** Where the Levels of a panel's Stacks stand, by series. */
export function standingStacks(definition: ChartDefinition, { series }: PanelScene): ReadonlyMap<string, StandingStack> {
    const visible = series.map(piece => seriesOf(definition, piece.id));
    const stacks = new Map<string, StandingStack>();
    return new Map(series.filter(p => p.stacked).map(piece => {
        const s = seriesOf(definition, piece.id);
        const name = String(s.stack);
        const stands = stacks.get(name) ?? standingLevels(defined(stackOf(visible, s, definition.series), `the stack of '${s.id}'`));
        stacks.set(name, stands);
        return [s.id, stands] as const;
    }));
}

/** Where a point stands in a scene's terms: along the positions, and along the values. */
export interface Place {
    readonly x: number;
    readonly y: number;
}

const pixels = new WeakMap<ChartScene, ReadonlyMap<number, number>>();

/** Where each position of a scene stands, in its terms: found once for all that is drawn over it. */
export function pixelsOf(scene: ChartScene): ReadonlyMap<number, number> {
    const kept = pixels.get(scene);
    const own = kept === undefined ? new Map(scene.positions) : kept;
    pixels.set(scene, own);
    return own;
}

/** Where each point of a series stands in a panel, in the scene's terms, or `null` for a gap and for one the axes do not show. */
export function placer(definition: ChartDefinition, s: ChartSeries, panel: PanelScene, scene: ChartScene, standing?: StandingStack): (index: number) => Place | null {
    const across = pixelsOf(scene);
    const axis = s.axis === 'right' ? panel.right : panel.left;
    const ends = standing === undefined ? undefined : new Map(defined(standing.series.get(s.id), `'${s.id}' in its stack`).points.filter(p => p.own).map(p => [p.point, p.end]));
    return index => {
        const point = elementAt(s.points, index);
        const x = across.get(point.x);
        const value = ends !== undefined ? ends.get(index) : point.y === null ? undefined : heightOfPoint(s, definition.axis, index);
        return x === undefined || value === undefined || axis === null || !onAxis(axis, value) ? null : { x, y: yOf(axis, value, panel.plot) };
    };
}
