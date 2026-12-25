Product: ExChart
Kind: Behaviour
Docs: exchart/tooltip#zooming-and-moving
ADR: 0933

The wheel with Ctrl or Cmd held, a trackpad's pinch and two fingers over a chart with an axis now zoom the chart, where they zoomed the page. A plain wheel and one finger scroll the page as before, and Ctrl with `+` and `-` still zooms it. Set `Zoom` to `ChartZoom.None` (`zoom: 'none'`) to leave them to the browser.
