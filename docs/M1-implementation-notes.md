# M1 — Implementation Notes

Status: **In progress — first executable slice committed; CI build verified**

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
- Inspector controls can move a selected clip by one-second increments and trim its end by one-second increments.
- Graph and timeline both refer to the same asset and source-node IDs.

## Deliberate M1 limits

The current viewer displays a selected source file. It does **not** yet evaluate and play a timeline-time composition through the graph. The graph is currently a readable source-to-output overview, not a fully interactive node canvas. Timeline clips can be appended and adjusted with inspector controls, but there is no drag-based placement, ripple editing, waveform, compositing, or playback transport. These gaps are why M1 remains in progress.

No render/export controls are presented as working features. WebCodecs, muxing, WebGPU, proxy generation and media packaging remain out of scope until their capability and resource behavior is tested.

## Verification performed

- GitHub Actions run #20 on commit `8dc5f765857bb03665d0c9342361055f44d26bd8`: **passed**.
- `npm test`: TypeScript compilation for the core and all 9 Node tests passed.
- `npm run build`: full application TypeScript check and Vite production build passed with dependencies installed in CI.
- The local container could not complete `npm install` because registry access timed out; the dependency-resolved CI build is the authoritative full-build verification.

## Immediate follow-up

1. Add a composition-time preview controller so the viewer evaluates the active timeline clip at project time.
2. Implement a graph editing surface and connect it to the same canonical composition model.
3. Add drag-based clip placement and browser persistence/relink integration tests.
4. Only then mark the M1 vertical-slice exit criteria complete.
