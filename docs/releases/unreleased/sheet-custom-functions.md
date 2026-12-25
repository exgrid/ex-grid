Product: ExSheet
Kind: Added
Docs: exsheet/functions#functions-of-your-own
ADR: 0843

An application declares functions of its own, which a Formula calls beside Excel's: `=DESK.FEE(A2,B2)`. `functions` takes them in React and `Functions` in Blazor, where each is computed by a function of the application's own script. Completion and the argument hint name them. What one throws is told through `onFunctionFailed`, and `recalculateFunctions` calculates them again once their data has come.
