import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The engines, the core and the data are read from their sources, as tsconfig.json reads them, so the tests run
// against this checkout without a build.
export default defineConfig({
    resolve: {
        alias: {
            '@ex-grid/chart': fileURLToPath(new URL('../chart/src/index.ts', import.meta.url)),
            '@ex-grid/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
            '@ex-grid/data': fileURLToPath(new URL('../data/src/index.ts', import.meta.url)),
            '@ex-grid/pivot-engine': fileURLToPath(new URL('../pivot-engine/src/index.ts', import.meta.url)),
        },
    },
});
