// What the package knows is there, said by throwing where it is not (packages/shared, CONVENTIONS.md's "No quiet fallback").
export { defined, elementAt, messageOf, unreachable } from '../../shared/src/must';

/** The smallest 64-bit integer, as C#'s long holds it. */
export const int64Min = -(1n << 63n);

/** The largest 64-bit integer, as C#'s long holds it. */
export const int64Max = (1n << 63n) - 1n;
