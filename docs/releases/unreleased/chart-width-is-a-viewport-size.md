Product: ExChart
Kind: Breaking
ADR: 1022

**`ExChart.Width` is a `ViewportSize` in Blazor**, as ExGrid's `ViewportWidth` is, where it was a `double`. `Width="720"` and a `double` variable compile as they did. Code that reads the property takes `Width.Px`, a component library compiled against 0.7.0 is compiled again, and a page that hands the width by name, as `DynamicComponent` does, hands `(ViewportSize)720`.
