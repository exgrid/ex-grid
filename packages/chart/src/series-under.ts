// Which series a pointer is on, and not merely nearest to (ADR-0931).
import { elementAt } from './must';
import { awayFromPiece, type PlacedPolar } from './polar-layout';
import { isInArea, standingIn, type PanelScene, type SeriesPiece } from './scene';
import type { DrawnPoint } from './series-drawing';

// A bar of nothing is a hairline, and an edge is as thin: this much beside one is still on it, in pixels.
const slack = 2;

/**
 * The series drawn at a point of a panel, or `null` beside all of them: the one whose line or mark is nearest within `reach`, since those are drawn over the rest,
 * then the one whose bar, box, candle or area holds the point. `x` goes along the positions and `y` along the values, as a panel is laid out where its positions run down.
 */
export function seriesUnder({ series }: PanelScene, x: number, y: number, reach: number): string | null {
    let [on, away]: [string | null, number] = [null, reach];
    for (const piece of series) {
        const own = awayFromLine(piece, x, y);
        // Of two as near the one drawn last is the one seen.
        if (own <= away) {
            [on, away] = [piece.id, own];
        }
    }
    if (on !== null) {
        return on;
    }
    const boxed = series.findLast(piece => isInBox(piece, x, y)) ?? series.find(({ areas }) => areas.some(area => isInArea(area, x, y)));
    return boxed === undefined ? null : boxed.id;
}

/** The series whose shape is nearest to a point around a middle within `reach`, or whose bar holds it (ADR-0960); `null` beside all of them. */
export function seriesAround(polar: PlacedPolar, x: number, y: number, reach: number): string | null {
    let [on, away]: [string | null, number] = [null, polar.as === 'bars' ? slack : reach];
    for (const piece of polar.pieces) {
        const own = awayFromPiece(polar, piece, x, y);
        if (own <= away) {
            [on, away] = [piece.seriesId, own];
        }
    }
    for (const { seriesId, lines, closed } of polar.shapes) {
        for (const line of lines) {
            const around = closed ? [...line, ...line.slice(0, 1)] : line;
            for (let i = 1; i < around.length; i++) {
                const own = awayFromStretch(elementAt(around, i - 1), elementAt(around, i), x, y);
                if (own <= away) {
                    [on, away] = [seriesId, own];
                }
            }
        }
    }
    return on;
}

// How far a point is from the nearest of a series' lines and marks. A stacked Level's line is the edge between two areas, and either is as near.
function awayFromLine({ lines, forecastLines, markers, stacked }: SeriesPiece, x: number, y: number): number {
    if (stacked) {
        return Infinity;
    }
    let away = Infinity;
    for (const line of [...lines, ...forecastLines]) {
        for (let i = 1; i < line.length; i++) {
            away = Math.min(away, awayFromStretch(elementAt(line, i - 1), elementAt(line, i), x, y));
        }
    }
    for (const mark of markers) {
        away = Math.min(away, Math.hypot(mark.x - x, mark.y - y));
    }
    return away;
}

function awayFromStretch(p: DrawnPoint, q: DrawnPoint, x: number, y: number): number {
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const length = dx * dx + dy * dy;
    const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / length));
    return Math.hypot(p.x + along * dx - x, p.y + along * dy - y);
}

function isInBox(piece: SeriesPiece, x: number, y: number): boolean {
    const within = (centre: number, halfWidth: number, one: number, other: number): boolean =>
        Math.abs(x - centre) <= halfWidth && y >= Math.min(one, other) - slack && y <= Math.max(one, other) + slack;
    return piece.bars.some(b => within(b.x, b.halfWidth, b.baseY, b.endY)) || standingIn(piece).some(b => within(b.x, b.halfWidth, b.top, b.foot))
        || piece.candles.some(c => within(c.x, c.halfWidth, c.highY, c.lowY)) || piece.volumes.some(v => within(v.x, v.halfWidth, v.topY, v.baseY));
}
