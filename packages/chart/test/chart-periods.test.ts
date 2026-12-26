// @vitest-environment happy-dom
// Layer 2 (ADR-0939): the periods over a chart of dates, and a range that says one, counted from where the data end.
import { afterEach, describe, expect, it } from 'vitest';
import { datePosition } from '../src/date-position';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { ChartToolbarSlotContext } from '../src/dom/chart-chrome';
import type { ChartOptions, ChartRange } from '../src/dom/chart-element';
import { ChartSync } from '../src/dom/chart-sync';
import { createChart, type ChartHandle } from '../src/dom/create-chart';
import type { ChartPeriodChoice } from '../src/model';
import { elementAt } from '../src/must';

const mounted: ChartHandle[] = [];

afterEach(() => {
    mounted.splice(0).forEach(chart => { chart.destroy(); });
    document.body.replaceChildren();
});

interface Mounted { readonly root: HTMLElement; readonly chart: ChartHandle; readonly raised: (ChartRange | null)[]; readonly options: ChartOptions }

function mount(definition: ChartDefinition, more: Partial<ChartOptions> = {}): Mounted {
    const root = document.createElement('div');
    document.body.append(root);
    const raised: (ChartRange | null)[] = [];
    const options: ChartOptions = { definition, onRangeChanged: range => { raised.push(range); }, ...more };
    const chart = createChart(root, options);
    mounted.push(chart);
    return { root, chart, raised, options };
}

const found = (root: ParentNode, selector: string): HTMLElement => {
    const element = root.querySelector(selector);
    if (!(element instanceof HTMLElement)) {
        throw new Error(`Nothing matches ${selector}.`);
    }
    return element;
};

const at = (date: string): number => datePosition(date);
const offered: readonly ChartPeriodChoice[] = ['1 month', '3 months', 'year to date', '5 years', 'all'];

// A value on the last day of each month, and on the day the data end.
const nav = (last: string, options: Partial<ChartDefinitionOptions> = {}, first = '2025-11-30'): ChartDefinition => {
    const days: string[] = [];
    for (let month = new Date(`${first}T00:00:00Z`); month.toISOString().slice(0, 10) < last;) {
        days.push(month.toISOString().slice(0, 10));
        month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 2, 0));
    }
    return new ChartDefinition({
        axis: { values: 'dates', periods: offered },
        series: [{ id: 'nav', name: 'NAV', kind: 'level', points: [...days, last].map((day, i) => ({ x: at(day), y: 100 + i })) }], ...options,
    });
};

const buttons = (root: HTMLElement): HTMLButtonElement[] => [...found(root, '.ex-chart-periods').querySelectorAll('button')];
const button = (root: HTMLElement, text: string): HTMLButtonElement => {
    const one = buttons(root).find(b => b.textContent === text);
    if (one === undefined) {
        throw new Error(`No button says ${text}.`);
    }
    return one;
};
const press = (root: HTMLElement, text: string): void => { button(root, text).dispatchEvent(new MouseEvent('click', { bubbles: true })); };
const on = (root: HTMLElement): (string | null)[] => buttons(root).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);

// The first or the last position the chart shows, as the tooltip names it at that edge of the plot.
function edge(root: HTMLElement, across: number): string | null {
    const layer = found(root, '.ex-chart-hit');
    const offsets = { offsetX: parseFloat(layer.style.width) * across, offsetY: parseFloat(layer.style.height) / 2 };
    layer.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 1000 * across, clientY: 100, ...offsets }));
    const text = found(root, '.ex-chart-tooltip-position').textContent;
    root.dispatchEvent(new PointerEvent('pointerleave'));
    return text;
}
const shown = (root: HTMLElement): (string | null)[] => [edge(root, 0), edge(root, 1)];

describe('periods', () => {
    it('ADR-0939: the periods stand first in the toolbar as one group, written short, each with the dates it shows', () => {
        const { root } = mount(nav('2026-12-24'));
        expect(found(root, '.ex-chart-toolbar').firstElementChild).toBe(found(root, '.ex-chart-periods'));
        expect([found(root, '.ex-chart-periods').getAttribute('role'), found(root, '.ex-chart-periods').getAttribute('aria-label')]).toEqual(['group', 'Period']);
        expect(buttons(root).map(b => b.textContent)).toEqual(['1M', '3M', 'YTD', '5Y', 'All']);
        expect(button(root, '3M').title).toBe('2026-09-30 to 2026-12-24');
        expect(button(root, 'YTD').title).toBe('2026-01-31 to 2026-12-24');
        // Nothing is narrowed, so everything there is is what is shown.
        expect(on(root)).toEqual(['All']);
    });

    it('ADR-0939: a chart whose definition lists no period has no group for them', () => {
        const { root } = mount(nav('2026-12-24', { axis: { values: 'dates' } }));
        expect(root.querySelector('.ex-chart-periods')).toBeNull();
    });

    it('ADR-0939: a press shows the period, raises it with where it begins and no end, and stands as the one that is on', () => {
        const { root, raised } = mount(nav('2026-12-24'));
        press(root, '3M');
        expect(raised).toEqual([{ period: '3 months', from: at('2026-09-30') }]);
        expect(on(root)).toEqual(['3M']);
        expect(shown(root)).toEqual(['2026-09-30', '2026-12-24']);

        // The same again is no change.
        press(root, '3M');
        expect(raised).toHaveLength(1);

        press(root, 'All');
        expect(raised.at(-1)).toBeNull();
        expect([on(root), shown(root)]).toEqual([['All'], ['2025-11-30', '2026-12-24']]);
    });

    it('ADR-0939: a period that leaves nothing out cannot be pressed, and says why', () => {
        const { root, raised } = mount(nav('2026-12-24'));
        expect([button(root, '5Y').disabled, button(root, '5Y').title]).toEqual([true, 'The data do not reach back that far.']);
        press(root, '5Y');
        expect(raised).toEqual([]);
    });

    it('ADR-0939: a range that says a period is counted again where the data end later, and nothing is raised', () => {
        const { root, chart, raised, options } = mount(nav('2026-12-24'), { range: { period: '3 months' } });
        expect([on(root), shown(root)]).toEqual([['3M'], ['2026-09-30', '2026-12-24']]);
        chart.update({ ...options, definition: nav('2027-02-15') });
        expect([on(root), shown(root), raised]).toEqual([['3M'], ['2026-11-30', '2027-02-15'], []]);
        expect(button(root, '3M').title).toBe('2026-11-30 to 2027-02-15');
    });

    it('ADR-0939: where it began is read again from the period, however old the range handed back is', () => {
        const { root } = mount(nav('2027-02-15'), { range: { period: '3 months', from: at('2026-09-30') } });
        expect(shown(root)).toEqual(['2026-11-30', '2027-02-15']);
    });

    it('ADR-0939: the period raised and handed back is no news, and another one is', () => {
        const { root, chart, raised, options } = mount(nav('2026-12-24'));
        press(root, '3M');
        chart.update({ ...options, range: elementAt(raised, 0) });
        expect(on(root)).toEqual(['3M']);
        chart.update({ ...options, range: { period: '1 month' } });
        expect([on(root), shown(root)]).toEqual([['1M'], ['2026-11-30', '2026-12-24']]);
        chart.update({ ...options, range: null });
        expect([on(root), raised]).toEqual([['All'], [{ period: '3 months', from: at('2026-09-30') }]]);
    });

    it('ADR-0939: zoomed from a period, a range is two ends again and no button is on', () => {
        const { root, raised } = mount(nav('2026-12-24'));
        press(root, 'YTD');
        const reader = found(root, '.ex-chart-reader');
        reader.focus();
        for (const type of ['keydown', 'keyup']) {
            reader.dispatchEvent(new KeyboardEvent(type, { key: '+', bubbles: true, cancelable: true }));
        }
        expect(raised).toHaveLength(2);
        expect(raised.at(-1)).not.toHaveProperty('period');
        expect(on(root)).toEqual([]);
    });

    it('ADR-0939: the same two dates typed turn no button on, since they would not move with the data', () => {
        const { root } = mount(nav('2026-12-24'), { range: { from: at('2026-09-30'), to: at('2026-12-24') } });
        expect(on(root)).toEqual([]);
    });

    it('ADR-0939: on an axis of numbers a period says nothing, and the chart shows the whole', () => {
        const numbers = new ChartDefinition({ axis: { values: 'numbers' }, series: [{ id: 's', name: 'S', kind: 'level', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }] });
        const { root } = mount(numbers, { range: { period: '3 months' } });
        expect(shown(root)).toEqual(['1', '2']);
    });

    it('ADR-0939: a period written another way is refused as the chart is made', () => {
        // @ts-expect-error -- 3M is no Chart Period, and an untyped page may hand it all the same.
        expect(() => mount(nav('2026-12-24'), { range: { period: '3M' } })).toThrow("An ExChart's range says a period as '1 month', '3 months'");
    });

    it('ADR-0939: over what a source answered for the period, the buttons for longer ones can be pressed', () => {
        const { root, raised } = mount(nav('2026-12-24', {}, '2026-09-30'), { range: { period: '3 months', from: at('2026-09-25') } });
        expect(on(root)).toEqual(['3M']);
        expect(button(root, '5Y').disabled).toBe(false);
        press(root, 'YTD');
        // Where the first of it stands is the source's to say: it is asked from the first day there may be one.
        expect(raised).toEqual([{ period: 'year to date', from: at('2026-01-01') }]);
    });

    it('ADR-0939: a Chrome is handed them as commands, first, with which is on and what each shows', () => {
        const seen: ChartToolbarSlotContext[] = [];
        const { root } = mount(nav('2026-12-24'), { range: { period: '1 month' }, chrome: { toolbar: (_, context) => { seen.push(context); return () => undefined; } } });
        expect(root.querySelector('.ex-chart-periods')).toBeNull();
        expect(elementAt(seen, 0).commands.slice(0, 5).map(c => [c.id, c.label, c.enabled, c.pressed])).toEqual([
            ['exchart.period.1-month', '1M', true, true], ['exchart.period.3-months', '3M', true, false], ['exchart.period.year-to-date', 'YTD', true, false],
            ['exchart.period.5-years', '5Y', false, false], ['exchart.period.all', 'All', true, false],
        ]);
    });

    it('ADR-0939: every word is the page\'s to say', () => {
        const words: Readonly<Record<string, string>> = { 'exchart.periods': '期間', 'exchart.periods.month': '{0}か月', 'exchart.periods.dates': '{0}から{1}まで' };
        const { root } = mount(nav('2026-12-24'), { label: id => words[id] });
        expect([found(root, '.ex-chart-periods').getAttribute('aria-label'), button(root, '3か月').title]).toEqual(['期間', '2026-09-30から2026-12-24まで']);
    });
});

describe('periods read together', () => {
    it('ADR-0939: charts of a Chart Sync count a period from the latest end among them, and each raises it for its own page', () => {
        const sync = new ChartSync();
        const [first, second] = [mount(nav('2026-10-15'), { sync }), mount(nav('2026-12-24'), { sync })];
        // The dates the earlier one's button names are the group's from the moment the other joined.
        expect(button(first.root, '3M').title).toBe('2026-09-30 to 2026-12-24');
        press(second.root, '3M');
        expect([on(first.root), on(second.root)]).toEqual([['3M'], ['3M']]);
        expect([first.raised, second.raised]).toEqual([[{ period: '3 months', from: at('2026-09-30') }], [{ period: '3 months', from: at('2026-09-30') }]]);
        // The one that ended in October shows what it has of those three months, and no others.
        expect(shown(first.root)).toEqual(['2026-09-30', '2026-10-15']);
    });

    it('ADR-0939: new data in one, and one that leaves, move the period of the others', () => {
        const sync = new ChartSync();
        const [first, second] = [mount(nav('2026-10-15'), { sync, range: { period: '3 months' } }), mount(nav('2026-10-15'), { sync, range: { period: '3 months' } })];
        expect(shown(first.root)).toEqual(['2026-07-31', '2026-10-15']);
        second.chart.update({ ...second.options, definition: nav('2026-12-24') });
        expect(shown(first.root)).toEqual(['2026-09-30', '2026-10-15']);
        second.chart.destroy();
        expect([shown(first.root), first.raised]).toEqual([['2026-07-31', '2026-10-15'], []]);
    });
});
