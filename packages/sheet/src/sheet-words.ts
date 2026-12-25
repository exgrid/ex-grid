// The sentences and names ExSheet shows, in one place (ADR-0035: ExGrid writes no sentences of its own, and
// ExSheet, as its Consumer, is where they come from). Every word has an id and built-in English, and a
// Consumer replaces any of them through a label function that answers a word for an id, or `undefined` to
// keep ExSheet's; ExSheet's Japanese is chosen in one line, `sheetWords({ japanese: true })` (ADR-0370, section
// 10; ADR-0036 and ADR-0203 for ExGrid; ADR-0060 for ExPivot's). The words never follow the locale on their own.
// An id is the name of the member that says it, with the case after a dot where one member says several things.
//
// A sentence with arguments is a function of them here, and a template by its id: {0}, {1} and {2} stand for
// its arguments in the order the function takes them, so a language that orders them otherwise moves them.

import type { CellIconDrawing, CommitRefusalReason, CopyRefusalReason, EditDiscardReason, PasteRefusalReason, PlacementRefusalReason } from '@ex-grid/core';
import {
    NumberFormat, SheetSize, Value, type AutoFilterOperator, type BorderLineStyle, type CellAddress, type ConditionOperator, type ConditionPeriod, type ConditionTextOperator,
    type Culture, type DataBarAxis, type DataBarDirection, type DataBarEnd, type FormulaSyntaxError, type HorizontalAlignment, type IconSetName, type SheetRefusal, type UnreadMark,
    type UnreadReason, type ValidationAlertStyle, type ValidationNumberKind, type VerticalAlignment,
} from '@ex-grid/sheet-engine';
import type {
    BorderEdge, BorderPreset, ColourTarget, DisabledNumberFormatCategory, FontStyle, FormatCellsTab, NumberFormatCategory,
    PaletteSwatch, StandardColourName, ThemeColourName,
} from './format-cells-offer';
import { defined, unreachable } from './must';
import type { PointingRefusalReason } from './pointing-refusal';
import { englishSheetWordTable, japaneseSheetWordTable } from './sheet-word-tables';

/** Where a refused press on a grid of a Pointing Scope is worded otherwise than by its reason alone: a drag
 * that took back what its press wrote, and a column the grid no longer shows (ADR-0058). */
export type PointingRefusalWordCase = PointingRefusalReason | 'severalCellsTakenBack' | 'severalColumnsTakenBack' | 'columnNotHeld';

/** Why Format Cells' OK cannot set what it shows, by name (ADR-0071), worded by {@link SheetWords.formatCellsRefusal}. */
export type FormatCellsRefusal =
    | { readonly kind: 'noNumberFormatCode' }
    | { readonly kind: 'numberFormatNotRead'; readonly code: string; readonly reason: string }
    | { readonly kind: 'notAColour'; readonly target: ColourTarget; readonly text: string }
    | { readonly kind: 'notAFontName'; readonly text: string }
    | { readonly kind: 'notAFontSize'; readonly text: string };

/**
 * A label of Format Cells' own under the built-in Chrome (ADR-0071): its legends, fields and buttons, worded by
 * {@link SheetWords.formatCellsLabel}.
 */
export type FormatCellsLabel =
    | 'tabs' | 'category' | 'generalHint' | 'textHint' | 'decimalPlaces' | 'thousandsSeparator' | 'negativeNumbers'
    | 'type' | 'codes' | 'horizontal' | 'vertical' | 'indent' | 'wrap' | 'merge' | 'fontName' | 'fontNames' | 'fontSize' | 'fontSizes' | 'fontStyle' | 'underline' | 'underlineNone' | 'underlineSingle'
    | 'strikethrough' | 'normalFont' | 'colour' | 'lineStyle' | 'presets' | 'border' | 'preview' | 'backgroundColour'
    | 'automatic' | 'noColour' | 'moreColours' | 'locked' | 'lockedHint' | 'ok' | 'cancel';

/** The words the Sheet's find panel adds to the grid's (ADR-0332 §5): the Within choice and its two answers. */
export type SheetFindWithinWord = 'within' | 'withinSheet' | 'withinWorkbook';

/** One of the commands of a Sheet Tab's menu (ADR-0331 §4), in the order the menu offers them. */
export type SheetTabCommand = 'rename' | 'delete' | 'moveLeft' | 'moveRight' | 'copy' | 'protect' | 'unprotect' | 'tabColour' | 'hide' | 'unhide';

/** One of ExSheet's own Context Menu commands (ADR-0036). */
export type SheetContextCommand = 'insertRows' | 'deleteRows' | 'insertColumns' | 'deleteColumns' | 'hideRows' | 'unhideRows' | 'hideColumns'
    | 'unhideColumns' | 'mergeCells' | 'unmergeCells' | 'sortAscending' | 'sortDescending' | 'customSort' | 'newComment' | 'newNote' | 'replyToComment' | 'deleteComment'
    | 'editNote' | 'deleteNote' | 'formatCells';

/** One of ExSheet's own Toolbar Items (ADR-0100), in Excel's Home tab order: the default row's, and those a row of the Consumer's may hold. */
export type SheetToolbarCommand =
    | 'fontName' | 'fontSize' | 'increaseFontSize' | 'decreaseFontSize' | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'fontColour' | 'fill' | 'borders' | 'alignTop' | 'alignMiddle' | 'alignBottom'
    | 'alignLeft' | 'alignCenter' | 'alignRight' | 'decreaseIndent' | 'increaseIndent' | 'wrapText' | 'mergeCells' | 'numberFormat' | 'percent' | 'comma' | 'formatCells' | 'freezePanes' | 'sort' | 'filter' | 'conditionalFormat'
    | 'dataValidation' | 'comments';

/** A choice of the Freeze Panes menu (ADR-0730 section 4), Excel's: Freeze Panes stands as Unfreeze Panes where a pane is frozen. */
export type SheetFreezeChoice = 'freezePanes' | 'unfreezePanes' | 'freezeTopRow' | 'freezeFirstColumn';

/** A choice of the Merge & Center list (ADR-0877 section 2), Excel's four in its order. */
export type SheetMergeChoice = 'mergeCenter' | 'mergeAcross' | 'mergeCells' | 'unmergeCells';

/** A choice of the Sort menu (ADR-0732 section 5), Excel's Home tab's Sort & Filter less its filter. */
export type SheetSortChoice = 'ascending' | 'descending' | 'custom';

/** A word of the Sort dialog (ADR-0732 section 5), as Excel's Sort dialog names its parts. */
export type SheetSortDialogWord = 'title' | 'addLevel' | 'deleteLevel' | 'copyLevel' | 'moveUp' | 'moveDown' | 'header' | 'caseSensitive'
    | 'sortBy' | 'thenBy' | 'column' | 'order' | 'textAscending' | 'textDescending' | 'numberAscending' | 'numberDescending' | 'ok' | 'cancel';

/** A word of a column's AutoFilter popover (ADR-0733 section 4), as Excel's drop-down names its parts. */
export type SheetFilterWord = 'title' | 'sortAscending' | 'sortDescending' | 'sortSmallest' | 'sortLargest' | 'textFilters' | 'numberFilters'
    | 'valueList' | 'search' | 'selectAll' | 'selectAllSearchResults' | 'blanks' | 'ok' | 'cancel' | 'none' | 'and' | 'or' | 'firstOperator'
    | 'secondOperator' | 'firstValue' | 'secondValue' | 'operandMissing';

/** A choice of the Filter item's list (ADR-0733 section 4), as Excel's Sort & Filter menu names them. */
export type SheetFilterChoice = 'filter' | 'clear' | 'reapply';

/** A choice of the Conditional Formatting item's list (ADR-0770 section 5), Excel's menu; the first five open a list of their own. */
export type SheetRulesChoice = 'highlight' | 'topBottom' | 'dataBars' | 'colourScales' | 'iconSets' | 'newRule' | 'clearSelected' | 'clearSheet' | 'manage';

/** A choice of Highlight Cells Rules or of Top/Bottom Rules (ADR-0770 section 5): the rule dialog opened on that rule. */
export type SheetRulePreset = 'greaterThan' | 'lessThan' | 'between' | 'equal' | 'textContains' | 'dateOccurring' | 'duplicate'
    | 'top10' | 'top10Percent' | 'bottom10' | 'bottom10Percent' | 'aboveAverage' | 'belowAverage' | 'moreRules';

/** One of Excel's twelve colour scales (ADR-0770 section 5), named from the highest number's colour to the lowest's. */
export type SheetColourScaleName = 'greenYellowRed' | 'redYellowGreen' | 'greenWhiteRed' | 'redWhiteGreen' | 'blueWhiteRed' | 'redWhiteBlue'
    | 'whiteRed' | 'redWhite' | 'greenWhite' | 'whiteGreen' | 'greenYellow' | 'yellowGreen';

/** The colour of one of Excel's ready Data Bars (ADR-0772 section 5). */
export type SheetDataBarName = 'blue' | 'green' | 'red' | 'orange' | 'lightBlue' | 'purple';

/** How a Data Bar is filled (ADR-0772 section 5): the two headings Excel lists its ready ones under. */
export type SheetDataBarFill = 'gradient' | 'solid';

/** A heading Excel lists the icon sets under (ADR-0772 section 5). */
export type SheetIconSetGroup = 'directional' | 'shapes' | 'indicators' | 'ratings';

/** One of the drawings the icon sets are made of (ADR-0772 section 4), which a reader is told with the number beside it. */
export type SheetIconName = CellIconDrawing;

/** A rule type of the rule dialog: Excel's six (ADR-0770 section 5), its first in three, a colour scale, a Data Bar and an Icon Set (ADR-0772). */
export type SheetRuleType = 'colourScale' | 'dataBar' | 'iconSet' | 'cells' | 'top' | 'average' | 'duplicate' | 'formula';

/** What a rule of `Format only cells that contain` looks at. */
export type SheetRuleSubject = 'value' | 'text' | 'date' | 'blank' | 'notBlank' | 'error' | 'notError';

/** How a rule compares a cell with the average of its range. */
export type SheetRuleAverage = 'above' | 'below' | 'equalOrAbove' | 'equalOrBelow';

/** One of the looks the rule dialog offers ready, Excel's six, or one chosen part by part. */
export type SheetRuleLook = 'lightRedFillDarkRedText' | 'yellowFillDarkYellowText' | 'greenFillDarkGreenText' | 'lightRedFill' | 'redText' | 'redBorder' | 'custom';

/** A label of the rule dialog or of the Rules Manager. */
export type SheetRuleLabel = 'appliesTo' | 'type' | 'contains' | 'comparison' | 'value' | 'from' | 'to' | 'text' | 'period' | 'rank' | 'top' | 'bottom'
    | 'percentOfRange' | 'average' | 'occurs' | 'duplicate' | 'unique' | 'formula' | 'scaleOf' | 'scaleOf2' | 'scaleOf3' | 'minimum' | 'midpoint' | 'maximum'
    | 'pointType' | 'pointValue' | 'colour' | 'format' | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'fontColour' | 'fill' | 'border' | 'preview'
    | 'barOnly' | 'barFill' | 'negativeBar' | 'ownFill' | 'ownBorder' | 'axis' | 'direction'
    | 'iconStyle' | 'iconCustom' | 'reverseIcons' | 'iconOnly' | 'icon' | 'noIcon' | 'stepOperator' | 'otherwise'
    | 'sample' | 'stopIfTrue' | 'rules' | 'newRule' | 'editRule' | 'deleteRule' | 'moveUp' | 'moveDown' | 'noRules' | 'ok' | 'cancel';

/** A fixed word of the rule dialog or of the Rules Manager (ADR-0770 section 5), worded by {@link SheetWords.rule}. */
export type SheetRuleWord = 'title.new' | 'title.edit' | 'title.manage' | `type.${SheetRuleType}` | `subject.${SheetRuleSubject}` | `operator.${ConditionOperator}`
    | `textOperator.${ConditionTextOperator}` | `period.${ConditionPeriod}` | `average.${SheetRuleAverage}` | `point.${DataBarEnd['at']}` | `look.${SheetRuleLook}`
    | `barFill.${SheetDataBarFill}` | `axis.${DataBarAxis}` | `direction.${DataBarDirection}` | 'step.orEqual' | 'step.above' | `label.${SheetRuleLabel}`;

/** How the Rules Manager says what a rule asks (ADR-0770 section 5), worded by {@link SheetWords.ruleSays}. */
export type SheetRuleSaying = ConditionOperator | ConditionTextOperator | 'date' | 'blank' | 'notBlank' | 'error' | 'notError' | 'duplicate' | 'unique'
    | 'top' | 'topPercent' | 'bottom' | 'bottomPercent' | SheetRuleAverage | 'formula' | 'colourScale' | 'dataBar' | 'iconSet';

/** Why the rule dialog's OK cannot take what it shows (ADR-0770 section 5), worded by {@link SheetWords.ruleRefused}. */
export type SheetRuleRefusal = 'ranges' | 'missing' | 'rank' | 'number' | 'percent' | 'table';

/** What the Data Validation dialog's Allow lists (ADR-0773): Excel's eight. */
export type SheetValidationKind = 'any' | ValidationNumberKind | 'list' | 'custom';

/** A choice of the Data Validation item's list (ADR-0773 section 7). */
export type SheetValidationChoice = 'open' | 'circle' | 'clearCircles';

/** A tab of the Data Validation dialog. */
export type SheetValidationTab = 'settings' | 'input' | 'alert';

/** A label of the Data Validation dialog. */
export type SheetValidationLabel = 'allow' | 'data' | 'minimum' | 'maximum' | 'value' | 'length' | 'startDate' | 'endDate' | 'date' | 'startTime' | 'endTime' | 'time'
    | 'source' | 'formula' | 'ignoreBlank' | 'dropDown' | 'alike' | 'clearAll' | 'showInput' | 'showAlert' | 'style' | 'title' | 'inputText' | 'alertText';

/** A fixed word of data validation (ADR-0773), worded by {@link SheetWords.validation}: the dialog's, an Error Alert's own, and the
 * question a Warning or an Information asks. */
export type SheetValidationWord = 'title' | `tab.${SheetValidationTab}` | `label.${SheetValidationLabel}` | `kind.${SheetValidationKind}` | `style.${ValidationAlertStyle}`
    | `menu.${SheetValidationChoice}` | 'mixed' | 'default' | 'continue' | 'yes' | 'no' | 'list' | 'listWaits' | 'listEmpty' | 'listMoved' | 'circled' | 'itemsHint';

/** Why the Data Validation dialog's OK cannot take what it shows (ADR-0773 section 7), worded by {@link SheetWords.validationRefused}. */
export type SheetValidationRefusal = 'order' | 'date' | 'time' | 'itemComma' | 'listTooLong';

/** A fixed word of Notes and Comments (ADR-0776), worded by {@link SheetWords.annotation}: what a cell's mark is told as, the Comments
 * item's list, and the two panels'. */
export type SheetAnnotationWord = 'mark.note' | 'mark.thread' | 'mark.resolved' | 'menu.delete' | 'menu.previous' | 'menu.next' | 'label.note' | 'label.comment'
    | 'label.reply' | 'label.comments' | 'author' | 'resolved' | 'post' | 'resolve' | 'reopen' | 'deleteThread' | 'edit' | 'save' | 'close';

/** Why a command or a panel of Notes and Comments did nothing (ADR-0776 section 4), worded by {@link SheetWords.annotationRefused}. */
export type SheetAnnotationRefusal = 'empty' | 'changed' | 'none' | 'noneSelected' | 'noCell' | 'editing';

/** A preset of the Sheet Toolbar's Borders list (ADR-0100), in Excel's order. */
export type SheetToolbarBorder = 'bottom' | 'top' | 'left' | 'right' | 'none' | 'all' | 'outside' | 'thickOutside';

/**
 * The id of every word ExSheet shows: stable, so a Consumer's label function can answer it. An id with a
 * reason or a name in it takes the reason or the name as the union beside it spells it.
 */
export type SheetWordId =
    | 'formulaUnreadable' | 'addressUnreadable' | 'addressPastEdge' | 'nameOfNoPlace' | 'nameNeedsOneRange' | 'sheetNotNamed' | 'editIsOpen' | 'selectionMoved' | 'focusFormatChanged'
    | 'saveWhileEditing' | 'opening' | 'openWhileEditing' | 'opened'
    | 'openingCancelled' | 'openingRefused' | 'openingAlreadyLanded'
    | 'openingNothingToCancel' | 'editDiscardedByOpening' | 'formatKeyWhileEditing'
    | 'structureKeyWhileEditing.insert' | 'structureKeyWhileEditing.delete' | 'hidingWhileEditing' | 'hideEveryRow' | 'hideEveryColumn' | 'rowsTooTall'
    | 'goToHiddenRow' | 'goToHiddenColumn' | 'goToHiddenSheet' | 'fillFromHidden'
    | `merge.${SheetMergeChoice}` | 'mergeWarning.title' | 'mergeWarning.said' | 'mergeWarning.merge' | 'mergeWarning.cancel'
    | `sort.${SheetSortChoice}` | 'sortWhileEditing' | 'sortMultipleSelections' | 'sortNothing' | 'sortCutsArray' | 'tableKeepsRows' | 'tooManyCells' | 'sortMovesUnread' | 'sortProtected' | 'sortWarning.title'
    | 'sortWarning.said' | 'sortWarning.expand' | 'sortWarning.continue' | `sortDialog.${SheetSortDialogWord}` | 'sortDialog.columnName'
    | 'sortDialog.sameColumnTwice' | `filterPanel.${SheetFilterWord}` | 'filterPanel.clearFrom' | 'filterPanel.showRowsWhere'
    | `filterOperator.${AutoFilterOperator}` | 'filterButton' | 'filterRecords' | 'filterWhileEditing' | 'filterNothing' | 'filterProtected'
    | `rulesMenu.${SheetRulesChoice}` | `rulePreset.${SheetRulePreset}` | `colourScale.${SheetColourScaleName}`
    | `dataBarFill.${SheetDataBarFill}` | `dataBar.${SheetDataBarName}` | `iconSetGroup.${SheetIconSetGroup}` | `iconSet.${IconSetName}` | `icon.${SheetIconName}`
    | `rule.${SheetRuleWord}` | `rule.says.${SheetRuleSaying}`
    | `validation.${SheetValidationWord}` | `validation.refused.${SheetValidationRefusal}`
    | `annotation.${SheetAnnotationWord}` | `annotation.refused.${SheetAnnotationRefusal}` | 'annotation.more' | 'annotation.noteTitle' | 'annotation.threadTitle'
    | `rule.refused.${SheetRuleRefusal}` | 'rule.formulaFrom' | 'rulesNeedSelection' | 'rulesWhileEditing'
    | 'filterFillRefused' | `filterChoice.${SheetFilterChoice}` | 'filterChoiceUnavailable' | 'filterChoiceNothingToClear'
    | 'structureKeyNeedsWholeRowsOrColumns.insert' | 'structureKeyNeedsWholeRowsOrColumns.delete'
    | 'toolbarName' | 'toolbarWhileEditing' | 'toolbar.row.home' | 'toolbar.withShortcut' | `toolbar.item.${SheetToolbarCommand}` | 'toolbar.more' | 'toolbar.automatic' | 'toolbar.noFill'
    | `toolbar.border.${SheetToolbarBorder}` | 'toolbar.moreNumberFormats' | `freeze.${SheetFreezeChoice}` | 'nothingToFreeze' | 'panesFixed' | 'sheetTabsName' | 'editSheetGone'
    | 'sheetSwitchWhileEditing' | 'sheetOperationWhileEditing' | 'sheetAdded'
    | 'sheetRenamed' | 'sheetDeleted' | 'sheetMoved' | 'sheetCopied'
    | `unreadCell.${UnreadReason}` | 'unreadCell.savedValue' | 'unreadCell.noSavedValue' | 'unreadCell.dependent' | 'unreadCell.numberFormat'
    | 'cellLocked' | 'sheetProtected' | 'writeCoversLocked' | 'sheetNowProtected' | 'sheetNowUnprotected' | 'protectedSheetTabName'
    | 'sheetNotRenamed' | 'newSheetName' | 'sheetNameField' | 'sheetMenuName' | `tabCommand.${SheetTabCommand}`
    | 'onlySheet' | 'sheetGone' | 'sheetNotChanged' | 'firstSheet'
    | 'onlyShownSheet' | 'noHiddenSheet' | 'sheetHidden' | 'sheetUnhidden' | 'tabColourNone' | 'unhideSheetTitle'
    | 'lastSheet' | 'editDiscardedByNewDocument'
    | `editDiscarded.${EditDiscardReason}`
    | 'pasteReadsDifferently' | 'pasteRefusedFormula' | 'summaryRefused'
    | 'pasteTooNarrowToShow'
    | `pasteRefused.${PasteRefusalReason}`
    | `commitRefused.${CommitRefusalReason}`
    | `placementRefused.${PlacementRefusalReason}`
    | 'overwritten'
    | `copyRefused.${CopyRefusalReason}`
    | `pointingRefused.${PointingRefusalWordCase}`
    | 'pointingExtendedByKey' | 'nothingToUndo' | 'nothingToRedo'
    | `command.${SheetContextCommand}` | `find.${SheetFindWithinWord}` | 'formatCellsTitle'
    | `formatCells.tab.${FormatCellsTab}`
    | `formatCells.category.${NumberFormatCategory}`
    | `formatCells.disabled.${DisabledNumberFormatCategory}`
    | 'formatCells.noNumberFormatCode' | 'formatCells.numberFormatNotRead'
    | 'formatCells.notAColour' | 'formatCells.notAFontName' | 'formatCells.notAFontSize' | 'normalFontName'
    | `formatCells.alignment.${HorizontalAlignment}`
    | `formatCells.vertical.${VerticalAlignment}`
    | `formatCells.fontStyle.${FontStyle}`
    | `formatCells.edge.${BorderEdge}`
    | `formatCells.preset.${BorderPreset}`
    | `formatCells.lineStyle.${BorderLineStyle}`
    | `formatCells.colour.${ThemeColourName | StandardColourName}`
    | 'formatCells.colourDarker' | 'formatCells.colourLighter' | 'formatCells.colourStep'
    | `formatCells.label.${FormatCellsLabel}` | 'formatCells.symbol';

/**
 * A Consumer's word for an id, or `undefined` to keep ExSheet's own (its Japanese where that was chosen, else
 * its English). `english` is the id's English as a template: where it has `{0}` (and `{1}`, `{2}`), the word
 * answered is a template too, its arguments put in where it names them, so a language that orders them
 * otherwise moves them.
 */
export type SheetLabel = (id: SheetWordId, english: string) => string | undefined;

/** How a Sheet's words are chosen (ADR-0370, section 10): ExSheet's English, or its Japanese in one line, and
 * the Consumer's label over either. */
export interface SheetWordsChoice {
    /** ExSheet's Japanese in place of its English: Excel Japanese edition's words where Excel shows the same
     * thing (`セルの書式設定`, `表示形式`, `ユーザー定義`), and the family's own elsewhere. Never chosen by the
     * locale or the browser's language. */
    readonly japanese?: boolean | undefined;
    /** The Consumer's word for any id, which wins over ExSheet's. */
    readonly label?: SheetLabel | undefined;
}

/** Every id ExSheet has a word for: what a Consumer replaces to give ExSheet another language. */
export function sheetWordIdList(): readonly SheetWordId[] {
    // The table's keys are the union's members, which the table's type holds it to.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.keys widens a Record's keys to string
    return Object.freeze(Object.keys(englishSheetWordTable) as SheetWordId[]);
}

/** Puts the arguments into a template: `{n}` is the n-th argument. A template that names an argument the
 * sentence does not have is refused, rather than shown with the placeholder standing in it. */
function fill(id: SheetWordId, template: string, args: readonly string[]): string {
    return template.replaceAll(/\{(\d+)\}/gu, (placeholder, index: string) => {
        const arg = args[Number(index)];
        if (arg === undefined) {
            throw new RangeError(`The word for '${id}' names ${placeholder}, and the sentence has ${args.length} argument(s).`);
        }
        return arg;
    });
}

/** A Sheet's words, chosen once: ExSheet's English, or its Japanese, with the Consumer's label over either
 * (ADR-0370, section 10). */
export function sheetWords(choice: SheetWordsChoice = {}): SheetWords {
    return new SheetWords(choice);
}

/**
 * The words ExSheet shows, each through the Consumer's label function, else ExSheet's own (ADR-0370,
 * section 10). A sentence that says something of the moment is a function of what it names, and its arguments are
 * put into the template its id answers.
 */
export class SheetWords {
    readonly #label: SheetLabel | undefined;
    readonly #own: Readonly<Record<SheetWordId, string>>;

    /** The words as `choice` chooses them; none is ExSheet's English throughout. */
    constructor(choice: SheetWordsChoice = {}) {
        const { japanese, label } = choice;
        if (label !== undefined && typeof label !== 'function') {
            throw new TypeError('A Sheet\'s label is a function of a word\'s id and its English, answering its words or undefined.');
        }
        if (japanese !== undefined && typeof japanese !== 'boolean') throw new TypeError('japanese is true or false.');
        this.#label = label;
        this.#own = japanese === true ? japaneseSheetWordTable : englishSheetWordTable;
    }

    /** The word for an id: the label's, else ExSheet's own. A template is returned as it is. */
    word(id: SheetWordId): string {
        const words: unknown = this.#label?.(id, englishSheetWordTable[id]);
        if (words === undefined) return this.#own[id];
        if (typeof words !== 'string') {
            throw new TypeError(`The label answered ${typeof words} for '${id}': it answers a word, or undefined for ExSheet's own.`);
        }
        return words;
    }

    #say(id: SheetWordId, ...args: readonly string[]): string {
        return fill(id, this.word(id), args);
    }

    /** A Formula the engine could not read, with where and why: `This Formula cannot be read at character 4: …`. */
    formulaUnreadable(error: FormulaSyntaxError): string {
        return this.#say('formulaUnreadable', String(error.position + 1), error.reason);
    }

    /** What was typed into the Name Box is not a place on the Sheet (ADR-0051). */
    addressUnreadable(typed: string): string {
        return this.#say('addressUnreadable', typed);
    }

    /** A Defined Name typed into the Name Box that stands for no place on a Sheet: a constant, or a Formula (ADR-0832). */
    nameOfNoPlace(name: string): string {
        return this.#say('nameOfNoPlace', name);
    }

    /** A new Defined Name typed into the Name Box while nothing, or more than one range, is selected (ADR-0832). */
    nameNeedsOneRange(name: string): string {
        return this.#say('nameNeedsOneRange', name);
    }

    /** What was typed into the Name Box is a place past the Sheet Size, whose last cell is `edge` (ADR-0460). */
    addressPastEdge(typed: string, edge: CellAddress): string {
        return this.#say('addressPastEdge', typed, edge.toString());
    }

    /** Said where a place typed names a hidden Sheet (ADR-0735 section 4). */
    goToHiddenSheet(sheet: string): string {
        return this.#say('goToHiddenSheet', sheet);
    }

    /** The Name Box's or Go To's place starts on a row the Sheet hides, numbered from 1 (ADR-0731 section 4). */
    goToHiddenRow(row: number): string {
        return this.#say('goToHiddenRow', String(row));
    }

    /** The Name Box's or Go To's place starts on a column the Sheet hides, named by its letters (ADR-0731 section 4). */
    goToHiddenColumn(column: string): string {
        return this.#say('goToHiddenColumn', column);
    }

    /** Why a Hide or an Unhide changed nothing while an edit is open (ADR-0731 section 5). */
    get hidingWhileEditing(): string {
        return this.word('hidingWhileEditing');
    }

    /** Why Hide over every row, or every column, changed nothing: a Sheet shows at least one (ADR-0731 section 5). */
    hideEvery(rows: boolean): string {
        return this.word(rows ? 'hideEveryRow' : 'hideEveryColumn');
    }

    /** Why a height set on rows changed nothing: the Sheet would be taller than a grid can scroll (ADR-0873 section 2). */
    get rowsTooTall(): string {
        return this.word('rowsTooTall');
    }

    /** A refusal of the engine's, in its own words: the engine's refusals carry no id yet. */
    refused(refusal: SheetRefusal): string {
        return refusal.message;
    }

    /** A command over a Workbook of several Sheets that names none (ADR-0331 §6): taken against the Sheet
     * shown, its outcome would depend on whether a press on a tab reached the instance first. */
    sheetNotNamed(sheets: number): string {
        return this.#say('sheetNotNamed', String(sheets));
    }

    /** A change refused while a cell is being edited. */
    get editIsOpen(): string {
        return this.word('editIsOpen');
    }

    /** A change made from the Focus cell's format away from the Sheet, refused because the Selection moved before it
     * was set (ADR-0100). */
    get selectionMoved(): string {
        return this.word('selectionMoved');
    }

    /** Such a change, refused because the Focus cell's format changed before it was set (ADR-0100). */
    get focusFormatChanged(): string {
        return this.word('focusFormatChanged');
    }

    /** A save refused while a cell is being edited (ADR-0330 §10): it would quietly lack what is being typed. */
    get saveWhileEditing(): string {
        return this.word('saveWhileEditing');
    }

    /** An opening under way, said once as it starts (ADR-0330 §10, ADR-0240 §12). */
    get opening(): string {
        return this.word('opening');
    }

    /** An opening refused while a cell is being edited (ADR-0330 §10, ADR-0048). */
    get openWhileEditing(): string {
        return this.word('openWhileEditing');
    }

    /** A file opened. */
    get opened(): string {
        return this.word('opened');
    }

    /** An opening cancelled. */
    get openingCancelled(): string {
        return this.word('openingCancelled');
    }

    /** An opening refused, with the reason the file was refused for. */
    openingRefused(reason: string): string {
        return this.#say('openingRefused', reason);
    }

    /** The Escape that found the opening landed (ADR-0240 §12). */
    get openingAlreadyLanded(): string {
        return this.word('openingAlreadyLanded');
    }

    /** An Escape that found the opening over, refused or cancelled already: said, never swallowed (ADR-0240 §12). */
    get openingNothingToCancel(): string {
        return this.word('openingNothingToCancel');
    }

    /** What was typed, thrown away by a file opened during the edit. */
    get editDiscardedByOpening(): string {
        return this.word('editDiscardedByOpening');
    }

    /** A formatting key while an edit is open (ADR-0071): Excel formats the selected characters there, and a
     * Cell Format is per cell. */
    get formatKeyWhileEditing(): string {
        return this.word('formatKeyWhileEditing');
    }

    /** An insert or delete key while an edit is open (ADR-0050 item 14, 2026-10-02). */
    structureKeyWhileEditing(insert: boolean): string {
        return this.word(insert ? 'structureKeyWhileEditing.insert' : 'structureKeyWhileEditing.delete');
    }

    /** An insert or delete key over a Selection of neither whole rows nor whole columns (ADR-0050 item 14,
     * 2026-10-02): Excel shifts cells there, and ExSheet shifts none. */
    structureKeyNeedsWholeRowsOrColumns(insert: boolean): string {
        return this.word(insert ? 'structureKeyNeedsWholeRowsOrColumns.insert' : 'structureKeyNeedsWholeRowsOrColumns.delete');
    }

    /** The Sheet Toolbar's accessible name (ADR-0100). */
    get toolbarName(): string {
        return this.word('toolbarName');
    }

    /** The Sheet Toolbar's default row, Excel's Home tab (ADR-0100). */
    get toolbarHomeRow(): string {
        return this.word('toolbar.row.home');
    }

    /** A Toolbar Item's name (ADR-0100): `Bold`. */
    toolbarItem(command: SheetToolbarCommand): string {
        return this.word(`toolbar.item.${command}`);
    }

    /** A Toolbar Item's tooltip, its name with its key (ADR-0100): `Bold (Ctrl+B)`. */
    toolbarItemWithShortcut(name: string, shortcut: string): string {
        return this.#say('toolbar.withShortcut', name, shortcut);
    }

    /** A split control's arrow, which opens its list: `Borders, more`. */
    toolbarMore(name: string): string {
        return this.#say('toolbar.more', name);
    }

    /** The Font Colour list's first choice, which takes the colour away: Excel's Automatic. */
    get toolbarAutomatic(): string {
        return this.word('toolbar.automatic');
    }

    /** The Fill Colour list's first choice, which takes the fill away: Excel's No Fill. */
    get toolbarNoFill(): string {
        return this.word('toolbar.noFill');
    }

    /** A preset of the Borders list: `Bottom Border`. */
    toolbarBorder(preset: SheetToolbarBorder): string {
        return this.word(`toolbar.border.${preset}`);
    }

    /** The Number Format list's last choice, which opens Format Cells: Excel's More Number Formats…. */
    get toolbarMoreNumberFormats(): string {
        return this.word('toolbar.moreNumberFormats');
    }

    /** A choice of the Merge & Center list (ADR-0877): `Merge Across`. */
    mergeChoice(choice: SheetMergeChoice): string {
        return this.word(`merge.${choice}`);
    }

    /** What is asked before a merge that would discard values, and its two choices (ADR-0877 section 2). */
    mergeWarning(part: 'title' | 'merge' | 'cancel'): string {
        return this.word(`mergeWarning.${part}`);
    }

    /** Excel's words for it, with how many cells would lose what they hold. */
    mergeWarningSaid(discarded: number): string {
        return this.#say('mergeWarning.said', String(discarded));
    }

    /** A choice of the Sort menu and the Context Menu (ADR-0732 section 5): `Sort A to Z`. */
    sortChoice(choice: SheetSortChoice): string {
        return this.word(`sort.${choice}`);
    }

    /** A sort refused while a cell is being edited (ADR-0732 section 4). */
    get sortWhileEditing(): string {
        return this.word('sortWhileEditing');
    }

    /** A sort refused over a Selection of several ranges, in Excel's words (ADR-0732 section 4). */
    get sortMultipleSelections(): string {
        return this.word('sortMultipleSelections');
    }

    /** A sort from a cell with nothing round it, or of a range that holds nothing (ADR-0732 section 4). */
    get sortNothing(): string {
        return this.word('sortNothing');
    }

    /** A sort refused over a cell of a Spill Range, in Excel's words (ADR-0732 section 4). */
    get sortCutsArray(): string {
        return this.word('sortCutsArray');
    }

    /** Rows not deleted because a Sheet Table would lose its header row or its last row of data (ADR-0833). */
    get tableKeepsRows(): string {
        return this.word('tableKeepsRows');
    }

    /** A paste, a fill or a Ctrl+Enter refused because it would write more than `most` cells, written as `culture` groups
     * a number's digits (ADR-0050 item 10). */
    tooManyCells(most: number, culture: Culture): string {
        return this.#say('tooManyCells', NumberFormat.parse('#,##0').format(Value.fromNumber(most), culture).text);
    }

    /** A sort refused because it would move the Unread Cell `cell` (ADR-0835). */
    sortMovesUnread(cell: CellAddress): string {
        return this.#say('sortMovesUnread', cell.toString());
    }

    /**
     * Why a cell shows what the engine did not compute, or could not show as its file does (ADR-0835): shown at the cell
     * the Focus or the pointer rests on. `lacksValue` where the file saved no Value for its Formula.
     */
    unreadMark(mark: UnreadMark, lacksValue: boolean): string {
        switch (mark.kind) {
            case 'formula': return this.#say(lacksValue ? 'unreadCell.noSavedValue' : 'unreadCell.savedValue', this.word(`unreadCell.${mark.reason}`));
            case 'dependent': return this.word('unreadCell.dependent');
            case 'numberFormat': return this.#say('unreadCell.numberFormat', mark.code);
            default: return unreachable(mark);
        }
    }

    /** A sort refused because `sheet` is protected (ADR-0732 section 4, ADR-0650). */
    sortProtected(sheet: string): string {
        return this.#say('sortProtected', sheet);
    }

    /** The Sort Warning's title, its sentence, and its two choices (ADR-0732 section 3). */
    sortWarning(part: 'title' | 'said' | 'expand' | 'continue'): string {
        return this.word(`sortWarning.${part}`);
    }

    /** A word of a column's AutoFilter popover (ADR-0733 section 4): `Sort A to Z`. */
    filterPanel(word: SheetFilterWord): string {
        return this.word(`filterPanel.${word}`);
    }

    /** The popover's Clear Filter From, naming the column by its header: `Clear Filter From "Region"`. */
    filterClearFrom(column: string): string {
        return this.#say('filterPanel.clearFrom', column);
    }

    /** The condition form's caption, naming the column by its header: `Show rows where: Region`. */
    filterShowRowsWhere(column: string): string {
        return this.#say('filterPanel.showRowsWhere', column);
    }

    /** An operator of Text Filters and Number Filters, as Excel's Custom AutoFilter names it: `begins with`. */
    filterOperator(operator: AutoFilterOperator): string {
        return this.word(`filterOperator.${operator}`);
    }

    /** A header cell's AutoFilter button, naming its column: `Region: filter` (ADR-0734's label). */
    filterButton(column: string): string {
        return this.#say('filterButton', column);
    }

    /** Excel's status while a criterion filters (ADR-0733 section 5): `3 of 6 records found`. */
    filterRecords(shown: number, all: number): string {
        return this.#say('filterRecords', String(shown), String(all));
    }

    /** Filtering refused while a cell is being edited (ADR-0733 section 4). */
    get filterWhileEditing(): string {
        return this.word('filterWhileEditing');
    }

    /** Filter from a cell with nothing round it, or over a single row, which has no rows below a header (ADR-0733 section 4). */
    get filterNothing(): string {
        return this.word('filterNothing');
    }

    /** Filtering refused because `sheet` is protected (ADR-0733 section 6, ADR-0650). */
    filterProtected(sheet: string): string {
        return this.#say('filterProtected', sheet);
    }

    /** A choice of the Filter item's list (ADR-0733 section 4): `Reapply`. */
    filterChoice(choice: SheetFilterChoice): string {
        return this.word(`filterChoice.${choice}`);
    }

    /** Why Clear and Reapply are unavailable: the Sheet shown has no AutoFilter. */
    get filterChoiceUnavailable(): string {
        return this.word('filterChoiceUnavailable');
    }

    /** Why Clear is unavailable: no column of the AutoFilter holds a criterion. */
    get filterChoiceNothingToClear(): string {
        return this.word('filterChoiceNothingToClear');
    }

    /** A fill key refused where the row above the Selection, or the column to its left, is hidden (ADR-0731 section 4). */
    get fillFromHidden(): string {
        return this.word('fillFromHidden');
    }

    /** A fill refused over rows an AutoFilter leaves out (ADR-0733 section 5, note of 2026-12-22). */
    get filterFillRefused(): string {
        return this.word('filterFillRefused');
    }

    /** A word of the Sort dialog (ADR-0732 section 5): `Add Level`. */
    sortDialog(word: SheetSortDialogWord): string {
        return this.word(`sortDialog.${word}`);
    }

    /** A column the Sort dialog names by its letters, where the data has no headers: `Column B`. */
    sortColumnName(letters: string): string {
        return this.#say('sortDialog.columnName', letters);
    }

    /** OK refused in the Sort dialog where two levels sort by one column, in Excel's words. */
    sortSameColumnTwice(column: string): string {
        return this.#say('sortDialog.sameColumnTwice', column);
    }

    /** A choice of the Conditional Formatting item's list (ADR-0770 section 5): `Manage Rules…`. */
    rulesChoice(choice: SheetRulesChoice): string {
        return this.word(`rulesMenu.${choice}`);
    }

    /** A choice of Highlight Cells Rules or Top/Bottom Rules: `Greater Than…`, `Top 10%…`. */
    rulePreset(preset: SheetRulePreset): string {
        return this.word(`rulePreset.${preset}`);
    }

    /** One of Excel's colour scales, in the list that names them: `Green - Yellow - Red`. */
    colourScaleName(name: SheetColourScaleName): string {
        return this.word(`colourScale.${name}`);
    }

    /** A heading of the Data Bars list (ADR-0772 section 5): `Gradient Fill`. */
    dataBarFill(heading: SheetDataBarFill): string {
        return this.word(`dataBarFill.${heading}`);
    }

    /** One of Excel's ready Data Bars, in the list that names them: `Blue Data Bar`. */
    dataBarName(name: SheetDataBarName): string {
        return this.word(`dataBar.${name}`);
    }

    /** A heading of the Icon Sets list (ADR-0772 section 5): `Directional`. */
    iconSetGroup(group: SheetIconSetGroup): string {
        return this.word(`iconSetGroup.${group}`);
    }

    /** One of the twenty icon sets, in the list that names them: `3 Arrows (Coloured)`. */
    iconSetName(set: IconSetName): string {
        return this.word(`iconSet.${set}`);
    }

    /** What an icon shows (ADR-0772 section 4), told a reader after the number: `green up arrow`. */
    iconName(name: SheetIconName): string {
        return this.word(`icon.${name}`);
    }

    /** A fixed word of the rule dialog or the Rules Manager: `Applies to`, `Light Red Fill`. */
    rule(word: SheetRuleWord): string {
        return this.word(`rule.${word}`);
    }

    /** What a rule asks, as the Rules Manager lists it, its operands in their places: `Cell Value > 5`. */
    ruleSays(saying: SheetRuleSaying, ...operands: readonly string[]): string {
        return this.#say(`rule.says.${saying}`, ...operands);
    }

    /** Why the rule dialog's OK takes nothing: `Type a value for {0}.` */
    ruleRefused(refusal: SheetRuleRefusal, argument: string): string {
        return this.#say(`rule.refused.${refusal}`, argument);
    }

    /** A fixed word of data validation (ADR-0773): `In-cell dropdown`, `Circle Invalid Data`. */
    validation(word: SheetValidationWord): string {
        return this.word(`validation.${word}`);
    }

    /** How a list's items are typed, beside their field, `separator` parting them: `Type the items with , between them, …`. */
    validationItemsHint(separator: string): string {
        return this.#say('validation.itemsHint', separator);
    }

    /** Why the Data Validation dialog's OK takes nothing: `{0} must not be above {1}.` */
    validationRefused(refusal: SheetValidationRefusal, ...arguments_: readonly string[]): string {
        return this.#say(`validation.refused.${refusal}`, ...arguments_);
    }

    /** A fixed word of Notes and Comments (ADR-0776): `Resolve Thread`, `has a note`. */
    annotation(word: SheetAnnotationWord): string {
        return this.word(`annotation.${word}`);
    }

    /** Why nothing was done to a Note or a Comment: `Type a text first.` */
    annotationRefused(refusal: SheetAnnotationRefusal): string {
        return this.word(`annotation.refused.${refusal}`);
    }

    /** What ends a text cut beside its cell (ADR-0776 section 3): the key that shows the rest. */
    annotationMore(key: string): string {
        return this.#say('annotation.more', key);
    }

    /** What the panel of `cell`'s Note or Comment Thread is called. */
    annotationTitle(kind: 'note' | 'thread', cell: CellAddress): string {
        return this.#say(`annotation.${kind}Title`, cell.toString());
    }

    /** Which cell a rule's Formula is written for, beside its field: `Write it for B2, …`. */
    ruleFormulaFrom(cell: CellAddress): string {
        return this.#say('rule.formulaFrom', cell.toString());
    }

    /** A rule for the Selection asked for while no cell is selected (ADR-0770 section 5). */
    get rulesNeedSelection(): string {
        return this.word('rulesNeedSelection');
    }

    /** A rule neither added nor taken away because a cell is being edited (ADR-0770 section 5). */
    get rulesWhileEditing(): string {
        return this.word('rulesWhileEditing');
    }

    /** A choice of the Freeze Panes menu (ADR-0730 section 4): `Freeze Top Row`. */
    freezeChoice(choice: SheetFreezeChoice): string {
        return this.word(`freeze.${choice}`);
    }

    /** Said when Freeze Panes is chosen with the Focus at A1, where no row is above it and no column left of it. */
    get nothingToFreeze(): string {
        return this.word('nothingToFreeze');
    }

    /** Why Freeze Panes cannot be pressed where the Consumer's counts fix the panes (ADR-0730 section 3). */
    get panesFixed(): string {
        return this.word('panesFixed');
    }

    /** Why the Sheet Toolbar's items cannot be pressed while an edit is open (ADR-0100). */
    get toolbarWhileEditing(): string {
        return this.word('toolbarWhileEditing');
    }

    /** The Sheet Tabs' accessible name (ADR-0331). */
    get sheetTabsName(): string {
        return this.word('sheetTabsName');
    }

    /** An edit whose Sheet left the Workbook before it was committed. */
    get editSheetGone(): string {
        return this.word('editSheetGone');
    }

    /** Another Sheet not shown while a constant is being edited; a Formula shows one to point at its cells
     * (ADR-0331 §5). */
    get sheetSwitchWhileEditing(): string {
        return this.word('sheetSwitchWhileEditing');
    }

    /** A Sheet Tab operation refused while an edit is open (ADR-0331 §4). */
    get sheetOperationWhileEditing(): string {
        return this.word('sheetOperationWhileEditing');
    }

    /** A Sheet added, said in the Sheet's live region (ADR-0331 §4). */
    sheetAdded(name: string): string {
        return this.#say('sheetAdded', name);
    }

    /** A Sheet renamed. */
    sheetRenamed(from: string, to: string): string {
        return this.#say('sheetRenamed', from, to);
    }

    /** A Sheet deleted, and how to give it back. */
    sheetDeleted(name: string): string {
        return this.#say('sheetDeleted', name);
    }

    /** A Sheet moved to `position`, from 1, of `count` Sheets. */
    sheetMoved(name: string, position: number, count: number): string {
        return this.#say('sheetMoved', name, String(position), String(count));
    }

    /** A Sheet copied, and the copy's name. */
    sheetCopied(name: string, copy: string): string {
        return this.#say('sheetCopied', name, copy);
    }

    /** A rename refused, with the reason. */
    sheetNotRenamed(reason: string): string {
        return this.#say('sheetNotRenamed', reason);
    }

    /** The name a Sheet added is offered under, before it is numbered. */
    get newSheetName(): string {
        return this.word('newSheetName');
    }

    /** The accessible name of the field a Sheet is renamed in. */
    get sheetNameField(): string {
        return this.word('sheetNameField');
    }

    /** A write refused because it covers `cell`, Locked on the Protected Sheet `sheet` (ADR-0650 section 3), and an
     * edit not opened there (section 6). */
    cellLocked(cell: CellAddress, sheet: string): string {
        return this.#say('cellLocked', cell.toString(), sheet);
    }

    /** A change to a format, a width or the rows and columns of the Protected Sheet `sheet`, refused (ADR-0650
     * section 4). */
    sheetProtected(sheet: string): string {
        return this.#say('sheetProtected', sheet);
    }

    /** A write the grid refused over cells of the Protected Sheet `sheet` that the Selection does not name. */
    writeCoversLocked(sheet: string): string {
        return this.#say('writeCoversLocked', sheet);
    }

    /** Said when `sheet` is protected from its tab's menu. */
    sheetNowProtected(sheet: string): string {
        return this.#say('sheetNowProtected', sheet);
    }

    /** Said when `sheet`'s protection is taken off from its tab's menu. */
    sheetNowUnprotected(sheet: string): string {
        return this.#say('sheetNowUnprotected', sheet);
    }

    /** The accessible name of a Protected Sheet's tab (ADR-0650 section 9). */
    protectedSheetTabName(sheet: string): string {
        return this.#say('protectedSheetTabName', sheet);
    }

    /** The accessible name of a Sheet Tab's menu. */
    sheetMenuName(sheet: string): string {
        return this.#say('sheetMenuName', sheet);
    }

    /** Why the only Sheet cannot be deleted. */
    get onlySheet(): string {
        return this.word('onlySheet');
    }

    /** Why Hide or Delete cannot be done on the only Sheet shown (ADR-0735 section 3). */
    get onlyShownSheet(): string {
        return this.word('onlyShownSheet');
    }

    /** Why Unhide… cannot be done: no Sheet is hidden (ADR-0735 section 3). */
    get noHiddenSheet(): string {
        return this.word('noHiddenSheet');
    }

    /** Said when a Sheet is hidden (ADR-0735). */
    sheetHidden(sheet: string): string {
        return this.#say('sheetHidden', sheet);
    }

    /** Said when a Sheet is shown again (ADR-0735). */
    sheetUnhidden(sheet: string): string {
        return this.#say('sheetUnhidden', sheet);
    }

    /** Tab Color's choice that takes the colour away (ADR-0735 section 3). */
    get tabColourNone(): string {
        return this.word('tabColourNone');
    }

    /** The title of Unhide's list of hidden Sheets (ADR-0735 section 3). */
    get unhideSheetTitle(): string {
        return this.word('unhideSheetTitle');
    }

    /** A Sheet that left the Workbook. */
    get sheetGone(): string {
        return this.word('sheetGone');
    }

    /** A Sheet Tab operation refused, with the reason. */
    sheetNotChanged(reason: string): string {
        return this.#say('sheetNotChanged', reason);
    }

    /** Why the first Sheet does not move before itself. */
    get firstSheet(): string {
        return this.word('firstSheet');
    }

    /** Why the last Sheet does not move after itself. */
    get lastSheet(): string {
        return this.word('lastSheet');
    }

    /** What was typed, thrown away by another Sheet Document opened during the edit. */
    get editDiscardedByNewDocument(): string {
        return this.word('editDiscardedByNewDocument');
    }

    /** What was typed, thrown away by the grid, and why (ADR-0142). */
    editDiscarded(reason: EditDiscardReason): string {
        return this.word(`editDiscarded.${reason}`);
    }

    /** A pasted field that came as an invariant value and would read differently typed under the Sheet's
     * culture, which the sentence names. */
    pasteReadsDifferently(field: string, culture: Culture): string {
        return this.#say('pasteReadsDifferently', field, culture.name);
    }

    /**
     * A paste of a Sheet's copy that holds a cell ExSheet refused, other than this Sheet's own copy of one range
     * (ADR-0047; 2026-10-12, decided with the user: a refusal is never caught, anywhere): pasted as a value, the
     * refusal would become an Error Value a Formula can catch. `refused` is the cell it was copied from.
     */
    pasteRefusedFormula(refused: CellAddress): string {
        return this.#say('pasteRefusedFormula', refused.toString());
    }

    /**
     * Why the Selection Summary shows no figure over a refused cell (2026-10-13, decided with the user): the
     * first refused cell in reading order, and what it shows, `#VALUE!` or `#NAME?`.
     */
    summaryRefused(refused: CellAddress, shown: string): string {
        return this.#say('summaryRefused', refused.toString(), shown);
    }

    /** A pasted field that is how its source shows a value too wide for its column (`####`). */
    pasteTooNarrowToShow(field: string, at: CellAddress): string {
        return this.#say('pasteTooNarrowToShow', field, at.toString());
    }

    /** A paste, a fill or an entry the grid refused, in the Sheet's terms; `edge` is the Sheet's last cell, which a
     * block refused for running past it names: `XFD1048576` unless a Sheet Size is smaller (ADR-0460). */
    pasteRefused(reason: PasteRefusalReason, edge: CellAddress = SheetSize.excel.lastCell): string {
        return this.#say(`pasteRefused.${reason}`, edge.toString());
    }

    /** A commit refused because the row it was opened on can no longer be found (ADR-0142, LV-20): the editor
     * stands with the typing, and only Escape leaves it. */
    commitRefused(address: string, reason: CommitRefusalReason): string {
        return this.#say(`commitRefused.${reason}`, address);
    }

    /** A selection the Consumer asked the grid to place, refused because the rows or columns it was taken
     * against have moved since (ADR-0005): the Selection stands where it was. */
    placementRefused(reason: PlacementRefusalReason): string {
        return this.word(`placementRefused.${reason}`);
    }

    /** A commit that landed over a cell changed while it was being edited (ADR-0142, LV-11): what it showed when
     * editing began, and just before. */
    overwritten(address: string, seen: string, replaced: string): string {
        return this.#say('overwritten', address, seen, replaced);
    }

    /** A copy the grid refused, in the Sheet's terms. */
    copyRefused(reason: CopyRefusalReason): string {
        return this.word(`copyRefused.${reason}`);
    }

    /** What the Context Menu calls one of ExSheet's own commands (ADR-0036). */
    command(command: SheetContextCommand): string {
        return this.word(`command.${command}`);
    }

    /** What a Sheet Tab's menu calls one of its commands (ADR-0331 §4). */
    tabCommand(command: SheetTabCommand): string {
        return this.word(`tabCommand.${command}`);
    }

    /** What the find panel calls Within and its two choices (ADR-0332 §5). */
    findWithin(word: SheetFindWithinWord): string {
        return this.word(`find.${word}`);
    }

    /** Format Cells' title. */
    get formatCellsTitle(): string {
        return this.word('formatCellsTitle');
    }

    /**
     * What a press on a grid of a Pointing Scope, or an arrow key after one, that wrote nothing tells (ADR-0058):
     * the table, the column where one is named, and whether a drag took back what its press wrote.
     */
    pointingRefused(reason: PointingRefusalReason, table: string, column: string | undefined, tookBack: boolean): string {
        switch (reason) {
            case 'severalCells':
                return this.#say(tookBack ? 'pointingRefused.severalCellsTakenBack' : 'pointingRefused.severalCells', table);
            case 'severalColumns':
                return this.#say(tookBack ? 'pointingRefused.severalColumnsTakenBack' : 'pointingRefused.severalColumns', table);
            case 'columnNotInTable':
                return this.#say('pointingRefused.columnNotInTable', table, defined(column, 'the column a press on a column the table does not have names'));
            case 'cellNotHeld':
                return column === undefined
                    ? this.#say('pointingRefused.cellNotHeld', table)
                    : this.#say('pointingRefused.columnNotHeld', table, column);
            case 'headerGroup':
            case 'noKey':
            case 'blankKey':
            case 'keyIsAnError':
            case 'rowNotArrived':
            case 'tableNotDeclared':
            case 'notPointing':
            case 'dataEdge':
                return this.#say(`pointingRefused.${reason}`, table);
            default:
                return unreachable(reason);
        }
    }

    /** What Shift and an arrow key tell after a press on a grid of a Pointing Scope (ADR-0058): refused as a
     * range is. */
    pointingExtendedByKey(table: string): string {
        return this.#say('pointingExtendedByKey', table);
    }

    /** Ctrl+Z with nothing to undo. */
    get nothingToUndo(): string {
        return this.word('nothingToUndo');
    }

    /** Ctrl+Y with nothing to redo. */
    get nothingToRedo(): string {
        return this.word('nothingToRedo');
    }

    /** A Format Cells tab's name. */
    tabName(tab: FormatCellsTab): string {
        return this.word(`formatCells.tab.${tab}`);
    }

    /** A Number Format category's name. */
    categoryName(category: NumberFormatCategory): string {
        return this.word(`formatCells.category.${category}`);
    }

    /** Why a category is shown disabled (ADR-0071). */
    categoryDisabled(category: DisabledNumberFormatCategory): string {
        return this.word(`formatCells.disabled.${category}`);
    }

    /** A horizontal alignment's name, as the Alignment tab lists it. */
    alignmentName(alignment: HorizontalAlignment): string {
        return this.word(`formatCells.alignment.${alignment}`);
    }

    /** A vertical alignment's name, as the Alignment tab lists it (ADR-0873). */
    verticalAlignmentName(alignment: VerticalAlignment): string {
        return this.word(`formatCells.vertical.${alignment}`);
    }

    /** The Normal Font (ADR-0875), as the Font tab and the Sheet Toolbar list it with its typeface's name: `Normal (Calibri)`. A Sheet draws it in its own font. */
    normalFontName(name: string): string {
        return this.#say('normalFontName', name);
    }

    /** A font style's name, as the Font tab lists it. */
    fontStyleName(style: FontStyle): string {
        return this.word(`formatCells.fontStyle.${style}`);
    }

    /** An edge's name, as the Border tab's buttons are named. */
    edgeName(edge: BorderEdge): string {
        return this.word(`formatCells.edge.${edge}`);
    }

    /** A preset's name, as the Border tab lists it. */
    presetName(preset: BorderPreset): string {
        return this.word(`formatCells.preset.${preset}`);
    }

    /** A line style's name. */
    lineStyleName(style: BorderLineStyle): string {
        return this.word(`formatCells.lineStyle.${style}`);
    }

    /** A palette colour's name, as Excel's tooltip gives it: `Dark Blue, Text 2, Lighter 90%`. */
    swatchName(swatch: PaletteSwatch): string {
        const name = this.word(`formatCells.colour.${swatch.name}`);
        if (swatch.step === undefined) return name;
        const step = this.#say(
            swatch.step.shade === 'darker' ? 'formatCells.colourDarker' : 'formatCells.colourLighter',
            String(swatch.step.percent));
        return this.#say('formatCells.colourStep', name, step);
    }

    /** A label of Format Cells' own under the built-in Chrome: a legend, a field or a button (ADR-0071). */
    formatCellsLabel(label: FormatCellsLabel): string {
        return this.word(`formatCells.label.${label}`);
    }

    /** The Currency category's symbol, as the Number tab shows it: `Symbol: $`. */
    currencySymbolShown(symbol: string): string {
        return this.#say('formatCells.symbol', symbol);
    }

    /** Why Format Cells' OK cannot set what it shows (ADR-0071). */
    formatCellsRefusal(refusal: FormatCellsRefusal): string {
        switch (refusal.kind) {
            case 'noNumberFormatCode':
                return this.word('formatCells.noNumberFormatCode');
            case 'numberFormatNotRead':
                return this.#say('formatCells.numberFormatNotRead', refusal.code, refusal.reason);
            case 'notAColour':
                return this.#say('formatCells.notAColour', refusal.text.trim());
            case 'notAFontName':
                return this.#say('formatCells.notAFontName', refusal.text.trim());
            case 'notAFontSize':
                return this.#say('formatCells.notAFontSize', refusal.text.trim());
            default:
                return unreachable(refusal);
        }
    }

    /** ExSheet's English, through no label. */
    static readonly english: SheetWords = new SheetWords();

    /** ExSheet's English for the Selection Summary's refusal, a template: `{0}` the cell, `{1}` what it shows. */
    static readonly summaryRefusedEnglish: string = englishSheetWordTable.summaryRefused;
}

