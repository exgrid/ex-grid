// ExPivot's Chrome slots filled with Razor (ADR-0410): the kind of each pivot slot over the Shared Script's
// RazorSlotHost, and the report grid's slots through the grid's own kinds. Each kind says what the slot's context
// crosses to .NET as, and wires the controls the Razor drew from the attributes they carry (section 2): a press runs
// the context's callback in the browser, a control and an anchor are handed in by name as a React ref hands them, and
// a request for the keyboard is answered on the control it names. Nothing a key means waits on the circuit.

import { drawnVersionAttribute, gridRazorSlotKinds, isGridRazorSlotName, RazorSlotHost, type GridRazorSlotName, type HostedSlotKind, type RazorSlotHostOptions, type RazorSlotKind } from '@ex-grid/blazor-shared';
import type { GridChrome, GridHandle } from '@ex-grid/core';
import type {
    PivotChoice, PivotChrome, PivotFieldSettingsSlotContext, PivotFieldSettingsView, PivotItemFilterSlotContext, PivotItemFilterView, PivotLabelFilterSlotContext,
    PivotCalculatedFieldSlotContext, PivotCalculatedFieldView, PivotConditionalFormatsSlotContext, PivotConditionalFormatsView, PivotEmptyCellsSlotContext, PivotEmptyCellsView, PivotSaveReportSlotContext, PivotSaveReportView, PivotGroupSlotContext, PivotGroupView, PivotLabelFilterView, PivotMenuSlotContext, PivotValueFilterSlotContext, PivotValueFilterView,
    PivotMenuView, PivotPanelSlotContext, PivotPartRef, PivotReportFiltersSlotContext, PivotReportFiltersView, PivotStaleReportSlotContext,
    PivotStaleReportView, PivotToolbarSlotContext, PivotToolbarView, PivotValueFieldSettingsSlotContext, PivotValueFieldSettingsView,
    PivotDetailsDialogSlotContext, PivotDetailsDialogView, PivotDetailsTabsSlotContext, PivotDetailsTabsView, PivotFieldListEntryView,
    PivotFieldListSlotContext, PivotFieldListView,
} from '@ex-grid/pivot';
import type { PivotArea } from '@ex-grid/pivot-engine';
import { pivotItemKeyId } from '@ex-grid/pivot-engine';
import type { DotNetHandle } from './dotnet-pivot-source';

/** The attributes the Razor of a pivot slot writes on its controls (ADR-0410 section 2), as `PivotScriptSlotAttributes`
 * names them in .NET. */
export const pivotSlotAttributes = Object.freeze({
    /** On a menu's control for one command: the command's index in the view's commands, once for every command. */
    menuItem: 'data-ex-pivot-menu-item',
    /** On a button: what a press on it does, by the context's name for it (`layout`, `refresh`, `field-list`, `retry`). */
    press: 'data-ex-pivot-press',
    /** On a control the pivot gives the keyboard to: its name, handed in through the context's `control`. */
    control: 'data-ex-pivot-control',
    /** On an element the pivot places a popup's frame in: its name, handed in through the context's `anchor`. */
    anchor: 'data-ex-pivot-anchor',
    /** On a panel's text field, or an element holding it: `search`, `caption`, `number-format`, `value`, `value2`,
     * `operand` or `operand2`, read as it is typed. */
    text: 'data-ex-pivot-text',
    /** On a panel's choice, or an element holding it: `subtotals` on each radio button, which names its value with
     * `value`, and `sort`, `aggregation`, `show-values-as`, `comparison`, `value-field` and `basis` on a native select
     * whose options' values are the view's. */
    choice: 'data-ex-pivot-choice',
    /** Beside `choice` on a radio button, or an element holding it: the value it chooses (`automatic`, `none`). */
    value: 'data-ex-pivot-value',
    /** On Filter…'s checkbox for one Item: the Item's index in the view's items. */
    item: 'data-ex-pivot-item',
    /** On Filter…'s (Select All). */
    all: 'data-ex-pivot-all',
    /** On a panel's first control, or an element holding it: the one each request for the keyboard is for. */
    first: 'data-ex-pivot-first',
    /** On a field of the Field List, the element dragged: the field's name. Its checkbox ticks the field in or out. */
    field: 'data-ex-pivot-field',
    /** On an entry of an Area, the element dragged and dropped on: the entry's key. */
    entry: 'data-ex-pivot-entry',
    /** On an Area's box, which a drag is dropped on past its entries: the Area. */
    area: 'data-ex-pivot-area',
    /** On the Field List's list of fields, where an entry dropped is taken out of the layout. */
    fields: 'data-ex-pivot-fields',
    /** On Defer Layout Update's checkbox, or an element holding it. */
    defer: 'data-ex-pivot-defer',
    /** On a sheet tab: its key; a press selects its sheet. */
    tab: 'data-ex-pivot-tab',
    /** On a sheet tab's close button: the tab's key; a press closes its sheet. */
    closeTab: 'data-ex-pivot-close-tab',
});

/** The pivot's slots a Razor Chrome fills, as the pivot names them. */
export type PivotRazorSlotName = 'menu' | 'toolbar' | 'staleReport' | 'reportFilters' | 'fieldSettings' | 'valueFieldSettings' | 'labelFilter' | 'valueFilter' | 'group' | 'emptyCells' | 'conditionalFormats' | 'calculatedField' | 'saveReport'
    | 'itemFilter' | 'fieldList' | 'detailsTabs' | 'detailsDialog';

/** A menu's kind: its commands as data, each control taking its command's role and running the command drawn under its
 * index; the first enabled one takes the keyboard at each request of the pivot's. */
const menuKind: RazorSlotKind<PivotMenuSlotContext, PivotMenuView> = {
    takesKeyboard: true,
    data: menu => {
        const view = menu.view();
        return {
            json: JSON.stringify({
                name: view.name,
                commands: view.commands.map(command => ({
                    id: command.id, label: command.label, enabled: command.enabled,
                    checked: command.checked === undefined ? null : command.checked, heading: command.heading === undefined ? null : command.heading,
                })),
            }),
            drawn: view,
            memo: undefined,
        };
    },
    subscribe: (menu, again) => menu.subscribe(again),
    wire: (contents, menu, answered, drawn) => wireMenu(contents, menu, answered, drawn),
};

/** The Pivot Toolbar's kind: its view as data; Reports ▾, Layout ▾, Refresh and the Field List's toggle pressed in the browser,
 * each button and the anchors around Layout ▾ and the report filter band handed in by name. */
const toolbarKind: RazorSlotKind<PivotToolbarSlotContext, PivotToolbarView> = {
    takesKeyboard: false,
    data: toolbar => {
        const view = toolbar.view();
        return {
            json: JSON.stringify({
                reports: view.reports === undefined ? null : view.reports,
                layoutMenu: view.layoutMenu,
                refresh: view.refresh === undefined ? null : view.refresh,
                fieldList: view.fieldList,
                reportFilters: view.reportFilters,
                refusal: view.refusal === undefined ? null : view.refusal,
            }),
            drawn: view,
            memo: undefined,
        };
    },
    subscribe: (toolbar, again) => toolbar.subscribe(again),
    wire: (contents, toolbar, _answered, _drawn, later) => wireStanding(contents, later, {
        reports: toolbar.toggleReportsMenu, layout: toolbar.toggleLayoutMenu, refresh: toolbar.refresh, 'field-list': toolbar.toggleFieldList,
    }, name => toolbar.control(namedOf(name, ['reports', 'layout', 'refresh', 'field-list'], 'toolbar')),
    name => toolbar.anchor(namedOf(name, ['reports', 'layout', 'report-filters'], 'toolbar'))),
};

/** The Stale Report's notice's kind: its view as data, and Retry pressed in the browser. */
const staleReportKind: RazorSlotKind<PivotStaleReportSlotContext, PivotStaleReportView> = {
    takesKeyboard: false,
    data: notice => {
        const view = notice.view();
        return { json: JSON.stringify({ message: view.message, asOfText: view.asOfText, reason: view.reason, retry: view.retry }), drawn: view, memo: undefined };
    },
    subscribe: (notice, again) => notice.subscribe(again),
    wire: (contents, notice, _answered, _drawn, later) => wireStanding(contents, later, { retry: notice.retry }, name => notice.control(namedOf(name, ['retry'], 'staleReport'))),
};

/** The report filter band's kind: its filters as data, each button pressed in the browser and handed in, with the
 * anchor around it, by its field. */
const reportFiltersKind: RazorSlotKind<PivotReportFiltersSlotContext, PivotReportFiltersView> = {
    takesKeyboard: false,
    data: band => {
        const view = band.view();
        return { json: JSON.stringify({ name: view.name, filters: view.filters }), drawn: view, memo: undefined };
    },
    subscribe: (band, again) => band.subscribe(again),
    wire: (contents, band, _answered, drawn, later) => {
        const fields = drawn().filters.map(filter => filter.field);
        return wireStanding(contents, later, Object.fromEntries(fields.map(field => [field, () => { band.toggle(field); }])),
            name => band.control(namedOf(name, fields, 'report filter band')), name => band.anchor(namedOf(name, fields, 'report filter band')));
    },
};

/** The text a panel's fields open with: drawn as the panel is mounted, and never written back by .NET after, which is a
 * round trip behind the typing (SRV-7). The script writes the draft into a field where it differs from what is typed. */
type PanelOpens = Readonly<Record<string, string>>;

/** Field Settings…' kind: the draft as data; the subtotals' radio buttons and the order's select read in the browser. */
const fieldSettingsKind: RazorSlotKind<PivotFieldSettingsSlotContext, PivotFieldSettingsView> = {
    takesKeyboard: true,
    data: panel => {
        const view = panel.view();
        return {
            json: JSON.stringify({
                caption: view.caption, subtotals: view.subtotals, sorts: view.sorts, sort: view.sort,
                words: wordsOf(panel, { subtotals: 'subtotals', automatic: 'subtotals-automatic', none: 'subtotals-none', sortOrder: 'sort-order', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: undefined,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        choice: (name, value) => {
            if (name === 'subtotals') panel.setSubtotals(namedOf(value, ['automatic', 'none'], 'subtotals\' radio button') === 'automatic');
            else if (name === 'sort') panel.setSort(indexOf(value, drawn().sorts.length, 'order'));
            else throw new RangeError(`Field Settings… has no choice '${name}'.`);
        },
    }),
};

/** Value Field Settings…' kind: the draft as data; the caption and the number format typed, and the Aggregation, Show
 * Values As, its Base Field and its Base Item (ADR-0780) chosen, in the browser. */
const valueFieldSettingsKind: RazorSlotKind<PivotValueFieldSettingsSlotContext, PivotValueFieldSettingsView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { caption: view.caption, 'number-format': view.numberFormat };
        return {
            json: JSON.stringify({
                sourceCaption: view.sourceCaption, caption: opens['caption'], aggregation: view.aggregation,
                aggregations: view.aggregations.map(choiceJson), showValuesAs: view.showValuesAs, showValuesAsChoices: view.showValuesAsChoices.map(choiceJson),
                baseField: view.baseField === undefined || view.baseFields === undefined ? null
                    : { label: panel.label('base-field'), chosen: view.baseField, choices: view.baseFields.map(choiceJson), note: null },
                baseItem: view.baseItem === undefined || view.baseItems === undefined ? null
                    : { label: panel.label('base-item'), chosen: view.baseItem, choices: view.baseItems.map(choiceJson), note: view.baseItemNote === undefined ? null : view.baseItemNote },
                numberFormat: opens['number-format'], numberFormatPlaceholder: view.numberFormatPlaceholder, sample: view.sample,
                refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, {
                    title: 'value-field-settings', customName: 'custom-name', summarizeBy: 'summarize-by', showValuesAs: 'show-values-as',
                    numberFormat: 'number-format', ok: 'ok', cancel: 'cancel',
                }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name === 'caption') panel.setCaption(value);
            else if (name === 'number-format') panel.setNumberFormat(value);
            else throw new RangeError(`Value Field Settings… has no text field '${name}'.`);
        },
        choice: (name, value) => {
            const view = drawn();
            if (name === 'aggregation') panel.setAggregation(offered(value, view.aggregations, 'an Aggregation'));
            else if (name === 'show-values-as') panel.setShowValuesAs(offered(value, view.showValuesAsChoices, 'a Show Values As'));
            else if (name === 'base-field') panel.setBaseField(value);
            else if (name === 'base-item') panel.setBaseItem(value);
            else throw new RangeError(`Value Field Settings… has no choice '${name}'.`);
        },
        // The caption follows the Aggregation until the user writes one: the draft is written into a field only where
        // it differs from what is typed there, so the caret stays where the user put it, as the built-in panel's.
        texts: () => ({ caption: panel.view().caption, 'number-format': panel.view().numberFormat }),
    }),
};

/** Label Filters…' and Date Filters…' kind (ADR-0641, ADR-0882): the draft as data; the comparison chosen and the operands typed in the browser. */
const labelFilterKind: RazorSlotKind<PivotLabelFilterSlotContext, PivotLabelFilterView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { value: view.value, value2: view.value2 };
        return {
            json: JSON.stringify({
                title: view.title, show: view.show, comparisons: view.comparisons, comparison: view.comparison, value: opens['value'], value2: opens['value2'],
                operandType: view.operandType, operand: view.operand, between: view.between, and: view.and, hints: view.hints,
                refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: view.operandType === 'date' ? 'date-filters' : 'label-filters', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name === 'value') panel.setValue(value);
            else if (name === 'value2') panel.setValue2(value);
            else throw new RangeError(`Label Filters… has no text field '${name}'.`);
        },
        choice: (name, value) => {
            if (name === 'comparison') panel.setComparison(indexOf(value, drawn().comparisons.length, 'comparison'));
            else throw new RangeError(`Label Filters… has no choice '${name}'.`);
        },
        texts: () => ({ value: panel.view().value, value2: panel.view().value2 }),
    }),
};

/** Value Filters…' and Top 10…' kind (ADR-0641): the draft as data; the Value Field, the comparison and Top 10's basis
 * chosen and the operands typed in the browser. */
const valueFilterKind: RazorSlotKind<PivotValueFilterSlotContext, PivotValueFilterView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { operand: view.operand, operand2: view.operand2 };
        return {
            json: JSON.stringify({
                title: view.title, top: view.top, show: view.show, values: view.values, value: view.value, comparisons: view.comparisons,
                comparison: view.comparison, operand: opens['operand'], operand2: opens['operand2'], between: view.between, and: view.and,
                bases: view.bases, basis: view.basis, by: view.by, refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, {
                    label: view.top ? 'top-10' : 'value-filters', valueField: 'value-filter-field', basisLabel: 'top-10-basis', ok: 'ok', cancel: 'cancel',
                }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name === 'operand') panel.setOperand(value);
            else if (name === 'operand2') panel.setOperand2(value);
            else throw new RangeError(`Value Filters… has no text field '${name}'.`);
        },
        choice: (name, value) => {
            const view = drawn();
            if (name === 'value-field') panel.setValue(indexOf(value, view.values.length, 'Value Field'));
            else if (name === 'comparison') panel.setComparison(indexOf(value, view.comparisons.length, 'comparison'));
            else if (name === 'basis') panel.setBasis(indexOf(value, view.bases.length, 'basis'));
            else throw new RangeError(`Value Filters… has no choice '${name}'.`);
        },
        texts: () => ({ operand: panel.view().operand, operand2: panel.view().operand2 }),
    }),
};

/** Group…'s kind (ADR-0783): the draft as data; the start, the end, the width and the number of days typed and each unit
 * ticked in the browser. */
const groupKind: RazorSlotKind<PivotGroupSlotContext, PivotGroupView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { start: view.start, end: view.end, width: view.width, days: view.days };
        return {
            json: JSON.stringify({
                title: view.title, dates: view.dates, boundType: view.boundType, startLabel: view.startLabel, start: opens['start'], endLabel: view.endLabel, end: opens['end'],
                byLabel: view.byLabel, width: opens['width'], units: view.units.map(unit => ({ label: unit.label, chosen: unit.chosen })),
                daysLabel: view.daysLabel, days: opens['days'], daysEnabled: view.daysEnabled,
                note: view.note === undefined ? null : view.note, refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: 'group', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    ticks: view => ({ [pivotSlotAttributes.item]: index => drawnAt(view.units, index, 'unit').chosen }),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name === 'start') panel.setStart(value);
            else if (name === 'end') panel.setEnd(value);
            else if (name === 'width') panel.setWidth(value);
            else if (name === 'days') panel.setDays(value);
            else throw new RangeError(`Group… has no text field '${name}'.`);
        },
        item: (index, chosen) => {
            if (index >= drawn().units.length) throw new RangeError(`Group…'s checkbox is marked ${pivotSlotAttributes.item}="${String(index)}", which names no unit it was drawn with.`);
            panel.setUnit(index, chosen);
        },
        texts: () => {
            const { start, end, width, days } = panel.view();
            return { start, end, width, days };
        },
    }),
};

/** Empty Cells…'s kind (ADR-0885): the draft as data; the text typed in the browser. */
const emptyCellsKind: RazorSlotKind<PivotEmptyCellsSlotContext, PivotEmptyCellsView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { text: view.text };
        return {
            json: JSON.stringify({
                title: view.title, textLabel: view.textLabel, text: opens['text'], refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: 'empty-cells', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, _drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name !== 'text') throw new RangeError(`Empty Cells… has no text field '${name}'.`);
            panel.setText(value);
        },
        texts: () => ({ text: panel.view().text }),
    }),
};

/** Save Report As…'s kind (ADR-0887): the draft as data; the name typed in the browser. */
const saveReportKind: RazorSlotKind<PivotSaveReportSlotContext, PivotSaveReportView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { name: view.name };
        return {
            json: JSON.stringify({
                title: view.title, nameLabel: view.nameLabel, name: opens['name'], note: view.note === undefined ? null : view.note,
                refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: 'save-report-as', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, _drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name !== 'name') throw new RangeError(`Save Report As… has no text field '${name}'.`);
            panel.setName(value);
        },
        texts: () => ({ name: panel.view().name }),
    }),
};

/** The texts of a view's number boxes and colours, by control; a colour as the browser's input holds one. */
function formatTexts(view: PivotConditionalFormatsView): PanelOpens {
    return Object.fromEntries(view.rows.flatMap(row => row.controls).flatMap(control => (control.kind === 'number' ? [[control.id, control.value]]
        : control.kind === 'colour' ? [[control.id, control.value.toLowerCase()]] : [])));
}

// The rule's checkboxes, in the order their marks number them.
function formatChecks(view: PivotConditionalFormatsView): readonly { readonly id: string; readonly value: boolean }[] {
    return view.rows.flatMap(row => row.controls).filter(control => control.kind === 'check');
}

/** Conditional Formatting…'s kind (ADR-0913): the rules and the selected one's controls as data, each control by its id; the
 * rules and the list's buttons pressed, the numbers typed, and the choices, colours and checkboxes set in the browser. A control
 * keeps the text it was first drawn with, as a panel's field does. */
const conditionalFormatsKind: RazorSlotKind<PivotConditionalFormatsSlotContext, PivotConditionalFormatsView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = { ...formatTexts(view), ...before };
        const checks = formatChecks(view).map(control => control.id);
        return {
            json: JSON.stringify({
                title: view.title, rulesLabel: view.rulesLabel, rules: view.rules, none: view.none, commands: view.commands,
                rows: view.rows.map(row => ({
                    id: row.id, label: row.label, controls: row.controls.map(control => ({
                        id: control.id, label: control.label, kind: control.kind,
                        value: control.kind === 'check' ? null : control.kind === 'choice' ? control.value : opens[control.id],
                        choices: control.kind === 'choice' ? control.choices : [],
                        item: control.kind === 'check' ? checks.indexOf(control.id) : null,
                        checked: control.kind === 'check' && control.value,
                    })),
                })),
                refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: 'conditional-formats', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    ticks: view => ({ [pivotSlotAttributes.item]: index => drawnAt(formatChecks(view), index, 'checkbox').value }),
    wire: (contents, panel, answered, drawn, later) => {
        const view = drawn();
        const checks = formatChecks(view).map(control => control.id);
        return wirePanel(contents, panel, answered, later, {
            presses: {
                ...Object.fromEntries(view.commands.map(command => [command.id, () => { panel.press(command.id); }])),
                ...Object.fromEntries(view.rules.map(rule => [rule.key, () => { panel.select(rule.key); }])),
            },
            text: panel.set,
            choice: panel.set,
            item: (index, ticked) => {
                const id = checks[index];
                if (id === undefined) throw new RangeError(`Conditional Formatting… has no checkbox ${index}.`);
                panel.set(id, ticked);
            },
            // A box on screen until .NET's next draw may be one the rule no longer has: it keeps what it was drawn with.
            texts: () => ({ ...formatTexts(view), ...formatTexts(panel.view()) }),
        });
    },
};

/** Calculated Field…'s kind (ADR-0914): the draft as data; the name and the formula typed in the browser, a calculated field
 * pressed as `select:` and its name, a field put into the formula as `insert:` and its name, where the keyboard stands in it. */
const calculatedFieldKind: RazorSlotKind<PivotCalculatedFieldSlotContext, PivotCalculatedFieldView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { name: view.name, formula: view.formula };
        return {
            json: JSON.stringify({
                title: view.title, fieldsLabel: view.fieldsLabel, fields: view.fields, none: view.none, nameLabel: view.nameLabel, name: opens['name'],
                formulaLabel: view.formulaLabel, formula: opens['formula'], insertLabel: view.insertLabel, insertable: view.insertable, note: view.note, commands: view.commands,
                refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { label: 'calculated-field-title', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    wire: (contents, panel, answered, drawn, later) => {
        const view = drawn();
        const insert = (name: string): void => {
            const formula = textFields(contents).find(([, field]) => field === 'formula')?.[0];
            if (formula === undefined) throw new Error('Calculated Field… is drawn with no text field \'formula\'.');
            const { selectionStart: start, selectionEnd: end } = formula;
            if (start === null || end === null) panel.insert(name);
            else panel.insert(name, start, end);
            const { caret } = panel.view();
            if (caret === undefined) return;
            formula.focus();
            formula.setSelectionRange(caret, caret);
        };
        return wirePanel(contents, panel, answered, later, {
            presses: {
                ...Object.fromEntries(view.commands.map(command => [command.id, () => { panel.press(command.id); }])),
                ...Object.fromEntries(view.fields.map(({ name }) => [`select:${name}`, () => { panel.select(name); }])),
                ...Object.fromEntries(view.insertable.map(({ name }) => [`insert:${name}`, () => { insert(name); }])),
            },
            text: (name, value) => {
                if (name === 'name') panel.setName(value);
                else if (name === 'formula') panel.setFormula(value);
                else throw new RangeError(`Calculated Field… has no text field '${name}'.`);
            },
            texts: () => {
                const { name, formula } = panel.view();
                return { name, formula };
            },
        });
    },
};

/** Filter…' kind: the Items as data, the search typed and each Item ticked in the browser, against the Items the
 * contents were drawn with. */
const itemFilterKind: RazorSlotKind<PivotItemFilterSlotContext, PivotItemFilterView, PanelOpens> = {
    takesKeyboard: true,
    data: (panel, before) => {
        const view = panel.view();
        const opens = before ?? { search: view.search };
        return {
            json: JSON.stringify({
                caption: view.caption, search: opens['search'], items: view.items.map(item => ({ key: pivotItemKeyId(item.key), label: item.label, ticked: item.ticked })),
                allTicked: view.allTicked === undefined ? null : view.allTicked, loading: view.loading, updating: view.updating,
                unavailable: view.unavailable === undefined ? null : view.unavailable, note: view.note === undefined ? null : view.note,
                canApply: view.canApply, refusal: view.refusal === undefined ? null : view.refusal,
                words: wordsOf(panel, { search: 'search-items', selectAll: 'select-all', loading: 'loading', ok: 'ok', cancel: 'cancel' }),
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (panel, again) => panel.subscribe(again),
    ticks: view => ({
        [pivotSlotAttributes.item]: index => drawnAt(view.items, index, 'Item').ticked,
        [pivotSlotAttributes.all]: () => view.allTicked,
    }),
    wire: (contents, panel, answered, drawn, later) => wirePanel(contents, panel, answered, later, {
        text: (name, value) => {
            if (name === 'search') panel.setSearch(value);
            else throw new RangeError(`Filter… has no text field '${name}'.`);
        },
        item: (index, ticked) => {
            // The Item the checkbox was drawn for: the one the user saw, though the pivot's list may have moved since.
            const item = drawn().items[index];
            if (item === undefined) throw new RangeError(`Filter…'s checkbox is marked ${pivotSlotAttributes.item}="${String(index)}", which names no Item it was drawn with.`);
            panel.setTicked(item.key, ticked);
        },
        // Pressed while every Item is ticked it unticks them, and otherwise ticks them, whatever state the checkbox's
        // own cycle would go to: judged on the draft as it stands, so two presses come to the same Items however many
        // renders arrived between them.
        all: () => { panel.setAll(panel.view().allTicked !== true); },
        // The search the draft filters on stays the one the field shows, though the field is drawn again.
        texts: () => ({ search: panel.view().search }),
    }),
};

/** The Field List's kind: the pane as data; the search typed, a field ticked, an entry's button pressed, Defer Layout
 * Update ticked and every drag in the browser, each against the pane as drawn. */
const fieldListKind: RazorSlotKind<PivotFieldListSlotContext, PivotFieldListView, PanelOpens> = {
    takesKeyboard: false,
    data: (list, before) => {
        const view = list.view();
        const opens = before ?? { search: view.search };
        return {
            json: JSON.stringify({
                title: view.title, hideLabel: view.hideLabel, chooseCaption: view.chooseCaption, searchLabel: view.searchLabel, search: opens['search'],
                fields: view.fields.map(field => ({
                    name: field.name, key: field.key, caption: field.caption, placed: field.placed, filtered: field.filtered,
                    count: field.count === undefined ? null : field.count, countLabel: field.countLabel === undefined ? null : field.countLabel, dragging: field.dragging,
                })),
                // A row names its field by its name, so a field is written once.
                rows: view.rows.map(({ level, field, folder }) => ({
                    level: level === undefined ? null : level, field: field === undefined ? null : field.name,
                    folder: folder === undefined ? null : { key: folder.key, name: folder.name, open: folder.open, toggles: folder.toggles, inUse: folder.inUse, used: folder.used, usedLabel: folder.usedLabel },
                })),
                calculatedField: view.calculatedField === undefined ? null : view.calculatedField,
                dragCaption: view.dragCaption,
                areas: view.areas.map(area => ({
                    area: area.area, title: area.title, dropTarget: area.dropTarget, overCap: area.overCap === undefined ? null : area.overCap,
                    entries: area.entries.map(entry => ({
                        key: entry.key, caption: entry.caption, menuLabel: entry.menuLabel, filtered: entry.filtered, values: entry.values,
                        menuOpen: entry.menuOpen, dragging: entry.dragging, dropBefore: entry.dropBefore,
                    })),
                })),
                dropRemoves: view.dropRemoves, defer: view.defer, update: view.update,
            }),
            drawn: view,
            memo: opens,
        };
    },
    subscribe: (list, again) => list.subscribe(again),
    ticks: view => ({
        [pivotSlotAttributes.field]: name => {
            const field = view.fields.find(each => each.name === name);
            if (field === undefined) throw new RangeError(`The Field List's field is marked ${pivotSlotAttributes.field}="${name}", which names no field it was drawn with.`);
            return field.placed;
        },
        [pivotSlotAttributes.defer]: () => view.defer.ticked,
    }),
    wire: (contents, list, _answered, drawn, later) => wireFieldList(contents, list, drawn, later),
};

/** The sheet tabs' kind: the tabs as data, a tab and its close pressed in the browser, each tab handed in by its key. The
 * tab Show Details opens takes the keyboard, so the inputs made as the first one opens wait for the tabs to stand. */
const detailsTabsKind: RazorSlotKind<PivotDetailsTabsSlotContext, PivotDetailsTabsView> = {
    takesKeyboard: true,
    data: tabs => {
        const view = tabs.view();
        return {
            json: JSON.stringify({
                name: view.name,
                tabs: view.tabs.map(tab => ({
                    key: tab.key, title: tab.title, selected: tab.selected,
                    panelId: tab.panelId === undefined ? null : tab.panelId, closeLabel: tab.closeLabel === undefined ? null : tab.closeLabel,
                })),
            }),
            drawn: view,
            memo: undefined,
        };
    },
    subscribe: (tabs, again) => tabs.subscribe(again),
    wire: (contents, tabs, _answered, drawn, later) => {
        const keys = drawn().tabs.map(tab => tab.key);
        const closes = drawn().tabs.filter(tab => tab.closeLabel !== undefined).map(tab => tab.key);
        const unstanding = wireStanding(contents, later, {}, key => tabs.control(namedOf(key, keys, 'sheet tabs')));
        const unselect = wirePresses(contents, later, pivotSlotAttributes.tab, key => { tabs.select(namedOf(key, keys, 'sheet tabs')); });
        const unclose = wirePresses(contents, later, pivotSlotAttributes.closeTab, key => { tabs.close(namedOf(key, closes, 'sheet tabs\' closes')); });
        return () => { unclose(); unselect(); unstanding(); };
    },
};

/** Show Details' dialog's kind: its title as data, Close pressed in the browser and handed in, and the anchor the records
 * stand in. Close takes the keyboard as the dialog opens, so the inputs made meanwhile wait for it. */
const detailsDialogKind: RazorSlotKind<PivotDetailsDialogSlotContext, PivotDetailsDialogView> = {
    takesKeyboard: true,
    data: dialog => {
        const view = dialog.view();
        return { json: JSON.stringify({ title: view.title, closeLabel: view.closeLabel }), drawn: view, memo: undefined };
    },
    subscribe: (dialog, again) => dialog.subscribe(again),
    // Close takes the keyboard the frame held while the contents were on their way as it is handed in, and the keys
    // typed meanwhile, held in the pivot's order, are taken there.
    wire: (contents, dialog, _answered, _drawn, later) => wireStanding(contents, later, { close: dialog.close }, name => dialog.control(namedOf(name, ['close'], 'Show Details dialog')),
        name => dialog.anchor(namedOf(name, ['records'], 'Show Details dialog'))),
};

// Every pivot slot a Razor Chrome fills has its kind: a name added to PivotRazorSlotName without one does not compile.
const pivotKindsByName = {
    menu: menuKind, toolbar: toolbarKind, staleReport: staleReportKind, reportFilters: reportFiltersKind,
    fieldSettings: fieldSettingsKind, valueFieldSettings: valueFieldSettingsKind, labelFilter: labelFilterKind, valueFilter: valueFilterKind, group: groupKind, emptyCells: emptyCellsKind, conditionalFormats: conditionalFormatsKind, calculatedField: calculatedFieldKind, saveReport: saveReportKind,
    itemFilter: itemFilterKind, fieldList: fieldListKind, detailsTabs: detailsTabsKind, detailsDialog: detailsDialogKind,
} satisfies Record<PivotRazorSlotName, HostedSlotKind>;

/** The kinds of the pivot's slots a Razor Chrome fills, by name: for a host of a product that draws pivots, beside the
 * report grid's kinds (`gridRazorSlotKinds`). */
export const pivotRazorSlotKinds: ReadonlyMap<string, HostedSlotKind> = new Map(Object.entries(pivotKindsByName));

/**
 * What a host of pivot slots holds (ADR-0410 section 5): the Settled Mark and the inputs of the grid the slot stands
 * for, the report's or a Show Details grid's, and the keyboard handed back to it. `grids` finds that grid from the
 * slot, so a host serving several pivots, as a board's does, answers for each from the pivot the slot stands in.
 */
export function pivotSlotHostOptions(grids: PivotGrids): RazorSlotHostOptions {
    return {
        hold: slot => grids.holdSettled(slot),
        order: (handling, slot) => {
            // With no grid there is nothing to hold the inputs in: an empty report's Layout menu, whose keys typed
            // before its Razor arrives are not ordered (ADR-0410 section 5's note of 2026-10-28).
            const grid = grids.gridAround(slot);
            if (grid === undefined) void handling();
            else void grid.inOrder(handling);
        },
        keyboardBack: slot => { grids.returnKeyboard(slot); },
    };
}

/** Whether `name` is one of the pivot's slots a Razor Chrome fills. */
export function isPivotRazorSlotName(name: unknown): name is PivotRazorSlotName {
    return typeof name === 'string' && Object.hasOwn(pivotKindsByName, name);
}

/** The slots .NET fills: the pivot's, and the report grid's. */
export interface WireRazorSlots {
    readonly pivot: readonly string[];
    readonly grid: readonly string[];
}

/**
 * The Razor Chrome of one pivot (ADR-0410): mount functions for the slots .NET fills, the pivot's and its grids', and
 * the contents .NET renders for each. Each slot holds the Settled Mark and the inputs of the grid it stands for: the
 * report's, or a Show Details grid's (ADR-0240 section 6).
 */
export class RazorPivotSlots {
    readonly #host: RazorSlotHost;
    readonly #pivot: readonly PivotRazorSlotName[];
    readonly #grid: readonly GridRazorSlotName[];
    #chrome: PivotChrome | undefined;

    /** `grids` answers the grid a slot stands for, and holds a Settled Mark while the report draws no grid. */
    constructor(dotnet: DotNetHandle, names: WireRazorSlots, grids: PivotGrids) {
        this.#pivot = names.pivot.map(name => {
            if (!isPivotRazorSlotName(name)) throw new TypeError(`Internal: .NET named '${name}' as a pivot slot its Chrome fills.`);
            return name;
        });
        this.#grid = names.grid.map(name => {
            if (!isGridRazorSlotName(name)) throw new TypeError(`Internal: .NET named '${name}' as a grid slot its Chrome fills.`);
            return name;
        });
        const kinds = new Map<string, HostedSlotKind>([...pivotRazorSlotKinds, ...gridRazorSlotKinds]);
        this.#host = new RazorSlotHost(dotnet, kinds, pivotSlotHostOptions(grids));
    }

    /** The pivot's Chrome for the slots .NET fills, the same object for the pivot's life. */
    chrome(): PivotChrome | undefined {
        if (this.#pivot.length === 0 && this.#grid.length === 0) return undefined;
        if (this.#chrome !== undefined) return this.#chrome;
        // One call for every slot, so each keeps its mount function: a standing part is not drawn again for an update.
        const mounts = this.#host.mounts([...this.#pivot, ...this.#grid]);
        const pick = (names: readonly string[]): Record<string, (slot: HTMLElement, context: unknown) => () => void> =>
            Object.fromEntries(names.map(name => {
                const mount = mounts[name];
                if (mount === undefined) throw new Error(`Internal: the host made no mount for the slot '${name}'.`);
                return [name, mount];
            }));
        const grid: GridChrome<unknown> | undefined = this.#grid.length === 0 ? undefined : pick(this.#grid);
        // Each mount is handed the context of its own slot, the one its kind reads.
        const pivot: Omit<PivotChrome, 'grid'> = pick(this.#pivot);
        this.#chrome = Object.freeze({ ...pivot, ...(grid === undefined ? {} : { grid }) });
        return this.#chrome;
    }

    /** .NET rendered the contents of slot `id` for the data numbered `version` in `contents`. */
    rendered(id: number, version: number, contents: HTMLElement | null): void {
        this.#host.rendered(id, version, contents);
    }

    /** The pivot is going: every slot's contents go back to their holders, and nothing is asked of .NET again. */
    dispose(): void {
        this.#host.dispose();
    }
}

/** What the slots ask of the pivot's grids: `PivotHandle`'s. */
export interface PivotGrids {
    gridAround(element: Element): GridHandle<unknown> | undefined;
    holdSettled(element: Element): () => void;
    returnKeyboard(element: Element): void;
}

// A name the Razor wrote, as the context takes it: one of `names`, or refused by name.
function namedOf<Name extends string>(name: string, names: readonly Name[], slot: string): Name {
    const found = names.find(each => each === name);
    if (found === undefined) throw new RangeError(`The ${slot}'s Razor names '${name}', which is none of ${names.join(', ')}.`);
    return found;
}

// The elements of `contents` an attribute marks, each with its value. Not one inside an anchor: an anchor is drawn
// empty, and what stands in it is a part the pivot placed there, another slot's contents with marks of their own (the
// report filter band in the toolbar's, a menu in Layout ▾'s).
function marked(contents: HTMLElement, attribute: string): (readonly [HTMLElement, string])[] {
    // The contents' own element first: a part may mark the element it is drawn in.
    const all = [...(contents.hasAttribute(attribute) ? [contents] : []), ...contents.querySelectorAll<HTMLElement>(`[${attribute}]`)]
        .filter(element => {
            const anchor = element.parentElement?.closest(`[${pivotSlotAttributes.anchor}]`);
            return anchor === null || anchor === undefined || !contents.contains(anchor);
        });
    return all.map(element => {
        const value = element.getAttribute(attribute);
        if (value === null) throw new Error(`Internal: an element found by ${attribute} carries none.`);
        return [element, value] as const;
    });
}

/**
 * Wires a standing part's contents (ADR-0410 section 2): each button marked `data-ex-pivot-press` runs the callback
 * named, in the pivot's Input Order (ADR-0240); each control and anchor is handed in by its name, and handed back as the
 * wiring comes off, so contents moved out leave nothing of theirs for the pivot to place a popup in.
 */
function wireStanding(contents: HTMLElement, later: Later, presses: Readonly<Record<string, () => void>>,
    control: (name: string) => PivotPartRef, anchor?: (name: string) => PivotPartRef, madeOn?: () => string): () => void {
    const unwire: (() => void)[] = [wirePresses(contents, later, pivotSlotAttributes.press, name => {
        const press = presses[name];
        if (press === undefined) throw new RangeError(`A button is marked ${pivotSlotAttributes.press}="${name}": the part presses ${Object.keys(presses).join(', ')}.`);
        press();
    }, madeOn)];
    for (const [element, name] of marked(contents, pivotSlotAttributes.control)) {
        const ref = control(name);
        // A component library may write the mark on a wrapper around the control.
        ref(focusable(element, pivotSlotAttributes.control));
        unwire.push(() => { ref(null); });
    }
    for (const [element, name] of marked(contents, pivotSlotAttributes.anchor)) {
        if (anchor === undefined) throw new RangeError(`An element is marked ${pivotSlotAttributes.anchor}="${name}": the part has no anchors.`);
        const ref = anchor(name);
        ref(element);
        unwire.push(() => { ref(null); });
    }
    return () => { for (const each of unwire) each(); };
}

/** How the host takes an input made on contents .NET patched after their wiring: in its turn, once they are wired. */
type Later = (take: () => void) => void;

/** The event a press made ahead of its wiring is made again with, once the contents are wired, naming the mark it was
 * made on: no grid holds it. */
const pressAgainEvent = 'ex-pivot-press-again';

/** Wires each button `attribute` marks: a press runs `press` with the mark's value, in the pivot's Input Order. A mark no
 * part has is refused by `press` as the button is pressed. The contents hear the press, not each button: a button .NET
 * patched in stands a round trip before its wiring does (the render, then .NET's word that it rendered), and claims no
 * press until then. A press on contents newer than this wiring is taken `later`, by the wiring of what they show, once
 * it stands: their controls and anchors are handed in only then. Where `madeOn` says what a mark stands for, as an entry
 * named by its place, a press taken later is refused once that has changed (spine rule 6). A press inside an anchor is
 * the placed part's. */
function wirePresses(contents: HTMLElement, later: Later, attribute: string, press: (value: string) => void, madeOn?: () => string): () => void {
    for (const [button] of marked(contents, attribute)) button.setAttribute('data-ex-claims', 'click');
    const wiredFor = contents.getAttribute(drawnVersionAttribute);
    const heard = (event: Event): void => {
        if (event instanceof CustomEvent && event.detail !== attribute) return;
        const { target } = event;
        if (!(target instanceof Element)) return;
        const button = target.closest<HTMLElement>(`[${attribute}]`);
        if (button === null || !contents.contains(button)) return;
        const placed = button.parentElement?.closest(`[${pivotSlotAttributes.anchor}]`);
        if (placed !== null && placed !== undefined && contents.contains(placed)) return;
        const value = button.getAttribute(attribute);
        if (value === null) throw new Error(`Internal: an element found by ${attribute} carries none.`);
        // Made again, the press is on the contents this wiring stands for.
        if (event instanceof CustomEvent || contents.getAttribute(drawnVersionAttribute) === wiredFor) {
            press(value);
            return;
        }
        const made = madeOn?.();
        later(() => {
            if (contents.contains(button) && madeOn?.() === made) button.dispatchEvent(new CustomEvent(pressAgainEvent, { bubbles: true, detail: attribute }));
        });
    };
    contents.addEventListener('click', heard);
    contents.addEventListener(pressAgainEvent, heard);
    return () => {
        contents.removeEventListener('click', heard);
        contents.removeEventListener(pressAgainEvent, heard);
    };
}

/** An entry of the Field List as the contents drew it, with the Area it stands in. */
interface DrawnEntry {
    readonly area: PivotArea;
    readonly entry: PivotFieldListEntryView;
}

/** What the Areas show, by which a gesture taken on contents drawn from one view is told from one the pane shows now. */
function entriesOf(view: PivotFieldListView): string {
    return JSON.stringify(view.areas.map(area => [area.area, area.entries.map(entry => [entry.key, entry.caption, entry.values])]));
}

// The entry `key` names in `view`, by its place and what it shows, or none.
function entryNamed(view: PivotFieldListView, key: string): string | undefined {
    for (const area of view.areas) {
        const entry = area.entries.find(each => each.key === key);
        if (entry !== undefined) return JSON.stringify([area.area, entry.key, entry.caption, entry.values]);
    }
    return undefined;
}

/**
 * Wires the Field List's contents (ADR-0410 section 2, ADR-0061): the search typed, a field's checkbox and Defer Layout
 * Update ticked, Hide, Update and each entry's button pressed, and every drag and drop, in the browser. An entry is
 * pressed, dragged or dropped on as it was drawn, and only while the Areas the pane shows are the ones drawn: an entry
 * is named by its place, and a gesture on a place a newer layout gave another field does nothing (spine rule 6). An
 * entry is draggable while no menu or panel of its stands under it, as the pane is now.
 */
function wireFieldList(contents: HTMLElement, list: PivotFieldListSlotContext, drawn: () => PivotFieldListView, later: Later): () => void {
    // Each gesture reads the view the contents show as it is taken, never the one they showed when wired: a render
    // .NET has patched in stands before its wiring does.
    // An Area the Razor names, as one the pane was drawn with, and the index past its entries.
    const areaAt = (name: string): readonly [PivotArea, number] => {
        const drawnArea = drawn().areas.find(area => area.area === name);
        if (drawnArea === undefined) throw new RangeError(`An element is marked ${pivotSlotAttributes.area}="${name}", which is none of the pane's Areas.`);
        return [drawnArea.area, drawnArea.end];
    };
    const entryAt = (key: string): DrawnEntry => {
        for (const area of drawn().areas) {
            const entry = area.entries.find(each => each.key === key);
            if (entry !== undefined) return { area: area.area, entry };
        }
        throw new RangeError(`An element is marked ${pivotSlotAttributes.entry}="${key}", which names no entry the pane was drawn with.`);
    };
    const asDrawn = (): boolean => entriesOf(list.view()) === entriesOf(drawn());
    // Whether the place `key` names holds now the field it was drawn with.
    const standsAsDrawn = (key: string): boolean => entryNamed(list.view(), key) === entryNamed(drawn(), key);
    const presses: Record<string, () => void> = { close: list.close, update: list.update, 'calculated-field': list.toggleCalculatedField };
    for (const area of drawn().areas) {
        for (const { key } of area.entries) {
            if (Object.hasOwn(presses, key)) throw new Error(`Internal: the Field List's entry '${key}' takes a press's name.`);
            presses[key] = () => { if (asDrawn()) list.openMenu(entryAt(key).entry.entry); };
        }
    }
    // A folder is named by its path, and one gone since takes no press (ADR-0910).
    for (const { folder } of drawn().rows) if (folder !== undefined) presses[folder.key] = () => { list.toggleFolder(folder.key); };
    // An entry is named by its place: a press taken later is taken only while the Areas show what they showed as it was
    // made.
    const unstanding = wireStanding(contents, later, presses, key => list.control(key), key => list.anchor(key), () => entriesOf(drawn()));
    const unwire: (() => void)[] = [unstanding];
    for (const [element, name] of marked(contents, pivotSlotAttributes.area)) {
        const ref = list.area(areaAt(name)[0]);
        ref(element);
        unwire.push(() => { ref(null); });
    }
    for (const [element] of [...marked(contents, pivotSlotAttributes.field), ...marked(contents, pivotSlotAttributes.defer)]) {
        for (const box of [element, ...element.querySelectorAll('input')]) if (box instanceof HTMLInputElement && box.type === 'checkbox') box.setAttribute('data-ex-claims', 'click');
    }
    for (const [element] of marked(contents, pivotSlotAttributes.text)) element.setAttribute('data-ex-claims', '');
    // What a target stands for in this pane, never in a part the pivot placed in an entry's anchor.
    const around = (target: EventTarget | null, attribute: string): readonly [HTMLElement, string] | undefined => {
        if (!(target instanceof Element)) return undefined;
        const anchor = target.closest(`[${pivotSlotAttributes.anchor}]`);
        if (anchor !== null && contents.contains(anchor)) return undefined;
        const element = target.closest<HTMLElement>(`[${attribute}]`);
        if (element === null || !contents.contains(element)) return undefined;
        const value = element.getAttribute(attribute);
        if (value === null) throw new Error(`Internal: an element found by ${attribute} carries none.`);
        return [element, value];
    };
    const listeners: Record<string, (event: Event) => void> = {
        input: event => {
            const text = around(event.target, pivotSlotAttributes.text);
            if (text === undefined || !(event.target instanceof HTMLInputElement)) return;
            if (text[1] !== 'search') throw new RangeError(`The Field List has no text field '${text[1]}'.`);
            list.setSearch(event.target.value);
        },
        change: event => {
            const box = event.target;
            if (!(box instanceof HTMLInputElement) || box.type !== 'checkbox') return;
            if (around(box, pivotSlotAttributes.defer) !== undefined) {
                list.setDeferred(box.checked);
                return;
            }
            // The box says what the user made it, so a field the pane placed meanwhile is not taken out by a tick.
            const field = around(box, pivotSlotAttributes.field);
            if (field !== undefined && list.view().fields.find(each => each.name === field[1])?.placed !== box.checked) list.toggle(field[1]);
        },
        dragstart: event => {
            if (!(event instanceof DragEvent)) return;
            const entry = around(event.target, pivotSlotAttributes.entry);
            if (entry !== undefined) {
                // Taken on a place a newer layout gave another field: the browser's drag is refused, and nothing is dragged.
                if (standsAsDrawn(entry[1])) list.startDrag(event, { entry: entryAt(entry[1]).entry.entry });
                else event.preventDefault();
                return;
            }
            const field = around(event.target, pivotSlotAttributes.field);
            if (field !== undefined) list.startDrag(event, { field: field[1] });
        },
        dragend: event => {
            if (around(event.target, pivotSlotAttributes.entry) !== undefined || around(event.target, pivotSlotAttributes.field) !== undefined) list.endDrag();
        },
        dragover: event => {
            if (!(event instanceof DragEvent)) return;
            if ([pivotSlotAttributes.entry, pivotSlotAttributes.area, pivotSlotAttributes.fields].some(attribute => around(event.target, attribute) !== undefined)) list.dragOver(event);
        },
        dragenter: event => {
            const entry = around(event.target, pivotSlotAttributes.entry);
            if (entry !== undefined) {
                const { area, entry: drawnEntry } = entryAt(entry[1]);
                list.dragEnter(area, drawnEntry.dropIndex);
                return;
            }
            const area = around(event.target, pivotSlotAttributes.area);
            if (area !== undefined) list.dragEnter(...areaAt(area[1]));
        },
        drop: event => {
            if (!(event instanceof DragEvent)) return;
            const entry = around(event.target, pivotSlotAttributes.entry);
            const area = around(event.target, pivotSlotAttributes.area);
            if (entry === undefined && area === undefined) {
                if (around(event.target, pivotSlotAttributes.fields) !== undefined) list.dropOnList(event);
                return;
            }
            // Dropped on a place a newer layout moved: the drag ends, and nothing is dropped.
            if (!asDrawn()) {
                event.preventDefault();
                list.endDrag();
                return;
            }
            if (entry !== undefined) {
                const { area: at, entry: drawnEntry } = entryAt(entry[1]);
                list.drop(event, at, drawnEntry.dropIndex);
            } else if (area !== undefined) {
                list.drop(event, ...areaAt(area[1]));
            }
        },
    };
    for (const [type, listener] of Object.entries(listeners)) contents.addEventListener(type, listener);
    unwire.push(() => { for (const [type, listener] of Object.entries(listeners)) contents.removeEventListener(type, listener); });
    // The search the pane narrows by stays the one the field shows, though the field is drawn again; an entry under
    // which a menu or panel stands is not draggable, so a press that moves a little on it is the menu's.
    const follow = (): void => {
        const now = list.view();
        for (const [field] of marked(contents, pivotSlotAttributes.text)) {
            const box = field instanceof HTMLInputElement ? field : field.querySelector('input');
            if (box === null) throw new Error('The Field List\'s search is drawn with no field to type in.');
            if (box.value !== now.search) box.value = now.search;
        }
        const open = new Set(now.areas.flatMap(area => area.entries.filter(entry => entry.menuOpen).map(entry => entry.key)));
        for (const [element, key] of marked(contents, pivotSlotAttributes.entry)) element.draggable = !open.has(key);
    };
    follow();
    unwire.push(list.subscribe(follow));
    return () => { for (const each of unwire) each(); };
}

/**
 * Wires a menu's items (ADR-0410 section 2): one control per command, each marked with its index; a choice is a
 * `menuitemradio`, marked while it is the current one, any other a `menuitem`; a press runs the command the contents
 * were drawn under, which runs the one the pivot drew last under its id. The first enabled one takes the keyboard at
 * the request the context carries, unless `answered`.
 */
function wireMenu(contents: HTMLElement, menu: PivotMenuSlotContext, answered: boolean, drawn: () => PivotMenuView): () => void {
    const view = drawn();
    const items = new Map<number, HTMLElement>();
    for (const [control, value] of marked(contents, pivotSlotAttributes.menuItem)) {
        const index = Number(value);
        if (!Number.isSafeInteger(index) || index < 0 || index >= view.commands.length || items.has(index)) {
            throw new RangeError(`A menu's item is marked ${pivotSlotAttributes.menuItem}="${value}": each of the menu's ${view.commands.length} commands is marked once, by its index.`);
        }
        items.set(index, control);
    }
    if (items.size !== view.commands.length) throw new Error(`The menu draws ${items.size} of its ${view.commands.length} commands: mark the control of every command with ${pivotSlotAttributes.menuItem}.`);
    const unwire: (() => void)[] = [];
    for (const [index, control] of items) {
        const command = view.commands[index];
        if (command === undefined) throw new Error(`Internal: the menu's item ${index} has no command.`);
        control.setAttribute('role', command.checked === undefined ? 'menuitem' : 'menuitemradio');
        if (command.checked === undefined) control.removeAttribute('aria-checked');
        else control.setAttribute('aria-checked', String(command.checked));
        control.setAttribute('aria-disabled', String(!command.enabled));
        if (command.enabled) control.setAttribute('data-ex-claims', 'click');
        else control.removeAttribute('data-ex-claims');
        const click = (): void => {
            // The command the contents show under this index, as they were drawn: the pivot runs the one drawn last
            // under its id, and nothing where it is disabled now.
            const shown = drawn().commands[index];
            if (shown?.enabled === true) shown.invoke();
        };
        control.addEventListener('click', click);
        unwire.push(() => { control.removeEventListener('click', click); });
    }
    if (!answered && menu.focusRequest > 0) {
        // With no command enabled the pivot gives the frame the keyboard itself.
        const first = view.commands.findIndex(command => command.enabled);
        const control = items.get(first);
        if (control !== undefined) menu.takeFocus(control);
    }
    return () => { for (const each of unwire) each(); };
}

/** The words a panel's contents draw, by the names .NET reads them under, each the pivot's word of the id given. */
function wordsOf(panel: PivotPanelSlotContext, ids: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
    return Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, panel.label(id)]));
}

/** A choice as .NET is handed it. */
function choiceJson(choice: PivotChoice<string>): object {
    return { value: choice.value, label: choice.label, enabled: choice.enabled, reason: choice.reason === undefined ? null : choice.reason };
}

/** The choice an option names: one the pivot offered, never one a changed option claims. */
function offered<T extends string>(value: string, choices: readonly PivotChoice<T>[], what: string): T {
    const found = choices.find(choice => choice.value === value);
    if (found === undefined) throw new RangeError(`'${value}' is not ${what} the panel offers.`);
    return found.value;
}

/** An option's index among `count`, as a select's value names it. */
function indexOf(value: string, count: number, what: string): number {
    const index = Number(value);
    if (value === '' || !Number.isSafeInteger(index) || index < 0 || index >= count) throw new RangeError(`'${value}' names no ${what} of the ${String(count)} the panel offers.`);
    return index;
}

/** The one of `drawn`, what the contents show, that a checkbox marked with its index was drawn for. */
function drawnAt<T>(drawn: readonly T[], index: string, what: string): T {
    const found = drawn[indexOf(index, drawn.length, what)];
    if (found === undefined) throw new Error(`Internal: ${what} ${index} is among the ${String(drawn.length)} drawn, and is none.`);
    return found;
}

/** What a panel's controls do: each is the panel's own, and a panel without one refuses a control marked for it. */
interface PanelHandlers {
    /** Its buttons beside OK and Cancel, by name. */
    readonly presses?: Readonly<Record<string, () => void>>;
    /** A text field named `name` typed in. */
    readonly text?: (name: string, value: string) => void;
    /** A choice named `name` made, `value` its radio button's or select's value. */
    readonly choice?: (name: string, value: string) => void;
    /** Filter…'s checkbox of the Item at `index` ticked or unticked. */
    readonly item?: (index: number, ticked: boolean) => void;
    /** (Select All) pressed. */
    readonly all?: () => void;
    /** The draft's text of each text field, written into the field where it differs from what is typed there. */
    readonly texts?: () => Readonly<Record<string, string>>;
}

/**
 * Wires a panel's contents (ADR-0410 section 2): each text typed and choice made goes to the panel at once, in the
 * browser, and claims nothing, so its keys are the field's (ADR-0240); OK and Cancel, marked as presses, apply and
 * cancel in the pivot's Input Order. The first control takes the keyboard at the request the context carries, unless
 * `answered`.
 */
function wirePanel(contents: HTMLElement, panel: PivotPanelSlotContext, answered: boolean, later: Later, handlers: PanelHandlers): () => void {
    for (const attribute of [pivotSlotAttributes.text, pivotSlotAttributes.choice, pivotSlotAttributes.item, pivotSlotAttributes.all]) {
        for (const [element] of marked(contents, attribute)) element.setAttribute('data-ex-claims', '');
    }
    const fields = (): readonly (readonly [HTMLInputElement | HTMLTextAreaElement, string])[] => textFields(contents);
    const input = (event: Event): void => {
        const field = event.target;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
        const text = markedAround(contents, field, pivotSlotAttributes.text);
        if (text !== undefined) own(handlers.text, pivotSlotAttributes.text, text)(text, field.value);
    };
    const change = (event: Event): void => {
        const control = event.target;
        if (control instanceof HTMLSelectElement) {
            const choice = markedAround(contents, control, pivotSlotAttributes.choice);
            if (choice !== undefined) own(handlers.choice, pivotSlotAttributes.choice, choice)(choice, control.value);
            return;
        }
        if (!(control instanceof HTMLInputElement)) return;
        const choice = markedAround(contents, control, pivotSlotAttributes.choice);
        if (choice !== undefined) {
            const value = markedAround(contents, control, pivotSlotAttributes.value);
            if (value === undefined) throw new RangeError(`A radio button is marked ${pivotSlotAttributes.choice}="${choice}" with no ${pivotSlotAttributes.value} naming what it chooses.`);
            if (control.checked) own(handlers.choice, pivotSlotAttributes.choice, choice)(choice, value);
            return;
        }
        if (markedAround(contents, control, pivotSlotAttributes.all) !== undefined) {
            own(handlers.all, pivotSlotAttributes.all, '')();
            return;
        }
        const item = markedAround(contents, control, pivotSlotAttributes.item);
        if (item !== undefined) own(handlers.item, pivotSlotAttributes.item, item)(indexOf(item, Number.MAX_SAFE_INTEGER, 'Item'), control.checked);
    };
    contents.addEventListener('input', input);
    contents.addEventListener('change', change);
    const unpress = wireStanding(contents, later, { ...handlers.presses, ok: panel.apply, cancel: panel.cancel }, name => {
        throw new RangeError(`A panel's control is marked ${pivotSlotAttributes.control}="${name}": a panel hands in no control by name.`);
    });
    const texts = handlers.texts;
    const write = (): void => {
        if (texts === undefined) return;
        const now = texts();
        for (const [field, name] of fields()) {
            const text = now[name];
            if (text === undefined) throw new RangeError(`The panel's text field '${name}' has no text in the draft.`);
            if (field.value !== text) field.value = text;
        }
    };
    write();
    const unsubscribe = texts === undefined ? () => undefined : panel.subscribe(write);
    if (!answered && panel.focusRequest > 0) {
        const first = marked(contents, pivotSlotAttributes.first)[0]?.[0];
        if (first === undefined) throw new Error(`The panel's first control is not marked ${pivotSlotAttributes.first}: each request of the pivot's for the keyboard is for it.`);
        panel.takeFocus(focusable(first));
    }
    return () => {
        unsubscribe();
        unpress();
        contents.removeEventListener('input', input);
        contents.removeEventListener('change', change);
    };
}

// The text fields a panel's contents mark, each with its name.
function textFields(contents: HTMLElement): readonly (readonly [HTMLInputElement | HTMLTextAreaElement, string])[] {
    return marked(contents, pivotSlotAttributes.text).map(([element, name]) => {
        const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : element.querySelector('input, textarea');
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) throw new Error(`The panel's text field '${name}' is drawn with no field to type in.`);
        return [field, name] as const;
    });
}

// A panel's handler of a control marked `attribute`, refused by name where the panel has none.
function own<T>(handler: T | undefined, attribute: string, value: string): T {
    if (handler === undefined) throw new RangeError(`A panel's control is marked ${attribute}="${value}", which this panel has none of.`);
    return handler;
}

// The value of the element at or around `target`, inside `contents`, that carries `attribute`.
function markedAround(contents: HTMLElement, target: Element, attribute: string): string | undefined {
    const element = target.closest(`[${attribute}]`);
    if (element === null || !contents.contains(element)) return undefined;
    const value = element.getAttribute(attribute);
    if (value === null) throw new Error(`Internal: an element found by ${attribute} carries none.`);
    return value;
}

// The control a mark stands for: the element itself where it takes the keyboard, else the first control inside it, as
// a component library places its attributes on a wrapper.
function focusable(element: HTMLElement, attribute: string = pivotSlotAttributes.first): HTMLElement {
    const controls = 'input, select, textarea, button, a[href], [tabindex], [contenteditable]';
    if (element.matches(controls)) return element;
    const inside = element.querySelector<HTMLElement>(controls);
    if (inside === null) throw new Error(`The element marked ${attribute} holds no control to take the keyboard.`);
    return inside;
}
