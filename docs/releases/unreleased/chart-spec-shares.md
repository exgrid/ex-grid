Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0901

A Chart Spec's series takes `"share": true` beside `"stack"`, so an AI draws how a mix changed as 100% stacked bars or areas. `draw_chart`'s answer gives each series' highest and lowest share.
