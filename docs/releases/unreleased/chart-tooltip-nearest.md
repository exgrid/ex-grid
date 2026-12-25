Product: ExChart
Kind: Fixed
Docs: exchart/tooltip
ADR: 0270

Where a position has more series than the tooltip has room to list, it lists those nearest to the pointer as it goes up and down there. They were chosen where the pointer came onto the position and stood until the next, so that the line under the pointer could be the one left out.
