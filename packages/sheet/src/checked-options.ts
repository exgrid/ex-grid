// The Sheet's options as an untyped caller may hand them (CONVENTIONS.md): refused by what is wrong, before anything is
// made of them or anything of a live Sheet changes.

import { GridPresentationDefaults, gridChromeSlotNames, summaryFigureOrder } from '@ex-grid/core';
import { checkCustomFunctions, SheetSize, type SheetDay } from '@ex-grid/sheet-engine';
import { checkTimeZone } from './sheet-moment';
import { checkFontNames } from './font-choices';
import { PointingScope } from './pointing-scope';
import type { SheetOptions } from './sheet-options';
import { checkToolbar } from './sheet-toolbar-rows';

/** The Sheet's own slots, beside the grid's. */
export const sheetSlotNames: readonly string[] = ['toolbarItem', 'formatCells', 'sheetTab', 'sheetTabAdd'];

// Whether `day` is a calendar day the engine takes as a Sheet Day (ADR-0121).
export function isSheetDay(day: unknown): day is SheetDay {
    if (typeof day !== 'object' || day === null) return false;
    const { year, month, day: date }: { readonly year?: unknown; readonly month?: unknown; readonly day?: unknown } = day;
    if (typeof year !== 'number' || typeof month !== 'number' || typeof date !== 'number') return false;
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(date) || year < 1900 || year > 9999) return false;
    const read = new Date(Date.UTC(year, month - 1, date));
    return read.getUTCFullYear() === year && read.getUTCMonth() === month - 1 && read.getUTCDate() === date;
}

// The largest seed: a seed is an unsigned 64-bit integer, as the engine and C#'s ulong hold it (ADR-0180).
export const maxSeed = (1n << 64n) - 1n;

// The Sheet Size the options give, Excel's unless one is given (ADR-0460).
export function sheetSizeOf(options: SheetOptions): SheetSize {
    const given: unknown = options.sheetSize;
    if (given === undefined) return SheetSize.excel;
    if (typeof given !== 'object' || given === null) throw new TypeError("A Sheet's sheetSize is { rows, columns } (ADR-0460).");
    const keys = Object.keys(given);
    if (keys.length === 0 || keys.some(key => key !== 'rows' && key !== 'columns'))
        throw new TypeError(`A Sheet's sheetSize is { rows, columns }, one of them or both; it was given ${keys.length === 0 ? '{}' : `{ ${keys.join(', ')} }`} (ADR-0460).`);
    const { rows, columns }: { readonly rows?: unknown; readonly columns?: unknown } = given;
    return new SheetSize(countOf(rows, 'rows', SheetSize.excel.rows), countOf(columns, 'columns', SheetSize.excel.columns));
}

/** A count of a `sheetSize`, Excel's when it is not given; one given as anything but a number is refused by name. */
export function countOf(given: unknown, name: 'rows' | 'columns', excel: number): number {
    if (given === undefined) return excel;
    if (typeof given !== 'number') throw new TypeError(`A Sheet's sheetSize.${name} is a number (ADR-0460).`);
    return given;
}

export function checkedOptions(options: SheetOptions): SheetOptions {
    // Checked as an untyped caller may hand them, where they arrive (CONVENTIONS.md).
    const given: unknown = options;
    if (typeof given !== 'object' || given === null) throw new TypeError("A Sheet's options are an object.");
    const { locale, seed }: { readonly locale?: unknown; readonly seed?: unknown } = options;
    if (locale !== undefined && typeof locale !== 'string') throw new TypeError("A Sheet's locale is a language tag, such as 'en-US'.");
    // Refused here, before anything changes, where the engine would refuse it only once the Sheet had taken it.
    if (seed !== undefined && (typeof seed !== 'bigint' || seed < 0n || seed > maxSeed)) {
        throw new RangeError(`${typeof seed === 'bigint' ? seed.toString() : typeof seed} is not a seed: a seed is a bigint from 0 to 2^64 - 1.`);
    }
    const { timeZone, today }: { readonly timeZone?: unknown; readonly today?: unknown } = options;
    if (timeZone !== undefined) {
        if (typeof timeZone !== 'string') throw new TypeError("A Sheet's time zone is an IANA name, such as 'Asia/Tokyo'.");
        checkTimeZone(timeZone);
    }
    if (today !== undefined && !isSheetDay(today)) throw new RangeError("A Sheet Day is a calendar day from 1900 to 9999: { year, month, day }.");
    // The day is taken as it is now: one the Consumer changes in place afterwards is a new day only when handed over again.
    const taken = today === undefined ? options : { ...options, today: { year: today.year, month: today.month, day: today.day } };
    const author: unknown = options.commentAuthor;
    if (author !== undefined) {
        const { name, userId, providerId }: { readonly name?: unknown; readonly userId?: unknown; readonly providerId?: unknown } = typeof author === 'object' && author !== null ? author : {};
        if (typeof name !== 'string' || name.trim() === '') throw new TypeError("A Sheet's commentAuthor is { name, userId?, providerId? }, its name not empty (ADR-0776).");
        if ([userId, providerId].some(each => each !== undefined && typeof each !== 'string')) throw new TypeError("The userId and the providerId of a Sheet's commentAuthor are texts (ADR-0776).");
    }
    checkToolbar(options.toolbar);
    checkFontNames(options.fontNames);
    // Refused here by name, as the engine's size refuses one (ADR-0460).
    sheetSizeOf(options);
    const figures: unknown = options.summaryFigures;
    if (figures !== undefined && (!Array.isArray(figures) || figures.some((figure: unknown) => !summaryFigureOrder.some(known => known === figure)))) {
        throw new TypeError(`summaryFigures is a list of the figures ${summaryFigureOrder.join(', ')} (ADR-0130).`);
    }
    if (options.functions !== undefined) checkCustomFunctions(options.functions);
    const onFunctionFailed: unknown = options.onFunctionFailed;
    if (onFunctionFailed !== undefined && typeof onFunctionFailed !== 'function') throw new TypeError('onFunctionFailed is a function of the failure (ADR-0843).');
    const onFontProblem: unknown = options.onFontProblem;
    if (onFontProblem !== undefined && typeof onFontProblem !== 'function') throw new TypeError('onFontProblem is a function of the font problem (ADR-0630).');
    const defaults: unknown = options.presentationDefaults;
    if (defaults !== undefined && !(defaults instanceof GridPresentationDefaults)) {
        throw new TypeError('presentationDefaults is a GridPresentationDefaults, as a Wrapper makes one (ADR-0030).');
    }
    const chrome: unknown = options.chrome;
    if (chrome !== undefined) {
        if (typeof chrome !== 'object' || chrome === null) throw new TypeError("A Sheet's chrome is an object of Chrome slots, each a mount function (ADR-0390).");
        const names: readonly string[] = [...sheetSlotNames, ...gridChromeSlotNames];
        for (const [name, slot] of Object.entries(chrome)) {
            // The stylesheets the Chrome brings are the grid's to check, as it renders their notices (ADR-0123).
            if (name === 'stylesheets') continue;
            if (!names.includes(name)) throw new TypeError(`A Sheet's chrome has no slot '${name}': its slots are ${names.join(', ')} (ADR-0390).`);
            if (slot !== undefined && typeof slot !== 'function') throw new TypeError(`chrome.${name} is a mount function (ADR-0390).`);
        }
    }
    const handlers: readonly (readonly [string, unknown])[] = [
        ['onWorkbookChanged', options.onWorkbookChanged], ['onSheetsChanged', options.onSheetsChanged], ['onHistoryChanged', options.onHistoryChanged],
        ['onEditingChanged', options.onEditingChanged], ['onSelectionChanged', options.onSelectionChanged],
        ['onShowToolbarChanged', options.onShowToolbarChanged], ['onLinkedColumnColoursChanged', options.onLinkedColumnColoursChanged],
        ['onPointingRefused', options.onPointingRefused], ['onSummaryFiguresChanged', options.onSummaryFiguresChanged],
        ['onSelectionSummaryChanged', options.onSelectionSummaryChanged], ['onFormatKeyRefused', options.onFormatKeyRefused],
        ['commandLabel', options.commandLabel],
    ];
    const scope: unknown = options.pointingScope;
    if (scope !== undefined && !(scope instanceof PointingScope)) throw new TypeError('pointingScope is a PointingScope (ADR-0058).');
    for (const [name, handler] of handlers) {
        if (handler !== undefined && typeof handler !== 'function') throw new TypeError(`${name} is a function.`);
    }
    return taken;
}
