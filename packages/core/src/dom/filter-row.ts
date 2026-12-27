// The Filter Row (ADR-0853): a row of fields between the header and the rows, one over each column the source may be asked
// about, each holding its column's condition as a line of text. A field keeps only what is typed and not yet asked; what is
// in force is the Filter's, which the source holds. A condition a line cannot say is shown read-only, and its column's menu
// is where it is changed. The fields are out of the tab order, as every header control is (ADR-0080): Tab goes from one to
// the next, and the column menu is the keyboard's way to the same condition.

import { onceRested } from '../../../shared/src/rest';
import { filterSummaryOf, filterTextOf, readFilterText, type FilterTextColumn } from '../chrome/filter-text';
import { refusalText } from '../chrome/operand-reading';
import type { FilterSpec } from '../query/filter';
import { specsEqual } from '../source/filters';
import type { GridClock } from '../source/grid-clock';
import { writeStyle } from './own-styles';
import { restMs } from './search-box';

/** The Filter Row's declaration in a grid's options (ADR-0853). */
export interface FilterRowOptions {
    /** Shows the Filter Row (ADR-0853): a field under each header, whose text is the column's condition. A bare text is
     * looked for inside a text column and is the value of any other; `=`, `<>`, `>`, `>=`, `<` and `<=` compare. Its
     * height is the header row's and comes off `viewportHeight`. Off unless given, and with a hidden header there is none. */
    readonly showFilterRow?: boolean;
}

/** What the row tells the grid. */
export interface FilterRowHooks {
    /** The column's condition is to be `spec`, or none. */
    readonly ask: (column: string, spec: FilterSpec | undefined) => void;
    /** Enter on a text that does not read as a condition: why, as a sentence. */
    readonly refused: (sentence: string) => void;
    /** Tab from a field, 1 forward and -1 back; whether another field takes the keyboard. */
    readonly move: (column: string, step: 1 | -1) => boolean;
    /** The keyboard goes to the grid: Escape, or ↓. */
    readonly toGrid: () => void;
    /** The column's menu is asked for, over a condition a line cannot say or by Alt+↓. */
    readonly menu: (column: string) => void;
    /** Something typed began to wait, or stopped waiting. */
    readonly waited: () => void;
    /** A field took the keyboard. */
    readonly focused: () => void;
}

/** One column's field as a pass shows it. */
export interface FilterRowField {
    readonly name: string;
    /** Its place among the columns, from 0. */
    readonly index: number;
    readonly pinned: boolean;
    readonly style: string;
    /** Where it stands, for a field kept while its column is scrolled out of the painted ones. */
    readonly awayStyle: string;
    /** The column as its text is read, or undefined where the source may not be asked about it: no field then. */
    readonly column: FilterTextColumn | undefined;
    readonly spec: FilterSpec | undefined;
    readonly label: string;
    readonly textOf: (value: unknown) => string;
}

/** What one pass shows. */
export interface FilterRowPaint {
    readonly topPx: number;
    readonly heightPx: number;
    /** Its place in the accessibility tree's rows, from 1. */
    readonly rowIndex: number;
    /** The width of the Row Headings' column, as its style, where the grid has one. */
    readonly lead: string | undefined;
    /** The style of the space standing for the scrollable columns before the painted ones, where there are any. */
    readonly gap: string | undefined;
    /** The first column pinned at the right edge, by its place among the columns, and the style of the space ahead of it for
     * the scrollable columns not painted, where there are any (ADR-0857). */
    readonly trailing: { readonly first: number; readonly gap: string | undefined };
    readonly fields: readonly FilterRowField[];
    /** Any column's field, for the one that holds the keyboard. */
    readonly fieldOf: (name: string) => FilterRowField | undefined;
    readonly words: (id: string) => string;
}

interface Field {
    readonly cell: HTMLElement;
    readonly control: HTMLInputElement | HTMLSelectElement;
    shown: FilterRowField;
    /** The condition the field last showed, none before it showed any. */
    said: { readonly spec: FilterSpec | undefined } | undefined;
}

/** The row's elements and the listeners on them. */
export class FilterRow {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #clock: GridClock;
    readonly #hooks: FilterRowHooks;
    readonly #fields = new Map<string, Field>();
    readonly #lead: HTMLElement;
    readonly #gap: HTMLElement;
    readonly #trailingGap: HTMLElement;
    #words: (id: string) => string = id => id;
    // The one field typed in and not yet asked: another takes the keyboard only by a blur, which asks it.
    #rest: { readonly name: string; readonly cancel: () => void } | undefined;
    #removing = false;

    constructor(doc: Document, id: string, clock: GridClock, hooks: FilterRowHooks) {
        this.#doc = doc;
        this.#clock = clock;
        this.#hooks = hooks;
        this.element = doc.createElement('div');
        this.element.className = 'ex-filter-row';
        this.element.id = id;
        this.element.setAttribute('role', 'row');
        this.#lead = doc.createElement('div');
        this.#lead.className = 'ex-headings-corner';
        this.#gap = doc.createElement('div');
        this.#gap.className = 'ex-gap';
        this.#trailingGap = doc.createElement('div');
        this.#trailingGap.className = 'ex-gap';
        for (const space of [this.#lead, this.#gap, this.#trailingGap]) space.setAttribute('aria-hidden', 'true');
    }

    /** Whether something typed waits to be asked. */
    get waiting(): boolean {
        return this.#rest !== undefined;
    }

    /** Whether `element` is a field of the row's. */
    owns(element: EventTarget | null): boolean {
        return [...this.#fields.values()].some(({ control }) => control === element);
    }

    /** Gives a column's field the keyboard, its text selected; false where no field of it is painted. */
    focus(name: string): boolean {
        const field = this.#fields.get(name);
        if (field === undefined) return false;
        field.control.focus({ preventScroll: true });
        if ('select' in field.control) field.control.select();
        return true;
    }

    paint(paint: FilterRowPaint): void {
        this.#words = paint.words;
        writeStyle(this.element, `top: ${paint.topPx}px; height: ${paint.heightPx}px`);
        this.element.setAttribute('aria-rowindex', String(paint.rowIndex));
        const shown = [...paint.fields];
        // The field that holds the keyboard stays, wherever its column has scrolled: taken away, the next key typed
        // would be the grid's, and open an edit.
        const held = [...this.#fields.values()].find(({ control }) => control === this.#doc.activeElement);
        const away = held === undefined || shown.some(({ name }) => name === held.shown.name) ? undefined : paint.fieldOf(held.shown.name);
        if (away !== undefined) shown.push({ ...away, style: away.awayStyle });
        const names = new Set(shown.map(({ name }) => name));
        for (const [name, field] of this.#fields) {
            if (names.has(name)) continue;
            if (this.#rest?.name === name) this.#stopRest();
            this.#fields.delete(name);
            this.#removing = true;
            field.cell.remove();
            this.#removing = false;
        }
        const cells: HTMLElement[] = [];
        if (paint.lead !== undefined) {
            writeStyle(this.#lead, paint.lead);
            cells.push(this.#lead);
        }
        let gap = paint.gap;
        let trailingGap = paint.trailing.gap;
        for (const field of shown) {
            if (gap !== undefined && !field.pinned) {
                writeStyle(this.#gap, gap);
                cells.push(this.#gap);
                gap = undefined;
            }
            if (trailingGap !== undefined && field.index >= paint.trailing.first) {
                writeStyle(this.#trailingGap, trailingGap);
                cells.push(this.#trailingGap);
                trailingGap = undefined;
            }
            cells.push(this.#paintField(field));
        }
        arrange(this.element, cells);
    }

    /** The row is going: nothing typed is asked. */
    dispose(): void {
        this.#stopRest();
        this.#removing = true;
        this.element.remove();
        this.#removing = false;
    }

    #paintField(shown: FilterRowField): HTMLElement {
        const boolean = shown.column?.type === 'boolean';
        const existing = this.#fields.get(shown.name);
        const field = existing !== undefined && ('options' in existing.control) === boolean ? existing : this.#field(shown, boolean);
        field.shown = shown;
        const { cell, control } = field;
        cell.className = shown.pinned ? 'ex-filter-cell ex-pinned' : 'ex-filter-cell';
        writeStyle(cell, shown.style);
        cell.setAttribute('aria-colindex', String(shown.index + 1));
        control.hidden = shown.column === undefined;
        control.setAttribute('aria-label', shown.label);
        const first = field.said === undefined;
        const changed = field.said === undefined || !sameCondition(field.said.spec, shown.spec);
        if (!changed || this.#rest?.name === shown.name) return cell;
        field.said = { spec: shown.spec };
        // What was typed and reads as the condition in force stands as it was typed.
        const reads = this.#read(field);
        if (first || reads === undefined || !('spec' in reads) || !sameCondition(reads.spec, shown.spec) || isSummary(control)) this.#say(field);
        return cell;
    }

    #field(shown: FilterRowField, boolean: boolean): Field {
        const doc = this.#doc;
        const cell = doc.createElement('div');
        cell.setAttribute('role', 'gridcell');
        const control = boolean ? doc.createElement('select') : doc.createElement('input');
        control.className = 'ex-filter-field';
        control.tabIndex = -1;
        if ('type' in control && !boolean) for (const [name, value] of [['type', 'text'], ['autocomplete', 'off'], ['spellcheck', 'false'], ['enterkeyhint', 'search']] as const) control.setAttribute(name, value);
        cell.append(control);
        const field: Field = { cell, control, shown, said: undefined };
        this.#fields.set(shown.name, field);
        control.addEventListener('focus', () => { this.#hooks.focused(); });
        control.addEventListener('blur', () => { this.#left(field); });
        cell.addEventListener('keydown', event => { this.#onKey(field, event); });
        if (boolean) {
            control.addEventListener('change', () => { this.#ask(field); });
            return field;
        }
        control.addEventListener('input', event => {
            if (Reflect.get(event, 'isComposing') !== true) this.#typed(field);
        });
        control.addEventListener('compositionend', () => { this.#typed(field); });
        control.addEventListener('click', () => { if (isSummary(control)) this.#hooks.menu(field.shown.name); });
        return field;
    }

    #onKey(field: Field, event: KeyboardEvent): void {
        if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey) return;
        const { name } = field.shown;
        const summary = isSummary(field.control);
        if (event.altKey) {
            if (event.key !== 'ArrowDown') return;
            this.#hooks.menu(name);
        } else if (event.key === 'Tab') {
            if (!this.#hooks.move(name, event.shiftKey ? -1 : 1)) return;
        } else if (event.key === 'Escape') {
            const reading = this.#read(field);
            const changed = this.waiting || (reading !== undefined && 'refused' in reading);
            this.#stopRest();
            this.#say(field);
            if (changed) this.#hooks.waited();
            else this.#hooks.toGrid();
        } else if (event.key === 'Enter') {
            if (summary) this.#hooks.menu(name);
            else this.#ask(field, true);
        } else if (summary && (event.key === 'Delete' || event.key === 'Backspace')) {
            this.#hooks.ask(name, undefined);
        } else if (event.key === 'ArrowDown' && !('options' in field.control)) {
            this.#ask(field);
            this.#hooks.toGrid();
        } else return;
        event.preventDefault();
    }

    #typed(field: Field): void {
        this.#stopRest();
        this.#mark(field, undefined);
        this.#rest = { name: field.shown.name, cancel: onceRested(this.#clock, restMs, () => { this.#ask(field); }) };
        this.#hooks.waited();
    }

    // Asks what the field holds. A text that reads as no condition is marked, and what was in force stays in force.
    #ask(field: Field, saying = false): void {
        this.#stopRest();
        const reading = this.#read(field);
        const { column, name, spec } = field.shown;
        if (reading !== undefined && column !== undefined) {
            if ('refused' in reading) {
                const why = refusalText(reading.refused, reading.operand, column.culture, this.#words);
                this.#mark(field, why);
                if (saying && why !== undefined) this.#hooks.refused(why);
            } else if (!sameCondition(reading.spec, spec)) this.#hooks.ask(name, reading.spec);
        }
        this.#hooks.waited();
    }

    // Left, a field asks what waits, and shows the condition in force again: a text that asked nothing would be read as one that did.
    #left(field: Field): void {
        if (this.#removing) return;
        if (this.#rest?.name === field.shown.name) this.#ask(field);
        const reading = this.#read(field);
        if (reading !== undefined && 'refused' in reading) this.#say(field);
    }

    // What the field's text reads as; undefined where it is a summary, or the column has no field.
    #read({ control, shown }: Field): ReturnType<typeof readFilterText> | undefined {
        return shown.column === undefined || isSummary(control) ? undefined : readFilterText(control.value, shown.column);
    }

    // Shows the condition in force.
    #say(field: Field): void {
        const { control, shown } = field;
        const { column, spec, textOf } = shown;
        if (column === undefined) return;
        this.#mark(field, undefined);
        const text = filterTextOf(spec, column);
        const summary = spec === undefined ? '' : filterSummaryOf(spec, column, textOf);
        if ('options' in control) {
            const choices = [['', ''], ['true', textOf(true)], ['false', textOf(false)]];
            const chosen = text === undefined ? summaryValue : text;
            if (!choices.some(([value]) => value === chosen)) choices.push([chosen, summary]);
            control.replaceChildren(...choices.map(([value, said]) => {
                const option = this.#doc.createElement('option');
                option.value = String(value);
                option.textContent = String(said);
                return option;
            }));
            control.value = chosen;
            return;
        }
        control.readOnly = text === undefined;
        control.value = text === undefined ? summary : text;
        if (text === undefined) control.title = summary;
    }

    #mark({ control }: Field, why: string | undefined): void {
        if (why === undefined) {
            control.removeAttribute('aria-invalid');
            control.removeAttribute('title');
        } else {
            control.setAttribute('aria-invalid', 'true');
            control.title = why;
        }
    }

    #stopRest(): void {
        this.#rest?.cancel();
        this.#rest = undefined;
    }
}

// The choice of a boolean's field that stands for a condition its choices cannot say. No condition reads as it.
const summaryValue = 'summary';

function isSummary(control: HTMLInputElement | HTMLSelectElement): boolean {
    return 'options' in control ? control.value === summaryValue : control.readOnly;
}

function sameCondition(a: FilterSpec | undefined, b: FilterSpec | undefined): boolean {
    return a === b || (a !== undefined && b !== undefined && specsEqual(a, b));
}

// Puts `cells` in order without moving one that stands in its place: a field moved in the document loses the keyboard.
function arrange(parent: HTMLElement, cells: readonly HTMLElement[]): void {
    const kept = new Set<Element>(cells);
    for (const child of Array.from(parent.children).filter(each => !kept.has(each))) child.remove();
    for (const [i, cell] of cells.entries()) {
        const at = parent.children.item(i);
        if (at !== cell) parent.insertBefore(cell, at);
    }
}
