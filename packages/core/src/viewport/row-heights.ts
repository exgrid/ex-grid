import { numberAt } from '../must';
import { finite, wholeAtLeast } from './checks';

/** One run of rows that stand at one height of their own (ADR-0870). */
export interface RowHeightRun {
    /** The position in the whole result of the run's first row, from 0. */
    readonly row: number;
    /** How many rows it holds: one when not given. */
    readonly count?: number;
    /** The height of each of them, in CSS pixels: at least 1. */
    readonly heightPx: number;
}

// Heights are held in 64ths of a pixel, the browser's own layout unit, so that a sum over a million of them is exact in
// a double and a row stands where the arithmetic says it does, however the heights above it were added up.
const unitsPerPx = 64;

/** Where each of the `total` rows from `first` on stands under the heights given, a row with no height of its own at
 * `baseRowHeightPx`; `undefined` where none of them has one. */
export let rowOffsetsOf: (heights: RowHeights, first: number, total: number, baseRowHeightPx: number) => RowOffsets | undefined;

/** The same where Row Panels stand open under some of the rows (ADR-0876), each of the height `panels` names, a row's own
 * height being as `heights` says: a row's room is its cells' and its panel's together. */
export let rowOffsetsWithPanels: (heights: RowHeights | undefined, panels: RowHeights, first: number, total: number, baseRowHeightPx: number) => RowOffsets | undefined;

/**
 * The heights of a result's rows, where some of them are not the grid's row height (ADR-0870): by position in the
 * result as it is sorted and filtered now, named by the source, which knows every row. A row not named stands at the
 * grid's row height. Immutable: a source whose heights change hands another one, and one that hands the same object
 * says that none did.
 *
 * Held as runs of equal height, so a result with a few taller rows costs a few runs and one in which every row has a
 * height of its own costs twelve bytes a row.
 */
export class RowHeights {
    static {
        rowOffsetsOf = (heights, first, total, baseRowHeightPx) => heights.#resolve(first, total, baseRowHeightPx, undefined);
        rowOffsetsWithPanels = (heights, panels, first, total, baseRowHeightPx) => {
            if (panels.end === 0) return heights === undefined ? undefined : heights.#resolve(first, total, baseRowHeightPx, undefined);
            return panels.#under(heights, baseRowHeightPx).#resolve(first, total, baseRowHeightPx, { heights, panels, first });
        };
    }

    /** The most the rows of one result may add up to, in CSS pixels, for a grid to scroll them (ADR-0870), its header
     * band counted with them: four times the tallest scroll a browser has. A Consumer that records the heights its user
     * sets refuses one that takes its rows past it. */
    static readonly maxResultHeightPx = 4 * 33_554_428;

    /** No row has a height of its own. */
    static readonly none = new RowHeights(new Uint32Array(0), new Float64Array(0), 0);

    // The first row of each run, from 0 upwards with no gap, and its height; a height of 0 stands for the grid's.
    readonly #starts: Uint32Array;
    readonly #heights: Float64Array;
    /** The first position past the last row named: every row from it on stands at the grid's height. */
    readonly end: number;

    private constructor(starts: Uint32Array, heights: Float64Array, end: number) {
        this.#starts = starts;
        this.#heights = heights;
        this.end = end;
    }

    /** The heights of the runs given, in the order of their rows; a run that starts inside the one before it is refused. */
    static of(runs: Iterable<RowHeightRun>): RowHeights {
        const starts: number[] = [];
        const heights: number[] = [];
        let end = 0;
        for (const { row, count = 1, heightPx } of runs) {
            wholeAtLeast(row, 0, 'row');
            wholeAtLeast(count, 1, 'count');
            if (row < end) throw new RangeError(`Runs of row heights stand in the order of their rows and never overlap; the one at row ${row} starts before ${end} (ADR-0870).`);
            if (row > end) append(starts, heights, end, 0);
            append(starts, heights, row, held(heightPx, row));
            end = row + count;
        }
        return end === 0 ? RowHeights.none : new RowHeights(Uint32Array.from(starts), Float64Array.from(heights), end);
    }

    /** The heights `heightOf` answers for each of `count` rows, by position; `undefined` leaves the row at the grid's. */
    static ofRows(count: number, heightOf: (row: number) => number | undefined): RowHeights {
        wholeAtLeast(count, 0, 'count');
        // Written into arrays that double, because a million rows of their own height are a million runs.
        let starts = new Uint32Array(16);
        let heights = new Float64Array(16);
        let runs = 0;
        let end = 0;
        for (let row = 0; row < count; row++) {
            const answered = heightOf(row);
            const height = answered === undefined ? 0 : held(answered, row);
            if (height !== 0) end = row + 1;
            if (runs > 0 ? heights[runs - 1] === height : height === 0 && row > 0) continue;
            if (runs === starts.length) {
                const wider = new Uint32Array(runs * 2);
                wider.set(starts);
                starts = wider;
                const taller = new Float64Array(runs * 2);
                taller.set(heights);
                heights = taller;
            }
            starts[runs] = row;
            heights[runs] = height;
            runs += 1;
        }
        if (end === 0) return RowHeights.none;
        // A tail at the grid's height is what every row past the end is already.
        if (heights[runs - 1] === 0) runs -= 1;
        return new RowHeights(starts.slice(0, runs), heights.slice(0, runs), end);
    }

    /** The height of its own the row at a position has, or `undefined` for one that stands at the grid's. */
    heightOf(row: number): number | undefined {
        wholeAtLeast(row, 0, 'row');
        if (row >= this.end) return undefined;
        const height = this.#heights[lastAtOrBelow(this.#starts, this.#starts.length, row)];
        return height === 0 ? undefined : height;
    }

    /** The runs, in the order of their rows, as `RowHeights.of` takes them: one for each stretch of rows at one height
     * of their own. */
    runs(): readonly RowHeightRun[] {
        const named: RowHeightRun[] = [];
        for (let at = 0; at < this.#starts.length; at++) {
            const heightPx = numberAt(this.#heights, at);
            if (heightPx === 0) continue;
            const row = numberAt(this.#starts, at);
            named.push({ row, count: (at + 1 < this.#starts.length ? numberAt(this.#starts, at + 1) : this.end) - row, heightPx });
        }
        return named;
    }

    /** The same heights, with every row taller than `heightPx` at that height instead. @internal */
    atMost(heightPx: number): RowHeights {
        return RowHeights.of(this.runs().map(run => ({ ...run, heightPx: Math.min(run.heightPx, heightPx) })));
    }

    /** Whether another names the same height for every row. */
    equals(other: RowHeights): boolean {
        return other === this || (other.end === this.end && other.#starts.length === this.#starts.length
            && this.#starts.every((start, at) => other.#starts[at] === start)
            && this.#heights.every((height, at) => other.#heights[at] === height));
    }

    // The room of each row whose panels these are, under rows of the heights given: its cells' and its panel's. Kept for the
    // rows last asked for, whose offsets it then keeps in turn.
    #under(rows: RowHeights | undefined, baseRowHeightPx: number): RowHeights {
        const kept = this.#rooms;
        if (kept !== undefined && kept.rows === rows && kept.baseRowHeightPx === baseRowHeightPx) return kept.rooms;
        const own = rows ?? RowHeights.none;
        const starts: number[] = [];
        const heights: number[] = [];
        const end = Math.max(own.end, this.end);
        let ownAt = 0;
        let panelAt = 0;
        for (let row = 0; row < end;) {
            while (ownAt + 1 < own.#starts.length && numberAt(own.#starts, ownAt + 1) <= row) ownAt += 1;
            while (panelAt + 1 < this.#starts.length && numberAt(this.#starts, panelAt + 1) <= row) panelAt += 1;
            const cells = row < own.end ? numberAt(own.#heights, ownAt) : 0;
            const panel = row < this.end ? numberAt(this.#heights, panelAt) : 0;
            append(starts, heights, row, panel === 0 ? cells : (cells === 0 ? baseRowHeightPx : cells) + panel);
            row = Math.min(own.#nextAfter(row, ownAt, end), this.#nextAfter(row, panelAt, end));
        }
        const rooms = new RowHeights(Uint32Array.from(starts), Float64Array.from(heights), end);
        this.#rooms = { rows, baseRowHeightPx, rooms };
        return rooms;
    }

    // The first row past `row` at which another run starts, of which the one at `at` is the one `row` stands in.
    #nextAfter(row: number, at: number, end: number): number {
        if (at + 1 < this.#starts.length) return numberAt(this.#starts, at + 1);
        return row < this.end ? this.end : end;
    }

    // The last answer is kept, because every pass of a grid asks the same question.
    #resolve(first: number, total: number, baseRowHeightPx: number, panels: PanelsUnderRows | undefined): RowOffsets | undefined {
        const kept = this.#resolved;
        if (kept !== undefined && kept.first === first && kept.total === total && kept.baseRowHeightPx === baseRowHeightPx) return kept.offsets;
        const offsets = this.#offsetsOf(first, total, baseRowHeightPx, panels);
        this.#resolved = { first, total, baseRowHeightPx, offsets };
        return offsets;
    }

    #offsetsOf(first: number, total: number, baseRowHeightPx: number, panels: PanelsUnderRows | undefined): RowOffsets | undefined {
        // The runs that reach the rows asked for, the one the first of them stands in first.
        const from = first >= this.end ? this.#starts.length : lastAtOrBelow(this.#starts, this.#starts.length, first);
        let to = from;
        while (to < this.#starts.length && numberAt(this.#starts, to) < first + total) to += 1;
        const tail = first + total > this.end;
        const count = to - from + (tail ? 1 : 0);
        const starts = new Uint32Array(count);
        const heights = new Float64Array(count);
        let named = false;
        for (let at = from; at < to; at++) {
            starts[at - from] = Math.max(0, numberAt(this.#starts, at) - first);
            const height = numberAt(this.#heights, at);
            named ||= height !== 0;
            heights[at - from] = height === 0 ? baseRowHeightPx : height;
        }
        if (tail) {
            starts[count - 1] = Math.max(0, this.end - first);
            heights[count - 1] = baseRowHeightPx;
        }
        return named ? new RowOffsets(total, baseRowHeightPx, starts, heights, panels) : undefined;
    }

    #rooms: { readonly rows: RowHeights | undefined; readonly baseRowHeightPx: number; readonly rooms: RowHeights } | undefined;
    #resolved: { readonly first: number; readonly total: number; readonly baseRowHeightPx: number; readonly offsets: RowOffsets | undefined } | undefined;
}

/** What a row's room is made of, where Row Panels stand open: the rows' own heights and the panels', both by position in the
 * whole result, and the position of the first row the offsets count from. */
interface PanelsUnderRows {
    readonly heights: RowHeights | undefined;
    readonly panels: RowHeights;
    readonly first: number;
}

// One more run, or the last one longer where it stands at the same height.
function append(starts: number[], heights: number[], row: number, height: number): void {
    if (heights.length > 0 && heights.at(-1) === height) return;
    starts.push(row);
    heights.push(height);
}

function held(heightPx: number, row: number): number {
    finite(heightPx, 'heightPx', `The height of row ${row} is a finite number of pixels (ADR-0870).`);
    if (heightPx < 1) {
        throw new RangeError(`The height of row ${row} is at least 1px, not ${heightPx}px: a row that is not shown is left out of the result (ADR-0870).`);
    }
    return Math.round(heightPx * unitsPerPx) / unitsPerPx;
}

// The place of the last of the first `count` values, which rise, that is not past `value`; the first is not.
function lastAtOrBelow(values: Uint32Array | Float64Array, count: number, value: number): number {
    let low = 0;
    let high = count;
    while (high - low > 1) {
        const middle = (low + high) >>> 1;
        if (numberAt(values, middle) <= value) low = middle;
        else high = middle;
    }
    return low;
}

/**
 * How far apart rows stand: what an overlay over the painted rows, an editor and a mark are placed by, whether or not
 * the rows are all of one height.
 * @internal
 */
export interface RowPlacement {
    /** The grid's row height: that of a row with none of its own. */
    readonly baseRowHeightPx: number;
    /** From the top of row `from` down to the top of row `to`: negative where `to` is the row above. */
    spanPx(from: number, to: number): number;
    /** From the top of row `from` down to the bottom of the cells of row `last`: a Row Panel open under that one is not
     * counted (ADR-0876), and without one it is where the next row starts. */
    throughPx(from: number, last: number): number;
}

/** Rows that all stand at the grid's height: one multiplication, as ADR-0013 has it.
 * @internal */
export class EvenRows implements RowPlacement {
    readonly baseRowHeightPx: number;

    constructor(rowHeightPx: number) {
        this.baseRowHeightPx = rowHeightPx;
    }

    spanPx(from: number, to: number): number {
        return (to - from) * this.baseRowHeightPx;
    }

    throughPx(from: number, last: number): number {
        return (last + 1 - from) * this.baseRowHeightPx;
    }
}

/**
 * Where each row of a result stands when some have a height of their own (ADR-0870): the runs of equal height, and
 * beside each the offset it starts at, so a row's place and the row at a place are each a search over the runs and one
 * multiplication. Positions are the ones it was resolved for, from 0.
 * @internal
 */
export class RowOffsets implements RowPlacement {
    readonly total: number;
    readonly baseRowHeightPx: number;
    /** The height of all the rows together. */
    readonly contentHeightPx: number;
    readonly #starts: Uint32Array;
    readonly #heights: Float64Array;
    readonly #tops: Float64Array;
    readonly #panels: PanelsUnderRows | undefined;

    constructor(total: number, baseRowHeightPx: number, starts: Uint32Array, heights: Float64Array, panels: PanelsUnderRows | undefined) {
        const tops = new Float64Array(starts.length);
        let top = 0;
        for (let at = 0; at < starts.length; at++) {
            tops[at] = top;
            const next = at + 1 < starts.length ? numberAt(starts, at + 1) : total;
            top += (next - numberAt(starts, at)) * numberAt(heights, at);
        }
        this.total = total;
        this.baseRowHeightPx = baseRowHeightPx;
        this.contentHeightPx = top;
        this.#starts = starts;
        this.#heights = heights;
        this.#tops = tops;
        this.#panels = panels;
    }

    /** Where a row starts. One before the first or past the last stands as if more rows of the grid's height did. */
    topOf(row: number): number {
        if (row <= 0) return row * this.baseRowHeightPx;
        if (row >= this.total) return this.contentHeightPx + ((row - this.total) * this.baseRowHeightPx);
        const run = lastAtOrBelow(this.#starts, this.#starts.length, row);
        return numberAt(this.#tops, run) + ((row - numberAt(this.#starts, run)) * numberAt(this.#heights, run));
    }

    /** The height of a row's cells: the grid's for one outside the result. */
    heightOf(row: number): number {
        const panels = this.#panels;
        if (panels === undefined || row < 0 || row >= this.total) return this.roomOf(row);
        const own = panels.heights?.heightOf(panels.first + row);
        return own === undefined ? this.baseRowHeightPx : own;
    }

    /** The room a row takes: its cells' height, and its panel's under them where one is open (ADR-0876). */
    roomOf(row: number): number {
        return row < 0 || row >= this.total ? this.baseRowHeightPx : numberAt(this.#heights, lastAtOrBelow(this.#starts, this.#starts.length, row));
    }

    /** The row a pixel down from the top of the first belongs to, the first and the last for one outside them all. The
     * result has at least one row. */
    rowAt(offsetPx: number): number {
        const run = lastAtOrBelow(this.#tops, this.#tops.length, offsetPx);
        const row = numberAt(this.#starts, run) + Math.floor((offsetPx - numberAt(this.#tops, run)) / numberAt(this.#heights, run));
        // A pixel of the run is a row of the run, whatever a division just short of a whole number says.
        const last = run + 1 < this.#starts.length ? numberAt(this.#starts, run + 1) - 1 : this.total - 1;
        return Math.min(Math.max(row, numberAt(this.#starts, run)), last);
    }

    spanPx(from: number, to: number): number {
        return this.topOf(to) - this.topOf(from);
    }

    throughPx(from: number, last: number): number {
        return this.#panels === undefined ? this.spanPx(from, last + 1) : this.spanPx(from, last) + this.heightOf(last);
    }
}
