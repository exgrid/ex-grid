// @vitest-environment happy-dom
// A grid's Computed Columns (ADR-0894): the shared cases of tests/cases/columns/computed-columns.json, which xUnit runs against
// ExGrid, and the form a column's menu opens for one, which is the Script Core's alone.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { displayText } from '../src/cells/display-text';
import { builtInCommandLabel } from '../src/chrome/command-labels';
import { computedColumnLabelIds } from '../src/chrome/computed-column-words';
import { japaneseGridWords } from '../src/chrome/japanese-grid-words';
import { changeComputedColumns, withComputedColumns, type ComputedColumnChange, type ComputedColumnDefinition } from '../src/columns/computed-columns';
import { defined } from '../src/must';
import type { GridColumn } from '../src/dom/grid-column';
import { mount, painted } from './grid-harness';

interface Deal { readonly desk: string; readonly revenue: number | null; readonly cost: number | bigint | null }

interface Case {
    readonly name: string;
    readonly definitions: readonly ComputedColumnDefinition[];
    readonly change?: ComputedColumnChange;
    readonly changed?: readonly ComputedColumnDefinition[];
    readonly columns?: readonly string[];
    readonly refused?: readonly (readonly [string, string])[];
    readonly rows?: readonly (readonly [Deal, Readonly<Record<string, string | null>>])[];
}

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/columns/computed-columns.json');
const { cases } = JSON.parse(fs.readFileSync(file, 'utf8')) as { readonly cases: readonly Case[] };

const own: readonly GridColumn<Deal>[] = [
    { name: 'desk', header: 'Desk', type: 'text', value: deal => deal.desk },
    { name: 'revenue', header: 'Revenue', type: 'number', value: deal => deal.revenue },
    { name: 'cost', header: 'Cost', type: 'number', value: deal => deal.cost },
];

describe('tests/cases/columns/computed-columns.json', () => {
    for (const { name, definitions, change, changed, columns, refused, rows = [] } of cases) {
        it(name, () => {
            if (change !== undefined) {
                expect(changeComputedColumns(definitions, change)).toEqual(changed);
                return;
            }
            const made = withComputedColumns(own, definitions);
            expect(made.columns.map(column => column.name)).toEqual(columns);
            expect(made.refused.map(({ definition, reason }) => [definition.name, reason])).toEqual(refused);
            for (const [row, shows] of rows) {
                for (const [column, text] of Object.entries(shows)) {
                    const { value, format } = defined(made.columns.find(each => each.name === column), column);
                    const is = value(row);
                    expect(is === null ? null : format === undefined ? displayText(is) : format(is)).toBe(text);
                }
            }
        });
    }
});

const deals: readonly Deal[] = [{ desk: 'Rates', revenue: 10, cost: 4 }, { desk: 'FX', revenue: 8, cost: 9 }];
const margin: ComputedColumnDefinition = { name: 'computed-1', header: 'Margin', formula: '=[@revenue]-[@cost]', format: '#,##0.00', after: 'cost' };
const twice: ComputedColumnDefinition = { name: 'computed-2', header: 'Twice', formula: '=[@computed-1]*2' };

/** A grid of `columns` and `definitions`, and what it reported. */
async function grid(definitions: readonly ComputedColumnDefinition[], columns = own, more: { readonly commandLabel?: (id: string) => string | undefined } = {}) {
    const heard: ComputedColumnChange[] = [];
    const { root } = mount<Deal>({
        columns: withComputedColumns(columns, definitions).columns, rows: deals, rowHeight: 24, viewportHeight: 320, viewportWidth: 720,
        onComputedColumnChanged: change => { heard.push(change); }, ...more,
    });
    await painted();
    const items = (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')];
    const menu = (column: number): HTMLButtonElement[] => {
        const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[column], 'the ▾');
        for (const type of ['mousedown', 'mouseup', 'click']) button.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        return items();
    };
    const form = (): HTMLFormElement | null => root.querySelector('.ex-computed-form');
    const part = (name: string): Element => {
        const found = form()?.querySelector(`.ex-computed-form-${name}`);
        if (found === null || found === undefined) throw new Error(`The form has no ${name}.`);
        return found;
    };
    const field = (name: 'name' | 'formula'): HTMLInputElement => part(name) as HTMLInputElement;
    return {
        root, heard, menu, form, field, format: (): HTMLSelectElement => part('format') as HTMLSelectElement,
        open: (column: number, label: string): void => { defined(menu(column).find(item => item.textContent === label), label).click(); },
        submit: (): void => { form()?.requestSubmit(); },
        said: (): string | null => {
            const message = form()?.querySelector<HTMLElement>('.ex-width-form-message');
            if (message === null || message === undefined) return null;
            return message.hidden === false ? message.textContent : null;
        },
        buttons: (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('.ex-computed-form-columns button')],
    };
}

const named = (items: readonly HTMLButtonElement[]): string[] => items.filter(({ textContent }) => textContent.includes('omputed'))
    .map(item => (item.disabled ? `${item.textContent} (disabled)` : item.textContent));

describe('the menu', () => {
    it('ADR-0894: names no Computed Column where nobody hears one', async () => {
        const { root } = mount<Deal>({ columns: own, rows: deals, rowHeight: 24, viewportHeight: 320, viewportWidth: 720 });
        await painted();
        const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[0], 'the ▾');
        for (const type of ['mousedown', 'mouseup', 'click']) button.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        expect(named([...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')])).toEqual([]);
        expect(root.querySelector('.ex-popover')).not.toBeNull();
    });

    it('ADR-0894: adds from any column, edits and removes a computed one, and does not remove one another reads', async () => {
        const { menu, heard } = await grid([margin, twice]);
        expect(named(menu(0))).toEqual(['Add computed column…']);
        expect(named(menu(3))).toEqual(['Add computed column…', 'Edit computed column…', 'Remove computed column (disabled)']);
        expect(named(menu(4))).toEqual(['Add computed column…', 'Edit computed column…', 'Remove computed column']);
        defined(menu(4).concat(menu(4)).find(({ textContent }) => textContent === 'Remove computed column'), 'Remove').click();
        expect(heard).toEqual([{ kind: 'remove', name: 'computed-2' }]);
    });
});

describe('the form', () => {
    it('ADR-0894: takes headers and reports names, a column written in by its button', async () => {
        const { open, form, field, format, buttons, submit, heard, root } = await grid([]);
        open(2, 'Add computed column…');
        expect(form()?.closest('[role=dialog]')?.getAttribute('aria-label')).toBe('New computed column');
        expect([field('name').value, field('formula').value, buttons().map(({ textContent }) => textContent)]).toEqual(['', '=', ['Revenue', 'Cost']]);
        expect([...format().options].map(({ text }) => text)).toEqual(['As computed', '1,235', '1,234.50', '12.3%']);
        field('name').value = ' Margin ';
        defined(buttons()[0], 'Revenue').click();
        expect(document.activeElement).toBe(field('formula'));
        field('formula').value += ' - ';
        field('formula').setSelectionRange(field('formula').value.length, field('formula').value.length);
        defined(buttons()[1], 'Cost').click();
        expect(field('formula').value).toBe('=[@Revenue] - [@Cost]');
        format().value = '#,##0.00';
        submit();
        expect(heard).toEqual([{ kind: 'add', header: 'Margin', formula: '=[@revenue] - [@cost]', format: '#,##0.00', after: 'cost' }]);
        expect([form(), document.activeElement]).toEqual([null, root.querySelector('.ex-table')]);
    });

    it('ADR-0894: opens on a column there is, in headers, its own format offered, and reports it changed', async () => {
        const { open, form, field, format, buttons, submit, heard } = await grid([{ ...margin, format: '0.000' }, twice]);
        open(3, 'Edit computed column…');
        expect(form()?.closest('[role=dialog]')?.getAttribute('aria-label')).toBe('Computed column, Margin');
        expect([field('name').value, field('formula').value, format().value]).toEqual(['Margin', '=[@Revenue]-[@Cost]', '0.000']);
        // Neither itself nor the one computed from it can be read here.
        expect(buttons().map(({ textContent }) => textContent)).toEqual(['Revenue', 'Cost']);
        field('formula').value = '[@Revenue]-[@Cost]*2';
        format().value = '';
        submit();
        expect(heard).toEqual([{ kind: 'change', name: 'computed-1', header: 'Margin', formula: '=[@revenue]-[@cost]*2' }]);
    });

    it('ADR-0894: a header two columns share, or that is another\'s name, reads neither: the column is written by its name', async () => {
        const shared: readonly GridColumn<Deal>[] = [
            { name: 'a', header: 'Amount', type: 'number', value: deal => deal.revenue },
            { name: 'b', header: 'Amount', type: 'number', value: deal => deal.cost },
            { name: 'c', header: 'd', type: 'number', value: deal => deal.cost },
            { name: 'd', header: 'P&L [net]', type: 'number', value: deal => deal.cost },
        ];
        const { open, field, buttons, submit, said, heard } = await grid([], shared);
        open(0, 'Add computed column…');
        expect(buttons().map(({ textContent }) => textContent)).toEqual(['a', 'b', 'c', 'P&L [net]']);
        field('name').value = 'x';
        field('formula').value = '=[@Amount]';
        submit();
        expect(said()).toBe('There is no column “Amount”.');
        field('formula').value = '=[@d]+[@P&L \'[net\']]';
        submit();
        expect(heard).toEqual([{ kind: 'add', header: 'x', formula: '=[@d]+[@d]', after: 'a' }]);
    });

    it('ADR-0894: refuses what it cannot read where it was typed, in words, and reports nothing', async () => {
        const { open, field, submit, said, heard } = await grid([margin, twice]);
        open(3, 'Edit computed column…');
        field('name').value = ' ';
        submit();
        expect([said(), field('name').getAttribute('aria-invalid'), document.activeElement]).toEqual(['Give the column a name.', 'true', field('name')]);
        field('name').value = 'Margin';
        for (const [formula, words] of [
            ['', 'The formula reads no column. Press a column to insert it.'],
            ['=', 'The formula reads no column. Press a column to insert it.'],
            ['=1+2', 'The formula reads no column. Press a column to insert it.'],
            ['=[@Profit]', 'There is no column “Profit”.'],
            ['=[@Desk]', 'The column “Desk” holds no numbers.'],
            ['=[@Twice]+1', '“Twice” is itself computed from this column.'],
            ['=[@Margin]', '“Margin” is itself computed from this column.'],
            ['=[@Cost]-', 'The formula is not finished.'],
            ['[@Cost]-', 'The formula is not finished.'],
            ['=[@Cost]/0', 'The formula divides by 0.'],
            ['=([@Cost]', 'A parenthesis is not closed.'],
            ['=round([@Cost])', 'ROUND cannot be used here. The formula takes + - * / and parentheses.'],
            ['=[Cost]', '[Cost] is the whole column. Write [@Cost] for this row\'s value.'],
            // The place is counted in what was typed: in headers, and without an = the form put there.
            ['=[@Revenue] % 2', 'The formula cannot be read at character 13.'],
            ['[@Revenue] % 2', 'The formula cannot be read at character 12.'],
        ] as const) {
            field('formula').value = formula;
            submit();
            expect([formula, said(), field('formula').getAttribute('aria-invalid'), field('name').getAttribute('aria-invalid')]).toEqual([formula, words, 'true', null]);
        }
        expect(heard).toEqual([]);
        field('formula').dispatchEvent(new InputEvent('input', { bubbles: true }));
        expect([said(), field('formula').getAttribute('aria-invalid')]).toEqual([null, null]);
    });

    it('ADR-0894: a formula keeps a column the Consumer hides', async () => {
        const { columns } = withComputedColumns(own, [margin]);
        const heard: ComputedColumnChange[] = [];
        const { root } = mount<Deal>({
            columns: columns.filter(({ name }) => name !== 'cost'), rows: deals, rowHeight: 24, viewportHeight: 320, viewportWidth: 720,
            onComputedColumnChanged: change => { heard.push(change); },
        });
        await painted();
        const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[2], 'the ▾');
        for (const type of ['mousedown', 'mouseup', 'click']) button.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
        defined([...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].find(({ textContent }) => textContent === 'Edit computed column…'), 'Edit').click();
        const form = defined(root.querySelectorAll<HTMLFormElement>('.ex-computed-form')[0], 'the form');
        expect(form.querySelector<HTMLInputElement>('.ex-computed-form-formula')?.value).toBe('=[@Revenue]-[@cost]');
        form.requestSubmit();
        expect(heard).toEqual([{ kind: 'change', name: 'computed-1', header: 'Margin', formula: margin.formula, format: '#,##0.00' }]);
    });

    it('ADR-0894, ADR-0390: every word of the form has Japanese', () => {
        for (const id of ['add-computed-column', 'edit-computed-column', 'remove-computed-column', ...Object.values(computedColumnLabelIds)]) {
            expect([id, typeof japaneseGridWords(id), builtInCommandLabel(id) === id]).toEqual([id, 'string', false]);
        }
    });
});
