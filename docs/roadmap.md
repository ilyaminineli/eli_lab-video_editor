# Development Roadmap

## M0 — Foundation & specification
**Status: specification established**

- [x] Confirm local-only media processing.
- [x] Confirm hybrid timeline + node editing.
- [x] Confirm experimental-first priority.
- [x] Define product goals and non-goals.
- [x] Define architecture boundaries.
- [x] Define project data model.
- [x] Translate UNFIXED principles into product constraints.
- [x] Record browser/media capability risks.
- [x] Review and approve M0 specification before M1.

## M1 — Application shell and first vertical slice
**Status: in progress — first executable slice committed; CI green**

- [x] TypeScript/Vite/React application scaffold and desktop workspace.
- [x] Framework-independent project core, commands, transactions and undo/redo.
- [x] Versioned project document and rational project timebase.
- [x] Local video, audio and still-image import with metadata probing.
- [x] One composition output and source nodes with typed source connections.
- [x] Basic video/audio timeline tracks, append placement and clip-end trimming.
- [x] Inspector controls for moving and trimming selected clips.
- [x] Local source preview and media library.
- [x] IndexedDB project metadata persistence and JSON project interchange.
- [x] Missing-source relinking while preserving source/clip/node identity.
- [x] Core tests for time math, graph validation, commands and project reopen behavior.
- [x] Dependency-resolved TypeScript check and Vite production build confirmed green in GitHub Actions run #20.
- [ ] Composition-time preview evaluated from timeline + graph (viewer currently previews a selected source).
- [ ] Drag-based clip placement and browser persistence/relink integration test.

**Exit:** import a local clip, place it on the timeline, connect it through the graph, preview the composition at project time, save, reopen and retain the edit. The current slice does not yet meet this exit criterion.

## M2 — Experimental composition

- Typed graph nodes and graph editor.
- Multiple visual layers and compositing.
- Transform, crop, opacity and blend operations.
- Direct manipulation in viewer.
- Multiple realisations sharing source assets.
- Side-by-side or rapid comparison.
- Provenance and selective adoption of changes.

**Exit:** produce and compare at least two materially different editable interpretations of the same source.

## M3 — Temporal and visual instruments

- Frame-accurate time model.
- Keyframes and interpolation.
- Freeze, repeat, reverse, speed changes and time remapping.
- Visual processing nodes.
- Preview-quality controls and cache invalidation.
- Optional ARCHIVE PLATE, COLLAGE and DOCUMENT material grammars.

## M4 — Typography and motion

- Text/vector source objects.
- Kinetic typography and layout animation.
- Motion curves and reusable structures.
- Multi-format composition adaptation.
- Typography treated as a first-class composition material.

## M5 — Audio and audiovisual relationships

- Multitrack audio timeline.
- Waveforms and envelopes.
- Mixing, routing and effects.
- AudioWorklet playback.
- Spectral/transient analysis as optional data sources.
- Explicit, editable audio-to-visual relationships.

## M6 — Local rendering and export

- Capability-based codec selection.
- WebCodecs encode/decode where supported.
- Container muxing/demuxing.
- Worker-based render queue.
- Export profiles, progress, cancellation and recovery.
- Audio/video sync and validation tests.
- Local fallback strategy for unsupported codec combinations.

## M7 — Advanced workstation

- Advanced graph operations and compositing.
- Performance-oriented/live operation mode.
- Extensible node registry and documented extension API.
- Advanced variation laboratory.
- Proxy management and larger-project optimization.
- Further colour-management and delivery workflows.

Milestones may overlap only when shared foundations are stable. Do not implement later-stage UI as disconnected mock functionality.
