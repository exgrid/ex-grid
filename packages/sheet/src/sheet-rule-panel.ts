// The rule dialog and the Rules Manager (ADR-0770 section 5; its Data Bar and Icon Set ADR-0772 section 5), Excel's New Formatting Rule and Conditional Formatting
// Rules Manager, in the grid's popover frame as the Sort dialog stands there (ADR-0732): where it stands, a press
// elsewhere and the keyboard back on the grid as it closes are the frame's. The dialog holds what is typed in a
// SheetRuleDraft, which makes the rule or says why it makes none; the manager holds the Sheet's list, and writes and edits
// a rule in the same dialog in its own place, where Escape and Cancel go back to the list. Neither decides anything: OK
// hands the rule or the list to the Sheet, which sets it or says why not.

import {
    BorderLine, CellColour, CellFill, conditionOperators, conditionPeriods, conditionTextOperators, dataBarAxes, dataBarDirections,
    type ColourScalePoint, type ConditionalFormat, type ConditionalLook, type Culture, type DataBarEnd, type IconStep, type SetIcon,
} from '@ex-grid/sheet-engine';
import { elementAt, unreachable } from './must';
import { barSample, sampleOf } from './sheet-bar-sample';
import { everyIcon, iconName, iconPicture, iconPictures, iconSetGroups } from './sheet-icons';
import {
    lookWith, rangesText, readyLook, readyLookOf, readyLooks, ruleDescription, stepFields,
    type SheetRuleBar, type SheetRuleDraft, type SheetRuleField, type SheetRulePlace, type SheetRulePoint, type SheetRuleStep,
} from './sheet-rules';
import type { SheetRuleAverage, SheetRuleLabel, SheetRuleSubject, SheetRuleType, SheetRuleWord, SheetWords } from './sheet-words';
import { isImeKey } from './ime-key';

const ruleTypes: readonly SheetRuleType[] = ['colourScale', 'dataBar', 'iconSet', 'cells', 'top', 'average', 'duplicate', 'formula'];
const subjects: readonly SheetRuleSubject[] = ['value', 'text', 'date', 'blank', 'notBlank', 'error', 'notError'];
const averages: readonly SheetRuleAverage[] = ['above', 'below', 'equalOrAbove', 'equalOrBelow'];
const lowestPlaces: readonly ColourScalePoint['at'][] = ['min', 'number', 'percent', 'formula', 'percentile'];
const middlePlaces: readonly ColourScalePoint['at'][] = ['number', 'percent', 'formula', 'percentile'];
const highestPlaces: readonly ColourScalePoint['at'][] = ['max', 'number', 'percent', 'formula', 'percentile'];
const shortestPlaces: readonly DataBarEnd['at'][] = ['auto', 'min', 'number', 'percent', 'formula', 'percentile'];
const longestPlaces: readonly DataBarEnd['at'][] = ['auto', 'max', 'number', 'percent', 'formula', 'percentile'];
const stepPlaces: readonly IconStep['at'][] = ['number', 'percent', 'formula', 'percentile'];

/** What the rule dialog tells its opener. */
export interface SheetRuleFormHooks {
    /** OK, over the rule the fields make: `undefined` where it was taken, or why it was not, which the dialog shows, staying open. */
    readonly ok: (rule: ConditionalFormat) => string | undefined;
    /** Cancel: no rule is written. */
    readonly cancel: () => void;
}

/** The rule dialog as one opening shows it. */
export class SheetRuleForm {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #draft: SheetRuleDraft;
    readonly #hooks: SheetRuleFormHooks;
    readonly #condition: HTMLElement;
    readonly #format: HTMLElement;
    readonly #refusal: HTMLElement;
    // The control of each field a refusal may be about, as the fields stand.
    readonly #fields = new Map<SheetRuleField, HTMLElement>();
    // Whether the look is chosen part by part, though it may be one of the ready ones.
    #custom: boolean;

    constructor(doc: Document, words: SheetWords, draft: SheetRuleDraft, hooks: SheetRuleFormHooks) {
        this.#doc = doc;
        this.#words = words;
        this.#draft = draft;
        this.#hooks = hooks;
        this.#custom = readyLookOf(draft.look) === 'custom';
        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-rule';
        // The grid's popover frame is the dialog, named by the title it is opened with, as it is for Format Cells.
        const appliesTo = this.#text(draft.appliesTo, typed => {
            draft.appliesTo = typed;
            this.#sayCorner();
        });
        this.#fields.set('appliesTo', appliesTo);
        const type = this.#select(ruleTypes, draft.type, each => `type.${each}`, chosen => {
            draft.type = chosen;
            this.#render();
        });
        this.#condition = this.#div('ex-sheet-rule-condition');
        this.#format = this.#div('ex-sheet-rule-format');
        this.#refusal = this.#div('ex-sheet-rule-refusal');
        this.#refusal.setAttribute('role', 'alert');
        const ok = this.#button('ok', () => { this.#ok(); });
        const cancel = this.#button('cancel', () => { hooks.cancel(); });
        this.element.append(this.#labelled('appliesTo', appliesTo), this.#labelled('type', type), this.#condition, this.#format,
            this.#div('ex-sheet-rule-foot', this.#refusal, this.#div('ex-popover-actions', ok, cancel)));
        // What was refused is said until something is changed.
        this.element.addEventListener('input', () => { this.#refusal.textContent = ''; });
        // Enter is OK wherever the keyboard stands but on a button, which Enter presses, as Excel's dialog takes it.
        this.element.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
            if (event.target instanceof HTMLButtonElement) return;
            event.preventDefault();
            this.#ok();
        });
        this.#render();
    }

    /** Puts the keyboard on the condition's first field to fill in, or on the rule's type where it has none. */
    takeKeyboard(): void {
        const field = this.#condition.querySelector<HTMLElement>('input[type="text"]:not([disabled])') ?? this.#condition.querySelector<HTMLElement>('select')
            ?? this.element.querySelector<HTMLElement>('select');
        field?.focus({ preventScroll: true });
    }

    // Draws the fields of the rule's type afresh; what is typed is the draft's, so a type gone back to has kept it.
    #render(): void {
        for (const field of this.#fields.keys()) if (field !== 'appliesTo') this.#fields.delete(field);
        this.#refusal.textContent = '';
        this.#condition.replaceChildren(...this.#conditionFields());
        this.#renderFormat();
    }

    #conditionFields(): HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        switch (draft.type) {
            case 'cells': {
                const subject = this.#select(subjects, draft.subject, each => `subject.${each}`, chosen => {
                    draft.subject = chosen;
                    this.#render();
                    this.#condition.querySelector('select')?.focus({ preventScroll: true });
                });
                return [this.#labelled('contains', subject), ...this.#subjectFields()];
            }
            case 'top': {
                const end = this.#select([false, true], draft.bottom, bottom => (bottom ? 'label.bottom' : 'label.top'), bottom => { draft.bottom = bottom; });
                end.setAttribute('aria-label', words.rule('label.rank'));
                const rank = this.#field('rank', draft.rank, typed => { draft.rank = typed; });
                rank.setAttribute('aria-label', words.rule('label.rank'));
                rank.inputMode = 'numeric';
                const percent = this.#check('percentOfRange', draft.percent, on => { draft.percent = on; });
                return [this.#row('rank', end, rank, percent)];
            }
            case 'average':
                return [this.#labelled('average', this.#select(averages, draft.average, each => `average.${each}`, chosen => { draft.average = chosen; }))];
            case 'duplicate':
                return [this.#labelled('occurs', this.#select([false, true], draft.unique, unique => (unique ? 'label.unique' : 'label.duplicate'), unique => { draft.unique = unique; }))];
            case 'formula': {
                const formula = this.#field('formula', draft.formula, typed => { draft.formula = typed; });
                formula.spellcheck = false;
                const hint = this.#div('ex-sheet-rule-hint');
                const shown = this.#labelled('formula', formula);
                shown.classList.add('ex-sheet-rule-wide');
                this.#hint = hint;
                this.#sayCorner();
                return [shown, hint];
            }
            case 'colourScale': return this.#scaleFields();
            case 'dataBar': return this.#barFields();
            case 'iconSet': return this.#iconFields();
            default: return unreachable(draft.type);
        }
    }

    #hint: HTMLElement | undefined;

    // Which cell a relative Reference is written for, as the ranges typed have it (ADR-0770 section 2).
    #sayCorner(): void {
        const corner = this.#draft.corner;
        if (this.#hint !== undefined) this.#hint.textContent = corner === undefined ? '' : this.#words.ruleFormulaFrom(corner);
    }

    #subjectFields(): HTMLElement[] {
        const draft = this.#draft;
        switch (draft.subject) {
            case 'value': {
                const operator = this.#select(conditionOperators, draft.operator, each => `operator.${each}`, chosen => {
                    draft.operator = chosen;
                    this.#render();
                    this.#condition.querySelectorAll('select').item(1).focus({ preventScroll: true });
                });
                const two = draft.operator === 'between' || draft.operator === 'notBetween';
                const first = this.#labelled(two ? 'from' : 'value', this.#field('first', draft.first, typed => { draft.first = typed; }));
                return [this.#labelled('comparison', operator), first,
                    ...(two ? [this.#labelled('to', this.#field('second', draft.second, typed => { draft.second = typed; }))] : [])];
            }
            case 'text': return [
                this.#labelled('comparison', this.#select(conditionTextOperators, draft.textOperator, each => `textOperator.${each}`, chosen => { draft.textOperator = chosen; })),
                this.#labelled('text', this.#field('text', draft.text, typed => { draft.text = typed; })),
            ];
            case 'date': return [this.#labelled('period', this.#select(conditionPeriods, draft.period, each => `period.${each}`, chosen => { draft.period = chosen; }))];
            case 'blank': case 'notBlank': case 'error': case 'notError': return [];
            default: return unreachable(draft.subject);
        }
    }

    #scaleFields(): HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        const scaleOf = this.#select([false, true], draft.threeColours, three => (three ? 'label.scaleOf3' : 'label.scaleOf2'), three => {
            draft.chooseColours(three);
            this.#render();
            this.#condition.querySelector('select')?.focus({ preventScroll: true });
        });
        const strip = this.#div('ex-sheet-rule-strip');
        strip.setAttribute('role', 'img');
        strip.setAttribute('aria-label', words.rule('label.preview'));
        const paint = (): void => {
            const colours = [draft.minimum, ...(draft.threeColours ? [draft.midpoint] : []), draft.maximum].map(({ colour }) => colour);
            strip.style.backgroundImage = `linear-gradient(to right, ${colours.join(', ')})`;
        };
        const points = ([['minimum', lowestPlaces], ...(draft.threeColours ? [['midpoint', middlePlaces] as const] : []), ['maximum', highestPlaces]] as const).map(([name, places]) => {
            const label = words.rule(`label.${name}`);
            const [at, typed] = this.#place<SheetRulePoint>(name, label, places, draft[name], place => { draft[name] = { ...draft[name], ...place }; });
            const colour = this.#colour(draft[name].colour, chosen => {
                draft[name] = { ...draft[name], colour: chosen };
                paint();
            });
            colour.setAttribute('aria-label', `${label} ${words.rule('label.colour')}`);
            return this.#row(name, at, typed, colour);
        });
        paint();
        return [this.#labelled('scaleOf', scaleOf), ...points, this.#row('preview', strip)];
    }

    // How a place among the numbers is chosen and what is typed for it, both named after `label`.
    #place<P extends SheetRulePlace>(field: SheetRuleField, label: string, places: readonly P['at'][], now: Pick<P, 'at' | 'typed'>,
        changed: (place: { readonly at: P['at'] } | { readonly typed: string }) => void): readonly [HTMLSelectElement, HTMLInputElement] {
        const at = this.#select(places, now.at, each => `point.${each}`, chosen => {
            changed({ at: chosen });
            sync(chosen);
        });
        const typed = this.#field(field, now.typed, text => { changed({ typed: text }); });
        at.setAttribute('aria-label', `${label} ${this.#words.rule('label.pointType')}`);
        typed.setAttribute('aria-label', `${label} ${this.#words.rule('label.pointValue')}`);
        // An automatic end, the lowest and the highest number take no value.
        const sync = (chosen: P['at']): void => { typed.disabled = chosen === 'auto' || chosen === 'min' || chosen === 'max'; };
        sync(now.at);
        return [at, typed];
    }

    #barFields(): HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        const preview = this.#div('ex-sheet-rule-bar');
        preview.setAttribute('role', 'img');
        preview.setAttribute('aria-label', words.rule('label.preview'));
        const set = (parts: Partial<SheetRuleBar>): void => {
            draft.bar = { ...draft.bar, ...parts };
            preview.replaceChildren(...barSample(this.#doc, sampleOf(draft.dataBarShown)));
        };
        const ends = ([['minimum', shortestPlaces], ['maximum', longestPlaces]] as const).map(([name, places]) =>
            this.#row(name, ...this.#place(name, words.rule(`label.${name}`), places, draft.bar[name], place => { set({ [name]: { ...draft.bar[name], ...place } }); })));
        const colour = (label: SheetRuleLabel, now: string, chosen: (hex: string) => void): HTMLInputElement => {
            const made = this.#colour(now, chosen);
            made.setAttribute('aria-label', `${words.rule(`label.${label}`)} ${words.rule('label.colour')}`);
            return made;
        };
        // A colour the bar has or has not: choosing one gives it.
        const optional = (label: SheetRuleLabel, has: boolean, now: string, change: (has: boolean, hex: string) => void): HTMLElement => {
            const picker = colour(label, now, hex => {
                box.checked = true;
                change(true, hex);
            });
            const check = this.#check(label, has, on => { change(on, picker.value.toUpperCase()); });
            const box = elementAt(check.getElementsByTagName('input'), 0);
            return this.#div('ex-sheet-rule-coloured', check, picker);
        };
        const { bar } = draft;
        const fill = this.#select(['gradient', 'solid'] as const, bar.fill, each => `barFill.${each}`, chosen => { set({ fill: chosen }); });
        fill.setAttribute('aria-label', words.rule('label.barFill'));
        const axis = this.#select(dataBarAxes, bar.axis, each => `axis.${each}`, chosen => { set({ axis: chosen }); });
        axis.setAttribute('aria-label', words.rule('label.axis'));
        const ownBorder = optional('ownBorder', bar.hasNegativeBorder, bar.negativeBorderColour, (on, hex) => { set({ hasNegativeBorder: on, negativeBorderColour: hex }); });
        // A bar with no outline has none on a negative number.
        const syncBorder = (): void => { for (const input of ownBorder.getElementsByTagName('input')) input.disabled = !draft.bar.hasBorder; };
        const fields = [
            ...ends,
            this.#check('barOnly', bar.barOnly, on => { set({ barOnly: on }); }),
            this.#row('barFill', fill, colour('barFill', bar.colour, hex => { set({ colour: hex }); }), optional('border', bar.hasBorder, bar.borderColour, (on, hex) => {
                set({ hasBorder: on, borderColour: hex });
                syncBorder();
            })),
            this.#row('negativeBar',
                optional('ownFill', bar.hasNegativeColour, bar.negativeColour, (on, hex) => { set({ hasNegativeColour: on, negativeColour: hex }); }), ownBorder),
            this.#row('axis', axis, colour('axis', bar.axisColour, hex => { set({ axisColour: hex }); })),
            this.#labelled('direction', this.#select(dataBarDirections, bar.direction, each => `direction.${each}`, chosen => { set({ direction: chosen }); })),
            this.#row('preview', preview),
        ];
        syncBorder();
        set({});
        return fields;
    }

    #iconFields(): HTMLElement[] {
        const draft = this.#draft;
        const words = this.#words;
        const again = (selector: string): void => {
            this.#render();
            this.#condition.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
        };
        const custom = draft.isIconExchanged;
        const style = this.#doc.createElement('select');
        style.className = 'ex-sheet-rule-icon-style';
        // The sets under Excel's headings, and what they have become where an icon is exchanged.
        style.append(...iconSetGroups.map(([name, sets]) => {
            const group = this.#doc.createElement('optgroup');
            group.label = words.iconSetGroup(name);
            group.append(...sets.map(set => option(this.#doc, words.iconSetName(set), set)));
            return group;
        }), ...(custom ? [option(this.#doc, words.rule('label.iconCustom'), 'custom')] : []));
        style.value = custom ? 'custom' : draft.iconSet;
        const offered = iconSetGroups.flatMap(([, sets]) => sets);
        style.addEventListener('change', () => {
            const chosen = offered[style.selectedIndex];
            if (chosen === undefined) return;
            draft.chooseIconSet(chosen);
            again('.ex-sheet-rule-icon-style');
        });
        const reverse = this.#button('reverseIcons', () => {
            draft.icons = draft.icons.toReversed();
            again('.ex-sheet-rule-button');
        });
        // The highest numbers' icon first, as Excel lists them; the last takes what is below them all.
        const rows = draft.icons.map((icon, at) => {
            const picture = this.#div('ex-sheet-rule-icon', ...(icon === undefined ? [] : [iconPicture(this.#doc, icon)]));
            const choice = this.#iconChoice(icon, chosen => {
                draft.icons = draft.icons.with(at, chosen);
                again(`.ex-sheet-rule-step:nth-of-type(${String(draft.icons.length - at)}) select`);
            });
            if (at === 0) return this.#div('ex-sheet-rule-step', picture, choice, this.#caption('otherwise'));
            const label = icon === undefined ? words.rule('label.noIcon') : words.iconName(iconName(icon));
            const step = elementAt(draft.steps, at - 1);
            const change = (parts: Partial<SheetRuleStep>): void => { draft.steps = draft.steps.with(at - 1, { ...elementAt(draft.steps, at - 1), ...parts }); };
            const reached = this.#select([true, false], step.orEqual, orEqual => (orEqual ? 'step.orEqual' : 'step.above'), orEqual => { change({ orEqual }); });
            reached.setAttribute('aria-label', `${label} ${words.rule('label.stepOperator')}`);
            const [place, typed] = this.#place<SheetRuleStep>(elementAt(stepFields, at - 1), label, stepPlaces, step, change);
            return this.#div('ex-sheet-rule-step', picture, choice, reached, typed, place);
        }).toReversed();
        return [
            this.#labelled('iconStyle', style),
            this.#div('ex-sheet-rule-controls', reverse, this.#check('iconOnly', draft.iconOnly, on => { draft.iconOnly = on; })),
            this.#div('ex-sheet-rule-steps', ...rows),
        ];
    }

    // The icon a step shows, any of any set, or none.
    #iconChoice(now: SetIcon | undefined, chosen: (icon: SetIcon | undefined) => void): HTMLSelectElement {
        const words = this.#words;
        const made = this.#doc.createElement('select');
        made.setAttribute('aria-label', words.rule('label.icon'));
        made.append(option(this.#doc, words.rule('label.noIcon'), ''), ...everyIcon.map(icon => option(this.#doc, words.iconName(iconName(icon)), iconName(icon))));
        made.value = now === undefined ? '' : iconName(now);
        made.addEventListener('change', () => { chosen(everyIcon.find(icon => iconName(icon) === made.value)); });
        return made;
    }

    #renderFormat(): void {
        const draft = this.#draft;
        // A colour scale, a Data Bar and an Icon Set have no look of their own.
        if (draft.type === 'colourScale' || draft.type === 'dataBar' || draft.type === 'iconSet') {
            this.#format.replaceChildren();
            return;
        }
        const sample = lookSample(this.#doc, draft.look, this.#words);
        const set = (look: ConditionalLook): void => {
            draft.look = look;
            paintLook(sample, look);
        };
        const ready = this.#select([...readyLooks.map(([name]) => name), 'custom'] as const, this.#custom ? 'custom' : readyLookOf(draft.look), each => `look.${each}`, chosen => {
            this.#custom = chosen === 'custom';
            // A Number Format a file or code gave the rule has no control here, and stays with it.
            if (chosen !== 'custom') draft.look = lookWith(readyLook(chosen), { numberFormat: draft.look.numberFormat });
            this.#renderFormat();
            this.#format.querySelector('select')?.focus({ preventScroll: true });
        });
        this.#format.replaceChildren(this.#labelled('format', ready), ...(this.#custom ? [this.#parts(set)] : []), this.#row('preview', sample),
            this.#check('stopIfTrue', draft.stopIfTrue, on => { draft.stopIfTrue = on; }));
    }

    // The parts of a look the dialog sets one by one, each left as the rule had it until its own control is touched.
    #parts(set: (look: ConditionalLook) => void): HTMLElement {
        const draft = this.#draft;
        const { look } = draft;
        const styles = (['bold', 'italic', 'underline', 'strikethrough'] as const).map(part =>
            this.#check(part, look[part] === true, on => { set(lookWith(draft.look, { [part]: on ? true : undefined })); }));
        const line = look.top ?? look.right ?? look.bottom ?? look.left;
        const coloured = (part: 'fontColour' | 'fill' | 'border', now: CellColour | undefined, unset: string, change: (chosen: CellColour | undefined) => ConditionalLook): HTMLElement => {
            const colour = this.#colour(now === undefined || now.isAutomatic ? unset : now.toString(), () => {
                box.checked = true;
                told();
            });
            colour.setAttribute('aria-label', `${this.#words.rule(`label.${part}`)} ${this.#words.rule('label.colour')}`);
            const check = this.#check(part, now !== undefined, () => { told(); });
            const box = elementAt(check.getElementsByTagName('input'), 0);
            const told = (): void => { set(change(box.checked ? CellColour.fromHex(colour.value.toUpperCase()) : undefined)); };
            return this.#div('ex-sheet-rule-coloured', check, colour);
        };
        return this.#div('ex-sheet-rule-parts',
            ...styles,
            coloured('fontColour', look.fontColour, '#9C0006', chosen => lookWith(draft.look, { fontColour: chosen })),
            coloured('fill', look.fill?.colour, '#FFC7CE', chosen => lookWith(draft.look, { fill: chosen === undefined ? undefined : CellFill.solid(chosen) })),
            coloured('border', line?.colour, '#9C0006', chosen => {
                const side = chosen === undefined ? undefined : new BorderLine('thin', chosen);
                return lookWith(draft.look, { top: side, right: side, bottom: side, left: side });
            }));
    }

    #ok(): void {
        const taken = this.#draft.take(this.#words);
        if ('refused' in taken) {
            this.#refusal.textContent = taken.refused;
            // Scrolled to, where the popover is too low to show every field: it is the one to correct.
            this.#fields.get(taken.at)?.focus();
            return;
        }
        const refused = this.#hooks.ok(taken.rule);
        if (refused !== undefined) this.#refusal.textContent = refused;
    }

    // ---- Controls ----

    #div(className: string, ...children: readonly Element[]): HTMLElement {
        const made = this.#doc.createElement('div');
        made.className = className;
        made.append(...children);
        return made;
    }

    #button(label: SheetRuleLabel, act: () => void): HTMLButtonElement {
        return ruleButton(this.#doc, this.#words, label, act);
    }

    #labelled(label: SheetRuleLabel, control: HTMLElement): HTMLElement {
        const made = this.#doc.createElement('label');
        made.className = 'ex-sheet-rule-field';
        made.append(this.#caption(label), control);
        return made;
    }

    // Several controls beside one caption, each named by itself.
    #row(label: SheetRuleLabel, ...controls: readonly HTMLElement[]): HTMLElement {
        return this.#div('ex-sheet-rule-field', this.#caption(label), this.#div('ex-sheet-rule-controls', ...controls));
    }

    #caption(label: SheetRuleLabel): HTMLElement {
        const made = this.#doc.createElement('span');
        made.className = 'ex-sheet-rule-caption';
        made.textContent = this.#words.rule(`label.${label}`);
        return made;
    }

    #text(value: string, typed: (text: string) => void): HTMLInputElement {
        const made = this.#doc.createElement('input');
        made.type = 'text';
        made.autocomplete = 'off';
        made.value = value;
        made.addEventListener('input', () => { typed(made.value); });
        return made;
    }

    #field(name: SheetRuleField, value: string, typed: (text: string) => void): HTMLInputElement {
        const made = this.#text(value, typed);
        this.#fields.set(name, made);
        return made;
    }

    #colour(value: string, chosen: (colour: string) => void): HTMLInputElement {
        const made = this.#doc.createElement('input');
        made.type = 'color';
        made.value = value.toLowerCase();
        made.addEventListener('input', () => { chosen(made.value.toUpperCase()); });
        return made;
    }

    #check(label: SheetRuleLabel, checked: boolean, changed: (on: boolean) => void): HTMLElement {
        const box = this.#doc.createElement('input');
        box.type = 'checkbox';
        box.checked = checked;
        box.addEventListener('change', () => { changed(box.checked); });
        const text = this.#doc.createElement('span');
        text.textContent = this.#words.rule(`label.${label}`);
        const made = this.#doc.createElement('label');
        made.className = 'ex-sheet-rule-check';
        made.append(box, text);
        return made;
    }

    #select<T extends string | boolean>(offered: readonly T[], now: T, word: (each: T) => SheetRuleWord, chosen: (each: T) => void): HTMLSelectElement {
        const made = this.#doc.createElement('select');
        for (const each of offered) made.append(option(this.#doc, this.#words.rule(word(each)), String(each)));
        made.selectedIndex = offered.indexOf(now);
        made.addEventListener('change', () => { chosen(elementAt(offered, made.selectedIndex)); });
        return made;
    }
}

/** What the Rules Manager tells the Sheet. */
export interface SheetRulesManagerHooks {
    /** OK, over the list as it stands: `undefined` where it was set, or why it was not, which the manager shows, staying open. */
    readonly ok: (rules: readonly ConditionalFormat[]) => string | undefined;
    /** Cancel: the Sheet's rules stay as they were. */
    readonly cancel: () => void;
    /** Whether a rule is being written in the manager's place, whose Escape goes back to the list and closes nothing. */
    readonly writing: (open: boolean) => void;
}

/** The Rules Manager as one opening shows it: the Sheet's rules in the order they are asked, and the rule dialog in its place. */
export class SheetRulesManager {
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #words: SheetWords;
    readonly #culture: Culture;
    readonly #hooks: SheetRulesManagerHooks;
    readonly #draftOf: (rule: ConditionalFormat | undefined) => SheetRuleDraft;
    readonly #list: HTMLElement;
    readonly #refusal: HTMLElement;
    readonly #contents: readonly HTMLElement[];
    readonly #buttons: Readonly<Record<'newRule' | 'editRule' | 'deleteRule' | 'moveUp' | 'moveDown', HTMLButtonElement>>;
    #rules: ConditionalFormat[];
    #chosen = 0;
    #form: SheetRuleForm | undefined;

    /** @param draftOf The rule dialog's fields over a rule of the list, or over a new one. */
    constructor(doc: Document, words: SheetWords, culture: Culture, rules: readonly ConditionalFormat[],
        draftOf: (rule: ConditionalFormat | undefined) => SheetRuleDraft, hooks: SheetRulesManagerHooks) {
        this.#doc = doc;
        this.#words = words;
        this.#culture = culture;
        this.#rules = [...rules];
        this.#draftOf = draftOf;
        this.#hooks = hooks;
        this.element = doc.createElement('div');
        this.element.className = 'ex-sheet-rules';
        const button = (label: SheetRuleLabel, act: () => void): HTMLButtonElement => ruleButton(doc, words, label, act);
        this.#buttons = {
            newRule: button('newRule', () => { this.#write(undefined); }),
            editRule: button('editRule', () => { this.#edit(); }),
            deleteRule: button('deleteRule', () => { this.#delete(); }),
            moveUp: button('moveUp', () => { this.#move(-1); }),
            moveDown: button('moveDown', () => { this.#move(1); }),
        };
        const bar = doc.createElement('div');
        bar.className = 'ex-sheet-rules-bar';
        bar.append(...Object.values(this.#buttons));
        this.#list = doc.createElement('div');
        this.#list.className = 'ex-sheet-rules-list';
        this.#list.setAttribute('role', 'listbox');
        this.#list.setAttribute('aria-label', words.rule('label.rules'));
        this.#list.addEventListener('keydown', event => { this.#onListKey(event); });
        this.#refusal = doc.createElement('div');
        this.#refusal.className = 'ex-sheet-rule-refusal';
        this.#refusal.setAttribute('role', 'alert');
        const actions = doc.createElement('div');
        actions.className = 'ex-popover-actions';
        actions.append(button('ok', () => { this.#ok(); }), button('cancel', () => { hooks.cancel(); }));
        const foot = doc.createElement('div');
        foot.className = 'ex-sheet-rule-foot';
        foot.append(this.#refusal, actions);
        this.#contents = [bar, this.#list, foot];
        // Escape while a rule is written goes back to the list, which the frame leaves to these contents then.
        this.element.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || isImeKey(event) || this.#form === undefined) return;
            event.preventDefault();
            event.stopPropagation();
            this.#back();
        });
        this.#render();
        this.element.append(...this.#contents);
    }

    /** Puts the keyboard on the first rule, or on New Rule where the Sheet has none. */
    takeKeyboard(): void {
        const row = this.#list.querySelector<HTMLElement>('[aria-selected="true"]');
        (row ?? this.#buttons.newRule).focus({ preventScroll: true });
    }

    #render(): void {
        this.#refusal.textContent = '';
        const doc = this.#doc;
        this.#list.replaceChildren(...this.#rules.map((rule, at) => {
            const row = doc.createElement('div');
            row.className = 'ex-sheet-rules-row';
            row.setAttribute('role', 'option');
            row.setAttribute('aria-selected', at === this.#chosen ? 'true' : 'false');
            row.tabIndex = at === this.#chosen ? 0 : -1;
            const part = (className: string, text: string): HTMLElement => {
                const made = doc.createElement('span');
                made.className = className;
                made.textContent = text;
                return made;
            };
            row.append(part('ex-sheet-rules-says', ruleDescription(rule, this.#words, this.#culture)), ruleSample(doc, rule, this.#words),
                part('ex-sheet-rules-ranges', rangesText(rule.ranges)), part('ex-sheet-rules-stop', rule.stopIfTrue ? this.#words.rule('label.stopIfTrue') : ''));
            row.addEventListener('pointerdown', () => { this.#choose(at); });
            row.addEventListener('focus', () => { this.#choose(at); });
            row.addEventListener('dblclick', () => { this.#edit(); });
            return row;
        }));
        if (this.#rules.length === 0) {
            const none = doc.createElement('div');
            none.className = 'ex-sheet-rules-none';
            none.textContent = this.#words.rule('label.noRules');
            this.#list.append(none);
        }
        this.#syncButtons();
    }

    #syncButtons(): void {
        const { length } = this.#rules;
        this.#buttons.editRule.disabled = length === 0;
        this.#buttons.deleteRule.disabled = length === 0;
        this.#buttons.moveUp.disabled = length === 0 || this.#chosen === 0;
        this.#buttons.moveDown.disabled = this.#chosen >= length - 1;
    }

    #choose(at: number): void {
        if (this.#chosen === at) return;
        this.#chosen = at;
        this.#list.querySelectorAll<HTMLElement>('.ex-sheet-rules-row').forEach((row, i) => {
            row.setAttribute('aria-selected', i === at ? 'true' : 'false');
            row.tabIndex = i === at ? 0 : -1;
        });
        this.#syncButtons();
    }

    #onListKey(event: KeyboardEvent): void {
        if (isImeKey(event) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || this.#rules.length === 0) return;
        const last = this.#rules.length - 1;
        const to = { ArrowUp: Math.max(0, this.#chosen - 1), ArrowDown: Math.min(last, this.#chosen + 1), Home: 0, End: last }[event.key];
        if (to !== undefined) this.#focusRule(to);
        else if (event.key === 'Enter' || event.key === ' ') this.#edit();
        else if (event.key === 'Delete') this.#delete();
        else return;
        event.preventDefault();
    }

    #focusRule(at: number): void {
        this.#choose(at);
        this.#list.querySelectorAll<HTMLElement>('.ex-sheet-rules-row').item(at).focus({ preventScroll: true });
        this.#list.querySelectorAll<HTMLElement>('.ex-sheet-rules-row').item(at).scrollIntoView({ block: 'nearest' });
    }

    #edit(): void {
        const rule = this.#rules[this.#chosen];
        if (rule !== undefined) this.#write(rule);
    }

    // The rule dialog in the list's place, over `rule` or a new one, which goes first as Excel's New Rule does.
    #write(rule: ConditionalFormat | undefined): void {
        const form = new SheetRuleForm(this.#doc, this.#words, this.#draftOf(rule), {
            ok: made => {
                if (rule === undefined) {
                    this.#rules.unshift(made);
                    this.#chosen = 0;
                } else this.#rules[this.#chosen] = made;
                this.#back();
                return undefined;
            },
            cancel: () => { this.#back(); },
        });
        this.#form = form;
        this.#hooks.writing(true);
        const title = this.#doc.createElement('div');
        title.className = 'ex-sheet-rules-title';
        title.textContent = this.#words.rule(rule === undefined ? 'title.new' : 'title.edit');
        this.element.replaceChildren(title, form.element);
        form.takeKeyboard();
    }

    #back(): void {
        this.#form = undefined;
        this.#hooks.writing(false);
        this.#render();
        this.element.replaceChildren(...this.#contents);
        this.takeKeyboard();
    }

    #delete(): void {
        if (this.#rules.length === 0) return;
        this.#rules.splice(this.#chosen, 1);
        this.#chosen = Math.max(0, Math.min(this.#chosen, this.#rules.length - 1));
        this.#render();
        this.takeKeyboard();
    }

    #move(step: number): void {
        const to = this.#chosen + step;
        const rule = this.#rules[this.#chosen];
        const other = this.#rules[to];
        if (rule === undefined || other === undefined) return;
        this.#rules[to] = rule;
        this.#rules[this.#chosen] = other;
        this.#chosen = to;
        this.#render();
        const button = this.#buttons[step < 0 ? 'moveUp' : 'moveDown'];
        if (button.disabled) this.#focusRule(to);
        else button.focus({ preventScroll: true });
    }

    #ok(): void {
        const refused = this.#hooks.ok([...this.#rules]);
        if (refused !== undefined) this.#refusal.textContent = refused;
    }
}

function ruleButton(doc: Document, words: SheetWords, label: SheetRuleLabel, act: () => void): HTMLButtonElement {
    const made = doc.createElement('button');
    made.type = 'button';
    made.className = 'ex-sheet-rule-button';
    made.textContent = words.rule(`label.${label}`);
    made.addEventListener('click', act);
    return made;
}

/** What a rule shows, as the Rules Manager shows it beside the rule: its look on sample text, a colour scale's colours, a Data Bar's bar, an Icon Set's icons. */
function ruleSample(doc: Document, { condition, look }: ConditionalFormat, words: SheetWords): HTMLElement {
    const made = (className: string, ...children: readonly Element[]): HTMLElement => {
        const element = doc.createElement('span');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        element.append(...children);
        return element;
    };
    if (condition.kind === 'dataBar') return made('ex-sheet-rule-bar', ...barSample(doc, sampleOf(condition.bar)));
    if (condition.kind === 'iconSet') return made('ex-sheet-icons', ...iconPictures(doc, condition.icons));
    if (condition.kind !== 'colourScale') return lookSample(doc, look, words);
    const strip = made('ex-sheet-rule-strip');
    strip.style.backgroundImage = `linear-gradient(to right, ${condition.points.map(({ colour }) => colour.toString()).join(', ')})`;
    return strip;
}

function option(doc: Document, text: string, value: string): HTMLOptionElement {
    const made = doc.createElement('option');
    made.value = value;
    made.textContent = text;
    return made;
}

function lookSample(doc: Document, look: ConditionalLook, words: SheetWords): HTMLElement {
    const sample = doc.createElement('span');
    sample.className = 'ex-sheet-rule-sample';
    sample.setAttribute('aria-hidden', 'true');
    sample.textContent = words.rule('label.sample');
    paintLook(sample, look);
    return sample;
}

/** Paints `look` on the sample, whose own ground and ink are a Sheet's Paper and Ink; the colours are document data (ADR-0071). */
function paintLook(sample: HTMLElement, look: ConditionalLook): void {
    sample.style.color = cssColour(look.fontColour);
    sample.style.backgroundColor = cssColour(look.fill?.colour);
    sample.style.fontWeight = look.bold === true ? 'bold' : '';
    sample.style.fontStyle = look.italic === true ? 'italic' : '';
    sample.style.textDecorationLine = [look.underline === true ? 'underline' : '', look.strikethrough === true ? 'line-through' : ''].join(' ').trim();
    sample.style.borderTop = cssLine(look.top);
    sample.style.borderRight = cssLine(look.right);
    sample.style.borderBottom = cssLine(look.bottom);
    sample.style.borderLeft = cssLine(look.left);
}

// A colour as the sample paints it, the stylesheet's own where the look sets none.
function cssColour(colour: CellColour | undefined): string {
    return colour === undefined || colour.isAutomatic ? '' : colour.toString();
}

function cssLine(side: BorderLine | undefined): string {
    return side === undefined ? '' : `1px solid ${side.colour.isAutomatic ? 'currentColor' : side.colour.toString()}`;
}
