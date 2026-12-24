// Layer 1 (ADR-0731 section 1): where the positions a Sheet does not show put the ones it does. The engine keeps the runs
// and searches them, since a filter over a long Sheet leaves out tens of thousands; here each answer is held to the one
// counted position by position.
import { describe, expect, it } from 'vitest';
import { CellAddress } from '../src/cell-address';
import { CellRange } from '../src/cell-range';
import { HiddenPositions, type HiddenRun } from '../src/hidden-positions';

/** Every position from 0 to `last`, whether `runs` hide it. */
const hides = (runs: readonly HiddenRun[], last: number): boolean[] =>
    Array.from({ length: last + 1 }, (_, position) => runs.some(run => position >= run.first && position <= run.last));

const sets: readonly (readonly [string, readonly HiddenRun[]])[] = [
    ['nothing', []],
    ['the first position', [{ first: 0, last: 0 }]],
    ['a run from the first', [{ first: 0, last: 4 }]],
    ['one run', [{ first: 3, last: 5 }]],
    ['every other position', Array.from({ length: 10 }, (_, i) => ({ first: (i * 2) + 1, last: (i * 2) + 1 }))],
    ['runs of several lengths', [{ first: 1, last: 3 }, { first: 5, last: 5 }, { first: 9, last: 14 }, { first: 16, last: 17 }]],
    ['runs touching, overlapping and out of order', [{ first: 8, last: 9 }, { first: 2, last: 4 }, { first: 5, last: 6 }, { first: 3, last: 5 }]],
];

describe('HiddenPositions (ADR-0731 section 1)', () => {
    it.each(sets)('ADR-0731: over %s, has, hasAny, hiddenBefore, shownIndexOf and positionOfShown answer as counted', (_name, runs) => {
        const last = 21;
        const hidden = hides(runs, last);
        const positions = HiddenPositions.of(runs);
        const before = (position: number): number => hidden.slice(0, position).filter(Boolean).length;
        expect(positions.count).toBe(hidden.filter(Boolean).length);
        const shown = hidden.flatMap((is, position) => (is ? [] : [position]));
        for (let position = 0; position <= last; position++) {
            expect([position, positions.has(position), positions.hiddenBefore(position), positions.shownIndexOf(position)])
                .toEqual([position, hidden[position], before(position), position - before(position)]);
            for (let to = position; to <= last; to++) {
                expect([position, to, positions.hasAny(position, to), positions.hasAll(position, to)])
                    .toEqual([position, to, hidden.slice(position, to + 1).some(Boolean), hidden.slice(position, to + 1).every(Boolean)]);
            }
        }
        expect(shown.map((_position, index) => positions.positionOfShown(index))).toEqual(shown);
    });

    it.each(sets)('ADR-0733: over %s, shownRowsOf gives the rows shown inside a range, as runs with a row left out between each two', (_name, runs) => {
        const last = 21;
        const hidden = hides(runs, last);
        const positions = HiddenPositions.of(runs);
        for (let from = 0; from <= last; from++) {
            for (let to = from; to <= last; to++) {
                const given = positions.shownRowsOf(new CellRange(new CellAddress(from, 1), new CellAddress(to, 3)));
                expect(given.flatMap(({ first, last: end }) => Array.from({ length: end.row - first.row + 1 }, (_, i) => first.row + i)))
                    .toEqual(Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(row => hidden[row] !== true));
                expect(given.every(({ first, last: end }) => first.column === 1 && end.column === 3)).toBe(true);
                expect(given.slice(1).every((run, i) => run.first.row > (given[i]?.last.row ?? Infinity) + 1)).toBe(true); // oxlint-disable-line ex-grid/no-stand-in-default -- a run missing fails the comparison
            }
        }
    });
});
