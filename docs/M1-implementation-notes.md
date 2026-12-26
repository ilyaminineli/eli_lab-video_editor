# M1 — Implementation Notes

Status: **Core vertical slice implemented; browser acceptance test pending**

## Delivered in this slice

### Application shell

- Vite + React + TypeScript desktop-oriented workspace.
- Media library, viewer, composition graph overview, inspector, timeline and project/status controls.
- No account, server API or remote media service.

### Project core

- Versioned ProjectDocument schema (version 1).
- One composition with an output node, typed video/audio source nodes and video/audio timeline tracks.
- Integer project ticks at 141,120,000 ticks per second; this exactly represents common integer and 1001-based video frame rates plus 44.1/48/96/192 kHz audio sample boundaries. Frame rate remains a rational pair.
- Immutable reducers for adding assets/clips, relinking assets, moving/trimming clips and renaming projects.
- ProjectStore snapshot-based undo/redo, including keyboard shortcut support in the shell.
- Provenance records for source import, relinking, clip placement and clip timing changes.
- Graph endpoint, node-type, port-type, duplicate-edge and cycle validation.
- A pure composition-time evaluator that resolves active timeline clips against the graph's source-to-output connections and maps project time into source time through the clip playback-rate ratio.

### Local media and persistence

- Browser file input imports video, audio and still images.
- Media metadata is probed locally; preview uses browser object URLs and native media elements.
- Source file bytes are not written into IndexedDB and are not sent to a server.
- Project metadata can be saved to IndexedDB or exported/imported as JSON.
- On reopen, source references become missing; relinking attaches a newly selected local file to the existing asset identity and preserves timeline/graph references.

### Timeline, graph and viewer

- Import creates a source asset and source node connected to the shared composition output.
- A source can be appended to its corresponding video/audio track.
- The timeline playhead scrubs project time; selecting a clip moves the playhead to its start.
- The viewer displays the source resolved at the current project time, only when that source is routed to the composition output.
- Native video/audio playback updates the project playhead; seeking the timeline updates the viewer's source time.
- Inspector controls move a selected clip by one-second increments and trim its end by one-second increments.
- Timeline and graph refer to the same asset and source-node IDs.

## Deliberate M1 limits

The graph panel is currently a readable source-to-output overview, not an interactive node canvas. The composition evaluator resolves active clips on the existing tracks; it does not yet provide multi-layer compositing, transforms, blend modes or effect processing. Timeline placement appends clips, and inspector controls move/trim them; there is no drag-based placement, ripple editing or waveform display. Audio can be previewed from its timeline position, but a synchronized multitrack mixer is not implemented. These are deliberate scope limits, not hidden or mock controls.

No render/export controls are presented as working features. WebCodecs, muxing, WebGPU, proxy generation and media packaging remain out of scope until their capability and resource behavior is tested.

## Verification performed

- GitHub Actions run #33 on commit `86559695f6ff67f0217a8c83f064c475d810e3a1`: **passed**.
- `npm test`: TypeScript compilation for the core and all 13 Node tests passed, including typed video/audio output-port routing and active-clip selection, including active-clip selection, playback-rate time mapping and offline/disconnected source cases.
- `npm run build`: full application TypeScript check and Vite production build passed with dependencies installed in CI.
- The local container could not complete `npm install` because registry access timed out; the dependency-resolved CI build is the authoritative full-build verification.

## Remaining acceptance work

1. Run a browser end-to-end test for local import, project-time preview/scrubbing, IndexedDB save/reopen and missing-source relink.
2. Add drag-based timeline placement and a more complete track-selection interaction.
3. Move the graph overview toward a genuinely interactive node editor without introducing a second composition model.
