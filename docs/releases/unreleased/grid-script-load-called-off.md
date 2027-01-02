Product: ExGrid
Kind: Fixed
Docs: getting-started
ADR: 0123, 0431

On Blazor Server, a grid whose script did not load within the time the circuit waits, a minute by default, says so and asks for the page to be reloaded. It stayed empty and busy, and said nothing. The same holds for the modules its Formula entry functions come from: the grid names the one that did not load.
