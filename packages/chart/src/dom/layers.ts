// The transparent layers over a drawing that take the pointer (ADR-0255), and the drawing's own nodes.
import { n } from './svg-markup';
import type { Pixel } from './chart-gestures';

/** SVG's namespace. */
export const svgNs = 'http://www.w3.org/2000/svg';

/** Places a layer over the drawing, carrying the offsets an event's own are added to. */
export function placeLayer(layer: HTMLElement, { x, y, width, height }: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): void {
    layer.setAttribute('data-ex-x', n(x));
    layer.setAttribute('data-ex-y', n(y));
    layer.style.cssText = `left:${n(x)}px;top:${n(y)}px;width:${n(width)}px;height:${n(height)}px`;
}

/** Where on the drawing an event over one of its layers is. */
export function pixelOn(layer: Element, event: MouseEvent): Pixel {
    const [left, top] = [Number(layer.getAttribute('data-ex-x')), Number(layer.getAttribute('data-ex-y'))];
    if (!Number.isFinite(left) || !Number.isFinite(top)) {
        throw new Error('Internal: a layer over the drawing carries no offsets of its own.');
    }
    return { x: left + event.offsetX, y: top + event.offsetY };
}

/** SVG markup parsed in SVG's namespace, as the nodes it is. */
export function svgNodes(markup: string): readonly ChildNode[] {
    if (markup === '') {
        return [];
    }
    const holder = document.createElementNS(svgNs, 'g');
    holder.innerHTML = markup;
    return [...holder.childNodes];
}
