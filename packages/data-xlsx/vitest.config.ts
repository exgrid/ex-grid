import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The data is read from its sources, as tsconfig.json reads it, so the tests run against this checkout without a build.
export default defineConfig({
    resolve: {
        alias: { '@ex-grid/data': fileURLToPath(new URL('../data/src/index.ts', import.meta.url)) },
    },
});
