# 26: Functions an application declares

Status: done

**What to build:** Custom Functions
([ADR-0843](../../../adr/0843-an-application-declares-functions-of-its-own-which-a-formula-calls-as-it-calls-excels.md)): in
both engines, in the React and the Blazor component, and beside `.xlsx`.

**Blocked by:** none.

- [x] Declared per Workbook in both engines, a name Excel has or that no Formula could call refused
- [x] Arguments read as Excel's functions read theirs; a throw, or an answer that is no Value, refuses the Formula
- [x] Completion and the argument hint name them
- [x] `functions`, `onFunctionFailed` and `recalculateFunctions` in `@ex-grid/sheet` and `@ex-grid/sheet-react`; `Functions`,
      `OnFunctionFailed` and `RecalculateFunctionsAsync` in Blazor, computed by the application's own script
- [x] A save in .NET writes the browser's answers; an opening does not report the functions the application names
- [x] An Example on the Docs Site's Functions page, for React and for Blazor
