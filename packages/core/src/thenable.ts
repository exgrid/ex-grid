/** Whether an answer of the Consumer's is still to come: anything with a `then`, as an `await` tells one. */
export function isThenable<T>(value: T | PromiseLike<T>): value is PromiseLike<T> {
    return typeof value === 'object' && value !== null && 'then' in value && typeof value.then === 'function';
}
