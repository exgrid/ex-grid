Product: ExChart
Kind: Fixed
Docs: exchart/tooltip#reading-by-key-and-by-touch
ADR: 0930

A tap on a chart shows the values there and raises the point click. On a phone or a tablet a tap did nothing: a chart read a value only as a pointer moved. The tooltip stays when the finger leaves, until the next tap.
