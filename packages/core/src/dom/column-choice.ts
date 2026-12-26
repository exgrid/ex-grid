// The Column Panel's declarations in a grid's options (ADR-0856), taken and checked.

/** A column the user can show or hide in the Column Panel (ADR-0856). */
export interface ColumnChoice {
    /** The column's `name`. */
    readonly name: string;
    /** What the panel calls it; its name unless given. */
    readonly header?: string;
    /** The labels it stands under in the panel, outermost first. Choices with the same labels stay beside each other through
     * every move, so give the labels of the Header Groups the column is in. */
    readonly groups?: readonly string[];
    /** Whether the user cannot hide it. */
    readonly required?: boolean;
}

/** What the user chose in the Column Panel (ADR-0856). */
export interface ColumnsChosen {
    /** The `name`s of the columns to show, in order: hand the grid these as its `columns`. */
    readonly columns: readonly string[];
    /** Every choice's `name` in the panel's order, the hidden ones included: hand `columnChoices` back in it and a hidden column keeps
     * its place. */
    readonly order: readonly string[];
    /** How many of {@link ColumnsChosen.columns} are pinned: hand it back as `pinnedColumnCount`. */
    readonly pinnedCount: number;
    /** How many of the last of {@link ColumnsChosen.columns} are pinned at the right edge (ADR-0857): hand it back as
     * `pinnedTrailingColumnCount`. Absent for a grid that pins none there. */
    readonly pinnedTrailingCount?: number;
}

/** The Column Panel's declaration in a grid's options (ADR-0856). */
export interface ColumnPanelOptions {
    /** Every column the user can show, those shown now and those hidden (ADR-0856): the column menu then offers `Columns…`, which opens
     * the Column Panel. Each of the grid's `columns` is one of them. Given together with
     * {@link ColumnPanelOptions.onColumnsChosen}. */
    readonly columnChoices?: readonly ColumnChoice[];
    /** Hears the columns chosen in the Column Panel, once, when it is accepted (ADR-0856): show them by handing back `columns`,
     * `pinnedColumnCount` and, where the last ones are pinned, `pinnedTrailingColumnCount`. */
    readonly onColumnsChosen?: (chosen: ColumnsChosen) => void;
}

/** The declaration, checked. */
export interface ColumnPanelDeclaration {
    readonly choices: readonly ColumnChoice[];
    readonly heard: (chosen: ColumnsChosen) => void;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** The declaration in `options`, checked against the columns the grid is given; undefined for a grid that declares none. */
export function columnPanelDeclaration(options: ColumnPanelOptions, columns: readonly string[]): ColumnPanelDeclaration | undefined {
    const { columnChoices, onColumnsChosen }: { readonly columnChoices?: unknown; readonly onColumnsChosen?: unknown } = options;
    if (columnChoices === undefined && onColumnsChosen === undefined) return undefined;
    if (!Array.isArray(columnChoices) || typeof onColumnsChosen !== 'function') {
        throw new TypeError('columnChoices, a list, and onColumnsChosen, a function, are given together: a choice nobody hears could show nothing (ADR-0856).');
    }
    const names = new Set<string>();
    for (const given of columnChoices) {
        const choice: unknown = given;
        if (typeof choice !== 'object' || choice === null) throw new TypeError('A column choice is { name, header, groups, required } (ADR-0856).');
        const { name, header, groups, required }: { readonly name?: unknown; readonly header?: unknown; readonly groups?: unknown; readonly required?: unknown } = choice;
        if (!isText(name)) throw new TypeError('A column choice names its column (ADR-0856).');
        if (names.has(name)) throw new TypeError(`The column '${name}' is among the column choices twice (ADR-0856).`);
        names.add(name);
        if (header !== undefined && typeof header !== 'string') throw new TypeError(`The header of the column choice '${name}' is text (ADR-0856).`);
        if (groups !== undefined && (!Array.isArray(groups) || !groups.every(isText))) throw new TypeError(`The groups of the column choice '${name}' are labels, outermost first (ADR-0856).`);
        if (required !== undefined && typeof required !== 'boolean') throw new TypeError(`The column choice '${name}' is required, true or false (ADR-0856).`);
    }
    const missing = columns.find(name => !names.has(name));
    if (missing !== undefined) throw new TypeError(`The grid is given the column '${missing}', which is not among its column choices: hidden, it could not be shown again (ADR-0856).`);
    return options.columnChoices === undefined || options.onColumnsChosen === undefined ? undefined : { choices: options.columnChoices, heard: options.onColumnsChosen };
}
