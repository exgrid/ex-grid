// Builds one package of the workspace (ADR-0350, section 13), run from the package's directory:
//
//   1. tsc writes the declarations of src/ into temp/types;
//   2. esbuild writes each module src/index.ts reaches into dist/, a file of its own with its source map, so that
//      a Consumer's bundler leaves out the ones an application does not use (modules.mjs, ADR-1020);
//   3. API Extractor rolls the declarations up into dist/index.d.ts and compares the package's public
//      surface with its report, etc/<name>.api.md;
//   4. a package that carries its product's stylesheet (stylesheets.mjs) takes a copy of it, and of its source
//      map, beside package.json, where its exports name it ./styles.css.
//
// The report is the counterpart of a NuGet package's PublicAPI.Unshipped.txt (ADR-0201): an export
// that is not in it, or that is in it and gone, fails the build, and so does an exported member
// without a doc comment (ae-undocumented). `npm run api` builds with --local, which writes the report
// instead of comparing it; read its diff, as a line written by the analyzer is read, because a line
// you did not mean is a member made public by mistake.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';
import { buildModules } from './modules.mjs';
import { stylesheets } from './stylesheets.mjs';

const local = process.argv.includes('--local');
const packageDir = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
const require = createRequire(import.meta.url);

fs.rmSync(path.join(packageDir, 'temp'), { recursive: true, force: true });
fs.rmSync(path.join(packageDir, 'dist'), { recursive: true, force: true });

const stylesheet = stylesheets[path.basename(packageDir)];
if (stylesheet !== undefined) {
    const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    for (const file of [stylesheet, `${stylesheet}.map`]) {
        fs.copyFileSync(path.join(workspace, file), path.join(packageDir, path.basename(file)));
    }
}

// A package that is a program (its manifest has a `bin`) is one file Node runs, with every module it
// uses bundled into it, the ones of other packages included: it declares no dependency, so installing it
// resolves nothing and runs no install script (ADR-0540 section 6). It exports nothing, so it has no
// declarations and no report of a public surface; `npm run typecheck` is what checks its types.
if (manifest.bin !== undefined) {
    await build({
        entryPoints: [path.join(packageDir, 'src/index.ts')],
        outfile: path.join(packageDir, 'dist/index.js'),
        bundle: true,
        format: 'esm',
        platform: 'node',
        target: 'node20',
        banner: { js: '#!/usr/bin/env node' },
        legalComments: 'none',
        logLevel: 'warning',
    });
    process.exit(0);
}

const tsc = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], {
    cwd: packageDir,
    stdio: 'inherit',
});

// A package's dependencies stay imports of their own; only its own sources are written.
await buildModules(packageDir, [
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- npm: a manifest without the field has none
    ...Object.keys(manifest.dependencies ?? {}),
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- npm: a manifest without the field has none
    ...Object.keys(manifest.peerDependencies ?? {}),
]);

if (local) {
    fs.mkdirSync(path.join(packageDir, 'etc'), { recursive: true });
}
const config = ExtractorConfig.loadFileAndPrepare(path.join(packageDir, 'api-extractor.json'));
const result = Extractor.invoke(config, { localBuild: local, showVerboseMessages: false });
if (!result.succeeded) {
    console.error(
        `${manifest.name}: API Extractor reported ${result.errorCount} error(s) and ${result.warningCount} warning(s).` +
        (result.apiReportChanged && !local
            ? ' The public surface differs from etc/ — run `npm run api` and read the diff (ADR-0201).'
            : ''));
    process.exitCode = 1;
}
