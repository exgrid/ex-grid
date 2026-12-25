// What a wheel turned and two fingers did, in the terms a chart is zoomed in (ADR-0933): how much of its window is left, and how far along it is moved.
// Nothing here knows a chart.
import { unreachable } from '../must';
import type { Stretch, ZoomAxes, ZoomAxis, ZoomShares, ZoomWindow } from '../zoom';

/** What a chart leaves of the wheel and the pinch to the browser (ADR-0933). */
export type ChartZoom = 'withCtrl' | 'wheel' | 'none';

/** What a turn of the wheel asks of a chart: a window `factor` as wide, or one moved `pixels` along its axis. */
export type WheelTurn = { readonly factor: number } | { readonly pixels: number };

/** A pixel of a chart. */
export interface Pixel {
    readonly x: number;
    readonly y: number;
}

/** Two fingers on a chart: what stood between them as they began, how wide the window then was, and how far apart they were. */
export interface Pinch {
    readonly axes: ZoomAxes;
    readonly at: { readonly along: number; readonly up: number };
    readonly width: { readonly along: number; readonly up: number };
    readonly apart: number;
}

/** A drag along the names under the plots: which pointer, where it was pressed, and the window it moves. */
export interface AlongDrag {
    readonly pointer: number;
    readonly pressed: Pixel;
    readonly axes: ZoomAxes;
    readonly window: ZoomWindow;
}

/** A drag on a Navigator (ADR-0934): the frame, one of its ends, or a frame drawn from where it was pressed. */
export interface FrameDrag {
    readonly pointer: number;
    readonly axes: ZoomAxes;
    readonly grip: 'frame' | 'from' | 'to' | 'draw';
    /** Where on the axis it was pressed, and where on the screen across. */
    readonly pressed: number;
    readonly pressedX: number;
    /** What was shown then, or what the press brought there. */
    readonly shown: Stretch;
    /** Whether anything came of it yet: of a press that draws nothing until it is moved, or a finger's that may be about to scroll the page. */
    readonly isBegun: boolean;
}

/** How far a press has to go, in pixels, to be one that draws a frame. */
export const drawsFrom = 4;

/** How long a wheel has to rest, in milliseconds, for its gesture to be over. */
export const wheelRests = 200;

/** How much wider one press of `-` makes a window, and `+` narrower. */
export const keyFactor = 1.5;

/** How much of a window one press of Shift with an arrow moves it by. */
export const keyShare = 0.2;

// A line and a page of a wheel that counts in them, in pixels.
const linePixels = 16;
const countsLines = 1;
const countsPages = 2;

// The furthest one event of a wheel zooms, as a power of e: a notch of a mouse is one step however many pixels its driver says.
const furthestStep = 0.2;

/**
 * What a turn of the wheel over a chart `height` high asks of it. With Ctrl or Cmd held, as a trackpad's pinch comes, it zooms; sideways, or with Shift
 * held, it moves the chart, where there is anywhere to move it to; and otherwise it is the page's, and `null`, unless the chart takes the plain wheel too.
 */
export function wheelTurn(event: WheelEvent, zoom: ChartZoom, isNarrowed: boolean, height: number): WheelTurn | null {
    const unit = event.deltaMode === countsLines ? linePixels : event.deltaMode === countsPages ? height : 1;
    // Windows and Linux leave a wheel turned with Shift held as one up or down, and a Mac turns it sideways.
    const lying = event.shiftKey && event.deltaX === 0;
    const [dx, dy] = lying ? [event.deltaY * unit, 0] : [event.deltaX * unit, event.deltaY * unit];
    if (zoom === 'none') {
        return null;
    }
    const held = event.ctrlKey || event.metaKey;
    if (held || (zoom === 'wheel' && Math.abs(dy) > Math.abs(dx))) {
        // A trackpad's pinch says a hundredth of what its fingers do, in many small events; a wheel says a notch in one.
        const step = (held ? event.deltaY * unit : dy) / (event.ctrlKey ? 100 : 500);
        return { factor: Math.exp(Math.max(-furthestStep, Math.min(furthestStep, step))) };
    }
    return isNarrowed && Math.abs(dx) > Math.abs(dy) ? { pixels: dx } : null;
}

/** The pixel halfway between two fingers, and how far apart they are: no nearer than they can be told apart. */
export function fingersAt(a: Pixel, b: Pixel): { readonly between: Pixel; readonly apart: number } {
    return { between: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, apart: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) };
}

/** Two fingers put down on `window`, `apart` from each other, about the place at `shares`. */
export function pinchFrom(axes: ZoomAxes, window: ZoomWindow, shares: ZoomShares, apart: number): Pinch {
    const { along, up } = window;
    return {
        axes, apart, at: { along: axes.along.at(along, shares.along), up: axes.up === null || up === null ? 0 : axes.up.at(up, shares.up) },
        width: { along: along.to - along.from, up: up === null ? 0 : up.to - up.from },
    };
}

/** The window the two fingers hold now, `apart` from each other about `shares`: what stood between them still does. */
export function pinched({ at, width, apart: before }: Pinch, axes: ZoomAxes, shares: ZoomShares, apart: number): ZoomWindow {
    const factor = before / apart;
    return { along: axes.along.placed(at.along, shares.along, width.along * factor), up: axes.up === null ? null : axes.up.placed(at.up, shares.up, width.up * factor) };
}

/** `window` stretched to `factor` of its width about the place at `shares`. */
export function zoomedAbout(axes: ZoomAxes, { along, up }: ZoomWindow, shares: ZoomShares, factor: number): ZoomWindow {
    return { along: axes.along.settled(axes.along.zoomed(along, shares.along, factor)), up: axes.up === null || up === null ? null : axes.up.zoomed(up, shares.up, factor) };
}

/** `window` moved along the positions' axis by `by` of its width. */
export function movedAlong(axes: ZoomAxes, { along, up }: ZoomWindow, by: number): ZoomWindow {
    return { along: axes.along.moved(along, by), up };
}

/** What a drag on a Navigator shows with its pointer at `at`: the frame at its width, or an end of it at the pointer, whatever of the two was pressed. */
export function framed({ grip, pressed, shown }: Pick<FrameDrag, 'grip' | 'pressed' | 'shown'>, along: ZoomAxis, at: number): Stretch {
    switch (grip) {
        case 'frame': {
            const width = shown.to - shown.from;
            return along.placed(at, (pressed - shown.from) / width, width);
        }
        case 'draw':
            return along.stretched({ from: pressed, to: pressed }, at < pressed ? 'from' : 'to', at);
        case 'from':
        case 'to':
            return along.stretched(shown, grip, shown[grip] + at - pressed);
        default:
            return unreachable(grip);
    }
}

/** What a key does to an end of a Navigator's frame, or `null` for one that does nothing there: a slider's keys (WAI-ARIA APG). */
export function steppedBy(key: string, along: ZoomAxis, shown: Stretch, end: keyof Stretch): Stretch | null {
    const page = Math.max(1, Math.round(along.steps / 10));
    switch (key) {
        case 'ArrowRight':
        case 'ArrowUp':
            return along.stepped(shown, end, 1);
        case 'ArrowLeft':
        case 'ArrowDown':
            return along.stepped(shown, end, -1);
        case 'PageUp':
            return along.stepped(shown, end, page);
        case 'PageDown':
            return along.stepped(shown, end, -page);
        case 'Home':
            return along.stretched(shown, end, along.whole.from);
        case 'End':
            return along.stretched(shown, end, along.whole.to);
        default:
            return null;
    }
}

/** Whether a gesture begun on `one` goes on on `other`: a place on each axis of the one is that place on the other's. */
export function goesOn(one: ZoomAxes, other: ZoomAxes): boolean {
    return one === other || (one.along.isLike(other.along) && (one.up === null || other.up === null ? one.up === other.up : one.up.isLike(other.up)));
}
