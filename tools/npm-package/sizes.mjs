// What an application downloads for a grid, for a chart and for both, bundled from the packed packages as the check's
// application takes them and beside the newest release's, so that growth is seen in the run that brings it
// (ADR-1020), with what it downloads later, when a chart first asks for it (ADR-1024). It is a report: nothing fails on a
// size (ADR-0041).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

/** What each application measured is written with: its name in the report, and its module. */
const applications = [
    { what: '`ExGrid` from `@ex-grid/react`', module: "export { ExGrid } from '@ex-grid/react';" },
    { what: '`ExChart` from `@ex-grid/chart-react`', module: "export { ExChart } from '@ex-grid/chart-react';" },
    { what: 'both', module: "export { ExGrid } from '@ex-grid/react';\nexport { ExChart } from '@ex-grid/chart-react';" },
];

/** Each application's scripts as esbuild bundles and minifies them in `directory`, React left out, in bytes: what its page loads, gzipped and not, and what it loads later. */
async function measure(directory) {
    return Promise.all(applications.map(async ({ what, module }) => {
        const { outputFiles, metafile } = await build({
            stdin: { contents: module, resolveDir: directory },
            bundle: true,
            minify: true,
            format: 'esm',
            splitting: true,
            outdir: directory,
            absWorkingDir: directory,
            metafile: true,
            external: ['react', 'react-dom'],
            write: false,
            logLevel: 'error',
        });
        const files = new Map(outputFiles.map(({ path: file, contents }) => [path.relative(directory, file).split(path.sep).join('/'),
            { minified: contents.length, gzipped: gzipSync(contents, { level: 9 }).length }]));
        // What the page loads: the module, and what it and each it imports import, but for what waits for a call.
        const loaded = new Set(Object.keys(metafile.outputs).filter(file => metafile.outputs[file].entryPoint === '<stdin>'));
        for (const file of loaded) {
            for (const { path: imported, kind, external } of metafile.outputs[file].imports) if (kind === 'import-statement' && external !== true) loaded.add(imported);
        }
        const sum = (names, of) => names.reduce((total, name) => total + files.get(name)[of], 0);
        const later = [...files.keys()].filter(file => !loaded.has(file));
        return { what, minified: sum([...loaded], 'minified'), gzipped: sum([...loaded], 'gzipped'), later: sum(later, 'gzipped') };
    }));
}

/** Installs the packages of the newest release the registry held at `before` into an application of its own, and measures it. Answers its version too. */
async function measureRelease(before) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-grid-npm-release-'));
    try {
        fs.writeFileSync(path.join(directory, 'package.json'), '{ "private": true }\n');
        // The peers, React among them, are left out of the bundle, so they need not be installed.
        execFileSync('npm', ['install', `--before=${before}`, '@ex-grid/react@latest', '@ex-grid/chart-react@latest', '--legacy-peer-deps', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel', 'error'], { cwd: directory, stdio: 'inherit', shell: process.platform === 'win32' });
        const { version } = JSON.parse(fs.readFileSync(path.join(directory, 'node_modules/@ex-grid/react/package.json'), 'utf8'));
        return { version, sizes: await measure(directory) };
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

const kilobytes = bytes => `${(bytes / 1000).toFixed(1)} kB`;

/** The report, as Markdown: what `consumer`, an application with the packed packages installed, downloads at `version`, beside the newest release the
 * registry held at `before`. */
export async function sizesReport(consumer, version, before) {
    const [sizes, release] = await Promise.all([measure(consumer), measureRelease(before)]);
    const rows = sizes.map(({ what, minified, gzipped, later }, index) => {
        const { gzipped: released } = release.sizes[index];
        const change = (gzipped - released) / released * 100;
        return `| ${what} | ${kilobytes(gzipped)} | ${kilobytes(released)} | ${change > 0 ? '+' : ''}${change.toFixed(1)}% | ${kilobytes(minified)} | ${later === 0 ? 'nothing' : kilobytes(later)} |`;
    });
    return [
        '### What an application downloads',
        '',
        `Bundled and minified with esbuild from the packed packages, React left out. ${release.version} is the newest release the registry held an hour before this. What comes later is loaded a part at a time, when a chart first asks for it.`,
        '',
        `| What it imports | ${version}, gzipped | ${release.version}, gzipped | Change | ${version}, before gzip | Later, gzipped |`,
        '|---|---:|---:|---:|---:|---:|',
        ...rows,
        '',
    ].join('\n');
}
