// The Field List's folders (ADR-0910): the Consumer's own tree over the source's fields, which folders stand open, and the
// rows the list draws of them, for the built-in pane and a Chrome's alike. A folder is where a field is looked for, never
// what it is: no layout, no report and no source knows of one.

import { placesField, type PivotField, type PivotLayout } from '@ex-grid/pivot-engine';
import { elementAt } from './must';

/** A folder of the Field List (ADR-0910): a name over fields, and over folders. */
export interface PivotFieldFolder {
    /** What it is called; no two folders beside each other are alike. */
    readonly name: string;
    /** The names of the fields in it, in the order it lists them, after its folders. A field stands in one folder; one the
     * source does not have is passed over, and a folder with none it has is not drawn. */
    readonly fields?: readonly string[];
    /** The folders in it, in order. Folders stand at most five deep. */
    readonly folders?: readonly PivotFieldFolder[];
    /** Whether it stands open until the user closes it; closed when left out. */
    readonly open?: boolean;
}

/** The deepest a folder stands. */
const maxDepth = 5;

/** `fieldFolders` as a script may hand it: names told apart, each field in one folder, and no folder inside itself. */
export function checkedFieldFolders(given: unknown): void {
    if (given === undefined) return;
    checkFolders(given, 1, new Set());
}

function checkFolders(given: unknown, depth: number, placed: Set<string>): void {
    if (!Array.isArray(given)) throw new TypeError('fieldFolders is a list of folders, each a name and the fields in it (ADR-0910).');
    if (given.length > 0 && depth > maxDepth) throw new RangeError(`The Field List's folders stand at most ${maxDepth} deep (ADR-0910).`);
    const names = new Set<string>();
    for (const folder of given as readonly unknown[]) {
        if (typeof folder !== 'object' || folder === null) throw new TypeError('A folder of the Field List is a name and the fields in it (ADR-0910).');
        const { name, fields, folders, open }: { [K in keyof PivotFieldFolder]?: unknown } = folder;
        if (typeof name !== 'string' || name === '') throw new TypeError('A folder of the Field List has a name (ADR-0910).');
        if (names.has(name)) throw new RangeError(`Two folders of the Field List beside each other are named '${name}' (ADR-0910).`);
        names.add(name);
        if (open !== undefined && typeof open !== 'boolean') throw new TypeError(`The folder '${name}' is open, or not: open is a boolean (ADR-0910).`);
        if (fields !== undefined) {
            if (!Array.isArray(fields)) throw new TypeError(`The folder '${name}' names its fields in a list (ADR-0910).`);
            for (const field of fields as readonly unknown[]) {
                if (typeof field !== 'string') throw new TypeError(`The folder '${name}' names its fields in a list (ADR-0910).`);
                if (placed.has(field)) throw new RangeError(`The field '${field}' stands in two places of the Field List's folders: it stands in one (ADR-0910).`);
                placed.add(field);
            }
        }
        if (folders !== undefined) checkFolders(folders, depth + 1, placed);
    }
}

/** A row of the list: a folder, or a field. */
export type FieldListRow = FieldListFolderRow | FieldListFieldRow;

/** A folder's row. */
export interface FieldListFolderRow {
    readonly kind: 'folder';
    /** What tells it from every other folder. */
    readonly key: string;
    readonly name: string;
    /** Its level, from 1. */
    readonly level: number;
    readonly open: boolean;
    /** How many fields stand in it and in its folders, and how many of those the layout places. */
    readonly fields: number;
    readonly placed: number;
}

/** A field's row, with its level where the list has folders. */
export interface FieldListFieldRow {
    readonly kind: 'field';
    readonly field: PivotField;
    readonly level: number | undefined;
}

/** What the rows are made of. */
export interface FieldListSearch {
    /** The fields the source offers, in the groups `layout` has them in. */
    readonly fields: readonly PivotField[];
    readonly layout: PivotLayout;
    /** Whether the search leaves a name; `undefined` while nothing is searched for. */
    readonly matches: ((caption: string) => boolean) | undefined;
}

function keyOf(path: readonly string[]): string {
    return `folder:${JSON.stringify(path)}`;
}

/** The folders of one pivot's Field List, with those the user opened or closed. */
export class FieldFolders {
    #folders: readonly PivotFieldFolder[] | undefined;
    // What the user made of a folder, by its key: it outlives a list handed in again.
    readonly #pressed = new Map<string, boolean>();

    /** Takes the Consumer's folders, checked. */
    take(folders: readonly PivotFieldFolder[] | undefined): void {
        this.#folders = folders;
    }

    /** Opens the folder `row` stands for, or closes it. */
    toggle(row: FieldListFolderRow): void {
        this.#pressed.set(row.key, !row.open);
    }

    /**
     * The rows the list shows: the folders in their order, each open one's folders and then its fields, and last the
     * fields no folder names. A search opens every folder that holds what it leaves; a folder's name it leaves keeps all
     * in it.
     */
    rows(search: FieldListSearch): readonly FieldListRow[] {
        const { matches } = search;
        const folders = this.#folders;
        if (folders === undefined || folders.length === 0) {
            return search.fields.filter(field => matches === undefined || matches(field.caption)).map(field => ({ kind: 'field', field, level: undefined }));
        }
        // A field made by grouping another stands where that one does (ADR-0783).
        const byName = new Map<string, PivotField[]>();
        for (const field of search.fields) {
            const name = field.group === undefined ? field.name : field.group.field;
            const held = byName.get(name);
            if (held === undefined) byName.set(name, [field]);
            else held.push(field);
        }
        const rows: FieldListRow[] = [];
        for (const folder of folders) rows.push(...this.#under(folder, [], search, matches !== undefined, byName).rows);
        for (const fields of byName.values()) {
            for (const field of fields) if (matches === undefined || matches(field.caption)) rows.push({ kind: 'field', field, level: 1 });
        }
        return rows;
    }

    // A folder's row and what it shows, its fields taken out of `byName`.
    #under(folder: PivotFieldFolder, parents: readonly string[], search: FieldListSearch, searching: boolean, byName: Map<string, PivotField[]>): { readonly rows: readonly FieldListRow[]; readonly fields: number; readonly placed: number } {
        const { layout, matches } = search;
        const path = [...parents, folder.name];
        const level = path.length;
        const all = matches === undefined || matches(folder.name);
        const inside = all ? { ...search, matches: undefined } : search;
        const under: FieldListRow[] = [];
        let count = 0;
        let placed = 0;
        for (const each of folder.folders === undefined ? [] : folder.folders) {
            const held = this.#under(each, path, inside, searching, byName);
            under.push(...held.rows);
            count += held.fields;
            placed += held.placed;
        }
        for (const name of folder.fields === undefined ? [] : folder.fields) {
            const fields = byName.get(name);
            if (fields === undefined) continue;
            byName.delete(name);
            for (const field of fields) {
                count++;
                if (placesField(layout, field.name)) placed++;
                if (all || matches(field.caption)) under.push({ kind: 'field', field, level: level + 1 });
            }
        }
        if (under.length === 0) return { rows: [], fields: count, placed };
        const key = keyOf(path);
        const pressed = this.#pressed.get(key);
        const open = searching || (pressed === undefined ? folder.open === true : pressed);
        return { rows: [{ kind: 'folder', key, name: folder.name, level, open, fields: count, placed }, ...(open ? under : [])], fields: count, placed };
    }
}

/** The folder of `rows` that `key` names; `undefined` for one no longer listed. */
export function folderNamed(rows: readonly FieldListRow[], key: string): FieldListFolderRow | undefined {
    const at = rows.findIndex(row => row.kind === 'folder' && row.key === key);
    if (at < 0) return undefined;
    const row = elementAt(rows, at);
    return row.kind === 'folder' ? row : undefined;
}
