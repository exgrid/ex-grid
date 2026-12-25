Product: ExChart
Kind: Added
Docs: exchart/tooltip#navigator
ADR: 0934

A chart whose axis sets `Navigator` (`navigator: true`) keeps the whole of its first panel drawn small under the plots, with a frame round what they show. The frame is dragged along, stretched by a handle at either side, brought by a press beside it, and moved from the keyboard, where each handle is a slider; `OnRangeChanged` is raised once, when it is let go. A definition that holds a part names everything there is in `Whole` (`whole`), which the strip draws.
