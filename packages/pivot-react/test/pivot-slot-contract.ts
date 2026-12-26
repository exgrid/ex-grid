// The contract every Wrapper keeps with ExPivot's Chrome slots (ADR-0390 section 7): run at layer 2 against each one
// alike, the test Chrome of plain controls here and each design system's Wrapper. A menu draws the pivot's commands
// in the pivot's order, each enabled and marked as the pivot says, with the pivot's words, and the first enabled one
// takes the keyboard; a panel draws the pivot's draft and hands each choice back, OK applying what the pivot makes of
// it and saying the pivot's refusal; and the Wrapper decides nothing: the frames and Escape are the pivot's, and the
// report's grid is dressed by the same Chrome's grid slots, in the pivot's words.
import { createElement, type ComponentType, type ReactNode } from 'react';
import { act, cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RecordPivotSource, createPivotLayout, pivotRecordField, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot, type ExPivotProps } from '../src/ex-pivot';
import type { ExPivotChrome } from '../src/chrome';

/** What a Wrapper's contract run needs around the pivot: a provider its components read, as a Consumer's page has. */
export interface PivotContractHost {
    /** Wraps the rendered pivot, as `@testing-library/react`'s `wrapper` does. */
    readonly wrapper?: ComponentType<{ readonly children: ReactNode }>;
}

interface Trade {
    readonly region: string;
    readonly desk: string;
    readonly amount: number;
}

const trades: readonly Trade[] = [
    { region: 'EU', desk: 'Rates', amount: 10 },
    { region: 'EU', desk: 'Credit', amount: 20 },
    { region: 'US', desk: 'Rates', amount: 5 },
    { region: 'US', desk: 'FX', amount: 7 },
];

const fields = [
    pivotRecordField<Trade>({ name: 'Region', type: 'text', value: trade => trade.region }),
    pivotRecordField<Trade>({ name: 'Desk', type: 'text', value: trade => trade.desk }),
    pivotRecordField<Trade>({ name: 'Amount', type: 'number', value: trade => trade.amount }),
];

/** The report's work yields to microtasks only, so what a test reads never depends on how fast it ran. */
const slicing = Object.freeze({ yield: () => Promise.resolve() });

/** Lets every answer already given land, and the renders they ask of React run. */
async function settled(): Promise<void> {
    await act(async () => {
        for (let turn = 0; turn < 3; turn++) await new Promise(resolve => { setTimeout(resolve, 0); });
    });
}

/** A press as the browser makes one: the control's own click, inside React's act. */
async function press(control: HTMLElement): Promise<void> {
    await act(async () => { control.click(); await Promise.resolve(); });
    await settled();
}

/** Types `text` as the browser does: through the field's own value setter, which a framework's change tracking reads,
 * and an input event after it. */
async function typeText(field: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
    await act(async () => {
        if (!Reflect.set(field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value', text, field)) throw new Error('This document\'s fields have no value setter.');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        await Promise.resolve();
    });
}

/** Picks the option of a native select whose text reads `words`, as the browser does. */
async function choose(select: HTMLSelectElement, words: string): Promise<void> {
    const option = [...select.options].find(each => each.textContent.trim() === words);
    if (option === undefined) throw new Error(`The select offers no ${words}.`);
    await act(async () => {
        if (!Reflect.set(HTMLSelectElement.prototype, 'value', option.value, select)) throw new Error('This document\'s selects have no value setter.');
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await Promise.resolve();
    });
}

interface Mounted {
    readonly root: HTMLElement;
    readonly layouts: PivotLayout[];
}

const start = createPivotLayout({ rows: ['Region'], values: ['Amount'], filters: ['Desk'] });

async function mounted(chrome: ExPivotChrome, host: PivotContractHost, detailsView: 'tab' | 'dialog' = 'tab', more: Partial<ExPivotProps> = {}): Promise<Mounted> {
    const layouts: PivotLayout[] = [];
    const { container } = render(createElement(ExPivot, {
        source: new RecordPivotSource(trades, fields), layout: start, slicing, locale: 'en-US', chrome, viewportWidth: 600, viewportHeight: 320, detailsView,
        onLayoutChanged: event => { layouts.push(event.layout); }, ...more,
    }), host);
    const root = container.querySelector('.ex-pivot');
    if (!(root instanceof HTMLElement)) throw new Error('The pivot drew no root.');
    await settled();
    return { root, layouts };
}

/** The pivot's open frame of `role`: a menu or a panel's dialog. */
function frameOf(root: HTMLElement, role: 'menu' | 'dialog'): HTMLElement {
    const frame = root.querySelector<HTMLElement>(`.ex-pivot-popup[role=${role}]`);
    if (frame === null) throw new Error(`No ${role} of the pivot's stands.`);
    return frame;
}

/** The commands a menu's contents drew, in their order. */
function commandsOf(frame: HTMLElement): HTMLElement[] {
    return [...frame.querySelectorAll<HTMLElement>('[role=menuitem], [role=menuitemradio]')];
}

function commandOf(frame: HTMLElement, words: string): HTMLElement {
    const command = commandsOf(frame).find(each => each.textContent.trim() === words);
    if (command === undefined) throw new Error(`The menu draws no ${words}.`);
    return command;
}

function isDisabled(control: HTMLElement): boolean {
    return control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true';
}

function buttonOf(within_: HTMLElement, words: string): HTMLButtonElement {
    const button = [...within_.querySelectorAll('button')].find(each => each.textContent.trim() === words);
    if (button === undefined) throw new Error(`No button reads ${words}.`);
    return button;
}

/** The Field List's pane. */
function fieldListOf(root: HTMLElement): HTMLElement {
    const pane = root.querySelector<HTMLElement>('.ex-pivot-field-list');
    if (pane === null) throw new Error('The pivot draws no Field List.');
    return pane;
}

/** The draggable element of a placed field's entry, around its button. */
function entryOf(pane: HTMLElement, caption: string): HTMLElement {
    const entry = within(pane).getByRole('button', { name: `Options for ${caption}` }).closest<HTMLElement>('[draggable=true]');
    if (entry === null) throw new Error(`The entry of ${caption} is not draggable.`);
    return entry;
}

/** Drags `from` onto `to` as a browser does: dragstart, dragenter and dragover on the target, drop, dragend. */
async function drag(from: HTMLElement, to: HTMLElement): Promise<void> {
    await act(async () => {
        from.dispatchEvent(dragEvent('dragstart'));
        await Promise.resolve();
    });
    await act(async () => {
        to.dispatchEvent(dragEvent('dragenter'));
        to.dispatchEvent(dragEvent('dragover'));
        to.dispatchEvent(dragEvent('drop'));
        from.dispatchEvent(dragEvent('dragend'));
        await Promise.resolve();
    });
    await settled();
}

/** A drag's event of `type` as the browser makes one, carrying its data: this document's events take none in their init. */
export function dragEvent(type: string): DragEvent {
    const event = new DragEvent(type, { bubbles: true, cancelable: type !== 'dragend' });
    Object.defineProperty(event, 'dataTransfer', { value: new DataTransfer() });
    return event;
}

/** The report's grid. */
function reportGrid(root: HTMLElement): HTMLElement {
    const grid = root.querySelector<HTMLElement>('.ex-pivot-sheet .ex-grid');
    if (grid === null) throw new Error('No report grid stands.');
    return grid;
}

/** Double-clicks the report's first value cell, EU's Sum of Amount, past the labels' column, as the browser does. */
export async function showDetails(root: HTMLElement): Promise<void> {
    const grid = reportGrid(root);
    const viewport = grid.querySelector('.ex-viewport');
    const labels = grid.querySelector<HTMLElement>('.ex-header-cell');
    if (viewport === null || labels === null) throw new Error('The report grid draws no cells.');
    const x = Number.parseFloat(labels.style.width) + 10;
    await act(async () => {
        grid.focus();
        for (const type of ['mousedown', 'mouseup', 'click', 'dblclick']) {
            const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail: type === 'dblclick' ? 2 : 1 });
            Object.defineProperty(event, 'offsetX', { value: x });
            Object.defineProperty(event, 'offsetY', { value: 10 });
            viewport.dispatchEvent(event);
        }
        await Promise.resolve();
    });
    await settled();
}

/** Opens a placed field's menu from its entry in the Field List. */
async function fieldMenu(root: HTMLElement, caption: string): Promise<HTMLElement> {
    await press(within(root).getByRole('button', { name: `Options for ${caption}` }));
    return frameOf(root, 'menu');
}

/** Opens a panel from a placed field's menu. */
async function panel(root: HTMLElement, caption: string, command: string): Promise<HTMLElement> {
    await press(commandOf(await fieldMenu(root, caption), command));
    return frameOf(root, 'dialog');
}

/** Runs ExPivot's slot contract against `chrome`, inside `host`. */
export function pivotSlotContract(name: string, chrome: ExPivotChrome, host: PivotContractHost = {}): void {
    if (chrome.grid?.contextMenu === undefined) throw new Error('A Wrapper\'s Chrome dresses the report\'s grid: its grid slots include the Context Menu.');
    describe(`ExPivot's slot contract, ${name}`, () => {
        afterEach(() => { cleanup(); });

        it('ADR-0061: the Layout menu draws the pivot\'s choices in its order and words, the current marked, one that changes nothing disabled, the first enabled holding the keyboard', async () => {
            const { root } = await mounted(chrome, host);
            await press(within(root).getByRole('button', { name: /^Layout/ }));
            const menu = frameOf(root, 'menu');
            const commands = commandsOf(menu);
            expect(commands.map(command => command.textContent.trim())).toEqual([
                'Do Not Show Subtotals', 'Show all Subtotals at Bottom of Group', 'Show all Subtotals at Top of Group',
                'Off for Rows and Columns', 'On for Rows and Columns', 'On for Rows Only', 'On for Columns Only',
                'Show in Compact Form', 'Show in Outline Form', 'Show in Tabular Form', 'Repeat All Item Labels', 'Do Not Repeat Item Labels',
                'Allow One Filter per Field', 'Allow Multiple Filters per Field', 'Empty Cells…',
            ]);
            const compact = commandOf(menu, 'Show in Compact Form');
            expect([compact.getAttribute('role'), compact.getAttribute('aria-checked'), isDisabled(compact)]).toEqual(['menuitemradio', 'true', true]);
            expect(commandOf(menu, 'Show in Outline Form').getAttribute('aria-checked')).toBe('false');
            expect(document.activeElement).toBe(commands.find(command => !isDisabled(command)));
        });

        it('ADR-0061: a choice runs as the pivot runs it: the menu closes, the report is laid out under it and the keyboard is back on Layout', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const opener = within(root).getByRole('button', { name: /^Layout/ });
            await press(opener);
            await press(commandOf(frameOf(root, 'menu'), 'Show in Tabular Form'));
            expect([root.querySelector('.ex-pivot-popup'), layouts.at(-1)?.form, document.activeElement]).toEqual([null, 'tabular', opener]);
        });

        it('ADR-0885: Empty Cells… draws the pivot\'s draft in the Layout menu\'s place, its text holding the keyboard, a refusal said, and OK applies the text', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const opener = within(root).getByRole('button', { name: /^Layout/ });
            await press(opener);
            await press(commandOf(frameOf(root, 'menu'), 'Empty Cells…'));
            const settings = frameOf(root, 'dialog');
            const text = within(settings).getByLabelText('For empty cells show');
            if (!(text instanceof HTMLInputElement)) throw new Error('What an empty cell shows is a text field.');
            expect(document.activeElement).toBe(text);
            await typeText(text, 'a\tb');
            await press(buttonOf(settings, 'OK'));
            expect(within(settings).getByRole('alert').textContent).toContain('What an empty cell shows is one line, without a tab.');
            await typeText(text, '-');
            await press(buttonOf(settings, 'OK'));
            expect([root.querySelector('.ex-pivot-popup'), layouts.at(-1)?.emptyCells, document.activeElement]).toEqual([null, '-', opener]);
        });

        it('ADR-0913 (PV-117): Conditional Formatting… draws the pivot\'s rules and each control of the selected one, a refusal said, and OK applies them', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const opener = within(root).getByRole('button', { name: 'Options for Sum of Amount' });
            await press(opener);
            await press(commandOf(frameOf(root, 'menu'), 'Conditional Formatting…'));
            const settings = frameOf(root, 'dialog');
            const pick = async (label: string, words: string): Promise<void> => {
                const select = within(settings).getByLabelText(label);
                if (!(select instanceof HTMLSelectElement)) throw new Error(`'${label}' is a select.`);
                await choose(select, words);
            };
            expect(document.activeElement).toBe(buttonOf(settings, 'New Rule'));
            await press(buttonOf(settings, 'New Rule'));
            const operand = within(settings).getByLabelText('Number');
            if (!(operand instanceof HTMLInputElement)) throw new Error('What a figure is compared with is a text field.');
            await press(buttonOf(settings, 'OK'));
            expect(within(settings).getByRole('alert').textContent).toContain('Enter a number.');
            await typeText(operand, '5');
            await pick('Format', 'Custom Format');
            await press(within(settings).getByLabelText('Bold'));
            const [fill] = within(settings).getAllByLabelText('Fill color').filter(control => control instanceof HTMLInputElement && control.type === 'color');
            if (!(fill instanceof HTMLInputElement)) throw new Error('A Fill is chosen in a colour input.');
            await typeText(fill, '#00ff00');
            expect(within(within(settings).getByRole('group', { name: 'Rules' })).getByRole('button', { pressed: true }).textContent).toBe('is greater than 5 (Custom Format)');
            await press(buttonOf(settings, 'New Rule'));
            await pick('Rule type', 'Icon set');
            await press(buttonOf(settings, 'Move Down'));
            await press(buttonOf(settings, 'OK'));
            expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, opener]);
            expect(layouts.at(-1)?.values[0]?.conditionalFormats).toMatchObject([
                { kind: 'cell', operand: 5, look: { fontColour: '#9C0006', bold: true, fill: '#00FF00' } }, { kind: 'iconSet', set: '3TrafficLights1' },
            ]);
        });

        it('ADR-0914 (PV-120): Calculated Field… draws the pivot\'s fields and draft, a refusal said and a field put in at a press, and OK applies them', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const opener = within(root).getByRole('button', { name: 'Calculated Field…' });
            await press(opener);
            const settings = frameOf(root, 'dialog');
            const nameBox = within(settings).getByLabelText('Name');
            const formula = within(settings).getByLabelText('Formula');
            if (!(nameBox instanceof HTMLInputElement) || !(formula instanceof HTMLTextAreaElement)) throw new Error('A name is a text field, and a formula a text area.');
            const off = (): readonly (string | null)[] => ['Add', 'Modify', 'Delete'].map(label => buttonOf(settings, label).getAttribute('aria-disabled'));
            expect([document.activeElement, off()]).toEqual([nameBox, ['true', 'true', 'true']]);
            await typeText(nameBox, 'Half');
            await typeText(formula, '=VLOOKUP(Amount)');
            await press(buttonOf(settings, 'Add'));
            expect(within(settings).getByRole('alert').textContent).toContain('The function VLOOKUP cannot be used here.');
            await typeText(formula, '');
            await press(within(settings).getByRole('button', { name: 'Insert Amount' }));
            expect([formula.value, document.activeElement, formula.selectionStart]).toEqual(['=Amount', formula, 7]);
            await typeText(formula, '=Amount/2');
            await press(buttonOf(settings, 'Add'));
            const listed = within(settings).getByRole('group', { name: 'Calculated fields' });
            expect(within(listed).getByRole('button', { pressed: true }).textContent).toBe('Half =Amount/2');
            expect(off()).toEqual(['true', 'true', 'false']);
            await press(buttonOf(settings, 'OK'));
            expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, opener]);
            expect([layouts.at(-1)?.calculatedFields, layouts.at(-1)?.values.map(value => value.field)]).toEqual([[{ name: 'Half', formula: '=Amount/2' }], ['Amount', 'Half']]);
        });

        it('ADR-0887: Reports draws the Saved Reports, the one on screen marked, and Save Report As… the draft in its place, a name replaced and a blank one said', async () => {
            const saved: string[] = [];
            const byDesk = createPivotLayout({ rows: ['Desk'], values: ['Amount'] });
            const { root, layouts } = await mounted(chrome, host, 'tab', {
                savedReports: [{ name: 'By region', layout: start }, { name: 'By desk', layout: byDesk }], onSaveReport: report => { saved.push(report.name); },
            });
            const opener = within(root).getByRole('button', { name: /^Reports/ });
            await press(opener);
            const menu = frameOf(root, 'menu');
            expect(commandsOf(menu).map(command => [command.textContent.trim(), command.getAttribute('aria-checked')])).toEqual([
                ['By region', 'true'], ['By desk', 'false'], ['Save Report As…', null],
            ]);
            await press(commandOf(menu, 'By desk'));
            expect([root.querySelector('.ex-pivot-popup'), layouts.at(-1)?.rows.map(({ field }) => field), document.activeElement]).toEqual([null, ['Desk'], opener]);
            await press(opener);
            await press(commandOf(frameOf(root, 'menu'), 'Save Report As…'));
            const settings = frameOf(root, 'dialog');
            const text = within(settings).getByLabelText('Report name');
            if (!(text instanceof HTMLInputElement)) throw new Error('A report\'s name is a text field.');
            expect([document.activeElement, text.value, within(settings).getByRole('status').textContent]).toEqual([text, 'By desk', '“By desk” will be replaced.']);
            await typeText(text, ' ');
            await press(buttonOf(settings, 'OK'));
            expect(within(settings).getByRole('alert').textContent).toContain('Type a name for the report.');
            await typeText(text, 'Mine');
            expect(within(settings).getByRole('status').textContent).toBe('');
            await press(buttonOf(settings, 'OK'));
            expect([root.querySelector('.ex-pivot-popup'), saved, document.activeElement]).toEqual([null, ['Mine'], opener]);
        });

        it('ADR-0061: a field\'s menu draws the pivot\'s moves under its entry, each enabled only where it changes something, and Escape in the frame closes it, the keyboard back on the entry', async () => {
            const { root } = await mounted(chrome, host);
            const menu = await fieldMenu(root, 'Region');
            const drawn = commandsOf(menu).map(command => [command.textContent.trim(), isDisabled(command)]);
            expect(drawn.slice(0, 4)).toEqual([['Move Up', true], ['Move Down', true], ['Move to Beginning', true], ['Move to End', true]]);
            expect(drawn.map(([words]) => words)).toContain('Field Settings…');
            // In the element around the entry's button, which the pivot places it in.
            expect(menu.parentElement?.contains(within(root).getByRole('button', { name: 'Options for Region' }))).toBe(true);
            await act(async () => {
                commandsOf(menu)[4]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
                await Promise.resolve();
            });
            expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, within(root).getByRole('button', { name: 'Options for Region' })]);
        });

        it('ADR-0061: Field Settings… draws the pivot\'s draft, its first control holding the keyboard, and OK applies the subtotals chosen', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const settings = await panel(root, 'Region', 'Field Settings…');
            expect(settings.contains(document.activeElement)).toBe(true);
            const none = within(settings).getByLabelText('None');
            await press(none);
            await press(buttonOf(settings, 'OK'));
            expect([root.querySelector('.ex-pivot-popup'), layouts.at(-1)?.rows[0]?.subtotals]).toEqual([null, false]);
        });

        it('ADR-0061: in Value Field Settings… a caption not written follows the Aggregation, and a caption taken is refused in the pivot\'s words', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const settings = await panel(root, 'Sum of Amount', 'Value Field Settings…');
            const caption = within(settings).getByLabelText('Custom Name');
            if (!(caption instanceof HTMLInputElement)) throw new Error('The caption is a text field.');
            expect(document.activeElement).toBe(caption);
            const aggregation = within(settings).getByLabelText('Summarize value field by');
            if (!(aggregation instanceof HTMLSelectElement)) throw new Error('The Aggregation is a select.');
            await choose(aggregation, 'Count');
            expect(caption.value).toBe('Count of Amount');
            await typeText(caption, 'Region');
            await press(buttonOf(settings, 'OK'));
            expect([within(settings).queryByText('PivotTable field name already exists.') !== null, frameOf(root, 'dialog'), layouts.length]).toEqual([true, settings, 0]);
            await typeText(caption, 'Trades');
            await press(buttonOf(settings, 'OK'));
            expect([layouts.at(-1)?.values[0]?.caption, layouts.at(-1)?.values[0]?.aggregation]).toEqual(['Trades', 'count']);
        });

        it('ADR-0061, ADR-0060: Filter… lists the field\'s Items ticked, OK hides one unticked, and unticking every Item is refused', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const filter = await panel(root, 'Region', 'Filter…');
            expect(document.activeElement).toBe(within(filter).getByRole('searchbox'));
            const eu = within(filter).getByLabelText('EU');
            const us = within(filter).getByLabelText('US');
            expect([eu, us].map(box => box instanceof HTMLInputElement && box.checked)).toEqual([true, true]);
            await press(eu);
            await press(us);
            expect([isDisabled(buttonOf(filter, 'OK')), within(filter).queryByText('Select at least one item.') !== null]).toEqual([true, true]);
            await press(us);
            await press(buttonOf(filter, 'OK'));
            expect(layouts.at(-1)?.rows[0]?.hiddenItems).toEqual([{ kind: 'text', value: 'EU' }]);
        });

        it('ADR-0390: the report\'s grid is dressed by the Chrome\'s grid slots, its Context Menu in the pivot\'s words and run as the pivot runs it', async () => {
            const { root } = await mounted(chrome, host);
            const grid = root.querySelector<HTMLElement>('.ex-pivot-sheet .ex-grid');
            const viewport = grid?.querySelector('.ex-viewport');
            if (grid === null || viewport === null || viewport === undefined) throw new Error('No report grid stands.');
            await act(async () => {
                grid.focus();
                for (const type of ['mousedown', 'contextmenu']) {
                    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 2 });
                    Object.defineProperty(event, 'offsetX', { value: 10 });
                    Object.defineProperty(event, 'offsetY', { value: 10 });
                    viewport.dispatchEvent(event);
                }
                await Promise.resolve();
            });
            await settled();
            const menu = grid.querySelector<HTMLElement>(':scope > .ex-popover[role=menu]');
            if (menu === null) throw new Error('No Context Menu stands over the report.');
            const items = [...menu.querySelectorAll<HTMLElement>('[role=menuitem]')];
            const hide = items.at(-1);
            if (hide === undefined) throw new Error('The Context Menu draws no command.');
            expect(hide.textContent.trim()).toBe('Hide Field List');
            await press(hide);
            expect(root.querySelector<HTMLElement>('.ex-pivot-field-list')?.hidden).toBe(true);
        });

        it('ADR-0061: a field\'s tick box takes it out of the layout, and the search narrows the fields to those it matches', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const pane = fieldListOf(root);
            await press(within(pane).getByRole('checkbox', { name: 'Desk' }));
            expect(layouts.at(-1)?.filters).toEqual([]);
            await typeText(within(pane).getByRole<HTMLInputElement>('searchbox', { name: 'Search' }), 're');
            expect(within(pane).queryByRole('checkbox', { name: 'Desk' })).toBeNull();
            expect(within(pane).getByRole('checkbox', { name: 'Region' })).toBeDefined();
        });

        it('ADR-0061: a placed field dragged onto another Area moves there, and one dragged back onto the list of fields is taken out', async () => {
            const { root, layouts } = await mounted(chrome, host);
            const pane = fieldListOf(root);
            await drag(entryOf(pane, 'Region'), within(pane).getByRole('list', { name: 'Columns' }));
            expect([layouts.at(-1)?.rows, layouts.at(-1)?.columns.map(placement => placement.field)]).toEqual([[], ['Region']]);
            await drag(entryOf(pane, 'Region'), within(pane).getByRole('list', { name: 'PivotTable Fields' }));
            expect(layouts.at(-1)?.columns).toEqual([]);
        });

        it('ADR-0059: Show Details opens a tab that is selected and holds the keyboard; the report\'s tab uncovers the report, and closing the last tab gives the keyboard back to its grid', async () => {
            const { root } = await mounted(chrome, host);
            await showDetails(root);
            const tabs = within(root).getByRole('tablist', { name: 'Sheets' });
            const opened = within(tabs).getByRole('tab', { name: 'Details: EU', selected: true });
            const records = root.querySelector<HTMLElement>('.ex-pivot-details-panel[role=tabpanel]');
            expect([document.activeElement, records?.getAttribute('aria-label'), records?.querySelector('[role=grid]') !== null]).toEqual([opened, 'Details: EU', true]);
            await press(within(tabs).getByRole('tab', { name: 'PivotTable' }));
            expect(root.querySelector('.ex-pivot-details-panel')).toBeNull();
            await press(within(tabs).getByRole('tab', { name: 'Details: EU' }));
            await press(within(tabs).getByRole('button', { name: 'Close Details: EU' }));
            expect([root.querySelector('[role=tablist]'), document.activeElement]).toEqual([null, reportGrid(root).querySelector('.ex-table')]);
        });

        it('ADR-0059: in the dialog the records stand where the contents say, Close holds the keyboard, and closing gives it back to the report\'s grid', async () => {
            const { root } = await mounted(chrome, host, 'dialog');
            await showDetails(root);
            const dialog = within(root).getByRole('dialog', { name: 'Details: EU' });
            const close = within(dialog).getByRole('button', { name: 'Close' });
            expect([document.activeElement, dialog.querySelector('.ex-pivot-dialog-records [role=grid]') !== null]).toEqual([close, true]);
            await press(close);
            expect([root.querySelector('[role=dialog]'), document.activeElement]).toEqual([null, reportGrid(root).querySelector('.ex-table')]);
        });

        it('ADR-0061: Filter… opens under a report filter\'s button too, over the report', async () => {
            const { root } = await mounted(chrome, host);
            await press(within(root).getByRole('button', { name: 'Filter Desk' }));
            const filter = frameOf(root, 'dialog');
            expect([filter.classList.contains('ex-pivot-popup-overlay'), within(filter).queryByLabelText('Rates') !== null]).toEqual([true, true]);
        });
    });
}
