// What a Stack drawn in shares of its whole is read in (ADR-0901): where it has none and why, what a height in its values is on the axis, and how a
// share is written. The port of the C# engine's `Shares`, held to it by the shared cases under tests/cases/chart/.
import { isHeld, positionsOf, stackAt, stackedAt, type Stack, type StackAt } from './bars';
import { pointAt } from './held';
import { upToPlaces } from './invariant-text';
import { defined } from './must';
import { toNumber } from './values';

/** Why a Stack that holds `at` has no shares there, or `undefined`. */
export function withoutShares(at: StackAt): 'missing' | 'mixed' | 'zero' | undefined {
    if (at.total === null) {
        return 'missing';
    }
    if (at.mixed) {
        return 'mixed';
    }
    return toNumber(at.total) === 0 ? 'zero' : undefined;
}

/** What the shares of a Stack are of (ADR-0901). */
export class Shares {
    /** Every series the definition has in the Stack, the hidden ones included. */
    readonly of: Stack;
    #wholes: ReadonlyMap<number, number> | undefined;

    constructor(of: Stack) {
        this.of = of;
    }

    /** What they come to, by position: only where every one has a value, no two on different sides of zero, and they do not come to zero. */
    get wholes(): ReadonlyMap<number, number> {
        this.#wholes ??= this.#along();
        return this.#wholes;
    }

    /** What they come to at `x`, as {@link wholes} has it, without the other positions. */
    wholeAt(x: number): number | undefined {
        const at = stackAt(this.of, x);
        if (at === undefined || withoutShares(at) !== undefined) {
            return undefined;
        }
        const values = this.of.members.map(s => pointAt(s, x)?.point.y);
        return values.reduce((sum: number, y) => sum + (y === undefined || y === null ? 0 : toNumber(y)), 0);
    }

    // Added up in the definition's order, as what is drawn is, so that the last one ends at the whole and not a rounding from it.
    #along(): ReadonlyMap<number, number> {
        if (isHeld(this.of)) {
            return new Map(positionsOf(this.of).flatMap(x => {
                const whole = this.wholeAt(x);
                return whole === undefined ? [] : [[x, whole] as const];
            }));
        }
        const sums = new Map<number, number>();
        for (const { points } of this.of.members) {
            for (const { x, y } of points) {
                const so = sums.get(x);
                sums.set(x, (so === undefined ? 0 : so) + (y === null ? 0 : toNumber(y)));
            }
        }
        return new Map(stackedAt(this.of).filter(at => withoutShares(at) === undefined).map(({ x }) => [x, defined(sums.get(x), 'a whole')] as const));
    }
}

/** A share as it is written: with one decimal at most, and never as nothing or as the whole where it is neither. */
export function writeShare(share: number): string {
    if (share > 0 && share < 0.0005) {
        return '<0.1%';
    }
    return share < 1 && share >= 0.9995 ? '>99.9%' : `${upToPlaces(share * 100, 1)}%`;
}
