// What the package knows is there, said by throwing where it is not (packages/shared, CONVENTIONS.md's "No quiet fallback").
export { defined, elementAt, unreachable } from '../../shared/src/must';

/** What a failure says: an `Error`'s message, or what was thrown, as text. */
export function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
