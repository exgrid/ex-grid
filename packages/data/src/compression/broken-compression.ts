// Compressed bytes that do not hold what their format says (ADR-1000). Internal: a reader catches it where it knows
// what was compressed, and refuses its file by name.

export class BrokenCompression extends Error {
    constructor(reason: string) {
        super(reason);
        this.name = 'BrokenCompression';
    }
}

export function endsEarly(): BrokenCompression {
    return new BrokenCompression('it ends early');
}

/** What the bytes unpacked to is not as long as the file says it is. */
export function otherLength(size: number): BrokenCompression {
    return new BrokenCompression(`it does not hold the ${size} bytes it is said to`);
}
