// A part of a chart that is loaded when one first asks for it (ADR-1024).

/** A part that is loaded when it is first asked for, once for every chart of the page. One that did not come is asked for again by the next to ask. */
export class LatePart<T> {
    readonly #load: () => Promise<T>;
    #asked: Promise<T> | undefined;
    #held: T | undefined;

    constructor(load: () => Promise<T>) {
        this.#load = load;
    }

    /** The part where it has come, at once. */
    get held(): T | undefined {
        return this.#held;
    }

    /** The part, once it has come. */
    async take(): Promise<T> {
        this.#asked ??= this.#load();
        try {
            this.#held = await this.#asked;
            return this.#held;
        } catch (error) {
            this.#asked = undefined;
            throw error;
        }
    }
}

/** Why a part did not come, in the browser's words. */
export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
