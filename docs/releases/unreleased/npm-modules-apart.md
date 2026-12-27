Product: ExGrid
Kind: Fixed
ADR: 1020

The npm packages ship their modules as separate files, so a bundler leaves out more of what an application does not use, and nothing changes in how a package is imported. With esbuild, React left out and gzipped, a page with a grid alone downloads 282 kB where 0.7.0 took 308 kB.
