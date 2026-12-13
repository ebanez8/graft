# Interface research and sketches

Research date: 2026-12-11. These are directions for mock interfaces, not a
chosen final layout.

## Observations

| Application                                                                                        | Useful pattern for Graft                                                                              |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [OpenCode](https://opencode.ai/docs/cli/tui/)                                                      | Prompt-first workflow, session tabs, palette, and inline commands make frequent actions discoverable. |
| [Claude Code](https://code.claude.com/docs/en/interactive-mode)                                    | Compact activity with optional full transcript; width-aware side information.                         |
| [Codex CLI](https://learn.chatgpt.com/docs/codex/cli)                                              | Restrained prompt surface and shortcut help keep basic interaction simple.                            |
| [Lazygit](https://github.com/jesseduffield/lazygit/blob/master/docs/keybindings/Keybindings_en.md) | Contextual list/detail panels and panel-specific navigation.                                          |
| [Neovim](https://neovim.io/doc/user/windows.html)                                                  | Explicit focus, split resizing, and single-window focus modes.                                        |
| [Zellij](https://zellij.dev/features/)                                                             | Pane switching, temporary fullscreen, and mouse resizing.                                             |
| [k9s](https://k9scli.io/topics/commands/)                                                          | Fast view/filter commands and contextual shortcut help for dense state.                               |
| [btop](https://github.com/aristocratos/btop/blob/main/README.md)                                   | Compact live status and tree/detail views that remain scannable.                                      |

OpenTUI React documents [streaming Markdown](https://opentui.com/docs/components/markdown/),
[scroll boxes](https://opentui.com/docs/components/scrollbox/),
[per-file diff rendering](https://opentui.com/docs/components/diff/),
[responsive dimensions and frame testing](https://opentui.com/docs/bindings/react/),
and [mouse/focus behavior](https://opentui.com/docs/core-concepts/interaction/).
Its Diff component handles one file patch per instance. ScrollBox viewport
culling does not remove layout cost for all children, so long transcripts need
performance tests. Terminal capability detection is asynchronous; initial
capability values should not be treated as final.

## Three mock layout candidates

### A. Conversation-led workspace

```text
┌ Graft · project · Codex ───────────────────────┐
│ Conversation                 │ Agent tree       │
│ messages and activity        │ A001             │
│                              │ ├ A002           │
│                              │ └ A003           │
├ Selected agent · tools / changes / history ───┤
│ Prompt                                        │
└ status / contextual shortcuts ────────────────┘
```

Strong for everyday prompting and monitoring. The lower inspector can compete
with transcript height. Test its collapsed and fullscreen states.

### B. Graph-led operations workspace

```text
┌ Graft · project · Codex ───────────────────────┐
│ Agent graph / task tree   │ Selected agent     │
│ A001                     │ transcript         │
│ ├ A002                   │ tools / changes    │
│ └ A003                   │                    │
├ Main conversation / prompt ───────────────────┤
└ status / contextual shortcuts ────────────────┘
```

Strong for many workers and delegated tasks. Main conversation becomes small;
test whether switching from operations back to prompting feels costly.

### C. Single-canvas focused view

```text
┌ Graft · project · Codex ───────────────────────┐
│ Conversation  Graph  Files  Agents  [tabs]     │
│                                               │
│ one full-width selected view                  │
│                                               │
├ Prompt / command input ───────────────────────┤
└ status / active shortcuts ─────────────────────┘
```

Strong in narrow terminals and focused review. It hides concurrent activity;
test a persistent compact agent counter and notifications.

## Prototype questions

- Which graph information is worth permanent space when only one agent runs?
- At what measured widths should a side panel become a tab? Avoid a breakpoint
  chosen without real renders.
- Does the agent tree communicate parallel work better than a branching graph
  when there are dozens of nodes?
- Can users reach an approval, agent detail, diff, and main prompt with a short,
  predictable keyboard path?
- Do long streaming output, Unicode, resizing, and multiple pending approvals
  preserve focus and scroll position in Windows Terminal?

Prototype all three with simulated event streams before committing to a layout.

## First native renderer comparison (2026-12-11)

`experiments/interface-prototypes.tsx` renders all three candidates with the
same six-agent scenario in OpenTUI 0.9.17 on native Windows. The 52×20 and
110×30 character frames are captured under ignored `.local/interface-renders`.
The operations prototype also checks ArrowDown selection and Tab focus through
OpenTUI's mock keyboard.

| Candidate           | 52×20 observation                                                                                                        | 110×30 observation                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| A, conversation led | Stacked graph cuts several transcript lines. The short graph also hides two agents.                                      | Conversation is easy to read, but the permanent inspector occupies six rows while mostly empty.                       |
| B, graph led        | All six agents and their states remain visible. Conversation disappears, which makes routine prompting harder to follow. | Graph and selected detail work together, but the large detail pane wastes space and the main transcript is too short. |
| C, focused          | Transcript remains readable and the approval count stays visible. Relationships require switching views.                 | The single pane has substantial unused width and hides concurrent work.                                               |

The initial header used two sibling text nodes and overlapped at narrow width.
A single width-aware header string fixed that render. Status counts now derive
from the simulated session rather than hardcoded copy. OpenTUI's test renderer
still emits a React cleanup warning after disposal; the six frames and two
keyboard assertions complete successfully.

The next iteration should keep C's narrow transcript behavior, expose a compact
agent summary there, and use B's graph/detail arrangement as an optional
operations view. The wide conversation view needs a collapsible inspector.
Before choosing final breakpoints or visual tokens, test 50 workers, resize in
one renderer, and inspect color spans and a live Windows Terminal capture.

## Second renderer iteration (2026-12-11)

The first stacked 52-column conversation layout was rejected because it cut
message bodies. At narrow widths, candidate A now gives the transcript its
full height and keeps an agent and approval summary above the prompt. Tab
switches to an actual agent view. Candidate C also switches between real
conversation and agent tabs; its earlier hidden-graph focus state was removed.

The graph now traverses recorded parent edges before rendering rows. Security
and Review therefore appear directly beneath Authentication, with a distinct
fork marker. A 56-agent scenario uses a selection-centered window and shows
the number of agents above and below it. The selected worker stayed visible
when one renderer resized from 110×30 to 52×20. The wide operations view splits
the former mostly empty detail area into selected-agent detail and an active
work summary. All transcript, approval, tool, and status text in these mock
panels now comes from the shared simulated session.

The native renderer's captured color spans show a muted border, a brighter
focus border, a dark panel fill, and distinct foreground text. A live Bun run
through a native Windows PowerShell PTY responded to ArrowDown and Tab, then
restored the terminal on Ctrl+C with exit code 0. These checks do not cover
mouse input or an actual Windows Terminal window screenshot. The prototype
still uses a fixed small simulated conversation; longer transcripts need
scroll and viewport behavior before the interface design is settled.

## Interaction and density experiments (2026-12-11)

A 120-message scenario now uses OpenTUI's ScrollBox. ArrowDown moves the
conversation viewport while it has focus; after Tab moves focus to the graph,
ArrowDown selects the next agent without changing the transcript position. A
mouse wheel over the conversation changes only that viewport. Mouse clicking
an agent row selects it and updates the inspector. These checks use OpenTUI's
native test renderer and simulated inputs.

The first long-transcript capture at 80 columns exposed a wrapping graph: a
34-percent side pane was too narrow for names and status. The split layout now
collapses below 96 columns. At 110 columns, compact graph labels and a scroll
gutter keep both panes readable. This breakpoint is provisional; font and
terminal differences still need review in a visible Windows Terminal window.

A separate approval queue prototype holds two pending requests from different
agents. At 52 columns, it stacks a request list over the selected request's
details; at 110 columns, they sit side by side. Arrow keys and mouse select a
request. A and D make explicit _simulated_ decisions, and the pending count
updates. The 110-column queue leaves a large empty area, so a centered modal
over session context is a candidate for the next iteration. No mock decision
is sent to Codex.

Renderer disposal is now wrapped in React `act()`, which removed the earlier
cleanup warnings. The remaining interface work is to turn the promising
patterns into reusable components, test actual terminal input and resizing in
a visible window, and capture documentation screenshots from that surface.

## Graph projection and branch navigation (2026-12-11)

The graph row ordering moved into a pure `graphTreeRows` projection shared by
the renderer prototype and session tests. It uses only recorded edges. A node
with multiple recorded parents appears once beneath its first parent, and the
other links remain available on that row; showing the node twice made agent
identity and selection ambiguous. Collapsed branches retain the parent and a
direct-child count. In the 56-agent scenario, collapsing the root hides all
descendants and expanding it restores them. The renderer also verifies that
selection stays visible across a wide-to-narrow resize.

The collapsed root frame is too empty to serve as a finished graph view. A
branch summary or selected-agent detail should use that space. The same
simulation cannot establish how native Codex subagents behave during a live
turn, so graph controls remain capability-dependent in the application design.

The first stable visual pieces now live in `src/ui`: a dark palette, explicit
text markers for every agent status, spacing tokens, and a focus-aware panel.
Prototype renders import these pieces from the project root, which removes the
earlier copied dependency probe. Layout choice and the approval surface remain
experimental; the tokens provide a common basis for comparing refinements.

## Approval surface comparison (2026-12-12)

The first split approval queue gave the request list and detail separate full
panels. At 110×30, most of both panels was empty; at 52×20, the stack occupied
the entire canvas. A second working variant places a compact decision card over
conversation and agent context derived from the same simulated session. Its
request list and selected detail fit at 52×20, while the 110×30 view still
shows the current transcript and graph around the card. The overlay leaves the
underlying session recognizable, which helps explain which worker is asking.

The overlay is the leading design. The split variant remains in the renderer
experiment for comparison. Both variants pass mouse selection, arrow selection,
and an explicit simulated decline. The card does not yet expose every real
Codex approval option; those choices must come from the adapter rather than a
mock shortcut. Further review should soften the backdrop and test several
long command lines before this becomes the production approval component.

The shared `AgentTree` component now owns status and relationship markers,
bounded row rendering, hidden-row counts, and mouse targets. It accepts a stable
agent ID for selection; the 56-agent experiment now keeps that ID while
navigating, resizing, collapsing, and expanding. This prevents an inserted row
from silently changing which worker the user is inspecting. Layout state still
belongs to the surrounding view.

## Session-driven workspace shell (2026-12-12)

`Workspace` is the first composition built from the shared session model
rather than fixed prototype globals. It renders a scrollable transcript,
recorded agent tree, selected-agent inspector, and a clearly disabled demo
prompt. At 52×20 it uses one focused panel; at 110×30 it shows conversation
and graph together. Tab, G, I, F, and graph arrows drive the same selection and
focus state. The renderer experiment captures the initial, graph, and
operations views at both sizes and checks full-screen prompt removal.

The 110-column operations frame shows that a full-height inspector still
wastes space with a small agent task. Its compact conversation preview starts
at the oldest message. The next refinement should add active work context and
show recent messages. At narrow width, G currently changes an internal mode
without a visible layout change; that shortcut should instead go straight to
the graph. These observations keep the shell experimental.

The next render split the operations detail column into inspector and active
work, sorted with pending approvals first. Its short conversation strip now
shows the latest message. The activity panel initially allocated a blank line
after each of four workers, which pushed every summary out of the visible
area; three compact two-line entries fixed the measured frame. At 52 columns,
G now opens the graph directly. The renderer checks these outcomes rather than
only checking that panel titles appeared.

A 120-message workspace run exposed a scroll reset after switching away from
the narrow transcript and back. Saving the ScrollBox offset on unmount was
insufficient because the new box had not laid out its children. Restoring with
OpenTUI's `afterLayout` callback preserved the exact viewport in the renderer
test. The operations preview now owns no reference to the full transcript, so
its short scroll range cannot overwrite the saved position.

## Tree versus branch lanes (2026-12-12)

`experiments/graph-lanes.tsx` is a second working graph presentation. It puts
the root above two lanes at 52 columns or three lanes at 110 columns, then
pages across recorded direct children with Left and Right. Nested native and
forked agents appear inside their parent's lane. The same six-agent and
56-agent sessions were rendered at both sizes.

At 110 columns, lanes make the three concurrent top-level tasks easy to
compare. They spend most of a 30-row window on empty cards when tasks are
short. At 52 columns, the third branch, Tests, is hidden on the first page even
though it is waiting for approval. With 56 agents, the first wide page shows
three of 53 root branches, while the selection-centered tree shows many more
in one viewport and can reach any agent with direct keyboard navigation.
Branch lanes are rejected as the default graph. They remain a possible focused
overview of a small branch, where simultaneous activity matters more than
scanning every worker. The default tree retains explicit native/fork markers,
collapse, hidden-row counts, and selected-agent inspection.

The integrated workspace was run through a native Windows PowerShell PTY at
80×24. Tab opened the graph, ArrowDown changed the selected worker, I opened
its inspector, F expanded it, and Ctrl+C restored the terminal with exit code 0. This verifies the shell's live keyboard path and teardown in that PTY. It
does not replace a screenshot or resize check in a visible Windows Terminal
window.

## Responsive boundary review (2026-12-12)

The session-driven workspace was captured at 40×12, 52×20, 96×25, 110×30,
and 160×40. The first 40-column frame clipped the last shortcut label, so
that footer now uses a shorter hint. At 96 columns, a compact tree fits beside
the transcript without wrapping agent names. At 160 columns, the earlier
two-pane layout left broad unused space; a third column now keeps the selected
agent and active work visible. The full transcript remains the largest pane.

The 56-agent workspace was rendered at 160×40 and resized in the same renderer
to 40×12 after selecting A002. The selected agent remained visible, and the
small graph showed a count of 52 later rows. These are native renderer frames;
font metrics and mouse behavior in a visible Windows Terminal window still
need review. The three-column layout starts at 140 columns, based on these
captures, and can be revisited when real sessions expose longer names.

## Prompt focus in the workspace (2026-12-12)

The workspace now accepts a prompt submission callback. When one is present,
Enter or a mouse click focuses a multiline draft; Escape returns to
the conversation. While the editor has focus, letter shortcuts such as G, C,
I, and F are left to the textarea. Enter inserts a line; Ctrl+Enter or Ctrl+D
sends. Ctrl+D provides a control-key path when a terminal cannot distinguish
Ctrl+Enter from Enter.
The demo shell still shows an explicitly unavailable input when no callback is
provided. The renderer checked a draft containing all four shortcut letters,
mouse and keyboard focus, multiline submission, and Escape at 110×30.

The prompt panel grows to four or five rows when enabled, depending on terminal
height. The footer changes to a short prompt-specific hint in narrow windows.
Live Codex submission and streamed transcript updates remain the next step;
the callback was first exercised with a simulated receiver. A subsequent native
Windows PTY run sent a harmless prompt with Ctrl+D, displayed the native user
item and streamed Codex reply, and restored the terminal with Ctrl+C. This
confirms the live data path in a PTY. Visible Windows Terminal keyboard, resize,
and font review remain outstanding.

## Approval queue in the workspace (2026-12-12)

The earlier split and centered approval experiments led to a full main-area
queue. A new request opens it automatically; P opens or closes it later. A
single-line request list keeps multiple agents visible in a narrow terminal,
while the selected request shows its agent, reason, target, and only supported
actions. Arrow keys and mouse select requests; A, S, D, and X explicitly answer
when available. A response remains visibly pending until Codex resolves it.
The editor draft remains mounted below the queue.

`npm.cmd run prototype:approvals` captured 52×20 and 110×30 frames and checked
selection, unavailable-action blocking, and explicit denial. The first narrow
render hid the second request and clipped Cancel; compact one-line rows and
removing a redundant turn label restored both. At 52×20 all four actions now
fit. A 40-column live terminal and several simultaneous real approvals still
need validation. Demo sessions display their queue as read-only.
