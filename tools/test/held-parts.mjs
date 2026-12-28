// Holds back every module that a package's source loads as it runs, in `npm test` (ADR-0451, the Upstream Watch's run of
// 2026-12-27).
//
// A Late Part (ADR-1024) comes a request after it is asked for. In a test it comes from this disk, and how soon says how
// much of it the run had already transformed: a test that read what a part draws without waiting for the part was green in
// `npm test` and red in its package's own run. Held for a tenth of a second, no part comes within the turn it was asked for
// in, so such a test is red here every time. A test waits for the part itself (`takeAllParts`, or the import), never for a
// length of time: it is then right however long this is.
import { parseAst } from 'vite';

/** How long a module is held, in milliseconds: longer than any test waits for what stands in line, and no more than the run can spare. */
const HELD = 100;

/** The dynamic imports of `code`, wherever they stand in it, the last first. */
function importsOf(code) {
    const found = [];
    /** @type {unknown[]} */
    const waiting = [parseAst(code)];
    while (waiting.length > 0) {
        const node = waiting.pop();
        if (typeof node !== 'object' || node === null) continue;
        if ('type' in node && node.type === 'ImportExpression') found.push(node);
        waiting.push(...Object.values(node));
    }
    return found.toSorted((a, b) => b.start - a.start);
}

/** `code` with each of its dynamic imports held, on the line it stood on; `null` where it has none. */
export function held(code) {
    if (!code.includes('import(')) return null;
    const imports = importsOf(code);
    if (imports.length === 0) return null;
    // Taken as the module is loaded: a test's own clock does not hold a part for good.
    const wait = 'const heldPart = (later => load => new Promise(come => { later(come, ' + HELD + '); }).then(load))(setTimeout);';
    return wait + imports.reduce((text, { start, end }) => `${text.slice(0, start)}heldPart(() => ${text.slice(start, end)})${text.slice(end)}`, code);
}

/** The plugin that does so to each package's `src/`, after its TypeScript is taken off. */
export default function heldParts() {
    return {
        name: 'ex-grid:held-parts',
        transform(code, id) {
            const text = /\/packages\/[^/]+\/src\/[^?]+\.tsx?$/.test(id) ? held(code) : null;
            return text === null ? null : { code: text, map: null };
        },
    };
}
