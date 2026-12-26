# M1 — Implementation Notes

Status: **In progress — first executable slice committed**

## Delivered in this slice

### Application shell

- Vite + React + TypeScript desktop-oriented workspace.
- Media library, source viewer, composition graph overview, inspector, timeline and project/status controls.
- No account, server API or remote media service.

### Project core

- Versioned ProjectDocument schema (version 1).
- One composition with a graph output node, source nodes, typed video/audio connections, and video/audio timeline tracks.
- Integer project ticks at 141,120,000 ticks per second; this exactly represents common integer and 1001-based video frame rates plus 44.1/48/96/192 kHz audio sample boundaries. Frame rate remains a rational pair.
- Immutable reducers for adding assets/clips, relinking assets, moving/trimming clips and renaming projects.
- ProjectStore snapshot-based undo/redo, including keyboard shortcut support in the shell.
- Provenance records for source import, relinking, clip placement and clip timing changes.
- Graph endpoint, node-type, port-type, duplicate-edge and cycle validation.
- IndexedDB repository for project metadata.

### Local media and persistence

- Browser file input imports video, audio and still images.
- Media metadata is probed locally; preview uses browser object URLs and native media elements.
- Source file bytes are not written into IndexedDB and are not sent to a server.
- Project metadata can be saved to IndexedDB or exported/imported as JSON.
- On reopen, source references become missing; relinking attaches a newly selected local file to the existing asset identity and preserves timeline/graph references.

### Timeline and graph

- Import creates a source asset and source node connected to the shared composition output.
- A source can be appended to its corresponding video/audio track.
- Existing clip end can be trimmed in the inspector.
- Graph and timeline both refer to the same asset and source-node IDs.

## Deliberate M1 limits

The current viewer displays a selected source file. It does **not** yet evaluate and play a timeline-time composition through the graph. The graph is currently a readable source-to-output overview, not a fully interactive node canvas. Timeline clips can be appended and trimmed, but there is no drag placement, ripple editing, waveform, compositing, or playback transport. These gaps are why M1 remains in progress.

No render/export controls are presented as working features. WebCodecs, muxing, WebGPU, proxy generation and media packaging remain out of scope until their capability and resource behavior is tested.

## Verification performed

- tsc -p tsconfig.core.test.json — passed locally.
- node --test tests/*.test.mjs — 9 tests passed.
- Application source was type-checked against temporary React type stubs because package installation could not reach the npm registry in this environment. This does not replace a real dependency-resolved Vite build.
- GitHub Actions is configured to install the declared dependencies, run the core tests and run the Vite production build on push/PR.

## Immediate follow-up

1. Resolve real dependency installation and obtain a green production build.
2. Add a composition-time preview controller so the viewer evaluates the active timeline clip at project time.
3. Add explicit clip placement/move controls and track-level selection.
4. Add persistence/relink integration tests in a browser-capable environment.
5. Only then mark the M1 vertical-slice exit criteria complete.
