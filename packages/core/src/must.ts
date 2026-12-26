// What the package knows is there, said by throwing where it is not (packages/shared, CONVENTIONS.md's "No quiet fallback").
export { defined, elementAt, itemAt, unreachable } from '../../shared/src/must';

/** The number at `index` of a list of numbers, a typed array among them, which the caller knows is there. A miss throws. */
export function numberAt(list: ArrayLike<number>, index: number): number {
    const value = list[index];
    if (value === undefined) {
        throw new Error(`Internal: index ${index} is outside a list of ${list.length}.`);
    }
    return value;
}
