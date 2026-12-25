// The Sort dialog (ADR-0732 section 5), Excel's Custom Sort…: the levels a range is sorted by, each a column and an
// order, with Add Level, Delete Level, Copy Level and the two moves acting on the level chosen; "My data has headers",
// which names the columns by their headers; and Case sensitive. It stands in the grid's popover frame, as Format Cells
// does (ADR-0050 item 16): where it stands, Escape, a press elsewhere and the keyboard back on the grid as it closes are
// the frame's. It decides nothing: OK hands the levels to the Sheet, which sorts or says why not.

import type { SortLevel } from '@ex-grid/sheet-engine';
import type { SheetSortDialogWord, SheetWords } from './sheet-words';
import { isImeKey } from './ime-key';

/** A column the dialog offers: its index on the Sheet, its letters, its header's text, and whether it holds numbers. */
export interface SheetSortColumn {
    readonly column: number;
    readonly letters: string;
    /** The text of the range's first row in the column; `undefined` where that cell holds none. */
    readonly header: string | undefined;
    /** Whether its first cell holding something below the header is a number, which Excel's order names by size. */
    readonly numeric: boolean;
}

/** What the dialog sorts by. */
export interface SheetSortChoices {
    readonly levels: readonly SortLevel[];
    readonly header: boolean;
    readonly caseSensitive: boolean;
}

/** What the dialog tells the Sheet. */
export interface SheetSortPanelHooks {
    /** OK: the Sheet sorts and answers `undefined`, or answers why it did not, which the dialog shows, staying open. */
    readonly ok: (choices: SheetSortChoices) => string | undefined;
    /** Cancel: nothing is sorted. */
    readonly cancel: () => void;
}

// Excel's Sort dialog holds at most 64 levels.
const mostLevels = 64;

/** The Sort dialog as one opening shows it. */
export class SheetSortPanel {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #columns: readonly SheetSortColumn[];
    readonly #hooks: SheetSortPanelHooks;
    readonly #levelsElement: HTMLElement;
    readonly #refusal: HTMLElement;
    readonly #buttons: Readonly<Record<'addLevel' | 'deleteLevel' | 'copyLevel' | 'moveUp' | 'moveDown', HTMLButtonElement>>;
    readonly #header: HTMLInputElement;
    readonly #caseSensitive: HTMLInputElement;
    #levels: SortLevel[];
    #chosen = 0;

    constructor(doc: Document, words: SheetWords, columns: readonly SheetSortColumn[], initial: SheetSortChoices, hooks: SheetSortPanelHooks) {
        if (columns.length === 0) throw new RangeError('A Sort dialog offers at least one column.');
        this.#doc = doc;
        this.#words = words;
        this.#columns = columns;
        this.#hooks = hooks;
        this.#levels = [...initial.levels];
        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-sort';
        // The grid's popover frame is the dialog, named by the title it is opened with, as it is for Format Cells.

        const bar = doc.createElement('div');
        bar.className = 'ex-sheet-sort-bar';
        const button = (word: SheetSortDialogWord, act: () => void): HTMLButtonElement => {
            const made = doc.createElement('button');
            made.type = 'button';
            made.className = 'ex-sheet-sort-button';
            made.textContent = words.sortDialog(word);
            made.addEventListener('click', act);
            return made;
        };
        this.#buttons = {
            addLevel: button('addLevel', () => { this.#add(); }),
            deleteLevel: button('deleteLevel', () => { this.#delete(); }),
            copyLevel: button('copyLevel', () => { this.#copy(); }),
            moveUp: button('moveUp', () => { this.#move(-1); }),
            moveDown: button('moveDown', () => { this.#move(1); }),
        };
        this.#header = this.#checkbox(initial.header);
        this.#header.addEventListener('change', () => { this.#render(); });
        bar.append(...Object.values(this.#buttons), this.#labelled(this.#header, words.sortDialog('header')));

        this.#levelsElement = doc.createElement('div');
        this.#levelsElement.className = 'ex-sheet-sort-levels';

        this.#caseSensitive = this.#checkbox(initial.caseSensitive);
        const options = doc.createElement('div');
        options.className = 'ex-sheet-sort-options';
        options.append(this.#labelled(this.#caseSensitive, words.sortDialog('caseSensitive')));

        this.#refusal = doc.createElement('div');
        this.#refusal.className = 'ex-sheet-sort-refusal';
        this.#refusal.setAttribute('role', 'alert');

        const actions = doc.createElement('div');
        actions.className = 'ex-popover-actions ex-sheet-sort-actions';
        actions.append(button('ok', () => { this.#ok(); }), button('cancel', () => { hooks.cancel(); }));

        this.element.append(bar, this.#levelsElement, options, this.#refusal, actions);
        // Enter is OK wherever the keyboard stands but on a button, which Enter presses, as Excel's dialog takes it.
        this.element.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
            if (event.target instanceof HTMLButtonElement) return;
            event.preventDefault();
            this.#ok();
        });
        this.#render();
    }

    /** Puts the keyboard on the first level's column, as Excel's dialog opens on Sort by. */
    takeKeyboard(): void {
        this.#levelsElement.querySelector('select')?.focus({ preventScroll: true });
    }

    #checkbox(checked: boolean): HTMLInputElement {
        const box = this.#doc.createElement('input');
        box.type = 'checkbox';
        box.checked = checked;
        return box;
    }

    #labelled(control: HTMLElement, text: string): HTMLLabelElement {
        const label = this.#doc.createElement('label');
        label.className = 'ex-sheet-sort-check';
        const words = this.#doc.createElement('span');
        words.textContent = text;
        label.append(control, words);
        return label;
    }

    #columnName(column: SheetSortColumn): string {
        return this.#header.checked && column.header !== undefined && column.header !== '' ? column.header : this.#words.sortColumnName(column.letters);
    }

    #columnOf(index: number): SheetSortColumn {
        const found = this.#columns.find(column => column.column === index);
        if (found === undefined) throw new Error(`Internal: column ${String(index)} is not one the dialog offers.`);
        return found;
    }

    #render(focus?: 'column'): void {
        this.#refusal.textContent = '';
        const doc = this.#doc;
        const rows = this.#levels.map((level, at) => {
            const row = doc.createElement('div');
            row.className = 'ex-sheet-sort-level';
            row.setAttribute('aria-current', at === this.#chosen ? 'true' : 'false');
            row.addEventListener('focusin', () => { this.#choose(at); });
            row.addEventListener('pointerdown', () => { this.#choose(at); });
            const name = doc.createElement('span');
            name.className = 'ex-sheet-sort-level-name';
            name.textContent = this.#words.sortDialog(at === 0 ? 'sortBy' : 'thenBy');
            const column = doc.createElement('select');
            column.className = 'ex-sheet-sort-column';
            column.setAttribute('aria-label', `${name.textContent} ${this.#words.sortDialog('column')}`);
            for (const offered of this.#columns) {
                const option = doc.createElement('option');
                option.value = String(offered.column);
                option.textContent = this.#columnName(offered);
                option.selected = offered.column === level.column;
                column.append(option);
            }
            column.addEventListener('change', () => {
                this.#levels[at] = { column: Number(column.value), descending: level.descending };
                this.#render();
                this.#focusLevel(at);
            });
            const numeric = this.#columnOf(level.column).numeric;
            const order = doc.createElement('select');
            order.className = 'ex-sheet-sort-order';
            order.setAttribute('aria-label', `${name.textContent} ${this.#words.sortDialog('order')}`);
            for (const descending of [false, true]) {
                const option = doc.createElement('option');
                option.value = descending ? 'descending' : 'ascending';
                option.textContent = this.#words.sortDialog(numeric
                    ? (descending ? 'numberDescending' : 'numberAscending')
                    : (descending ? 'textDescending' : 'textAscending'));
                option.selected = level.descending === descending;
                order.append(option);
            }
            order.addEventListener('change', () => {
                this.#levels[at] = { column: level.column, descending: order.value === 'descending' };
            });
            row.append(name, column, order);
            return row;
        });
        this.#levelsElement.replaceChildren(...rows);
        this.#buttons.addLevel.disabled = this.#levels.length >= mostLevels;
        this.#buttons.deleteLevel.disabled = this.#levels.length === 0;
        this.#buttons.copyLevel.disabled = this.#levels.length === 0 || this.#levels.length >= mostLevels;
        this.#buttons.moveUp.disabled = this.#chosen <= 0;
        this.#buttons.moveDown.disabled = this.#chosen >= this.#levels.length - 1;
        if (focus !== undefined) this.#focusLevel(this.#chosen);
    }

    // Puts the keyboard on the column of the level at `at`.
    #focusLevel(at: number): void {
        this.#levelsElement.children.item(at)?.querySelector('select')?.focus({ preventScroll: true });
    }

    #choose(at: number): void {
        if (this.#chosen === at) return;
        this.#chosen = at;
        this.#levelsElement.querySelectorAll('.ex-sheet-sort-level').forEach((row, i) => { row.setAttribute('aria-current', i === at ? 'true' : 'false'); });
        this.#buttons.moveUp.disabled = at <= 0;
        this.#buttons.moveDown.disabled = at >= this.#levels.length - 1;
    }

    // Excel's Add Level adds a level after the one chosen, on the first column no level sorts by yet.
    #add(): void {
        if (this.#levels.length >= mostLevels) return;
        const taken = new Set(this.#levels.map(level => level.column));
        const free = this.#columns.find(column => !taken.has(column.column)) ?? this.#columns[0];
        if (free === undefined) return;
        const at = this.#levels.length === 0 ? 0 : this.#chosen + 1;
        this.#levels.splice(at, 0, { column: free.column, descending: false });
        this.#chosen = at;
        this.#render('column');
    }

    #delete(): void {
        if (this.#levels.length === 0) return;
        this.#levels.splice(this.#chosen, 1);
        this.#chosen = Math.max(0, Math.min(this.#chosen, this.#levels.length - 1));
        this.#render(this.#levels.length === 0 ? undefined : 'column');
        if (this.#levels.length === 0) this.#buttons.addLevel.focus({ preventScroll: true });
    }

    #copy(): void {
        const level = this.#levels[this.#chosen];
        if (level === undefined || this.#levels.length >= mostLevels) return;
        this.#levels.splice(this.#chosen + 1, 0, { ...level });
        this.#chosen++;
        this.#render('column');
    }

    #move(step: number): void {
        const to = this.#chosen + step;
        const level = this.#levels[this.#chosen];
        const other = this.#levels[to];
        if (level === undefined || other === undefined) return;
        this.#levels[to] = level;
        this.#levels[this.#chosen] = other;
        this.#chosen = to;
        this.#render('column');
    }

    #ok(): void {
        // Excel refuses OK where two levels sort by one column, naming it.
        const seen = new Set<number>();
        for (const level of this.#levels) {
            if (seen.has(level.column)) {
                this.#refusal.textContent = this.#words.sortSameColumnTwice(this.#columnName(this.#columnOf(level.column)));
                return;
            }
            seen.add(level.column);
        }
        if (this.#levels.length === 0) {
            this.#hooks.cancel();
            return;
        }
        const refused = this.#hooks.ok({ levels: [...this.#levels], header: this.#header.checked, caseSensitive: this.#caseSensitive.checked });
        if (refused !== undefined) this.#refusal.textContent = refused;
    }
}
