// ExChart's Chrome under MUI (ADR-0281, ADR-0390): the toolbar, with Chart Filters' range in MUI's fields and the
// axis switch, and the context menu's items, in MUI's components at the size the dock or the grid's density maps
// onto. Which commands there are, what a typed range means, what is refused and where the menu opens are the chart's;
// these components draw what the chart hands them and call back. The legend, the tooltip and the plot stay the
// chart's own (ADR-0255). MUI's Menu and MenuList are not used: the menu's frame is the chart's, which takes the keys.

import { createElement, useContext, type ReactElement } from 'react';
import { Alert, Button, ButtonGroup, ListItemButton, TextField } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { chartWordIds, type AxisScale, type ChartCommand, type ChartFiltersSlotContext, type ChartMenuSlotContext, type ChartToolbarSlotContext } from '@ex-grid/chart';
import { useChartFilterText, type ExChartChrome } from '@ex-grid/chart-react';
import { MuiSizeContext, refuseThemeWithoutVariables } from '@ex-grid/mui';

const downloads: ReadonlySet<string> = new Set([chartWordIds.downloadCsv, chartWordIds.downloadSvg, chartWordIds.downloadPng]);

// The periods a chart of dates offers (ADR-0939), one group before the others.
const isPeriod = ({ id }: ChartCommand): boolean => id.startsWith('exchart.period.');

// The sides a 3D surface is turned to (ADR-0969), one group where the first of them stands.
const isView = ({ id }: ChartCommand): boolean => id.startsWith('exchart.surface.view.');

/** One of the toolbar's commands: MUI's text button, outlined while what it opens is open, or its mode is on. */
function commandButton(command: ChartCommand, size: 'small' | 'medium'): ReactElement {
    return createElement(Button, {
        key: command.id, type: 'button', size, variant: command.expanded === true || command.pressed === true ? 'outlined' : 'text',
        disabled: !command.enabled, onClick: command.invoke, className: 'mui-ex-chart-command',
        ...(command.expanded === undefined ? {} : { 'aria-expanded': command.expanded }),
        ...(command.pressed === undefined ? {} : { 'aria-pressed': command.pressed }),
        ...(command.title === undefined ? {} : { title: command.title }),
    }, command.label);
}

/** Chart Filters: the range's ends in MUI's fields, a native select of the categories on a category axis, Apply, and
 * the axis switch, which takes effect at once. MUI has no date picker of its own (ADR-0390 section 10), so a date is
 * typed as the chart's hint shows. */
function MuiChartFilters({ context, filters }: { readonly context: ChartToolbarSlotContext; readonly filters: ChartFiltersSlotContext }): ReactElement {
    const { size } = useContext(MuiSizeContext);
    const typed = useChartFilterText(filters);
    const end = (id: string, value: string, set: (text: string) => void): ReactElement => (filters.values === 'labels'
        ? createElement(TextField, {
            key: id, size, select: true, label: context.label(id), value, className: 'mui-ex-chart-end',
            slotProps: { select: { native: true }, inputLabel: { shrink: true } },
            onChange: event => { set(event.target.value); },
        }, createElement('option', { key: '', value: '' }, ''), ...filters.labels.map(label => createElement('option', { key: label, value: label }, label)))
        : createElement(TextField, {
            key: id, size, label: context.label(id), value, placeholder: filters.hint, className: 'mui-ex-chart-end',
            slotProps: { inputLabel: { shrink: true } },
            onChange: event => { set(event.target.value); },
        }));
    return createElement('div', { className: 'mui-ex-chart-filters', role: 'group', 'aria-label': context.label(chartWordIds.filters) },
        end(chartWordIds.from, typed.from, typed.setFrom),
        end(chartWordIds.to, typed.to, typed.setTo),
        createElement(Button, {
            type: 'button', size, variant: 'outlined', className: 'mui-ex-chart-apply', onClick: typed.apply,
        }, context.label(chartWordIds.apply)),
        filters.scale === undefined ? null : createElement(TextField, {
            size, select: true, label: context.label(chartWordIds.axis), value: filters.scale, className: 'mui-ex-chart-scale',
            slotProps: { select: { native: true } },
            onChange: event => { filters.setScale(scaleOf(event.target.value)); },
        },
        createElement('option', { value: 'proportional' }, context.label(chartWordIds.proportional)),
        createElement('option', { value: 'categories' }, context.label(chartWordIds.categories))),
        filters.error === null ? null : createElement(Alert, { severity: 'error', className: 'mui-ex-chart-filter-error' }, filters.error));
}

/** The scale an option names: one the chart offered, never one a changed option claims. */
function scaleOf(value: string): AxisScale {
    if (value === 'proportional' || value === 'categories') return value;
    throw new RangeError(`'${value}' is not a scale the axis switch offers (ADR-0251).`);
}

/** Commands that stand together, named by `word`: MUI's ButtonGroup, a group already; nothing where there are none. */
function commandGroup(context: ChartToolbarSlotContext, word: string, className: string, commands: readonly ChartCommand[], size: 'small' | 'medium'): ReactElement | null {
    return commands.length === 0 ? null : createElement(ButtonGroup, { key: word, size, variant: 'outlined', 'aria-label': context.label(word), className },
        ...commands.map(command => createElement(Button, {
            key: command.id, type: 'button', disabled: !command.enabled, onClick: command.invoke,
            ...(command.title === undefined ? {} : { title: command.title }),
        }, command.label)));
}

/** The toolbar: the periods as one button group, the chart's commands in its order, a surface's sides and the downloads as one button group each, then Chart Filters while it is
 * open. */
function MuiChartToolbar({ context }: { readonly context: ChartToolbarSlotContext }): ReactElement {
    refuseThemeWithoutVariables(useTheme(), 'muiChartChrome');
    const { size } = useContext(MuiSizeContext);
    const { filters } = context;
    const periods = context.commands.filter(isPeriod);
    const views = context.commands.filter(isView);
    return createElement('div', { className: 'mui-ex-chart-chrome' },
        createElement('div', { className: 'mui-ex-chart-toolbar', role: 'toolbar', 'aria-label': context.name },
            // The one that is on is filled in its colour, as MUI's ButtonGroup has no other look for one of its buttons.
            periods.length === 0 ? null : createElement(ButtonGroup, { size, variant: 'outlined', 'aria-label': context.label(chartWordIds.periods), className: 'mui-ex-chart-periods' },
                ...periods.map(command => createElement(Button, {
                    key: command.id, type: 'button', disabled: !command.enabled, onClick: command.invoke, variant: command.pressed === true ? 'contained' : 'outlined', disableElevation: true,
                    'aria-pressed': command.pressed === true, ...(command.title === undefined ? {} : { title: command.title }),
                }, command.label))),
            ...context.commands.filter(command => !downloads.has(command.id) && !isPeriod(command) && (!isView(command) || command === views[0])).map(command =>
                (command === views[0] ? commandGroup(context, chartWordIds.views, 'mui-ex-chart-views', views, size) : commandButton(command, size))),
            commandGroup(context, chartWordIds.downloads, 'mui-ex-chart-downloads', context.commands.filter(command => downloads.has(command.id)), size)),
        filters === undefined ? null : createElement(MuiChartFilters, { context, filters }));
}

/** The context menu's items: MUI's list item buttons, as its Menu draws an item, inside the chart's frame. MUI's
 * MenuItem is not used: it stands only inside MUI's MenuList, which answers the arrows itself. */
function MuiChartMenu({ context }: { readonly context: ChartMenuSlotContext }): ReactElement {
    const { dense } = useContext(MuiSizeContext);
    return createElement('div', { role: 'none', className: 'mui-ex-chart-menu' },
        ...context.commands.map(command => createElement(ListItemButton<'button'>, {
            key: command.id, component: 'button', type: 'button', role: 'menuitem', dense,
            disabled: !command.enabled, onClick: command.invoke, className: 'mui-ex-chart-menu-item',
        }, command.label)));
}

/** ExChart's Chrome drawn in MUI's components: hand it as an ExChart's `chrome`, inside a ThemeProvider whose theme
 * was made with `cssVariables: true` and with `@ex-grid/chart-mui/styles.css` loaded. {@link MuiChartDock} hands it
 * to every chart it holds. */
export const muiChartChrome: ExChartChrome = Object.freeze({
    toolbar: (context: ChartToolbarSlotContext) => createElement(MuiChartToolbar, { context }),
    menu: (context: ChartMenuSlotContext) => createElement(MuiChartMenu, { context }),
});
