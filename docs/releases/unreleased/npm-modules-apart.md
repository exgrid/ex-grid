Product: ExGrid
Kind: Fixed
ADR: 1020

The npm packages ship their modules as separate files, so a bundler leaves out more of what an application does not use, and nothing changes in how a package is imported. With esbuild, React left out and gzipped, a page with a chart alone downloads 270 kB where 0.7.0 took 351 kB, one with a grid alone 281 kB instead of 308 kB, and one with both 516 kB instead of 544 kB.
