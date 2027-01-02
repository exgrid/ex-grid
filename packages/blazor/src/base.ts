// The Shared Script's first file (ADR-0411, ADR-1023): what a product that draws no grid takes of the core, the data and the
// bridge every Blazor adapter shares. ExChart's module takes this file alone, as `@ex-grid/blazor-base`; the second, shared.ts,
// stands on it. It lists every name such a product may take, the core's and the data's among them: one not here fails that
// product's build (tools/scripts/shared-script.mjs), and one no product takes fails the test beside that script. Types are not
// downloaded, and a product takes them from the packages as they are.

export { densityText, FormatCode, GridSummaryCells, systemClock } from '@ex-grid/core';

/** The SHA-256 of what the Shared Script was built from, both files of it, which each product's module compares with the one
 * it was built with (ADR-0123). The build writes it in. */
declare const EX_SHARED_SHA256: string;

/** A product module's stamp, `own`, while each file of the Shared Script it takes is of the build it was built against,
 * `expected`: this one, and those whose stamps are `others`. Otherwise a text that is no stamp, so that the component refuses
 * the module as it refuses another version's (ADR-0411). */
export function stampAgainst(own: string, expected: string, ...others: readonly string[]): string {
    const wrong = [EX_SHARED_SHA256, ...others].find(shared => shared !== expected);
    return wrong === undefined ? own : `the Shared Script ${wrong}, not ${expected}`;
}

export { crossingCalls, HeldMessages, type DotNetCalls, type WireHeld } from './held-messages';
export { parsed } from './wire-json';
export {
    drawnVersionAttribute, RazorSlotHost, type HostedSlotKind, type RazorSlotData, type RazorSlotHostOptions, type RazorSlotKind, type SlotHostProduct,
} from './razor-slot-host';
export { describeAnswer, keyOf, ScriptFunctionError, scriptFunctionName, ScriptModules, type LoadedScriptFunction, type WireScript } from './script-functions';
