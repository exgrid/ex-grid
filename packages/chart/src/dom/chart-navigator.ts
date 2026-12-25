// The Navigator (ADR-0934): the whole of a chart drawn small under its plots, and on it a frame round what they show. It draws, and says what a pointer or the
// keyboard is on; what that does to the range is the chart's.
import type { Box } from '../metrics';
import type { ChartScene } from '../scene';
import { elementAt } from '../must';
import type { Stretch, ZoomAxis } from '../zoom';
import { navigatorMarkup, underMarkup } from './chart-drawing';
import { pixelOn, placeLayer, svgNodes, svgNs } from './layers';
import { element as markup, n } from './svg-markup';

/** What a pointer takes hold of: an end of the frame, the frame, or the strip beside it. */
export type NavigatorPart = keyof Stretch | 'frame' | 'beside';

/** What a Navigator shows. */
export interface NavigatorView {
    /** The chart laid out with nothing narrowed. */
    readonly scene: ChartScene;
    /** What it is narrowed along. */
    readonly along: ZoomAxis;
    /** The room what is shown takes on it. */
    readonly shown: Stretch;
    /** The ends of what is shown, as they are written. */
    readonly said: { readonly from: string; readonly to: string };
    /** What the strip and its two ends are called. */
    readonly words: { readonly strip: string; readonly from: string; readonly to: string };
    /** Whether the values along the axis are written under it: names are under the plots already. */
    readonly writes: boolean;
    readonly width: number;
    readonly lineHeight: number;
}

// The least a finger finds (WCAG 2.5.8), in pixels, and how much of a handle lies inside the frame, where that is wide enough.
const handleWidth = 24;
const handleInside = handleWidth / 2;

const ends = ['from', 'to'] as const;

/** The strip under a chart's plots. Its elements stay the ones they are while it stands, whatever it shows: a handle keeps the keyboard. */
export class ChartNavigator {
    readonly element: HTMLDivElement;
    readonly #svg: SVGSVGElement;
    readonly #hit: HTMLDivElement;
    readonly #frame: HTMLDivElement;
    readonly #handles: Readonly<Record<keyof Stretch, HTMLDivElement>>;
    #view: NavigatorView | null = null;
    // The marks and the ticks last drawn, and what they were drawn from: a window that moves leaves them as they are.
    #marks: { readonly from: readonly unknown[]; readonly nodes: readonly ChildNode[] } | null = null;
    #window: { readonly markup: string; readonly nodes: readonly ChildNode[] } = { markup: '', nodes: [] };

    constructor() {
        this.element = layer('ex-chart-navigator');
        this.element.setAttribute('role', 'group');
        this.#svg = document.createElementNS(svgNs, 'svg');
        this.#svg.setAttribute('class', 'ex-chart-navigator-svg');
        this.#svg.setAttribute('aria-hidden', 'true');
        this.#hit = layer('ex-chart-navigator-hit');
        this.#frame = layer('ex-chart-navigator-frame');
        this.#handles = { from: handle('from'), to: handle('to') };
        this.element.append(this.#svg, this.#hit, this.#frame, this.#handles.from, this.#handles.to);
    }

    /** Draws `view`, rewriting only what changed. */
    show(view: NavigatorView): void {
        this.#view = view;
        const { shown, said, words, width, lineHeight } = view;
        const [height, foot] = [this.#height, writesTicks(view) ? lineHeight * 1.3 + (isInGroups(view.scene) ? groupsAway : 0) : 0];
        this.element.setAttribute('aria-label', words.strip);
        this.element.style.cssText = `width:${n(width)}px;height:${n(height + foot)}px`;
        this.#svg.setAttribute('width', n(width));
        this.#svg.setAttribute('height', n(height + foot));
        this.#showMarks(view);

        const { plot } = elementAt(view.scene.panels, 0);
        const room = this.#room;
        const [start, end] = [this.#pixelAt(shown.from) - room, this.#pixelAt(shown.to) + room];
        const drawn = windowMarkup({ left: plot.x, right: plot.x + plot.width }, { from: start, to: end }, height, lineHeight);
        if (drawn !== this.#window.markup) {
            this.#window.nodes.forEach(node => { node.remove(); });
            this.#window = { markup: drawn, nodes: svgNodes(drawn) };
            this.#svg.append(...this.#window.nodes);
        }

        placeLayer(this.#hit, { x: plot.x, y: 0, width: plot.width, height });
        const isWhole = this.isWhole;
        this.#hit.classList.toggle('ex-chart-navigator-whole', isWhole);
        this.#frame.hidden = isWhole;
        placeLayer(this.#frame, { x: start, y: 0, width: end - start, height });
        for (const own of ends) {
            const held = this.#handles[own];
            placeLayer(held, handleBox(own, start, end, width, height));
            held.setAttribute('aria-label', words[own]);
            held.setAttribute('aria-valuenow', String(Math.round(100 * this.#shareOf(shown[own]))));
            held.setAttribute('aria-valuetext', said[own]);
        }
    }

    /** Whether the frame is round everything there is. */
    get isWhole(): boolean {
        const { shown, along: { whole } } = this.#shownView;
        return sameEnd(shown.from, whole.from, whole) && sameEnd(shown.to, whole.to, whole);
    }

    /** What of the strip an event is on, or `null` for one elsewhere. */
    partAt({ target }: Event): NavigatorPart | null {
        return target === this.#handles.from ? 'from' : target === this.#handles.to ? 'to' : target === this.#frame ? 'frame' : target === this.#hit ? 'beside' : null;
    }

    /** Where on the axis an event over the strip is. */
    placeAt(event: MouseEvent): number {
        const { target } = event;
        const { left, length } = this.#track;
        const { along } = this.#shownView;
        const over = target instanceof Element && this.element.contains(target) ? target : this.#hit;
        return along.at(along.whole, length <= 0 ? 0.5 : Math.max(0, Math.min(1, (pixelOn(over, event).x - left) / length)));
    }

    /** Has the pointer that pressed `part` heard on the strip until it is let go, wherever it goes: on the layer that stays where it is. */
    hold(pointer: number, part: NavigatorPart): void {
        this.#hit.setPointerCapture(pointer);
        this.#hit.classList.add(part === 'frame' ? 'ex-chart-navigator-moving' : 'ex-chart-navigator-sizing');
    }

    /** The pointer is let go. */
    release(): void {
        this.#hit.classList.remove('ex-chart-navigator-moving', 'ex-chart-navigator-sizing');
    }

    get #shownView(): NavigatorView {
        if (this.#view === null) {
            throw new Error('Internal: a Navigator is asked about before it shows anything.');
        }
        return this.#view;
    }

    // How high the strip is without what is written under it.
    get #height(): number {
        return Math.round(this.#shownView.lineHeight * 2.5);
    }

    // The axis on the strip, in pixels: from the first position to the last, half a bar inside its edges where bars are drawn.
    get #track(): { readonly left: number; readonly length: number } {
        const { plot } = elementAt(this.#shownView.scene.panels, 0);
        const inset = this.#inset;
        return { left: plot.x + inset, length: Math.max(0, plot.width - 2 * inset) };
    }

    get #inset(): number {
        const { scene, along } = this.#shownView;
        return along.isOfCells ? 0 : scene.xInset;
    }

    // What the bar at an end of the frame takes beyond its position: the frame holds it whole, as the plots do.
    get #room(): number {
        const { scene, along } = this.#shownView;
        const held = along.spanOf(scene.xFrom, scene.xTo);
        return this.#inset * (this.#shareOf(held.to) - this.#shareOf(held.from));
    }

    #shareOf(at: number): number {
        const { whole } = this.#shownView.along;
        return (at - whole.from) / (whole.to - whole.from);
    }

    #pixelAt(at: number): number {
        const { left, length } = this.#track;
        return left + this.#shareOf(at) * length;
    }

    // The marks, flattened, and squeezed into the part of the axis they are of, where the chart holds no more than that (ADR-0344).
    #showMarks(view: NavigatorView): void {
        const { scene, along, lineHeight } = view;
        const { left } = this.#track;
        const held = along.spanOf(scene.xFrom, scene.xTo);
        const [start, wide] = [this.#pixelAt(held.from), this.#shareOf(held.to) - this.#shareOf(held.from)];
        const from = [scene, start, wide, lineHeight, view.writes];
        if (this.#marks !== null && from.every((v, i) => v === this.#marks?.from[i])) {
            return;
        }
        const height = this.#height;
        const { plot } = elementAt(scene.panels, 0);
        const flat = plot.height <= 0 ? 1 : (height - 2 * margin) / plot.height;
        const ticks = writesTicks(view) && wide > 0.999 ? writtenUnder({ x: plot.x, y: 0, width: plot.width, height }, scene, lineHeight) : '';
        this.#marks?.nodes.forEach(node => { node.remove(); });
        const nodes = svgNodes(markup('g', [['class', 'ex-chart-navigator-marks'],
            ['transform', `matrix(${String(wide)} 0 0 ${String(flat)} ${String(start - left * wide)} ${String(margin - plot.y * flat)})`]], navigatorMarkup(scene, lineHeight)) + ticks);
        this.#svg.prepend(...nodes);
        this.#marks = { from, nodes };
    }
}

function layer(className: string): HTMLDivElement {
    const made = document.createElement('div');
    made.className = className;
    return made;
}

function handle(end: keyof Stretch): HTMLDivElement {
    const made = layer(`ex-chart-navigator-handle ex-chart-navigator-${end}`);
    made.setAttribute('role', 'slider');
    made.tabIndex = 0;
    made.setAttribute('aria-valuemin', '0');
    made.setAttribute('aria-valuemax', '100');
    return made;
}

const box = (className: string, x: number, y: number, width: number, height: number, more: readonly (readonly [string, string])[] = []): string =>
    markup('rect', [['class', className], ['x', n(x)], ['y', n(y)], ['width', n(Math.max(0, width))], ['height', n(height)], ...more]);

// Room over the highest mark and under the lowest, in pixels.
const margin = 2;

// How far below the strip the line over a year's name lies, in pixels.
const groupsAway = 3;

const sameEnd = (a: number, b: number, { from, to }: Stretch): boolean => Math.abs(a - b) <= (to - from) * 1e-9;

const isInGroups = ({ xGroups }: ChartScene): boolean => xGroups.length > 1;

// What is written under the strip: the days, the months or the years where the ticks stand in more than one, whose own parts say nothing here without them
// (ADR-0816, ADR-0946), each under a line as long as it is; else the ticks.
function writtenUnder(strip: Box, scene: ChartScene, lineHeight: number): string {
    return isInGroups(scene) ? underMarkup(strip, [], scene.xGroups.map(group => ({ ...group, away: groupsAway })), lineHeight, 0) : underMarkup(strip, scene.xTicks, [], lineHeight, 0);
}

// Whether anything is written under the strip. A slanted text takes room it has not.
const writesTicks = ({ writes, scene: { xTicks, xAngle } }: NavigatorView): boolean => writes && xAngle === 0 && xTicks.some(([, , label]) => label !== null);

// A handle's box, as wide as a finger needs: past the frame, further into it at the chart's edge, and no further than leaves a third of the frame to be moved by. At
// the edge a narrow frame's handle is the narrower for it, since the last month is where a period puts the frame.
function handleBox(end: keyof Stretch, start: number, stop: number, width: number, height: number): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    const past = Math.max(0, end === 'from' ? start : width - stop);
    const inside = Math.min(Math.max(handleInside, handleWidth - past), (stop - start) / 3);
    const wide = Math.min(handleWidth, past + inside);
    return { x: end === 'from' ? start + inside - wide : stop - inside, y: 0, width: wide, height };
}

// The frame round what is shown, a shade over the rest, and a grip on either end.
function windowMarkup(track: { readonly left: number; readonly right: number }, { from, to }: Stretch, height: number, lineHeight: number): string {
    const grip = (x: number): string => {
        const [half, high] = [lineHeight * 0.2, lineHeight * 0.9];
        const top = (height - high) / 2;
        const line = (at: number): string => `M${n(at)},${n(top + high * 0.28)}v${n(high * 0.44)}`;
        return box('ex-chart-navigator-grip', x - half, top, 2 * half, high, [['rx', '2']])
            + markup('path', [['class', 'ex-chart-navigator-grip-lines'], ['d', line(x - 1.5) + line(x + 1.5)]]);
    };
    return box('ex-chart-navigator-track', track.left, 0.5, track.right - track.left, height - 1) + box('ex-chart-navigator-beyond', track.left, 0, from - track.left, height) + box('ex-chart-navigator-beyond', to, 0, track.right - to, height)
        + box('ex-chart-navigator-border', from, 0.5, to - from, height - 1) + grip(from) + grip(to);
}
