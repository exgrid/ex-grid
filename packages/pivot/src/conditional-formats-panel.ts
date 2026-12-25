// Conditional Formatting… (ADR-0913): a Value Field's rules in their order, and the selected one's controls. Its draft is
// panels.ts's kind of draft: held until OK, and drawn by the built-in markup or a Chrome's slot alike (ADR-0390). The controls a
// rule has are data, so that a Chrome draws whichever they are and knows no rule.

import {
    formatPivotNumber, pivotCellComparisons, pivotConditionalFormat, pivotIconCount, pivotIconSets, pivotStartingSteps, setValueField, pivotConditionalFormatsEqual,
    type PivotConditionalFormat, type PivotConditionalLook, type PivotField, type PivotIconStep, type PivotLayout, type PivotOptions, type PivotScalePlace,
    type PivotScalePoint,
} from '@ex-grid/pivot-engine';
import {
    ViewListeners, type PivotChromeSlot, type PivotConditionalFormatsSlotContext, type PivotConditionalFormatsView, type PivotFormatChoice, type PivotFormatCommandId,
    type PivotFormatControl, type PivotFormatRow,
} from './chrome';
import { popupFrame } from './menu';
import { defined, elementAt } from './must';
import { actions, element, operandNumber, slottedPanel, type PanelDraft, type PanelHandlers, type PivotPanel } from './panels';
import type { PivotScreenWords } from './words';

/** What Conditional Formatting… is opened on. */
export interface ConditionalFormatsModel {
    readonly layout: PivotLayout;
    /** The Value Field, by its place in Values. */
    readonly index: number;
    /** Its caption as the report shows it. */
    readonly caption: string;
    readonly fields: readonly PivotField[];
    /** The locale a number is typed and shown in. */
    readonly locale: string;
    readonly words: PivotScreenWords;
}

type Kind = PivotConditionalFormat['kind'];
const kinds: readonly Kind[] = Object.freeze(['cell', 'top', 'average', 'error', 'colourScale', 'dataBar', 'iconSet']);

type At = PivotScalePlace['at'] | 'auto';

/** A place as its two boxes hold it. */
interface PlaceForm {
    readonly at: At;
    readonly value: string;
}

const looks = Object.freeze({
    'light-red-dark-text': { fontColour: '#9C0006', fill: '#FFC7CE' },
    'yellow-dark-text': { fontColour: '#9C5700', fill: '#FFEB9C' },
    'green-dark-text': { fontColour: '#006100', fill: '#C6EFCE' },
    'light-red': { fill: '#FFC7CE' },
    'red-text': { fontColour: '#9C0006' },
}) satisfies Readonly<Record<string, PivotConditionalLook>>;
type LookName = keyof typeof looks | 'custom';
const lookNames: readonly LookName[] = Object.freeze(['light-red-dark-text', 'yellow-dark-text', 'green-dark-text', 'light-red', 'red-text', 'custom']);

const fontStyles = ['bold', 'italic', 'underline', 'strikethrough'] as const;
type FontStyle = typeof fontStyles[number];

const averages = Object.freeze({
    above: {}, below: { below: true }, aboveOrEqual: { orEqual: true }, belowOrEqual: { below: true, orEqual: true },
} as const);
type Average = keyof typeof averages;

/** A rule as the panel's controls hold it: every kind's, so that a kind chosen and chosen back finds what was set. */
interface RuleForm {
    readonly kind: Kind;
    readonly cells: 'items' | 'all';
    readonly comparison: typeof pivotCellComparisons[number];
    readonly operand: string;
    readonly operand2: string;
    readonly side: 'top' | 'bottom';
    readonly count: string;
    readonly countOf: 'items' | 'percent';
    readonly average: Average;
    readonly look: LookName;
    readonly hasFontColour: boolean;
    readonly fontColour: string;
    readonly hasFill: boolean;
    readonly fill: string;
    readonly styles: readonly FontStyle[];
    readonly scalePoints: 2 | 3;
    readonly points: readonly (PlaceForm & { readonly colour: string })[];
    readonly barColour: string;
    readonly hasNegativeColour: boolean;
    readonly negativeColour: string;
    readonly gradient: boolean;
    readonly barOnly: boolean;
    readonly low: PlaceForm;
    readonly high: PlaceForm;
    readonly set: typeof pivotIconSets[number];
    readonly reversed: boolean;
    readonly iconOnly: boolean;
    readonly steps: readonly (PlaceForm & { readonly orEqual: boolean })[];
}

const place = (at: At, value = ''): PlaceForm => ({ at, value });

const fresh: RuleForm = Object.freeze({
    kind: 'cell', cells: 'items', comparison: 'greaterThan', operand: '', operand2: '', side: 'top', count: '10', countOf: 'items', average: 'above',
    look: 'light-red-dark-text', hasFontColour: false, fontColour: '#9C0006', hasFill: true, fill: '#FFC7CE', styles: [],
    // Excel's Green - Yellow - Red Color Scale, and its blue Data Bar.
    scalePoints: 3, points: [{ ...place('min'), colour: '#F8696B' }, { ...place('percentile', '50'), colour: '#FFEB84' }, { ...place('max'), colour: '#63BE7B' }],
    barColour: '#638EC6', hasNegativeColour: true, negativeColour: '#FF0000', gradient: true, barOnly: false, low: place('auto'), high: place('auto'),
    set: '3TrafficLights1', reversed: false, iconOnly: false, steps: [{ ...place('percent', '33'), orEqual: true }, { ...place('percent', '67'), orEqual: true }],
});

/** A number box's own number, for one not typed in: a box shows fifteen digits of it. */
type Shown = (value: number) => string;

const placeForm = (given: PivotScalePlace | PivotIconStep | undefined, shown: Shown): PlaceForm => (given === undefined ? place('auto')
    : 'value' in given ? place(given.at, shown(given.value)) : place(given.at));

// A figure as the list of rules says it, an ellipsis while none is typed.
const typedOr = (text: string): string => (text.trim() === '' ? '…' : text.trim());

function formOf(rule: PivotConditionalFormat, shown: Shown): RuleForm {
    const { kind } = rule;
    const form: RuleForm = { ...fresh, kind, cells: rule.cells === 'all' ? 'all' : 'items' };
    switch (kind) {
        case 'cell': return { ...form, ...lookForm(rule.look), comparison: rule.comparison, operand: shown(rule.operand), operand2: rule.operand2 === undefined ? '' : shown(rule.operand2) };
        case 'top': return { ...form, ...lookForm(rule.look), side: rule.bottom === true ? 'bottom' : 'top', count: shown(rule.count), countOf: rule.percent === true ? 'percent' : 'items' };
        case 'average': return { ...form, ...lookForm(rule.look), average: rule.below === true ? (rule.orEqual === true ? 'belowOrEqual' : 'below') : rule.orEqual === true ? 'aboveOrEqual' : 'above' };
        case 'error': return { ...form, ...lookForm(rule.look) };
        case 'colourScale': {
            const points = rule.points.map(point => ({ ...placeForm(point, shown), colour: point.colour }));
            return points.length === 3 ? { ...form, scalePoints: 3, points }
                : { ...form, scalePoints: 2, points: [elementAt(points, 0), elementAt(fresh.points, 1), elementAt(points, 1)] };
        }
        case 'dataBar': return {
            ...form, barColour: rule.colour, hasNegativeColour: rule.negativeColour !== undefined, ...(rule.negativeColour === undefined ? {} : { negativeColour: rule.negativeColour }),
            gradient: rule.gradient !== false, barOnly: rule.showsValue === false, low: placeForm(rule.min, shown), high: placeForm(rule.max, shown),
        };
        case 'iconSet': return {
            ...form, set: rule.set, reversed: rule.reversed === true, iconOnly: rule.showsValue === false,
            steps: rule.steps.map(step => ({ ...placeForm(step, shown), orEqual: step.orEqual !== false })),
        };
        default: throw new Error(`Internal: '${String(kind satisfies never)}' is no kind of rule.`);
    }
}

function lookForm(look: PivotConditionalLook): Partial<RuleForm> {
    const preset = lookNames.find(name => name !== 'custom' && sameLook(looks[name], look));
    return {
        look: preset === undefined ? 'custom' : preset,
        hasFontColour: look.fontColour !== undefined, ...(look.fontColour === undefined ? {} : { fontColour: look.fontColour }),
        hasFill: look.fill !== undefined, ...(look.fill === undefined ? {} : { fill: look.fill }),
        styles: fontStyles.filter(style => look[style] === true),
    };
}

const sameLook = (a: PivotConditionalLook, b: PivotConditionalLook): boolean => a.fontColour === b.fontColour && a.fill === b.fill && fontStyles.every(style => a[style] === b[style]);

/** A control's number, or why it holds none. */
type Range = 'any' | 'share' | 'items' | 'percent';

// A control as the draft holds it: what the panel shows, and what setting it makes of the rule.
interface Bound {
    readonly control: PivotFormatControl;
    readonly set: (value: string | boolean) => Partial<RuleForm>;
    /** For a number box: what the number may be. */
    readonly range?: Range;
}

interface BoundRow {
    readonly id: string;
    readonly label: string;
    readonly bound: readonly Bound[];
}

interface DraftRule {
    readonly key: string;
    readonly form: RuleForm;
    /** The rule it was opened with, while nothing of it changed: its numbers keep the digits a box does not show. */
    readonly kept?: PivotConditionalFormat;
}

/** Conditional Formatting…'s draft (ADR-0913): the rules, until OK. */
export class ConditionalFormatsDraft implements PanelDraft<PivotConditionalFormatsView> {
    readonly listeners = new ViewListeners();
    readonly #model: ConditionalFormatsModel;
    readonly #handlers: PanelHandlers;
    readonly #opened: readonly PivotConditionalFormat[] | undefined;
    #made = 0;
    #rules: readonly DraftRule[];
    #selected: string | undefined;
    #rows: readonly BoundRow[] = [];
    #view: PivotConditionalFormatsView;

    constructor(model: ConditionalFormatsModel, handlers: PanelHandlers) {
        this.#model = model;
        this.#handlers = handlers;
        this.#opened = elementAt(model.layout.values, model.index).conditionalFormats;
        const shown = (value: number): string => formatPivotNumber(value, 'G15', model.locale);
        this.#rules = this.#opened === undefined ? [] : this.#opened.map(kept => ({ key: this.#key(), form: formOf(kept, shown), kept }));
        this.#selected = this.#rules[0]?.key;
        this.#view = this.#viewOf(undefined);
    }

    get view(): PivotConditionalFormatsView {
        return this.#view;
    }

    select(key: string): void {
        // A press of a rule crossed the one that deleted it.
        if (key === this.#selected || !this.#rules.some(rule => rule.key === key)) return;
        this.#selected = key;
        this.#say(undefined);
    }

    press(command: PivotFormatCommandId): void {
        const button = this.#view.commands.find(({ id }) => id === command);
        if (button === undefined) throw new RangeError(`press is handed one of the panel's commands, not '${command}'.`);
        // A press that crossed the change that disabled it does nothing.
        if (!button.enabled) return;
        const at = this.#rules.findIndex(rule => rule.key === this.#selected);
        const rules = [...this.#rules];
        if (command === 'new') {
            // Excel puts a new rule first, where it wins over the others.
            const rule = { key: this.#key(), form: fresh };
            rules.unshift(rule);
            this.#selected = rule.key;
        } else {
            const [rule] = rules.splice(at, 1);
            if (command === 'delete') this.#selected = rules[Math.min(at, rules.length - 1)]?.key;
            else rules.splice(command === 'up' ? at - 1 : at + 1, 0, defined(rule, 'the selected rule'));
        }
        this.#rules = rules;
        this.#say(undefined);
    }

    set(id: string, value: string | boolean): void {
        const bound = this.#rows.flatMap(row => row.bound).find(({ control }) => control.id === id);
        // A change of a control the rule no longer has crossed the one that took it away.
        if (bound === undefined) return;
        const { control } = bound;
        if (typeof value !== (control.kind === 'check' ? 'boolean' : 'string')) throw new TypeError(`'${control.label}' is set to ${control.kind === 'check' ? 'true or false' : 'a text'}.`);
        if (control.kind === 'choice' && !control.choices.some(choice => choice.value === value)) throw new RangeError(`'${control.label}' has no choice '${String(value)}'.`);
        if (value === control.value) return;
        const change = bound.set(value);
        this.#rules = this.#rules.map(rule => (rule.key === this.#selected ? { key: rule.key, form: { ...rule.form, ...change } } : rule));
        this.#say(undefined);
    }

    apply(): void {
        const { layout, index, fields, locale, words } = this.#model;
        const rules: PivotConditionalFormat[] = [];
        for (const rule of this.#rules) {
            if (rule.kept !== undefined) {
                rules.push(rule.kept);
                continue;
            }
            const problem = this.#problemOf(rule);
            if (problem !== undefined) {
                this.#selected = rule.key;
                this.#say(problem);
                return;
            }
            rules.push(this.#ruleOf(rule.form));
        }
        const next = rules.length === 0 ? undefined : rules;
        if (pivotConditionalFormatsEqual(this.#opened, next)) {
            this.#handlers.cancel();
            return;
        }
        const { conditionalFormats: _before, ...value } = elementAt(layout.values, index);
        const options: PivotOptions = { locale, ...(words.label === undefined ? {} : { label: words.label }) };
        const edited = setValueField(layout, index, { ...value, ...(next === undefined ? {} : { conditionalFormats: next }) }, fields, options);
        if (edited.refusal !== undefined) throw new Error(`Internal: a Value Field that stands was refused its own settings: '${edited.refusal}'.`);
        this.#handlers.apply(edited.layout);
    }

    // ---- A rule read from its controls ------------------------------------------------------------------

    // Why the rule's controls hold no rule, in words.
    #problemOf(rule: DraftRule): string | undefined {
        const { words } = this.#model;
        for (const { control, range } of this.#rowsOf(rule).flatMap(row => row.bound)) {
            if (range === undefined || control.kind !== 'number') continue;
            const number = this.#read(control.value);
            if (range === 'items' || range === 'percent') {
                const most = range === 'percent' ? 100 : 1000;
                if (number === undefined || !Number.isInteger(number) || number < 1 || number > most) return words.fill('rule-refused-count', String(most));
            } else if (number === undefined) {
                return words.word('value-filter-not-a-number');
            } else if (range === 'share' && (number < 0 || number > 100)) {
                return words.word('rule-refused-share');
            }
        }
        const { form } = rule;
        const sets = form.look !== 'custom' || form.hasFontColour || form.hasFill || form.styles.length > 0;
        return takesLook(form.kind) && !sets ? words.word('rule-refused-look') : undefined;
    }

    #read(text: string): number | undefined {
        return operandNumber(text, this.#model.locale);
    }

    #ruleOf(form: RuleForm): PivotConditionalFormat {
        const number = (text: string): number => defined(this.#read(text), 'a number the panel found to be one');
        const placed = ({ at, value }: PlaceForm): PivotScalePlace => {
            if (at === 'auto') throw new Error('Internal: an automatic end stands nowhere.');
            return at === 'min' || at === 'max' ? { at } : { at, value: number(value) };
        };
        const cells = form.cells === 'all' ? { cells: 'all' as const } : {};
        const look = (): PivotConditionalLook => (form.look !== 'custom' ? looks[form.look] : {
            ...(form.hasFontColour ? { fontColour: form.fontColour } : {}), ...(form.hasFill ? { fill: form.fill } : {}),
            ...Object.fromEntries(form.styles.map(style => [style, true])),
        });
        switch (form.kind) {
            case 'cell': return pivotConditionalFormat({
                kind: 'cell', comparison: form.comparison, operand: number(form.operand), ...(takesTwo(form) ? { operand2: number(form.operand2) } : {}), look: look(), ...cells,
            });
            case 'top': return pivotConditionalFormat({
                kind: 'top', count: number(form.count), ...(form.countOf === 'percent' ? { percent: true } : {}), ...(form.side === 'bottom' ? { bottom: true } : {}), look: look(), ...cells,
            });
            case 'average': return pivotConditionalFormat({ kind: 'average', ...averages[form.average], look: look(), ...cells });
            case 'error': return pivotConditionalFormat({ kind: 'error', look: look(), ...cells });
            case 'colourScale': return pivotConditionalFormat({ kind: 'colourScale', points: pointsOf(form).map((point): PivotScalePoint => ({ ...placed(point), colour: point.colour })), ...cells });
            case 'dataBar': return pivotConditionalFormat({
                kind: 'dataBar', colour: form.barColour, ...(form.hasNegativeColour ? { negativeColour: form.negativeColour } : {}), ...(form.gradient ? {} : { gradient: false }),
                ...(form.low.at === 'auto' ? {} : { min: placed(form.low) }), ...(form.high.at === 'auto' ? {} : { max: placed(form.high) }), ...(form.barOnly ? { showsValue: false } : {}), ...cells,
            });
            case 'iconSet': return pivotConditionalFormat({
                kind: 'iconSet', set: form.set, ...(form.reversed ? { reversed: true } : {}), ...(form.iconOnly ? { showsValue: false } : {}),
                steps: form.steps.map((step): PivotIconStep => {
                    const at = placed(step);
                    if (!('value' in at)) throw new Error('Internal: an icon begins at a number, a percent or a percentile.');
                    return { ...at, ...(step.orEqual ? {} : { orEqual: false }) };
                }), ...cells,
            });
            default: throw new Error(`Internal: '${String(form.kind satisfies never)}' is no kind of rule.`);
        }
    }

    // ---- The view -----------------------------------------------------------------------------------------

    #rowsOf({ key, form }: DraftRule): readonly BoundRow[] {
        const { words } = this.#model;
        const word = (id: string): string => words.word(id);
        const id = (name: string): string => `${key}-${name}`;
        const choice = (name: string, label: string, value: string, values: readonly string[], says: (value: string) => string, set: (value: string) => Partial<RuleForm>): Bound => ({
            control: Object.freeze({ id: id(name), label, kind: 'choice', value, choices: Object.freeze(values.map((each): PivotFormatChoice => Object.freeze({ value: each, label: says(each) }))) }),
            set: chosen => set(String(chosen)),
        });
        const number = (name: string, label: string, value: string, range: Range, set: (value: string) => Partial<RuleForm>): Bound => ({
            control: Object.freeze({ id: id(name), label, kind: 'number', value }), range, set: typed => set(String(typed)),
        });
        const colour = (name: string, label: string, value: string, set: (value: string) => Partial<RuleForm>): Bound => ({
            // A browser's colour input writes its colour in small letters, and the layout in capitals.
            control: Object.freeze({ id: id(name), label, kind: 'colour', value }), set: chosen => set(String(chosen).toUpperCase()),
        });
        const check = (name: string, label: string, value: boolean, set: (on: boolean) => Partial<RuleForm>): Bound => ({
            control: Object.freeze({ id: id(name), label, kind: 'check', value }), set: on => set(on === true),
        });
        const row = (name: string, label: string, ...bound: readonly Bound[]): BoundRow => ({ id: id(name), label, bound });
        const placeRow = (name: string, label: string, given: PlaceForm, ats: readonly At[], set: (given: PlaceForm) => Partial<RuleForm>, ...more: readonly Bound[]): BoundRow => row(name, label,
            choice(`${name}-at`, `${label}: ${word('rule-place')}`, given.at, ats, at => word(`rule-place-${at}`), at => set({ ...given, at: defined(ats.find(each => each === at), 'a place') })),
            ...(given.at === 'auto' || given.at === 'min' || given.at === 'max' ? []
                : [number(`${name}-value`, `${label}: ${word('rule-value')}`, given.value, given.at === 'number' ? 'any' : 'share', value => set({ ...given, value }))]),
            ...more);
        const one = (name: string, label: string, bound: Bound): BoundRow => row(name, label, bound);

        const rows: BoundRow[] = [
            one('kind', word('rule-kind'), choice('kind', word('rule-kind'), form.kind, kinds, kind => word(`rule-kind-${kind}`), kind => ({ kind: defined(kinds.find(each => each === kind), 'a kind of rule') }))),
        ];
        switch (form.kind) {
            case 'cell':
                rows.push(row('condition', word('rule-condition'),
                    choice('comparison', word('rule-condition'), form.comparison, pivotCellComparisons, comparison => word(`label-${comparison}`),
                        comparison => ({ comparison: defined(pivotCellComparisons.find(each => each === comparison), 'a comparison') })),
                    number('operand', word('rule-number'), form.operand, 'any', operand => ({ operand })),
                    ...(takesTwo(form) ? [number('operand2', word('rule-number-2'), form.operand2, 'any', operand2 => ({ operand2 }))] : [])));
                break;
            case 'top':
                rows.push(row('condition', word('rule-condition'),
                    choice('side', word('rule-condition'), form.side, ['top', 'bottom'], side => word(`top-10-${side}`), side => ({ side: side === 'bottom' ? 'bottom' : 'top' })),
                    number('count', word('rule-count'), form.count, form.countOf, count => ({ count })),
                    choice('count-of', word('rule-count'), form.countOf, ['items', 'percent'], of => word(`rule-count-${of}`), of => ({ countOf: of === 'percent' ? 'percent' : 'items' }))));
                break;
            case 'average': {
                const names = averageNames;
                rows.push(one('condition', word('rule-condition'), choice('average', word('rule-condition'), form.average, names, name => word(`rule-average-${name}`),
                    name => ({ average: defined(names.find(each => each === name), 'a comparison with the average') }))));
                break;
            }
            case 'error': break;
            case 'colourScale': {
                rows.push(one('scale-points', word('rule-scale-points'), choice('scale-points', word('rule-scale-points'), String(form.scalePoints), ['2', '3'], count => word(`rule-scale-${count}`),
                    count => ({ scalePoints: count === '2' ? 2 : 3 }))));
                const ends: readonly (readonly [string, readonly At[]])[] = [['low', ['min', ...measured]], ['mid', measured], ['high', ['max', ...measured]]];
                form.points.forEach((point, i) => {
                    if (i === 1 && form.scalePoints === 2) return;
                    const [name, ats] = elementAt(ends, i);
                    const label = word(`rule-point-${name}`);
                    const set = (change: Partial<typeof point>): Partial<RuleForm> => ({ points: form.points.map((each, at) => (at === i ? { ...point, ...change } : each)) });
                    rows.push(placeRow(`point-${name}`, label, point, ats, set, colour(`point-${name}-colour`, `${label}: ${word('rule-colour')}`, point.colour, chosen => set({ colour: chosen }))));
                });
                break;
            }
            case 'dataBar':
                rows.push(
                    placeRow('bar-low', word('rule-bar-low'), form.low, ['auto', 'min', ...measured], low => ({ low })),
                    placeRow('bar-high', word('rule-bar-high'), form.high, ['auto', 'max', ...measured], high => ({ high })),
                    one('bar-colour', word('rule-bar-colour'), colour('bar-colour', word('rule-bar-colour'), form.barColour, barColour => ({ barColour }))),
                    row('bar-negative', '', check('has-negative', word('rule-bar-negative'), form.hasNegativeColour, hasNegativeColour => ({ hasNegativeColour })),
                        ...(form.hasNegativeColour ? [colour('negative-colour', word('rule-bar-negative'), form.negativeColour, negativeColour => ({ negativeColour }))] : [])),
                    row('bar-looks', '', check('gradient', word('rule-bar-gradient'), form.gradient, gradient => ({ gradient })), check('bar-only', word('rule-bar-only'), form.barOnly, barOnly => ({ barOnly }))));
                break;
            case 'iconSet': {
                const count = pivotIconCount(form.set);
                rows.push(one('set', word('rule-kind-iconSet'), choice('set', word('rule-kind-iconSet'), form.set, pivotIconSets, set => word(`rule-icons-${set}`), name => {
                    const set = defined(pivotIconSets.find(each => each === name), 'an icon set');
                    // Another number of icons starts with equal parts again, as Excel does; the same number keeps its steps.
                    return pivotIconCount(set) === count ? { set } : { set, steps: pivotStartingSteps(set).map(step => ({ ...place(step.at, String(step.value)), orEqual: true })) };
                })));
                form.steps.forEach((step, i) => {
                    const label = words.fill('rule-icon-step', String(i + 2), String(count));
                    const set = (change: Partial<typeof step>): Partial<RuleForm> => ({ steps: form.steps.map((each, at) => (at === i ? { ...step, ...change } : each)) });
                    const from = choice(`step-${i}-from`, `${label}: ${word('rule-condition')}`, step.orEqual ? 'from' : 'above', ['from', 'above'], each => word(`rule-${each}`), each => set({ orEqual: each === 'from' }));
                    const { bound, ...rest } = placeRow(`step-${i}`, label, step, measured, set);
                    rows.push({ ...rest, bound: [from, ...bound] });
                });
                rows.push(row('icon-looks', '', check('reversed', word('rule-icon-reversed'), form.reversed, reversed => ({ reversed })), check('icon-only', word('rule-icon-only'), form.iconOnly, iconOnly => ({ iconOnly }))));
                break;
            }
        }
        if (takesLook(form.kind)) {
            rows.push(one('look', word('format-heading'), choice('look', word('format-heading'), form.look, lookNames, name => word(`rule-look-${name}`), name => {
                const look = defined(lookNames.find(each => each === name), 'a format');
                // A custom format starts from the one it was chosen after.
                return look === 'custom' && form.look !== 'custom' ? { ...lookForm(looks[form.look]), look } : { look };
            })));
            if (form.look === 'custom') {
                rows.push(
                    row('font-colour', '', check('has-font-colour', word('rule-font-colour'), form.hasFontColour, hasFontColour => ({ hasFontColour })),
                        ...(form.hasFontColour ? [colour('font-colour', word('rule-font-colour'), form.fontColour, fontColour => ({ fontColour }))] : [])),
                    row('fill', '', check('has-fill', word('rule-fill'), form.hasFill, hasFill => ({ hasFill })),
                        ...(form.hasFill ? [colour('fill', word('rule-fill'), form.fill, fill => ({ fill }))] : [])),
                    row('styles', '', ...fontStyles.map(style => check(style, word(`rule-${style}`), form.styles.includes(style),
                        on => ({ styles: fontStyles.filter(each => (each === style ? on : form.styles.includes(each))) })))));
            }
        }
        rows.push(one('cells', word('rule-cells'), choice('cells', word('rule-cells'), form.cells, ['items', 'all'], cells => word(`rule-cells-${cells}`), cells => ({ cells: cells === 'all' ? 'all' : 'items' }))));
        return rows;
    }

    // A rule in the list, by what it says and the look it sets.
    #saysOf(form: RuleForm): string {
        const { words } = this.#model;
        const condition = (): string => {
            if (form.kind === 'cell') {
                const comparison = words.word(`label-${form.comparison}`);
                return takesTwo(form) ? words.fill('rule-says-numbers', comparison, typedOr(form.operand), typedOr(form.operand2)) : words.fill('rule-says-number', comparison, typedOr(form.operand));
            }
            if (form.kind === 'top') return `${words.word(`top-10-${form.side}`)} ${typedOr(form.count)}${form.countOf === 'percent' ? '%' : ''}`;
            if (form.kind === 'average') return words.word(`rule-average-${form.average}`);
            if (form.kind === 'iconSet') return words.word(`rule-icons-${form.set}`);
            return words.word(form.kind === 'colourScale' ? `rule-scale-${form.scalePoints}` : `rule-kind-${form.kind}`);
        };
        return takesLook(form.kind) ? words.fill('rule-says-format', condition(), words.word(`rule-look-${form.look}`)) : condition();
    }

    #viewOf(refusal: string | undefined): PivotConditionalFormatsView {
        const { words, caption } = this.#model;
        const at = this.#rules.findIndex(rule => rule.key === this.#selected);
        this.#rows = at < 0 ? [] : this.#rowsOf(elementAt(this.#rules, at));
        const command = (id: PivotFormatCommandId, word: string, enabled: boolean): PivotConditionalFormatsView['commands'][number] => Object.freeze({ id, label: words.word(word), enabled });
        return Object.freeze({
            title: words.fill('conditional-formats-title', caption),
            rulesLabel: words.word('rules'),
            rules: Object.freeze(this.#rules.map(({ key, form }) => Object.freeze({ key, label: this.#saysOf(form), selected: key === this.#selected }))),
            none: words.word('rules-none'),
            commands: Object.freeze([command('new', 'rule-new', true), command('delete', 'rule-delete', at >= 0), command('up', 'move-up', at > 0), command('down', 'move-down', at >= 0 && at < this.#rules.length - 1)]),
            rows: Object.freeze(this.#rows.map(({ id, label, bound }): PivotFormatRow => Object.freeze({ id, label, controls: Object.freeze(bound.map(({ control }) => control)) }))),
            ...(refusal === undefined ? {} : { refusal }),
        });
    }

    #key(): string {
        this.#made += 1;
        return `rule-${this.#made}`;
    }

    // Any change of the draft takes back a refusal said for the draft before it.
    #say(refusal: string | undefined): void {
        this.#view = this.#viewOf(refusal);
        this.listeners.tell();
    }
}

const measured: readonly At[] = Object.freeze(['number', 'percent', 'percentile']);

const averageNames: readonly Average[] = Object.freeze(['above', 'below', 'aboveOrEqual', 'belowOrEqual']);

function takesTwo({ comparison }: RuleForm): boolean {
    return comparison === 'between' || comparison === 'notBetween';
}

function takesLook(kind: Kind): boolean {
    return kind === 'cell' || kind === 'top' || kind === 'average' || kind === 'error';
}

function pointsOf(form: RuleForm): RuleForm['points'] {
    return form.scalePoints === 3 ? form.points : [elementAt(form.points, 0), elementAt(form.points, 2)];
}

/** A list of elements kept to what a view names: one that stands is kept where it is, so the keyboard stays in a control while
 * others come and go around it. */
class KeptElements<Of extends { readonly id: string }> {
    readonly #parent: HTMLElement;
    readonly #make: (of: Of) => { readonly element: HTMLElement; readonly show: (of: Of) => void };
    #standing = new Map<string, { readonly element: HTMLElement; readonly show: (of: Of) => void }>();

    constructor(parent: HTMLElement, make: (of: Of) => { readonly element: HTMLElement; readonly show: (of: Of) => void }) {
        this.#parent = parent;
        this.#make = make;
    }

    show(all: readonly Of[]): void {
        const next = new Map(all.map(of => {
            const held = this.#standing.get(of.id);
            return [of.id, held === undefined ? this.#make(of) : held] as const;
        }));
        for (const [id, { element: gone }] of this.#standing) if (!next.has(id)) gone.remove();
        let at = this.#parent.firstElementChild;
        for (const of of all) {
            const { element: standing, show } = defined(next.get(of.id), 'an element made for each');
            if (standing === at) at = at.nextElementSibling;
            else this.#parent.insertBefore(standing, at);
            show(of);
        }
        this.#standing = next;
    }
}

function controlElement(document: Document, control: PivotFormatControl, set: (id: string, value: string | boolean) => void): { readonly element: HTMLElement; readonly show: (now: PivotFormatControl) => void } {
    const { id, label } = control;
    if (control.kind === 'choice') {
        const select = element(document, 'select', 'ex-pivot-select');
        select.setAttribute('aria-label', label);
        select.append(...control.choices.map(choice => {
            const option = element(document, 'option');
            option.value = choice.value;
            option.textContent = choice.label;
            return option;
        }));
        select.addEventListener('change', () => { set(id, select.value); });
        return { element: select, show: now => { if (select.value !== now.value) select.value = String(now.value); } };
    }
    if (control.kind === 'check') {
        const row = element(document, 'label', 'ex-pivot-choice');
        const tick = element(document, 'input');
        tick.type = 'checkbox';
        const text = element(document, 'span');
        text.textContent = label;
        row.append(tick, text);
        tick.addEventListener('change', () => { set(id, tick.checked); });
        return { element: row, show: now => { tick.checked = now.value === true; } };
    }
    const input = element(document, 'input', control.kind === 'colour' ? 'ex-pivot-colour' : 'ex-pivot-text');
    input.type = control.kind === 'colour' ? 'color' : 'text';
    if (control.kind === 'number') input.inputMode = 'decimal';
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => { set(id, input.value); });
    // The browser holds a colour in small letters.
    const held = (value: string): string => (control.kind === 'colour' ? value.toLowerCase() : value);
    return { element: input, show: now => { if (input.value !== held(String(now.value))) input.value = held(String(now.value)); } };
}

/** Conditional Formatting… (ADR-0913) in its frame, drawn by `mount` where a Chrome gives one. OK is refused, the sentence said in the
 * panel and the rule it is about selected, for a box that holds no number the rule can have, and for a format that sets nothing. */
export function conditionalFormatsPanel(document: Document, model: ConditionalFormatsModel, handlers: PanelHandlers, mount?: PivotChromeSlot<PivotConditionalFormatsSlotContext>): PivotPanel {
    const { words } = model;
    const draft = new ConditionalFormatsDraft(model, handlers);
    const name = words.word('conditional-formats');
    if (mount !== undefined) {
        return slottedPanel(document, name, 'field-list', 'conditionalFormats', mount, draft, handlers.cancel, words, input => ({
            select: input((key: string) => { draft.select(key); }),
            press: input((command: PivotFormatCommandId) => { draft.press(command); }),
            set: input((id: string, value: string | boolean) => { draft.set(id, value); }),
        }));
    }
    const frame = popupFrame(document, 'field-list', 'dialog', handlers.cancel);
    frame.setAttribute('aria-label', name);
    const panel = element(document, 'div', 'ex-pivot-panel ex-pivot-formats');
    const title = element(document, 'div', 'ex-pivot-panel-title');
    title.textContent = draft.view.title;
    const list = element(document, 'div', 'ex-pivot-format-rules');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', draft.view.rulesLabel);
    const button = (className: string, pressed: () => void): HTMLButtonElement => {
        const made = element(document, 'button', className);
        made.type = 'button';
        made.setAttribute('data-ex-claims', 'click');
        made.addEventListener('click', pressed);
        return made;
    };
    const rules = new KeptElements<{ readonly id: string; readonly label: string; readonly selected: boolean }>(list, ({ id }) => {
        const rule = button('ex-pivot-format-rule', () => { draft.select(id); });
        return { element: rule, show: now => {
            if (rule.textContent !== now.label) rule.textContent = now.label;
            rule.setAttribute('aria-pressed', String(now.selected));
        } };
    });
    const none = element(document, 'div', 'ex-pivot-note');
    none.textContent = draft.view.none;
    const commands = element(document, 'div', 'ex-pivot-format-commands');
    const buttons = new Map(draft.view.commands.map(({ id, label }) => {
        const command = button('ex-pivot-format-command', () => { draft.press(id); });
        command.textContent = label;
        commands.append(command);
        return [id, command] as const;
    }));
    const controls = element(document, 'div', 'ex-pivot-format-rows');
    const rows = new KeptElements<PivotFormatRow>(controls, made => {
        const row = element(document, 'div', 'ex-pivot-row ex-pivot-format-row');
        const line = element(document, 'div', 'ex-pivot-format-controls');
        if (made.label !== '') {
            const label = element(document, 'span');
            label.textContent = made.label;
            row.append(label);
        }
        row.append(line);
        const kept = new KeptElements<PivotFormatControl>(line, control => controlElement(document, control, (id, value) => { draft.set(id, value); }));
        return { element: row, show: now => { kept.show(now.controls); } };
    });
    const refusal = element(document, 'div', 'ex-pivot-refusal');
    refusal.setAttribute('role', 'alert');
    const done = actions(document, words, () => { draft.apply(); }, handlers.cancel).box;
    panel.append(title, list, commands, controls, done);
    const first = (): HTMLElement => {
        const selected = list.querySelector<HTMLElement>('[aria-pressed="true"]');
        return selected === null ? defined(buttons.get('new'), 'New Rule') : selected;
    };
    const redraw = (): void => {
        const { view } = draft;
        const active = document.activeElement;
        const held = active instanceof HTMLElement && commands.contains(active);
        rules.show(view.rules.map(({ key: id, label, selected }) => ({ id, label, selected })));
        if (view.rules.length === 0) list.append(none);
        else none.remove();
        for (const { id, enabled } of view.commands) defined(buttons.get(id), 'a button of each command').disabled = !enabled;
        rows.show(view.rows);
        // A button that its own press disabled, Move Up at the top, hands the keyboard to the rule it moved.
        if (held && active.matches(':disabled')) first().focus();
        if (view.refusal === undefined) {
            refusal.remove();
        } else {
            refusal.textContent = view.refusal;
            done.before(refusal);
        }
    };
    redraw();
    draft.listeners.subscribe(redraw);
    frame.append(panel);
    return Object.freeze({ element: frame, takeKeyboard: () => { first().focus(); }, close: () => { draft.listeners.clear(); } });
}
