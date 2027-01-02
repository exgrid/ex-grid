// @vitest-environment happy-dom
// ExPivot's Script Core in a DOM emulation (layer 2, ADR-0350 section 13). What the grid paints is the core's,
// tested there: here the grid is a stand-in that records what the pivot hands it, and the tests judge what the
// pivot decides — what it asks, which answer it shows, what the Field List draws and marks, what it refuses.
import { Temporal } from 'temporal-polyfill';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CellTextMetrics, GridPresentationDefaults, gridHeaderRequiredPx, systemClock } from '@ex-grid/core';
import type {
    CellPosition, CopyPlan, GridCommand, GridHeaderButton, GridHeaderPlace, GridFindRequest, GridFindResult, GridHandle, GridOptions, GridSelection, GridSummaryResult, SelectionRange, SummaryFigure,
} from '@ex-grid/core';
import {
    FetchingPivotSource, PivotDetailPage, PivotItemPage, PivotRowKey, PivotSourceFeatures, RecordPivotSource, createPivotLayout, japanesePivotWords, pivotRecordField, setGrouping, setLabelFilter, setValueFilter,
    type PivotDetailRecord, type PivotDisplayRow, type PivotLayout, type PivotTimeLevel, type PivotReportCopyQuery, type PivotReportCopyResult, type PivotReportMetadata, type PivotReportRange, type PivotReportRefusal, type PivotValueFieldInput,
    type PivotReportSource, type PivotSlicing,
    type PivotServerNotice, type PivotSource,
} from '@ex-grid/pivot-engine';
import { columnLabelsGroup } from '../src/header-dropdowns';
import { findAllInReport, findInReport } from '../src/report-find';
import { browserPivotLocale } from '../src/browser-locale';
import { defined, elementAt } from '../src/must';
import type {
    PivotDetailsDialogSlotContext, PivotFieldListSlotContext, PivotMenuSlotContext, PivotReportFiltersSlotContext, PivotStaleReportSlotContext, PivotStaleReportView, PivotToolbarSlotContext, PivotValueFieldSettingsSlotContext,
} from '../src/chrome';
import type { PivotShowDetailsEvent } from '../src/details';
import { operandNumber } from '../src/panels';
import { PartElements } from '../src/parts';
import { stylesheetStamp } from '../src/shipped-stylesheet';
import { PivotView, type PivotFailedEvent, type PivotSelectionChangedEvent, type PivotViewOptions } from '../src/pivot-view';
import type { PivotOfferedAggregation } from '../src/custom-aggregations';
import type { PivotFieldFolder } from '../src/field-folders';
import type { PivotSavedReport } from '../src/saved-reports';
import { timelinePeriods } from '../src/timeline';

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

function local(): RecordPivotSource<Trade> {
    return new RecordPivotSource(trades, fields);
}

/** A server's source over the same trades, which counts each field's Items (ADR-0370 section 3). */
function server(): FetchingPivotSource {
    const behind = local();
    return new FetchingPivotSource(behind.fields, new PivotSourceFeatures(['sum', 'count'], false, true), {
        aggregate: (query, signal) => behind.aggregate(query, signal),
        details: (query, signal) => behind.details(query, signal),
        items: (query, signal) => behind.items(query, signal),
        itemCounts: signal => behind.itemCounts(signal),
    });
}

/** A source whose answers wait until the test lets each one through, in any order. */
class HeldSource implements PivotSource {
    readonly #behind = local();
    readonly held: (() => void)[] = [];
    readonly fields = this.#behind.fields;
    readonly features = this.#behind.features;

    aggregate(...args: Parameters<PivotSource['aggregate']>): ReturnType<PivotSource['aggregate']> {
        // Asked once let through, as a source asks: one whose question was given up meanwhile refuses it then.
        return new Promise(resolve => { this.held.push(() => { resolve(Promise.resolve().then(() => this.#behind.aggregate(...args))); }); });
    }

    details(...args: Parameters<PivotSource['details']>): ReturnType<PivotSource['details']> {
        return this.#behind.details(...args);
    }

    items(...args: Parameters<PivotSource['items']>): ReturnType<PivotSource['items']> {
        return this.#behind.items(...args);
    }
}

/** A template cell mounted by a test: its slot, the controls it handed the keyboard to, and how to take it away or
 * mount it again into the same slot. */
interface PaintedCell {
    readonly slot: HTMLElement;
    readonly handed: readonly HTMLElement[];
    readonly dispose: () => void;
    readonly repaint: () => PaintedCell;
    readonly button: () => HTMLButtonElement;
}

/** A details grid as the pivot handed it: its element, the options it was last handed, and whether it is gone. */
interface DetailsGrid {
    readonly element: HTMLElement;
    options: GridOptions<PivotDetailRecord>;
    destroyed: boolean;
}

/** A Selection the pivot placed in the report's grid, and the Row Sequence Version it placed it under. */
interface Placed {
    readonly range: SelectionRange;
    readonly focus: CellPosition;
    readonly version: number;
}

/** Hears how far a copy has come, and does nothing with it. */
const untold = (): void => undefined;
const askedMore = (): never => { throw new Error('The pivot asks a Selection nothing but its Focus.'); };

/** A Selection of the Focus's cell alone, or an empty one. */
function selectionAt(focus: CellPosition | undefined): GridSelection {
    const range = focus === undefined ? undefined : { topRow: focus.row, leftColumn: focus.column, rowCount: 1, columnCount: 1 };
    return {
        ranges: range === undefined ? [] : [range], isEmpty: focus === undefined, focus, extent: focus, focusRange: range, focusSpan: undefined, cellCount: focus === undefined ? 0 : 1,
        contains: askedMore, coversColumn: askedMore, coversRow: askedMore, wholeColumns: askedMore, equals: askedMore,
    };
}

/** The grids as the pivot sees them: the report's, by the options it was last handed, and each details grid. */
class GridStandIn {
    options: GridOptions<PivotDisplayRow> | undefined;
    mounts = 0;
    destroyed = false;
    readonly details: DetailsGrid[] = [];
    readonly placed: Placed[] = [];
    /** Where the user's Focus stands in the report's grid, as the grid would say it. */
    focus: CellPosition | undefined;
    /** The element the report's grid was mounted into. */
    element: HTMLElement | undefined;
    /** The Input Root the report's grid found as it was mounted, as the real grid looks for it once. */
    inputRoot: Element | null | undefined;
    /** How many holds of the report grid's Settled Mark the pivot has taken and not let go (ADR-0220). */
    settledHolds = 0;

    readonly mount = <Row>(element: HTMLElement, options: GridOptions<Row>): GridHandle<Row> => {
        const handle = (update: (next: GridOptions<Row>) => void, destroy: () => void): GridHandle<Row> => ({
            update,
            destroy,
            placeSelection: (range, focus, version) => {
                if (element.closest('.ex-pivot-details-panel, .ex-pivot-dialog') !== null) throw new Error('The pivot places no selection in a details grid.');
                // The real grid refuses a version its source has moved past: the pivot places under the one it holds.
                const held = this.options?.source?.snapshot().rowSequenceVersion;
                if (version !== held) throw new Error(`A placement under version ${version}, but the source holds ${String(held)}.`);
                if (!('topRow' in range)) throw new Error('The pivot places one range, never a list of them.');
                this.placed.push({ range, focus, version });
                return true;
            },
            placeMatch: () => { throw new Error('The pivot places no match.'); },
            // Read of the report's grid alone, for the Focus a column Item's toggle was pressed with (ADR-0781).
            readView: () => {
                if (element !== this.element) throw new Error('The pivot reads no view of a details grid.');
                return { rowSequenceVersion: 0, selection: selectionAt(this.focus), scrollTopPx: 0, scrollLeftPx: 0 };
            },
            writePointedText: () => { throw new Error('The pivot writes no pointed text.'); },
            takeBackPointedText: () => { throw new Error('The pivot takes back no pointed text.'); },
            showViewWith: () => { throw new Error('The pivot shows no view.'); },
            showNewView: () => { throw new Error('The pivot shows no new view.'); },
            readEditText: () => { throw new Error('The pivot reads no edit text.'); },
            search: () => { throw new Error('The pivot searches no grid.'); },
            commitEdit: () => { throw new Error('The pivot commits no edit of its grid from outside.'); },
            openColumnPanel: () => { throw new Error('The pivot opens no Column Panel of its grid.'); },
            focus: () => {
                // The report's grid alone, once what a header's dropdown opened has closed (ADR-0912).
                if (element !== this.element) throw new Error('The pivot focuses no details grid.');
                element.focus();
            },
            keyName: () => { throw new Error('The pivot names no key.'); },
            openPopover: () => { throw new Error('The pivot opens no popover.'); },
            closePopover: () => { throw new Error('The pivot closes no popover.'); },
            holdSettled: () => {
                if (element.closest('.ex-pivot-details-panel, .ex-pivot-dialog') !== null) throw new Error('The pivot holds no details grid\'s Settled Mark.');
                this.settledHolds++;
                let held = true;
                return () => {
                    if (!held) return;
                    held = false;
                    this.settledHolds--;
                };
            },
            canSummarize: false,
            refreshSummary: () => { throw new Error('The pivot refreshes no summary.'); },
            returnKeyboard: () => { throw new Error('The pivot returns no grid\'s keyboard.'); },
            handKeyboardTo: () => { throw new Error('The pivot hands no grid\'s keyboard on.'); },
            inOrder: () => { throw new Error('The pivot places no work in a grid\'s order.'); },
            cancellableInOrder: () => { throw new Error('The pivot places no cancellable work in a grid\'s order.'); },
            announce: () => { throw new Error('The pivot announces nothing through a grid.'); },
        });
        // A details grid stands in a details panel or the dialog; the report's in the report's sheet.
        if (element.closest('.ex-pivot-details-panel, .ex-pivot-dialog') !== null) {
            element.tabIndex = 0;
            const grid: DetailsGrid = { element, options: options as unknown as GridOptions<PivotDetailRecord>, destroyed: false };
            this.details.push(grid);
            return handle(next => { grid.options = next as unknown as GridOptions<PivotDetailRecord>; }, () => { grid.destroyed = true; });
        }
        this.mounts++;
        this.element = element;
        this.inputRoot = element.parentElement?.closest('[data-ex-input-root]');
        // The grid's root holds the keyboard on a grid that does not edit (ADR-0080).
        element.tabIndex = 0;
        this.options = options as unknown as GridOptions<PivotDisplayRow>;
        return handle(next => { this.options = next as unknown as GridOptions<PivotDisplayRow>; }, () => { this.destroyed = true; });
    };

    /** The details grids standing now. */
    get detailsShown(): readonly DetailsGrid[] {
        return this.details.filter(grid => !grid.destroyed);
    }

    get current(): GridOptions<PivotDisplayRow> {
        if (this.options === undefined) throw new Error('No grid was mounted.');
        return this.options;
    }

    /** The headers of the columns handed to the grid. */
    get headers(): readonly string[] {
        return this.current.columns.map(column => column.header ?? column.name);
    }

    /** Mounts a template cell of the rows the grid would show first, as the grid mounts it. */
    async paint(row: number, column: number, focusRequest = 0): Promise<PaintedCell> {
        const { source, columns } = this.current;
        const template = columns[column]?.template;
        if (source === undefined || template === undefined) throw new Error('The cell has no template.');
        const [shown] = await source.rows({ start: row, count: 1 }, new AbortController().signal);
        if (shown === undefined) throw new Error(`The report has no row ${row}.`);
        // A slot stands in the grid's root, as the real grid's cells do: a press on a button there reaches the root.
        const slot = document.createElement('div');
        defined(this.element, 'the element the report grid was mounted into').append(slot);
        const into = (request: number): PaintedCell => {
            const handed: HTMLElement[] = [];
            const dispose = template(slot, { row: shown, column: columns[column]?.name ?? '', focusRequest: request, takeKeyboard: control => { handed.push(control); } }); // oxlint-disable-line ex-grid/no-stand-in-default -- the column was read above
            return {
                slot, handed, dispose, repaint: () => into(0),
                button: () => {
                    const button = slot.querySelector('button');
                    if (button === null) throw new Error('The cell paints no button.');
                    return button;
                },
            };
        };
        return into(focusRequest);
    }

    /** Which cells of the rows the grid would show first the Change Highlight marks at `now` (ADR-0068): `row:column`. */
    async changed(now: number, count = 20): Promise<readonly string[]> {
        const { source, columns, cellChangedAt, changeHighlightDuration } = this.current;
        if (source === undefined) throw new Error('The grid was handed no source.');
        if (cellChangedAt === undefined) return [];
        const rows = await source.rows({ start: 0, count }, new AbortController().signal);
        const duration = defined(changeHighlightDuration, 'the highlight\'s duration');
        return rows.flatMap((row, r) => columns.flatMap((column, c) => {
            const at = cellChangedAt(row, column.name);
            return at !== undefined && now < at + duration ? [`${r}:${c}`] : [];
        }));
    }

    /** The painted text of the rows the grid would show first, label and value columns alike. */
    async texts(count = 20): Promise<readonly (readonly string[])[]> {
        const { source, columns } = this.current;
        if (source === undefined) throw new Error('The grid was handed no source.');
        const rows = await source.rows({ start: 0, count }, new AbortController().signal);
        return rows.map(row => columns.map(column => {
            const value = column.value(row);
            if (value === undefined || value === null) return '';
            return column.format === undefined ? String(value) : column.format(value); // oxlint-disable-line typescript/no-base-to-string -- a label is text
        }));
    }
}

/** The report's work yields to microtasks only, so what a test reads never depends on how fast it ran. */
const inTurn: PivotSlicing = Object.freeze({ yield: () => Promise.resolve() });

let mounted: PivotView[] = [];

afterEach(() => {
    for (const view of mounted) view.destroy();
    mounted = [];
    document.body.replaceChildren();
});

function mount(options: PivotViewOptions, grid = new GridStandIn()): { readonly view: PivotView; readonly root: HTMLElement; readonly grid: GridStandIn } {
    const root = document.createElement('div');
    document.body.append(root);
    const view = new PivotView(root, { slicing: inTurn, ...options }, grid.mount);
    mounted.push(view);
    return { view, root, grid };
}

/** Lets every answer already given land: the report's work yields only microtasks here, and the sources
 * answer with resolved promises, so a macrotask comes after all of it, however long it takes. */
async function settled(): Promise<void> {
    await new Promise(resolve => { setTimeout(resolve, 0); });
}

// A drop of Desk into Rows past a cap of three, refused: the notice says why.
async function refusedDrop(root: HTMLElement): Promise<HTMLElement> {
    drag(field(root, 'Desk'), 'dragstart');
    drag(area(root, 'rows'), 'dragenter');
    drag(area(root, 'rows'), 'drop');
    await settled();
    const notice = root.querySelector<HTMLElement>('.ex-pivot-refusal-notice');
    if (notice === null) throw new Error('No refusal notice.');
    expect(notice.hidden).toBe(false);
    return notice;
}

// Two Value Fields, which bring Σ Values.
const twoValues: readonly PivotValueFieldInput[] = [{ field: 'Amount' }, { field: 'Amount', aggregation: 'count' }];

const byRegion: PivotLayout = createPivotLayout({ rows: ['Region'], values: ['Amount'] });

function field(root: HTMLElement, name: string): HTMLElement {
    const item = root.querySelector<HTMLElement>(`.ex-pivot-field[data-ex-field="${name}"]`);
    if (item === null) throw new Error(`The Field List shows no field '${name}'.`);
    return item;
}

function area(root: HTMLElement, name: string): HTMLElement {
    const box = root.querySelector<HTMLElement>(`.ex-pivot-area[data-ex-area="${name}"]`);
    if (box === null) throw new Error(`The Field List shows no Area '${name}'.`);
    return box;
}

/** The captions of an Area's entries, in the order the pane shows them. */
function entries(root: HTMLElement, name: string): readonly (string | null)[] {
    return [...area(root, name).querySelectorAll('.ex-pivot-entry-caption')].map(caption => caption.textContent);
}

function drag(target: Element, type: string): void {
    // The emulation's DragEvent carries no DataTransfer of its own, as a browser's does.
    const event = new DragEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: new DataTransfer() });
    target.dispatchEvent(event);
}

function tick(root: HTMLElement, name: string): void {
    const box = field(root, name).querySelector('input');
    if (box === null) throw new Error('The field has no tick box.');
    box.checked = !box.checked;
    box.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The report's column headers, the column fields' caption over the label columns aside (ADR-0912): each Header Group's label with its toggle's state, over the leaf headers it stands on. */
function columnHeads(grid: GridStandIn): { readonly groups: readonly string[]; readonly leaves: readonly string[] } {
    const { headerGroups, columns, pinnedColumnCount } = grid.current;
    return {
        groups: defined(headerGroups, 'the Header Groups').filter(({ id, label }) => id !== columnLabelsGroup && label !== '').map(({ label, columns: members, expanded }) =>
            `${expanded === undefined ? '' : expanded ? '\u2212' : '+'}${label}/${members.length}`),
        leaves: columns.slice(pinnedColumnCount).map(column => defined(column.header, 'a leaf header')),
    };
}

function toggleColumnItem(grid: GridStandIn, label: string, focusColumn?: string): void {
    const { id, expanded } = defined(grid.current.headerGroups?.find(group => group.label === label), `the Header Group '${label}'`);
    if (id === undefined || expanded === undefined) throw new Error(`The Header Group '${label}' draws no toggle.`);
    defined(grid.current.onHeaderGroupToggled, 'what hears the toggles')({ id, expanded: !expanded, ...(focusColumn === undefined ? {} : { focusColumn }) });
}

describe('ExPivot\'s report', () => {
    it('ADR-0059: a layout handed in is drawn as one grid, its labels pinned and its rows the report\'s', async () => {
        const { grid } = mount({ source: local(), layout: byRegion });
        await settled();
        expect(grid.mounts).toBe(1);
        expect(grid.headers).toEqual(['Row Labels', 'Sum of Amount']);
        expect(grid.current.pinnedColumnCount).toBe(1);
        expect(grid.current.hideColumnMenu).toBe(true);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
    });

    it('ADR-0620: the report\'s grid is named by the Consumer\'s ariaLabel, and none leaves the grid\'s own words', async () => {
        const named = mount({ source: local(), layout: byRegion, ariaLabel: 'Sales by region' });
        const unnamed = mount({ source: local(), layout: byRegion });
        await settled();
        expect([named.grid.current.ariaLabel, unnamed.grid.current.ariaLabel]).toEqual(['Sales by region', undefined]);
    });

    it('PV-2 / ADR-0024: a press on a report header selects its column, and group rows and totals are painted as Group and Total', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'], subtotalsAtTop: false }) });
        await settled();
        const { source, rowKind, headerClickSelects } = grid.current;
        if (source === undefined || rowKind === undefined) throw new Error('The grid was handed a source and the rows\' kinds.');
        expect(headerClickSelects).toBe(true);
        const rows = await source.rows({ start: 0, count: 100 }, new AbortController().signal);
        const kinds = { item: 'detail', pending: 'detail', group: 'group', subtotal: 'total', grandTotal: 'total' } as const;
        expect(rows.map(row => [row.role, rowKind(row)])).toEqual(rows.map(row => [row.role, kinds[row.role]]));
        expect(new Set(rows.map(row => rowKind(row)))).toEqual(new Set(['detail', 'group', 'total']));
    });

    it('ADR-0240 section 6: the report\'s grid is made standing in the pivot\'s box, so it hears the pivot\'s parts in its order', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegion });
        await settled();
        // The real grid reads its Input Root once, as it is made: made on a detached element it would hear only itself.
        expect(grid.inputRoot).toBe(root);
    });

    it('ADR-0059: the column Items stand as Header Groups over the value columns, and over the labels only the column fields\' caption', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount', { field: 'Amount', aggregation: 'count' }] }) });
        await settled();
        const groups = grid.current.headerGroups;
        if (groups === undefined) throw new Error('The grid was handed Header Groups.');
        const [captions, ...items] = groups;
        expect(captions).toMatchObject({ id: columnLabelsGroup, label: 'Column Labels', columns: ['row-labels'], tier: 1, tierSpan: 1 });
        expect(items.map(group => group.label)).toEqual(['Credit', 'FX', 'Rates', 'Grand Total']);
        const labels = new Set(grid.current.columns.slice(0, grid.current.pinnedColumnCount).map(column => column.name));
        for (const group of items) for (const column of group.columns) expect(labels.has(column)).toBe(false);
    });

    it('ADR-0781: an outer column Item collapses from its Header Group\'s toggle to one column under it, headed by the group alone, and expands again', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ columns: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        // Neither a subtotal's column nor the grand total's stands for an Item to open or close.
        const open = { groups: ['\u2212EU/2', '\u2212US/2'], leaves: ['Credit', 'Rates', 'EU Total', 'FX', 'Rates', 'US Total', 'Grand Total'] };
        expect(columnHeads(grid)).toEqual(open);

        toggleColumnItem(grid, 'EU');
        await settled();
        // The Item's label is its group's, at its field's tier, and the leaf header under it stands empty, as in Excel.
        expect(columnHeads(grid)).toEqual({ groups: ['\u2212US/2', '+EU/1'], leaves: ['', 'FX', 'Rates', 'US Total', 'Grand Total'] });
        expect(changed).toHaveLength(1);

        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid)).toEqual(open);
        expect(changed).toHaveLength(2);
    });

    it('ADR-0781: under several Value Fields a collapsed column Item heads its Value Fields\' columns, and the innermost field\'s Items draw no toggle', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ columns: ['Region', 'Desk'], values: ['Amount', { field: 'Amount', aggregation: 'count' }] }) });
        await settled();
        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid)).toEqual({
            groups: ['+EU/2', 'FX/2', 'Rates/2', '\u2212US/4', 'US Total/2', 'Grand Total/2'],
            leaves: Array.from({ length: 5 }, () => ['Sum of Amount', 'Count of Amount']).flat(),
        });
    });

    it('ADR-0782: Σ Values over the column fields heads each Value Field\'s block with its caption, which draws no toggle, and an Item toggled in one collapses in all', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ columns: ['Region', 'Desk'], valuesPosition: 0, values: twoValues }) });
        await settled();
        const block = ['Credit', 'Rates', 'EU Total', 'FX', 'Rates', 'US Total'];
        expect(columnHeads(grid)).toEqual({
            groups: ['\u2212EU/2', '\u2212US/2', 'Sum of Amount/6', '\u2212EU/2', '\u2212US/2', 'Count of Amount/6'],
            leaves: [...block, ...block, 'Total Sum of Amount', 'Total Count of Amount'],
        });
        const ids = (): readonly string[] => defined(grid.current.headerGroups, 'the Header Groups').flatMap(group => (group.id === undefined ? [] : [group.id]));
        expect(new Set(ids().filter(id => id !== columnLabelsGroup)).size).toBe(4);
        const names = grid.current.columns.map(column => column.name);
        expect(new Set(names).size).toBe(names.length);

        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid)).toEqual({
            groups: ['\u2212US/2', 'Sum of Amount/4', '\u2212US/2', 'Count of Amount/4', '+EU/1', '+EU/1'],
            leaves: ['', 'FX', 'Rates', 'US Total', '', 'FX', 'Rates', 'US Total', 'Total Sum of Amount', 'Total Count of Amount'],
        });
        expect(new Set(ids().filter(id => id !== columnLabelsGroup)).size).toBe(4);
    });

    it('ADR-0782: an Item above Σ Values collapses to a column for each Value Field, and its field\'s toggle is found under the tier Σ Values takes', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ columns: ['Region', 'Desk'], valuesPosition: 1, values: twoValues }) });
        await settled();
        const captions = ['Sum of Amount', 'Count of Amount'];
        expect(columnHeads(grid)).toEqual({
            groups: ['Sum of Amount/2', 'Count of Amount/2', '\u2212EU/4', 'EU Total/2', 'Sum of Amount/2', 'Count of Amount/2', '\u2212US/4', 'US Total/2', 'Grand Total/2'],
            leaves: ['Credit', 'Rates', 'Credit', 'Rates', ...captions, 'FX', 'Rates', 'FX', 'Rates', ...captions, ...captions],
        });
        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid)).toEqual({
            groups: ['+EU/2', 'Sum of Amount/2', 'Count of Amount/2', '\u2212US/4', 'US Total/2', 'Grand Total/2'],
            leaves: [...captions, 'FX', 'Rates', 'FX', 'Rates', ...captions, ...captions],
        });
    });

    it('ADR-0781: a collapsed Item\'s column is as wide as its label and toggle ask, which an Auto width does not charge', async () => {
        const long = { region: 'A region with a long name', desk: 'FX', amount: 1 };
        const source = new RecordPivotSource([long, { ...long, desk: 'Rates' }], [
            pivotRecordField<typeof long>({ name: 'Region', type: 'text', value: trade => trade.region }),
            pivotRecordField<typeof long>({ name: 'Desk', type: 'text', value: trade => trade.desk }),
            pivotRecordField<typeof long>({ name: 'Amount', type: 'number', value: trade => trade.amount }),
        ]);
        const { grid } = mount({ source, layout: createPivotLayout({ columns: ['Region', 'Desk'], values: ['Amount'] }), showHeaderDropdowns: false });
        await settled();
        expect(grid.current.columns.map(column => column.width)).toEqual([undefined, undefined, undefined, undefined]);
        toggleColumnItem(grid, long.region);
        await settled();
        const needed = Math.ceil(gridHeaderRequiredPx(long.region, { menuButton: false, sortable: false, toggle: true }));
        expect(grid.current.columns.map(column => column.width)).toEqual([{ auto: true, minPx: needed, maxPx: 400 }, undefined]);
    });

    it('ADR-0781, spine rule 6: two presses of one painted toggle collapse the Item once', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ columns: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        toggleColumnItem(grid, 'EU');
        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid).groups).toEqual(['\u2212US/2', '+EU/1']);
        expect(changed).toHaveLength(1);
    });

    it('ADR-0781, ADR-0400 section 9: the Focus keeps its row and its column through a column Item\'s toggle, and goes to the Item\'s first column where its own went', async () => {
        const booked = [
            { region: 'EU', desk: 'FX', book: 'B1', amount: 1 }, { region: 'EU', desk: 'Rates', book: 'B2', amount: 2 },
            { region: 'US', desk: 'FX', book: 'B3', amount: 3 }, { region: 'US', desk: 'Rates', book: 'B3', amount: 4 },
        ];
        const source = new RecordPivotSource(booked, [
            pivotRecordField<typeof booked[0]>({ name: 'Region', type: 'text', value: trade => trade.region }),
            pivotRecordField<typeof booked[0]>({ name: 'Desk', type: 'text', value: trade => trade.desk }),
            pivotRecordField<typeof booked[0]>({ name: 'Book', type: 'text', value: trade => trade.book }),
            pivotRecordField<typeof booked[0]>({ name: 'Amount', type: 'number', value: trade => trade.amount }),
        ]);
        const { grid } = mount({ source, layout: createPivotLayout({ rows: ['Desk'], columns: ['Region', 'Book'], values: ['Amount'] }) });
        await settled();
        const names = (): readonly string[] => grid.current.columns.map(column => column.name);
        const bring = async (): Promise<void> => {
            await settled();
            await grid.current.source?.needRange({ start: 0, count: 10 });
        };
        // On EU's second Book, which goes with its Item: to EU's one column.
        grid.focus = { row: 1, column: 2 };
        toggleColumnItem(grid, 'EU', names()[2]);
        await bring();
        expect(grid.placed.map(placed => placed.focus)).toEqual([{ row: 1, column: 1 }]);
        // On the grand total's column, which stays, wherever it stands now.
        const total = names().length - 1;
        grid.focus = { row: 0, column: total };
        toggleColumnItem(grid, 'EU', names()[total]);
        await bring();
        expect(grid.placed.at(-1)?.focus).toEqual({ row: 0, column: names().length - 1 });
        expect(names().length - 1).toBeGreaterThan(total);
        // With no Focus, nothing is placed.
        grid.focus = undefined;
        toggleColumnItem(grid, 'EU');
        await bring();
        expect(grid.placed).toHaveLength(2);
    });

    it('ADR-0005: a value cell copies its own number, not the text it shows', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', numberFormat: '#,##0.00' }] }) });
        await settled();
        const { source, columns } = grid.current;
        if (source === undefined) throw new Error('The grid was handed no source.');
        const [first] = await source.rows({ start: 0, count: 1 }, new AbortController().signal);
        const amount = columns[1];
        if (first === undefined || amount?.format === undefined) throw new Error('The report has a first row and a value column.');
        const value = amount.value(first);
        expect(amount.format(value)).toBe('30.00');
        expect(String(value)).toBe('30');
    });

    it('ADR-0027: a style the page set on the root stays through a redraw, until the pivot\'s own geometry changes', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { root, view } = mount(options);
        await settled();
        root.style.height = '260px';
        tick(root, 'Desk');
        await settled();
        expect(root.style.height).toBe('260px');
        expect(root.style.getPropertyValue('--ex-pivot-field-list-width')).toBe('300px');
        view.update({ ...options, fieldListWidth: 200 });
        expect(root.style.getPropertyValue('--ex-pivot-field-list-width')).toBe('200px');
        expect(root.style.height).toBe('');
    });

    it('ADR-0059: with nothing placed, the report says how to start and no grid stands', async () => {
        const { root, grid } = mount({ source: local() });
        await settled();
        expect(grid.mounts).toBe(0);
        const empty = root.querySelector('.ex-pivot-empty');
        expect(empty?.textContent).toBe('To build a report, choose fields from the PivotTable Fields list.');
    });

    it('ADR-0063: a double click on an outer Item\'s label collapses it, and the report is asked again', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'Credit', 'Rates', 'US', 'FX', 'Rates', 'Grand Total']);
        await grid.current.source?.needRange({ start: 0, count: 10 });
        grid.current.onCellDoubleClick?.({ row: 0, column: 0 });
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'FX', 'Rates', 'Grand Total']);
        expect(changed).toHaveLength(1);
    });

    it('ADR-0059: a label cell paints its indent, its Item\'s button and its text, as the Razor component\'s does', async () => {
        const { root, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        const outer = await grid.paint(0, 0);
        const button = outer.slot.querySelector('button.ex-pivot-toggle.ex-interactive');
        expect(button?.getAttribute('aria-label')).toBe('Collapse EU');
        expect(button?.getAttribute('aria-expanded')).toBe('true');
        expect(button?.getAttribute('tabindex')).toBe('-1');
        expect(button?.textContent).toBe('\u2212');
        expect(outer.slot.querySelector('.ex-pivot-label-text')?.textContent).toBe('EU');
        const inner = await grid.paint(1, 0);
        // A level's indent is the em of the grid's font, which the root's token sizes the button by too.
        expect(inner.slot.querySelector<HTMLElement>('.ex-pivot-label')?.style.paddingLeft).toBe('14px');
        expect(inner.slot.querySelector('button')).toBeNull();
        expect(root.style.getPropertyValue('--ex-pivot-indent')).toBe('14px');
        outer.dispose();
        expect(outer.slot.childElementCount).toBe(0);
    });

    it('PV-43 / ADR-0140: a report row\'s key is made once: reading every painted row\'s key again makes no key', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        const source = defined(grid.current.source, 'the report\'s rows');
        const rowKey = defined(source.rowKey, 'the report\'s Row Key');
        const rows = await source.rows({ start: 0, count: 7 }, new AbortController().signal);
        const first = rows.map(rowKey);
        const made = vi.spyOn(PivotRowKey.prototype, 'toString');
        try {
            expect(rows.map(rowKey)).toEqual(first);
            expect(made).not.toHaveBeenCalled();
        } finally {
            made.mockRestore();
        }
    });

    it('PF-2 / ADR-0350 section 6: a label cell binds no listener; its button is heard on the grid\'s root', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        // The prototype the document's elements take addEventListener from, which may not be the global EventTarget's.
        let owner: object | null = document.createElement('button');
        while (owner !== null && !Object.prototype.hasOwnProperty.call(owner, 'addEventListener')) owner = Object.getPrototypeOf(owner) as object | null;
        if (owner === null) throw new Error('No prototype of an element has addEventListener.');
        const bound = vi.spyOn(owner as EventTarget, 'addEventListener');
        try {
            const outer = await grid.paint(0, 0);
            expect(outer.slot.querySelector('button.ex-pivot-toggle')).not.toBeNull();
            expect(bound.mock.contexts.filter(target => target instanceof Node && outer.slot.contains(target))).toEqual([]);
        } finally {
            bound.mockRestore();
        }
    });

    it('ADR-0063: the button beside an outer Item collapses it, and expands it once collapsed', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        (await grid.paint(0, 0)).button().click();
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'FX', 'Rates', 'Grand Total']);
        const collapsed = await grid.paint(0, 0);
        expect(collapsed.button().getAttribute('aria-label')).toBe('Expand EU');
        expect(collapsed.button().textContent).toBe('+');
        collapsed.button().click();
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'Credit', 'Rates', 'US', 'FX', 'Rates', 'Grand Total']);
        expect(changed).toHaveLength(2);
    });

    it('ADR-0050: the Item expanded or collapsed keeps the Focus, placed once the grid holds the report it brings', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        (await grid.paint(3, 0)).button().click();
        await settled();
        expect(grid.placed).toEqual([]);
        // The grid asks for its rows once it holds the new source; the Focus is placed under the order they came in.
        const source = defined(grid.current.source, 'the report\'s rows');
        await source.needRange({ start: 0, count: 10 });
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'Credit', 'Rates', 'US', 'Grand Total']);
        const at = { row: 3, column: 0 };
        expect(grid.placed).toEqual([{ range: { topRow: 3, leftColumn: 0, rowCount: 1, columnCount: 1 }, focus: at, version: source.snapshot().rowSequenceVersion }]);
    });

    it('ADR-0050: an Item under several parents keeps the Focus on the row it was toggled on', async () => {
        interface Booked { readonly region: string; readonly desk: string; readonly book: string; readonly amount: number }
        const booked: readonly Booked[] = [
            { region: 'EU', desk: 'Rates', book: 'B1', amount: 1 },
            { region: 'EU', desk: 'Rates', book: 'B2', amount: 2 },
            { region: 'US', desk: 'Rates', book: 'B3', amount: 3 },
            { region: 'US', desk: 'FX', book: 'B4', amount: 4 },
        ];
        const source = new RecordPivotSource(booked, [
            pivotRecordField<Booked>({ name: 'Region', type: 'text', value: trade => trade.region }),
            pivotRecordField<Booked>({ name: 'Desk', type: 'text', value: trade => trade.desk }),
            pivotRecordField<Booked>({ name: 'Book', type: 'text', value: trade => trade.book }),
            pivotRecordField<Booked>({ name: 'Amount', type: 'number', value: trade => trade.amount }),
        ]);
        const { grid } = mount({ source, layout: createPivotLayout({ rows: ['Region', 'Desk', 'Book'], values: ['Amount'] }) });
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'Rates', 'B1', 'B2', 'US', 'FX', 'B4', 'Rates', 'B3', 'Grand Total']);
        // US > Rates: an Item is collapsed wherever it stands, and the Focus stays on the one pressed.
        (await grid.paint(7, 0)).button().click();
        await settled();
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'Rates', 'US', 'FX', 'B4', 'Rates', 'Grand Total']);
        expect(grid.placed.map(placed => placed.focus)).toEqual([{ row: 5, column: 0 }]);
    });

    it('ADR-0782, ADR-0050: an Item toggled in one Value Field\'s block collapses in all, and keeps the Focus in the block it was toggled in', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], valuesAxis: 'rows', valuesPosition: 0, values: twoValues }) });
        await settled();
        const block = ['EU', 'Credit', 'Rates', 'US', 'FX', 'Rates'];
        expect((await grid.texts()).map(row => row[0]))
            .toEqual(['Sum of Amount', ...block, 'Count of Amount', ...block, 'Total Sum of Amount', 'Total Count of Amount']);
        (await grid.paint(8, 0)).button().click();
        await settled();
        await grid.current.source?.needRange({ start: 0, count: 20 });
        const collapsed = ['EU', 'US', 'FX', 'Rates'];
        expect((await grid.texts()).map(row => row[0]))
            .toEqual(['Sum of Amount', ...collapsed, 'Count of Amount', ...collapsed, 'Total Sum of Amount', 'Total Count of Amount']);
        expect(grid.placed.map(placed => placed.focus)).toEqual([{ row: 6, column: 0 }]);
    });

    const gestures: readonly (readonly [string, () => Event])[] = [
        ['a press', () => new PointerEvent('pointerdown', { bubbles: true })],
        ['a wheel', () => new WheelEvent('wheel', { bubbles: true })],
        ['a key', () => new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })],
    ];
    it.each(gestures)('spine rule 6: %s in the grid after the toggle, while its question is out, is newer, and the toggle places nothing', async (_, gesture) => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        (await grid.paint(3, 0)).button().click();
        defined(grid.element, 'the report\'s grid').dispatchEvent(gesture());
        await settled();
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect(grid.placed).toEqual([]);
    });

    it('spine rule 6: a key pressed once the toggled report is shown, before its rows come, is newer too', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        (await grid.paint(3, 0)).button().click();
        await settled();
        defined(grid.element, 'the report\'s grid').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect(grid.placed).toEqual([]);
    });

    it('ADR-0050: a modifier pressed alone before the toggled report\'s rows come is no gesture, and the Item keeps the Focus', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        (await grid.paint(3, 0)).button().click();
        await settled();
        const element = defined(grid.element, 'the report\'s grid');
        element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }));
        element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', bubbles: true }));
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect(grid.placed.map(placed => placed.focus)).toEqual([{ row: 3, column: 0 }]);
    });

    it('spine rule 6: an Item toggled and then moved past keeps no Focus: only the newest question\'s report is shown', async () => {
        const { root, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        (await grid.paint(0, 0)).button().click();
        tick(root, 'Amount');
        await settled();
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect(grid.placed).toEqual([]);
    });

    it('spine rule 6: a press does what its button said, and one taken on a button a press already acted on is refused', async () => {
        const layout = createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] });
        const { grid } = mount({ source: local(), layout });
        await settled();
        const before = await grid.texts();
        const button = (await grid.paint(0, 0)).button();
        button.click();
        button.click();
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'FX', 'Rates', 'Grand Total']);
        // The button painted for the collapsed Item says Expand, and does it.
        (await grid.paint(0, 0)).button().click();
        await settled();
        expect(await grid.texts()).toEqual(before);
    });

    it('ADR-0037: Space on a label cell hands the keyboard to its button, and no other mount takes it', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        const asked = await grid.paint(0, 0, 1);
        expect(asked.handed).toEqual([asked.button()]);
        asked.dispose();
        // The same cell mounted again, its row's new version, takes nothing: the request was acted on once.
        expect(asked.repaint().handed).toEqual([]);
    });

    it('ADR-0059: a label column is as wide as its widest label, and a report that keeps a column hands the grid the same one', async () => {
        const wide = 'A region whose name is far wider than the header';
        const source = new RecordPivotSource([...trades, { region: wide, desk: 'FX', amount: 1 }], fields);
        const options: PivotViewOptions = { source, layout: byRegion };
        const { view, grid } = mount(options);
        await settled();
        const [label] = grid.current.columns;
        const width = label?.width;
        if (width === undefined || typeof width === 'number' || 'auto' in width) throw new Error('A label column is handed a width of its own.');
        // Every character is charged at least the narrow class, and both sides' padding.
        expect(width.px).toBeGreaterThan(wide.length * 4);
        expect(width.px).toBeLessThanOrEqual(480);
        view.update({ ...options, layout: createPivotLayout({ rows: ['Region'], values: ['Amount'] }) });
        await settled();
        expect(grid.current.columns[0]).toBe(label);
    });

    it('ADR-0016, ADR-0030: the Cell Metrics given reach the report\'s grid and its records\' grids and charge its label columns, and equal widths handed again in a new object change nothing', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { view, grid } = mount(options);
        await settled();
        const widthOf = (): number => {
            const width = grid.current.columns[0]?.width;
            if (width === undefined || typeof width === 'number' || 'auto' in width) throw new Error('A label column is handed a width of its own.');
            return width.px;
        };
        const before = widthOf();
        const wide = { digitWidthPx: 20, cellHorizontalPaddingPx: 6 };
        const metrics = new CellTextMetrics(wide);
        view.update({ ...options, cellMetrics: metrics });
        await settled();
        expect(grid.current.cellMetrics).toBe(metrics);
        expect(widthOf()).toBeGreaterThan(before);
        const label = grid.current.columns[0];
        const drawn = grid.current;

        view.update({ ...options, cellMetrics: new CellTextMetrics(wide) });
        await settled();
        expect(grid.current.columns[0]).toBe(label);
        expect(grid.current).toBe(drawn);

        // A Wrapper's widths stand where none are given, and its Density with them.
        const defaults = new GridPresentationDefaults({ wideWidthPx: 20, digitWidthPx: 20, narrowWidthPx: 20, fontSizePx: 20, density: 'standard' });
        view.update({ ...options, presentationDefaults: defaults });
        await settled();
        expect(grid.current.presentationDefaults).toBe(defaults);
        expect(grid.current.cellMetrics).toBeUndefined();
        await doubleClick(grid, 1, 1);
        expect(defined(grid.detailsShown[0], 'a details grid').options.presentationDefaults).toBe(defaults);
    });

    it('ADR-0016: Cell Metrics that are not CellTextMetrics are refused by name', () => {
        expect(() => mount({ source: local(), cellMetrics: { digitWidthPx: 7 } as unknown as CellTextMetrics })).toThrow(/cellMetrics is a CellTextMetrics/u);
    });
});

/** The browser's reading of a font, told where the emulation lays nothing out (ADR-0630): each glyph box of the hidden
 * reading `widthOf` its text, and a FontFaceSet that tells a test's faces loading. */
function fontsLikeABrowser(widthOf: (text: string, sizePx: number) => number): {
    readonly fonts: EventTarget; readonly listeners: () => number; readonly restore: () => void;
} {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement): DOMRect {
        const column = this.parentElement;
        const width = column?.parentElement?.hasAttribute('data-ex-font-reading') === true ? widthOf(this.textContent, Number.parseFloat(column.style.fontSize)) : 0;
        return DOMRect.fromRect({ width, height: 0 });
    });
    const fonts = Object.assign(new EventTarget(), { check: (): boolean => true });
    let count = 0;
    const add = fonts.addEventListener.bind(fonts);
    const remove = fonts.removeEventListener.bind(fonts);
    fonts.addEventListener = (...args: Parameters<EventTarget['addEventListener']>): void => { count++; add(...args); };
    fonts.removeEventListener = (...args: Parameters<EventTarget['removeEventListener']>): void => { count--; remove(...args); };
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    return {
        fonts,
        listeners: () => count,
        restore: () => {
            rect.mockRestore();
            Reflect.deleteProperty(document, 'fonts');
        },
    };
}

/** The width the report's grid is handed for its first label column. */
function labelWidth(grid: GridStandIn): number {
    const width = grid.current.columns[0]?.width;
    if (width === undefined || typeof width === 'number' || 'auto' in width) throw new Error('A label column is handed a width of its own.');
    return width.px;
}

/** A Consumer's ear for a failed face, told apart by identity. */
function fontProblemHeard(): void { /* heard: the test asks only that it is handed on */ }

describe('a pivot given a font (ADR-0630, issue #637)', () => {
    // Every glyph laid out at a share of the em, a run of ten ten glyphs wide.
    let share = 0.5;
    const widthOf = (text: string, sizePx: number): number => Array.from(text).length * sizePx * share;
    let browser: ReturnType<typeof fontsLikeABrowser>;
    beforeEach(() => {
        share = 0.5;
        browser = fontsLikeABrowser(widthOf);
    });
    afterEach(() => { browser.restore(); });

    it('hands the font to the report\'s grid and its records\' grids, charges its labels in it, and again when a face of it loads', async () => {
        const plain = mount({ source: local(), layout: byRegion });
        const font = { sizePx: 20, family: '"Pivot Face A"' };
        const { grid, view } = mount({ source: local(), layout: byRegion, rowHeight: 28, font, onFontProblem: fontProblemHeard });
        await settled();
        expect(grid.current.font).toBe(font);
        expect(grid.current.onFontProblem).toBe(fontProblemHeard);
        const before = labelWidth(grid);
        expect(before).toBeGreaterThan(labelWidth(plain.grid));

        share = 1;
        browser.fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family: 'Pivot Face A' }] }));
        await settled();
        expect(labelWidth(grid)).toBeGreaterThan(before);

        await doubleClick(grid, 1, 1);
        const details = defined(grid.detailsShown[0], 'a details grid').options;
        expect(details.font).toBe(font);
        expect(details.onFontProblem).toBe(fontProblemHeard);
        expect(browser.listeners()).toBeGreaterThan(0);
        view.destroy();
        expect(browser.listeners()).toBe(0);
    });

    it('refuses a size whose line does not fit the row before anything is drawn, and an onFontProblem that is no function', () => {
        expect(() => mount({ source: local(), layout: byRegion, rowHeight: 20, font: { sizePx: 18 } })).toThrow(/taller than the row \(20px\).*ADR-0630/u);
        expect(() => mount({ source: local(), onFontProblem: 'tell me' as unknown as () => void })).toThrow('onFontProblem is a function of the font problem (ADR-0630).');
    });

    it('refuses a font that does not fit on an update before anything changes, so the options it had ask nothing again', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion, rowHeight: 28, font: { sizePx: 13 } };
        const { view, grid } = mount(options);
        await settled();
        const drawn = grid.current;
        const other = createPivotLayout({ rows: ['Region'], values: ['Amount'] });
        expect(() => { view.update({ ...options, layout: other, font: { sizePx: 24 } }); }).toThrow(/taller than the row \(28px\)/u);
        view.update(options);
        await settled();
        expect(grid.current).toBe(drawn);
    });
});

const named = (items: readonly { readonly field: string; readonly item: { readonly value?: string } }[]): string =>
    items.map(({ field: name, item }) => {
        if (item.value === undefined) throw new Error('These trades have no Blank Item.');
        return `${name}=${item.value}`;
    }).join(' ');

async function selected(layout: PivotLayout, ranges: GridSelection['ranges']): Promise<readonly PivotSelectionChangedEvent[]> {
    const said: PivotSelectionChangedEvent[] = [];
    const { grid } = mount({ source: local(), layout, onSelectionChanged: event => said.push(event) });
    await settled();
    await grid.current.source?.needRange({ start: 0, count: 10 });
    grid.current.onSelectionChanged?.({ ranges } as GridSelection); // oxlint-disable-line typescript/consistent-type-assertions -- the pivot reads only the ranges of the selection the core makes
    return said;
}

/** A copy of one rectangle across the first `columns` value columns of the report's first row. */
function across(columns: number): CopyPlan {
    return Object.freeze({
        segments: [{ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: columns }], orientation: 'vertical', totalRows: 1, totalColumns: columns,
    });
}

/** The root's stylesheet notices: each one's stylesheet, stamp, inline display and words. */
function notices(root: HTMLElement): readonly (readonly [string | null, string | null, string, string])[] {
    return [...root.querySelectorAll<HTMLElement>(':scope > [data-ex-notice="stylesheet"]')]
        .map(notice => [notice.getAttribute('data-ex-stylesheet'), notice.getAttribute('data-ex-stamp'), notice.style.display, notice.textContent] as const);
}

describe('ExPivot\'s stylesheet notices (ADR-0123, ERR-11)', () => {
    const mud = { name: 'mud-ex-pivot.css', stamp: 'a'.repeat(64) };

    it('ExPivot\'s own stands at the top of the root, and one for each stylesheet the Chrome brings beside it, each hidden until a stylesheet\'s rules decide', () => {
        const { view, root } = mount({ source: local(), chrome: { stylesheets: [mud] } });
        const words = 'This page holds another version\'s stylesheet. Reload the page.';
        expect(notices(root)).toEqual([['ex-pivot.css', stylesheetStamp, 'none', words], ['mud-ex-pivot.css', mud.stamp, 'none', words]]);
        expect(root.firstElementChild?.getAttribute('data-ex-stylesheet')).toBe('ex-pivot.css');

        // Another Chrome brings none, and a label words them.
        view.update({ source: local(), slicing: inTurn, label: id => (id === 'reload-notice-stylesheet' ? 'Reload.' : undefined) });
        expect(notices(root)).toEqual([['ex-pivot.css', stylesheetStamp, 'none', 'Reload.']]);
    });

    it('a Chrome\'s stylesheet without a name or a stamp is refused by name', () => {
        expect(() => mount({ source: local(), chrome: { stylesheets: [{ name: '', stamp: stylesheetStamp }] } }))
            .toThrow('Each of an ExPivot\'s chrome.stylesheets is { name, stamp }');
        expect(() => mount({ source: local(), chrome: { stylesheets: [{ name: 'mud-ex-pivot.css', stamp: '' }] } }))
            .toThrow('Each of an ExPivot\'s chrome.stylesheets is { name, stamp }');
    });
});

describe('ExPivot\'s copy (ADR-0152)', () => {
    it('ADR-0152, ADR-0005: a copy is the report source\'s: a number column Item\'s header as painted in the text, in full in the HTML', async () => {
        const amounts = [{ region: 'EU', desk: 'Rates', amount: 123456789012.345 }, { region: 'EU', desk: 'FX', amount: 1.23456789012345 }];
        const { grid } = mount({ source: new RecordPivotSource(amounts, fields), layout: createPivotLayout({ rows: ['Region'], columns: ['Amount'], values: ['Amount'] }) });
        await settled();
        const answer = defined(grid.current.copyAnswerAsync, 'the copy answer');
        const version = defined(grid.current.source, 'the report rows').snapshot().rowSequenceVersion;
        const copied = await answer({ plan: across(3), withHeaders: true, rowSequenceVersion: version }, new AbortController().signal, untold);
        if (copied.kind !== 'write') throw new Error(copied.sentence);
        expect(copied.text.split('\r\n')[0]).toBe('1.23456789\t1.23457E+11\tGrand Total');
        expect(copied.html).toContain('<th>1.23456789012345</th><th>123456789012.345</th><th>Grand Total</th>');
        expect(copied.html).toContain('123456789012.345</td>');
    });

    it('ADR-0781 (PV-64): Copy with Headers names a collapsed column Item\'s column by the Item, whose leaf header the grid draws empty', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Amount'], columns: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        toggleColumnItem(grid, 'EU');
        await settled();
        expect(columnHeads(grid).leaves[0]).toBe('');
        const answer = defined(grid.current.copyAnswerAsync, 'the copy answer');
        const version = defined(grid.current.source, 'the report rows').snapshot().rowSequenceVersion;
        const copied = await answer({ plan: across(2), withHeaders: true, rowSequenceVersion: version }, new AbortController().signal, untold);
        if (copied.kind !== 'write') throw new Error(copied.sentence);
        expect(copied.text).toBe('EU\tFX\r\n\t\r\n');
        expect(copied.html).toContain('<th>EU</th><th>FX</th>');
    });

    it('ADR-0152, ADR-0060: a copy asked under an order the report has moved past is refused in ExPivot\'s words', async () => {
        const { grid } = mount({ source: local(), layout: byRegion });
        await settled();
        const answer = defined(grid.current.copyAnswerAsync, 'the copy answer');
        const version = defined(grid.current.source, 'the report rows').snapshot().rowSequenceVersion;
        expect(await answer({ plan: across(1), withHeaders: false, rowSequenceVersion: version + 1 }, new AbortController().signal, untold))
            .toEqual({ kind: 'refuse', sentence: 'The data has changed — refresh.' });
    });
});

/** The Selection Summary the report's rows answer over its first two value cells. */
async function summary(grid: GridStandIn, figures: readonly SummaryFigure[]): Promise<GridSummaryResult> {
    const rows = defined(grid.current.source, 'the report rows');
    if (rows.summarize === undefined) throw new Error('The report\'s rows summarise nothing.');
    return rows.summarize({
        ranges: [{ topRow: 0, leftColumn: 1, rowCount: 2, columnCount: 1 }],
        columns: grid.current.columns.map(column => column.name),
        rowSequenceVersion: rows.snapshot().rowSequenceVersion,
        figures,
        focus: { row: 0, column: 1 },
    }, new AbortController().signal);
}

describe('ExPivot\'s Selection Summary (ADR-0130)', () => {
    it('ADR-0130: the figures are the report source\'s over the cells selected, those that read numbers written in the Focus value\'s format', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', numberFormat: '#,##0.00' }] }) });
        await settled();
        const answer = await summary(grid, ['average', 'count', 'sum']);
        if (answer.kind !== 'answered') throw new Error(answer.reason);
        expect(answer.figures.sum).toMatchObject({ kind: 'number', number: 42 });
        expect(answer.figures.average).toMatchObject({ kind: 'number', number: 21 });
        expect(answer.figures.count).toMatchObject({ kind: 'number', number: 2 });
        expect(answer.texts).toEqual({ average: '21.00', sum: '42.00' });
    });

    it('ADR-0130: the grid is handed the figures to show and whether to show them, Excel\'s three unless given', async () => {
        const source = local();
        const { view, grid } = mount({ source, layout: byRegion });
        await settled();
        expect(grid.current.summaryFigures).toEqual(['average', 'count', 'sum']);
        expect(grid.current.showSelectionSummary).toBe(true);
        view.update({ source, layout: byRegion, showSelectionSummary: false });
        expect(grid.current.showSelectionSummary).toBe(false);
    });

    it('ADR-0130: the figures menu\'s choice is the report\'s, raised, and kept until the Consumer hands in different figures', async () => {
        const chosen: (readonly SummaryFigure[])[] = [];
        const source = local();
        const { view, grid } = mount({ source, layout: byRegion, summaryFigures: ['sum'], onSummaryFiguresChanged: figures => { chosen.push(figures); } });
        await settled();
        expect(grid.current.summaryFigures).toEqual(['sum']);
        defined(grid.current.onSummaryFiguresChanged, 'the figures menu\'s handler')(['max']);
        expect(grid.current.summaryFigures).toEqual(['max']);
        expect(chosen).toEqual([['max']]);
        // The same figures handed again, in a new list, are no new choice of the Consumer's.
        view.update({ source, layout: byRegion, summaryFigures: ['sum'], onSummaryFiguresChanged: figures => { chosen.push(figures); } });
        expect(grid.current.summaryFigures).toEqual(['max']);
        view.update({ source, layout: byRegion, summaryFigures: ['min'] });
        expect(grid.current.summaryFigures).toEqual(['min']);
    });
});

/** A server's source whose data the test moves: each move is told over the transport as a `changed` notice, unless
 * it is made quietly, as a server whose push was lost. */
function liveServer(): {
    readonly source: FetchingPivotSource; readonly asked: () => number; readonly move: (moved: readonly Trade[], quietly?: boolean) => void;
    /** Whether the server fails each question from now. */
    readonly fail: (failing: boolean) => void;
    /** Holds each question from now until the function returned is called. */
    readonly hold: () => () => void;
} {
    let behind = local();
    let asked = 0;
    let failing = false;
    let held: Promise<void> | undefined;
    const listeners = new Set<(notice: PivotServerNotice) => void>();
    const source = new FetchingPivotSource(behind.fields, new PivotSourceFeatures(['sum', 'count'], false, true), {
        aggregate: async (query, signal) => {
            asked++;
            await held;
            if (failing) throw new Error('The server is down.');
            return behind.aggregate(query, signal);
        },
        details: (query, signal) => behind.details(query, signal),
        items: (query, signal) => behind.items(query, signal),
        itemCounts: signal => behind.itemCounts(signal),
        subscribe: notify => {
            listeners.add(notify);
            return () => { listeners.delete(notify); };
        },
    });
    return {
        source,
        asked: () => asked,
        move: (moved, quietly = false) => {
            behind = new RecordPivotSource(moved, fields);
            if (!quietly) for (const notify of listeners) notify({ kind: 'changed' });
        },
        fail: now => { failing = now; },
        hold: () => {
            const gate: { open?: () => void } = {};
            held = new Promise(resolve => { gate.open = resolve; });
            return () => {
                held = undefined;
                defined(gate.open, 'the gate')();
            };
        },
    };
}

/** The one element `selector` finds in the pivot. */
function shownIn(root: HTMLElement, selector: string): HTMLElement {
    const found = root.querySelector<HTMLElement>(selector);
    if (found === null) throw new Error(`The pivot shows no '${selector}'.`);
    return found;
}

describe('ExPivot\'s live data (ADR-0067)', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('ADR-0067: a notice from the source asks the report again, under the layout on screen, and the new totals are shown', async () => {
        const live = liveServer();
        const { grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 0 });
        await settled();
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '112'], ['Grand Total', '142']]);
    });

    it('ADR-0220 section 1: the quiet question a notice asks holds no Settled Mark', async () => {
        const live = liveServer();
        const { grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 0 });
        await settled();
        // A live report asks quietly, with no loading indication, and would otherwise never settle.
        const release = live.hold();
        const before = live.asked();
        live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await vi.waitFor(() => { expect(live.asked()).toBe(before + 1); });
        expect(grid.settledHolds).toBe(0);
        release();
        await settled();
        expect(grid.settledHolds).toBe(0);
    });

    it('ADR-0220 section 1: a move\'s question that is refused lets the Settled Mark go once the refusal is said', async () => {
        const refused: string[] = [];
        const { root, grid } = mount({ source: local(), layout: byRegion, maxLeaves: 3, onRefused: event => refused.push(event.message) });
        await settled();
        tick(root, 'Desk');
        expect(grid.settledHolds).toBe(1);
        await settled();
        expect(refused).toEqual(['This layout needs more than 3 cells.']);
        expect(grid.settledHolds).toBe(0);
    });

    it('ADR-0067: notices within the redraw interval of the last change shown are gathered into one question, asked when the interval ends', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        const live = liveServer();
        const { grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 250 });
        await vi.advanceTimersByTimeAsync(0);
        const first = live.asked();
        // A notice after a quiet spell is asked for at once.
        live.move([...trades, { region: 'US', desk: 'FX', amount: 1 }]);
        await vi.advanceTimersByTimeAsync(0);
        expect(live.asked()).toBe(first + 1);
        // Three more within the interval: none is asked for until it ends, and then once, for the newest data.
        live.move([...trades, { region: 'US', desk: 'FX', amount: 2 }]);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 3 }]);
        await vi.advanceTimersByTimeAsync(100);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 4 }]);
        await vi.advanceTimersByTimeAsync(100);
        expect(live.asked()).toBe(first + 1);
        await vi.advanceTimersByTimeAsync(60);
        expect(live.asked()).toBe(first + 2);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '16'], ['Grand Total', '46']]);
    });

    it('ADR-0067: changes a refused move carried are asked for again under the layout on screen, once', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        const live = liveServer();
        const options: PivotViewOptions = { source: live.source, layout: byRegion, redrawInterval: 250, maxLeaves: 3 };
        const { view, grid } = mount(options);
        await vi.advanceTimersByTimeAsync(0);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 1 }]);
        await vi.advanceTimersByTimeAsync(0);
        // Gathered within the interval, then carried by a layout the cap refuses: four leaves past three.
        live.move([...trades, { region: 'US', desk: 'FX', amount: 2 }]);
        view.update({ ...options, layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await vi.advanceTimersByTimeAsync(0);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '13'], ['Grand Total', '43']]);
        await vi.advanceTimersByTimeAsync(250);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '14'], ['Grand Total', '44']]);
        const asked = live.asked();
        const shown = defined(grid.current.source, 'the report rows');
        await vi.advanceTimersByTimeAsync(1000);
        expect([live.asked(), grid.current.source]).toEqual([asked, shown]);
    });

    it('ADR-0067: newer data the report cannot show leaves a Stale Report: the notice says as of when and why, the numbers are muted, Copy is refused, and Retry ends it', async () => {
        const live = liveServer();
        const { root, grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, maxLeaves: 2, locale: 'en-US' });
        await settled();
        expect(root.querySelector('.ex-pivot-stale')?.getAttribute('role')).toBe('status');
        expect(root.querySelector('.ex-pivot-stale-notice')).toBeNull();
        // A third Region: three leaves past the cap of two.
        live.move([...trades, { region: 'JP', desk: 'FX', amount: 100 }]);
        await settled();
        const message = shownIn(root, '.ex-pivot-stale-message').textContent;
        expect(message).toMatch(/^Showing the data as of \d{1,2}:\d{2}:\d{2}\s?[AP]M: the newest data needs more than 2 cells\.$/u);
        expect(root.querySelector('.ex-pivot-report')?.classList.contains('ex-pivot-report-stale')).toBe(true);
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe('');
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
        const answer = defined(grid.current.copyAnswerAsync, 'the copy answer');
        const version = defined(grid.current.source, 'the report rows').snapshot().rowSequenceVersion;
        const plan = Object.freeze({ segments: [{ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: 1 }], orientation: 'vertical', totalRows: 1, totalColumns: 1 } as const);
        const copied = await answer({ plan, withHeaders: false, rowSequenceVersion: version }, new AbortController().signal, untold);
        expect(copied.kind === 'refuse' ? copied.sentence : copied.text).toMatch(/^The report shows the data as of .+: Retry before copying\.$/u);

        // The data comes back under the cap with no notice: Retry asks for it.
        live.move(trades, true);
        await settled();
        expect(root.querySelector('.ex-pivot-report')?.classList.contains('ex-pivot-report-stale')).toBe(true);
        const retry = shownIn(root, '.ex-pivot-retry');
        expect(retry.textContent).toBe('Retry');
        retry.click();
        await settled();
        expect(root.querySelector('.ex-pivot-stale-notice')).toBeNull();
        expect(root.querySelector('.ex-pivot-report')?.classList.contains('ex-pivot-report-stale')).toBe(false);
    });

    it('ADR-0066, ADR-0067: newer data past the report\'s rows leaves a Stale Report that names the cap', async () => {
        const live = liveServer();
        const { root, grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, maxRows: 3, locale: 'en-US' });
        await settled();
        live.move([...trades, { region: 'JP', desk: 'FX', amount: 100 }]);
        await settled();
        expect(shownIn(root, '.ex-pivot-stale-message').textContent).toMatch(/: the newest data needs more than 3 rows\.$/u);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe('');
    });

    it('ADR-0067: a source that fails on newer data leaves a Stale Report; Retry stays offered while a quiet redraw is out, asks the report again, and keeps the keyboard in the pivot', async () => {
        const live = liveServer();
        const failed: PivotFailedEvent[] = [];
        const { root } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, locale: 'en-US', onFailed: event => { failed.push(event); } });
        await settled();
        live.fail(true);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        expect(shownIn(root, '.ex-pivot-stale-message').textContent).toMatch(/: the source could not answer: The server is down\.$/u);
        expect(failed.map(event => [event.error instanceof Error ? event.error.message : event.error, event.stale])).toEqual([['The server is down.', true]]);
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe('');

        // A notice's redraw is asked quietly: the pivot is not busy, and Retry is still offered.
        live.fail(false);
        const release = live.hold();
        live.move([...trades, { region: 'US', desk: 'FX', amount: 200 }]);
        await settled();
        const retry = shownIn(root, '.ex-pivot-retry') as HTMLButtonElement;
        expect([root.getAttribute('aria-busy'), retry.disabled]).toEqual([null, false]);
        retry.focus();
        retry.click();
        await settled();
        // Retry's own question is under the loading indication, and the keyboard Retry held goes to the toggle beside it.
        expect([root.getAttribute('aria-busy'), retry.disabled]).toEqual(['true', true]);
        expect(document.activeElement?.classList.contains('ex-pivot-field-list-toggle')).toBe(true);
        release();
        await settled();
        expect(root.querySelector('.ex-pivot-stale-notice')).toBeNull();
        expect(root.getAttribute('aria-busy')).toBeNull();
    });

    it('ADR-0068: newer data marks the values it changed, for the highlight\'s duration on the grid\'s clock; a move of the user\'s marks nothing', async () => {
        const live = liveServer();
        const { root, grid } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, changeHighlightDuration: 5000 });
        await settled();
        expect(await grid.changed(systemClock.now())).toEqual([]);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        // US and the Grand Total moved; EU did not.
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '112'], ['Grand Total', '142']]);
        const shown = systemClock.now();
        expect([await grid.changed(shown), await grid.changed(shown + 5000)]).toEqual([['1:1', '2:1'], []]);
        expect(grid.current.changeHighlightDuration).toBe(5000);
        tick(root, 'Desk');
        await settled();
        expect(await grid.changed(systemClock.now())).toEqual([]);
        expect(() => mount({ source: local(), changeHighlightDuration: -1 })).toThrow(/changeHighlightDuration/u);
    });

    it('ADR-0067: a source handed over is no longer heard, and a destroyed pivot hears nothing', async () => {
        const before = liveServer();
        const after = liveServer();
        const { view, grid } = mount({ source: before.source, layout: byRegion, redrawInterval: 0 });
        await settled();
        view.update({ source: after.source, layout: byRegion, redrawInterval: 0 });
        await settled();
        const asked = before.asked();
        before.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        expect(before.asked()).toBe(asked);
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
        view.destroy();
        const destroyed = after.asked();
        after.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        expect(after.asked()).toBe(destroyed);
    });

    it('ADR-0067: a redraw interval that is not a time of zero or more is refused', () => {
        expect(() => mount({ source: local(), redrawInterval: -1 })).toThrow(/redrawInterval/);
        expect(() => mount({ source: local(), redrawInterval: Number.NaN })).toThrow(/redrawInterval/);
    });
});

describe('ExPivot\'s selection (ADR-0340)', () => {
    it('ADR-0340: each selected cell is said with its row\'s Items and, for a value cell, its column\'s, once and in the order selected', async () => {
        const layout = createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'] });
        const [event] = await selected(layout, [
            { topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 3 },
            { topRow: 0, leftColumn: 2, rowCount: 2, columnCount: 1 },
        ]);
        const items = event?.items;
        if (items === undefined) throw new Error('The selection is held drawn, so its Items are said.');
        expect(items.map(cell => [named(cell.row), named(cell.column)])).toEqual([
            ['Region=US', ''],
            ['Region=US', 'Desk=Credit'],
            ['Region=US', 'Desk=FX'],
            ['Region=EU', 'Desk=FX'],
        ]);
    });

    it('ADR-0340: a label cell of its own field stands for the path down to that field', async () => {
        const [event] = await selected(createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'], form: 'tabular' }), [
            { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 2 },
        ]);
        expect(event?.items?.map(cell => named(cell.row))).toEqual(['Region=EU', 'Region=EU Desk=Credit']);
    });

    it('ADR-0340: a selection dropped is said with no Items, so what it narrowed is let go', async () => {
        const [event] = await selected(byRegion, []);
        expect(event?.items).toEqual([]);
    });

    it('spine rule 1: a selection reaching a row the grid does not hold is said with no Items rather than some', async () => {
        const [event] = await selected(byRegion, [{ topRow: 0, leftColumn: 0, rowCount: 50, columnCount: 1 }]);
        expect(event?.selection.ranges).toHaveLength(1);
        expect(event?.items).toBeUndefined();
    });
});

// Region in a folder inside another, which holds Desk; Amount in none.
const inFolders: readonly PivotFieldFolder[] = [
    { name: 'Trade', fields: ['Desk', 'Gone'], folders: [{ name: 'Where', fields: ['Region'] }] },
    { name: 'Nothing here', fields: ['Gone too'] },
];

/** The rows the Field List shows: each with its level, a folder by its name, how it stands and its count. */
function rowsShown(root: HTMLElement): readonly string[] {
    return [...root.querySelectorAll<HTMLElement>('.ex-pivot-fields > li')].map(item => {
        const level = item.getAttribute('aria-level');
        const button = item.querySelector('.ex-pivot-folder-button');
        const said = button === null
            ? item.getAttribute('data-ex-field')
            : `${button.getAttribute('aria-expanded') === 'true' ? '-' : '+'} ${[...button.children].slice(1).map(part => part.textContent).join(' ')}`;
        return `${level === null ? '' : `${level} `}${String(said)}`;
    });
}

function folder(root: HTMLElement, name: string): HTMLButtonElement {
    const found = [...root.querySelectorAll<HTMLButtonElement>('.ex-pivot-folder-button')].find(button => button.querySelector('.ex-pivot-folder-caption')?.textContent === name);
    if (found === undefined) throw new Error(`The Field List shows no folder '${name}'.`);
    return found;
}

const foldered = (fieldFolders: unknown) => (): void => { mount({ source: local(), fieldFolders: fieldFolders as readonly PivotFieldFolder[] }); };

describe('the Field List\'s folders (ADR-0910)', () => {
    it('PV-109: folders stand closed over their fields, each with how many of them the report has, and a press opens one in place', async () => {
        const { root } = mount({ source: local(), layout: byRegion, fieldFolders: inFolders });
        await settled();
        expect(rowsShown(root)).toEqual(['1 + Trade 1/2', '1 Amount']);
        const trade = folder(root, 'Trade');
        expect(trade.parentElement?.classList.contains('ex-pivot-folder-used')).toBe(true);
        expect(trade.lastElementChild?.getAttribute('aria-label')).toBe('1 of 2 fields in the report');
        trade.focus();
        trade.click();
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 + Where 1/1', '2 Desk', '1 Amount']);
        // The button pressed is the one that stands, with the keyboard.
        expect(document.activeElement).toBe(trade);
        folder(root, 'Where').click();
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 - Where 1/1', '3 Region', '2 Desk', '1 Amount']);
        tick(root, 'Region');
        await settled();
        expect(rowsShown(root)).toEqual(['1 - Trade 0/2', '2 - Where 0/1', '3 Region', '2 Desk', '1 Amount']);
        expect(folder(root, 'Trade').parentElement?.classList.contains('ex-pivot-folder-used')).toBe(false);
        trade.click();
        expect(rowsShown(root)).toEqual(['1 + Trade 0/2', '1 Amount']);
    });

    it('PV-109: what the user opened or closed outlives the list handed in again, no folders leave the list flat, and no layout knows of one', async () => {
        const changed: PivotLayout[] = [];
        const { root, update } = mountUpdated({ source: local(), layout: byRegion, fieldFolders: [{ name: 'Trade', open: true, fields: ['Desk', 'Region'] }], onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 Desk', '2 Region', '1 Amount']);
        folder(root, 'Trade').click();
        update({ fieldFolders: [{ name: 'Trade', open: true, fields: ['Region', 'Desk'] }] });
        expect(rowsShown(root)).toEqual(['1 + Trade 1/2', '1 Amount']);
        folder(root, 'Trade').click();
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 Region', '2 Desk', '1 Amount']);
        update({ fieldFolders: [] });
        expect(rowsShown(root)).toEqual(['Region', 'Desk', 'Amount']);
        await settled();
        expect(changed).toEqual([]);
    });

    it('PV-109: a field Group… made stands beside the field it groups, in its folder', async () => {
        const grouped: PivotLayout = createPivotLayout({
            rows: ['Years (Joined)', 'Joined'],
            groups: [{ kind: 'date', name: 'Years (Joined)', field: 'Joined', unit: 'year' }, { kind: 'date', name: 'Joined', field: 'Joined', unit: 'month' }],
        });
        const { root } = mount({ source: peopleSource(), layout: grouped, fieldFolders: [{ name: 'When', open: true, fields: ['Joined'] }] });
        await settled();
        const shown = rowsShown(root);
        expect(shown[0]).toBe('1 - When 2/2');
        expect(shown.slice(1, 3).toSorted()).toEqual(['2 Joined', '2 Years (Joined)']);
    });

    it('PV-110: a search opens every folder that holds what it leaves, keeps all of a folder whose name it leaves, and puts them back as they stood', async () => {
        const { root } = mount({ source: local(), layout: byRegion, fieldFolders: inFolders });
        await settled();
        const typed = onPage(root.querySelector<HTMLInputElement>('.ex-pivot-search'), 'the search');
        typeInto(typed, 'reg');
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 - Where 1/1', '3 Region']);
        // A folder the search holds open does not close under a press, and says so.
        const trade = folder(root, 'Trade');
        expect(trade.getAttribute('aria-disabled')).toBe('true');
        trade.click();
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 - Where 1/1', '3 Region']);
        typeInto(typed, 'trade');
        expect(rowsShown(root)).toEqual(['1 - Trade 1/2', '2 - Where 1/1', '3 Region', '2 Desk']);
        typeInto(typed, 'amo');
        expect(rowsShown(root)).toEqual(['1 Amount']);
        typeInto(typed, '');
        expect(rowsShown(root)).toEqual(['1 + Trade 1/2', '1 Amount']);
        expect(folder(root, 'Trade').hasAttribute('aria-disabled')).toBe(false);
    });

    it('PV-111: folders handed by a script are checked where they arrive, and a list refused leaves the pivot as it was', () => {
        expect(foldered('Trade')).toThrow('fieldFolders is a list of folders');
        expect(foldered([{ fields: ['Desk'] }])).toThrow('has a name');
        expect(foldered([{ name: 'A' }, { name: 'A' }])).toThrow("beside each other are named 'A'");
        expect(foldered([{ name: 'A', fields: ['Desk'] }, { name: 'B', folders: [{ name: 'A', fields: ['Desk'] }] }])).toThrow("The field 'Desk' stands in two places");
        expect(foldered([{ name: 'A', fields: 'Desk' }])).toThrow('names its fields in a list');
        expect(foldered([{ name: 'A', open: 'yes' }])).toThrow('open is a boolean');
        const nested = (depth: number): PivotFieldFolder => depth === 1 ? { name: 'In', fields: ['Desk'] } : { name: 'In', folders: [nested(depth - 1)] };
        expect(foldered([nested(5)])).not.toThrow();
        expect(foldered([nested(6)])).toThrow('at most 5 deep');
        const { root, update } = mountUpdated({ source: local(), fieldFolders: inFolders });
        expect(() => { update({ fieldFolders: [{ name: '' }] }); }).toThrow('has a name');
        expect(rowsShown(root)).toEqual(['1 + Trade 0/2', '1 Amount']);
    });
});

describe('ExPivot\'s Field List', () => {
    it('ADR-0061: a tick places the field, and the layout is raised once the report shows it', async () => {
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source: local(), onLayoutChanged: event => changed.push(event.layout) });
        tick(root, 'Region');
        expect(changed).toHaveLength(0);
        tick(root, 'Amount');
        await settled();
        expect(changed).toHaveLength(1);
        expect(changed[0]?.rows.map(p => p.field)).toEqual(['Region']);
        expect(changed[0]?.values.map(v => v.field)).toEqual(['Amount']);
        expect(grid.headers).toEqual(['Row Labels', 'Sum of Amount']);
        expect([...area(root, 'values').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Sum of Amount']);
    });

    it('spine rule 6: moves made while a question is out are shown only as the newest question\'s answer, whatever order the answers come in', async () => {
        const source = new HeldSource();
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source, layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        source.held.shift()?.();
        await settled();
        tick(root, 'Desk');
        // Taken against the layout the question for Region and Desk asks for, before it is answered.
        tick(root, 'Region');
        // Every answer let through, the newest first, until none is held.
        for (let round = 0; round < 5; round++) {
            for (const release of source.held.splice(0).toReversed()) release();
            await settled();
        }
        expect(changed).toHaveLength(1);
        expect(changed[0]?.rows.map(p => p.field)).toEqual(['Desk']);
        expect((await grid.texts()).map(row => row[0])).toEqual(['Credit', 'FX', 'Rates', 'Grand Total']);
    });

    it('ADR-0220 section 1: the report grid does not say it has settled while the question a move asked is out', async () => {
        const source = new HeldSource();
        const { root, grid } = mount({ source, layout: byRegion });
        await settled();
        source.held.shift()?.();
        await settled();
        expect(grid.settledHolds).toBe(0);
        tick(root, 'Desk');
        // The answer the move asked for is the move's effect: until it is shown, the grid's mark is held, through a move
        // made meanwhile, which asks again.
        expect(grid.settledHolds).toBe(1);
        tick(root, 'Region');
        expect(grid.settledHolds).toBe(1);
        for (let round = 0; round < 5; round++) {
            for (const release of source.held.splice(0)) release();
            await settled();
        }
        expect((await grid.texts()).map(row => row[0])).toEqual(['Credit', 'FX', 'Rates', 'Grand Total']);
        expect(grid.settledHolds).toBe(0);
    });

    it('ADR-0061: a gesture taken against a layout that was replaced is refused, and changes nothing', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        view.update({ source: local(), layout: createPivotLayout({ columns: ['Region'], values: ['Amount'] }) });
        drag(area(root, 'rows'), 'drop');
        await settled();
        expect(changed).toHaveLength(0);
        expect(view.shownLayout.rows).toHaveLength(0);
    });

    it('ADR-0061: a placed field dropped back on the list leaves the report', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const entry = area(root, 'rows').querySelectorAll('.ex-pivot-entry')[1];
        if (entry === undefined) throw new Error('Desk stands in Rows.');
        drag(entry, 'dragstart');
        expect(root.querySelector('.ex-pivot-fields')?.classList.contains('ex-pivot-drop-remove')).toBe(true);
        drag(root.querySelector('.ex-pivot-fields') ?? root, 'drop');
        await settled();
        expect(changed[0]?.rows.map(p => p.field)).toEqual(['Region']);
    });

    it('ADR-0782: a drop past Σ Values goes inside its blocks, one on it goes before it, and Σ Values itself is dropped anywhere in its Area', async () => {
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], valuesAxis: 'rows', values: twoValues }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const items = (): NodeListOf<HTMLElement> => area(root, 'rows').querySelectorAll<HTMLElement>('.ex-pivot-entry');
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        // Nothing stands after the end: no entry is marked as the one it goes before.
        expect(area(root, 'rows').querySelector('.ex-pivot-drop-before')).toBeNull();
        drag(area(root, 'rows'), 'drop');
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Σ Values', 'Desk']);
        expect(changed.at(-1)?.valuesPosition).toBe(1);
        expect((await grid.texts()).map(row => row[0]).slice(0, 9))
            .toEqual(['EU', 'Sum of Amount', 'Credit', 'Rates', 'Count of Amount', 'Credit', 'Rates', 'EU Sum of Amount', 'EU Count of Amount']);

        const desk = defined(items()[2], 'Desk\'s entry');
        const values = defined(items()[1], 'Σ Values\' entry');
        drag(desk, 'dragstart');
        drag(values, 'dragenter');
        expect(values.classList.contains('ex-pivot-drop-before')).toBe(true);
        drag(values, 'drop');
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Desk', 'Σ Values']);

        drag(defined(items()[2], 'Σ Values\' entry'), 'dragstart');
        drag(defined(items()[0], 'Region\'s entry'), 'dragenter');
        drag(defined(items()[0], 'Region\'s entry'), 'drop');
        await settled();
        expect(entries(root, 'rows')).toEqual(['Σ Values', 'Region', 'Desk']);
        expect(changed.at(-1)?.valuesPosition).toBe(0);
    });

    it('ADR-0061: what a drag starts on stays in the page while the pane marks the drag, or the browser ends the drag at once', async () => {
        const { root } = mount({ source: server(), layout: byRegion });
        const desk = field(root, 'Desk');
        drag(desk, 'dragstart');
        // The counts land while the field is dragged, and the pane is drawn again with them.
        await settled();
        expect(root.querySelector('.ex-pivot-field[data-ex-field="Desk"] .ex-pivot-field-count')?.textContent).toBe('3');
        expect(desk.isConnected).toBe(true);
        drag(desk, 'dragend');
        const region = area(root, 'rows').querySelector('.ex-pivot-entry');
        if (region === null) throw new Error('Rows shows no Region entry.');
        // A placed field's drag shows the report's remove mark, which draws the pivot again.
        drag(region, 'dragstart');
        expect(root.querySelector('.ex-pivot-report-drop-remove')).not.toBeNull();
        expect(region.isConnected).toBe(true);
        drag(region, 'dragend');
    });

    it('ADR-0061: the toggle and the close button hide the Field List and say so', async () => {
        const shown: boolean[] = [];
        const { root } = mount({ source: local(), onShowFieldListChanged: event => shown.push(event.shown) });
        const list = root.querySelector<HTMLElement>('.ex-pivot-field-list');
        root.querySelector<HTMLElement>('.ex-pivot-pane-close')?.click();
        expect(list?.hidden).toBe(true);
        root.querySelector<HTMLElement>('.ex-pivot-field-list-toggle')?.click();
        expect(list?.hidden).toBe(false);
        expect(shown).toEqual([false, true]);
    });

    it('ADR-0370 section 10: the words are English unless the Consumer chooses others, and the layout\'s captions follow them', async () => {
        const { root } = mount({ source: local(), layout: byRegion, label: japanesePivotWords });
        await settled();
        expect(root.querySelector('.ex-pivot-pane-title')?.textContent).toBe('ピボットテーブルのフィールド');
        expect(area(root, 'values').querySelector('.ex-pivot-entry-caption')?.textContent).toBe('合計 / Amount');
    });
});

describe('ExPivot over a server\'s Leaf Aggregates (ADR-0370 section 3)', () => {
    it('ADR-0066: Refresh is offered by a source that can be asked again, and asks it again under the layout on screen', async () => {
        let behind = local();
        const source = new FetchingPivotSource(behind.fields, new PivotSourceFeatures(['sum', 'count'], true, false), {
            aggregate: (query, signal) => behind.aggregate(query, signal),
            details: (query, signal) => behind.details(query, signal),
            items: (query, signal) => behind.items(query, signal),
        });
        const { root, grid } = mount({ source, layout: byRegion });
        await settled();
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '12'], ['Grand Total', '42']]);
        behind = new RecordPivotSource([...trades, { region: 'US', desk: 'FX', amount: 100 }], fields);
        const refresh = root.querySelector<HTMLButtonElement>('.ex-pivot-toolbar-end .ex-pivot-refresh-button');
        expect(refresh?.textContent).toBe('Refresh');
        refresh?.click();
        await settled();
        expect(await grid.texts()).toEqual([['EU', '30'], ['US', '112'], ['Grand Total', '142']]);
        const { root: other } = mount({ source: local(), layout: byRegion });
        expect(other.querySelector('.ex-pivot-refresh-button')).toBeNull();
    });

    it('ADR-0066, spine rule 6: a move made while a Refresh is out is answered from the source asked again, never from the data before it', async () => {
        let behind = local();
        const source = new FetchingPivotSource(behind.fields, new PivotSourceFeatures(['sum', 'count'], true, false), {
            aggregate: (query, signal) => behind.aggregate(query, signal),
            details: (query, signal) => behind.details(query, signal),
            items: (query, signal) => behind.items(query, signal),
        });
        const { root, grid } = mount({ source, layout: byRegion });
        await settled();
        behind = new RecordPivotSource([...trades, { region: 'US', desk: 'FX', amount: 100 }], fields);
        root.querySelector<HTMLButtonElement>('.ex-pivot-refresh-button')?.click();
        entryButton(root, 'rows', 0).click();
        command(root, 'Sort Z to A').click();
        await settled();
        expect(await grid.texts()).toEqual([['US', '112'], ['EU', '30'], ['Grand Total', '142']]);
    });

    it('ADR-0370 section 3: a source that counts its Items has each count written beside its field, in the pivot\'s locale', async () => {
        const { root } = mount({ source: server(), locale: 'de-DE' });
        await settled();
        expect(field(root, 'Desk').querySelector('.ex-pivot-field-count')?.textContent).toBe('3');
        expect(field(root, 'Desk').querySelector('.ex-pivot-field-count')?.getAttribute('aria-label')).toBe('3 items');
        const { root: uncounted } = mount({ source: local() });
        await settled();
        expect(uncounted.querySelector('.ex-pivot-field-count')).toBeNull();
    });

    it('ADR-0370 section 3: while a field is dragged, a target whose layout the counts bound past the cap is marked, and one under it is not', async () => {
        const { root } = mount({ source: server(), layout: byRegion, maxLeaves: 3 });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        expect(area(root, 'rows').classList.contains('ex-pivot-drop-target')).toBe(true);
        expect(area(root, 'rows').classList.contains('ex-pivot-drop-over-cap')).toBe(true);
        expect(area(root, 'rows').querySelector('.ex-pivot-area-cap')?.textContent).toBe('More than 3 combinations, the most server data allows');
        drag(area(root, 'filters'), 'dragenter');
        expect(area(root, 'rows').classList.contains('ex-pivot-drop-over-cap')).toBe(false);
        expect(area(root, 'filters').classList.contains('ex-pivot-drop-over-cap')).toBe(false);
        drag(field(root, 'Desk'), 'dragend');
        expect(area(root, 'filters').classList.contains('ex-pivot-drop-target')).toBe(false);
    });

    it('ADR-0370 section 3: a layout the Consumer hands in after a refused drop takes the refusal\'s sentence away', async () => {
        const options: PivotViewOptions = { source: server(), layout: byRegion, maxLeaves: 3 };
        const { root, view } = mount(options);
        await settled();
        const notice = await refusedDrop(root);
        const handed = createPivotLayout({ columns: ['Region'], values: ['Amount'] });
        view.update({ ...options, layout: handed });
        await settled();
        expect(view.shownLayout).toBe(handed);
        expect(notice.hidden).toBe(true);
        expect(notice.textContent).toBe('');
    });

    it('ADR-0370 section 3: a refusal\'s sentence goes when the report is asked again under another cap or of another source', async () => {
        const options: PivotViewOptions = { source: server(), layout: byRegion, maxLeaves: 3 };
        const { root, view } = mount(options);
        await settled();
        const notice = await refusedDrop(root);
        view.update({ ...options, maxLeaves: 200_000 });
        await settled();
        expect(notice.hidden).toBe(true);
        const raised = { ...options, maxLeaves: 3 };
        view.update(raised);
        await refusedDrop(root);
        view.update({ ...raised, source: server() });
        await settled();
        expect(notice.hidden).toBe(true);
    });

    it('ADR-0370 section 3: a drop past the cap is refused naming the field, its count and the cap, and the pane goes back to the report\'s layout', async () => {
        const changed: PivotLayout[] = [];
        const refused: string[] = [];
        const { root, view } = mount({
            source: server(), layout: byRegion, maxLeaves: 3,
            onLayoutChanged: event => changed.push(event.layout), onRefused: event => refused.push(event.message),
        });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region', 'Desk']);
        await settled();
        const sentence = 'Desk (3 items) in Rows makes more than 3 combinations, the most server data allows. Put Desk in Filters, or filter Desk first.';
        expect(refused).toEqual([sentence]);
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe(sentence);
        expect(changed).toHaveLength(0);
        expect(view.shownLayout).toBe(byRegion);
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region']);
    });

    it('ADR-0066: data the pivot computes itself is refused past the cap by the cells the layout needs', async () => {
        const refused: string[] = [];
        const { root } = mount({ source: local(), layout: byRegion, maxLeaves: 3, onRefused: event => refused.push(event.message) });
        await settled();
        tick(root, 'Desk');
        await settled();
        expect(refused).toEqual(['This layout needs more than 3 cells.']);
    });

    it('ADR-0066: a layout past the report\'s rows or columns is refused, naming the field moved, and the report stays on the layout before', async () => {
        const refused: { readonly message: string; readonly fields: readonly string[] }[] = [];
        const { root, view } = mount({ source: local(), layout: byRegion, maxRows: 3, maxColumns: 2, onRefused: event => refused.push(event) });
        await settled();
        tick(root, 'Desk');
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        drag(area(root, 'columns'), 'drop');
        await settled();
        expect(refused).toEqual([
            { message: 'This layout needs more than 3 rows.', fields: ['Desk'] },
            { message: 'This layout needs more than 2 columns.', fields: ['Desk'] },
        ]);
        expect(view.shownLayout).toBe(byRegion);
        expect(() => mount({ source: local(), maxRows: 0 })).toThrow(/maxRows/);
        expect(() => mount({ source: local(), maxColumns: 1.5 })).toThrow(/maxColumns/);
    });

    it('ADR-0370 section 3: every move taken against a question that is refused is refused with it, and each is named', async () => {
        const refused: { readonly message: string; readonly fields: readonly string[] }[] = [];
        const { root } = mount({ source: server(), layout: byRegion, maxLeaves: 3, onRefused: event => refused.push(event) });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        // Before that question is answered, Region is moved to Columns: taken against it, and refused with it.
        const region = area(root, 'rows').querySelector('.ex-pivot-entry');
        if (region === null) throw new Error('Rows shows no Region entry.');
        drag(region, 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        drag(area(root, 'columns'), 'drop');
        await settled();
        expect(refused).toEqual([{
            message: 'Desk (3 items) in Rows makes more than 3 combinations, the most server data allows. Put Desk in Filters, or filter Desk first. '
                + 'Region (2 items) in Columns makes more than 3 combinations, the most server data allows. Put Region in Filters, or filter Region first.',
            fields: ['Desk', 'Region'],
        }]);
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region']);
    });

    it('ADR-0370 section 3: a field moved and taken out again while the question was out is not named in its refusal', async () => {
        const refused: { readonly message: string; readonly fields: readonly string[] }[] = [];
        const { root } = mount({ source: server(), layout: createPivotLayout({ values: ['Amount'] }), maxLeaves: 1, onRefused: event => refused.push(event) });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        tick(root, 'Desk');
        drag(field(root, 'Region'), 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        drag(area(root, 'columns'), 'drop');
        await settled();
        expect(refused).toEqual([{
            message: 'Region (2 items) in Columns makes more than 1 combinations, the most server data allows. Put Region in Filters, or filter Region first.',
            fields: ['Region'],
        }]);
    });

    it('ADR-0370 section 3: a number ticked into Values is named when the question it went with is refused', async () => {
        const refused: (readonly string[])[] = [];
        const { root } = mount({ source: server(), maxLeaves: 1, onRefused: event => refused.push(event.fields) });
        tick(root, 'Amount');
        drag(field(root, 'Region'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        await settled();
        expect(refused).toEqual([['Amount', 'Region']]);
    });

    it('ADR-0061: a drag that moves on from an Area to the report leaves the Area unmarked', async () => {
        const { root } = mount({ source: server(), layout: byRegion });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        expect(area(root, 'columns').classList.contains('ex-pivot-drop-target')).toBe(true);
        const sheet = root.querySelector('.ex-pivot-sheet');
        if (sheet === null) throw new Error('The pivot draws no report sheet.');
        drag(sheet, 'dragenter');
        expect(area(root, 'columns').classList.contains('ex-pivot-drop-target')).toBe(false);
        drag(field(root, 'Desk'), 'dragend');
    });

    it('ADR-0061: a drag that moves on from an Area to the list leaves the Area unmarked', async () => {
        const { root } = mount({ source: server(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        const desk = area(root, 'rows').querySelectorAll('.ex-pivot-entry')[1];
        if (desk === undefined) throw new Error('Desk stands in Rows.');
        drag(desk, 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        expect(area(root, 'columns').classList.contains('ex-pivot-drop-target')).toBe(true);
        drag(root.querySelector('.ex-pivot-fields') ?? root, 'dragenter');
        expect(area(root, 'columns').classList.contains('ex-pivot-drop-target')).toBe(false);
        expect(area(root, 'columns').querySelector('.ex-pivot-area-cap')?.textContent).toBe('');
        drag(desk, 'dragend');
    });

    it('ADR-0061: the tick box the user pressed keeps the keyboard while the pane is drawn again', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        const box = field(root, 'Desk').querySelector('input');
        if (box === null) throw new Error('The field has no tick box.');
        box.focus();
        tick(root, 'Desk');
        await settled();
        expect(box.checked).toBe(true);
        expect(root.ownerDocument.activeElement).toBe(box);
    });
});

function menu(root: HTMLElement): HTMLElement {
    const frame = root.querySelector<HTMLElement>('.ex-pivot-popup[role="menu"]');
    if (frame === null) throw new Error('No menu is open.');
    return frame;
}

function command(root: HTMLElement, label: string): HTMLButtonElement {
    const found = [...menu(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-menu-item')].find(button => button.textContent.endsWith(label));
    if (found === undefined) throw new Error(`The menu has no command '${label}'.`);
    return found;
}

function entryButton(root: HTMLElement, areaName: string, index: number): HTMLButtonElement {
    const button = area(root, areaName).querySelectorAll<HTMLButtonElement>('.ex-pivot-entry-button')[index];
    if (button === undefined) throw new Error(`The Area '${areaName}' has no entry ${index}.`);
    return button;
}

function layoutButton(root: HTMLElement): HTMLButtonElement {
    const button = root.querySelector<HTMLButtonElement>('.ex-pivot-layout-button');
    if (button === null) throw new Error('The Pivot Toolbar has no Layout button.');
    return button;
}

describe('ExPivot\'s menus (ADR-0061)', () => {
    it('ADR-0061, ADR-0882: Layout opens Excel\'s Design choices under their headings, the current ones marked and a choice that changes nothing disabled', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        const button = layoutButton(root);
        expect(button.getAttribute('aria-expanded')).toBe('false');
        button.click();
        expect(button.getAttribute('aria-expanded')).toBe('true');
        const frame = menu(root);
        expect(frame.parentElement?.className).toBe('ex-pivot-toolbar-anchor');
        expect(frame.className).toBe('ex-pivot-popup ex-pivot-popup-overlay ex-pivot-popup-end');
        expect([...frame.querySelectorAll('.ex-pivot-menu-heading')].map(heading => heading.textContent)).toEqual(['Subtotals', 'Grand Totals', 'Report Layout', 'Filters per Field', 'Format']);
        const compact = command(root, 'Show in Compact Form');
        expect(compact.getAttribute('role')).toBe('menuitemradio');
        expect(compact.getAttribute('aria-checked')).toBe('true');
        expect(compact.disabled).toBe(true);
        expect(command(root, 'Show in Tabular Form').getAttribute('aria-checked')).toBe('false');
        expect(root.querySelector('.ex-pivot-backdrop')).not.toBeNull();
        // The first enabled choice takes the keyboard.
        const first = [...frame.querySelectorAll<HTMLButtonElement>('.ex-pivot-menu-item')].find(item => !item.disabled);
        expect(document.activeElement).toBe(first);
    });

    it('ADR-0061: a Layout choice closes the menu, lays the report out under it and hands the keyboard back to Layout', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        layoutButton(root).click();
        command(root, 'Show in Tabular Form').click();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(root.querySelector('.ex-pivot-backdrop')).toBeNull();
        expect(document.activeElement).toBe(layoutButton(root));
        await settled();
        expect(changed).toHaveLength(1);
        expect(view.shownLayout.form).toBe('tabular');
        layoutButton(root).click();
        expect(command(root, 'Show in Tabular Form').getAttribute('aria-checked')).toBe('true');
    });

    it('ADR-0061: Escape and a press on the backdrop close the Layout menu and hand the keyboard back', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        layoutButton(root).click();
        menu(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(layoutButton(root));
        layoutButton(root).click();
        root.querySelector<HTMLElement>('.ex-pivot-backdrop')?.click();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(layoutButton(root));
    });

    it('ADR-0061: a placed field\'s menu stands under its entry, offers only the moves that change something, and a move hands the keyboard to the field\'s entry where it went', async () => {
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        const region = entryButton(root, 'rows', 0);
        expect(region.getAttribute('aria-label')).toBe('Options for Region');
        region.click();
        expect(region.getAttribute('aria-expanded')).toBe('true');
        expect(menu(root).parentElement).toBe(region.parentElement);
        expect(menu(root).getAttribute('aria-label')).toBe('Options for Region');
        expect(command(root, 'Move Up').disabled).toBe(true);
        expect(command(root, 'Move to Row Labels').disabled).toBe(true);
        expect(command(root, 'Collapse Entire Field').disabled).toBe(false);
        expect(command(root, 'Expand Entire Field').disabled).toBe(true);
        expect(document.activeElement).toBe(command(root, 'Move Down'));
        command(root, 'Move to Column Labels').click();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'columns', 0));
        expect(entryButton(root, 'columns', 0).textContent).toContain('Region');
        await settled();
        expect(view.shownLayout.columns.map(placement => placement.field)).toEqual(['Region']);
        // Moved back, it stands last in Rows, and its entry there takes the keyboard; moved up, the keyboard goes with it.
        entryButton(root, 'columns', 0).click();
        command(root, 'Move to Row Labels').click();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 1));
        expect(entryButton(root, 'rows', 1).textContent).toContain('Region');
        entryButton(root, 'rows', 1).click();
        command(root, 'Move Up').click();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        expect(entryButton(root, 'rows', 0).textContent).toContain('Region');
    });

    it('ADR-0061: a Value Field removed while its field stands in Rows hands the keyboard to that entry', async () => {
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Amount'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Remove Field').click();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 1));
    });

    it('ADR-0061: a field menu hidden with the Field List hands the keyboard it held to the toggle', async () => {
        const source = local();
        const { root, view } = mount({ source, layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        view.update({ source, slicing: inTurn, layout: byRegion, showFieldList: false });
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(root.querySelector('.ex-pivot-field-list-toggle'));
    });

    it('ADR-0061: a field removed from its menu hands the keyboard to its tick box, never to the page', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Remove Field').click();
        expect(document.activeElement).toBe(field(root, 'Region').querySelector('input'));
    });

    it('ADR-0061: a press elsewhere in the pivot dismisses a field menu and leaves the keyboard where it went; a press on its entry closes it', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        expect(menu(root)).not.toBeNull();
        command(root, 'Move Down').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).not.toBeNull();
        layoutButton(root).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        entryButton(root, 'rows', 0).click();
        entryButton(root, 'rows', 0).click();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
    });

    it('ADR-0061, spine rule 6: a field menu goes when the pane leaves the layout it was opened on, and the keyboard it held goes to its field\'s entry', async () => {
        const source = local();
        const { root, view } = mount({ source, layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        view.update({ source, slicing: inTurn, layout: createPivotLayout({ rows: ['Desk'], columns: ['Region'], values: ['Amount'] }) });
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(entryButton(root, 'rows', 0).getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(entryButton(root, 'columns', 0));
    });

    it('ADR-0061: the keyboard leaving the Layout menu closes it, so its backdrop takes no press meant elsewhere', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        layoutButton(root).click();
        const toggle = root.querySelector<HTMLButtonElement>('.ex-pivot-field-list-toggle');
        toggle?.focus();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(root.querySelector('.ex-pivot-backdrop')).toBeNull();
        expect(document.activeElement).toBe(toggle);
    });

    it('ADR-0061: Escape in a menu goes no further than the menu', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        let heard = 0;
        const listening = new AbortController();
        document.body.addEventListener('keydown', () => { heard++; }, { signal: listening.signal });
        layoutButton(root).click();
        command(root, 'Show in Tabular Form').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        listening.abort();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(heard).toBe(0);
    });

    it('ADR-0061, ADR-0782: Σ Values moves among the fields of its Area and between Rows and Columns, never to another', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], valuesAxis: 'rows', values: twoValues }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const open = (): void => { entryButton(root, 'rows', entries(root, 'rows').indexOf('Σ Values')).click(); };
        const offered = (): readonly (string | null)[] => [...menu(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-menu-item')].filter(item => !item.disabled).map(item => item.textContent);
        open();
        expect([...menu(root).querySelectorAll('.ex-pivot-menu-item')].map(item => item.textContent))
            .toEqual(['Move Up', 'Move Down', 'Move to Beginning', 'Move to End', 'Move to Row Labels', 'Move to Column Labels']);
        expect(offered()).toEqual(['Move Up', 'Move to Beginning', 'Move to Column Labels']);

        command(root, 'Move Up').click();
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Σ Values', 'Desk']);
        expect(changed.at(-1)?.valuesPosition).toBe(1);
        // The keyboard follows it to where it went.
        expect(document.activeElement).toBe(entryButton(root, 'rows', 1));

        open();
        expect(offered()).toEqual(['Move Up', 'Move Down', 'Move to Beginning', 'Move to End', 'Move to Column Labels']);
        command(root, 'Move to Beginning').click();
        await settled();
        expect(entries(root, 'rows')).toEqual(['Σ Values', 'Region', 'Desk']);

        open();
        command(root, 'Move to End').click();
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Desk', 'Σ Values']);
        expect(changed.at(-1)?.valuesPosition).toBeUndefined();
    });

    it('ADR-0782: a field\'s menu counts Σ Values among its Area\'s entries, and a move between Areas leaves an innermost one innermost', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], columns: ['Desk'], valuesAxis: 'rows', values: twoValues }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        entryButton(root, 'columns', 0).click();
        command(root, 'Move to Row Labels').click();
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Desk', 'Σ Values']);
        expect(changed.at(-1)?.valuesPosition).toBeUndefined();

        // Down from just above it is into its blocks.
        entryButton(root, 'rows', 1).click();
        command(root, 'Move Down').click();
        await settled();
        expect(entries(root, 'rows')).toEqual(['Region', 'Σ Values', 'Desk']);
        expect(document.activeElement).toBe(entryButton(root, 'rows', 2));
        entryButton(root, 'rows', 2).click();
        expect([command(root, 'Move Up').disabled, command(root, 'Move Down').disabled]).toEqual([false, true]);
        // Region has Items under it still, and Desk, inside the blocks, has none.
        expect(command(root, 'Collapse Entire Field').disabled).toBe(true);
    });
});

function panel(root: HTMLElement): HTMLElement {
    const frame = root.querySelector<HTMLElement>('.ex-pivot-popup[role="dialog"]');
    if (frame === null) throw new Error('No panel is open.');
    return frame;
}

function choose(select: HTMLSelectElement | undefined, value: string): void {
    if (select === undefined) throw new Error('The panel has no such list.');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

function typeInto(input: HTMLInputElement | undefined, text: string): void {
    if (input === undefined) throw new Error('The panel has no such field.');
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The open panel's `index`th text field. */
function panelText(root: HTMLElement, index = 0): HTMLInputElement | undefined {
    return panel(root).querySelectorAll<HTMLInputElement>('input.ex-pivot-text')[index];
}

/** The open panel's `index`th list. */
function panelList(root: HTMLElement, index = 0): HTMLSelectElement | undefined {
    return panel(root).querySelectorAll<HTMLSelectElement>('.ex-pivot-select')[index];
}

/** A Custom Aggregation as a Consumer offers it (ADR-0888). */
const perDeal = { name: 'Per deal', expression: { divide: ['sum', 'count'] }, numberFormat: '0.0' } as const;
/** What "Summarize value field by" lists after the thirteen Aggregations. */
const summarizeBy = (root: HTMLElement): readonly string[] => [...defined(panelList(root), 'the first list').options].map(option => `${option.disabled ? '-' : ''}${option.text}`).slice(13);
const openSettings = (root: HTMLElement): void => {
    entryButton(root, 'values', 0).click();
    command(root, 'Value Field Settings…').click();
};
const offering = (customAggregations: unknown) => (): void => { mount({ source: local(), customAggregations: customAggregations as readonly PivotOfferedAggregation[] }); };

/** Value Field Settings…' lists after the Aggregation and Show Values As, each by its label, its choice and its options. */
function baseLists(root: HTMLElement): (readonly [string | null | undefined, string, readonly string[]])[] {
    return [...panel(root).querySelectorAll<HTMLSelectElement>('.ex-pivot-select')].slice(2)
        .map(select => [select.parentElement?.querySelector('span')?.textContent, select.value, [...select.options].map(option => option.textContent)]);
}

function press(root: HTMLElement, className: string): void {
    const button = panel(root).querySelector<HTMLButtonElement>(`.${className}`);
    if (button === null) throw new Error(`The panel has no ${className}.`);
    button.click();
}

describe('ExPivot\'s panels (ADR-0061)', () => {
    it('ADR-0061: Field Settings… opens in its menu\'s place, takes the keyboard, and OK applies its subtotals and order', async () => {
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Field Settings…').click();
        const frame = panel(root);
        expect(root.querySelector('.ex-pivot-popup[role="menu"]')).toBeNull();
        expect(frame.parentElement).toBe(entryButton(root, 'rows', 0).parentElement);
        expect(frame.getAttribute('aria-label')).toBe('Field Settings…');
        expect(frame.querySelector('.ex-pivot-panel-title')?.textContent).toBe('Region');
        const radios = frame.querySelectorAll<HTMLInputElement>('input[type="radio"]');
        expect(document.activeElement).toBe(radios[0]);
        const sorts = panelList(root);
        expect([...frame.querySelectorAll('.ex-pivot-select option')].map(option => option.textContent)).toEqual([
            'Ascending (A to Z) by label', 'Descending (Z to A) by label', 'Ascending by Sum of Amount', 'Descending by Sum of Amount',
        ]);
        radios[1]?.click();
        choose(sorts, '3');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        await settled();
        const region = view.shownLayout.rows[0];
        expect(region?.subtotals).toBe(false);
        expect(region?.sort).toEqual({ direction: 'descending', byValue: 0 });
    });

    it('ADR-0061: Cancel and Escape drop the draft and hand the keyboard back to the entry', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Field Settings…').click();
        panel(root).querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]?.click();
        press(root, 'ex-pivot-cancel');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        entryButton(root, 'rows', 0).click();
        command(root, 'Field Settings…').click();
        panel(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        await settled();
        expect(changed).toHaveLength(0);
    });

    // Safari tells the Escape that lets a conversion go after compositionend: isComposing false, and the code 229.
    it('ADR-0080: the Escape an IME lets a composition go with keeps the panel it is typed in open', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Field Settings…').click();
        for (const isComposing of [true, false]) {
            panel(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing, keyCode: 229 }));
            expect(root.querySelector('.ex-pivot-popup')).not.toBeNull();
        }
    });

    it('ADR-0061: OK with nothing changed asks nothing, and the entry pressed under a panel opens its menu in the panel\'s place', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'values', 0));
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        entryButton(root, 'values', 0).click();
        expect(root.querySelector('.ex-pivot-popup[role="dialog"]')).toBeNull();
        expect(menu(root).getAttribute('aria-label')).toBe('Options for Sum of Amount');
        await settled();
        expect(changed).toHaveLength(0);
    });

    it('ADR-0913 (PV-117): Conditional Formatting… adds, edits, moves and deletes a Value Field\'s rules, which OK applies as one change and the grid paints', async () => {
        const changed: PivotLayout[] = [];
        const { root, view, grid } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        expect(grid.options?.cellAppearance).toBeUndefined();
        const open = (): void => {
            entryButton(root, 'values', 0).click();
            command(root, 'Conditional Formatting…').click();
        };
        const rules = (): readonly (string | null)[] => [...panel(root).querySelectorAll('.ex-pivot-format-rule')].map(rule => `${rule.getAttribute('aria-pressed') === 'true' ? '> ' : ''}${rule.textContent}`);
        const button = (label: string): HTMLButtonElement => defined([...panel(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-format-command')].find(({ textContent }) => textContent === label), label);
        const list = (label: string): HTMLSelectElement => defined(panel(root).querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`) ?? undefined, label); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name
        const box = (label: string): HTMLInputElement => defined(panel(root).querySelector<HTMLInputElement>(`input[aria-label="${label}"]`) ?? undefined, label); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name

        open();
        expect(panel(root).querySelector('.ex-pivot-panel-title')?.textContent).toBe('Conditional Formatting: Sum of Amount');
        expect(panel(root).querySelector('.ex-pivot-format-rules')?.textContent).toBe('No rules yet.');
        expect(document.activeElement).toBe(button('New Rule'));
        button('New Rule').click();
        expect(rules()).toEqual(['> is greater than … (Light Red Fill with Dark Red Text)']);
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('Enter a number.');
        const operand = box('Number');
        operand.focus();
        typeInto(operand, '1,000');
        // The box being typed in stays the one it was, and holds the keyboard.
        expect(box('Number')).toBe(operand);
        expect(document.activeElement).toBe(operand);
        expect(panel(root).querySelector('.ex-pivot-refusal')).toBeNull();
        button('New Rule').click();
        const kind = list('Rule type');
        kind.focus();
        choose(kind, 'dataBar');
        expect(document.activeElement).toBe(kind);
        expect(rules()).toEqual(['> Data bar', 'is greater than 1,000 (Light Red Fill with Dark Red Text)']);
        expect(button('Move Up').disabled).toBe(true);
        button('Move Down').focus();
        button('Move Down').click();
        expect(rules()).toEqual(['is greater than 1,000 (Light Red Fill with Dark Red Text)', '> Data bar']);
        // At the end of the list the button is disabled, and the keyboard goes to the rule it moved.
        expect(document.activeElement?.textContent).toBe('Data bar');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(changed).toHaveLength(1);
        expect(view.shownLayout.values[0]?.conditionalFormats).toEqual([
            { kind: 'cell', comparison: 'greaterThan', operand: 1000, look: { fontColour: '#9C0006', fill: '#FFC7CE' } },
            { kind: 'dataBar', colour: '#638EC6', negativeColour: '#FF0000' },
        ]);
        expect(grid.options?.cellAppearance).toBeTypeOf('function');

        // Opened again and closed with OK, nothing changed; a rule deleted leaves the other, and the last one leaves none.
        open();
        press(root, 'ex-pivot-ok');
        await settled();
        expect(changed).toHaveLength(1);
        open();
        button('Delete Rule').click();
        expect(rules()).toEqual(['> Data bar']);
        button('Delete Rule').click();
        press(root, 'ex-pivot-ok');
        await settled();
        expect(changed).toHaveLength(2);
        expect(view.shownLayout.values[0]).not.toHaveProperty('conditionalFormats');
        expect(grid.options?.cellAppearance).toBeUndefined();
    });

    it('ADR-0913 (PV-117): a rule not touched keeps the digits its box does not show, and Value Field Settings… keeps the rules', async () => {
        const rule = { kind: 'cell', comparison: 'between', operand: 0.1234567890123456, operand2: 1, look: { bold: true } } as const;
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', aggregation: 'sum', conditionalFormats: [rule, { kind: 'iconSet', set: '3Arrows' }] }] }) });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Conditional Formatting…').click();
        const [between, icons] = panel(root).querySelectorAll<HTMLElement>('.ex-pivot-format-rule');
        expect(between?.textContent).toBe('is between 0.123456789012346 and 1 (Custom Format)');
        icons?.click();
        choose(defined(panel(root).querySelector<HTMLSelectElement>('select[aria-label="Icon set"]') ?? undefined, 'the icon set'), '5Arrows'); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name
        expect(panel(root).querySelectorAll('.ex-pivot-text')).toHaveLength(4);
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values[0]?.conditionalFormats?.[0]).toEqual(rule);
        expect(view.shownLayout.values[0]?.conditionalFormats?.[1]).toMatchObject({ set: '5Arrows', steps: [20, 40, 60, 80].map(value => ({ at: 'percent', value })) });
        openSettings(root);
        typeInto(panelText(root), 'Total');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values[0]).toMatchObject({ caption: 'Total', conditionalFormats: [{ kind: 'cell' }, { kind: 'iconSet' }] });
    });

    it('ADR-0914 (PV-120): Calculated Field… adds, reads back, changes and deletes a calculated field, each refusal said, and OK applies the draft as one change', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: local(), layout: byRegion, customAggregations: [perDeal], onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const opener = (): HTMLButtonElement => defined(root.querySelector<HTMLButtonElement>('.ex-pivot-calculated-button') ?? undefined, 'the button'); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name
        const rows = (): readonly string[] => [...panel(root).querySelectorAll('.ex-pivot-format-rule')].map(row => `${row.getAttribute('aria-pressed') === 'true' ? '> ' : ''}${row.textContent}`);
        const button = (label: string): HTMLButtonElement => defined([...panel(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-format-command')].find(({ textContent }) => textContent === label), label);
        const insert = (label: string): HTMLButtonElement => defined([...panel(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-calculated-insert')].find(({ textContent }) => textContent === label), label);
        const name = (): HTMLInputElement => defined(panel(root).querySelector<HTMLInputElement>('input') ?? undefined, 'the name'); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name
        const formula = (): HTMLTextAreaElement => defined(panel(root).querySelector<HTMLTextAreaElement>('textarea') ?? undefined, 'the formula'); // oxlint-disable-line ex-grid/no-stand-in-default -- absent is refused by name
        const write = (text: string): void => { formula().value = text; formula().dispatchEvent(new Event('input', { bubbles: true })); };
        const refusal = (): string | null | undefined => panel(root).querySelector('.ex-pivot-refusal')?.textContent;
        const off = (): readonly (string | null)[] => ['Add', 'Modify', 'Delete'].map(label => button(label).getAttribute('aria-disabled'));

        opener().click();
        expect(document.activeElement).toBe(name());
        expect([panel(root).querySelector('.ex-pivot-format-rules')?.textContent, formula().value, off()]).toEqual(['No calculated fields yet.', '', ['true', 'true', 'true']]);
        // A field of text has no sum, so it is not offered.
        expect([...panel(root).querySelectorAll('.ex-pivot-calculated-insert')].map(chip => chip.textContent)).toEqual(['Amount']);

        typeInto(name(), 'Half');
        insert('Amount').click();
        expect([formula().value, document.activeElement, formula().selectionStart]).toEqual(['=Amount', formula(), 7]);
        for (const [text, says] of [
            ['Amount/2', 'A formula begins with =.'], ['=VLOOKUP(Amount)', 'The function VLOOKUP cannot be used here. These can: IF, AND, OR, NOT, IFERROR, ROUND, ROUNDUP, ROUNDDOWN, INT, ABS, MIN, MAX, SUM, SQRT, POWER, LN, EXP.'],
            ['=Price/2', 'There is no field “Price”.'], ['=Amount/', 'The formula ends too soon.'], ['=(Amount', 'A parenthesis is not closed.'], ['=Half+Amount', 'The formula reads itself.'],
        ] as const) {
            write(text);
            expect(refusal()).toBeUndefined();
            button('Add').click();
            expect([text, refusal()]).toEqual([text, says]);
        }
        write('=amount/2');
        button('Add').click();
        expect([rows(), off(), refusal()]).toEqual([['> Half =Amount/2'], ['true', 'true', 'false'], undefined]);
        // What is typed and not added is taken by OK, and nothing was applied before it.
        typeInto(name(), 'Quarter');
        write('=Half/2');
        expect(changed).toHaveLength(0);
        press(root, 'ex-pivot-ok');
        await settled();
        expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, opener()]);
        expect(changed).toHaveLength(1);
        expect(view.shownLayout.calculatedFields).toEqual([{ name: 'Half', formula: '=Amount/2' }, { name: 'Quarter', formula: '=Half/2' }]);
        expect(entries(root, 'values')).toEqual(['Sum of Amount', 'Sum of Half', 'Sum of Quarter']);

        // Sum alone in Value Field Settings…, and none of the application's own.
        entryButton(root, 'values', 1).click();
        command(root, 'Value Field Settings…').click();
        expect([...defined(panelList(root), 'the first list').options].map(option => option.text)).toEqual(['Sum']);
        press(root, 'ex-pivot-ok');

        // One another reads is not deleted, the reader named; the reader goes with its Value Field; Cancel keeps both.
        const press2 = (label: string): void => { defined([...panel(root).querySelectorAll<HTMLButtonElement>('.ex-pivot-format-rule')].find(row => row.textContent.startsWith(label)), label).click(); };
        opener().click();
        press2('Half');
        button('Delete').click();
        expect(refusal()).toBe('It cannot be deleted while “Quarter” reads it.');
        press2('Quarter');
        button('Delete').click();
        expect(rows()).toEqual(['Half =Amount/2']);
        press(root, 'ex-pivot-cancel');
        await settled();
        expect(changed).toHaveLength(1);
        opener().click();
        press2('Half');
        write('=Amount*2');
        button('Modify').click();
        press2('Quarter');
        button('Delete').click();
        press(root, 'ex-pivot-ok');
        await settled();
        expect([changed.length, view.shownLayout.calculatedFields, entries(root, 'values')]).toEqual([2, [{ name: 'Half', formula: '=Amount*2' }], ['Sum of Amount', 'Sum of Half']]);
    });

    it('ADR-0914 (PV-120): without showCalculatedFields no button stands, and the layout\'s own calculated fields are still shown', async () => {
        const { root } = mount({ source: local(), showCalculatedFields: false, layout: createPivotLayout({ rows: ['Region'], values: ['Half'], calculatedFields: [{ name: 'Half', formula: '=Amount/2' }] }) });
        await settled();
        expect(root.querySelector('.ex-pivot-calculated-button')).toBeNull();
        expect([entries(root, 'values'), field(root, 'Half').querySelector('input')?.checked]).toEqual([['Sum of Half'], true]);
    });

    it('ADR-0888 (PV-103): the Custom Aggregations offered on the field stand after the thirteen, and one chosen brings its caption and its number format into the layout', async () => {
        const { root, view } = mount({ source: local(), layout: byRegion, customAggregations: [perDeal, { name: 'Another\'s', expression: 'sum', fields: ['Desk'] }] });
        await settled();
        openSettings(root);
        expect(summarizeBy(root)).toEqual(['Per deal']);
        choose(panelList(root), 'custom:Per deal');
        const [caption, format] = [...panel(root).querySelectorAll<HTMLInputElement>('.ex-pivot-text')];
        expect([caption?.value, format?.value]).toEqual(['Per deal of Amount', '0.0']);
        // Back on an Aggregation, the Value Field has the format it had.
        choose(panelList(root), 'max');
        expect([caption?.value, format?.value]).toEqual(['Max of Amount', '']);
        choose(panelList(root), 'custom:Per deal');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values).toEqual([{
            field: 'Amount', aggregation: 'sum', customAggregation: { name: 'Per deal', expression: { divide: ['sum', 'count'] } }, showValuesAs: 'noCalculation', numberFormat: '0.0',
        }]);
        openSettings(root);
        expect(panelList(root)?.value).toBe('custom:Per deal');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
    });

    it('ADR-0888 (PV-103): one the layout carries stays chosen where the list no longer offers it, and is told from another of its name', async () => {
        const layout = createPivotLayout({ rows: ['Region'], values: [{ field: 'Amount', customAggregation: { name: 'Per deal', expression: 'average' } }] });
        const { root, view, update } = mountUpdated({ source: local(), layout });
        await settled();
        openSettings(root);
        expect([summarizeBy(root), panelList(root)?.value]).toEqual([['Per deal'], 'held']);
        press(root, 'ex-pivot-cancel');
        update({ customAggregations: [perDeal] });
        openSettings(root);
        expect([summarizeBy(root), panelList(root)?.value]).toEqual([['Per deal', 'Per deal (as saved)'], 'held']);
        press(root, 'ex-pivot-ok');
        expect(view.shownLayout).toBe(layout);
    });

    it('ADR-0888, ADR-0066 (PV-104): one whose Aggregations the source does not answer is offered and never chosen, the reason said', async () => {
        const { root } = mount({ source: server(), layout: byRegion, customAggregations: [perDeal, { name: 'Range', expression: { subtract: ['max', 'min'] } }] });
        await settled();
        openSettings(root);
        expect(summarizeBy(root)).toEqual(['Per deal', '-Range']);
        expect([...panel(root).querySelectorAll('.ex-pivot-not-offered')].at(-1)?.textContent).toBe('The source does not answer Max.');
    });

    it('ADR-0888: customAggregations handed by a script are checked where they arrive', () => {
        expect(offering([perDeal, perDeal])).toThrow("Two Custom Aggregations are named 'Per deal'");
        expect(offering([{ name: 'Wrong', expression: { ratio: ['sum', 'count'] } }])).toThrow('ADR-0888');
        expect(offering([{ name: 'Wrong', expression: () => 1 }])).toThrow('ADR-0888');
        expect(offering([{ ...perDeal, fields: 'Amount' }])).toThrow('in a list');
        expect(offering([{ ...perDeal, numberFormat: '' }])).toThrow('has a number format that is empty');
    });

    it('ADR-0061: in Value Field Settings… a caption the user has not written follows the Aggregation, and OK applies them', async () => {
        const { root, view } = mount({ source: local(), layout: byRegion });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        const frame = panel(root);
        const caption = panelText(root);
        expect(document.activeElement).toBe(caption);
        expect(caption?.value).toBe('Sum of Amount');
        choose(panelList(root), 'average');
        expect(caption?.value).toBe('Average of Amount');
        expect(frame.querySelector('.ex-pivot-sample')?.textContent).toBe('Sample: -1234.5678');
        typeInto(panelText(root, 1), '#,##0.0');
        expect(frame.querySelector('.ex-pivot-sample')?.textContent).toBe('Sample: -1,234.6');
        choose(panelList(root, 1), 'percentOfGrandTotal');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values[0]).toEqual({ field: 'Amount', aggregation: 'average', showValuesAs: 'percentOfGrandTotal', numberFormat: '#,##0.0' });
        expect(document.activeElement).toBe(entryButton(root, 'values', 0));
    });

    it('ADR-0061: a caption another field holds is refused in the panel, which stays open with the draft', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        typeInto(panelText(root), 'Region');
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('PivotTable field name already exists.');
        expect(panel(root).querySelector<HTMLInputElement>('input.ex-pivot-text')?.value).toBe('Region');
        typeInto(panelText(root), 'Total');
        expect(panel(root).querySelector('.ex-pivot-refusal')).toBeNull();
        typeInto(panelText(root, 1), 'N31');
        expect(panel(root).querySelector('.ex-pivot-sample')?.textContent).toBe('This number format cannot be used.');
        await settled();
        expect(changed).toHaveLength(0);
    });

    it('ADR-0066: an Aggregation the source does not answer is offered disabled, with the reason', async () => {
        const { root } = mount({ source: server(), layout: byRegion });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        const options = [...panel(root).querySelectorAll<HTMLOptionElement>('.ex-pivot-select option')];
        expect(options.find(option => option.value === 'average')?.disabled).toBe(true);
        expect(options.find(option => option.value === 'count')?.disabled).toBe(false);
        expect([...panel(root).querySelectorAll('.ex-pivot-not-offered')].map(note => note.textContent)).toContain('The source does not answer Average.');
    });

    it('ADR-0780: Show Values As offers a Base Field and a Base Item only where the calculation takes them, and OK says them', async () => {
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        expect(baseLists(root)).toEqual([]);
        choose(panelList(root, 1), 'runningTotalIn');
        const fieldsListed = ['Base field', 'Region', ['Region', 'Desk', 'Amount']];
        expect(baseLists(root)).toEqual([fieldsListed]);
        expect(panel(root).querySelector('.ex-pivot-sample')?.textContent).toBe('Sample: -1234.5678');
        choose(panelList(root, 1), 'percentDifferenceFrom');
        await settled();
        expect(baseLists(root)).toEqual([fieldsListed, ['Base item', 'previous', ['(previous)', '(next)', 'EU', 'US']]]);
        expect(panel(root).querySelector('.ex-pivot-sample')?.textContent).toBe('Sample: 12.34%');
        choose(panelList(root, 3), 'text:US');
        // Another Base Field's Items are its own, and an Item chosen of the field before it is chosen again.
        choose(panelList(root, 2), 'Desk');
        await settled();
        expect(baseLists(root)[1]).toEqual(['Base item', 'previous', ['(previous)', '(next)', 'Credit', 'FX', 'Rates']]);
        const keyboard = panelList(root, 3);
        keyboard?.focus();
        choose(keyboard, 'text:RATES');
        expect(document.activeElement).toBe(keyboard);
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values[0]).toEqual({
            field: 'Amount', aggregation: 'sum', showValuesAs: 'percentDifferenceFrom', baseField: 'Desk', baseItem: { kind: 'text', value: 'Rates' },
        });

        // Opened again, it shows what the Value Field says; a calculation that takes neither says neither.
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        await settled();
        expect(baseLists(root).map(([, chosen]) => chosen)).toEqual(['Desk', 'text:RATES']);
        choose(panelList(root, 1), 'index');
        expect(baseLists(root)).toEqual([]);
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.values[0]).toEqual({ field: 'Amount', aggregation: 'sum', showValuesAs: 'index' });
    });

    it('ADR-0780: while the Base Field\'s Items are on their way the Item chosen stays listed, and why they cannot be listed is said under it', async () => {
        const behind = local();
        let answer: (() => void) | undefined;
        const source: PivotSource = {
            fields: behind.fields,
            features: behind.features,
            aggregate: (query, signal) => behind.aggregate(query, signal),
            details: (query, signal) => behind.details(query, signal),
            items: async (query, signal) => {
                if (query.field === 'Amount') return PivotItemPage.refused({ kind: 'unknownField', message: 'Amount is not listed here.' });
                await new Promise<void>(resolve => { answer = resolve; });
                return behind.items(query, signal);
            },
        };
        const layout = createPivotLayout({
            rows: ['Desk'], values: [{ field: 'Amount', showValuesAs: 'differenceFrom', baseField: 'Desk', baseItem: { kind: 'text', value: 'FX' } }],
        });
        const { root } = mount({ source, layout });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        await settled();
        const note = (): string | null | undefined => panel(root).querySelector('.ex-pivot-note:not(.ex-pivot-not-offered)')?.textContent;
        expect([baseLists(root)[1], note()]).toEqual([['Base item', 'text:FX', ['(previous)', '(next)', 'FX']], 'Loading…']);
        defined(answer, 'the Items asked for')();
        await settled();
        expect([baseLists(root)[1], note()]).toEqual([['Base item', 'text:FX', ['(previous)', '(next)', 'Credit', 'FX', 'Rates']], undefined]);
        choose(panelList(root, 2), 'Amount');
        await settled();
        expect(baseLists(root)[1]).toEqual(['Base item', 'previous', ['(previous)', '(next)']]);
        expect(note()).toBe('The source refused to answer: Amount is not listed here.');
        press(root, 'ex-pivot-cancel');
    });
});

/** Presses the dropdown the report's grid was told to draw at `place`, as the grid does (ADR-0911). */
function pressHeader(grid: GridStandIn, place: GridHeaderPlace): void {
    if (headerButton(grid, place) === undefined) throw new Error('The header carries no dropdown.');
    defined(grid.current.onHeaderButtonPress, 'what hears the dropdowns')({ place, box: { leftPx: 0, rightPx: 120, topPx: 24, bottomPx: 48 } });
}

function headerButton(grid: GridStandIn, place: GridHeaderPlace): GridHeaderButton | undefined {
    return defined(grid.current.headerButton, 'the dropdowns')(place);
}

function openPopup(root: HTMLElement): HTMLElement {
    const frame = root.querySelector<HTMLElement>('.ex-pivot-popup');
    if (frame === null) throw new Error('Nothing is open.');
    return frame;
}

const commandsShown = (root: HTMLElement): readonly (string | null | undefined)[] =>
    [...root.querySelectorAll('.ex-pivot-popup .ex-pivot-menu-item')].map(item => item.lastChild?.textContent);
/** The blank Header Group beside the caption, over the columns from `from` on. */
const spacer = (grid: GridStandIn, from: number) => ({ label: '', columns: grid.current.columns.slice(from).map(column => column.name), tier: 1, tierSpan: 1 });
const rowLabels = { column: 'row-labels' };
const columnLabels = { group: columnLabelsGroup };
const sortsAndFilters = ['Sort A to Z', 'Sort Z to A', 'Clear Filter', 'Label Filters…', 'Value Filters…', 'Top 10…', 'Filter…'];

describe('The dropdowns on the report\'s headers (ADR-0912)', () => {
    it('PV-112 ADR-0912: Row Labels opens the sort and filter commands under the header, with the Field List hidden, and the keyboard goes back to the grid', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }), showFieldList: false });
        await settled();
        expect(headerButton(grid, rowLabels)).toEqual({ label: 'Options for Row Labels', expanded: false, filtered: false });
        pressHeader(grid, rowLabels);
        expect(commandsShown(root)).toEqual(sortsAndFilters);
        const frame = openPopup(root);
        expect(frame.closest<HTMLElement>('.ex-pivot-header-anchor')?.getAttribute('style')).toBe('left: 0px; top: 48px;');
        expect(headerButton(grid, rowLabels)?.expanded).toBe(true);
        command(root, 'Sort Z to A').click();
        await settled();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(grid.element);
        expect((await grid.texts()).map(row => row[0])).toEqual(['Rates', 'FX', 'Credit', 'Grand Total']);
        expect(headerButton(grid, rowLabels)).toMatchObject({ sorted: 'descending', filtered: false, expanded: false });

        pressHeader(grid, rowLabels);
        command(root, 'Label Filters…').click();
        expect(panel(root).classList.contains('ex-pivot-popup-overlay')).toBe(true);
        typeInto(panelText(root), 'FX');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows[0]?.labelFilter).toEqual({ comparison: 'equals', value: 'FX' });
        expect(headerButton(grid, rowLabels)).toMatchObject({ sorted: 'descending', filtered: true });
        expect(document.activeElement).toBe(grid.element);
    });

    it('PV-112 ADR-0912: a dropdown of several fields says which one its commands are for, and another is chosen in place', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        pressHeader(grid, rowLabels);
        expect(commandsShown(root)).toEqual(['Region', 'Desk', ...sortsAndFilters]);
        expect(root.querySelector('.ex-pivot-popup .ex-pivot-menu-heading')?.textContent).toBe('Select field');
        const headings = (): readonly (string | null)[] => [...root.querySelectorAll('.ex-pivot-popup .ex-pivot-menu-heading')].map(heading => heading.textContent);
        expect(headings()).toEqual(['Select field', 'Region']);
        const frame = root.querySelector('.ex-pivot-popup');
        command(root, 'Desk').click();
        expect(root.querySelector('.ex-pivot-popup')).toBe(frame);
        expect([command(root, 'Region').getAttribute('aria-checked'), command(root, 'Desk').getAttribute('aria-checked')]).toEqual(['false', 'true']);
        expect(headings()).toEqual(['Select field', 'Desk']);
        command(root, 'Sort Z to A').click();
        await settled();
        expect(view.shownLayout.rows.map(({ sort }) => sort.direction)).toEqual(['ascending', 'descending']);
    });

    it('PV-113 ADR-0912: Column Labels stands over the label columns for the column fields, and the other forms carry one dropdown a field', async () => {
        const layout = createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'] });
        const { root, view, grid } = mount({ source: local(), layout });
        await settled();
        expect(grid.current.headerGroups).toEqual([{ id: columnLabelsGroup, label: 'Column Labels', columns: ['row-labels'], tier: 1, tierSpan: 1 }, spacer(grid, 1)]);
        pressHeader(grid, columnLabels);
        command(root, 'Sort Z to A').click();
        await settled();
        expect(grid.headers).toEqual(['Row Labels', 'Rates', 'FX', 'Credit', 'Grand Total']);

        view.update({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'], form: 'tabular' }) });
        await settled();
        expect(headerButton(grid, { column: 'row:Region' })?.label).toBe('Options for Region');
        pressHeader(grid, { column: 'row:Desk' });
        expect(commandsShown(root)).toEqual(sortsAndFilters);
        command(root, 'Sort Z to A').click();
        await settled();
        expect(view.shownLayout.rows.map(({ sort }) => sort.direction)).toEqual(['ascending', 'descending']);
    });

    it('ADR-0912: the column fields\' caption is their own in the tabular form, and with no label column stands over the first value column', async () => {
        const { view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'], form: 'tabular' }) });
        await settled();
        expect(grid.current.headerGroups?.map(group => group.label)).toEqual(['Desk', '']);
        view.update({ source: local(), layout: createPivotLayout({ columns: ['Desk'], values: ['Amount'] }) });
        await settled();
        const [first] = grid.current.columns;
        expect(grid.current.headerGroups).toEqual([{ id: columnLabelsGroup, label: 'Column Labels', columns: [first?.name], tier: 1, tierSpan: 1 }, spacer(grid, 1)]);
        expect(headerButton(grid, columnLabels)?.label).toBe('Options for Column Labels');
    });

    it('PV-114 ADR-0912: with showHeaderDropdowns off the report has no dropdown and no caption tier', async () => {
        const options = { source: local(), layout: createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'] }) };
        const { root, view, grid } = mount(options);
        await settled();
        pressHeader(grid, rowLabels);
        view.update({ ...options, showHeaderDropdowns: false });
        await settled();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect([grid.current.headerGroups, grid.current.headerButton, grid.current.onHeaderButtonPress]).toEqual([[], undefined, undefined]);
        expect(() => { view.update({ ...options, showHeaderDropdowns: 'no' as never }); }).toThrow('showHeaderDropdowns is true or false.');
    });

    it('PV-114 ADR-0912, spine rule 6: with Defer Layout Update ticked a header\'s change reaches the report at once and the pending layout with it, and nothing else of the pending layout moves', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        setDeferred(root, true);
        tick(root, 'Region');
        pressHeader(grid, rowLabels);
        command(root, 'Sort Z to A').click();
        await settled();
        expect(view.shownLayout.rows.map(({ field: name, sort }) => [name, sort.direction])).toEqual([['Desk', 'descending']]);
        setDeferred(root, false);
        await settled();
        expect(view.shownLayout.rows.map(({ field: name, sort }) => [name, sort.direction])).toEqual([['Desk', 'descending'], ['Region', 'ascending']]);
    });

    it('ADR-0912: a menu closes on Escape, on a press on the report behind it and when the report leaves its layout, and the Field List\'s menu takes its place', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        const shown = (): boolean => root.querySelector('.ex-pivot-popup') !== null;
        pressHeader(grid, rowLabels);
        openPopup(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect([shown(), document.activeElement === grid.element]).toEqual([false, true]);
        pressHeader(grid, rowLabels);
        root.querySelector<HTMLElement>('.ex-pivot-backdrop')?.click();
        expect(shown()).toBe(false);
        pressHeader(grid, rowLabels);
        view.update({ source: local(), layout: byRegion });
        await settled();
        expect(shown()).toBe(false);
        pressHeader(grid, rowLabels);
        entryButton(root, 'rows', 0).click();
        expect(root.querySelectorAll('.ex-pivot-popup')).toHaveLength(1);
        expect(root.querySelector('.ex-pivot-field-list .ex-pivot-popup')).not.toBeNull();
        expect(headerButton(grid, rowLabels)?.expanded).toBe(false);
    });
});

describe('ExPivot\'s Label Filters… (ADR-0641)', () => {
    it('ADR-0641: Label Filters… opens on equals, takes the keyboard, and OK filters the field\'s labels', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        expect(command(root, 'Clear Filter').disabled).toBe(true);
        command(root, 'Label Filters…').click();
        const frame = panel(root);
        expect(frame.getAttribute('aria-label')).toBe('Label Filters…');
        expect(frame.querySelector('.ex-pivot-panel-title')?.textContent).toBe('Label Filter (Desk)');
        const comparisons = panelList(root);
        expect(document.activeElement).toBe(comparisons);
        expect([...frame.querySelectorAll('.ex-pivot-select option')].map(option => option.textContent)).toEqual([
            'equals', 'does not equal', 'begins with', 'does not begin with', 'ends with', 'does not end with', 'contains', 'does not contain',
            'is greater than', 'is greater than or equal to', 'is less than', 'is less than or equal to', 'is between', 'is not between',
        ]);
        expect(frame.querySelectorAll('.ex-pivot-label-filter-hints div')).toHaveLength(2);
        choose(comparisons, '6');
        typeInto(panelText(root), 'r');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        await settled();
        expect(view.shownLayout.rows[0]?.labelFilter).toEqual({ comparison: 'contains', value: 'r' });
        expect(await grid.texts()).toEqual([['Credit', '20'], ['Rates', '15'], ['Grand Total', '35']]);
        expect(field(root, 'Desk').querySelector('.ex-pivot-filtered-mark')).not.toBeNull();
    });

    it('ADR-0641: between shows a second operand and no wildcard hints, and the panel opens again on the filter it set', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Label Filters…').click();
        choose(panelList(root), '12');
        expect(panel(root).querySelectorAll('.ex-pivot-label-filter-operands input')).toHaveLength(2);
        expect(panel(root).querySelectorAll('.ex-pivot-label-filter-hints div')).toHaveLength(0);
        typeInto(panelText(root, 0), 'D');
        typeInto(panelText(root, 1), 'r');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows[0]?.labelFilter).toEqual({ comparison: 'between', value: 'D', value2: 'r' });
        expect((await grid.texts()).map(row => row[0])).toEqual(['FX', 'Grand Total']);
        entryButton(root, 'rows', 0).click();
        command(root, 'Label Filters…').click();
        expect(panelList(root)?.value).toBe('12');
        expect(panelText(root, 0)?.value).toBe('D');
        expect(panelText(root, 1)?.value).toBe('r');
    });

    it('ADR-0641: Clear Filter takes a Label Filter away, and takes unticked Items away', async () => {
        const filtered = setLabelFilter(createPivotLayout({ rows: ['Desk'], values: ['Amount'] }), 'Desk', { comparison: 'equals', value: 'FX' });
        const { root, view, grid } = mount({ source: local(), layout: filtered });
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['FX', 'Grand Total']);
        entryButton(root, 'rows', 0).click();
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.labelFilter).toBeUndefined();
        expect((await grid.texts()).map(row => row[0])).toEqual(['Credit', 'FX', 'Rates', 'Grand Total']);
        expect(field(root, 'Desk').querySelector('.ex-pivot-filtered-mark')).toBeNull();

        entryButton(root, 'rows', 0).click();
        command(root, 'Filter…').click();
        await settled();
        tickItem(root, 'FX');
        press(root, 'ex-pivot-ok');
        await settled();
        entryButton(root, 'rows', 0).click();
        expect(command(root, 'Clear Filter').disabled).toBe(false);
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.hiddenItems).toEqual([]);
    });
});

interface Person {
    readonly name: string;
    readonly age: number | null;
    readonly joined: string | null;
}

const people: readonly Person[] = [
    { name: 'Ada', age: 18, joined: '2025-11-03' },
    { name: 'Ben', age: 25, joined: '2026-01-15' },
    { name: 'Cy', age: 31, joined: '2026-01-20' },
    { name: 'Dee', age: 60, joined: '2026-02-01' },
    { name: 'Eli', age: null, joined: null },
];

/** A source of people, whose ages and dates are grouped; one that groups no field where `groups` says so, and whose
 * answers wait until the test lets them through where `held` takes them. */
function peopleSource({ groups = true, held }: { readonly groups?: boolean; readonly held?: (() => void)[] } = {}): PivotSource {
    const behind = new RecordPivotSource(people, [
        pivotRecordField<Person>({ name: 'Name', type: 'text', value: person => person.name }),
        pivotRecordField<Person>({ name: 'Age', type: 'number', value: person => person.age }),
        pivotRecordField<Person>({ name: 'Joined', type: 'date', value: person => (person.joined === null ? null : Temporal.PlainDate.from(person.joined)) }),
    ]);
    const features = new PivotSourceFeatures(behind.features.aggregations, false, false, false, true, groups);
    return new FetchingPivotSource(behind.fields, features, {
        aggregate: async (query, signal) => {
            // The question a report asks places its fields; the one Group… starts from has the values' extremes alone, or two groups of a field.
            if (held !== undefined && query.values.some(value => value.parts.includes('extremes'))) await new Promise<void>(resolve => { held.push(resolve); });
            return behind.aggregate(query, signal);
        },
        details: (query, signal) => behind.details(query, signal),
        items: (query, signal) => behind.items(query, signal),
    });
}

function tickUnit(root: HTMLElement, name: string): void {
    const row = [...panel(root).querySelectorAll('.ex-pivot-group-units label')].find(label => label.textContent === name);
    const box = row?.querySelector('input');
    if (box === null || box === undefined) throw new Error(`Group… offers no '${name}'.`);
    box.click();
}

async function openGroup(root: HTMLElement, at: string, index = 0): Promise<void> {
    entryButton(root, at, index).click();
    command(root, 'Group…').click();
    await settled();
}

describe('ExPivot\'s Group… and Ungroup (ADR-0783)', () => {
    const byAge = createPivotLayout({ rows: ['Age'], values: [{ field: 'Name', aggregation: 'count' }] });
    const byJoined = createPivotLayout({ rows: ['Joined'], values: [{ field: 'Name', aggregation: 'count' }] });

    it('PV-72: Group… opens on the smallest and the largest number and a width of a power of ten, and OK puts the field in ranges', async () => {
        const { root, view, grid } = mount({ source: peopleSource(), layout: byAge });
        await settled();
        await openGroup(root, 'rows');
        const frame = panel(root);
        expect(frame.getAttribute('aria-label')).toBe('Group…');
        expect(frame.querySelector('.ex-pivot-panel-title')?.textContent).toBe('Grouping (Age)');
        expect([...frame.querySelectorAll('.ex-pivot-row span')].map(label => label.textContent)).toEqual(['Starting at', 'Ending at', 'By']);
        expect([0, 1, 2].map(i => panelText(root, i)?.value)).toEqual(['18', '60', '10']);
        expect(document.activeElement).toBe(panelText(root, 0));
        typeInto(panelText(root, 0), '0');
        typeInto(panelText(root, 1), '');
        typeInto(panelText(root, 2), '20');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        await settled();
        expect(view.shownLayout.groups).toEqual([{ kind: 'range', name: 'Age', field: 'Age', width: 20, start: 0 }]);
        expect(await grid.texts()).toEqual([['0-19', '1'], ['20-39', '2'], ['60-79', '1'], ['(blank)', '1'], ['Grand Total', '5']]);
    });

    it('PV-72: a box that holds no number, a width that is not above 0 and an end before the start are said in the panel, and nothing is grouped', async () => {
        const { root, view } = mount({ source: peopleSource(), layout: byAge });
        await settled();
        await openGroup(root, 'rows');
        const said = (): string | undefined => panel(root).querySelector('.ex-pivot-refusal')?.textContent;
        typeInto(panelText(root, 0), 'ten');
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('Enter a number.');
        typeInto(panelText(root, 0), '80');
        expect(said()).toBeUndefined();
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('The end is before the start.');
        typeInto(panelText(root, 0), '0');
        typeInto(panelText(root, 2), '0');
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('Enter a number above 0.');
        typeInto(panelText(root, 1), '9e15');
        typeInto(panelText(root, 2), '0.1');
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('Numbers this large are not told apart in ranges this narrow.');
        expect(view.shownLayout).toEqual(byAge);
    });

    it('PV-72: OK pressed before the smallest and the largest value are known groups once they are, and a box typed in keeps what was typed', async () => {
        const held: (() => void)[] = [];
        const { root, view } = mount({ source: peopleSource({ held }), layout: byAge });
        await settled();
        await openGroup(root, 'rows');
        expect(panel(root).querySelector('.ex-pivot-note')?.textContent).toBe('Loading…');
        typeInto(panelText(root, 0), '10');
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')).toBeNull();
        elementAt(held, 0)();
        await settled();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(view.shownLayout.groups).toEqual([{ kind: 'range', name: 'Age', field: 'Age', width: 10, start: 10, end: 60 }]);
    });

    it('PV-72: dates open on Months from the first day to the last, a larger unit is a field before it, and Group… opens again on what it set', async () => {
        const { root, view, grid } = mount({ source: peopleSource(), layout: byJoined });
        await settled();
        await openGroup(root, 'rows');
        const boxes = [...panel(root).querySelectorAll<HTMLInputElement>('.ex-pivot-row input')];
        expect(boxes.map(box => [box.type, box.value, box.disabled])).toEqual([['date', '2025-11-03', false], ['date', '2026-02-01', false], ['text', '1', true]]);
        const units = [...panel(root).querySelectorAll<HTMLLabelElement>('.ex-pivot-group-units label')];
        expect(units.map(unit => unit.textContent)).toEqual(['Seconds', 'Minutes', 'Hours', 'Days', 'Months', 'Quarters', 'Years']);
        expect(units.filter(unit => unit.querySelector('input')?.checked === true).map(unit => unit.textContent)).toEqual(['Months']);
        tickUnit(root, 'Years');
        typeInto(boxes[0], '');
        typeInto(boxes[1], '');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.groups).toEqual([
            { kind: 'date', name: 'Years (Joined)', field: 'Joined', unit: 'year' }, { kind: 'date', name: 'Joined', field: 'Joined', unit: 'month' },
        ]);
        expect((await grid.texts()).map(row => row[0])).toEqual(['2025', 'Nov', '2026', 'Jan', 'Feb', '(blank)', '(blank)', 'Grand Total']);
        // The Field List has the field Group… made beside the source's.
        expect(field(root, 'Years (Joined)').querySelector('input')?.checked).toBe(true);

        await openGroup(root, 'rows', 0);
        expect(panel(root).querySelector('.ex-pivot-panel-title')?.textContent).toBe('Grouping (Joined)');
        expect([...panel(root).querySelectorAll<HTMLInputElement>('.ex-pivot-row input')].map(box => box.value)).toEqual(['', '', '1']);
        // Years, whose entry the panel stands under, no longer chosen: the keyboard goes to the field it was made of.
        tickUnit(root, 'Years');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows.map(placement => placement.field)).toEqual(['Joined']);
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
    });

    it('PV-72: a number of days is taken for Days alone, and no unit chosen is said', async () => {
        const { root, view, grid } = mount({ source: peopleSource(), layout: byJoined, locale: 'en-US' });
        await settled();
        await openGroup(root, 'rows');
        const said = (): string | undefined => panel(root).querySelector('.ex-pivot-refusal')?.textContent;
        tickUnit(root, 'Months');
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('Choose at least one unit.');
        tickUnit(root, 'Days');
        const [start, end, days] = [...panel(root).querySelectorAll<HTMLInputElement>('.ex-pivot-row input')];
        expect(days?.disabled).toBe(false);
        typeInto(days, '1.5');
        press(root, 'ex-pivot-ok');
        expect(said()).toBe('Enter a whole number of days, from 1 to 32,767.');
        typeInto(days, '7');
        typeInto(start, '');
        typeInto(end, '');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.groups).toEqual([{ kind: 'date', name: 'Joined', field: 'Joined', unit: 'day', days: 7 }]);
        expect((await grid.texts()).map(row => row[0])).toEqual([
            '11/3/2025 - 11/9/2025', '1/12/2026 - 1/18/2026', '1/19/2026 - 1/25/2026', '1/26/2026 - 2/1/2026', '(blank)', 'Grand Total',
        ]);
    });

    it('PV-72: Ungroup takes the groups away, and is disabled where there are none; text and Booleans have neither command', async () => {
        const grouped = setGrouping(byJoined, 'Joined', { kind: 'date', units: ['year', 'month'] }, peopleSource().fields);
        const { root, view } = mount({ source: peopleSource(), layout: grouped });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Ungroup').click();
        await settled();
        expect(view.shownLayout).toEqual(byJoined);
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        entryButton(root, 'rows', 0).click();
        expect(command(root, 'Ungroup').disabled).toBe(true);

        const byName = mount({ source: peopleSource(), layout: createPivotLayout({ rows: ['Name'], values: ['Age'] }) });
        await settled();
        entryButton(byName.root, 'rows', 0).click();
        expect(() => command(byName.root, 'Group…')).toThrow('no command');
    });

    it('PV-73: Group… is disabled over a source that groups no field, and a layout that asks for groups is refused, saying so', async () => {
        const bare = mount({ source: peopleSource({ groups: false }), layout: byAge });
        await settled();
        entryButton(bare.root, 'rows', 0).click();
        expect(command(bare.root, 'Group…').disabled).toBe(true);

        const asking = mount({ source: peopleSource({ groups: false }), layout: setGrouping(byAge, 'Age', { kind: 'range', width: 10 }, peopleSource().fields) });
        await settled();
        expect(asking.root.querySelector('.ex-pivot-refusal-notice')?.textContent).toContain('The source groups no field');
    });

    it('PV-72: the report\'s Context Menu groups and ungroups the row field a label is of, in the pane', async () => {
        const { root, view, grid } = mount({ source: peopleSource(), layout: byAge, showFieldList: false });
        await settled();
        expect((await contextMenu(grid, 0, 1)).map(each => each.id)).not.toContain('group');
        const menu0 = await contextMenu(grid, 0, 0);
        expect(menu0.map(each => [each.id, each.enabled]).filter(([id]) => id === 'group' || id === 'ungroup')).toEqual([['group', true], ['ungroup', false]]);
        run(menu0, 'group');
        await settled();
        // The panel stands in the Field List, which it shows.
        expect(panel(root).querySelector('.ex-pivot-panel-title')?.textContent).toBe('Grouping (Age)');
        press(root, 'ex-pivot-ok');
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['18-27', '28-37', '58-60', '(blank)', 'Grand Total']);
        run(await contextMenu(grid, 0, 0), 'ungroup');
        await settled();
        expect(view.shownLayout).toEqual(byAge);
    });

    it('PV-71: Show Details names a range as the report labels it, and holds the records in it', async () => {
        const heard: PivotShowDetailsEvent[] = [];
        const layout = setGrouping(byAge, 'Age', { kind: 'range', width: 20 }, peopleSource().fields);
        const { grid } = mount({ source: peopleSource(), layout, onShowDetails: event => heard.push(event) });
        await settled();
        await doubleClick(grid, 1, 1);
        const event = defined(heard[0], 'the records heard');
        expect([event.title, event.rowItems]).toEqual(['Details: 20-39', [{ field: 'Age', item: '20-39' }]]);
        expect((await event.records(0, 10)).records.map(record => record.values[0])).toEqual(['Ben', 'Cy']);
    });

    it('PV-71: Filter… lists the groups once a field is in them, never the Items it had', async () => {
        const { root } = mount({ source: peopleSource(), layout: byAge });
        await settled();
        const listed = async (): Promise<readonly string[]> => {
            entryButton(root, 'rows', 0).click();
            command(root, 'Filter…').click();
            await settled();
            const items = [...panel(root).querySelectorAll('.ex-pivot-item')].map(item => item.textContent).slice(1);
            press(root, 'ex-pivot-cancel');
            return items;
        };
        expect(await listed()).toEqual(['18', '25', '31', '60', '(blank)']);
        await openGroup(root, 'rows');
        typeInto(panelText(root, 0), '');
        typeInto(panelText(root, 1), '');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(await listed()).toEqual(['10-19', '20-29', '30-39', '60-69', '(blank)']);
    });
});

describe('ExPivot\'s Value Filters… and Top 10… (ADR-0641)', () => {
    it('ADR-0641: Value Filters… opens on the first Value Field, which takes the keyboard, and OK keeps the Items whose figure passes', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Value Filters…').click();
        const frame = panel(root);
        expect(frame.getAttribute('aria-label')).toBe('Value Filters…');
        expect(frame.querySelector('.ex-pivot-panel-title')?.textContent).toBe('Value Filter (Desk)');
        expect(document.activeElement).toBe(panelList(root, 0));
        expect(optionTexts(panelList(root, 0))).toEqual(['Sum of Amount']);
        expect(optionTexts(panelList(root, 1))).toEqual([
            'equals', 'does not equal', 'is greater than', 'is greater than or equal to', 'is less than', 'is less than or equal to', 'is between', 'is not between',
        ]);
        choose(panelList(root, 1), '2');
        typeInto(panelText(root), 'ten');
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('Enter a number.');
        typeInto(panelText(root), '10');
        expect(panel(root).querySelector('.ex-pivot-refusal')).toBeNull();
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        await settled();
        expect(view.shownLayout.rows[0]?.valueFilter).toEqual({ value: 0, comparison: 'greaterThan', operand: 10 });
        expect(await grid.texts()).toEqual([['Credit', '20'], ['Rates', '15'], ['Grand Total', '35']]);
        expect(field(root, 'Desk').querySelector('.ex-pivot-filtered-mark')).not.toBeNull();
    });

    it('ADR-0641: between takes a second operand, and Value Filters… opens again on the filter it set', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Value Filters…').click();
        choose(panelList(root, 1), '6');
        expect(panel(root).querySelectorAll('.ex-pivot-label-filter-operands input')).toHaveLength(2);
        typeInto(panelText(root, 0), '5');
        typeInto(panelText(root, 1), '15.5');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows[0]?.valueFilter).toEqual({ value: 0, comparison: 'between', operand: 5, operand2: 15.5 });
        expect((await grid.texts()).map(row => row[0])).toEqual(['FX', 'Rates', 'Grand Total']);
        entryButton(root, 'rows', 0).click();
        command(root, 'Value Filters…').click();
        expect(panelList(root, 1)?.value).toBe('6');
        expect(panelText(root, 0)?.value).toBe('5');
        expect(panelText(root, 1)?.value).toBe('15.5');
    });

    it('ADR-0641: Top 10… opens on the top 10 Items, refuses a count it cannot keep, and keeps the top or bottom Items', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Top 10…').click();
        expect(panel(root).querySelector('.ex-pivot-panel-title')?.textContent).toBe('Top 10 Filter (Desk)');
        // Show [Top] [10] [Items] by [Sum of Amount], as Excel's dialog.
        const [ends, bases, values] = [panelList(root, 0), panelList(root, 1), panelList(root, 2)];
        expect(document.activeElement).toBe(ends);
        expect(optionTexts(ends)).toEqual(['Top', 'Bottom']);
        expect(optionTexts(bases)).toEqual(['Items', 'Percent', 'Sum']);
        expect(optionTexts(values)).toEqual(['Sum of Amount']);
        expect(panelText(root)?.value).toBe('10');
        typeInto(panelText(root), '1.5');
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('Top 10 keeps a whole number of items, from 1.');
        choose(bases, '1');
        typeInto(panelText(root), '101');
        press(root, 'ex-pivot-ok');
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('Top 10 keeps a percentage above 0 and at most 100.');
        choose(bases, '0');
        choose(ends, '1');
        typeInto(panelText(root), '1');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows[0]?.valueFilter).toEqual({ value: 0, comparison: 'bottom', operand: 1, basis: 'items' });
        expect(await grid.texts()).toEqual([['FX', '7'], ['Grand Total', '7']]);
    });

    it('ADR-0641: Clear Filter takes a Value Filter away; with no Value Field, Value Filters… and Top 10… cannot be chosen', async () => {
        const filtered = setValueFilter(createPivotLayout({ rows: ['Desk'], values: ['Amount'] }), 'Desk', { value: 0, comparison: 'top', operand: 1, basis: 'items' });
        const { root, view, grid } = mount({ source: local(), layout: filtered });
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['Credit', 'Grand Total']);
        entryButton(root, 'rows', 0).click();
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.valueFilter).toBeUndefined();
        expect((await grid.texts()).map(row => row[0])).toEqual(['Credit', 'FX', 'Rates', 'Grand Total']);

        const bare = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'] }) });
        await settled();
        entryButton(bare.root, 'rows', 0).click();
        expect(command(bare.root, 'Value Filters…').disabled).toBe(true);
        expect(command(bare.root, 'Top 10…').disabled).toBe(true);
    });

    it('ADR-0641: an operand is read in the pivot\'s locale, its group separator allowed and nothing else', () => {
        expect(operandNumber('1,234.5', 'en-US')).toBe(1234.5);
        expect(operandNumber('-7', 'en-US')).toBe(-7);
        expect(operandNumber('1.234,5', 'de-DE')).toBe(1234.5);
        expect(operandNumber('1,5', 'de-DE')).toBe(1.5);
        expect(operandNumber('1 234,5', 'fr-FR')).toBe(1234.5);
        expect(operandNumber('1.2.3', 'en-US')).toBeUndefined();
        expect(operandNumber('', 'en-US')).toBeUndefined();
        expect(operandNumber('12abc', 'en-US')).toBeUndefined();
    });
});

/** A list's options, by their words. */
function optionTexts(select: HTMLSelectElement | undefined): readonly (string | null)[] {
    if (select === undefined) throw new Error('The panel has no such list.');
    return [...select.options].map(option => option.textContent);
}

/** The open Filter…'s Items, each with whether it is ticked, (Select All), which can also stand for some of them, first when listed. */
function filterItems(root: HTMLElement): readonly string[] {
    return [...panel(root).querySelectorAll<HTMLLabelElement>('.ex-pivot-item')].map(row => {
        const box = row.querySelector('input');
        return `${box?.indeterminate === true ? '◪' : box?.checked === true ? '☑' : '☐'} ${row.textContent}`;
    });
}

function tickItem(root: HTMLElement, label: string): void {
    const row = [...panel(root).querySelectorAll<HTMLLabelElement>('.ex-pivot-item')].find(item => item.textContent === label);
    const box = row?.querySelector('input');
    if (box === undefined || box === null) throw new Error(`Filter… lists no '${label}'.`);
    box.checked = !box.checked;
    box.dispatchEvent(new Event('change', { bubbles: true }));
}

function search(root: HTMLElement): HTMLInputElement {
    const box = panel(root).querySelector<HTMLInputElement>('input.ex-pivot-search');
    if (box === null) throw new Error('Filter… has no search.');
    return box;
}

/** A source of `count` codes, which records each search of its Items. */
class ManyCodes implements PivotSource {
    readonly #behind: RecordPivotSource<{ readonly code: string; readonly amount: number }>;
    readonly searches: string[] = [];

    constructor(count: number) {
        const records = Array.from({ length: count }, (_, i) => ({ code: `C${String(i).padStart(5, '0')}`, amount: i }));
        this.#behind = new RecordPivotSource(records, [
            pivotRecordField<{ readonly code: string }>({ name: 'Code', type: 'text', value: record => record.code }),
            pivotRecordField<{ readonly amount: number }>({ name: 'Amount', type: 'number', value: record => record.amount }),
        ]);
    }

    get fields(): PivotSource['fields'] {
        return this.#behind.fields;
    }

    get features(): PivotSource['features'] {
        return this.#behind.features;
    }

    aggregate(...args: Parameters<PivotSource['aggregate']>): ReturnType<PivotSource['aggregate']> {
        return this.#behind.aggregate(...args);
    }

    details(...args: Parameters<PivotSource['details']>): ReturnType<PivotSource['details']> {
        return this.#behind.details(...args);
    }

    items(...args: Parameters<PivotSource['items']>): ReturnType<PivotSource['items']> {
        const [query] = args;
        if (query.search !== undefined) this.searches.push(query.search);
        return this.#behind.items(...args);
    }
}

describe('ExPivot\'s Filter… (ADR-0061, ADR-0066)', () => {
    it('ADR-0061: Filter… lists the field\'s Items in its order, each ticked while shown, and OK hides those unticked', async () => {
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 1).click();
        command(root, 'Filter…').click();
        expect(panel(root).getAttribute('aria-label')).toBe('Filter Desk');
        expect(document.activeElement).toBe(search(root));
        await settled();
        expect(filterItems(root)).toEqual(['☑ (Select All)', '☑ Credit', '☑ FX', '☑ Rates']);
        tickItem(root, 'FX');
        expect(filterItems(root)).toEqual(['◪ (Select All)', '☑ Credit', '☐ FX', '☑ Rates']);
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 1));
        await settled();
        expect(view.shownLayout.rows[1]?.hiddenItems).toEqual([{ kind: 'text', value: 'FX' }]);
        entryButton(root, 'rows', 1).click();
        command(root, 'Filter…').click();
        await settled();
        expect(filterItems(root)).toEqual(['◪ (Select All)', '☑ Credit', '☐ FX', '☑ Rates']);
    });

    it('ADR-0060: unticking every Item is refused in the panel, and (Select All) ticks again only the Items the search lists', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Filter…').click();
        await settled();
        tickItem(root, '(Select All)');
        expect(filterItems(root)).toEqual(['☐ (Select All)', '☐ Credit', '☐ FX', '☐ Rates']);
        expect(panel(root).querySelector('.ex-pivot-refusal')?.textContent).toBe('Select at least one item.');
        expect(panel(root).querySelector<HTMLButtonElement>('.ex-pivot-ok')?.disabled).toBe(true);
        typeInto(search(root), 'r');
        expect(filterItems(root)).toEqual(['☐ (Select All)', '☐ Credit', '☐ Rates']);
        tickItem(root, '(Select All)');
        expect(panel(root).querySelector('.ex-pivot-refusal')).toBeNull();
        typeInto(search(root), '');
        expect(filterItems(root)).toEqual(['◪ (Select All)', '☑ Credit', '☐ FX', '☑ Rates']);
        typeInto(search(root), 'zz');
        expect(panel(root).querySelector('.ex-pivot-note')?.textContent).toBe('No items match.');
        press(root, 'ex-pivot-cancel');
        await settled();
        expect(changed).toHaveLength(0);
    });

    it('ADR-0066: a field in Filters alone is listed under a report of its own, and the report still says how to start', async () => {
        const { root, view, grid } = mount({ source: local(), layout: createPivotLayout({ filters: ['Region'] }) });
        await settled();
        expect(grid.mounts).toBe(0);
        entryButton(root, 'filters', 0).click();
        command(root, 'Filter…').click();
        await settled();
        expect(filterItems(root)).toEqual(['☑ (Select All)', '☑ EU', '☑ US']);
        tickItem(root, 'US');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.filters[0]?.hiddenItems).toEqual([{ kind: 'text', value: 'US' }]);
        expect(root.querySelector('.ex-pivot-empty')?.textContent).toBe('To build a report, choose fields from the PivotTable Fields list.');
    });

    it('ADR-0066: Items the source cannot list are said why, never listed empty, and asked again when Filter… opens again', async () => {
        const behind = local();
        let refusals = 1;
        const refusing: PivotSource = {
            fields: behind.fields,
            features: behind.features,
            aggregate: (query, signal) => behind.aggregate(query, signal),
            details: (query, signal) => behind.details(query, signal),
            items: (query, signal) => refusals-- > 0
                ? Promise.resolve(PivotItemPage.refused({ kind: 'unknownField', message: 'Desk is not listed here.' }))
                : behind.items(query, signal),
        };
        const { root } = mount({ source: refusing, layout: createPivotLayout({ rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Filter…').click();
        await settled();
        expect(panel(root).querySelector('.ex-pivot-unavailable')?.textContent).toBe('The source refused to answer: Desk is not listed here.');
        expect(filterItems(root)).toEqual([]);
        expect(panel(root).querySelector<HTMLButtonElement>('.ex-pivot-ok')?.disabled).toBe(true);
        press(root, 'ex-pivot-cancel');
        entryButton(root, 'rows', 0).click();
        command(root, 'Filter…').click();
        await settled();
        expect(filterItems(root)).toEqual(['☑ (Select All)', '☑ Credit', '☑ FX', '☑ Rates']);
    });

    // Drawing 10,001 Items in jsdom takes about 3.5 s on its own, past Vitest's 5 s default on a loaded runner:
    // the longer budget is CPU time for the DOM, not a wait for anything to happen.
    it('ADR-0061: past the Items Filter… holds, the list says so, and a search is the source\'s to answer', async () => {
        const source = new ManyCodes(10_001);
        const { root } = mount({ source, layout: createPivotLayout({ rows: ['Code'], values: ['Amount'] }) });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Filter…').click();
        await settled();
        expect(filterItems(root)).toHaveLength(10_001);
        expect(panel(root).querySelector('.ex-pivot-note')?.textContent).toBe('More than 10,000 items. Search to narrow the list.');
        typeInto(search(root), 'C1000');
        expect(panel(root).querySelector('.ex-pivot-loading')?.textContent).toBe('Loading…');
        await settled();
        expect(source.searches).toEqual(['C1000']);
        expect(filterItems(root)).toEqual(['☑ (Select All)', '☑ C10000']);
        typeInto(search(root), '');
        // The Item with the keyboard keeps it as the list under the note is drawn again.
        const box = panel(root).querySelectorAll<HTMLInputElement>('.ex-pivot-item input')[3];
        box?.focus();
        tickItem(root, 'C00002');
        expect(document.activeElement).toBe(box);
        tickItem(root, 'C00002');
        typeInto(search(root), 'C1000');
        await settled();
        tickItem(root, 'C10000');
        expect(panel(root).querySelector<HTMLButtonElement>('.ex-pivot-ok')?.disabled).toBe(false);
    }, 30_000);
});

function bandButton(root: HTMLElement, caption: string): HTMLButtonElement {
    const filter = [...root.querySelectorAll('.ex-pivot-filters .ex-pivot-filter')].find(f => f.querySelector('.ex-pivot-filter-caption')?.textContent === caption);
    const button = filter?.querySelector<HTMLButtonElement>('.ex-pivot-filter-button');
    if (button === undefined || button === null) throw new Error(`The band has no report filter '${caption}'.`);
    return button;
}

function deferBox(root: HTMLElement): HTMLInputElement {
    const box = root.querySelector<HTMLInputElement>('.ex-pivot-defer input[type=checkbox]');
    if (box === null) throw new Error('The Field List has no Defer Layout Update.');
    return box;
}

function updateButton(root: HTMLElement): HTMLButtonElement {
    const button = root.querySelector<HTMLButtonElement>('.ex-pivot-defer .ex-pivot-update');
    if (button === null) throw new Error('The Field List has no Update.');
    return button;
}

function setDeferred(root: HTMLElement, deferred: boolean): void {
    const box = deferBox(root);
    box.checked = deferred;
    box.dispatchEvent(new Event('change', { bubbles: true }));
}

const rowFields = (layout: PivotLayout | undefined): readonly string[] => defined(layout, 'a layout').rows.map(placement => placement.field);

describe('ExPivot\'s Defer Layout Update (ADR-0061)', () => {
    it('ADR-0061: while it is ticked the pane\'s changes wait, and Update applies them in one change', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        expect(deferBox(root).checked).toBe(false);
        expect(updateButton(root).disabled).toBe(true);
        expect(deferBox(root).nextElementSibling?.textContent).toBe('Defer Layout Update');
        expect(updateButton(root).textContent).toBe('Update');
        setDeferred(root, true);
        expect(updateButton(root).disabled).toBe(true);
        tick(root, 'Desk');
        await settled();
        // The pane shows the pending layout; the report and the Consumer are left alone.
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region', 'Desk']);
        expect(rowFields(view.shownLayout)).toEqual(['Region']);
        expect(changed).toHaveLength(0);
        expect(updateButton(root).disabled).toBe(false);
        updateButton(root).click();
        await settled();
        expect(rowFields(view.shownLayout)).toEqual(['Region', 'Desk']);
        expect(changed.map(rowFields)).toEqual([['Region', 'Desk']]);
        // Still ticked, with nothing left to apply.
        expect(deferBox(root).checked).toBe(true);
        expect(updateButton(root).disabled).toBe(true);
    });

    it('ADR-0061: unticking it applies the pending layout, as Excel does', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        setDeferred(root, true);
        tick(root, 'Desk');
        await settled();
        expect(changed).toHaveLength(0);
        setDeferred(root, false);
        await settled();
        expect(rowFields(view.shownLayout)).toEqual(['Region', 'Desk']);
        expect(changed).toHaveLength(1);
        expect(updateButton(root).disabled).toBe(true);
    });

    it('ADR-0061: a gesture on the report applies at once and reaches the pending layout, so Update does not take it back', async () => {
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        setDeferred(root, true);
        // The pending layout sorts Desk Z to A, which the report does not show yet.
        entryButton(root, 'rows', 1).click();
        command(root, 'Sort Z to A').click();
        await settled();
        expect(changed).toHaveLength(0);
        // EU collapsed by its button: the report shows it at once.
        (await grid.paint(0, 0)).button().click();
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'FX', 'Rates', 'Grand Total']);
        expect(changed).toHaveLength(1);
        updateButton(root).click();
        await settled();
        // Desk sorted Z to A under the US, and EU still collapsed.
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'Rates', 'FX', 'Grand Total']);
        expect(changed).toHaveLength(2);
    });

    it('ADR-0061: a gesture on the report made with nothing pending leaves nothing for Update to apply', async () => {
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        setDeferred(root, true);
        (await grid.paint(0, 0)).button().click();
        await settled();
        expect(changed).toHaveLength(1);
        expect(updateButton(root).disabled).toBe(true);
        setDeferred(root, false);
        await settled();
        expect(changed).toHaveLength(1);
    });

    it('ADR-0370 section 3: an Update the source refuses names the fields the pane moved while it was deferred', async () => {
        const refused: (readonly string[])[] = [];
        const { root } = mount({ source: server(), layout: createPivotLayout({ values: ['Amount'] }), maxLeaves: 1, onRefused: event => refused.push(event.fields) });
        await settled();
        setDeferred(root, true);
        drag(field(root, 'Region'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        await settled();
        expect(refused).toEqual([]);
        updateButton(root).click();
        await settled();
        expect(refused).toEqual([['Region']]);
        // The pending layout is the user's work in the pane, and stays, with the moves it names.
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region']);
        expect(updateButton(root).disabled).toBe(false);
        setDeferred(root, false);
        await settled();
        expect(refused).toEqual([['Region'], ['Region']]);
    });

    it('ADR-0061: a gesture on the report while Update is asked for leaves nothing for Update to apply once both are shown', async () => {
        const source = new HeldSource();
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source, layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        source.held.shift()?.();
        await settled();
        setDeferred(root, true);
        tick(root, 'Desk');
        updateButton(root).click();
        await settled();
        expect(source.held).toHaveLength(1);
        // The Layout menu's choice, made while Update's question for Desk is out.
        layoutButton(root).click();
        command(root, 'Show in Tabular Form').click();
        for (let round = 0; round < 5; round++) {
            for (const release of source.held.splice(0).toReversed()) release();
            await settled();
        }
        expect(grid.headers).toEqual(['Region', 'Desk', 'Sum of Amount']);
        expect(changed).toHaveLength(1);
        expect(updateButton(root).disabled).toBe(true);
        setDeferred(root, false);
        await settled();
        expect(changed).toHaveLength(1);
    });

    it('ADR-0370 section 3: a move Update has shown is not named again when a later Update is refused', async () => {
        const source = new HeldSource();
        const refused: (readonly string[])[] = [];
        const { root } = mount({ source, layout: createPivotLayout({ values: ['Amount'] }), maxLeaves: 3, onRefused: event => refused.push(event.fields) });
        await settled();
        source.held.shift()?.();
        await settled();
        setDeferred(root, true);
        drag(field(root, 'Region'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        updateButton(root).click();
        await settled();
        // Desk to Columns while Update's question for Region is out.
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'columns'), 'dragenter');
        drag(area(root, 'columns'), 'drop');
        for (const release of source.held.splice(0)) release();
        await settled();
        expect(refused).toEqual([]);
        updateButton(root).click();
        for (let round = 0; round < 5; round++) {
            for (const release of source.held.splice(0)) release();
            await settled();
        }
        expect(refused).toEqual([['Desk']]);
    });

    it('ADR-0061: a new source without a field the pending layout places takes the pane back to the report\'s layout', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { root, view } = mount(options);
        await settled();
        setDeferred(root, true);
        tick(root, 'Desk');
        const withoutDesk = new RecordPivotSource(trades, fields.filter(declared => declared.name !== 'Desk'));
        view.update({ ...options, source: withoutDesk });
        await settled();
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Region']);
        expect(rowFields(view.shownLayout)).toEqual(['Region']);
        expect(updateButton(root).disabled).toBe(true);
    });

    it('ADR-0061: a layout the Consumer hands in replaces the pending one', async () => {
        const changed: PivotLayout[] = [];
        const options: PivotViewOptions = { source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) };
        const { root, view } = mount(options);
        await settled();
        setDeferred(root, true);
        tick(root, 'Desk');
        const byDesk = createPivotLayout({ rows: ['Desk'], values: ['Amount'] });
        view.update({ ...options, layout: byDesk });
        await settled();
        expect(rowFields(view.shownLayout)).toEqual(['Desk']);
        expect([...area(root, 'rows').querySelectorAll('.ex-pivot-entry-caption')].map(e => e.textContent)).toEqual(['Desk']);
        expect(deferBox(root).checked).toBe(true);
        expect(updateButton(root).disabled).toBe(true);
        expect(changed).toHaveLength(0);
    });
});

interface Visit {
    readonly shop: string;
    readonly on: Temporal.PlainDate;
}

// Nine days of early 2026, one visit each and two on the last of February.
const visits: readonly Visit[] = ['2026-01-05', '2026-01-31', '2026-02-01', '2026-02-14', '2026-02-28', '2026-02-28', '2026-03-01', '2026-03-10', '2026-03-31']
    .map((day, i) => ({ shop: i % 2 === 0 ? 'Kyoto' : 'Osaka', on: Temporal.PlainDate.from(day) }));

function visitsSource(): RecordPivotSource<Visit> {
    return new RecordPivotSource(visits, [
        pivotRecordField<Visit>({ name: 'Shop', type: 'text', value: visit => visit.shop }),
        pivotRecordField<Visit>({ name: 'On', type: 'date', value: visit => visit.on }),
    ]);
}

async function dayLabels(grid: GridStandIn): Promise<readonly (string | undefined)[]> {
    return (await grid.texts()).map(row => row[0]);
}

function mountUpdated(options: PivotViewOptions): { readonly root: HTMLElement; readonly view: PivotView; readonly update: (more: Partial<PivotViewOptions>, without?: readonly string[]) => void } {
    const { root, view } = mount(options);
    let now = options;
    return {
        root, view, update: (more, without = []) => {
            now = Object.fromEntries(Object.entries({ ...now, ...more }).filter(([name]) => !without.includes(name))) as unknown as PivotViewOptions;
            view.update(now);
        },
    };
}

function reportsButton(root: HTMLElement): HTMLButtonElement {
    const button = root.querySelector<HTMLButtonElement>('.ex-pivot-reports-button');
    if (button === null) throw new Error('The toolbar has no Reports.');
    return button;
}

// What the open menu offers: each command's words, without the mark painted before them, and whether it is the current one.
function menuOffers(root: HTMLElement): (string | undefined | null)[][] {
    return [...root.querySelectorAll('.ex-pivot-popup [role^=menuitem]')].map(each => [each.textContent.replace(/^✓/, ''), each.getAttribute('aria-checked')]);
}

describe('ExPivot\'s Saved Reports (ADR-0887)', () => {
    const regions = createPivotLayout({ rows: ['Region'], values: ['Amount'] });
    const desks = createPivotLayout({ rows: ['Desk'], values: ['Amount'] });
    const reports = [{ name: 'By region', layout: regions }, { name: 'By desk', layout: desks }];

    it('ADR-0887 (PV-97): Reports lists what the Consumer hands, marks the report on screen by what its layout says, and opens another', async () => {
        const { root, view, update } = mountUpdated({ source: local(), layout: regions });
        await settled();
        expect(root.querySelector('.ex-pivot-reports-button')).toBeNull();
        update({ savedReports: reports });
        reportsButton(root).click();
        expect(menuOffers(root)).toEqual([['By region', 'true'], ['By desk', 'false']]);
        command(root, 'By desk').click();
        await settled();
        expect([view.shownLayout, document.activeElement]).toEqual([desks, reportsButton(root)]);
        // Changed since, none is the one on screen.
        update({ layout: createPivotLayout({ rows: ['Desk'], columns: ['Region'], values: ['Amount'] }) });
        await settled();
        reportsButton(root).click();
        expect(menuOffers(root).map(([, checked]) => checked)).toEqual(['false', 'false']);
        // The list taken away takes its button and its menu with it, and the keyboard stays in the pivot.
        update({}, ['savedReports']);
        expect([root.querySelector('.ex-pivot-reports-button'), root.querySelector('.ex-pivot-popup')]).toEqual([null, null]);
        expect(document.activeElement).toBe(root.querySelector('.ex-pivot-field-list-toggle'));
    });

    it('ADR-0887 (PV-98): two reports saved before the list comes back are two operations, neither lost, each with the layout on screen', async () => {
        const saved: PivotSavedReport[] = [];
        const { root, view } = mountUpdated({ source: local(), layout: regions, savedReports: [], onSaveReport: report => { saved.push(report); } });
        await settled();
        for (const name of ['One', '  Two ']) {
            reportsButton(root).click();
            expect(menuOffers(root).map(([words]) => words)).toEqual(['No saved reports', 'Save Report As…']);
            command(root, 'Save Report As…').click();
            typeInto(panelText(root), name);
            press(root, 'ex-pivot-ok');
        }
        expect(saved).toEqual([{ name: 'One', layout: view.shownLayout }, { name: 'Two', layout: view.shownLayout }]);
    });

    it('ADR-0887 (PV-98): only the report on screen is offered to delete, and its layout stays there', async () => {
        const deleted: string[] = [];
        const { root, view, update } = mountUpdated({ source: local(), layout: desks, savedReports: reports, onDeleteReport: ({ name }) => { deleted.push(name); } });
        await settled();
        reportsButton(root).click();
        command(root, 'Delete “By desk”').click();
        update({ savedReports: reports.slice(0, 1) });
        expect([deleted, view.shownLayout]).toEqual([['By desk'], desks]);
        reportsButton(root).click();
        expect(menuOffers(root)).toEqual([['By region', 'false']]);
    });

    it('ADR-0887 (PV-97): a report over a field the data no longer has is said by name and not opened, and names given twice are refused', async () => {
        const refused: string[] = [];
        const old = createPivotLayout({ rows: ['Book'], values: ['Amount'] });
        const { root, view, update } = mountUpdated({ source: local(), layout: regions, savedReports: [{ name: 'Old', layout: old }], onRefused: ({ message }) => { refused.push(message); } });
        await settled();
        reportsButton(root).click();
        command(root, 'Old').click();
        await settled();
        expect([refused, view.shownLayout]).toEqual([['“Old” cannot be opened: the data has no field “Book”.'], regions]);
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe(refused[0]);
        expect(() => { update({ savedReports: [...reports, elementAt(reports, 0)] }); }).toThrow('Two Saved Reports are named \'By region\'');
        expect(() => { update({ savedReports: [{ name: ' ', layout: desks }] }); }).toThrow('not blank');
    });

    it('ADR-0887, ADR-0061: under Defer Layout Update a report opened replaces the pending layout too', async () => {
        const { root, view } = mountUpdated({ source: local(), layout: regions, savedReports: reports });
        await settled();
        deferBox(root).click();
        entryButton(root, 'rows', 0).click();
        command(root, 'Remove Field').click();
        reportsButton(root).click();
        command(root, 'By desk').click();
        await settled();
        expect(view.shownLayout).toEqual(desks);
        expect(entryButton(root, 'rows', 0).textContent).toContain('Desk');
    });
});

describe('ExPivot\'s empty cells and Items with no data (ADR-0885)', () => {
    const byDesk = createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'], grandTotalRow: false, grandTotalColumn: false });

    it('ADR-0885 (PV-90): Empty Cells… opens in the Layout menu\'s place, and OK shows its text where the report has no value, and nowhere else', async () => {
        const { root, view, grid } = mount({ source: local(), layout: byDesk });
        await settled();
        const before = await grid.texts();
        expect(before.flat()).toContain('');
        layoutButton(root).click();
        command(root, 'Empty Cells…').click();
        expect(document.activeElement).toBe(panelText(root));
        typeInto(panelText(root), '-');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.emptyCells).toBe('-');
        expect(await grid.texts()).toEqual(before.map(row => row.map(text => (text === '' ? '-' : text))));
        expect(document.activeElement).toBe(layoutButton(root));
        // Opened again it holds the text, and emptied, the cells are empty again.
        layoutButton(root).click();
        command(root, 'Empty Cells…').click();
        expect(panelText(root)?.value).toBe('-');
        typeInto(panelText(root), '');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.emptyCells).toBeUndefined();
        expect(await grid.texts()).toEqual(before);
    });

    it('ADR-0885 (PV-90): both flavours of Copy and Find read the text an empty cell shows', async () => {
        const { grid } = mount({ source: local(), layout: createPivotLayout({ ...byDesk, emptyCells: 'n/a' }) });
        await settled();
        expect(await grid.texts()).toEqual([['EU', '20', 'n/a', '10'], ['US', 'n/a', '7', '5']]);
        const answer = defined(grid.current.copyAnswerAsync, 'the copy answer');
        const rows = defined(grid.current.source, 'the report rows');
        const { rowSequenceVersion } = rows.snapshot();
        const copied = await answer({ plan: across(3), withHeaders: false, rowSequenceVersion }, new AbortController().signal, untold);
        if (copied.kind !== 'write') throw new Error(copied.sentence);
        expect(copied.text).toBe('20\tn/a\t10\r\n');
        expect(copied.html).toContain('<td>n/a</td>');
        const find = async (request: GridFindRequest, signal: AbortSignal): Promise<unknown> => defined(rows.find?.(request, signal), 'the report\'s Find');
        const columns = grid.current.columns.map(column => column.name);
        const from = (row: number, column: number): GridFindRequest => ({ text: 'n/a', matchCase: false, wholeCell: true, backward: false, columns, rowSequenceVersion, from: { row, column } });
        const signal = new AbortController().signal;
        expect(await find(from(0, 0), signal)).toEqual({ found: true, row: 0, column: columns[2] });
        expect(await find(from(0, 2), signal)).toEqual({ found: true, row: 1, column: columns[1] });
    });

    it('ADR-0885 (PV-90): a text with a tab is refused in words and changes nothing, and Escape hands the keyboard back to Layout', async () => {
        const { root, view } = mount({ source: local(), layout: byDesk });
        await settled();
        layoutButton(root).click();
        command(root, 'Empty Cells…').click();
        typeInto(panelText(root), 'a\tb');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-refusal')?.textContent).toBe('What an empty cell shows is one line, without a tab.');
        panelText(root)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(root.querySelector('.ex-pivot-backdrop')).toBeNull();
        expect(document.activeElement).toBe(layoutButton(root));
        expect(view.shownLayout).toEqual(byDesk);
    });

    it('ADR-0885 (PV-91): a row field\'s menu shows its Items with no data under each parent and hides them again, and offers neither under a Value Filter', async () => {
        const nested = createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'], grandTotalRow: false });
        const { root, view, grid } = mount({ source: local(), layout: nested });
        await settled();
        const before = await grid.texts();
        entryButton(root, 'rows', 1).click();
        command(root, 'Show Items with No Data').click();
        await settled();
        expect(document.activeElement).toBe(entryButton(root, 'rows', 1));
        expect(before.map(([label]) => label)).toEqual(['EU', 'Credit', 'Rates', 'US', 'FX', 'Rates']);
        expect(await grid.texts()).toEqual([['EU', '30'], ['Credit', '20'], ['FX', ''], ['Rates', '10'], ['US', '12'], ['Credit', ''], ['FX', '7'], ['Rates', '5']]);
        entryButton(root, 'rows', 1).click();
        command(root, 'Hide Items with No Data').click();
        await settled();
        expect(await grid.texts()).toEqual(before);
        expect(view.shownLayout).toEqual(nested);

        const filtered = mount({ source: local(), layout: createPivotLayout({ rows: [{ field: 'Region', valueFilter: { value: 0, comparison: 'top', operand: 1, basis: 'items' } }], values: ['Amount'] }) });
        await settled();
        entryButton(filtered.root, 'rows', 0).click();
        expect(command(filtered.root, 'Show Items with No Data').disabled).toBe(true);
    });
});

describe('ExPivot\'s Date Filters… and several filters on a field (ADR-0882)', () => {
    afterEach(() => { vi.useRealTimers(); });

    const byDay = createPivotLayout({ rows: ['On'], values: [{ field: 'Shop', aggregation: 'count' }] });

    it('ADR-0882 (PV-84): Date Filters… is offered for a field of dates alone, takes the keyboard on equal to, and OK filters its days', async () => {
        const { root, view, grid } = mount({ source: visitsSource(), layout: createPivotLayout({ ...byDay, columns: ['Shop'] }), locale: 'en-US' });
        await settled();
        entryButton(root, 'columns', 0).click();
        expect([...menu(root).querySelectorAll('button')].map(button => button.textContent)).not.toContain('Date Filters…');
        menu(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        entryButton(root, 'rows', 0).click();
        command(root, 'Date Filters…').click();
        const frame = panel(root);
        expect(frame.getAttribute('aria-label')).toBe('Date Filters…');
        expect(frame.querySelector('.ex-pivot-panel-title')?.textContent).toBe('Date Filter (On)');
        expect(document.activeElement).toBe(panelList(root));
        expect(panelText(root)?.type).toBe('date');
        choose(panelList(root), '3');
        typeInto(panelText(root), '2026-02-01');
        press(root, 'ex-pivot-ok');
        expect(document.activeElement).toBe(entryButton(root, 'rows', 0));
        await settled();
        expect(view.shownLayout.rows[0]?.dateFilter).toEqual({ comparison: 'beforeOrEqual', value: '2026-02-01' });
        expect(await dayLabels(grid)).toEqual(['1/5/2026', '1/31/2026', '2/1/2026', 'Grand Total']);
        expect(field(root, 'On').querySelector('.ex-pivot-filtered-mark')).not.toBeNull();
        entryButton(root, 'rows', 0).click();
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.dateFilter).toBeUndefined();
    });

    it('ADR-0882 (PV-84): a period asks for no day, a between for two, and OK with a day missing or an end before its start says so and changes nothing', async () => {
        const { root, view, grid } = mount({ source: visitsSource(), layout: byDay, locale: 'en-US', today: '2026-03-10' });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Date Filters…').click();
        const refusal = (): string | null | undefined => panel(root).querySelector('.ex-pivot-refusal')?.textContent;
        choose(panelList(root), '6');
        press(root, 'ex-pivot-ok');
        expect(refusal()).toBe('Enter a date.');
        typeInto(panelText(root, 0), '2026-03-01');
        expect(refusal()).toBeUndefined();
        typeInto(panelText(root, 1), '2026-02-01');
        press(root, 'ex-pivot-ok');
        expect(refusal()).toBe('The end is before the start.');
        expect(view.shownLayout.rows[0]?.dateFilter).toBeUndefined();
        choose(panelList(root), '16');
        expect(refusal()).toBeUndefined();
        expect(panelText(root)).toBeUndefined();
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.rows[0]?.dateFilter).toEqual({ comparison: 'lastMonth' });
        expect(await grid.texts()).toEqual([['2/1/2026', '1'], ['2/14/2026', '1'], ['2/28/2026', '2'], ['Grand Total', '4']]);
        entryButton(root, 'rows', 0).click();
        command(root, 'Date Filters…').click();
        expect(panelList(root)?.value).toBe('16');
    });

    it('ADR-0882 (PV-84): in Filters the band says the Date Filter in words, and Clear Filter takes it away', async () => {
        const layout = createPivotLayout({ filters: [{ field: 'On', dateFilter: { comparison: 'between', value: '2026-02-14', value2: '2026-03-01' } }], rows: ['Shop'], values: [{ field: 'Shop', aggregation: 'count' }] });
        const { root, view, grid } = mount({ source: visitsSource(), layout, locale: 'en-US' });
        await settled();
        expect(bandButton(root, 'On').textContent).toBe('between 2/14/2026 and 3/1/2026▾');
        expect(bandButton(root, 'On').classList.contains('ex-pivot-filter-active')).toBe(true);
        expect(await grid.texts()).toEqual([['Kyoto', '2'], ['Osaka', '2'], ['Grand Total', '4']]);
        entryButton(root, 'filters', 0).click();
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toBeUndefined();
        expect(bandButton(root, 'On').textContent).toBe('(All)▾');

        const formatted = new RecordPivotSource(visits, [pivotRecordField<Visit>({ name: 'On', type: 'date', format: 'yyyy-MM-dd', value: visit => visit.on })]);
        const own = mount({ source: formatted, layout: createPivotLayout({ filters: [{ field: 'On', dateFilter: { comparison: 'after', value: '2026-02-14' } }] }), locale: 'en-US' });
        await settled();
        expect(bandButton(own.root, 'On').textContent).toBe('after 2026-02-14▾');
    });

    it('ADR-0882 (PV-84): a report told from the clock is asked again at midnight, and one told from the Consumer\'s day is not', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'], now: new Date(2026, 1, 28, 23, 59, 30) });
        const layout = createPivotLayout({ ...byDay, rows: [{ field: 'On', dateFilter: { comparison: 'thisMonth' } }] });
        const clock = mount({ source: visitsSource(), layout, locale: 'en-US' });
        const source = visitsSource();
        const told = mount({ source, layout, locale: 'en-US', today: '2026-02-28' });
        const february = ['2/1/2026', '2/14/2026', '2/28/2026', 'Grand Total'];
        await vi.advanceTimersByTimeAsync(1000);
        expect(await dayLabels(clock.grid)).toEqual(february);
        expect(await dayLabels(told.grid)).toEqual(february);
        await vi.advanceTimersByTimeAsync(30_000);
        expect(await dayLabels(clock.grid)).toEqual(['3/1/2026', '3/10/2026', '3/31/2026', 'Grand Total']);
        expect(await dayLabels(told.grid)).toEqual(february);
        told.view.update({ source, layout, locale: 'en-US', today: '2026-03-01' });
        await vi.advanceTimersByTimeAsync(1000);
        expect(await dayLabels(told.grid)).toEqual(['3/1/2026', '3/10/2026', '3/31/2026', 'Grand Total']);
    });

    it('ADR-0882 (PV-85): the Layout menu lets a field carry several filters, last month and the largest at once, and holds that on while one does', async () => {
        const { root, view, grid } = mount({ source: visitsSource(), layout: byDay, locale: 'en-US', today: '2026-03-10' });
        await settled();
        layoutButton(root).click();
        expect(command(root, 'Allow One Filter per Field').getAttribute('aria-checked')).toBe('true');
        command(root, 'Allow Multiple Filters per Field').click();
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Date Filters…').click();
        choose(panelList(root), '16');
        press(root, 'ex-pivot-ok');
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Top 10…').click();
        typeInto(panelText(root), '1');
        press(root, 'ex-pivot-ok');
        await settled();
        expect(view.shownLayout.multipleFilters).toBe(true);
        expect(view.shownLayout.rows[0]?.dateFilter).toEqual({ comparison: 'lastMonth' });
        expect(await grid.texts()).toEqual([['2/28/2026', '2'], ['Grand Total', '2']]);
        layoutButton(root).click();
        expect(command(root, 'Allow One Filter per Field').disabled).toBe(true);
        menu(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        entryButton(root, 'rows', 0).click();
        command(root, 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.valueFilter).toBeUndefined();
        expect(view.shownLayout.rows[0]?.dateFilter).toBeUndefined();
        layoutButton(root).click();
        command(root, 'Allow One Filter per Field').click();
        await settled();
        expect(view.shownLayout.multipleFilters).toBeUndefined();
    });

    it('ADR-0881, ADR-0882 (PV-85): where a field carries several filters a slicer\'s press stands beside its Date Filter, and its Clear takes both', async () => {
        const layout = createPivotLayout({ ...byDay, multipleFilters: true, rows: [{ field: 'On', slicer: 'buttons', dateFilter: { comparison: 'lastMonth' } }] });
        const { root, view, grid } = mount({ source: visitsSource(), layout, locale: 'en-US', today: '2026-03-10' });
        await settled();
        await settled();
        expect(slicerItems(root, 'On').filter(item => item.startsWith('☑'))).toEqual(['☑ 2/1/2026', '☑ 2/14/2026', '☑ 2/28/2026']);
        pressItem(root, 'On', '2/14/2026');
        await settled();
        expect(view.shownLayout.rows[0]?.dateFilter).toEqual({ comparison: 'lastMonth' });
        expect(await dayLabels(grid)).toEqual(['2/14/2026', 'Grand Total']);
        slicerControl(root, 'On', 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.rows[0]?.dateFilter).toBeUndefined();
        expect(view.shownLayout.rows[0]?.hiddenItems).toEqual([]);
    });
});

describe('ExPivot\'s report filter band (ADR-0061)', () => {
    it('ADR-0061: each field in Filters stands in the band with what it shows, and its Filter… opens over the report and applies there', async () => {
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ filters: ['Region'], rows: ['Desk'], values: ['Amount'] }) });
        await settled();
        const band = root.querySelector('.ex-pivot-toolbar-start .ex-pivot-filters');
        expect(band?.getAttribute('aria-label')).toBe('Report filters');
        const button = bandButton(root, 'Region');
        expect(button.textContent).toBe('(All)▾');
        expect(button.getAttribute('aria-label')).toBe('Filter Region');
        expect(button.classList.contains('ex-pivot-filter-active')).toBe(false);
        button.click();
        const frame = panel(root);
        expect(frame.className).toBe('ex-pivot-popup ex-pivot-popup-overlay');
        expect(frame.parentElement?.className).toBe('ex-pivot-filter-anchor');
        expect(button.getAttribute('aria-expanded')).toBe('true');
        expect(root.querySelector('.ex-pivot-backdrop')).not.toBeNull();
        expect(document.activeElement).toBe(search(root));
        await settled();
        tickItem(root, 'US');
        press(root, 'ex-pivot-ok');
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(root.querySelector('.ex-pivot-backdrop')).toBeNull();
        expect(document.activeElement).toBe(button);
        await settled();
        expect(view.shownLayout.filters[0]?.hiddenItems).toEqual([{ kind: 'text', value: 'US' }]);
        expect(button.textContent).toBe('EU▾');
        expect(button.classList.contains('ex-pivot-filter-active')).toBe(true);
    });

    it('ADR-0061: a filter showing several Items says (Multiple Items), and the backdrop and Escape close its Filter… with the draft', async () => {
        const changed: PivotLayout[] = [];
        const { root } = mount({
            source: local(),
            layout: createPivotLayout({ filters: [{ field: 'Desk', hiddenItems: [{ kind: 'text', value: 'FX' }] }], rows: ['Region'], values: ['Amount'] }),
            onLayoutChanged: event => changed.push(event.layout),
        });
        await settled();
        const button = bandButton(root, 'Desk');
        expect(button.textContent).toBe('(Multiple Items)▾');
        button.click();
        await settled();
        tickItem(root, 'Rates');
        root.querySelector<HTMLElement>('.ex-pivot-backdrop')?.click();
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(button);
        button.click();
        await settled();
        expect(filterItems(root)).toEqual(['◪ (Select All)', '☑ Credit', '☐ FX', '☑ Rates']);
        panel(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(document.activeElement).toBe(button);
        await settled();
        expect(changed).toHaveLength(0);
    });

    it('ADR-0061, spine rule 6: a report filter\'s Filter… goes when the pane leaves its layout, and the keyboard it held goes to the button', async () => {
        const options: PivotViewOptions = { source: local(), layout: createPivotLayout({ filters: ['Region'], rows: ['Desk'], values: ['Amount'] }) };
        const { root, view } = mount(options);
        await settled();
        bandButton(root, 'Region').click();
        await settled();
        tickItem(root, 'US');
        view.update({ ...options, layout: createPivotLayout({ filters: ['Region'], columns: ['Desk'], values: ['Amount'] }) });
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
        expect(root.querySelector('.ex-pivot-backdrop')).toBeNull();
        expect(document.activeElement).toBe(bandButton(root, 'Region'));
        await settled();
        expect(view.shownLayout.filters[0]?.hiddenItems).toEqual([]);
    });

    it('ADR-0061: the band stands only while Filters holds a field', async () => {
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        expect(root.querySelector('.ex-pivot-filters')).toBeNull();
        entryButton(root, 'rows', 0).click();
        command(root, 'Move to Report Filter').click();
        expect(bandButton(root, 'Region').textContent).toBe('(All)▾');
    });
});

/** The buttons of a field's slicer, `☑` for an Item the report shows. */
function slicerItems(root: HTMLElement, caption: string): string[] {
    return [...slicerBox(root, caption).querySelectorAll('.ex-pivot-slicer-item')]
        .map(button => `${button.getAttribute('aria-pressed') === 'true' ? '☑' : '☐'} ${button.textContent}`);
}

function slicerBox(root: HTMLElement, caption: string): HTMLElement {
    const box = [...root.querySelectorAll<HTMLElement>('.ex-pivot-slicer')].find(slicer => slicer.getAttribute('aria-label') === caption);
    if (box === undefined) throw new Error(`No slicer of '${caption}' stands.`);
    return box;
}

function slicerItem(root: HTMLElement, caption: string, label: string): HTMLButtonElement {
    const found = [...slicerBox(root, caption).querySelectorAll<HTMLButtonElement>('.ex-pivot-slicer-item')].find(button => button.textContent === label);
    if (found === undefined) throw new Error(`The slicer of '${caption}' has no '${label}'.`);
    return found;
}

function slicerControl(root: HTMLElement, caption: string, label: string): HTMLButtonElement {
    const found = slicerBox(root, caption).querySelector<HTMLButtonElement>(`.ex-pivot-slicer-button[aria-label="${label}"]`);
    if (found === null) throw new Error(`The slicer of '${caption}' has no '${label}'.`);
    return found;
}

function pressItem(root: HTMLElement, caption: string, label: string, held: MouseEventInit = {}): void {
    slicerItem(root, caption, label).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...held }));
}

/** A key pressed where the keyboard is. */
function pressKey(key: string): void {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function hiddenIn(view: PivotView, fieldName: string): readonly (string | undefined)[] | undefined {
    const layout = view.shownLayout;
    return [...layout.filters, ...layout.rows, ...layout.columns].find(placement => placement.field === fieldName)?.hiddenItems.map(item => item.value);
}

describe('ExPivot\'s slicers (ADR-0881)', () => {
    const sliced = createPivotLayout({ filters: [{ field: 'Desk', slicer: 'buttons' }], rows: ['Region'], values: ['Amount'] });

    it('ADR-0881: a slicer stands above the report with a button for each Item, and takes its field out of the report filter band', async () => {
        const { root } = mount({ source: local(), layout: sliced });
        await settled();
        expect(slicerItems(root, 'Desk')).toEqual(['☑ Credit', '☑ FX', '☑ Rates']);
        expect(root.querySelector('.ex-pivot-slicers')?.nextElementSibling?.classList.contains('ex-pivot-sheet')).toBe(true);
        expect(root.querySelector('.ex-pivot-filters')).toBeNull();
        expect(slicerControl(root, 'Desk', 'Clear Filter').getAttribute('aria-disabled')).toBe('true');
    });

    it('ADR-0881: a press shows one Item, Ctrl adds and takes away, Shift shows a run, and Clear Filter shows them all', async () => {
        const { root, view } = mount({ source: local(), layout: sliced });
        await settled();
        pressItem(root, 'Desk', 'FX');
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual(['Credit', 'Rates']);
        expect(slicerItems(root, 'Desk')).toEqual(['☐ Credit', '☑ FX', '☐ Rates']);
        pressItem(root, 'Desk', 'Rates', { ctrlKey: true });
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual(['Credit']);
        pressItem(root, 'Desk', 'Credit');
        pressItem(root, 'Desk', 'Rates', { shiftKey: true });
        pressItem(root, 'Desk', 'FX', { shiftKey: true });
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual(['Rates']);
        slicerControl(root, 'Desk', 'Clear Filter').click();
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual([]);
    });

    it('ADR-0881, spine rule 6: presses faster than the report each act on the one before', async () => {
        const { root, view } = mount({ source: local(), layout: sliced });
        await settled();
        pressItem(root, 'Desk', 'Credit');
        pressItem(root, 'Desk', 'FX', { metaKey: true });
        pressItem(root, 'Desk', 'Credit', { metaKey: true });
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual(['Rates', 'Credit']);
    });

    it('ADR-0881: Multi-Select adds and takes away with no key held, and the last Item taken away shows them all', async () => {
        const { root, view } = mount({ source: local(), layout: sliced });
        await settled();
        const multi = slicerControl(root, 'Desk', 'Multi-Select');
        multi.click();
        expect(multi.getAttribute('aria-pressed')).toBe('true');
        pressItem(root, 'Desk', 'Credit');
        pressItem(root, 'Desk', 'FX');
        await settled();
        expect(slicerItems(root, 'Desk')).toEqual(['☐ Credit', '☐ FX', '☑ Rates']);
        pressItem(root, 'Desk', 'Rates');
        await settled();
        expect(hiddenIn(view, 'Desk')).toEqual([]);
    });

    it('ADR-0881: a slicer of a row field shows what its Label Filter hides, and a press takes the filter\'s place whatever key is held', async () => {
        const { root, view } = mount({
            source: local(), layout: createPivotLayout({ rows: [{ field: 'Desk', slicer: 'buttons', labelFilter: { comparison: 'equals', value: 'FX' } }], values: ['Amount'] }),
        });
        await settled();
        expect(slicerItems(root, 'Desk')).toEqual(['☐ Credit', '☑ FX', '☐ Rates']);
        pressItem(root, 'Desk', 'Credit', { ctrlKey: true });
        await settled();
        expect(view.shownLayout.rows[0]?.labelFilter).toBeUndefined();
        expect(hiddenIn(view, 'Desk')).toEqual(['FX', 'Rates']);
    });

    it('ADR-0881: a field\'s menu adds its slicer and takes it away, and the filter stays', async () => {
        const { root, view } = mount({ source: local(), layout: byRegion });
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Add as Slicer').click();
        await settled();
        pressItem(root, 'Region', 'US');
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Remove Slicer').click();
        await settled();
        expect(root.querySelector('.ex-pivot-slicers')).toBeNull();
        expect(hiddenIn(view, 'Region')).toEqual(['EU']);
    });

    it('ADR-0881: the arrow keys, Home and End move among the Items, one of which Tab reaches; the keyboard stays on its Item as the report changes', async () => {
        const { root } = mount({ source: local(), layout: sliced });
        await settled();
        const tabbed = (): (string | null)[] => [...slicerBox(root, 'Desk').querySelectorAll<HTMLElement>('.ex-pivot-slicer-item')].filter(item => item.tabIndex === 0).map(item => item.textContent);
        expect(tabbed()).toEqual(['Credit']);
        slicerItem(root, 'Desk', 'Credit').focus();
        pressKey('ArrowDown');
        expect(document.activeElement?.textContent).toBe('FX');
        pressKey('End');
        pressKey('ArrowDown');
        expect(document.activeElement?.textContent).toBe('Rates');
        pressKey('Home');
        pressKey('ArrowUp');
        expect(document.activeElement?.textContent).toBe('Credit');
        pressItem(root, 'Desk', 'Credit');
        await settled();
        expect(document.activeElement?.textContent).toBe('Credit');
        expect(tabbed()).toEqual(['Credit']);
    });

    it('ADR-0881: a field of more Items than a slicer draws says so, and draws none', async () => {
        const many = Array.from({ length: 1001 }, (_, i) => ({ region: `R${i}`, desk: 'FX', amount: 1 }));
        const { root } = mount({ source: new RecordPivotSource(many, fields), layout: createPivotLayout({ filters: [{ field: 'Region', slicer: 'buttons' }], values: ['Amount'] }) });
        await settled();
        expect(slicerBox(root, 'Region').querySelector('.ex-pivot-slicer-note')?.textContent).toBe('Too many items for a slicer. Use Filter….');
        expect(slicerItems(root, 'Region')).toEqual([]);
    });
});

/** The tiles of a field's timeline by their names, `☑` for a period the report shows whole, `◪` for one it shows in part. */
function timelineTiles(root: HTMLElement, caption: string): string[] {
    return [...slicerBox(root, caption).querySelectorAll('.ex-pivot-timeline-tile')].map(tile => {
        const pressed = tile.getAttribute('aria-pressed');
        return `${pressed === 'true' ? '☑' : pressed === 'mixed' ? '◪' : '☐'} ${tile.getAttribute('aria-label')}`;
    });
}

function pressLevel(root: HTMLElement, caption: string, level: string): void {
    const select = slicerBox(root, caption).querySelector('select');
    if (select === null) throw new Error(`The timeline of '${caption}' has no level.`);
    select.value = level;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

function timelineSaid(root: HTMLElement): string | null | undefined {
    return slicerBox(root, 'On').querySelector('.ex-pivot-timeline-said')?.textContent;
}

function pointer(type: string, init: PointerEventInit = {}): PointerEvent {
    return new PointerEvent(type, { bubbles: true, pointerType: 'mouse', button: 0, ...init });
}

function periods(level: PivotTimeLevel, from: string, to: string): string[] | undefined {
    return timelinePeriods(level, { from, to })?.map(period => `${period.from} ${period.to}`);
}

describe('ExPivot\'s timelines (ADR-0883)', () => {
    const byMonth = createPivotLayout({ filters: [{ field: 'On', slicer: 'months' }], rows: ['Shop'], values: [{ field: 'Shop', aggregation: 'count' }] });

    it('ADR-0883 (PV-86): a timeline has a tile for each month the data runs over, and a press shows that month by the field\'s Date Filter', async () => {
        const { root, view, grid } = mount({ source: visitsSource(), layout: byMonth, locale: 'en-US' });
        await settled();
        expect(root.querySelector('.ex-pivot-filters')).toBeNull();
        expect(timelineTiles(root, 'On')).toEqual(['☑ Jan 2026', '☑ Feb 2026', '☑ Mar 2026']);
        expect([...slicerBox(root, 'On').querySelectorAll('.ex-pivot-timeline-heading')].map(heading => heading.textContent)).toEqual(['2026']);
        expect(timelineSaid(root)).toBe('All Periods');
        expect(slicerControl(root, 'On', 'Clear Filter').getAttribute('aria-disabled')).toBe('true');
        pressItem(root, 'On', 'Feb');
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toEqual({ comparison: 'between', value: '2026-02-01', value2: '2026-02-28' });
        expect(timelineTiles(root, 'On')).toEqual(['☐ Jan 2026', '☑ Feb 2026', '☐ Mar 2026']);
        expect(timelineSaid(root)).toBe('between 2/1/2026 and 2/28/2026');
        expect((await grid.texts()).at(-1)).toEqual(['Grand Total', '4']);
        slicerControl(root, 'On', 'Clear Filter').click();
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toBeUndefined();
    });

    it('ADR-0883 (PV-86): Shift, Ctrl or Multi-Select shows the run from the period pressed last, and presses faster than the report each count', async () => {
        const { root, view } = mount({ source: visitsSource(), layout: byMonth, locale: 'en-US' });
        await settled();
        pressItem(root, 'On', 'Mar');
        pressItem(root, 'On', 'Jan', { shiftKey: true });
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toEqual({ comparison: 'between', value: '2026-01-01', value2: '2026-03-31' });
        // The run keeps its start.
        pressItem(root, 'On', 'Feb', { ctrlKey: true });
        await settled();
        expect(timelineTiles(root, 'On')).toEqual(['☐ Jan 2026', '☑ Feb 2026', '☑ Mar 2026']);
        pressItem(root, 'On', 'Jan');
        slicerControl(root, 'On', 'Multi-Select').click();
        pressItem(root, 'On', 'Feb');
        await settled();
        expect(timelineTiles(root, 'On')).toEqual(['☑ Jan 2026', '☑ Feb 2026', '☐ Mar 2026']);
    });

    it('ADR-0883 (PV-86): dragged over with a mouse, the run is marked on the way and shown when it is let go, and a finger drags nothing', async () => {
        const { root, view } = mount({ source: visitsSource(), layout: byMonth, locale: 'en-US' });
        await settled();
        const marked = (): (string | null)[] => [...slicerBox(root, 'On').querySelectorAll('.ex-pivot-timeline-dragged')].map(tile => tile.textContent);
        slicerItem(root, 'On', 'Jan').dispatchEvent(pointer('pointerdown', { pointerType: 'touch' }));
        slicerItem(root, 'On', 'Feb').dispatchEvent(pointer('pointerover', { pointerType: 'touch' }));
        expect(marked()).toEqual([]);
        slicerItem(root, 'On', 'Jan').dispatchEvent(pointer('pointerdown'));
        slicerItem(root, 'On', 'Feb').dispatchEvent(pointer('pointerover'));
        expect(marked()).toEqual(['Jan', 'Feb']);
        expect(view.shownLayout.filters[0]?.dateFilter).toBeUndefined();
        document.dispatchEvent(pointer('pointerup'));
        expect(marked()).toEqual([]);
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toEqual({ comparison: 'between', value: '2026-01-01', value2: '2026-02-28' });
    });

    it('ADR-0883 (PV-87): the level is the layout\'s, changes no figure, and a period shown in part says so', async () => {
        const changed: PivotLayout[] = [];
        const { root, view } = mount({ source: visitsSource(), layout: byMonth, locale: 'en-US', onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        pressItem(root, 'On', 'Feb');
        await settled();
        pressLevel(root, 'On', 'quarters');
        await settled();
        expect(timelineTiles(root, 'On')).toEqual(['◪ Quarter 1 2026']);
        expect(changed.at(-1)?.filters[0]).toMatchObject({ slicer: 'quarters', dateFilter: { comparison: 'between' } });
        pressLevel(root, 'On', 'years');
        await settled();
        expect(timelineTiles(root, 'On')).toEqual(['◪ 2026']);
        pressLevel(root, 'On', 'days');
        await settled();
        const days = timelineTiles(root, 'On');
        expect([days.length, days[0], days.at(-1)]).toEqual([86, '☐ 1/5/2026', '☐ 3/31/2026']);
        expect(days.filter(day => day.startsWith('☑'))).toHaveLength(28);
        slicerItem(root, 'On', '14').click();
        await settled();
        expect(view.shownLayout.filters[0]?.dateFilter).toEqual({ comparison: 'equals', value: '2026-01-14' });
    });

    it('ADR-0883 (PV-87): a timeline shows a period told from today, and says when another filter is carried', async () => {
        const layout = createPivotLayout({ filters: [{ field: 'On', slicer: 'months', dateFilter: { comparison: 'lastMonth' } }], values: [{ field: 'Shop', aggregation: 'count' }] });
        const { root } = mount({ source: visitsSource(), layout, locale: 'en-US', today: '2026-03-10' });
        await settled();
        expect(timelineTiles(root, 'On')).toEqual(['☐ Jan 2026', '☑ Feb 2026', '☐ Mar 2026']);
        expect(timelineSaid(root)).toBe('Last Month');
        const { root: hiding } = mount({
            source: visitsSource(), locale: 'en-US',
            layout: createPivotLayout({ filters: [{ field: 'On', slicer: 'months', hiddenItems: [{ kind: 'date', value: '2026-01-05T00:00:00' }] }], values: [{ field: 'Shop', aggregation: 'count' }] }),
        });
        await settled();
        expect(timelineTiles(hiding, 'On')).toEqual(['◪ Jan 2026', '◪ Feb 2026', '◪ Mar 2026']);
        expect(timelineSaid(hiding)).toBe('(Multiple Items)');
    });

    it('ADR-0883 (PV-86): a field of dates alone is offered a timeline, by its menu, and it leaves with its field\'s filter kept', async () => {
        const { root, view } = mount({ source: visitsSource(), layout: createPivotLayout({ rows: ['On'], columns: ['Shop'], values: [{ field: 'Shop', aggregation: 'count' }] }), locale: 'en-US' });
        await settled();
        entryButton(root, 'columns', 0).click();
        expect([...menu(root).querySelectorAll('button')].map(button => button.textContent)).not.toContain('Add as Timeline');
        menu(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        entryButton(root, 'rows', 0).click();
        command(root, 'Add as Timeline').click();
        await settled();
        pressItem(root, 'On', 'Jan');
        await settled();
        entryButton(root, 'rows', 0).click();
        command(root, 'Remove Timeline').click();
        await settled();
        expect(root.querySelector('.ex-pivot-slicers')).toBeNull();
        expect(view.shownLayout.rows[0]).toMatchObject({ dateFilter: { comparison: 'between' } });
        expect(view.shownLayout.rows[0]?.slicer).toBeUndefined();
    });

    it('ADR-0883: the arrow keys move among the tiles, one of which Tab reaches', async () => {
        const { root } = mount({ source: visitsSource(), layout: byMonth, locale: 'en-US' });
        await settled();
        const jan = slicerItem(root, 'On', 'Jan');
        jan.focus();
        pressKey('ArrowRight');
        expect(document.activeElement).toBe(slicerItem(root, 'On', 'Feb'));
        expect(jan.tabIndex).toBe(-1);
        pressKey('End');
        expect(document.activeElement).toBe(slicerItem(root, 'On', 'Mar'));
    });

    it('ADR-0883 (PV-87): a field with more dates than are listed asks the source where they run, and one with no dates says so', async () => {
        const moments = Array.from({ length: 10_001 }, (_, i) => ({ shop: 'Kyoto', on: Temporal.PlainDateTime.from('2026-01-31T00:00:00').add({ minutes: i * 9 }) }));
        const momentSource = new RecordPivotSource(moments, [
            pivotRecordField<(typeof moments)[number]>({ name: 'Shop', type: 'text', value: visit => visit.shop }),
            pivotRecordField<(typeof moments)[number]>({ name: 'On', type: 'date', value: visit => visit.on }),
        ]);
        const { root } = mount({ source: momentSource, layout: byMonth, locale: 'en-US' });
        await vi.waitFor(() => { expect(timelineTiles(root, 'On')).toEqual(['☑ Jan 2026', '☑ Feb 2026', '☑ Mar 2026', '☑ Apr 2026']); });
        const empty = new RecordPivotSource<Visit>([], [
            pivotRecordField<Visit>({ name: 'Shop', type: 'text', value: visit => visit.shop }), pivotRecordField<Visit>({ name: 'On', type: 'date', value: visit => visit.on }),
        ]);
        const { root: none } = mount({ source: empty, layout: byMonth, locale: 'en-US' });
        await settled();
        expect(slicerBox(none, 'On').querySelector('.ex-pivot-slicer-note')?.textContent).toBe('No dates.');
    });
});

describe('A timeline\'s periods (ADR-0883)', () => {
    it('ADR-0883 (PV-87): they run from the one that holds the first day to the one that holds the last, leap days and short months in them', () => {
        expect(periods('years', '2023-05-05', '2024-01-01')).toEqual(['2023-01-01 2023-12-31', '2024-01-01 2024-12-31']);
        expect(periods('quarters', '2023-12-31', '2024-04-01')).toEqual(['2023-10-01 2023-12-31', '2024-01-01 2024-03-31', '2024-04-01 2024-06-30']);
        expect(periods('months', '2024-01-31', '2024-02-01')).toEqual(['2024-01-01 2024-01-31', '2024-02-01 2024-02-29']);
        expect(periods('days', '2024-02-29', '2024-03-01')).toEqual(['2024-02-29 2024-02-29', '2024-03-01 2024-03-01']);
        expect(periods('months', '9999-11-30', '9999-12-31')).toEqual(['9999-11-01 9999-11-30', '9999-12-01 9999-12-31']);
    });

    it('ADR-0883 (PV-87): more periods than a timeline draws are none, never the first of them', () => {
        expect(timelinePeriods('days', { from: '2000-01-01', to: '2010-12-13' })).toHaveLength(4000);
        expect(timelinePeriods('days', { from: '2000-01-01', to: '2010-12-14' })).toBeUndefined();
    });
});

const byRegionAndDesk: PivotLayout = createPivotLayout({ rows: ['Region'], columns: ['Desk'], values: ['Amount'] });

/** Double clicks a cell of the report, once its first rows are held. */
async function doubleClick(grid: GridStandIn, row: number, column: number): Promise<void> {
    await grid.current.source?.needRange({ start: 0, count: 10 });
    grid.current.onCellDoubleClick?.({ row, column });
    await settled();
}

/** The painted text of a details grid's records. */
async function recordTexts(grid: DetailsGrid): Promise<readonly (readonly string[])[]> {
    const { source, columns } = grid.options;
    if (source === undefined) throw new Error('The details grid was handed no source.');
    const rows = await source.rows({ start: 0, count: 20 }, new AbortController().signal);
    return rows.map(row => columns.map(column => column.format?.(column.value(row)) ?? '')); // oxlint-disable-line ex-grid/no-stand-in-default -- a column without format shows nothing here
}

function tabTitles(root: HTMLElement): readonly string[] {
    return [...root.querySelectorAll('.ex-pivot-tab-button')].map(tab => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`);
}

/** A source that holds no Source Version the records are asked under: the data moved on under the report. */
function movedOn(): PivotSource {
    const behind = local();
    return {
        fields: behind.fields,
        features: behind.features,
        aggregate: (...args) => behind.aggregate(...args),
        items: (...args) => behind.items(...args),
        details: () => Promise.resolve(PivotDetailPage.refused({ kind: 'sourceVersionNotHeld', message: 'Moved on.' })),
    };
}

describe('ExPivot\'s Show Details (ADR-0059, ADR-0063)', () => {
    it('ADR-0063: a double click on a value cell opens its records in a tab that covers the report and takes the keyboard', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk });
        await settled();
        await doubleClick(grid, 0, 3);
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: EU / Rates*']);
        expect(root.querySelector('.ex-pivot-tabs')?.getAttribute('aria-label')).toBe('Sheets');
        const sheet = root.querySelector('.ex-pivot-sheet');
        expect(sheet?.classList.contains('ex-pivot-sheet-covered')).toBe(true);
        const covering = sheet?.querySelector('.ex-pivot-details-panel');
        const tab = root.querySelectorAll('.ex-pivot-tab-button')[1];
        expect(covering?.getAttribute('aria-labelledby')).toBe(tab?.id);
        expect(tab?.getAttribute('aria-controls')).toBe(covering?.id);
        expect(document.activeElement).toBe(tab);
        const [details] = grid.detailsShown;
        if (details === undefined) throw new Error('A details grid stands.');
        expect(details.element.parentElement?.getAttribute('data-ex-input-root')).toBe('');
        expect(details.options.columns.map(column => column.header)).toEqual(['Region', 'Desk', 'Amount']);
        expect(details.options).toMatchObject({ headerClickSelects: true, hideColumnMenu: true, viewportHeight: 'stretch' });
        expect(details.options.onLeave).toBeUndefined();
        expect(await recordTexts(details)).toEqual([['EU', 'Rates', '10']]);
    });

    it('ADR-0063: an empty cell has no records, a total\'s are its Items\', and the grand total\'s are named so', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk });
        await settled();
        await doubleClick(grid, 0, 2);
        expect(tabTitles(root)).toEqual([]);
        await doubleClick(grid, 0, 4);
        await doubleClick(grid, 2, 4);
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: EU', 'Details: Grand Total*']);
        expect(await recordTexts(defined(grid.detailsShown[0], 'a details grid'))).toHaveLength(4);
        expect(grid.details.map(details => details.destroyed)).toEqual([true, false]);
    });

    it('ADR-0059: closing the selected tab selects the next, and closing the last gives the keyboard back to the report', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk });
        await settled();
        await doubleClick(grid, 0, 3);
        await doubleClick(grid, 1, 3);
        const closes = (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('.ex-pivot-tab-close')];
        expect(closes().map(close => close.getAttribute('aria-label'))).toEqual(['Close Details: EU / Rates', 'Close Details: US / Rates']);
        root.querySelectorAll<HTMLButtonElement>('.ex-pivot-tab-button')[1]?.click();
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: EU / Rates*', 'Details: US / Rates']);
        closes()[0]?.click();
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: US / Rates*']);
        expect(document.activeElement).toBe(root.querySelectorAll('.ex-pivot-tab-button')[1]);
        // A tab behind the selected one closes and leaves the selected one as it was, holding the keyboard.
        await doubleClick(grid, 0, 3);
        root.querySelectorAll<HTMLButtonElement>('.ex-pivot-tab-button')[1]?.click();
        const shownGrid = grid.detailsShown.at(-1);
        closes()[1]?.click();
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: US / Rates*']);
        expect(grid.detailsShown.at(-1)).toBe(shownGrid);
        expect(document.activeElement).toBe(root.querySelectorAll('.ex-pivot-tab-button')[1]);
        closes()[0]?.click();
        expect(root.querySelector('.ex-pivot-tabs')).toBeNull();
        expect(root.querySelector('.ex-pivot-sheet')?.className).toBe('ex-pivot-sheet');
        expect(document.activeElement?.parentElement?.classList.contains('ex-pivot-sheet')).toBe(true);
        expect(grid.detailsShown).toEqual([]);
    });

    it('ADR-0059: in the dialog, the report and the Field List are inert, Close holds the keyboard, and Escape closes it', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk, detailsView: 'dialog' });
        await settled();
        await doubleClick(grid, 0, 3);
        const dialog = root.querySelector<HTMLElement>('.ex-pivot-dialog');
        expect(dialog?.getAttribute('aria-label')).toBe('Details: EU / Rates');
        expect(dialog?.querySelector('.ex-pivot-dialog-title')?.textContent).toBe('Details: EU / Rates');
        expect(root.querySelector('.ex-pivot-dialog-backdrop')).not.toBeNull();
        expect([root.querySelector<HTMLElement>('.ex-pivot-report')?.inert, root.querySelector<HTMLElement>('.ex-pivot-field-list')?.inert]).toEqual([true, true]);
        expect(document.activeElement?.className).toBe('ex-pivot-close');
        expect(tabTitles(root)).toEqual([]);
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(root.querySelector('.ex-pivot-dialog')).toBeNull();
        expect(root.querySelector<HTMLElement>('.ex-pivot-report')?.inert).toBe(false);
        expect(document.activeElement?.parentElement?.classList.contains('ex-pivot-sheet')).toBe(true);

        // The Escape the dialog's grid has nothing left to dismiss closes it too (ADR-0070).
        await doubleClick(grid, 0, 3);
        defined(grid.detailsShown[0], 'a details grid').options.onLeave?.();
        expect(root.querySelector('.ex-pivot-dialog')).toBeNull();
        expect(grid.detailsShown).toEqual([]);
    });

    it('ADR-0059: a Consumer that hears Show Details takes the records, and the pivot opens nothing', async () => {
        const heard: PivotShowDetailsEvent[] = [];
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk, onShowDetails: event => heard.push(event) });
        await settled();
        await doubleClick(grid, 0, 3);
        expect(root.querySelector('.ex-pivot-tabs')).toBeNull();
        const [event] = heard;
        if (event === undefined) throw new Error('Show Details was heard.');
        expect([event.title, event.rowItems, event.columnItems, event.valueField]).toEqual([
            'Details: EU / Rates', [{ field: 'Region', item: 'EU' }], [{ field: 'Desk', item: 'Rates' }], 'Sum of Amount',
        ]);
        const page = await event.records(0, 10);
        expect(page.records.map(record => record.values)).toEqual([['EU', 'Rates', 10]]);
        // The question is plain data the Consumer may send elsewhere, and a page it asks for is checked as the question is.
        expect(event.query.rowItems).toEqual([{ field: 'Region', item: { kind: 'text', value: 'EU' } }]);
        expect(() => event.records(-1, 10)).toThrow(RangeError);
    });

    it('ADR-0059: records a Consumer heard and hands back open as nobody had heard them', async () => {
        const handedBack: PivotShowDetailsEvent[] = [];
        const { view, root, grid } = mount({ source: local(), layout: byRegionAndDesk, onShowDetails: event => handedBack.push(event) });
        await settled();
        await doubleClick(grid, 0, 3);
        expect(root.querySelector('.ex-pivot-tabs')).toBeNull();
        view.openDetails(defined(handedBack[0], 'the records heard'));
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: EU / Rates*']);
        // Another pivot's records are refused, never shown under this report.
        const other = mount({ source: local(), layout: byRegionAndDesk });
        await settled();
        expect(() => { other.view.openDetails(defined(handedBack[0], 'the records heard')); }).toThrow('another pivot');
    });

    it('ADR-0063: records the source no longer holds under the report\'s Source Version are refused in words, never shown', async () => {
        const { root, grid } = mount({ source: movedOn(), layout: byRegionAndDesk });
        await settled();
        await doubleClick(grid, 0, 3);
        // The keyboard in the records' grid goes to the tab when the sentence replaces the grid.
        const details = defined(grid.detailsShown[0], 'a details grid');
        details.element.focus();
        await details.options.source?.needRange({ start: 0, count: 10 });
        await settled();
        expect(document.activeElement).toBe(root.querySelectorAll('.ex-pivot-tab-button')[1]);
        const status = root.querySelector('.ex-pivot-details-panel .ex-pivot-details-status');
        expect(status?.getAttribute('role')).toBe('alert');
        expect(status?.textContent).toBe('The data has changed — refresh.');
        expect(grid.detailsShown).toEqual([]);
    });
});

/** The report's commands in the Context Menu opened on a cell of the rows the grid holds first. */
async function contextMenu(grid: GridStandIn, row: number, column: number): Promise<readonly GridCommand[]> {
    const { source, columns, contextCommands } = grid.current;
    if (source === undefined || contextCommands === undefined) throw new Error('The report offers commands.');
    await source.needRange({ start: 0, count: 20 });
    const { window } = source.snapshot();
    const shown = defined(columns[column], 'the column');
    return contextCommands({
        row: defined(window[row], 'the row'), column: shown.name, columnType: shown.type, selection: [], rowSequenceVersion: 0, commands: [],
    });
}

function labelled(grid: GridStandIn, commands: readonly GridCommand[]): readonly string[] {
    // An id the pivot has no word for reads as itself here.
    return commands.map(offered => `${grid.current.commandLabel?.(offered.id) ?? offered.id}${offered.enabled ? '' : ' (off)'}`);
}

function run(commands: readonly GridCommand[], id: string): void {
    defined(commands.find(offered => offered.id === id), `the command ${id}`).invoke();
}

describe('ExPivot\'s Context Menu (ADR-0036, ADR-0059)', () => {
    it('ADR-0059: on an outer Item\'s label it offers Expand and Collapse, the field\'s sorts and Remove, and Collapse collapses it', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const commands = await contextMenu(grid, 0, 0);
        expect(labelled(grid, commands)).toEqual([
            'Expand (off)', 'Collapse', 'Expand Entire Field (off)', 'Collapse Entire Field', 'Sort A to Z (off)', 'Sort Z to A', 'Remove "Region"', 'Hide Field List',
        ]);
        expect(grid.current.commandLabel?.('copy')).toBeUndefined();
        run(commands, 'collapse');
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'FX', 'Rates', 'Grand Total']);
        expect(changed).toHaveLength(1);
        // The collapsed Item keeps the Focus, as one collapsed by its button does.
        await grid.current.source?.needRange({ start: 0, count: 10 });
        expect(grid.placed.map(placed => placed.focus)).toEqual([{ row: 0, column: 0 }]);
    });

    it('ADR-0059: on a value cell it sorts its row field by the Value Field, shows its records and opens Value Field Settings… in the pane', async () => {
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk, showFieldList: false });
        await settled();
        const commands = await contextMenu(grid, 0, 3);
        expect(labelled(grid, commands)).toEqual([
            'Sort Smallest to Largest', 'Sort Largest to Smallest', 'Show Details', 'Value Field Settings…', 'Conditional Formatting…', 'Remove "Region"', 'Show Field List',
        ]);
        run(commands, 'sort-largest-to-smallest');
        await settled();
        expect((await grid.texts()).map(row => row[0])).toEqual(['EU', 'US', 'Grand Total']);
        run(await contextMenu(grid, 0, 3), 'show-details');
        expect(tabTitles(root)).toEqual(['PivotTable', 'Details: EU / Rates*']);
        expect(labelled(grid, await contextMenu(grid, 0, 2)).filter(label => label.startsWith('Show Details'))).toEqual(['Show Details (off)']);
        run(await contextMenu(grid, 0, 3), 'value-field-settings');
        expect(root.querySelector<HTMLElement>('.ex-pivot-field-list')?.hidden).toBe(false);
        expect(panelText(root)?.value).toBe('Sum of Amount');
        expect(document.activeElement).toBe(panelText(root));
    });

    it('ADR-0370 section 10: the Consumer\'s words name the report\'s commands and the grid\'s own', async () => {
        const { grid } = mount({ source: local(), layout: byRegionAndDesk, label: japanesePivotWords });
        await settled();
        const labels = labelled(grid, await contextMenu(grid, 0, 3));
        expect(labels).toContain('値フィールドの設定...');
        expect(labels.some(label => label.includes('Region'))).toBe(true);
        expect(grid.current.commandLabel?.('copy')).toBe('コピー');
    });

    it('spine rule 6: a sort by a Value Field, or its settings, chosen once the pane moved that Value Field, change nothing', async () => {
        const changed: PivotLayout[] = [];
        const layout = createPivotLayout({ rows: ['Region'], values: ['Amount', 'Desk'] });
        const { root, grid } = mount({ source: local(), layout, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const commands = await contextMenu(grid, 0, 1);
        entryButton(root, 'values', 0).click();
        command(root, 'Move Down').click();
        await settled();
        expect(changed).toHaveLength(1);
        run(commands, 'sort-largest-to-smallest');
        run(commands, 'value-field-settings');
        await settled();
        expect(changed).toHaveLength(1);
        expect(root.querySelector('.ex-pivot-panel')).toBeNull();
    });

    it('a command that would change nothing in the pane now asks nothing: an Item collapsed since the menu opened', async () => {
        const changed: PivotLayout[] = [];
        const { grid } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const commands = await contextMenu(grid, 0, 0);
        (await grid.paint(0, 0)).button().click();
        await settled();
        run(commands, 'collapse');
        await settled();
        expect(changed).toHaveLength(1);
    });

    it('spine rule 6: a command chosen once the pane no longer holds its field changes nothing', async () => {
        const changed: PivotLayout[] = [];
        const { root, grid } = mount({ source: local(), layout: byRegionAndDesk, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const commands = await contextMenu(grid, 0, 0);
        entryButton(root, 'rows', 0).click();
        command(root, 'Remove Field').click();
        await settled();
        expect(changed).toHaveLength(1);
        run(commands, 'sort-descending');
        await settled();
        expect(changed).toHaveLength(1);
    });
});

// Region then Desk on Rows, Compact: 0 EU 30, 1 Credit 20, 2 Rates 10, 3 US 12, 4 FX 7, 5 Rates 5, 6 Grand Total 42.
const regionThenDesk: PivotLayout = createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] });

function cellAt(row: number, column: number): CellPosition {
    return Object.freeze({ row, column });
}

/** One step of the report grid's Find, asked as the grid asks it. */
async function findStepOf(grid: GridStandIn, text: string, from: CellPosition | undefined, extra: Partial<GridFindRequest> = {}): Promise<GridFindResult> {
    const { source, columns } = grid.current;
    if (source?.find === undefined) throw new Error('The report grid was handed a source that does not find.');
    return source.find(Object.freeze({
        text, matchCase: false, wholeCell: false, backward: false, from,
        columns: columns.map(column => column.name), rowSequenceVersion: source.snapshot().rowSequenceVersion, ...extra,
    }), new AbortController().signal);
}

/** A report source whose Copy answers `answer` for each query: what a source that misbehaves says. */
function copyingWith(answer: (query: PivotReportCopyQuery) => PivotReportCopyResult): PivotReportSource {
    return { copy: async (query: PivotReportCopyQuery) => answer(query) } as unknown as PivotReportSource;
}

function refusalOf(kind: PivotReportRefusal['kind']): PivotReportRefusal {
    return Object.freeze({ kind, message: 'No.' });
}

describe('ExPivot\'s Find over the report (ADR-0332, ADR-0333)', () => {
    it('ADR-0332 §1: a step walks the labels as shown, by rows, wrapping, and backward the other way', async () => {
        const { grid } = mount({ source: local(), layout: regionThenDesk });
        await settled();
        const label = elementAt(grid.current.columns, 0).name;
        expect(await findStepOf(grid, 'rates', cellAt(0, 0))).toEqual({ found: true, row: 2, column: label });
        expect(await findStepOf(grid, 'rates', cellAt(2, 0))).toEqual({ found: true, row: 5, column: label });
        expect(await findStepOf(grid, 'rates', cellAt(5, 0))).toEqual({ found: true, row: 2, column: label });
        expect(await findStepOf(grid, 'rates', cellAt(2, 0), { backward: true })).toEqual({ found: true, row: 5, column: label });
        expect(await findStepOf(grid, 'Asia', cellAt(0, 0))).toEqual({ found: false });
    });

    it('ADR-0332 §1: a value is found by the text the report shows, and a selection keeps the step inside it', async () => {
        const { grid } = mount({ source: local(), layout: regionThenDesk });
        await settled();
        const label = elementAt(grid.current.columns, 0).name;
        expect(await findStepOf(grid, '30', undefined)).toEqual({ found: true, row: 0, column: elementAt(grid.current.columns, 1).name });
        // Whole cell: "2" is none of 20, 12 and 42.
        expect(await findStepOf(grid, '2', undefined, { wholeCell: true })).toEqual({ found: false });
        // Within rows 3 to 6, the one Rates is US's, which finds itself.
        const scope = [Object.freeze({ topRow: 3, leftColumn: 0, rowCount: 4, columnCount: 2 })];
        expect(await findStepOf(grid, 'rates', cellAt(3, 0), { scope })).toEqual({ found: true, row: 5, column: label });
        expect(await findStepOf(grid, 'rates', cellAt(5, 0), { scope })).toEqual({ found: true, row: 5, column: label });
    });

    it('ADR-0470 §7: the report grid\'s source lists every match over the report as shown, a page at a time', async () => {
        const { grid } = mount({ source: local(), layout: regionThenDesk });
        await settled();
        const { source, columns } = grid.current;
        if (source?.findAll === undefined) throw new Error('The report grid was handed a source that does not list.');
        const ask = (start: number, count: number) => source.findAll?.(Object.freeze({
            text: 'rates', matchCase: false, wholeCell: false, columns: columns.map(column => column.name),
            rowSequenceVersion: source.snapshot().rowSequenceVersion, start, count,
        }), new AbortController().signal);
        const label = elementAt(columns, 0).name;
        expect(await ask(0, 10)).toMatchObject({ total: 2, matches: [{ row: 2, column: label, text: 'Rates' }, { row: 5, column: label, text: 'Rates' }] });
        expect(await ask(1, 1)).toMatchObject({ total: 2, matches: [{ row: 5 }] });
    });

    it('ADR-0332 §4: the painted matches are judged by the rule the step finds by, over the same text', async () => {
        const { grid } = mount({ source: local(), layout: regionThenDesk });
        await settled();
        const { source, columns, findMatch } = grid.current;
        if (source === undefined || findMatch === undefined) throw new Error('The report grid was handed no match rule.');
        const rows = await source.rows({ start: 0, count: 7 }, new AbortController().signal);
        const pattern = Object.freeze({ text: 'rates', matchCase: false, wholeCell: false });
        const marked = rows.flatMap((row, r) => columns.flatMap((column, c) => (findMatch(row, column, pattern) ? [`${r},${c}`] : [])));
        expect(marked).toEqual(['2,0', '5,0']);
        expect(findMatch(elementAt(rows, 0), elementAt(columns, 1), Object.freeze({ text: '30', matchCase: false, wholeCell: true }))).toBe(true);
    });

    it('ADR-0332 §2: Ctrl+H on a report opens nothing, and the Pivot Toolbar says why in Excel\'s words', async () => {
        const { grid, root } = mount({ source: local(), layout: regionThenDesk });
        await settled();
        grid.current.onRefused?.({ kind: 'find', reason: 'notFound' });
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe('');
        grid.current.onRefused?.({ kind: 'find', reason: 'replaceUnavailable' });
        expect(root.querySelector('.ex-pivot-refusal-notice')?.textContent).toBe('Cannot change this part of a PivotTable report.');
    });

    it('ADR-0332 §1: a step the source cannot answer is given up, never answered "no match"', async () => {
        const metadata = { version: 'v1', rowCount: 2, labelColumns: [{ name: 'L' }], valueColumns: [] } as unknown as PivotReportMetadata;
        const request: GridFindRequest = Object.freeze({
            text: 'x', matchCase: false, wholeCell: false, backward: false, columns: ['L'], rowSequenceVersion: 0,
        });
        const signal = new AbortController().signal;
        const cells = [[{ text: 'x', isNumber: false }], [{ text: 'y', isNumber: false }]];
        // The rows each query asks for, as a source holding the report answers them.
        const rowsAsked = (query: PivotReportCopyQuery): typeof cells => {
            const range = elementAt(query.ranges, 0);
            return cells.slice(range.top, range.bottom + 1);
        };
        const answered = (version: string, rows: (query: PivotReportCopyQuery) => typeof cells): PivotReportSource =>
            copyingWith(query => ({ version, blocks: [{ headers: ['L'], rows: rows(query) }] }));
        expect(await findInReport(copyingWith(() => ({ version: 'v1', blocks: [], refusal: refusalOf('reportVersionNotHeld') })), metadata, request, signal))
            .toEqual({ kind: 'notHeld' });
        expect(await findInReport(copyingWith(() => ({ version: 'v1', blocks: [], refusal: refusalOf('sourceRefused') })), metadata, request, signal))
            .toEqual({ kind: 'refused', refusal: refusalOf('sourceRefused') });
        expect(await findInReport(answered('v2', rowsAsked), metadata, request, signal)).toEqual({ kind: 'invalid' });
        expect(await findInReport(answered('v1', () => cells.slice(1)), metadata, request, signal)).toEqual({ kind: 'invalid' });
        expect(await findInReport(answered('v1', rowsAsked), metadata, request, signal))
            .toEqual({ kind: 'answered', answer: { found: true, row: 0, column: 'L' } });
    });

    it('ADR-0332 §1: a step from the start reads the report once, from its first row, and a selection\'s step only its rows', async () => {
        const metadata = { version: 'v1', rowCount: 100, labelColumns: [{ name: 'L' }], valueColumns: [] } as unknown as PivotReportMetadata;
        const asked: PivotReportRange[] = [];
        const source = copyingWith(query => {
            const range = elementAt(query.ranges, 0);
            asked.push(range);
            const rows = Array.from({ length: range.bottom - range.top + 1 }, (_, i) => [{ text: range.top + i === 70 ? 'x' : 'y', isNumber: false }]);
            return { version: 'v1', blocks: [{ headers: ['L'], rows }] };
        });
        const request: GridFindRequest = Object.freeze({
            text: 'x', matchCase: false, wholeCell: false, backward: false, columns: ['L'], rowSequenceVersion: 0,
        });
        const signal = new AbortController().signal;
        expect(await findInReport(source, metadata, request, signal)).toEqual({ kind: 'answered', answer: { found: true, row: 70, column: 'L' } });
        expect(asked).toEqual([{ top: 0, left: 0, bottom: 99, right: 0 }]);
        asked.length = 0;
        const scope = [Object.freeze({ topRow: 60, leftColumn: 0, rowCount: 20, columnCount: 1 })];
        expect(await findInReport(source, metadata, { ...request, from: cellAt(60, 0), scope }, signal))
            .toEqual({ kind: 'answered', answer: { found: true, row: 70, column: 'L' } });
        expect(asked).toEqual([{ top: 61, left: 0, bottom: 79, right: 0 }]);
        // Nothing found: the walk wraps to the Focus's row and reads that row alone again.
        asked.length = 0;
        expect(await findInReport(source, metadata, { ...request, text: 'z', from: cellAt(60, 0), scope }, signal))
            .toEqual({ kind: 'answered', answer: { found: false } });
        expect(asked).toEqual([{ top: 61, left: 0, bottom: 79, right: 0 }, { top: 60, left: 0, bottom: 60, right: 0 }]);
    });

    it('ADR-0470 §7: a Find All reads the report to its end in blocks, by rows across the request\'s columns, within the scope, and pages what it found', async () => {
        const metadata = { version: 'v1', rowCount: 30_000, labelColumns: [{ name: 'L' }], valueColumns: [{ name: 'V' }] } as unknown as PivotReportMetadata;
        const asked: PivotReportRange[] = [];
        const source = copyingWith(query => {
            const range = elementAt(query.ranges, 0);
            asked.push(range);
            const rows = Array.from({ length: range.bottom - range.top + 1 }, (_, i) => {
                const row = range.top + i;
                return [{ text: row % 10_000 === 7 ? 'x' : 'y', isNumber: false }, { text: row === 7 ? 'x1' : '2', isNumber: true }];
            });
            return { version: 'v1', blocks: [{ headers: ['L', 'V'], rows }] };
        });
        const request = Object.freeze({ text: 'x', matchCase: false, wholeCell: false, columns: ['L', 'Other', 'V'], rowSequenceVersion: 3 });
        const signal = new AbortController().signal;
        const read = await findAllInReport(source, metadata, request, signal);
        if (read.kind !== 'answered') throw new Error(`The report answered: ${read.kind}.`);
        expect(asked).toEqual([{ top: 0, left: 0, bottom: 9_999, right: 1 }, { top: 10_000, left: 0, bottom: 19_999, right: 1 }, { top: 20_000, left: 0, bottom: 29_999, right: 1 }]);
        const page = read.matches.page(0, 100, 3);
        expect(page.total).toBe(4);
        expect(page.matches).toEqual([{ row: 7, column: 'L', text: 'x' }, { row: 7, column: 'V', text: 'x1' }, { row: 10_007, column: 'L', text: 'x' }, { row: 20_007, column: 'L', text: 'x' }]);
        expect(read.matches.page(3, 2, 3).matches).toEqual([{ row: 20_007, column: 'L', text: 'x' }]);
        expect(() => read.matches.page(-1, 2, 3)).toThrow(RangeError);
        asked.length = 0;
        const scope = [Object.freeze({ topRow: 5, leftColumn: 2, rowCount: 10, columnCount: 1 })];
        const scoped = await findAllInReport(source, metadata, { ...request, scope }, signal);
        if (scoped.kind !== 'answered') throw new Error(`The report answered: ${scoped.kind}.`);
        expect(scoped.matches.page(0, 10, 3).matches).toEqual([{ row: 7, column: 'V', text: 'x1' }]);
        expect(asked).toEqual([{ top: 5, left: 0, bottom: 14, right: 1 }]);
        expect(await findAllInReport(copyingWith(() => ({ version: 'v1', blocks: [], refusal: refusalOf('reportVersionNotHeld') })), metadata, request, signal))
            .toEqual({ kind: 'notHeld' });
    });
});

// The errors thrown on their own, in a microtask, as a page would see them reported, until `stop`.
function reportedErrors(): { readonly thrown: unknown[]; readonly stop: () => void } {
    const thrown: unknown[] = [];
    const queue = globalThis.queueMicrotask;
    const reported = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => {
        queue(() => {
            try {
                task();
            } catch (error) { // oxlint-disable-line ex-grid/no-catch -- what a page would see reported, kept for the test to read
                thrown.push(error);
            }
        });
    });
    return { thrown, stop: () => { reported.mockRestore(); } };
}

// A button of a Chrome's standing part, handed in by its ref.
function chromeButton(label: string, ref: (element: HTMLElement | null) => void, pressed: () => void): HTMLButtonElement {
    const made = document.createElement('button');
    made.type = 'button';
    made.textContent = label;
    made.addEventListener('click', pressed);
    ref(made);
    return made;
}

// A Chrome's toolbar and band, drawn as a framework draws them: again at each change, each control and anchor handed in
// by its ref.
function chromeToolbar(slot: HTMLElement, context: PivotToolbarSlotContext): () => void {
    const draw = (): void => {
        const view = context.view();
        const band = document.createElement('div');
        context.anchor('report-filters')(band);
        const layout = document.createElement('span');
        layout.className = 'chrome-layout';
        layout.append(chromeButton(view.layoutMenu.label, context.control('layout'), context.toggleLayoutMenu));
        context.anchor('layout')(layout);
        slot.replaceChildren(band, layout, chromeButton(view.fieldList.label, context.control('field-list'), context.toggleFieldList));
    };
    draw();
    return context.subscribe(draw);
}

function chromeBand(slot: HTMLElement, context: PivotReportFiltersSlotContext): () => void {
    const draw = (): void => {
        slot.replaceChildren(...context.view().filters.map(filter => {
            const at = document.createElement('span');
            at.className = 'chrome-filter';
            at.append(chromeButton(filter.summary, context.control(filter.field), () => { context.toggle(filter.field); }));
            at.lastElementChild?.setAttribute('aria-label', filter.buttonLabel);
            context.anchor(filter.field)(at);
            return at;
        }));
    };
    draw();
    return context.subscribe(draw);
}

// A Chrome's toolbar whose framework takes its elements back after the pivot has drawn the built-in markup in their
// place.
function lettingGoLate(slot: HTMLElement, context: PivotToolbarSlotContext): () => void {
    const stop = chromeToolbar(slot, context);
    return () => {
        stop();
        queueMicrotask(() => {
            context.control('layout')(null);
            context.anchor('layout')(null);
        });
    };
}

// A Chrome's Show Details dialog: a section its records stand in, and Close.
function chromeDialog(slot: HTMLElement, context: PivotDetailsDialogSlotContext): () => void {
    const records = document.createElement('section');
    context.anchor('records')(records);
    const close = chromeButton(context.view().closeLabel, context.control('close'), context.close);
    close.className = 'chrome-close';
    slot.replaceChildren(records, close);
    return () => undefined;
}

// A Field List drawn as a design system draws a menu's opener: the anchor is the button's sibling, not its parent.
// Each entry is kept from one drawing to the next, as a framework keeps a keyed element.
function sideAnchoredList(slot: HTMLElement, context: PivotFieldListSlotContext): () => void {
    const kept = new Map<string, HTMLElement>();
    const draw = (): void => {
        slot.replaceChildren(...context.view().areas.flatMap(placed => placed.entries.map(each => {
            const standing = kept.get(each.key);
            if (standing !== undefined) return standing;
            const at = document.createElement('div');
            const anchor = document.createElement('span');
            at.append(chromeButton(each.caption, context.control(each.key), () => { context.openMenu(each.entry); }), anchor);
            context.anchor(each.key)(anchor);
            kept.set(each.key, at);
            return at;
        })));
    };
    draw();
    return context.subscribe(draw);
}

// A Chrome's toolbar that hands in Layout ▾ and no anchor around it.
function unanchoredToolbar(slot: HTMLElement, context: PivotToolbarSlotContext): () => void {
    slot.append(chromeButton('Layout', context.control('layout'), context.toggleLayoutMenu));
    return () => undefined;
}

describe('ExPivot\'s Chrome slots (ADR-0390)', () => {
    it('ADR-0390: a chrome naming a slot the pivot does not have, or a slot that is not a mount function, is refused by name', () => {
        // Handed as an untyped caller may hand them.
        const unknownSlot: unknown = { ribbon: () => () => undefined };
        const notMount: unknown = { menu: 'Mantine' };
        expect(() => mount({ source: local(), chrome: unknownSlot as NonNullable<PivotViewOptions['chrome']> })).toThrow(/no slot 'ribbon'/);
        expect(() => mount({ source: local(), chrome: notMount as NonNullable<PivotViewOptions['chrome']> })).toThrow(/chrome\.menu is a mount function/);
    });

    it('ADR-0390: the Chrome\'s grid slots dress the report\'s grid and Show Details\' grids', async () => {
        const gridChrome = { cellMessage: () => () => undefined };
        const { grid } = mount({ source: local(), layout: byRegionAndDesk, chrome: { grid: gridChrome } });
        await settled();
        expect(grid.current.chrome).toBe(gridChrome);
        await doubleClick(grid, 0, 3);
        expect(defined(grid.detailsShown[0], 'a details grid').options.chrome).toBe(gridChrome);
    });

    it('ADR-0390, spine rule 6: a menu\'s contents are mounted once and told each change; a request for the keyboard mounts them again; nothing they call reaches the pivot once it closed', async () => {
        const contexts: PivotMenuSlotContext[] = [];
        let cleanups = 0;
        const drawMenu = (slot: HTMLElement, context: PivotMenuSlotContext): (() => void) => {
            contexts.push(context);
            slot.textContent = context.view().commands.map(each => each.label).join('|');
            return () => { cleanups++; };
        };
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, chrome: { menu: drawMenu }, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const layout = layoutButton(root);
        layout.click();
        // Mounted as it opened, and again for the keyboard the opening owes.
        expect(contexts.map(context => context.focusRequest)).toEqual([0, 1]);
        const frame = root.querySelector<HTMLElement>('.ex-pivot-popup[role=menu]');
        if (frame === null) throw new Error('The Layout menu did not open.');
        expect([frame.getAttribute('aria-label'), frame.querySelector('[data-ex-pivot-slot=menu]')?.textContent.split('|')[9]]).toEqual(['Layout', 'Show in Tabular Form']);
        const held = defined(contexts.at(-1), 'the contents\' context');
        const tabular = defined(held.view().commands.find(each => each.label === 'Show in Tabular Form'), 'Tabular Form');
        tabular.invoke();
        await settled();
        expect([root.querySelector('.ex-pivot-popup'), changed.at(-1)?.form, cleanups, document.activeElement]).toEqual([null, 'tabular', 2, layout]);
        // Called again once the menu has closed, the command and the close reach nothing.
        const asked = changed.length;
        tabular.invoke();
        held.close();
        await settled();
        expect(changed.length).toBe(asked);
    });

    it('ADR-0390, ADR-0061: a Chrome\'s toolbar and band stand in place of the built-in markup, their popups open in the anchors they hand in, and the keyboard comes back to the buttons they hand in', async () => {
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region'], values: ['Amount'], filters: ['Desk'] }), chrome: { toolbar: chromeToolbar, reportFilters: chromeBand } });
        await settled();
        expect([root.querySelector('.ex-pivot-toolbar'), root.querySelector('.ex-pivot-filters')]).toEqual([null, null]);
        const layout = shownIn(root, '.chrome-layout button');
        layout.click();
        const layoutMenu = shownIn(root, '.chrome-layout .ex-pivot-popup[role=menu]');
        layoutMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, layout]);
        const filter = shownIn(root, '[data-ex-pivot-slot=reportFilters] .chrome-filter button');
        expect([filter.textContent, filter.getAttribute('aria-label')]).toEqual(['(All)', 'Filter Desk']);
        filter.click();
        await settled();
        shownIn(root, '.chrome-filter .ex-pivot-popup[role=dialog] .ex-pivot-cancel').click();
        expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, shownIn(root, '.chrome-filter button')]);
    });

    it('ADR-0390: a Chrome\'s toolbar taken away hands the built-in one its buttons, even where the Chrome lets go of its own late', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion, chrome: { toolbar: lettingGoLate } };
        const { root, view } = mount(options);
        await settled();
        view.update({ ...options, chrome: {} });
        await settled();
        const layout = layoutButton(root);
        layout.click();
        shownIn(root, '.ex-pivot-toolbar-anchor .ex-pivot-popup[role=menu]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect([root.querySelector('[data-ex-pivot-slot=toolbar]'), document.activeElement]).toEqual([null, layout]);
    });

    it('ADR-0390: contents that let go of their buttons late take nothing of the contents drawn after them', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion, chrome: { toolbar: lettingGoLate } };
        const { root, view } = mount(options);
        await settled();
        view.update({ ...options, chrome: { toolbar: chromeToolbar } });
        await settled();
        shownIn(root, '.chrome-layout button').click();
        shownIn(root, '.chrome-layout .ex-pivot-popup[role=menu]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect([root.querySelector('.ex-pivot-popup'), document.activeElement]).toEqual([null, shownIn(root, '.chrome-layout button')]);
    });

    it('ADR-0390: a Stale Report notice that cannot be drawn as the report goes stale is thrown on its own, not into the source, and the built-in notice stands', async () => {
        const { thrown, stop } = reportedErrors();
        try {
            const live = liveServer();
            const answersNothing: unknown = { staleReport: Object };
            const { root } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, locale: 'en-US', chrome: answersNothing as NonNullable<PivotViewOptions['chrome']> });
            await settled();
            live.fail(true);
            live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
            await settled();
            expect([thrown.map(String), root.querySelector('.ex-pivot-stale-notice')?.isConnected]).toEqual([[expect.stringMatching(/chrome\.staleReport answered object/)], true]);
        } finally {
            stop();
        }
    });

    it('ADR-0390, ADR-0059: Show Details\' tabs and dialog a Chrome cannot draw are thrown on their own, and the built-in ones stand, holding the keyboard', async () => {
        const { thrown, stop } = reportedErrors();
        try {
            const answersNothing: unknown = { detailsTabs: Object, detailsDialog: Object };
            const options: PivotViewOptions = { source: local(), layout: byRegionAndDesk, chrome: answersNothing as NonNullable<PivotViewOptions['chrome']> };
            const { root, grid, view } = mount(options);
            await settled();
            await doubleClick(grid, 0, 3);
            expect([tabTitles(root), document.activeElement?.getAttribute('aria-selected')]).toEqual([['PivotTable', 'Details: EU / Rates*'], 'true']);
            view.update({ ...options, detailsView: 'dialog' });
            await doubleClick(grid, 0, 3);
            expect([document.activeElement?.className, thrown.map(String)]).toEqual([
                'ex-pivot-close', [expect.stringMatching(/chrome\.detailsTabs answered object/), expect.stringMatching(/chrome\.detailsDialog answered object/)],
            ]);
        } finally {
            stop();
        }
    });

    it('ADR-0390, ADR-0059: a dialog the Consumer opens with contents that cannot be drawn stands built in, Close holding the keyboard, before they are refused', async () => {
        const handedBack: PivotShowDetailsEvent[] = [];
        const answersNothing: unknown = { detailsDialog: Object };
        const { view, root, grid } = mount({
            source: local(), layout: byRegionAndDesk, detailsView: 'dialog', chrome: answersNothing as NonNullable<PivotViewOptions['chrome']>, onShowDetails: event => handedBack.push(event),
        });
        await settled();
        await doubleClick(grid, 0, 3);
        expect(() => { view.openDetails(defined(handedBack[0], 'the records heard')); }).toThrow(/chrome\.detailsDialog answered object/);
        expect([root.querySelector('.ex-pivot-dialog .ex-pivot-dialog-records') !== null, document.activeElement?.className]).toEqual([true, 'ex-pivot-close']);
    });

    it('ADR-0390, ADR-0059: a dialog whose contents a Chrome takes over, and gives back, keeps the keyboard on Close and its records where Close stands', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegionAndDesk, detailsView: 'dialog' };
        const { view, root, grid } = mount(options);
        await settled();
        await doubleClick(grid, 0, 3);
        view.update({ ...options, chrome: { detailsDialog: chromeDialog } });
        await settled();
        expect([document.activeElement?.className, root.querySelector('.ex-pivot-dialog section .ex-pivot-dialog-records') !== null, grid.detailsShown.length]).toEqual(['chrome-close', true, 1]);
        view.update(options);
        await settled();
        expect([document.activeElement?.className, root.querySelector('.ex-pivot-dialog-content .ex-pivot-dialog-records') !== null, grid.detailsShown.length]).toEqual(['ex-pivot-close', true, 1]);
        shownIn(root, '.ex-pivot-close').click();
        expect([root.querySelector('.ex-pivot-dialog'), grid.detailsShown]).toEqual([null, []]);
    });

    it('ADR-0204: a control owed the keyboard does not take it once a press elsewhere has moved the keyboard on', () => {
        const root = document.createElement('div');
        document.body.append(root);
        const parts = new PartElements(root);
        const retry = document.createElement('button');
        parts.focus('retry');
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        root.append(retry);
        parts.handInControl('retry', retry);
        const unasked = document.activeElement;
        parts.focus('retry');
        expect([unasked === retry, document.activeElement === retry]).toEqual([false, true]);
        parts.dispose();
        root.remove();
    });

    it('ADR-0410 section 5: a control owed the keyboard still takes it after closing contents handed the keyboard to the grid', () => {
        const root = document.createElement('div');
        document.body.append(root);
        const parts = new PartElements(root);
        const grid = document.createElement('div');
        grid.tabIndex = 0;
        const entry = document.createElement('button');
        root.append(grid, entry);
        parts.focus('entry');
        parts.keepingOwed(() => { grid.focus(); });
        const meanwhile = document.activeElement;
        parts.handInControl('entry', entry);
        const given = document.activeElement;
        // Moved by the user, it is the user's.
        parts.focus('later');
        grid.focus();
        parts.handInControl('later', entry);
        expect([meanwhile === grid, given === entry, document.activeElement === grid]).toEqual([true, true, true]);
        parts.dispose();
        root.remove();
    });

    it('ADR-0350 section 6: the document is heard only while a control is owed the keyboard, and not once it is given', () => {
        const root = document.createElement('div');
        document.body.append(root);
        const added: string[] = [];
        const removed: string[] = [];
        const add = vi.spyOn(document, 'addEventListener').mockImplementation(function (this: Document, type: string, listener, options) {
            added.push(type);
            if (typeof options === 'object') options.signal?.addEventListener('abort', () => { removed.push(type); });
            EventTarget.prototype.addEventListener.call(this, type, listener, options);
        });
        try {
            const parts = new PartElements(root);
            const heardIdle = added.length;
            parts.focus('retry');
            parts.focus('retry');
            const heardOwed = [...added];
            const retry = document.createElement('button');
            root.append(retry);
            parts.handInControl('retry', retry);
            expect([heardIdle, heardOwed, removed, document.activeElement === retry]).toEqual([0, ['focusin', 'pointerdown'], ['focusin', 'pointerdown'], true]);
            parts.dispose();
        } finally {
            add.mockRestore();
            root.remove();
        }
    });

    it('ADR-0390: a toolbar that cannot be drawn is refused by name once and the built-in one stands; one that hands in no anchor for Layout ▾ is refused as it is pressed', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { root, view } = mount(options);
        await settled();
        const answersNothing: unknown = { toolbar: Object };
        const refused = { ...options, chrome: answersNothing as NonNullable<PivotViewOptions['chrome']> };
        expect(() => { view.update(refused); }).toThrow(/chrome\.toolbar answered object/);
        // The built-in toolbar stands through each draw after, the keyboard staying on it.
        layoutButton(root).focus();
        tick(root, 'Desk');
        await settled();
        expect([root.querySelector('[data-ex-pivot-slot=toolbar]'), document.activeElement]).toEqual([null, layoutButton(root)]);
        view.update({ ...options, chrome: { toolbar: unanchoredToolbar } });
        expect(() => { shownIn(root, '[data-ex-pivot-slot=toolbar] button').click(); }).toThrow(/hands in no anchor 'layout'/);
        expect([root.querySelector('.ex-pivot-popup'), root.querySelector('.ex-pivot-backdrop')]).toEqual([null, null]);
    });

    it('ADR-0390: a pivot whose Chrome cannot be drawn as it is made is not made: nothing of it stays to hear the source', () => {
        const answersNothing: unknown = { staleReport: Object, toolbar: Object };
        const root = document.createElement('div');
        document.body.append(root);
        expect(() => new PivotView(root, { source: local(), chrome: answersNothing as NonNullable<PivotViewOptions['chrome']> }, new GridStandIn().mount)).toThrow(/chrome\.toolbar answered object/);
        expect([root.childElementCount, root.classList.contains('ex-pivot')]).toEqual([0, false]);
    });

    it('ADR-0390, ADR-0067: a Chrome\'s Stale Report notice stands in the pivot\'s live region while the report is stale, and Retry it hands in passes the keyboard on as the built-in one does', async () => {
        const live = liveServer();
        let views: PivotStaleReportView[] = [];
        const drawStale = (slot: HTMLElement, context: PivotStaleReportSlotContext): (() => void) => {
            const retry = document.createElement('button');
            retry.className = 'chrome-retry';
            retry.addEventListener('click', context.retry);
            context.control('retry')(retry);
            const draw = (): void => {
                const view = context.view();
                views.push(view);
                retry.textContent = view.retry.label;
                retry.disabled = !view.retry.enabled;
            };
            draw();
            slot.append(retry);
            return context.subscribe(draw);
        };
        const { root } = mount({ source: live.source, layout: byRegion, redrawInterval: 0, locale: 'en-US', chrome: { staleReport: drawStale } });
        await settled();
        live.fail(true);
        live.move([...trades, { region: 'US', desk: 'FX', amount: 100 }]);
        await settled();
        expect([root.querySelector('.ex-pivot-stale-notice'), views.at(-1)?.reason]).toEqual([null, 'the source could not answer: The server is down.']);
        expect(shownIn(root, '.ex-pivot-stale[role=status] [data-ex-pivot-slot=staleReport]').contains(shownIn(root, '.chrome-retry'))).toBe(true);
        live.fail(false);
        const release = live.hold();
        const retry = shownIn(root, '.chrome-retry');
        retry.focus();
        retry.click();
        await settled();
        expect([views.at(-1)?.retry.enabled, document.activeElement?.classList.contains('ex-pivot-field-list-toggle')]).toEqual([false, true]);
        views = [];
        release();
        await settled();
        expect(root.querySelector('[data-ex-pivot-slot=staleReport]')).toBeNull();
    });

    it('ADR-0390: a panel whose contents cannot be drawn closes, and the slot is named', async () => {
        // Object answers the slot it is handed, where a mount function answers its cleanup.
        const chrome: unknown = { valueFieldSettings: Object };
        const { root } = mount({ source: local(), layout: byRegion, chrome: chrome as NonNullable<PivotViewOptions['chrome']> });
        await settled();
        entryButton(root, 'values', 0).click();
        expect(() => { command(root, 'Value Field Settings…').click(); }).toThrow(/chrome\.valueFieldSettings answered object/);
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
    });

    it('ADR-0390, ADR-0039, ADR-0204: a popup of the contents\' own keeps its panel while the keyboard is in it, and a focus asked once the keyboard left the pivot is not taken', async () => {
        const contexts: PivotValueFieldSettingsSlotContext[] = [];
        const outside = document.createElement('input');
        const drawPanel = (slot: HTMLElement, context: PivotValueFieldSettingsSlotContext): (() => void) => {
            contexts.push(context);
            const caption = document.createElement('input');
            slot.append(caption);
            if (context.focusRequest > 0) context.takeFocus(caption);
            return () => { caption.remove(); };
        };
        document.body.append(outside);
        const { root } = mount({ source: local(), layout: byRegion, chrome: { valueFieldSettings: drawPanel } });
        await settled();
        entryButton(root, 'values', 0).click();
        command(root, 'Value Field Settings…').click();
        const held = defined(contexts.at(-1), 'the contents\' context');
        const caption = panel(root).querySelector('input');
        if (caption === null) throw new Error('The contents drew no caption.');
        expect(document.activeElement).toBe(caption);
        // A select's list, drawn on the page's body as a design system draws it, takes the keyboard while it is open.
        held.innerPopupChanged(true);
        outside.focus();
        expect(root.querySelector('.ex-pivot-popup')).not.toBeNull();
        held.innerPopupChanged(false);
        // The request answered, a focus the contents ask for later leaves the keyboard where the user put it.
        held.takeFocus(caption);
        expect(document.activeElement).toBe(outside);
    });

    it('ADR-0061: a Chrome\'s entry button that stands beside its anchor is inside its open menu: focus on it keeps the menu, a press closes it', async () => {
        const elsewhere = document.createElement('button');
        const { root } = mount({ source: local(), layout: byRegion, chrome: { fieldList: sideAnchoredList } });
        await settled();
        root.append(elsewhere);
        // Drawn again at each change, so the button is found again each time.
        const region = (): HTMLButtonElement => {
            const found = [...root.querySelectorAll<HTMLButtonElement>('[data-ex-pivot-slot=fieldList] button')].find(button => button.textContent === 'Region');
            if (found === undefined) throw new Error('The Field List drew no entry for Region.');
            return found;
        };
        const menuShown = (): boolean => root.querySelector('.ex-pivot-popup[role=menu]') !== null;
        region().click();
        expect(menuShown()).toBe(true);
        // The keyboard handed back to the opener, as a design system's menu does, leaves the menu open.
        region().focus();
        expect(document.activeElement).toBe(region());
        region().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(menuShown()).toBe(true);
        // The press on it closes the menu standing under it, as the built-in entry's does.
        region().click();
        expect(menuShown()).toBe(false);
        region().click();
        expect(menuShown()).toBe(true);
        elsewhere.focus();
        expect(menuShown()).toBe(false);
    });
});

describe('ExPivot\'s options', () => {
    it('ADR-0059: a layout this pivot raised is never asked for when handed back, and a copy of an earlier one is', async () => {
        const changed: PivotLayout[] = [];
        const options: PivotViewOptions = { source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) };
        const { root, view } = mount(options);
        await settled();
        tick(root, 'Desk');
        await settled();
        tick(root, 'Region');
        await settled();
        const [both, deskOnly] = changed;
        if (both === undefined || deskOnly === undefined) throw new Error('Two layouts were raised.');
        // Bound back, however late: the pivot's own layout, which asks nothing, as the Razor component's.
        view.update({ ...options, layout: both });
        await settled();
        expect(view.shownLayout).toBe(deskOnly);
        // An undo hands in a layout of the Consumer's own making.
        const undone = createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] });
        view.update({ ...options, layout: undone });
        await settled();
        expect(view.shownLayout).toBe(undone);
    });

    it('ADR-0370 section 10: the user\'s move asked again under a new locale is still the user\'s, raised once shown in that locale', async () => {
        const changed: PivotLayout[] = [];
        const options: PivotViewOptions = { source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) };
        const { root, view, grid } = mount(options);
        await settled();
        tick(root, 'Desk');
        view.update({ ...options, locale: 'de-DE' });
        await settled();
        expect(changed.map(layout => layout.rows.map(p => p.field))).toEqual([['Region', 'Desk']]);
        expect(grid.current.locale).toBe('de-DE');
    });

    it('ADR-0059: layouts this pivot raised, handed back late and in turn, ask for nothing', async () => {
        const changed: PivotLayout[] = [];
        const options: PivotViewOptions = { source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) };
        const { root, view } = mount(options);
        await settled();
        tick(root, 'Desk');
        await settled();
        tick(root, 'Region');
        await settled();
        const [both, deskOnly] = changed;
        if (both === undefined || deskOnly === undefined) throw new Error('Two layouts were raised.');
        view.update({ ...options, layout: both });
        view.update({ ...options, layout: deskOnly });
        await settled();
        expect(view.shownLayout).toBe(deskOnly);
        expect(changed).toHaveLength(2);
    });

    it('ADR-0059, spine rule 6: a layout raised, handed back while the user\'s newer move is out, does not undo that move', async () => {
        const changed: PivotLayout[] = [];
        const options: PivotViewOptions = { source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) };
        const { root, view } = mount(options);
        await settled();
        tick(root, 'Desk');
        await settled();
        const [both] = changed;
        if (both === undefined) throw new Error('A layout was raised.');
        tick(root, 'Region');
        view.update({ ...options, layout: both });
        await settled();
        expect(view.shownLayout.rows.map(p => p.field)).toEqual(['Desk']);
    });

    it('ADR-0370 section 3: a field moved into Values is named when the question it went with is refused', async () => {
        const refused: (readonly string[])[] = [];
        const { root } = mount({ source: server(), layout: createPivotLayout({ values: ['Amount'] }), maxLeaves: 1, onRefused: event => refused.push(event.fields) });
        await settled();
        drag(field(root, 'Desk'), 'dragstart');
        drag(area(root, 'values'), 'dragenter');
        drag(area(root, 'values'), 'drop');
        drag(field(root, 'Region'), 'dragstart');
        drag(area(root, 'rows'), 'dragenter');
        drag(area(root, 'rows'), 'drop');
        await settled();
        expect(refused).toEqual([['Desk', 'Region']]);
    });

    it('ADR-0059: a layout naming a field the source does not offer is refused, and the pivot stays as it was', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { view } = mount(options);
        await settled();
        const wrong = createPivotLayout({ rows: ['Customer'], values: ['Amount'] });
        expect(() => { view.update({ ...options, layout: wrong }); }).toThrow(/Customer/);
        expect(() => { view.update({ ...options, layout: wrong }); }).toThrow(/Customer/);
        view.update(options);
        await settled();
        expect(view.shownLayout).toBe(byRegion);
    });

    it('ADR-0013: a row height handed in reaches the report grid at once', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { view, grid } = mount(options);
        await settled();
        view.update({ ...options, rowHeight: 32 });
        expect(grid.current.rowHeight).toBe(32);
    });

    it('ADR-0059: a new source leaves the rows on screen readable until its answer replaces them', async () => {
        const many = Array.from({ length: 1200 }, (_, i): Trade => ({ region: `Region ${i}`, desk: 'Rates', amount: i }));
        const options: PivotViewOptions = { source: new RecordPivotSource(many, fields), layout: byRegion };
        const { view, grid } = mount(options);
        await settled();
        const before = grid.current.source;
        if (before === undefined) throw new Error('The grid was handed no source.');
        const next = new HeldSource();
        view.update({ ...options, source: next });
        // Rows past the first answer's are asked of the report source that answered it, and come.
        const rows = await before.rows({ start: 600, count: 10 }, new AbortController().signal);
        expect(rows).toHaveLength(10);
        expect(rows.map(row => row.labels[0]?.text?.slice(0, 7))).toEqual(Array.from({ length: 10 }, () => 'Region '));
        next.held.splice(0).forEach(release => { release(); });
        await settled();
        expect(grid.current.source).not.toBe(before);
    });
});

describe('browserPivotLocale', () => {
    it('ADR-0370 section 10: the first of the browser\'s languages the pivot writes in, never another standing in for one', () => {
        expect(browserPivotLocale(['xx-YY', 'de-DE'])).toBe('de-DE');
        expect(browserPivotLocale(['EN-us'])).toBe('en-US');
        // Latin American Spanish is not written as Spain's, which groups thousands with a point.
        expect(browserPivotLocale(['es-419', 'en-US'])).toBe('en-US');
    });

    it('ADR-0370 section 10: a browser with none of the pivot\'s languages is refused, saying to pass locale', () => {
        expect(() => browserPivotLocale(['xx-YY'])).toThrow(/pass locale/);
    });
});

// A touch pointer event on `target`, as a finger makes one.
function touchOn(target: Element, type: string, pointerId = 3): PointerEvent {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId, clientX: 10, clientY: 10 });
    target.dispatchEvent(event);
    return event;
}

// A field's or an entry's grip, which a finger drags it by (ADR-0700 section 13).
function grip(item: Element): HTMLElement {
    const found = item.querySelector(':scope > .ex-pivot-grip, :scope > * > .ex-pivot-grip');
    if (!(found instanceof HTMLElement)) throw new TypeError('The item has no grip.');
    return found;
}

describe('the Field List by touch (ADR-0045 Q8/Q12, ADR-0700 section 13)', () => {
    // The element of the pane the finger is over, as the browser would answer.
    let under: Element | null = null;
    function hearPoints(): void {
        vi.spyOn(document, 'elementFromPoint').mockImplementation(() => under);
    }
    afterEach(() => {
        under = null;
        vi.restoreAllMocks();
    });

    it('a finger on a field\'s grip drags it: the Area under the finger is marked, and the lift there drops it as the mouse would', async () => {
        hearPoints();
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const handle = grip(field(root, 'Desk'));
        const down = touchOn(handle, 'pointerdown');
        expect([down.defaultPrevented, field(root, 'Desk').classList.contains('ex-pivot-dragging')]).toEqual([true, true]);
        under = area(root, 'rows');
        touchOn(handle, 'pointermove');
        expect(area(root, 'rows').classList.contains('ex-pivot-drop-target')).toBe(true);
        touchOn(handle, 'pointerup');
        await settled();
        expect(changed.map(layout => layout.rows.map(p => p.field))).toEqual([['Region', 'Desk']]);
        expect(field(root, 'Desk').classList.contains('ex-pivot-dragging')).toBe(false);
    });

    it('ADR-0263: a lift outside the Field List, on the report behind it, drops nothing: the report is no removal target by touch', async () => {
        hearPoints();
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const entry = elementAt([...area(root, 'rows').querySelectorAll('.ex-pivot-entry')], 1);
        const handle = grip(entry);
        touchOn(handle, 'pointerdown');
        under = area(root, 'rows');
        touchOn(handle, 'pointermove');
        under = defined(root.querySelector('.ex-pivot-sheet'), 'the report');
        touchOn(handle, 'pointermove');
        expect(area(root, 'rows').classList.contains('ex-pivot-drop-target')).toBe(false);
        touchOn(handle, 'pointerup');
        await settled();
        expect([changed, root.querySelector('.ex-pivot-dragging')]).toEqual([[], null]);
    });

    it('ADR-0045 Q12: an entry dragged by touch onto the list of fields, the removal target inside the pane, leaves the report', async () => {
        hearPoints();
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const handle = grip(elementAt([...area(root, 'rows').querySelectorAll('.ex-pivot-entry')], 1));
        touchOn(handle, 'pointerdown');
        under = defined(root.querySelector('.ex-pivot-fields'), 'the list of fields');
        touchOn(handle, 'pointermove');
        touchOn(handle, 'pointerup');
        await settled();
        expect(changed.map(layout => layout.rows.map(p => p.field))).toEqual([['Region']]);
    });

    it('ADR-0045 Q20: a second contact or the browser\'s cancellation ends the drag, and nothing is dropped', async () => {
        hearPoints();
        const changed: PivotLayout[] = [];
        const { root } = mount({ source: local(), layout: byRegion, onLayoutChanged: event => changed.push(event.layout) });
        await settled();
        const handle = grip(field(root, 'Desk'));
        touchOn(handle, 'pointerdown');
        under = area(root, 'columns');
        touchOn(handle, 'pointermove');
        touchOn(area(root, 'filters'), 'pointerdown', 4);
        touchOn(handle, 'pointerup');
        touchOn(handle, 'pointerdown');
        touchOn(handle, 'pointermove');
        touchOn(handle, 'pointercancel');
        touchOn(handle, 'pointerup');
        await settled();
        expect([changed, root.querySelector('.ex-pivot-dragging'), root.querySelector('.ex-pivot-drop-target')]).toEqual([[], null, null]);
    });

    it('a mouse on the grip starts nothing of the touch path: the mouse drags the item itself', async () => {
        hearPoints();
        const { root } = mount({ source: local(), layout: byRegion });
        await settled();
        const handle = grip(field(root, 'Desk'));
        const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1 });
        handle.dispatchEvent(down);
        expect([down.defaultPrevented, root.querySelector('.ex-pivot-dragging')]).toEqual([false, null]);
    });
});

/** What the page holds, or a failure naming it. */
function onPage<T>(found: T | null, what: string): T {
    if (found === null) throw new Error(`${what} is not on the page.`);
    return found;
}

/** An element of the page beside the pivot, as a side panel's. */
function sidePanel(): HTMLElement {
    const place = document.createElement('aside');
    document.body.append(place);
    return place;
}

const fieldListIn = (within: HTMLElement): HTMLElement | null => within.querySelector<HTMLElement>('.ex-pivot-field-list');

describe('A Field List at its place on the page (ADR-0784)', () => {
    it('PV-75: the Field List stands in the place given and changes the report from there; taken back, the same list stands beside the report', async () => {
        const place = sidePanel();
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { root, view } = mount({ ...options, fieldListPlace: place });
        await settled();
        const list = onPage(fieldListIn(place), 'the Field List');
        expect([fieldListIn(root), list.classList.contains('ex-pivot-field-list-placed')]).toEqual([null, true]);
        tick(place, 'Desk');
        await settled();
        expect(rowFields(view.shownLayout)).toEqual(['Region', 'Desk']);
        const typedIn = onPage(place.querySelector<HTMLInputElement>('.ex-pivot-search'), 'the search');
        typedIn.focus();
        typedIn.value = 'Reg';
        view.update({ ...options });
        expect([fieldListIn(place), fieldListIn(root) === list, list.classList.contains('ex-pivot-field-list-placed')]).toEqual([null, true, false]);
        expect([document.activeElement === typedIn, typedIn.value]).toEqual([true, 'Reg']);
    });

    it('PV-75: a field menu there takes and gives back the keyboard, and a press or focus elsewhere in the pivot closes it', async () => {
        const place = sidePanel();
        const { root } = mount({ source: local(), layout: byRegion, fieldListPlace: place });
        await settled();
        entryButton(place, 'rows', 0).click();
        expect(menu(place).contains(document.activeElement)).toBe(true);
        menu(place).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(entryButton(place, 'rows', 0));
        entryButton(place, 'rows', 0).click();
        layoutButton(root).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(place.querySelector('.ex-pivot-popup')).toBeNull();
        entryButton(place, 'rows', 0).click();
        field(place, 'Desk').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(place.querySelector('.ex-pivot-popup')).toBeNull();
        // A press on the list closes a menu open from the Pivot Toolbar, whose backdrop a drawer may stand above.
        layoutButton(root).click();
        expect(menu(root)).toBeDefined();
        field(place, 'Desk').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(root.querySelector('.ex-pivot-popup')).toBeNull();
    });

    it('PV-75: an entry dragged from there onto the report is removed, and a drag that goes to neither leaves no Area marked', async () => {
        const place = sidePanel();
        const { root, view } = mount({ source: local(), layout: createPivotLayout({ rows: ['Region', 'Desk'], values: ['Amount'] }), fieldListPlace: place });
        await settled();
        const entry = defined(place.querySelectorAll('.ex-pivot-entry')[1], 'the second entry');
        drag(entry, 'dragstart');
        drag(area(place, 'columns'), 'dragenter');
        expect(place.querySelectorAll('.ex-pivot-drop-target')).toHaveLength(1);
        const leave = new DragEvent('dragleave', { bubbles: true });
        Object.defineProperty(leave, 'relatedTarget', { value: document.body });
        area(place, 'columns').dispatchEvent(leave);
        expect(place.querySelectorAll('.ex-pivot-drop-target')).toHaveLength(0);
        drag(area(place, 'columns'), 'dragenter');
        const sheet = onPage(root.querySelector('.ex-pivot-sheet'), 'the report');
        drag(sheet, 'dragenter');
        expect(place.querySelectorAll('.ex-pivot-drop-target')).toHaveLength(0);
        drag(sheet, 'drop');
        await settled();
        expect(rowFields(view.shownLayout)).toEqual(['Region']);
    });

    it('PV-76: while its place is not on the page the Field List stands nowhere; what the report opens in it waits for the place, then takes the keyboard', async () => {
        const shown: boolean[] = [];
        const options: PivotViewOptions = {
            source: peopleSource(), layout: createPivotLayout({ rows: ['Age'], values: [{ field: 'Name', aggregation: 'count' }] }),
            onShowFieldListChanged: event => { shown.push(event.shown); },
        };
        const { root, view, grid } = mount({ ...options, showFieldList: false, fieldListPlace: null });
        await settled();
        expect(document.querySelector('.ex-pivot-field-list')).toBeNull();
        run(await contextMenu(grid, 0, 0), 'group');
        await settled();
        expect(shown).toEqual([true]);
        const place = sidePanel();
        view.update({ ...options, showFieldList: true, fieldListPlace: place });
        expect(panel(place).getAttribute('aria-label')).toBe('Group…');
        expect(document.activeElement).toBe(panelText(place, 0));
        // The drawer closed: what stood open in the list went with it, and the keyboard is the pivot's.
        view.update({ ...options, showFieldList: false, fieldListPlace: null });
        expect(document.activeElement).toBe(root.querySelector('.ex-pivot-field-list-toggle'));
        view.update({ ...options, showFieldList: true, fieldListPlace: place });
        expect([fieldListIn(place) === null, place.querySelector('.ex-pivot-popup')]).toEqual([false, null]);
    });

    it('PV-77: a place inside the pivot, around it, in another document or no element at all is refused by name, and nothing moves', async () => {
        const options: PivotViewOptions = { source: local(), layout: byRegion };
        const { root, view } = mount(options);
        await settled();
        const other = document.implementation.createHTMLDocument('');
        expect(() => { view.update({ ...options, fieldListPlace: onPage(root.querySelector<HTMLElement>('.ex-pivot-sheet'), 'the report') }); }).toThrow('is inside it');
        expect(() => { view.update({ ...options, fieldListPlace: document.body }); }).toThrow('holds the pivot');
        expect(() => { view.update({ ...options, fieldListPlace: other.createElement('div') }); }).toThrow('own document');
        expect(() => { view.update({ ...options, fieldListPlace: 'aside' as unknown as HTMLElement }); }).toThrow('is the element');
        expect(fieldListIn(root)).not.toBeNull();
    });

    it('PV-77: a pivot destroyed takes its Field List from the place and leaves the rest of it', async () => {
        const place = sidePanel();
        const { view } = mount({ source: local(), layout: byRegion, fieldListPlace: place });
        const other = mount({ source: local(), fieldListPlace: place });
        await settled();
        expect(place.children).toHaveLength(2);
        view.destroy();
        expect(place.children).toHaveLength(1);
        tick(place, 'Desk');
        await settled();
        expect(rowFields(other.view.shownLayout)).toEqual(['Desk']);
    });
});
