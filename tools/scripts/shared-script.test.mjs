// Holds shared-script.mjs to what the Shared Script's two files are (ADR-1023): `npm test`, or
// `node --test tools/scripts/shared-script.test.mjs`. It reads the packages of this checkout.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { baseName, blazorBuild, scriptName, sharedBundles, sharing, takenOf, takesOnlyListed } from './shared-script.mjs';

const packages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages');
const common = blazorBuild(packages);
const addresses = { base: './first.js', script: './second.js' };
const written = async settings => await build({ ...common, ...settings, write: false, metafile: true });

/** Each script a product's Blazor package ships, by its entry, and whether it takes the first file alone. */
const products = [
    ['blazor/src/index.ts', false], ['pivot-blazor/src/index.ts', false], ['sheet-blazor/src/index.ts', false], ['chart-blazor/src/index.ts', true],
    ['board-blazor/src/index.ts', false], ['board-blazor/src/sheet-script.ts', false],
];
const later = path.join(packages, 'board-blazor/src/later-sheet.ts');

/** What the product at `entry` is built into over the Shared Script. */
async function productOf(entry, baseOnly) {
    const alias = entry === 'board-blazor/src/index.ts' ? { ...common.alias, '@ex-grid/sheet': later, '@ex-grid/sheet-engine': later } : common.alias;
    const { outputFiles: [{ text }] } = await written({
        alias, entryPoints: [path.join(packages, entry)], external: ['./the-sheet-script.js'], define: { EX_SHEET_ADDRESS: '"./the-sheet-script.js"' },
        plugins: [await sharing(common, packages, addresses, baseOnly)],
    });
    return text;
}

/** The sources something of which stands in what was built. */
const sources = ({ metafile }) => new Set(Object.values(metafile.outputs).flatMap(output => Object.entries(output.inputs))
    .filter(([input, { bytesInOutput }]) => bytesInOutput > 0 && /\.(ts|json)$/.test(input) && !input.startsWith('crossing:')).map(([input]) => input));

await test('ADR-1023: a source stands in one of the two files, and the second imports the first', async () => {
    const files = await sharedBundles(common, packages, { EX_SHARED_SHA256: '"a stamp"' }, './first.js');
    const [first, second] = await Promise.all([files[baseName], files[scriptName]].map(async settings => await written({ ...settings, define: { EX_SHARED_SHA256: '"a stamp"' } })));
    assert.deepEqual([...sources(first).intersection(sources(second))], []);
    assert.ok(sources(first).size > 0 && sources(second).size > sources(first).size);
    // Every name the second takes of the first is there.
    const offered = new Set(Object.values(first.metafile.outputs)[0].exports);
    const taken = takenOf(second.outputFiles[0].text, { base: './first.js', script: '' }).base;
    assert.ok(taken.size > 0);
    assert.deepEqual([...taken].filter(name => !offered.has(name)), []);
});

await test('ADR-1023: every name the Shared Script lists is taken by a product, and none is taken that it does not list', async () => {
    const taken = { base: new Set(), script: new Set() };
    for (const [entry, baseOnly] of products) {
        const text = await productOf(entry, baseOnly);
        assert.doesNotThrow(() => { takesOnlyListed(text, entry, baseOnly); });
        for (const [part, names] of Object.entries(takenOf(text, addresses))) for (const name of names) taken[part].add(name);
    }
    const { metafile } = await written({ entryPoints: ['base', 'shared'].map(name => path.join(packages, 'blazor/src', `${name}.ts`)), outdir: 'dist' });
    const [base, script] = Object.values(metafile.outputs).map(output => new Set(output.exports));
    assert.deepEqual([...base].filter(name => !taken.base.has(name)), [], 'list only what a product takes in packages/blazor/src/base.ts');
    assert.deepEqual([...script.difference(base)].filter(name => !taken.script.has(name)), [], 'list only what a product takes in packages/blazor/src/shared.ts');
});

/** What `contents` is built into over the Shared Script. */
async function builtOf(contents, baseOnly) {
    const { outputFiles: [{ text }] } = await written({ stdin: { contents, resolveDir: packages, loader: 'ts' }, plugins: [await sharing(common, packages, addresses, baseOnly)] });
    return text;
}

await test('ADR-1023: a name that is not listed fails the build of the product that takes it, and one nothing uses does not', async () => {
    const taking = "import { createGrid } from '@ex-grid/core';\nimport { FormatCode } from '@ex-grid/core';\nexport const made = [createGrid, FormatCode];\n";
    takesOnlyListed(await builtOf(taking, false), 'a product', false);
    const overBase = await builtOf(taking, true);
    assert.throws(() => { takesOnlyListed(overBase, 'a chart', true); }, /a chart takes createGrid from the Shared Script, which does not offer it: list it in packages\/blazor\/src\/base\.ts/);
    takesOnlyListed(await builtOf("import { createGrid } from '@ex-grid/core';\nexport const made = 1;\nfunction unused() { return createGrid; }\n", true), 'a chart', true);
});
