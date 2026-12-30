// Holds the workflows' `parallel` groups to ADR-0920 section 9: `npm test`, or `node --test tools/scripts/parallel-steps.test.mjs`.
//
// The runner writes the file of the run's event anew at the start of every step, and an action that takes
// `@actions/github` in reads it as it starts. Beside another step it can find the file empty, and stops the job before
// its first test, now and then. Which actions take it in is not to be seen from here, so a group holds none but the
// repository's own, and those hold none either.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** What a `uses` names in `lines`. @param {string[]} lines */
const usedIn = (lines) => [...lines.join('\n').matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)].map(([, used]) => used);

/** The lines of each `parallel` group in a workflow's text. @param {string} text */
function groupsOf(text) {
    const lines = text.split('\n');
    return lines.flatMap((line, at) => {
        const group = /^(\s*)- (?:.*\s)?parallel:/.exec(line);
        if (!group) return [];
        const rest = lines.slice(at + 1);
        const end = rest.findIndex((next) => next.trim() !== '' && next.length - next.trimStart().length <= group[1].length);
        return [end < 0 ? rest : rest.slice(0, end)];
    });
}

/** The actions from outside the repository that `lines` use, themselves or through one of its own. @param {string[]} lines @returns {string[]} */
const outsideIn = (lines) => usedIn(lines).flatMap((used) => (used.startsWith('./')
    ? outsideIn(fs.readFileSync(path.join(root, used, 'action.yml'), 'utf8').split('\n'))
    : [used]));

void test('ADR-0920: no step of a parallel group uses an action from outside, which could read its event while the runner writes it', () => {
    const folder = path.join(root, '.github', 'workflows');
    const found = fs.readdirSync(folder).filter((file) => file.endsWith('.yml')).flatMap((file) => {
        const text = fs.readFileSync(path.join(folder, file), 'utf8');
        const groups = groupsOf(text);
        // None is written in a way this does not read.
        assert.equal(groups.length, text.split('\n').filter((line) => /^[^#]*\bparallel:/.test(line) && !line.includes('max-parallel:')).length, file);
        return groups.map((lines) => ({ file, lines }));
    });

    assert.ok(found.some(({ file }) => file === 'ci.yml'), 'ci.yml has a parallel group');
    for (const { file, lines } of found) {
        assert.ok(usedIn(lines).length > 0 || lines.some((line) => line.includes('run:')), `${file}: a group without a step`);
        assert.deepEqual(outsideIn(lines), [], `${file}: put this ahead of its parallel group or after it (.github/actions/node says why)`);
    }
});

void test('ADR-0920: an action from outside is found in a parallel group, also behind one of the repository\'s own', () => {
    const steps = ['    steps:', '      - parallel:', '          - uses: ./.github/actions/sdk', '          - uses: ./.github/actions/node', '', '          - name: The hosts',
        '            uses: actions/download-artifact@v8', '', '      - uses: actions/checkout@v7'];
    const [group, ...others] = groupsOf(steps.join('\n'));

    assert.deepEqual(others, []);
    assert.deepEqual(outsideIn(group).map((used) => used.replace(/@.*/, '')), ['actions/setup-node', 'actions/download-artifact']);
});
