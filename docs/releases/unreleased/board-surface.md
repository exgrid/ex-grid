Product: ExBoard
Kind: Added
Docs: exboard#a-3d-surface-in-a-board
ADR: 0965

A Board draws a 3D surface or a contour map: a chart view whose Chart Spec holds `surface`. Where one input holds the surfaces of many, such as every currency pair's volatilities, a link narrows it to the pair selected, and until one is it says where to select. An AI writes it in a `draw_board` call, and is told where the surface is lowest and highest. The tool's definition is about 3,800 characters longer on each turn that offers it.
