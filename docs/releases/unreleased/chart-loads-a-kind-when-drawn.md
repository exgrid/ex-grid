Product: ExChart
Kind: Behaviour
Docs: exchart#what-a-page-loads
ADR: 1024

A page loads what draws a map, a gauge, a treemap, a funnel, a network or another chart with a plot of its own when it first draws one, and the drawing tools and the saving of files when they are first used: with esbuild, React left out and gzipped, a page with a chart alone loads 216 kB first, where 0.7.0 took 351 kB. Nothing changes in how a chart is written, but a test of your own that mounts one of these charts reads it once its `.ex-chart-stage` is no longer `aria-busy`.
