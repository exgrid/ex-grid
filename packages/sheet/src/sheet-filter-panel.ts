// A column's AutoFilter popover (ADR-0733 section 4), as Excel's drop-down lays it out: Sort A to Z and Sort Z to A over
// the AutoFilter's range, Clear Filter From, then the filter itself, a value list of the column's shown texts with
// (Select All), a search and (Blanks) last, or Text Filters or Number Filters, one or two conditions joined by And or Or.
// It is drawn in ExGrid's filter panel's markup and classes, so it looks as the grid's does under each Chrome's tokens;
// it is ExSheet's own because a Sheet's criterion is a list of shown texts and operands in the Sheet's culture, where the
// grid's panel answers a FilterSpec over a Grid Source's typed values. It stands in the popover a Cell Button's press
// opens (ADR-0734). It decides nothing: OK hands the criterion to the Sheet, which filters or says why not.

import type { AutoFilterCondition, AutoFilterCriterion, AutoFilterOperator } from '@ex-grid/sheet-engine';
import type { SheetWords } from './sheet-words';

/** What the popover filters: the column's header, its value list now, its criterion, and whether it holds numbers. */
export interface SheetFilterColumn {
    /** The header cell's text, or the column's letters where it holds none: `Region`. */
    readonly name: string;
    /** The distinct texts the column's cells show in the rows the other columns keep, in Sort A to Z's order. */
    readonly values: readonly string[];
    /** Whether any of those cells is blank: (Blanks), listed last. */
    readonly blanks: boolean;
    /** The column's criterion now, or `undefined` where it has none. */
    readonly criterion: AutoFilterCriterion | undefined;
    /** Whether its first cell holding something below the header is a number: Number Filters, else Text Filters. */
    readonly numeric: boolean;
}

/** What the popover tells the Sheet. */
export interface SheetFilterPanelHooks {
    /** Sort A to Z (`false`) or Z to A (`true`) over the AutoFilter's range by this column. */
    readonly sort: (descending: boolean) => void;
    /** Clear Filter From: the column's criterion goes. */
    readonly clear: () => void;
    /** OK: the Sheet filters by `criterion` (`undefined`: none) and answers `undefined`, or answers why it did not. */
    readonly ok: (criterion: AutoFilterCriterion | undefined) => string | undefined;
    /** Cancel: nothing is filtered. */
    readonly cancel: () => void;
}

// Excel's Custom AutoFilter offers every operator, whichever the column holds; Number Filters list the comparisons first.
const textOperators: readonly AutoFilterOperator[] = ['equals', 'notEquals', 'beginsWith', 'endsWith', 'contains', 'doesNotContain',
    'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual'];
const numberOperators: readonly AutoFilterOperator[] = ['equals', 'notEquals', 'greaterThan', 'greaterThanOrEqual', 'lessThan',
    'lessThanOrEqual', 'beginsWith', 'endsWith', 'contains', 'doesNotContain'];

/** The popover of one column, as one opening shows it. */
export class SheetFilterPanel {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #column: SheetFilterColumn;
    readonly #hooks: SheetFilterPanelHooks;
    readonly #form: HTMLFormElement;
    readonly #refusal: HTMLElement;
    readonly #modeButton: HTMLButtonElement;
    #conditions: boolean;
    // The value list's ticks, by text; the Blank's apart.
    readonly #checked: Set<string>;
    #blankChecked: boolean;
    #search = '';
    #ok: HTMLButtonElement | undefined;
    #first: HTMLElement | undefined;

    constructor(doc: Document, words: SheetWords, column: SheetFilterColumn, hooks: SheetFilterPanelHooks) {
        this.#doc = doc;
        this.#words = words;
        this.#column = column;
        this.#hooks = hooks;
        const criterion = column.criterion;
        this.#conditions = criterion?.kind === 'conditions';
        // A value list opens as the criterion ticks it; with none, every value ticked, as Excel's opens.
        const ticked = criterion?.kind === 'values' ? new Set(criterion.values.map(value => value.toLowerCase())) : undefined;
        this.#checked = new Set(column.values.filter(value => ticked === undefined || ticked.has(value.toLowerCase())));
        this.#blankChecked = criterion?.kind === 'values' ? criterion.blanks : true;

        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-filter';
        const commands = doc.createElement('div');
        commands.className = 'ex-sheet-filter-commands';
        const command = (text: string, act: () => void, disabled = false): HTMLButtonElement => {
            const made = doc.createElement('button');
            made.type = 'button';
            made.className = 'ex-sheet-filter-command';
            made.textContent = text;
            made.disabled = disabled;
            made.addEventListener('click', act);
            return made;
        };
        this.#modeButton = command('', () => {
            this.#conditions = !this.#conditions;
            this.#build();
            this.#first?.focus({ preventScroll: true });
        });
        commands.append(
            command(words.filterPanel(column.numeric ? 'sortSmallest' : 'sortAscending'), () => { hooks.sort(false); }),
            command(words.filterPanel(column.numeric ? 'sortLargest' : 'sortDescending'), () => { hooks.sort(true); }),
            command(words.filterClearFrom(column.name), () => { hooks.clear(); }, criterion === undefined),
            this.#modeButton);
        const body = doc.createElement('div');
        body.className = 'ex-popover-filter';
        this.#form = doc.createElement('form');
        this.#form.className = 'ex-popover-form';
        this.#form.addEventListener('submit', event => {
            event.preventDefault();
            this.#apply();
        });
        this.#refusal = doc.createElement('div');
        this.#refusal.className = 'ex-popover-refusal';
        this.#refusal.setAttribute('role', 'alert');
        body.append(this.#form);
        this.element.append(commands, body);
        this.#build();
    }

    /** Puts the keyboard on the filter's first control: the search, or the first condition's operator. */
    takeKeyboard(): void {
        this.#first?.focus({ preventScroll: true });
    }

    #build(): void {
        this.#modeButton.textContent = this.#conditions
            ? this.#words.filterPanel('valueList')
            : this.#words.filterPanel(this.#column.numeric ? 'numberFilters' : 'textFilters');
        this.#form.replaceChildren();
        this.#refusal.textContent = '';
        if (this.#conditions) this.#buildConditions();
        else this.#buildValueList();
        const actions = this.#doc.createElement('div');
        actions.className = 'ex-popover-actions';
        // OK submits the form, so Enter in a field is OK too; the submit applies, and a click of its own would apply
        // first and leave the browser submitting a form already taken away.
        const ok = this.#doc.createElement('button');
        ok.type = 'submit';
        ok.textContent = this.#words.filterPanel('ok');
        const cancel = this.#button(this.#words.filterPanel('cancel'), () => { this.#hooks.cancel(); });
        actions.append(ok, cancel);
        this.#form.append(this.#refusal, actions);
        this.#ok = ok;
        this.#showCanApply();
    }

    #button(text: string, act: () => void): HTMLButtonElement {
        const made = this.#doc.createElement('button');
        made.type = 'button';
        made.textContent = text;
        made.addEventListener('click', act);
        return made;
    }

    // The texts the search shows, in the list's order: those that hold the search, without regard to case.
    #shown(): readonly string[] {
        const search = this.#search.toLowerCase();
        return search === '' ? this.#column.values : this.#column.values.filter(value => value.toLowerCase().includes(search));
    }

    #blankShown(): boolean {
        return this.#column.blanks && (this.#search === '' || this.#words.filterPanel('blanks').toLowerCase().includes(this.#search.toLowerCase()));
    }

    #buildValueList(): void {
        const doc = this.#doc;
        const search = doc.createElement('input');
        search.type = 'search';
        search.placeholder = this.#words.filterPanel('search');
        search.setAttribute('aria-label', search.placeholder);
        search.value = this.#search;
        const list = doc.createElement('div');
        list.className = 'ex-popover-list ex-value-list';
        const all = doc.createElement('button');
        all.type = 'button';
        all.setAttribute('role', 'checkbox');
        all.className = 'ex-select-all';
        const fill = (): void => {
            const shown = this.#shown();
            const blank = this.#blankShown();
            const ticked = shown.filter(value => this.#checked.has(value)).length + (blank && this.#blankChecked ? 1 : 0);
            const count = shown.length + (blank ? 1 : 0);
            all.setAttribute('aria-checked', ticked === 0 ? 'false' : ticked === count ? 'true' : 'mixed');
            all.textContent = this.#words.filterPanel(this.#search === '' ? 'selectAll' : 'selectAllSearchResults');
            const entry = (text: string, checked: boolean, set: (to: boolean) => void): HTMLLabelElement => {
                const label = doc.createElement('label');
                const box = doc.createElement('input');
                box.type = 'checkbox';
                box.checked = checked;
                box.addEventListener('change', () => {
                    set(box.checked);
                    fill();
                });
                label.append(box, text);
                return label;
            };
            const labels = shown.map(value => entry(value, this.#checked.has(value), to => {
                if (to) this.#checked.add(value);
                else this.#checked.delete(value);
            }));
            if (blank) labels.push(entry(this.#words.filterPanel('blanks'), this.#blankChecked, to => { this.#blankChecked = to; }));
            // The keyboard stays on the control it was on, drawn again in the same place.
            const active = doc.activeElement;
            const held = active !== null && list.contains(active) ? [...list.querySelectorAll('input, button')].indexOf(active) : -1;
            list.replaceChildren(all, ...labels);
            if (held >= 0) list.querySelectorAll<HTMLElement>('input, button').item(held).focus({ preventScroll: true });
            this.#showCanApply();
        };
        all.addEventListener('click', () => {
            const to = all.getAttribute('aria-checked') !== 'true';
            for (const value of this.#shown()) {
                if (to) this.#checked.add(value);
                else this.#checked.delete(value);
            }
            if (this.#blankShown()) this.#blankChecked = to;
            fill();
        });
        search.addEventListener('input', () => {
            this.#search = search.value;
            fill();
        });
        this.#form.append(search, list);
        fill();
        this.#first = search;
    }

    #buildConditions(): void {
        const doc = this.#doc;
        const criterion = this.#column.criterion;
        const held: readonly AutoFilterCondition[] = criterion?.kind === 'conditions' ? criterion.conditions : [];
        const operators = this.#column.numeric ? numberOperators : textOperators;
        const caption = doc.createElement('div');
        caption.className = 'ex-sheet-filter-caption';
        caption.textContent = this.#words.filterShowRowsWhere(this.#column.name);
        const condition = (at: number, optional: boolean): { readonly row: HTMLElement; readonly operator: HTMLSelectElement; readonly operand: HTMLInputElement } => {
            const row = doc.createElement('div');
            row.className = at === 0 ? 'ex-sheet-filter-condition' : 'ex-sheet-filter-condition ex-popover-second';
            const operator = doc.createElement('select');
            operator.setAttribute('aria-label', this.#words.filterPanel(at === 0 ? 'firstOperator' : 'secondOperator'));
            if (optional) {
                const none = doc.createElement('option');
                none.value = '';
                none.textContent = this.#words.filterPanel('none');
                operator.append(none);
            }
            const chosen = held[at]?.operator ?? (optional ? '' : 'equals');
            for (const offered of operators) {
                const option = doc.createElement('option');
                option.value = offered;
                option.textContent = this.#words.filterOperator(offered);
                option.selected = offered === chosen;
                operator.append(option);
            }
            const operand = doc.createElement('input');
            operand.type = 'text';
            operand.setAttribute('aria-label', this.#words.filterPanel(at === 0 ? 'firstValue' : 'secondValue'));
            operand.value = held[at]?.operand ?? ''; // oxlint-disable-line -- a condition the criterion does not hold opens with nothing typed
            operand.addEventListener('input', () => { this.#refusal.textContent = ''; });
            row.append(operator, operand);
            return { row, operator, operand };
        };
        const first = condition(0, false);
        const second = condition(1, true);
        const join = doc.createElement('div');
        join.className = 'ex-popover-join';
        join.setAttribute('role', 'radiogroup');
        const name = `ex-sheet-filter-join-${String(++joins)}`;
        const radio = (value: 'and' | 'or'): HTMLLabelElement => {
            const label = doc.createElement('label');
            const input = doc.createElement('input');
            input.type = 'radio';
            input.name = name;
            input.value = value;
            input.checked = (criterion?.kind === 'conditions' ? criterion.join : 'and') === value;
            label.append(input, this.#words.filterPanel(value));
            return label;
        };
        join.append(radio('and'), radio('or'));
        this.#form.append(caption, first.row, join, second.row);
        this.#first = first.operator;
        this.#readConditions = () => {
            const conditions: AutoFilterCondition[] = [{ operator: operatorOf(first.operator.value), operand: first.operand.value }];
            if (second.operator.value !== '') conditions.push({ operator: operatorOf(second.operator.value), operand: second.operand.value });
            const joined = join.querySelector<HTMLInputElement>('input:checked')?.value === 'or' ? 'or' : 'and';
            return { kind: 'conditions', conditions, join: joined };
        };
    }

    #readConditions: (() => AutoFilterCriterion) | undefined;

    // OK is unavailable while a value list keeps nothing, as Excel's is.
    #showCanApply(): void {
        if (this.#ok === undefined) return;
        this.#ok.disabled = !this.#conditions && this.#shown().every(value => !this.#checked.has(value)) && !(this.#blankShown() && this.#blankChecked);
    }

    #apply(): void {
        if (this.#ok?.disabled === true) return;
        let criterion: AutoFilterCriterion | undefined;
        if (this.#conditions) {
            const read = this.#readConditions;
            if (read === undefined) throw new Error('Internal: the condition form was not drawn.');
            criterion = read();
            if (criterion.kind === 'conditions' && criterion.conditions.some(c => c.operand.trim() === '')) {
                this.#refusal.textContent = this.#words.filterPanel('operandMissing');
                return;
            }
        } else {
            // Over a search, the results ticked are kept, as Excel's search keeps them; with none, every value ticked.
            const shown = this.#shown();
            const values = shown.filter(value => this.#checked.has(value));
            const blanks = this.#blankShown() && this.#blankChecked;
            const every = this.#search === '' && values.length === this.#column.values.length && (blanks || !this.#column.blanks);
            criterion = every ? undefined : { kind: 'values', values, blanks };
        }
        const refused = this.#hooks.ok(criterion);
        if (refused !== undefined) this.#refusal.textContent = refused;
    }
}

let joins = 0;

// The operator an option of the condition form names: one of those it offers.
function operatorOf(value: string): AutoFilterOperator {
    const found = textOperators.find(offered => offered === value);
    if (found === undefined) throw new Error(`Internal: '${value}' is not an operator the condition form offers.`);
    return found;
}
