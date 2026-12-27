Product: ExGrid
Kind: Behaviour
Docs: getting-started/react#start-from-a-starter
ADR: 0530

`npm create @ex-grid` asks for Node 22.24, 24.24 or 26.15, or later within those lines: the security releases of
December 2026. On an older Node npm warns and the application is written all the same; under `engine-strict` npm refuses.
