Product: ExChart
Kind: Fixed
Docs: getting-started
ADR: 0123

On Blazor Server, a chart or a surface whose script did not load within the time the circuit waits, a minute by default, says so and asks for the page to be reloaded. It stayed empty and busy, and said nothing.
