// The elements of a Cell Bar and a Cell Icon (ADR-0771), of a Cell Sparkline (ADR-0956) and of a Cell Mark (ADR-0775): out of flow in the cell, told to no
// reader (the cell's name says what the icon and the mark do), with no listener. Colours and shares are the Consumer's data, written through the CSSOM (ADR-0590).

import type { CellBar, CellIcon, CellIconPath, CellMark, CellSparkline } from '../cells/cell-drawing';
import { writeStyle } from './own-styles';

const svgNamespace = 'http://www.w3.org/2000/svg';

const hex = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`;

/** The elements of `bar`: the bar where it has a length, then its axis. */
export function barElements(document: Document, bar: CellBar): HTMLElement[] {
    const elements: HTMLElement[] = [];
    if (bar.to > bar.from) {
        const band = document.createElement('span');
        band.className = 'ex-cell-bar';
        if (bar.fade !== undefined) band.setAttribute('data-ex-fade', bar.fade);
        writeStyle(band, `--ex-cell-bar-from: ${bar.from}; --ex-cell-bar-to: ${bar.to}; --ex-cell-bar-color: ${hex(bar.colour)}`
            + (bar.borderColour === undefined ? '' : `; --ex-cell-bar-border: ${hex(bar.borderColour)}`));
        elements.push(band);
    }
    if (bar.axis !== undefined) {
        const axis = document.createElement('span');
        axis.className = 'ex-cell-bar-axis';
        writeStyle(axis, `--ex-cell-bar-from: ${bar.axis.at}; --ex-cell-bar-color: ${hex(bar.axis.colour)}`);
        elements.push(axis);
    }
    for (const element of elements) element.setAttribute('aria-hidden', 'true');
    return elements;
}

/** The drawing of `icon`, in its box of 16 by 16. */
export function iconElement(document: Document, icon: CellIcon): SVGSVGElement {
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('class', 'ex-cell-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(...icon.paths.map(path => pathElement(document, path)));
    return svg;
}

function pathElement(document: Document, { d, fill, stroke, strokeWidth }: CellIconPath): SVGPathElement {
    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill !== undefined ? hex(fill) : stroke === undefined ? 'currentColor' : 'none');
    if (stroke !== undefined) {
        path.setAttribute('stroke', hex(stroke));
        if (strokeWidth !== undefined) path.setAttribute('stroke-width', String(strokeWidth));
    }
    return path;
}

/** The drawing of `sparkline`, its box stretched over the cell, or over the width it names `leftPx` from where the text would begin. */
export function sparklineElement(document: Document, { paths, widthPx }: CellSparkline, leftPx: number): SVGSVGElement {
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('class', widthPx === undefined ? 'ex-cell-sparkline' : 'ex-cell-sparkline ex-cell-sparkline-beside');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    if (widthPx !== undefined) writeStyle(svg, `--ex-cell-sparkline-width: ${widthPx}px; --ex-cell-sparkline-left: ${leftPx}px`);
    svg.append(...paths.map(path => pathElement(document, path)));
    return svg;
}

/** The triangle of `mark`. */
export function markElement(document: Document, mark: CellMark): HTMLElement {
    const corner = document.createElement('span');
    corner.className = 'ex-cell-mark';
    corner.setAttribute('aria-hidden', 'true');
    writeStyle(corner, `--ex-cell-mark-color: ${hex(mark.colour)}`);
    return corner;
}
