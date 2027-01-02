// The Shared Script (ADR-0411): the Script Core and the data it reads, and what every Blazor adapter shares, bundled once beside
// ExGrid's bridge, so a page with several products loads them once, and their state is one. It ships as two files (ADR-1023):
// base.ts, what a product that draws no grid takes, and this one, the rest. A product's module names it `@ex-grid/blazor-shared`,
// which no package publishes: tools/scripts/build-blazor.mjs takes each name from the file that has it, and each adapter's
// tsconfig and Vitest config resolve it to this file.
//
// It lists every name a product's module may take, because a file that offers all the core and the data export makes every page
// load all of them. One that is not listed fails that product's build, and one no product takes fails the test beside
// tools/scripts/shared-script.mjs.

export * from './base';

export {
    actionColumn, answeredSummary, assembleCopySteps, builtInCommandLabel, builtInLabelIds, cellIconDrawings, cellIconSets, cellSparkline,
    CellTextMetrics, createGrid, declinedSummary, defaultChangeHighlightMs, defaultSummaryFigures, displayText, EditorCompletion, EditorHint,
    engineFilterOf, exactDecimalDigits, FetchingGridSource, findAllPage, findMatches, findOutcomeText, findPanelLabelIds, foldCase, formulaBarHeight,
    gridCellMetrics, gridCellTextMeasure, gridChromeSlotNames, gridHeaderRequiredPx, gridInputRoot, GridMetrics, gridNumberOf, gridPaintedFont,
    GridPointedAt, GridPresentationDefaults, GridSource, gridTextGeometry, GridViewState, GridViewStateJson, GridViewStateJsonError,
    InMemoryGridSource, instantOf, invariantMarker, joinInputRoot, mapFilterSpecs, markAttribute, markColumn, MergedRanges, onGridCellFontLoaded,
    onGridFontLoaded, parseClipboard, plainDateOf, plainDateTimeOf, readGridQueryJson, readGridViewStateJson, readTypedValue, refusedCells,
    reloadNoticeLabelIds, replacedCells, replacedEntry, RowHeights, RowMarkCounts, sameGridFilter, significantDigits, summaryFigureOrder, textOf,
    typedValueText, writeGridQueryJson, writeGridViewStateJson,
} from '@ex-grid/core';

export {
    addCompensated, addDoubleToExtremes, addDoubleToSum, addExactToExtremes, addExactToSum, addToVariance, AggregateAccumulator, aggregateParts,
    aggregatePartsOf, aggregations, applyChangeBatch, BoardInput, boardKindNames, BoardRefusedError, createSnapshot, decimalAdd, decimalCanonical,
    decimalCompare, decimalDivide, decimalFromText, decimalOfWhole, decimalText, decimalToNumber, decimalZero, finishExtremes, finishSum, heldCulture,
    heldCultureName, heldCultureNames, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonMemberNames, JsonNumber, jsonRawText,
    jsonStringText, JsonTextError, machineLocale, mergeExtremes, mergeSum, mergeVariance, noCounts, noExtremes, noSum, noVariance, readAggregate,
    readArrowSnapshot, readJsonText, shapeColumn, SnapshotError, sumToInexact, ticksFromText, ticksOf, ticksOfTemporal, ticksText, toFifteenDigits,
    writeJsonText,
} from '@ex-grid/data';

/** The SHA-256 of what the Shared Script was built from, which the build writes in. */
declare const EX_SHARED_SHA256: string;

/** Answers this file's stamp (ADR-0123, ADR-0411), which a product's module hands `stampAgainst`. */
export function sharedStamp(): string {
    return EX_SHARED_SHA256;
}

/** Takes the element a Blazor component rendered for its script: the component marks it Busy and mounting until the
 * script has attached (A11Y-20's note of 2026-10-30), and the script, now attaching, lifts both before it draws, so
 * what it writes on the element is its own. */
export function takeMount(root: HTMLElement): void {
    root.removeAttribute('data-ex-mounting');
    root.removeAttribute('aria-busy');
}

export { bridgeTemporal } from './bridge-temporal';
export { HeldSnapshots, type DotNetStream, type SnapshotsRead } from './snapshots';
export { awaitPointingScope, holdPointingScope, type PagePointingScope } from './pointing-scopes';
export { slotHostOptionsOf } from './razor-slot-host';
export { gridRazorSlotKinds, isGridRazorSlotName, type GridRazorSlotName } from './grid-razor-slot-kinds';
export { wireSelection, wireSummary } from './wire-selection';
export { WireMetrics, type WireCellMetrics, type WireGlyphWidths, type WirePresentationDefaults } from './wire-metrics';
