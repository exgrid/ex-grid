// `npm test`'s Vitest: the tests of every package and of the Starter's command in one run (ADR-0920 section 9).
//
// A package's own `vitest.config.ts` says which of its neighbours' names its tests read from source, and is what
// `vitest run` in its folder takes. Here they are one: a name stands for the same file in every package, or this refuses.
// So each source is transformed once. With a run a package, or a project a package, the core's was transformed again for
// each of the twenty that stand on it, and that alone took a third of the time.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig } from 'vitest/config';
import heldParts from './held-parts.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { workspaces } = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8'));
const tested = workspaces.filter((entry) => entry.startsWith('packages/') || entry === 'starters/create');

const alias = {};
const define = {};

/** Adds what `file` gives names for to what the packages before it gave, and refuses a name given two meanings. */
function add(to, given, file) {
    for (const [name, value] of Object.entries(given)) {
        if (name in to && to[name] !== value) throw new Error(`${file}: '${name}' is ${value} here and ${to[name]} in another package.`);
        to[name] = value;
    }
}

for (const entry of tested) {
    const file = path.join(workspace, entry, 'vitest.config.ts');
    if (!fs.existsSync(file)) continue;
    const { default: own } = await import(pathToFileURL(file));
    const { resolve = {}, define: defined = {}, ...rest } = own;
    const { alias: aliased = {}, ...others } = resolve;
    const more = [...Object.keys(rest), ...Object.keys(others).map((key) => `resolve.${key}`)];
    if (more.length > 0) throw new Error(`${file}: 'npm test' runs every package under one configuration and takes no more of a package's own than resolve.alias and define, not ${more.join(', ')}.`);
    add(alias, aliased, file);
    add(define, defined, file);
}

export default defineConfig({
    root: workspace,
    resolve: { alias },
    define,
    plugins: [heldParts()],
    test: {
        include: tested.map((entry) => `${entry}/**/*.test.{ts,tsx}`),
        // A test file for each processor: with every source transformed once, the run itself asks for next to none.
        maxWorkers: '100%',
        // Vitest's five seconds are for a test with the machine to itself, and the longest property tests take four.
        testTimeout: 30_000,
    },
});
