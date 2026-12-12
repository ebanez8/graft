/** @jsxImportSource @opentui/react */
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { Prototype } from "./prototypes.tsx";

// Copy beside prototypes.tsx in .local/opentui-probe. Ctrl+C exits this
// disposable live terminal probe; it does not connect to a coding agent.
const variant = process.argv.includes("--operations")
  ? "operations"
  : process.argv.includes("--focus")
    ? "focus"
    : "conversation";
const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(<Prototype variant={variant} />);
