import { Culture, Entry, FormulaSyntaxError, whyNotADefinedName, whyNotStoodFor, type DefinedName } from '@ex-grid/sheet-engine';
import type { XlsxDefinedName, XlsxSheetInfo } from '@ex-grid/data-xlsx';
import { equalsIgnoreCase, foldCase } from '../../shared/src/text-casing';
import type { FileTables } from './excel-tables';
import { elementAt } from './must';
import { readStoredFormula, type StoredFormulaProblem } from './stored-formula';

// A workbook's defined names (ADR-0330 §4, ADR-0832), as ExSheet.Xlsx's DefinedNames reads them: each carried as a Defined Name
// of the Workbook or of its Sheet, or left out with the reason, which a Formula that reads it is refused with.

/** One of the file's defined names, judged. */
export interface FileName {
    readonly file: XlsxDefinedName;
    /** The Sheet it is local to; `undefined` for one of the workbook. */
    readonly sheet: string | undefined;
    /** That Sheet's name, folded. */
    readonly scope: string | undefined;
    /** What it stands for, as the engine reads it; `undefined` where it does not. */
    readonly entry: Entry | undefined;
    /** Why it is not carried, as a clause that follows its name; `undefined` while it is. */
    whyNot: string | undefined;
}

const problems: Readonly<Record<Exclude<StoredFormulaProblem, 'none'>, string>> = {
    otherWorkbook: 'it stands for a place in another workbook, which ExSheet cannot reach',
    spillRange: 'it reads a Spill Range in a form the engine does not read',
};

/** The defined names of a file, and which of them its Formulas read. */
export class FileNames {
    readonly #byName = new Map<string, FileName[]>();
    readonly #all: readonly FileName[];
    readonly #tables: FileTables;

    /**
     * @param names - The file's defined names.
     * @param sheets - Its sheets, which a name's `localSheet` counts.
     * @param opened - Whether the sheet at an index is one the Workbook holds.
     * @param tables - Its Excel Tables, which a name can read.
     */
    constructor(names: readonly XlsxDefinedName[], sheets: readonly XlsxSheetInfo[], opened: (index: number) => boolean, tables: FileTables) {
        this.#tables = tables;
        this.#all = names.map(file => {
            const local = file.localSheet;
            const own = local === null ? undefined : sheets[local];
            const sheet = own?.name;
            const scope = sheet === undefined ? undefined : foldCase(sheet);
            const judged = local !== null && (own === undefined || !opened(local))
                ? { file, sheet, scope, entry: undefined, whyNot: 'it is of a sheet that is not opened' }
                : { file, sheet, scope, ...read(file) };
            if (judged.whyNot === undefined && this.#named(file.name).some(n => n.scope === scope && n.whyNot === undefined)) judged.whyNot = 'the file defines it twice';
            const same = this.#byName.get(foldCase(file.name));
            if (same === undefined) this.#byName.set(foldCase(file.name), [judged]);
            else same.push(judged);
            return judged;
        });
        this.#judgeTogether();
    }

    /** The names carried, as the Workbook Document records them. */
    get carried(): DefinedName[] {
        return this.#all.filter(n => n.whyNot === undefined).map(({ file, sheet, entry }) => {
            if (entry?.formula === undefined) throw new Error('Internal: a name carried stands for a Formula.');
            return { name: file.name, sheet, refersTo: entry.formula, ...(file.hidden ? { hidden: true } : {}) };
        });
    }

    /** Why the file's name at `index` is not carried, as a clause; `undefined` where it is. */
    whyNotCarried(index: number): string | undefined {
        return elementAt(this.#all, index).whyNot;
    }

    /** Whether the file defines a name so, whatever it is of. */
    defines(name: string): boolean {
        return this.#byName.has(foldCase(name));
    }

    /**
     * What a Formula that reads the names its Entry leaves unbound, or calls one, meets: the first it cannot read, with why, or
     * the functions it and those names call that the engine does not declare and no name is, which answer `#NAME?` in its cell.
     * @param formula - The Formula.
     * @param sheet - The Sheet it stands on; `undefined` for what one of the workbook's names stands for.
     */
    readBy(formula: Entry, sheet: string | undefined): { readonly refused: FileName } | { readonly refused?: undefined; readonly functions: readonly string[] } {
        const functions: string[] = [];
        const note = (entry: Entry): void => {
            for (const name of entry.undeclaredFunctions) if (!this.defines(name) && !functions.some(f => equalsIgnoreCase(f, name))) functions.push(name);
        };
        note(formula);
        const seen = new Set<FileName>();
        const queue = this.#reads(formula, sheet === undefined ? undefined : foldCase(sheet));
        for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
            if (seen.has(next)) continue;
            seen.add(next);
            if (next.whyNot !== undefined || next.entry === undefined) return { refused: next };
            note(next.entry);
            queue.push(...this.#reads(next.entry, next.scope));
        }
        return { functions };
    }

    /** What a name read from `sheet` stands for, as the engine reads it: that Sheet's own before the workbook's, or that of the Sheet written before it. */
    standsFor(name: string, sheetName: string | undefined, sheet: string): Entry | undefined {
        const same = this.#named(name);
        const own = same.find(n => n.scope === foldCase(sheetName ?? sheet));
        return (own === undefined ? same.find(n => n.scope === undefined) : own)?.entry;
    }

    #named(name: string): readonly FileName[] {
        const same = this.#byName.get(foldCase(name));
        return same === undefined ? [] : same;
    }

    /** The definitions a Formula on `scope` may read: its Sheet's own before the workbook's, and any Sheet's where it names one. */
    #reads(formula: Entry, scope: string | undefined): FileName[] {
        const text = foldCase(formula.formula === undefined ? '' : formula.formula);
        return [...formula.unboundNames, ...formula.undeclaredFunctions].flatMap(name => {
            const same = this.#named(name);
            if (text.includes(`!${foldCase(name)}`)) return [...same];
            const own = same.filter(n => n.scope === scope && scope !== undefined);
            return own.length > 0 ? own : same.filter(n => n.scope === undefined);
        });
    }

    /** Leaves out the names that read one left out, or themselves, or an Excel Table left out. */
    #judgeTogether(): void {
        for (const name of this.#all) {
            const table = name.whyNot !== undefined || name.entry === undefined ? undefined : this.#tables.refusedIn(name.entry, { sheet: name.sheet, held: name.entry.formula });
            if (table !== undefined) name.whyNot = `it reads the Excel Table '${table.name}', which is not carried`;
        }
        const settled = new Set<FileName>();
        const open = new Set(this.#all.filter(n => n.whyNot === undefined));
        for (let settling = true; settling;) {
            settling = false;
            for (const name of open) {
                const entry = name.entry;
                if (entry === undefined || !this.#reads(entry, name.scope).every(n => settled.has(n))) continue;
                settled.add(name);
                open.delete(name);
                settling = true;
            }
        }
        for (const name of open) name.whyNot = 'it reads a name that is not carried, or itself';
    }
}

/** What a name's text reads as: several ranges with commas between them, which a Formula takes in parentheses, are given them (ADR-0834). */
function parsedName(text: string): Entry | undefined {
    try {
        return Entry.parse(text, Culture.invariant);
    } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a text with a comma may read once it is in parentheses; any other error is thrown on
        if (!(e instanceof FormulaSyntaxError) || !text.includes(',')) throw e;
        return Entry.parse(`=(${text.slice(1)})`, Culture.invariant);
    }
}

/** What a name of the file stands for, and why it is not carried, judged by itself. */
function read(file: XlsxDefinedName): { readonly entry: Entry | undefined; whyNot: string | undefined } {
    const why = whyNotADefinedName(file.name);
    if (why !== undefined) return { entry: undefined, whyNot: 'it is not one ExSheet defines' };
    const { read: text, problem } = readStoredFormula(file.text);
    if (problem !== 'none') return { entry: undefined, whyNot: problems[problem] };
    let entry: Entry | undefined;
    try {
        entry = parsedName(text);
    } catch (e) { // oxlint-disable-line ex-grid/no-catch -- why the engine cannot read it is the reason the name is left out with; anything else is rethrown
        if (e instanceof FormulaSyntaxError) return { entry: undefined, whyNot: `the engine cannot read what it stands for: ${e.message.replace(/\.$/u, '')}` };
        throw e;
    }
    if (entry === undefined || whyNotStoodFor(file.name, entry) !== undefined) {
        return { entry: undefined, whyNot: 'it stands for a relative Reference, which names other cells in each cell that reads it' };
    }
    return { entry: entry.withTable(undefined), whyNot: undefined };
}

/** Whether a name of the file is the range its AutoFilter keeps. */
export function isFilterDatabase(name: XlsxDefinedName): boolean {
    return equalsIgnoreCase(name.name, '_xlnm._FilterDatabase');
}
