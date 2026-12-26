// `npm run coverage`: `npm test`'s run (../test/vitest.config.mjs) with V8's coverage of the shipped sources (ADR-0041).
// One run, not one per package, because a package's tests read its neighbours' sources (the Script ExSheet's tests run
// the core's), and the figure counts every test against every shipped line, as ReportGenerator's merge does for the .NET
// suites. CI runs it in a job of its own beside the script-core job's `npm test`, which stays the gate; `summary.mjs`
// turns its report into the table per product.
import { mergeConfig } from 'vitest/config';
import tests from '../test/vitest.config.mjs';

export default mergeConfig(tests, {
    test: {
        coverage: {
            provider: 'v8',
            // What ships: each package's src/. Never its tests, a differential's harness, or a sample.
            include: ['packages/*/src/**/*.{ts,tsx}'],
            // The MCP server (packages/mcp, ADR-0540) is a program and no product's, and the table per product has
            // no row for it (summary.mjs): its tests gate in `npm test`, and its coverage is not counted here.
            exclude: ['**/*.d.ts', '**/*.test.{ts,tsx}', 'packages/mcp/**'],
            // HTML for a person reading it locally; CI reads only the summary, and skips the pages.
            reporter: ['json-summary', 'text-summary', ...(process.env.CI === undefined ? ['html'] : [])],
            reportsDirectory: 'coverage/ts',
        },
    },
});
