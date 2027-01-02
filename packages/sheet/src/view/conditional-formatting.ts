// Conditional Formatting (ADR-0770 section 5): the item's list, the dialog of one rule and the Rules Manager.

import type { GridHandle, GridSelection } from '@ex-grid/core';
import { ConditionalFormat, IconSet, SheetEdit, type CellRange, type Sheet, type FormatCondition } from '@ex-grid/sheet-engine';
import { overlaps } from '../../../shared/src/cell-ranges';
import type { SheetRow } from '../sheet-row';
import type { SheetRulePreset, SheetRulesChoice, SheetRuleType } from '../sheet-words';
import { barPicture } from '../sheet-bar-sample';
import { iconSetGroups, iconSetPicture } from '../sheet-icons';
import { SheetRuleForm, SheetRulesManager } from '../sheet-rule-panel';
import { readyBars, readyScales, scaleCondition, SheetRuleDraft } from '../sheet-rules';
import { choiceOf, type ChoiceParts, type SheetToolbarChoice } from '../sheet-choices';
import { colourFromRgb } from '../cell-colour';
import type { SheetHost } from './sheet-host';

/** What Conditional Formatting asks of the Sheet. */
export type ConditionalFormattingHost = Pick<SheetHost,
    'element' | 'grid' | 'isEditing' | 'notice' | 'operations' | 'panels' | 'rangeOf' | 'refusals' | 'selectionNow' | 'source'
    | 'words' | 'workbook'>;

/** Sets the Conditional Formats of the Selection and of the Sheet shown. */
export class ConditionalFormatting {
    readonly #sheet: ConditionalFormattingHost;

    constructor(sheet: ConditionalFormattingHost) {
        this.#sheet = sheet;
    }

    /** The Conditional Formatting item's list, Excel's menu: its five submenus open a list in this one's place. */
    choices(): SheetToolbarChoice[] {
        const words = this.#sheet.words;
        const opens = { opensPopover: true } as const;
        const presets = (title: SheetRulesChoice, offered: readonly SheetRulePreset[]): SheetToolbarChoice => choiceOf(words.rulesChoice(title), () => {
            this.#sheet.panels.openChoices(words.rulesChoice(title), offered.map(preset => choiceOf(words.rulePreset(preset), () => { this.#openRuleDialog(preset); }, opens)), undefined);
        }, opens);
        return [
            presets('highlight', ['greaterThan', 'lessThan', 'between', 'equal', 'textContains', 'dateOccurring', 'duplicate', 'moreRules']),
            presets('topBottom', ['top10', 'top10Percent', 'bottom10', 'bottom10Percent', 'aboveAverage', 'belowAverage', 'moreRules']),
            this.#readyRules('dataBars', (['gradient', 'solid'] as const).flatMap(fill => readyBars(fill).map(([name, bar]) => ({
                label: words.dataBarName(name), condition: { kind: 'dataBar', bar } as const, shown: { picture: (doc: Document) => barPicture(doc, bar), heading: words.dataBarFill(fill) },
            }))), 'dataBar'),
            this.#readyRules('colourScales', readyScales.map(([name, colours]) => ({
                label: words.colourScaleName(name), condition: scaleCondition(colours), shown: { strip: colours.map(colourFromRgb) },
            })), 'colourScale'),
            this.#readyRules('iconSets', iconSetGroups.flatMap(([group, sets]) => sets.map(set => ({
                label: words.iconSetName(set), condition: { kind: 'iconSet', icons: new IconSet({ set }) } as const,
                shown: { picture: (doc: Document) => iconSetPicture(doc, set), heading: words.iconSetGroup(group) },
            }))), 'iconSet'),
            choiceOf(words.rulesChoice('newRule'), () => { this.#openRuleDialog('moreRules'); }, opens),
            choiceOf(words.rulesChoice('clearSelected'), () => {
                this.over('selection', ({ sheet, ranges }) => {
                    // A Selection no rule reaches is left as it is, and no step is recorded.
                    const reached = sheet.conditionalFormats.some(rule => rule.ranges.some(range => ranges.some(cut => overlaps(range, cut))));
                    if (reached) this.set(sheet, SheetEdit.clearConditionalFormats(ranges));
                });
            }),
            choiceOf(words.rulesChoice('clearSheet'), () => {
                this.over('sheet', ({ sheet }) => { if (sheet.conditionalFormats.length > 0) this.set(sheet, SheetEdit.clearConditionalFormats()); });
            }),
            choiceOf(words.rulesChoice('manage'), () => { this.#openRulesManager(); }, opens),
        ];
    }

    // A submenu of rules that show something on every number of the Selection, each set as it is chosen, as Excel's are, and
    // More Rules…, which opens the dialog on their kind.
    #readyRules(title: 'dataBars' | 'colourScales' | 'iconSets', ready: readonly { readonly label: string; readonly condition: FormatCondition; readonly shown: ChoiceParts }[],
        type: 'dataBar' | 'colourScale' | 'iconSet'): SheetToolbarChoice {
        const words = this.#sheet.words;
        const opens = { opensPopover: true } as const;
        return choiceOf(words.rulesChoice(title), () => {
            this.#sheet.panels.openChoices(words.rulesChoice(title), [
                ...ready.map(({ label, condition, shown }) => choiceOf(label, () => {
                    this.over('selection', ({ sheet, ranges }) => { this.set(sheet, SheetEdit.addConditionalFormat(ConditionalFormat.of(ranges, condition))); });
                }, shown)),
                choiceOf(words.rulePreset('moreRules'), () => { this.#openRuleDialog('moreRules', type); }, opens),
            ], undefined);
        }, opens);
    }

    /** What a rule command acts on: the Sheet shown and the Selection as the grid holds it now. Refused while an edit
     * is open and on a Protected Sheet, the notice saying why, as every change to formats is, and so is one of the
     * Selection where no cell is selected. */
    over(of: 'selection' | 'sheet', act: (over: { readonly grid: GridHandle<SheetRow>; readonly sheet: Sheet; readonly selection: GridSelection; readonly ranges: readonly CellRange[] }) => void): void {
        const grid = this.#sheet.grid;
        const selection = this.#sheet.selectionNow;
        if (grid === undefined || selection === undefined) return;
        if (selection.isEmpty && of === 'selection') {
            this.#sheet.notice.tell(this.#sheet.words.rulesNeedSelection);
            return;
        }
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.rulesWhileEditing)) return;
        if (this.#sheet.refusals.refusedByProtection()) return;
        act({ grid, sheet: this.#sheet.source.sheet, selection, ranges: selection.ranges.map(this.#sheet.rangeOf) });
    }

    /** Sets the rules `edits` carry, as one step; the words of a refusal, or `undefined`. */
    set(sheet: Sheet, ...edits: readonly SheetEdit[]): string | undefined {
        if (this.#sheet.isEditing) return this.#sheet.words.rulesWhileEditing;
        const refusal = edits.map(edit => this.#sheet.workbook.check(sheet.name, edit)).find(each => each !== undefined);
        if (refusal !== undefined) return this.#sheet.refusals.words(refusal, sheet);
        this.#sheet.operations.performAll(edits, undefined, sheet);
        return undefined;
    }

    // The rule dialog, New Formatting Rule, over the Selection, on the fields the choice names. OK puts the rule first on
    // the Sheet, or shows why not and stays; a Selection moved or another Sheet shown ends it, as each ends Format Cells.
    #openRuleDialog(preset: SheetRulePreset, type?: SheetRuleType): void {
        this.over('selection', ({ grid, sheet, selection, ranges }) => {
            const draft = SheetRuleDraft.of(preset, ranges, sheet.culture);
            if (type !== undefined) draft.type = type;
            const panel: SheetRuleForm = new SheetRuleForm(this.#sheet.element.ownerDocument, this.#sheet.words, draft, {
                ok: rule => this.#sheet.panels.rulesDialog.settle(panel, () => this.set(sheet, SheetEdit.addConditionalFormat(rule))),
                cancel: () => { this.#sheet.panels.rulesDialog.cancel(panel); },
            });
            this.#sheet.panels.openDialog(grid, selection, panel, this.#sheet.words.rule('title.new'), () => panel.element);
        });
    }

    // The Rules Manager over the Sheet shown: OK sets the list as one step where anything in it changed.
    #openRulesManager(): void {
        this.over('sheet', ({ grid, sheet, selection, ranges }) => {
            const { culture, conditionalFormats: rules } = sheet;
            // The frame's own ear for a rule written in the manager's place, given as it mounts.
            let writing: ((open: boolean) => void) | undefined;
            const panel: SheetRulesManager = new SheetRulesManager(this.#sheet.element.ownerDocument, this.#sheet.words, culture, rules,
                rule => (rule === undefined ? SheetRuleDraft.of('moreRules', ranges, culture) : SheetRuleDraft.from(rule, culture)), {
                    ok: list => this.#sheet.panels.rulesDialog.settle(panel, () => {
                        const changed = list.length !== rules.length || list.some((rule, at) => rule !== rules[at]);
                        return changed ? this.set(sheet, SheetEdit.setConditionalFormats(list)) : undefined;
                    }),
                    cancel: () => { this.#sheet.panels.rulesDialog.cancel(panel); },
                    writing: open => { writing?.(open); },
                });
            this.#sheet.panels.openDialog(grid, selection, panel, this.#sheet.words.rule('title.manage'), context => {
                writing = context.innerPopupChanged;
                return panel.element;
            });
        });
    }
}
