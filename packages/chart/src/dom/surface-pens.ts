// What a surface's faces are painted with (ADR-0967): as SVG markup, which a file is written in and a small surface is drawn as, or on a canvas, which a
// surface of many faces turns fast enough on. Both are told the same areas, lines and dots in the same order and by the same classes, so the stylesheet
// says what each looks like whichever draws it, and the two are one picture.
import { elementAt } from '../must';
import { f1 } from './surface-drawing';
import { element } from './svg-markup';

/** What paints a surface's faces, the farthest first. Places are indices into the drawing's own. */
export interface SurfacePen {
    /** A face, or the ground of one that is cut: its outline. `sealed` where no line is drawn along it, so that nothing shows between it and the next. */
    face: (cls: string, outline: readonly number[], sealed: boolean) => void;
    /** Part of a face, over its ground. */
    area: (cls: string, loops: readonly (readonly number[])[], sealed: boolean) => void;
    /** Neighbouring faces of one colour as one, between the places along its one side and those along its other; sealed. */
    strip: (cls: string, one: readonly number[], other: readonly number[]) => void;
    /** Lines, each from place to place. */
    line: (cls: string, runs: readonly (readonly number[])[]) => void;
    /** A dot at a place, which is a node's where `node` counts it. */
    dot: (cls: string, at: number, r: number, node: number | null) => void;
}

// How far, in pixels, a sealed area reaches over its edge: two areas drawn beside one another are each blended with what lies under them along the edge they
// share, which would show there as a hair line.
const seal = 0.4;

// The places of a loop on the screen, moved out from its middle where it is sealed.
function placed(xy: Float64Array, loop: readonly number[], sealed: boolean): readonly (readonly [number, number])[] {
    const at = loop.map((k): readonly [number, number] => [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)]);
    if (!sealed) {
        return at;
    }
    const [cx, cy] = [at.reduce((s, p) => s + p[0], 0) / at.length, at.reduce((s, p) => s + p[1], 0) / at.length];
    return at.map(([x, y]) => {
        const far = Math.hypot(x - cx, y - cy);
        return far === 0 ? [x, y] : [x + (x - cx) / far * seal, y + (y - cy) / far * seal];
    });
}

// How a place moves to reach over an edge, away from another.
const away = (p: readonly [number, number], from: readonly [number, number]): readonly [number, number] => {
    const far = Math.hypot(p[0] - from[0], p[1] - from[1]);
    return far === 0 ? [0, 0] : [(p[0] - from[0]) / far * seal, (p[1] - from[1]) / far * seal];
};

// A strip's outline on the screen, moved out across it, and along it at its two ends.
function striped(xy: Float64Array, one: readonly number[], other: readonly number[]): readonly (readonly [number, number])[] {
    const at = (k: number): readonly [number, number] => [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)];
    const side = (of: readonly number[], across: readonly number[]): (readonly [number, number])[] => of.map((k, i) => {
        const p = at(k);
        const out = away(p, at(elementAt(across, i)));
        const on = i === 0 ? away(p, at(elementAt(of, 1))) : i === of.length - 1 ? away(p, at(elementAt(of, i - 1))) : [0, 0] as const;
        return [p[0] + out[0] + on[0], p[1] + out[1] + on[1]];
    });
    return [...side(one, other), ...side(other, one).toReversed()];
}

const run = (at: readonly (readonly [number, number])[]): string => at.map(p => `${f1(p[0])},${f1(p[1])}`).join('L');

/** Writes SVG markup, `xy` holding where each place is on the screen, two numbers each. */
export class SvgPen implements SurfacePen {
    readonly #xy: Float64Array;
    readonly #written: string[] = [];

    constructor(xy: Float64Array) {
        this.#xy = xy;
    }

    get markup(): string {
        return this.#written.join('');
    }

    face(cls: string, outline: readonly number[], sealed: boolean): void {
        this.#written.push(element('polygon', [['points', placed(this.#xy, outline, sealed).map(p => `${f1(p[0])},${f1(p[1])}`).join(' ')], ['class', cls]]));
    }

    area(cls: string, loops: readonly (readonly number[])[], sealed: boolean): void {
        this.#written.push(element('path', [['d', loops.map(loop => `M${run(placed(this.#xy, loop, sealed))}Z`).join('')], ['class', cls]]));
    }

    strip(cls: string, one: readonly number[], other: readonly number[]): void {
        this.#written.push(element('path', [['d', `M${run(striped(this.#xy, one, other))}Z`], ['class', cls]]));
    }

    line(cls: string, runs: readonly (readonly number[])[]): void {
        this.#written.push(element('path', [['d', runs.map(r => `M${run(placed(this.#xy, r, false))}`).join('')], ['class', cls]]));
    }

    dot(cls: string, at: number, r: number, node: number | null): void {
        this.#written.push(element('circle', [['cx', f1(elementAt(this.#xy, 2 * at))], ['cy', f1(elementAt(this.#xy, 2 * at + 1))], ['r', f1(r)], ['class', cls],
            ...(node === null ? [] : [['data-ex-node', String(node)] as const])]));
    }
}

/** What a class looks like, as the stylesheet resolves it. */
export interface Ink {
    readonly fill: string | null;
    readonly stroke: string | null;
    readonly width: number;
    /** How much of the fill and of the stroke is seen, 0 to 1. */
    readonly fillAlpha: number;
    readonly strokeAlpha: number;
    readonly dash: readonly number[];
    readonly cap: CanvasLineCap;
    /** Whether the stroke lies under the fill. */
    readonly strokeFirst: boolean;
}

/** Paints on a canvas whose place (0, 0) is the drawing's, `inkOf` saying what a class looks like. */
export class CanvasPen implements SurfacePen {
    readonly #to: CanvasRenderingContext2D;
    readonly #xy: Float64Array;
    readonly #inkOf: (cls: string) => Ink;

    constructor(to: CanvasRenderingContext2D, xy: Float64Array, inkOf: (cls: string) => Ink) {
        this.#to = to;
        this.#xy = xy;
        this.#inkOf = inkOf;
        to.lineJoin = 'round';
    }

    #trace(loop: readonly number[], sealed: boolean, closed: boolean): void {
        const to = this.#to;
        const xy = this.#xy;
        if (sealed) {
            placed(xy, loop, true).forEach(([x, y], i) => {
                if (i === 0) {
                    to.moveTo(x, y);
                } else {
                    to.lineTo(x, y);
                }
            });
        } else {
            loop.forEach((k, i) => {
                const [x, y] = [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)];
                if (i === 0) {
                    to.moveTo(x, y);
                } else {
                    to.lineTo(x, y);
                }
            });
        }
        if (closed) {
            to.closePath();
        }
    }

    #ink(cls: string, fills: boolean): void {
        const to = this.#to;
        const ink = this.#inkOf(cls);
        const stroke = (): void => {
            if (ink.stroke !== null && ink.width > 0) {
                to.globalAlpha = ink.strokeAlpha;
                to.strokeStyle = ink.stroke;
                to.lineWidth = ink.width;
                to.setLineDash([...ink.dash]);
                to.lineCap = ink.cap;
                to.stroke();
            }
        };
        if (ink.strokeFirst) {
            stroke();
        }
        if (fills && ink.fill !== null) {
            to.globalAlpha = ink.fillAlpha;
            to.fillStyle = ink.fill;
            to.fill();
        }
        if (!ink.strokeFirst) {
            stroke();
        }
    }

    face(cls: string, outline: readonly number[], sealed: boolean): void {
        this.#to.beginPath();
        this.#trace(outline, sealed, true);
        this.#ink(cls, true);
    }

    area(cls: string, loops: readonly (readonly number[])[], sealed: boolean): void {
        this.#to.beginPath();
        for (const loop of loops) {
            this.#trace(loop, sealed, true);
        }
        this.#ink(cls, true);
    }

    strip(cls: string, one: readonly number[], other: readonly number[]): void {
        const to = this.#to;
        to.beginPath();
        striped(this.#xy, one, other).forEach(([x, y], i) => {
            if (i === 0) {
                to.moveTo(x, y);
            } else {
                to.lineTo(x, y);
            }
        });
        to.closePath();
        this.#ink(cls, true);
    }

    line(cls: string, runs: readonly (readonly number[])[]): void {
        this.#to.beginPath();
        for (const r of runs) {
            this.#trace(r, false, false);
        }
        this.#ink(cls, false);
    }

    dot(cls: string, at: number, r: number): void {
        this.#to.beginPath();
        this.#to.arc(elementAt(this.#xy, 2 * at), elementAt(this.#xy, 2 * at + 1), r, 0, 2 * Math.PI);
        this.#ink(cls, true);
    }
}

// A computed style's colour, and its number.
const colourSaid = (value: string): string | null => (value === '' || value === 'none' ? null : value);

function numberSaid(value: string, unset: number): number {
    const read = Number.parseFloat(value);
    return Number.isFinite(read) ? read : unset;
}

/**
 * Reads what the classes of a surface's faces look like, from an element of each kept beside the drawing where nothing of it is seen. The colours are the
 * page's own (Visual Tokens, a dark scheme, a Chrome's theme), so they may change with no word from it: each element has a transition, which the browser begins
 * and says so as soon as its colour is another, and the drawing is then painted again. It has its new colour from its first moment (`step-start`), so what is
 * read then is never the colour before.
 */
export class SurfaceInks {
    readonly #group: SVGGElement;
    #read = new Map<string, Ink>();

    constructor(group: SVGGElement) {
        this.#group = group;
    }

    /** Reads them anew when they are next asked for. */
    forget(): void {
        this.#read = new Map();
    }

    readonly inkOf = (cls: string): Ink => {
        const known = this.#read.get(cls);
        if (known !== undefined) {
            return known;
        }
        const kept = [...this.#group.children].find(c => c.getAttribute('class') === cls);
        const probe = kept === undefined ? this.#group.appendChild(document.createElementNS(this.#group.namespaceURI, 'path')) : kept;
        probe.setAttribute('class', cls);
        const style = getComputedStyle(probe);
        const ink: Ink = {
            fill: colourSaid(style.fill), stroke: colourSaid(style.stroke), width: numberSaid(style.strokeWidth, 1),
            fillAlpha: numberSaid(style.opacity, 1) * numberSaid(style.fillOpacity, 1), strokeAlpha: numberSaid(style.opacity, 1) * numberSaid(style.strokeOpacity, 1),
            dash: style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(/[ ,]+/).map(d => numberSaid(d, 0)).filter(d => d > 0),
            cap: style.strokeLinecap === 'square' || style.strokeLinecap === 'round' ? style.strokeLinecap : 'butt',
            strokeFirst: style.paintOrder.startsWith('stroke'),
        };
        this.#read.set(cls, ink);
        return ink;
    };
}
