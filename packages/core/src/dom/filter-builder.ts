// The Filter Builder (ADR-0855): a band above the header that says the conditions across columns in force and opens the panel
// they are put together in. The conditions are the Filter's `where`, which the source holds, so a view brought back, or a
// condition set in code, is said here. The panel edits a draft of its own and hands the grid a group once it is accepted.

import { filterGroupDepth, type FilterGroup } from '../query/filter-group';
import { filterPeriods } from '../query/filter-periods';
import type { FilterOperator } from '../query/filter';
import {
    builderOperators, builderPeriods, conditionSummary, draftOf, groupOf, newCondition, refusalOf, takesValue,
    type DraftCondition, type DraftGroup, type FilterBuilderColumn, type FilterBuilderTest,
} from '../chrome/filter-builder-model';
import { filterBuilderLabelIds } from '../chrome/filter-builder-words';
import { filterPanelLabelIds, operatorLabelId, periodLabelId } from '../chrome/filter-panel-words';
import { writeStyle } from './own-styles';

/** The Filter Builder's declaration in a grid's options (ADR-0855). */
export interface FilterBuilderOptions {
    /** Shows the Filter Builder (ADR-0855): a band above the header that says the conditions across columns, and whose
     * button opens a panel to put them together with And, Or and groups. The source answers them as the Filter's `where`. Its
     * height is the header row's and comes off `viewportHeight`; beside the Search Box the two share one band. Off unless
     * given. */
    readonly showFilterBuilder?: boolean;
}

/** What one pass shows in the band. */
export interface FilterBuilderBandPaint {
    readonly style: string;
    /** The conditions in one line; empty for none. */
    readonly summary: string;
    readonly enabled: boolean;
    readonly openLabel: string;
    readonly clearLabel: string;
}

/** What the band tells the grid. */
export interface FilterBuilderBandHooks {
    readonly open: () => void;
    readonly clear: () => void;
    readonly toGrid: () => void;
    readonly focused: () => void;
}

/** The band: the button, the line, and the button that takes the conditions away. */
export class FilterBuilderBand {
    readonly element: HTMLElement;
    readonly button: HTMLButtonElement;
    readonly #line: HTMLElement;
    readonly #clear: HTMLButtonElement;

    constructor(doc: Document, id: string, hooks: FilterBuilderBandHooks) {
        this.element = doc.createElement('div');
        this.element.className = 'ex-builder-band';
        this.button = doc.createElement('button');
        for (const [name, value] of Object.entries({ type: 'button', class: 'ex-builder-open', 'aria-haspopup': 'dialog', 'aria-describedby': id, 'data-ex-claims': 'click' })) this.button.setAttribute(name, value);
        this.#line = doc.createElement('span');
        this.#line.className = 'ex-builder-line';
        this.#line.id = id;
        this.#clear = removeButton(doc, 'ex-builder-clear');
        this.#clear.tabIndex = -1;
        this.element.append(this.button, this.#line, this.#clear);
        this.button.addEventListener('click', () => { hooks.open(); });
        this.button.addEventListener('focus', () => { hooks.focused(); });
        this.button.addEventListener('keydown', event => {
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            if (event.key === 'Escape' || event.key === 'ArrowDown') hooks.toGrid();
            else if (event.key === 'Delete' || event.key === 'Backspace') hooks.clear();
            else return;
            event.preventDefault();
        });
        this.#clear.addEventListener('click', () => { hooks.clear(); });
    }

    paint({ style, summary, enabled, openLabel, clearLabel }: FilterBuilderBandPaint): void {
        writeStyle(this.element, style);
        if (this.button.textContent !== openLabel) this.button.textContent = openLabel;
        this.button.disabled = !enabled;
        if (this.#line.textContent !== summary) {
            this.#line.textContent = summary;
            this.#line.title = summary;
        }
        if (this.#clear.getAttribute('aria-label') !== clearLabel) this.#clear.setAttribute('aria-label', clearLabel);
        this.#clear.hidden = summary === '';
    }
}

/** What the panel needs of the grid. */
export interface FilterBuilderPanelOptions {
    /** A name unique to this opening, for its fields' messages. */
    readonly id: string;
    readonly columns: readonly FilterBuilderColumn[];
    /** The conditions in force. */
    readonly group: FilterGroup | undefined;
    readonly words: (id: string) => string;
    /** The conditions accepted; undefined for none. */
    readonly apply: (group: FilterGroup | undefined) => void;
    readonly cancel: () => void;
    /** A value refused, in the words the panel shows. */
    readonly refused: (words: string) => void;
}

/** The panel's form: a tree of groups and conditions. */
export class FilterBuilderPanel {
    readonly element: HTMLFormElement;
    readonly #doc: Document;
    readonly #options: FilterBuilderPanelOptions;
    readonly #draft: DraftGroup;
    readonly #tree: HTMLElement;
    readonly #refusals = new Map<DraftCondition, string>();
    // The control each part of the draft is reached by once the tree is drawn again.
    readonly #controls = new Map<DraftCondition | DraftGroup, HTMLElement>();
    readonly #tests = new Map<DraftCondition, HTMLElement>();
    readonly #fields = new Map<DraftCondition, HTMLElement>();

    constructor(doc: Document, options: FilterBuilderPanelOptions) {
        this.#doc = doc;
        this.#options = options;
        this.#draft = draftOf(options.group, name => this.#columnOf(name));
        this.element = doc.createElement('form');
        this.element.className = 'ex-builder';
        this.element.noValidate = true;
        this.element.setAttribute('data-ex-claims', 'submit');
        this.#tree = doc.createElement('div');
        this.#tree.className = 'ex-builder-tree';
        const actions = doc.createElement('div');
        actions.className = 'ex-popover-actions';
        const ok = doc.createElement('button');
        ok.type = 'submit';
        ok.className = 'ex-builder-apply';
        ok.textContent = options.words(filterPanelLabelIds.ok);
        const cancel = this.#button('ex-builder-cancel', options.words(filterPanelLabelIds.cancel), () => { options.cancel(); });
        actions.append(ok, cancel);
        this.element.append(this.#tree, actions);
        this.element.addEventListener('submit', event => {
            event.preventDefault();
            this.#accept();
        });
        const [first] = options.columns;
        // Opened with nothing in force, it offers a condition to fill rather than an empty box.
        if (this.#draft.items.length === 0 && first !== undefined) this.#draft.items.push(newCondition(first));
        this.#draw();
    }

    /** Puts the keyboard where the building begins: the first condition's column. */
    focusFirst(): void {
        const [first] = this.#draft.items;
        this.#controls.get(first === undefined ? this.#draft : first)?.focus({ preventScroll: true });
    }

    #columnOf(name: string): FilterBuilderColumn | undefined {
        return this.#options.columns.find(column => column.name === name);
    }

    #accept(): void {
        this.#refusals.clear();
        const refuse = (group: DraftGroup): void => {
            for (const item of group.items) {
                if (item.kind === 'group') {
                    refuse(item);
                    continue;
                }
                const column = this.#columnOf(item.column);
                const why = column === undefined ? undefined : refusalOf(item, column);
                if (why !== undefined) this.#refusals.set(item, why);
            }
        };
        refuse(this.#draft);
        const [refused] = this.#refusals;
        if (refused === undefined) {
            this.#options.apply(groupOf(this.#draft, name => this.#columnOf(name)));
            return;
        }
        this.#draw();
        this.#fields.get(refused[0])?.focus();
        this.#options.refused(refused[1]);
    }

    // Drawn whole each time its shape changes, and the keyboard put back on the part it was on.
    #draw(focus?: DraftCondition | DraftGroup): void {
        this.#controls.clear();
        this.#tests.clear();
        this.#fields.clear();
        this.#tree.replaceChildren(this.#group(this.#draft, undefined, 1));
        if (focus !== undefined) this.#controls.get(focus)?.focus();
    }

    #group(group: DraftGroup, parent: DraftGroup | undefined, depth: number): HTMLElement {
        const { words, columns } = this.#options;
        const element = this.#element('div', 'ex-builder-group');
        element.setAttribute('role', 'group');
        const head = this.#element('div', 'ex-builder-head');
        const combinator = this.#select('ex-builder-combinator', words(filterBuilderLabelIds.combinator),
            [['and', words(filterBuilderLabelIds.all)], ['or', words(filterBuilderLabelIds.any)]], group.combinator, chosen => {
                group.combinator = chosen === 'or' ? 'or' : 'and';
                element.setAttribute('aria-label', words(group.combinator === 'or' ? filterBuilderLabelIds.any : filterBuilderLabelIds.all));
            });
        element.setAttribute('aria-label', words(group.combinator === 'or' ? filterBuilderLabelIds.any : filterBuilderLabelIds.all));
        this.#controls.set(group, combinator);
        const [first] = columns;
        const add = (made: DraftCondition | DraftGroup, focus: DraftCondition): void => {
            group.items.push(made);
            this.#draw(focus);
        };
        head.append(combinator);
        if (first !== undefined) {
            head.append(this.#button('ex-builder-add', words(filterBuilderLabelIds.addCondition), () => {
                const condition = newCondition(first);
                add(condition, condition);
            }));
            if (depth < filterGroupDepth) {
                head.append(this.#button('ex-builder-add', words(filterBuilderLabelIds.addGroup), () => {
                    const condition = newCondition(first);
                    // The other way of combining, which is what a group inside a group is for.
                    add({ kind: 'group', combinator: group.combinator === 'and' ? 'or' : 'and', items: [condition] }, condition);
                }));
            }
        }
        if (parent !== undefined) head.append(this.#remove(group, parent, words(filterBuilderLabelIds.removeGroup)));
        element.append(head, ...group.items.map(item => (item.kind === 'group' ? this.#group(item, group, depth + 1) : this.#condition(item, group))));
        return element;
    }

    #condition(draft: DraftCondition, parent: DraftGroup): HTMLElement {
        const { words, columns } = this.#options;
        const element = this.#element('div', 'ex-builder-condition');
        const remove = this.#remove(draft, parent, words(filterBuilderLabelIds.removeCondition));
        const column = this.#columnOf(draft.column);
        if (draft.kept !== undefined || column === undefined) {
            const said = this.#element('span', 'ex-builder-kept');
            said.textContent = column === undefined || draft.kept === undefined ? draft.column : `${column.header} ${conditionSummary(draft.kept, column)}`;
            said.title = said.textContent;
            this.#controls.set(draft, remove);
            element.append(said, remove);
            return element;
        }
        const of = this.#select('ex-builder-column', words(filterBuilderLabelIds.column), columns.map(({ name, header }) => [name, header]), draft.column, name => {
            const next = this.#columnOf(name);
            if (next === undefined) throw new Error(`Internal: the builder offered column '${name}', which it does not have.`);
            // The operator and the value stand where the new column reads them alike.
            const keeps = next.type === column.type && next.dateType === column.dateType;
            Object.assign(draft, keeps ? { column: name } : { ...newCondition(next) });
            this.#refusals.delete(draft);
            this.#draw(draft);
        });
        this.#controls.set(draft, of);
        const test = this.#select('ex-builder-operator', words(filterBuilderLabelIds.operator),
            builderOperators(column).map(operator => [operator, words(operatorLabelId(operator))]), testValue(draft.test), chosen => {
                draft.test = testOf(chosen, column);
                this.#refusals.delete(draft);
                this.#draw();
                this.#tests.get(draft)?.focus();
            });
        const periods = builderPeriods(column);
        if (periods.length > 0) {
            const offered = this.#doc.createElement('optgroup');
            offered.label = words(filterPanelLabelIds.period);
            offered.append(...periods.map(period => this.#option(periodValue(period), words(periodLabelId(period)))));
            test.append(offered);
            test.value = testValue(draft.test);
        }
        this.#tests.set(draft, test);
        element.append(of, test);
        if (takesValue(draft.test)) element.append(this.#value(draft, column, element));
        element.append(remove);
        const why = this.#refusals.get(draft);
        if (why !== undefined) {
            const message = this.#element('p', 'ex-builder-message');
            message.id = `${this.#options.id}-message-${[...this.#refusals.keys()].indexOf(draft)}`;
            message.textContent = why;
            const field = this.#fields.get(draft);
            field?.setAttribute('aria-invalid', 'true');
            field?.setAttribute('aria-describedby', message.id);
            element.append(message);
        }
        return element;
    }

    #value(draft: DraftCondition, column: FilterBuilderColumn, condition: HTMLElement): HTMLElement {
        const name = this.#options.words(filterBuilderLabelIds.value);
        if (column.type === 'boolean') {
            const choice = this.#select('ex-builder-value', name, [['true', column.textOf(true)], ['false', column.textOf(false)]], draft.text, chosen => { draft.text = chosen; });
            this.#fields.set(draft, choice);
            return choice;
        }
        const field = this.#doc.createElement('input');
        for (const [attribute, value] of Object.entries({ type: 'text', class: 'ex-builder-value', autocomplete: 'off', spellcheck: 'false', 'aria-label': name })) field.setAttribute(attribute, value);
        field.value = draft.text;
        field.addEventListener('input', () => {
            draft.text = field.value;
            if (!this.#refusals.delete(draft)) return;
            // The words of a refusal go as soon as the value they refuse does.
            field.removeAttribute('aria-invalid');
            field.removeAttribute('aria-describedby');
            condition.querySelector('.ex-builder-message')?.remove();
        });
        this.#fields.set(draft, field);
        return field;
    }

    #remove(item: DraftCondition | DraftGroup, parent: DraftGroup, label: string): HTMLButtonElement {
        const button = removeButton(this.#doc, 'ex-builder-remove');
        button.setAttribute('aria-label', label);
        button.addEventListener('click', () => {
            const at = parent.items.indexOf(item);
            parent.items.splice(at, 1);
            const next = parent.items[Math.min(at, parent.items.length - 1)];
            this.#draw(next === undefined ? parent : next);
        });
        return button;
    }

    #element(name: 'div' | 'span' | 'p', className: string): HTMLElement {
        const element = this.#doc.createElement(name);
        element.className = className;
        return element;
    }

    #button(className: string, text: string, pressed: () => void): HTMLButtonElement {
        const button = this.#doc.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = text;
        button.addEventListener('click', pressed);
        return button;
    }

    #select(className: string, label: string, options: readonly (readonly [value: string, text: string])[], value: string, chosen: (value: string) => void): HTMLSelectElement {
        const select = this.#doc.createElement('select');
        select.className = className;
        select.setAttribute('aria-label', label);
        select.append(...options.map(([each, text]) => this.#option(each, text)));
        select.value = value;
        select.addEventListener('change', () => { chosen(select.value); });
        return select;
    }

    #option(value: string, text: string): HTMLOptionElement {
        const option = this.#doc.createElement('option');
        option.value = value;
        option.textContent = text;
        return option;
    }
}

function removeButton(doc: Document, className: string): HTMLButtonElement {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = `ex-cross ${className}`;
    button.setAttribute('data-ex-claims', 'click');
    return button;
}

// A period's option is told from an operator's by its prefix, which no operator has.
const periodPrefix = 'period-';
const periodValue = (period: string): string => `${periodPrefix}${period}`;

function testValue(test: FilterBuilderTest): string {
    return 'period' in test ? periodValue(test.period) : test.operator;
}

function testOf(value: string, column: FilterBuilderColumn): FilterBuilderTest {
    const period = filterPeriods.find(each => periodValue(each) === value);
    if (period !== undefined) return { period };
    const operator: FilterOperator | undefined = builderOperators(column).find(each => each === value);
    if (operator === undefined) throw new Error(`Internal: the builder offered '${value}', which is neither an operator nor a period.`);
    return { operator };
}
