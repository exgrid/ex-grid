// Holds node-security.mjs to ADR-0530's word on Node: `npm test`, or `node --test tools/scripts/node-security.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { behind } from './node-security.mjs';

/** nodejs.org's index as it stood on 2026-12-26, cut to what the cases ask about. */
const RELEASES = [
    { version: 'v27.0.0-alpha.0.5.0', date: '2026-12-23', security: false },
    { version: 'v26.15.1', date: '2026-12-17', security: false },
    { version: 'v26.15.0', date: '2026-12-07', security: true },
    { version: 'v26.9.0', date: '2026-09-16', security: false },
    { version: 'v26.12.1', date: '2026-10-21', security: true },
    { version: 'v24.24.0', date: '2026-12-07', security: true },
    { version: 'v24.23.0', date: '2026-11-30', security: false },
    { version: 'v24.22.3', date: '2026-11-10', security: true },
    { version: 'v22.24.0', date: '2026-12-07', security: true },
];
const RANGE = '>=22.24.0 <23 || >=24.24.0 <25 || >=26.15.0';

await test('Nothing is behind at the last security release of its line, or past it', () => {
    assert.deepEqual(behind('26.15.0', RANGE, RELEASES), []);
    assert.deepEqual(behind('26.15.1', RANGE, RELEASES), []);
});

await test('A Node older than the last security release of its line is named with that release and its day', () => {
    assert.deepEqual(behind('26.12.1', RANGE, RELEASES), ['Node 26.15.0 of 2026-12-07 is a security release, and .node-version names 26.12.1.']);
    // By number, not by letter: 26.9 is before 26.15.
    assert.deepEqual(behind('26.9.0', RANGE, RELEASES), ['Node 26.15.0 of 2026-12-07 is a security release, and .node-version names 26.9.0.']);
});

await test('Each line of the range is held to its own, whatever .node-version names', () => {
    assert.deepEqual(behind('26.15.1', '>=22.24.0 <23 || >=24.23.0 <25 || >=26.12.1', RELEASES), [
        'Node 24.24.0 of 2026-12-07 is a security release, and a line of `engines` begins at 24.23.0.',
        'Node 26.15.0 of 2026-12-07 is a security release, and a line of `engines` begins at 26.12.1.',
    ]);
});

await test('A prerelease is no version to move to, whatever it mends', () => {
    assert.deepEqual(behind('26.15.1', RANGE, [{ version: 'v26.16.0-alpha.1', date: '2027-01-20', security: true }, ...RELEASES]), []);
});

await test('What it cannot read, or nodejs.org does not say, refuses the run', () => {
    assert.throws(() => behind('lts/*', RANGE, RELEASES), /'lts\/\*' is not a version of Node this reads/);
    assert.throws(() => behind('26.15.1', '^26.15.0', RELEASES), /The range '\^26\.15\.0' is not written/);
    assert.throws(() => behind('26.15.1', RANGE, RELEASES.filter(({ security }) => !security)), /nodejs\.org names no security release of Node 26/);
});
