// The positions of the labels axis a Chart Spec draws: each a label with the names of the groups it stands in (ADR-0251,
// ADR-0755). The port of the C# engine's `LabelPositions`, held to it by the shared cases under tests/cases/chart/.
import { elementAt } from './must';

/** The positions met so far, in the order they were met. A path is the names of a position's groups, outermost first, and its label. */
export class LabelPositions {
    readonly #paths: (readonly string[])[] = [];
    readonly #at = new Map<string, number>();
    // The positions a name says: said whole, and by the label alone.
    readonly #whole = new Map<string, number[]>();
    readonly #alone = new Map<string, number[]>();

    /** Each position's label. */
    get labels(): string[] {
        return this.#paths.map(path => elementAt(path, path.length - 1));
    }

    /** The names of each position's groups. */
    get groups(): (readonly string[])[] {
        return this.#paths.map(path => path.slice(0, -1));
    }

    /** The position of `path`, one of its own from the first time it is met. */
    at(path: readonly string[]): number {
        const met = this.#at.get(keyOf(path));
        if (met !== undefined) {
            return met;
        }
        const at = this.#paths.length;
        this.#paths.push(path);
        this.#at.set(keyOf(path), at);
        add(this.#whole, path.join(' / '), at);
        add(this.#alone, elementAt(path, path.length - 1), at);
        return at;
    }

    /** The positions `order` names, in that order, each at its place in it (ADR-0904). */
    arranged(order: readonly number[]): LabelPositions {
        const arranged = new LabelPositions();
        for (const at of order) {
            arranged.at(elementAt(this.#paths, at));
        }
        return arranged;
    }

    /** Whether `path` was met. */
    has(path: readonly string[]): boolean {
        return this.#at.has(keyOf(path));
    }

    /** Where `path` stands, or `undefined` where it was never met. */
    find(path: readonly string[]): number | undefined {
        return this.#at.get(keyOf(path));
    }

    /** The position `at` named alone: `North America / Canada`. */
    nameOf(at: number): string {
        return elementAt(this.#paths, at).join(' / ');
    }

    /** The positions `name` says: those it names whole, or else those whose label it is. */
    named(name: string): readonly number[] {
        const found = this.#whole.get(name) ?? this.#alone.get(name);
        return found === undefined ? [] : found;
    }
}

/**
 * `paths`, each group's together: the groups, and the positions in none, in the order `paths` first shows each, and so
 * within every group.
 */
export function gathered(paths: readonly (readonly string[])[], level = 0): readonly (readonly string[])[] {
    const groups = new Map<string, (readonly string[])[]>();
    // What stands at this level: a group's paths, or one position's.
    const places: { readonly inGroup: boolean; readonly paths: (readonly string[])[] }[] = [];
    for (const path of paths) {
        const name = elementAt(path, level);
        const inGroup = path.length > level + 1;
        const group = inGroup ? groups.get(name) : undefined;
        if (group !== undefined) {
            group.push(path);
            continue;
        }
        const own = [path];
        places.push({ inGroup, paths: own });
        if (inGroup) {
            groups.set(name, own);
        }
    }
    return places.flatMap(place => (place.inGroup ? gathered(place.paths, level + 1) : place.paths));
}

// Two paths of the same names have the same key and no others do, whatever the names hold.
const keyOf = (path: readonly string[]): string => path.map(name => `${String(name.length)}:${name}`).join('');

function add(names: Map<string, number[]>, name: string, at: number): void {
    const said = names.get(name);
    if (said === undefined) {
        names.set(name, [at]);
    } else {
        said.push(at);
    }
}
