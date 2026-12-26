// A chart's marks on their way (ADR-0963): the clock of a change and of the first drawing, and which parts of a drawing go with it. It writes in the browser's animation
// frames and reads no layout, and what is drawn once it is over is what would have been drawn without it.
import type { ChartDefinition } from '../definition';
import type { ChartSeries } from '../model';
import { eased, passage, usualMotion, type ChartMotion, type Passage } from '../motion';
import type { ChartScene } from '../scene';
import { arcOutline } from './arcs';
import type { DrawingPart } from './chart-drawing';
import { element, n } from './svg-markup';

// A change from what was shown to what is, or the first drawing.
type Way = { readonly as: 'opening' } | { readonly as: 'change'; readonly from: ChartDefinition; readonly to: ChartDefinition; readonly at: Passage };

/** What a {@link ChartMover} moves. */
export interface Moved {
    readonly root: HTMLElement;
    /** Draws the frame the mover is at. */
    readonly draw: () => void;
    /** Draws the chart as it is, once it is there. */
    readonly rest: () => void;
}

// The parts that say a value by where they are, how long, how high or at what angle.
const marks: ReadonlySet<string> = new Set(['areas', 'joins', 'series', 'volume', 'targets', 'totals', 'slices']);

// What a first drawing is uncovered on: the frame, and what is written of it.
const frame: ReadonlySet<string> = new Set([
    'axes', 'rings', 'dials', 'circles', 'scales', 'ground', 'legend', 'colour', 'size', 'events', 'event-stems', 'reference-bands', 'references', 'reference-labels', 'left-out',
]);

const kindOf = ({ key }: DrawingPart): string => key.split(':', 1).join('');

/** Whether a part goes with a change of the values. */
export const isMark = (part: DrawingPart): boolean => marks.has(kindOf(part));

/**
 * `parts`, those of `scene`, with every mark drawn as `between` has it: what is written, and what it is read against, stands as it is. A mark whose old value stands beyond the
 * axes is cut there, by a clip named `id` with `margin` around the plots for one that stands at an edge.
 */
export function partsBetween(parts: readonly DrawingPart[], between: readonly DrawingPart[], { panels }: ChartScene, id: string, margin: number): readonly DrawingPart[] {
    const drawn = new Map(between.map(p => [p.key, p.markup] as const));
    const plots = panels.filter(p => p.left !== null || p.right !== null).map(p => p.plot);
    const outline = plots.map(({ x, y, width, height }) => `M${n(x - margin)},${n(y - margin)}h${n(width + 2 * margin)}v${n(height + 2 * margin)}h${n(-width - 2 * margin)}Z`).join('');
    return [
        ...(plots.length === 0 ? [] : [clipOf(id, outline)]),
        ...parts.map(part => {
            const own = drawn.get(part.key);
            return !isMark(part) ? part : own === undefined || own === '' ? { ...part, markup: '' } : plots.length === 0 ? { ...part, markup: own } : clipped(part, own, id);
        }),
    ];
}

const clipOf = (id: string, d: string): DrawingPart => ({ key: 'clip', markup: element('clipPath', [['id', id]], element('path', [['d', d]])) });

const clipped = (part: DrawingPart, markup: string, id: string): DrawingPart => ({ ...part, markup: element('g', [['clip-path', `url(#${id})`]], markup) });

/** `parts` uncovered as far as `share` of the way along the axis, or around the middle, by a clip named `id`. */
export function partsUncovered(parts: readonly DrawingPart[], scene: ChartScene, share: number, id: string, size: { readonly width: number; readonly height: number }): readonly DrawingPart[] {
    // Around a middle a name stands beside its mark's place wherever the mark is, and elsewhere what is written goes with its mark.
    const isAround = scene.round !== null || scene.gauge !== null || scene.polar !== null;
    const isCovered = (part: DrawingPart): boolean => part.markup !== '' && (isAround ? isMark(part) : !frame.has(kindOf(part)));
    return [
        clipOf(id, outlineUncovered(scene, share, size)),
        ...parts.map(part => (isCovered(part) ? clipped(part, part.markup, id) : part)),
    ];
}

const sector = (middle: { readonly x: number; readonly y: number }, outer: number, from: number, to: number): string => arcOutline(middle, { from, to, inner: 0, outer });

function outlineUncovered({ circles, gauge, polar, stages, panels, down, rises }: ChartScene, share: number, { width, height }: { readonly width: number; readonly height: number }): string {
    if (gauge !== null) {
        const { begins, ends } = gauge;
        return gauge.dials.map(({ middle, rim }) => sector(middle, rim.radius + 1, begins, begins + share * (ends - begins))).join('');
    }
    if (polar !== null) {
        return sector(polar.centre, Math.hypot(width, height), 0, share);
    }
    if (circles.length > 0) {
        return circles.map(circle => sector(circle, circle.radius + 1, 0, share)).join('');
    }
    // Along the axis, whichever way it runs: across the chart, down it, or up it where the numbers down the side rise.
    const runsDown = stages === null ? down : stages.down;
    const [first, last] = panels.reduce(([low, high], { plot }) => (runsDown ? [Math.min(low, plot.y), Math.max(high, plot.y + plot.height)] : [Math.min(low, plot.x), Math.max(high, plot.x + plot.width)]),
        [Infinity, -Infinity]);
    const [to, back] = [first + share * (last - first), last - share * (last - first)];
    return !runsDown ? `M0,0H${n(to)}V${n(height)}H0Z` : rises ? `M0,${n(back)}H${n(width)}V${n(height)}H0Z` : `M0,0H${n(width)}V${n(to)}H0Z`;
}

// Everything a series says, one after another, its lists each with how long they are.
const saidOf = ({ id, kind, name, formatCode, points, bars, spans, interval, target }: ChartSeries): readonly unknown[] => [
    id, kind, name, formatCode, points.length, ...points.flatMap(p => [p.x, p.y]), bars.length, ...bars.flatMap(p => [p.x, p.open, p.high, p.low, p.close, p.volume]),
    spans?.length, ...(spans === undefined ? [] : spans.flatMap(p => [p.x, p.from, p.to])),
    interval?.bounds.length, ...(interval === undefined ? [] : interval.bounds.flatMap(p => [p.x, p.lower, p.upper])),
    target?.name, ...(target === undefined ? [] : target.values.flatMap(p => [p.x, p.value])),
];

const said = ({ axis, series }: ChartDefinition): readonly unknown[] => [axis.values, axis.labels.length, ...axis.labels, ...axis.groups.flat(), series.length, ...series.flatMap(saidOf)];

/** Whether two charts say the same values of the same series at the same places. */
function saySame(a: ChartDefinition, b: ChartDefinition): boolean {
    const [one, other] = [said(a), said(b)];
    return one.length === other.length && one.every((value, i) => value === other[i]);
}

/** The clock of a chart's motion: what it is on its way from and how far it is, a frame at a time. */
export class ChartMover {
    readonly #moved: Moved;
    #way: Way | null = null;
    #duration = usualMotion;
    // When the first frame was, and how much of the time had gone by the last.
    #since: number | null = null;
    #gone = 0;
    #stopFrame: (() => void) | null = null;
    #unhear: (() => void) | null = null;

    constructor(moved: Moved) {
        this.#moved = moved;
    }

    /** What is under way, or `null` where the chart is at rest. */
    get way(): 'opening' | 'change' | null {
        return this.#way === null ? null : this.#way.as;
    }

    /** The chart the marks are of now, `to` where they are not between two. */
    shown(to: ChartDefinition): ChartDefinition {
        return this.#way?.as === 'change' ? this.#way.at(this.share) : to;
    }

    /** How far they are, slow at both ends. */
    get share(): number {
        return eased(this.#gone);
    }

    /** Uncovers a chart that is drawn for the first time, where `motion` asks for it and the reader did not ask for less. */
    open(motion: ChartMotion | undefined): void {
        if (motion?.opening === true && this.#mayMove()) {
            this.#setOut({ as: 'opening' }, motion);
        }
    }

    /** Sets out from what is shown, or from `from` at rest, to `to`; at once there where nothing moves. */
    change(from: ChartDefinition, to: ChartDefinition, motion: ChartMotion | undefined, isLogarithmic: boolean): void {
        const way = this.#way;
        if (motion === undefined || !this.#mayMove()) {
            this.stop();
            return;
        }
        // What is being uncovered is at its place already, whatever its value now is.
        if (way?.as === 'opening') {
            return;
        }
        // A chart handed again with the values it is on its way to goes on as it was.
        const goesOn = way !== null && saySame(way.to, to);
        const start = way === null ? from : goesOn ? way.from : way.at(this.share);
        const at = passage(start, to, isLogarithmic);
        if (at === null) {
            this.stop();
        } else if (goesOn) {
            this.#way = { as: 'change', from: start, to, at };
        } else {
            this.#setOut({ as: 'change', from: start, to, at }, motion);
        }
    }

    /** Lets go of what is under way, and draws nothing. */
    stop(): void {
        this.#stopFrame?.();
        this.#unhear?.();
        [this.#way, this.#stopFrame, this.#unhear] = [null, null, null];
        this.#moved.root.classList.remove('ex-chart-moving');
    }

    #setOut(way: Way, { duration = usualMotion }: ChartMotion): void {
        this.stop();
        [this.#way, this.#duration, this.#since, this.#gone] = [way, duration, null, 0];
        this.#moved.root.classList.add('ex-chart-moving');
        // What is printed is the chart as it is.
        const view = this.#view;
        const arrive = (): void => { this.#arrive(); };
        view?.addEventListener('beforeprint', arrive);
        this.#unhear = () => { view?.removeEventListener('beforeprint', arrive); };
        this.#next();
    }

    #next(): void {
        const view = this.#view;
        if (view === null) {
            this.#arrive();
            return;
        }
        const frameAsked = view.requestAnimationFrame(now => { this.#step(now); });
        this.#stopFrame = () => { view.cancelAnimationFrame(frameAsked); };
    }

    #step(now: number): void {
        this.#since = this.#since === null ? now : this.#since;
        this.#gone = (now - this.#since) / this.#duration;
        if (this.#gone >= 1) {
            this.#arrive();
            return;
        }
        // A frame that cannot be drawn leaves no chart between two: it is drawn as it is, and the error is told.
        try {
            this.#moved.draw();
        } catch (error) {
            this.#arrive();
            throw error;
        }
        this.#next();
    }

    #arrive(): void {
        this.stop();
        this.#moved.rest();
    }

    get #view(): Window | null {
        return this.#moved.root.ownerDocument.defaultView;
    }

    // Whether anyone would see it move who did not ask for less. A browser that cannot say what they asked for moves nothing.
    #mayMove(): boolean {
        const view = this.#view;
        return view !== null && !view.document.hidden && typeof view.matchMedia === 'function' && !view.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
}
