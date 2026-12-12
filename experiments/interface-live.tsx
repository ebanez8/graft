/** @jsxImportSource @opentui/react */
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { Prototype } from "./interface-prototypes.tsx";

// Ctrl+C exits this disposable live terminal probe; it does not connect to an agent.
const variant = process.argv.includes("--operations")
  ? "operations"
  : process.argv.includes("--focus")
    ? "focus"
    : "conversation";
const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(<Prototype variant={variant} />);
