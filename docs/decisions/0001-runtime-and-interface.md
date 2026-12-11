# ADR 0001: Runtime and terminal interface candidate

Status: provisional, 2026-12-11.

## Context

Graft needs a sophisticated native terminal interface and a Windows-first
development path. [OpenTUI's runtime documentation](https://opentui.com/docs/getting-started/runtime-support/)
lists Bun 1.3.14+ or Node 26.4+ with ESM and `--experimental-ffi`. Its
[React bindings](https://opentui.com/docs/bindings/react/) provide the component
model and fixed-size render testing useful for interface iteration.

The local machine initially had Node 25.2.1 and no Bun. It has Codex CLI
0.177.1. Thus the installed Node cannot validate OpenTUI. An ignored local
probe install supplied Bun 1.4.5 and OpenTUI 0.9.17. On native Windows x64,
OpenTUI React `testRender` rendered the same bordered Unicode view at 40×8 and
100×8 and exited successfully. React printed an `act()` cleanup warning after
each renderer destruction; investigate this during interface testing.

## Decision for milestone 1

Use Node and TypeScript for protocol probes and foundation tooling. Keep
OpenTUI React as the leading UI candidate. Select the shipping runtime only
after a native Windows OpenTUI resize, keyboard, and live terminal shutdown
probe with a supported runtime. The fixed-size native rendering probe supports
continued evaluation of OpenTUI. Do not add an alternative TUI library solely
to work around the current local runtime version.

## Trade-offs and revisit trigger

OpenTUI supplies Markdown, diff, scroll, mouse, and rendering primitives, but
its native dependency and runtime floor affect npm installation and Windows
packaging. Bun may simplify its runtime path; Node may simplify Graft's broader
ecosystem and distribution. Revisit this decision when both paths can be tested
on Windows, or when a concrete incompatibility blocks a required interaction.
