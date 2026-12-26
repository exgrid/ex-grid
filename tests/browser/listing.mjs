// The tests Playwright lists, as the harness's own tools read them: shard-files.mjs, repeat-shards.mjs, shard-weights.mjs.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

// A spec file named as such is that file alone, as counted-run.sh has it: Playwright reads a file argument as a
// pattern, so `pivot.spec.mjs` is `script-pivot.spec.mjs` too.
const exactly = (arg) => arg.replace(/^([\w-]+)\.spec\.mjs$/, '/$1\\.spec\\.mjs$');

/**
 * The tests that `playwright test` with these arguments runs, on the host `env` or this process's EXGRID_HOSTING names:
 * the project, the file and the line of each, and its name, which is the titles of the describes around it and its own.
 * None where every test of the files named is the other host's.
 */
export async function listed(args, env = {}) {
    const { stdout } = await promisify(execFile)('npx', ['playwright', 'test', '--list', '--reporter=json', '--pass-with-no-tests', ...args.map(exactly)], {
        cwd: import.meta.dirname, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env },
    });
    const listing = JSON.parse(stdout);
    if (listing.errors?.length > 0) throw new Error(listing.errors.map((error) => error.message).join('\n'));
    const tests = [];
    const walk = (suite, titles) => {
        for (const { file, line, title, tests: projects } of suite.specs ?? []) {
            for (const { projectName } of projects) tests.push({ project: projectName, file, line, name: [...titles, title].join(' › ') });
        }
        // A describe with no title (one that only sets options) is no part of a name, as Playwright's own listing shows it.
        for (const inner of suite.suites ?? []) walk(inner, inner.title === '' ? titles : [...titles, inner.title]);
    };
    for (const file of listing.suites ?? []) walk(file, []);
    return tests;
}

/** What a file of this checkout says, read once. */
const sources = new Map();
export const source = (file) => sources.get(file) ?? sources.set(file, fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')).get(file);

/** Whether a file deals its tests out to the lanes one at a time, where another's go to one lane together (ADR-0920). */
export const dealt = (file) => source(file).includes("\ntest.describe.configure({ mode: 'parallel' });");
