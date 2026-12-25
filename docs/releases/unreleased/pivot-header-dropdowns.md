Product: ExPivot
Kind: Behaviour
Docs: expivot/layout#dropdowns-on-the-report-s-headers
ADR: 0912

The report's headers carry Excel's dropdowns, **Row Labels ▾** and **Column Labels ▾**, which sort and filter without the Field List. You will see them on every report, and a report with one field in Columns has one more header row, where Column Labels stands. Set `ShowHeaderDropdowns` to false (`showHeaderDropdowns` in React) for the headers as they were.
